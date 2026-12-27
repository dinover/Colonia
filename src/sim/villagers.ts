/**
 * Aldeanos.
 *
 * Cada uno decide solo qué hacer según la hora, si es guardia y qué haya para
 * hacer, y esa decisión se guarda como "intención": a qué fue adonde está
 * yendo. Sin eso, al llegar a destino no se sabría si toca ponerse a trabajar,
 * seguir vigilando o meterse adentro de la casa, porque los tres casos son el
 * mismo `walking`.
 *
 * Los que no son guardias trabajan de día, exploran si no hay trabajo y de
 * noche se guardan en la cabaña. Los guardias nunca salen de lo ya explorado y
 * de noche patrullan con una antorcha en vez de tocar los cultivos. El que hizo
 * la guardia se pasa el día siguiente descansando adentro.
 */

import Phaser from 'phaser';
import { COMBAT, DAY_CYCLE, HARVEST, REST, SLING, SQUAD, TILE, VILLAGER, type Activity } from '../config';
import { SKIN, TOOL } from '../render/skins';
import { findNearestMatching, findPath, type PathQuery } from '../world/pathfinding';
import { idx, PROP, type World } from '../world/worldgen';
import { tileX, tileY } from '../world/areas';
import type { CropField } from '../world/crops';
import {
  flashHit,
  HealthBar,
  pixelDistance,
  tilesToPixels,
  unitFrame,
  TORCH_ANIM,
  type Target,
} from './combat';
import type { Job, JobBoard, JobKind } from './jobs';
import type { Bonus } from './knowledge';
import type { Fighter, Order } from './squads';

/** Filas del spritesheet de unidades. */
const FACE = { down: 0, up: 1, left: 2, right: 3 } as const;

/** Segundos que espera un aldeano sin nada que hacer antes de volver a fijarse. */
const IDLE_RETRY = 0.8;

/** Golpes por segundo del que trabaja con una herramienta, y cuánto la gira, en grados. */
const SWING = { perSecond: 1.4, from: -35, to: 60 };
/** El dibujo es tan alto como la persona: entero, tapaba la cara del que está al lado. */
const TOOL_SCALE = 0.8;

/** Qué se aprende haciendo cada trabajo (ver `KNOWLEDGE.activities`). */
const JOB_ACTIVITY: Record<JobKind, Activity> = {
  clear: 'limpiar',
  till: 'sembrar',
  plant: 'sembrar',
  harvest: 'cosechar',
};

/**
 * Algo que le pasó a un aldeano y que puede importarle a su vida social. El
 * aldeano solo avisa: qué significa eso lo decide `Society` (`sim/social.ts`).
 */
export type LifeEvent =
  | { kind: 'turno'; id: number }
  | { kind: 'golpe'; id: number }
  | { kind: 'herido'; id: number; x: number; y: number }
  | { kind: 'trabajo'; id: number; tile: number };

export interface VillagerContext {
  world: World;
  crops: CropField;
  jobs: JobBoard;
  /** Para moverse por el mundo, con o sin niebla. */
  pathQuery: PathQuery;
  /** Para los guardias: igual que el anterior pero sin pisar niebla. */
  patrolQuery: PathQuery;
  /** De noche no se reparte trabajo nuevo. */
  isNight: () => boolean;
  /** Tile de la puerta de la cabaña: ahí se resguardan. */
  home: () => number;
  /** Adónde le toca estar a este guardia con su escuadra, o null. */
  patrolTarget: (id: number) => number | null;
  /** A qué enemigo lo manda su escuadra, o null. */
  squadOrder: (id: number) => Order | null;
  /** Puesto de torreta sin reservar más cercano, o null si ya tienen todas a alguien. */
  freeTurretPost: (x: number, y: number) => number | null;
  isRoad: (tile: number) => boolean;
  /** ¿Este tile ya está sin niebla? */
  isRevealed: (tile: number) => boolean;
  /** El aldeano pisó un tile nuevo y ve a su alrededor. */
  revealAround: (tile: number) => void;
  /** El enemigo más cercano a un punto, o null. */
  nearestEnemy: (x: number, y: number, withinPixels: number) => Target | null;
  showImpact: (x: number, y: number) => void;
  /** ¿La aldea aprendió a usar hondas? */
  hasSlings: () => boolean;
  /** Un guardia tira una piedra. El daño se aplica al llegar. */
  sling: (fromX: number, fromY: number, target: Target, damage: number) => void;
  /** Qué herramienta lleva para este trabajo (cuadro de `herramientas`), o null si ninguna. */
  toolFor: (job: Job) => number | null;
  /** Un guardia cayó herido y se retira a curarse. */
  onWounded: () => void;
  onMoney: (amount: number) => void;
  /** Comida cosechada; la posición es para que la cosecha suene donde pasó. */
  onFood: (amount: number, x: number, y: number) => void;
  /** Se sembró un tile: la semilla sale de la despensa. */
  onSown: () => void;
  /** Un prop dejó de existir y hay que borrarlo del render. */
  onPropCleared: (tile: number) => void;
  /** Para la vida social. No cambia nada de la simulación. */
  onLife: (event: LifeEvent) => void;
  /**
   * Le dedicó este rato a algo que enseña. Va aparte de `onLife`: la vida social
   * no toca el juego y se puede apagar, y esto sí cambia la partida.
   */
  onPractice: (id: number, activity: Activity, seconds: number) => void;
}

/**
 * Lo que se guarda de un aldeano. No se guarda qué estaba haciendo: al cargar
 * arranca quieto y decide de nuevo, que es más robusto que revivir un viaje a
 * medias hacia un trabajo que quizás ya no existe.
 */
export interface VillagerSave {
  id: number;
  tile: number;
  /** Adentro de la cabaña o de una torreta: al cargar arranca en la cabaña. */
  inside: boolean;
  hp: number;
  woundedDays: number;
  resting: boolean;
  servedNight: boolean;
  /** Cayó esta misma noche. Falta en partidas viejas: se deduce de `woundedDays`. */
  fellTonight?: boolean;
  /** Multiplicador de todo lo que hace (ver `RESCUE`). Falta en partidas viejas: es 1. */
  pace?: number;
}

type State = 'idle' | 'walking' | 'working';

/** A qué fue el aldeano adonde está yendo. */
type Intent =
  | 'none'
  | 'job'
  | 'explore'
  | 'shelter'
  | 'patrol'
  | 'return'
  | 'fight'
  | 'turret';

class Villager implements Target {
  /** Fijo durante toda la partida, a diferencia del lugar en la lista. */
  readonly id: number;
  readonly sprite: Phaser.GameObjects.Sprite;
  private readonly torch: Phaser.GameObjects.Sprite;
  /** La herramienta en la mano. Se crea la primera vez que hace falta: las trae una mejora. */
  private tool: Phaser.GameObjects.Image | null = null;
  private toolFrame: number | null = null;

  /** Anotado para hacer la guardia. De día no cambia nada. */
  private assigned = false;
  /** De guardia ahora mismo: anotado y de noche. */
  private onDuty = false;
  private state: State = 'idle';
  private intent: Intent = 'none';
  private job: Job | null = null;
  private path: number[] = [];
  private pathStep = 0;
  private workLeft = 0;
  private idleWait = 0;
  private facing: number = FACE.down;
  private stepTimer = 0;
  private stepFrame = 0;
  /** Metido en la cabaña: no se dibuja ni hace nada hasta que amanezca. */
  private sheltered = false;
  /** Metido adentro de una torreta, operándola. */
  private operating = false;
  /**
   * Puesto de torreta que reservó, yendo o ya adentro.
   *
   * La reserva se toma al elegir el puesto y no al llegar: si no, todos los que
   * salen juntos al anochecer eligen la misma torreta vacía.
   */
  private post: number | null = null;
  /** Le voltearon la torreta: va contra los que la rodeaban sin esperar a su escuadra. */
  private ousted = false;
  /** Último tile pisado, para levantar niebla una vez por tile y no por frame. */
  private lastSeenTile = -1;
  /** Estuvo de guardia en algún momento de esta noche: mañana descansa. */
  private servedNight = false;
  /**
   * Descansa de la guardia de anoche: pasa el día en la cabaña y no trabaja.
   *
   * Se fija al amanecer y se suelta al caer la noche, no al cambiar la
   * guardia: si el jugador lo saca de la guardia a media mañana, igual
   * descansa hasta el día siguiente. Es un hecho de anoche, no una orden.
   */
  private resting = false;

  private readonly bar: HealthBar;
  private hp: number;
  private readonly bonus: Bonus;
  /** Días de juego que le faltan para volver a estar entero. */
  private woundedDays = 0;
  /** Cayó esta misma noche y todavía no amaneció. */
  private fellTonight = false;
  private attackIn = 0;
  private slingIn = 0;
  private repathIn = 0;
  /** Quedó muy lastimado y se metió en la cabaña a curarse antes de volver. */
  private retreating = false;

  /** Fijo como el id: 1 para todos, `RESCUE.pace` para el que llegó a la aldea vacía. */
  readonly pace: number;

  constructor(scene: Phaser.Scene, tile: number, id: number, bonus: Bonus, pace = 1) {
    this.id = id;
    this.pace = pace;
    this.bonus = bonus;
    this.hp = this.maxHp;
    const x = (tileX(tile) + 0.5) * TILE;
    const y = (tileY(tile) + 0.5) * TILE;

    this.sprite = scene.add.sprite(x, y, SKIN.villager, 0).setDepth(6);
    this.bar = new HealthBar(scene, 7);
    this.torch = scene.add.sprite(x, y, 'antorcha').setDepth(7).setVisible(false);
    // Cada antorcha arranca en un cuadro al azar: si no, todas las llamas de
    // la ronda parpadean al unísono.
    if (scene.anims.exists(TORCH_ANIM)) {
      this.torch.play({ key: TORCH_ANIM, startFrame: Phaser.Math.Between(0, 3) });
    }
  }

  /** Vida entera: puede subir a mitad de la partida si la aldea aprende. */
  private get maxHp(): number {
    return COMBAT.villagerHp * this.bonus.villagerHp;
  }

  /** ¿Está anotado para la guardia? De día sigue siendo un aldeano más. */
  get guard(): boolean {
    return this.assigned;
  }

  /** De turno, afuera y entero: es a quien los enemigos van a buscar. */
  get defending(): boolean {
    return this.onDuty && !this.gone;
  }

  /** Disponible para una escuadra: ni cubriendo una torreta ni retirándose. */
  get available(): boolean {
    return this.defending && this.post === null && !this.retreating;
  }

  set guard(value: boolean) {
    this.assigned = value;
  }

  /**
   * Entra y sale de la guardia al caer y al levantarse la noche.
   *
   * Ser guardia es un turno, no una identidad: de día trabaja el campo como
   * cualquiera y se ve igual que cualquiera. Recién de noche agarra la antorcha
   * y se pone la armadura.
   */
  private updateDuty(context: VillagerContext): void {
    // Un herido conserva su sprite de herido hasta curarse.
    if (this.wounded) return;

    const onDuty = this.assigned && context.isNight();
    if (onDuty === this.onDuty) return;

    this.onDuty = onDuty;
    if (onDuty) {
      this.servedNight = true;
      context.onLife({ kind: 'turno', id: this.id });
    }
    // Terminó el turno (amaneció o lo desanotaron): la torreta queda para otro.
    if (!onDuty) {
      this.post = null;
      this.ousted = false;
    }
    this.sprite.setTexture(onDuty ? SKIN.guard : SKIN.villager);
    this.sprite.setFrame(unitFrame(this.sprite, this.facing, 0));
  }

  get tile(): number {
    return idx(Math.floor(this.sprite.x / TILE), Math.floor(this.sprite.y / TILE));
  }

  get worldX(): number {
    return this.sprite.x;
  }

  get worldY(): number {
    return this.sprite.y;
  }

  /**
   * Bajo techo o herido: los enemigos ya no lo tienen de blanco.
   *
   * El que está operando una torreta cuenta acá: está adentro del fortín, y lo
   * que amenaza al enemigo es la torreta, no él.
   */
  get gone(): boolean {
    return this.sheltered || this.wounded || this.operating;
  }

  /** Puesto de torreta reservado, o null. */
  get turretPost(): number | null {
    return this.post;
  }

  /** ¿Está adentro de una torreta manejándola? */
  get operatingTurret(): boolean {
    return this.operating;
  }

  /** ¿Lleva la antorcha prendida? Es lo que abre luz en la oscuridad. */
  get torchLit(): boolean {
    return this.onDuty && !this.sheltered && !this.operating && !this.wounded;
  }

  get wounded(): boolean {
    return this.woundedDays > 0;
  }

  /**
   * Herido de una noche anterior: no cuenta para armar la guardia.
   *
   * El que cayó esta misma noche no entra acá hasta que amanece, y sigue
   * ocupando su lugar. Si se lo reemplazara en el momento, los que duermen
   * saldrían de a uno a meterse en una pelea perdida.
   */
  get convalescent(): boolean {
    return this.wounded && !this.fellTonight;
  }

  /** ¿Pasa el día en la cabaña por la guardia de anoche? */
  get isResting(): boolean {
    return this.resting && !this.wounded;
  }

  /** ¿Está en condiciones de trabajar o pelear? */
  get fit(): boolean {
    return !this.wounded;
  }

  /** Aprendieron a aguantar más: el que estaba entero sigue entero. */
  toughen(factor: number): void {
    this.hp *= factor;
  }

  hurt(amount: number): void {
    if (this.wounded) return;
    this.hp -= amount;
    flashHit(this.sprite);
  }

  /**
   * Amanece: el que hizo guardia se queda a descansar y el herido descuenta un
   * día de convalecencia.
   *
   * El que llegó lastimado pero en pie ya no se repone de golpe: se cura de a
   * poco mientras descansa (ver `rest`). El que cayó necesita sus días enteros.
   */
  startDay(): boolean {
    this.resting = this.servedNight;
    this.servedNight = false;
    this.fellTonight = false;
    if (!this.wounded) return false;

    this.woundedDays--;
    if (this.woundedDays > 0) return false;

    this.hp = this.maxHp;
    this.sprite.setTexture(SKIN.villager);
    this.sprite.setFrame(unitFrame(this.sprite, this.facing, 0));
    this.idleWait = 0;
    return true;
  }

  /** ¿Se lo ve en el mapa? Adentro de la cabaña o de una torreta, no. */
  get visible(): boolean {
    return !this.sheltered && !this.operating;
  }

  destroy(context: VillagerContext): void {
    if (this.job) context.jobs.unclaim(this.job);
    this.sprite.destroy();
    this.torch.destroy();
    this.tool?.destroy();
    this.bar.destroy();
  }

  toSave(): VillagerSave {
    return {
      id: this.id,
      tile: this.tile,
      inside: this.sheltered || this.operating,
      hp: this.hp,
      woundedDays: this.woundedDays,
      resting: this.resting,
      servedNight: this.servedNight,
      fellTonight: this.fellTonight,
      pace: this.pace,
    };
  }

  /** Le devuelve lo guardado a un aldeano recién creado en su tile. */
  restore(save: VillagerSave, context: VillagerContext): void {
    this.hp = save.hp;
    this.woundedDays = save.woundedDays;
    this.resting = save.resting;
    this.servedNight = save.servedNight;
    this.fellTonight = save.fellTonight ?? save.woundedDays >= COMBAT.woundedHealDays;
    if (this.wounded) {
      this.sprite.setTexture('unit-villager-hurt');
      this.sprite.setFrame(unitFrame(this.sprite, this.facing, 0));
    }
    if (save.inside || this.wounded) this.enterShelter(context);
  }

  /** Suelta el trabajo si cayó en un área que se borró. */
  abandonJobIn(tiles: ReadonlySet<number>): void {
    if (!this.job || !tiles.has(this.job.tile)) return;
    this.job = null;
    this.intent = 'none';
    this.state = 'idle';
    this.idleWait = 0;
  }

  update(delta: number, context: VillagerContext): void {
    // El que se mudó a la aldea vacía vive más rápido: caminar, trabajar,
    // pelear y curarse salen todos de este delta.
    delta *= this.pace;
    this.attackIn -= delta;
    this.slingIn -= delta;
    // Antes que nada: más abajo hay varias salidas tempranas y quedaría en el aire.
    this.updateTool();
    // El descanso dura el día: a la noche ya puede volver a la guardia.
    if (this.resting && context.isNight()) this.resting = false;
    this.updateDuty(context);

    // Caer herido corta cualquier cosa que estuviera haciendo.
    if (this.hp <= 0 && !this.wounded) this.fall(context);

    // Adentro de la torreta no hace nada más: no sale a pelear, la maneja.
    if (this.operating) {
      if (context.isNight() && this.onDuty) {
        context.onPractice(this.id, 'operar', delta);
        this.updateTorch();
        return;
      }
      this.leaveTurret();
    }

    if (this.sheltered) {
      // Un herido no sale hasta curarse, pase lo que pase afuera.
      if (this.wounded) return;
      this.rest(delta);
      // El que hizo guardia anoche no sale en todo el día.
      if (this.resting) return;
      // Los demás siguen guardados hasta que amanece o hasta que los anotan.
      if (context.isNight() && !this.assigned) return;
      if (this.retreating && context.isNight()) {
        if (this.hp < this.maxHp * SQUAD.returnHealth) return;
      }
      this.retreating = false;
      this.leaveShelter(context);
    }

    this.lookAround(context);

    if (this.updateFight(delta, context)) {
      context.onPractice(this.id, 'pelear', delta);
      this.updateTorch();
      return;
    }
    const activity = this.activity();
    if (activity) context.onPractice(this.id, activity, delta);

    switch (this.state) {
      case 'idle':
        this.updateIdle(delta, context);
        break;
      case 'walking':
        this.updateWalking(delta, context);
        break;
      case 'working':
        this.updateWorking(delta, context);
        break;
    }

    this.updateTorch();
    this.bar.update(this.worldX, this.worldY, this.hp / this.maxHp);
  }

  /**
   * Qué está practicando, o null si nada que enseñe. El viaje hasta el trabajo
   * cuenta como el trabajo: si no, la guardia, que suma toda la noche, se
   * llevaría siempre la mayor parte.
   */
  private activity(): Activity | null {
    if (this.job) return JOB_ACTIVITY[this.job.kind];
    if (this.onDuty) return this.retreating ? null : 'rondar';
    return this.intent === 'explore' ? 'explorar' : null;
  }

  /**
   * Pelea, si está de guardia y hay con quién.
   *
   * Devuelve true cuando el combate se comió el frame, para que el aldeano no
   * siga además con su ronda o su trabajo. Solo pelean los de turno: un aldeano
   * común de noche está adentro, y de día no hay enemigos.
   */
  private updateFight(delta: number, context: VillagerContext): boolean {
    if (!this.onDuty) return false;

    if (!this.retreating && this.hp <= this.maxHp * SQUAD.retreatHealth) {
      this.retreating = true;
      // Si iba a una torreta, que la cubra otro.
      this.post = null;
      this.ousted = false;
      this.stopWalking();
    }
    // Se va sin pelear: camina más rápido que ellos.
    if (this.retreating) return false;

    // El que va a cubrir una torreta no se desvía a cazar: adentro pega el
    // triple y de más lejos. Solo se defiende si se le vienen encima.
    // El que salió de una torreta caída pelea con los que tiene ahí mismo.
    const alone = this.post !== null || this.ousted;
    const order = alone ? null : context.squadOrder(this.id);
    const close = context.nearestEnemy(
      this.worldX,
      this.worldY,
      tilesToPixels(alone ? COMBAT.encounterTiles : COMBAT.reachTiles),
    );
    const foe = order?.target ?? close;
    if (!foe) {
      // No queda ninguno cerca: vuelve con su escuadra.
      this.ousted = false;
      // Cayó el que perseguía: que no siga caminando hasta donde estaba.
      if (this.intent === 'fight') this.stopWalking();
      return false;
    }

    // Le pega al suyo si llega, y si no al que tenga encima.
    const reach = tilesToPixels(COMBAT.reachTiles);
    const inReach = (t: Target) => pixelDistance(this.worldX, this.worldY, t.worldX, t.worldY) <= reach;
    const victim = inReach(foe) ? foe : close && inReach(close) ? close : null;
    if (victim) {
      if (this.attackIn <= 0) {
        this.attackIn = COMBAT.attackSeconds;
        victim.hurt(COMBAT.enemyDamage * COMBAT.villagerDamageMultiplier * this.bonus.guardDamage);
        context.showImpact(victim.worldX, victim.worldY);
        context.onLife({ kind: 'golpe', id: this.id });
      }
      this.bar.update(this.worldX, this.worldY, this.hp / this.maxHp);
      return true;
    }

    const gap = pixelDistance(this.worldX, this.worldY, foe.worldX, foe.worldY);
    if (this.slingIn <= 0 && gap <= tilesToPixels(SLING.rangeTiles) && context.hasSlings()) {
      this.slingIn = SLING.seconds;
      context.sling(this.worldX, this.worldY, foe, COMBAT.enemyDamage * SLING.damage);
    }

    if (order?.hold) {
      this.sprite.setFrame(unitFrame(this.sprite, this.facing, 0));
      this.bar.update(this.worldX, this.worldY, this.hp / this.maxHp);
      return true;
    }

    // Todavía lejos: encarar. Se repite el camino seguido porque el otro se mueve.
    this.repathIn -= delta;
    if (this.intent !== 'fight' || this.repathIn <= 0) {
      this.repathIn = COMBAT.repathSeconds / 2;
      const goal = idx(Math.floor(foe.worldX / TILE), Math.floor(foe.worldY / TILE));
      const path = findPath(this.tile, goal, context.patrolQuery);
      if (path) this.startWalking(path, 'fight');
    }

    if (this.intent === 'fight' && this.path.length > 0) this.updateWalking(delta, context);
    this.bar.update(this.worldX, this.worldY, this.hp / this.maxHp);
    return true;
  }

  /**
   * Bajo techo se recupera de a poco. Un día entero de descanso alcanza para
   * volver a estar entero (`REST.healDays`).
   */
  private rest(delta: number): void {
    const perSecond = this.maxHp / (DAY_CYCLE.daySeconds * REST.healDays);
    this.hp = Math.min(this.maxHp, this.hp + perSecond * delta);
  }

  /** Lo dejaron sin vida: se retira a la cabaña a convalecer unos días. */
  private fall(context: VillagerContext): void {
    this.woundedDays = Math.max(1, Math.round(COMBAT.woundedHealDays * this.bonus.woundedDays));
    this.fellTonight = true;
    this.hp = 0;
    this.retreating = false;
    this.post = null;
    this.ousted = false;
    if (this.job) {
      context.jobs.unclaim(this.job);
      this.job = null;
    }
    this.sprite.setTexture('unit-villager-hurt');
    this.sprite.setFrame(unitFrame(this.sprite, this.facing, 0));
    this.enterShelter(context);
    context.onWounded();
    context.onLife({ kind: 'herido', id: this.id, x: this.worldX, y: this.worldY });
  }

  // --- Estados -----------------------------------------------------------

  private updateIdle(delta: number, context: VillagerContext): void {
    this.idleWait -= delta;
    if (this.idleWait > 0) return;
    this.idleWait = IDLE_RETRY;

    if (context.isNight()) {
      if (this.onDuty && !this.retreating) this.takePostOrPatrol(context);
      else this.goHome(context);
      return;
    }

    // Al amanecer el que estuvo de guardia vuelve a la cabaña a dormir.
    if (this.resting) {
      this.goHome(context);
      return;
    }

    // De día no hay guardias: son todos aldeanos y hacen lo mismo.
    if (this.takeJob(context)) return;
    this.goExplore(context);
  }

  private updateWalking(delta: number, context: VillagerContext): void {
    if (this.interrupted(context)) return;

    if (this.pathStep >= this.path.length) {
      this.arrive(context);
      return;
    }

    const target = this.path[this.pathStep];
    const spread = this.formationOffset();
    const tx = (tileX(target) + 0.5) * TILE + spread.x;
    const ty = (tileY(target) + 0.5) * TILE + spread.y;

    let speed = VILLAGER.speed * this.bonus.walkSpeed * TILE;
    if (context.isRoad(target)) speed *= VILLAGER.roadSpeed;

    const dx = tx - this.sprite.x;
    const dy = ty - this.sprite.y;
    const distance = Math.hypot(dx, dy);
    const move = speed * delta;

    if (distance <= move) {
      this.sprite.setPosition(tx, ty);
      this.pathStep++;
      if (this.pathStep >= this.path.length) this.arrive(context);
      return;
    }

    this.sprite.x += (dx / distance) * move;
    this.sprite.y += (dy / distance) * move;
    this.face(dx, dy);
    this.animateStep(delta);
  }

  /**
   * Corrimiento propio dentro del tile mientras anda con su escuadra: van al
   * mismo lado por el mismo camino, y sin esto tres se verían como uno. Sale del
   * id con el ángulo áureo, que separa bien a los de números seguidos.
   */
  private formationOffset(): { x: number; y: number } {
    if (this.intent !== 'patrol' && this.intent !== 'fight') return { x: 0, y: 0 };
    const angle = this.id * 2.4;
    const radius = COMBAT.crowdOffset * TILE;
    return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
  }

  /** ¿Cambió algo que haga que este viaje ya no tenga sentido? */
  private interrupted(context: VillagerContext): boolean {
    const night = context.isNight();

    // Explorar y volver son lo último de la lista: se abandonan apenas aparece
    // algo mejor que hacer, o apenas cae la noche.
    if (this.intent === 'explore' || this.intent === 'return') {
      if (night || context.jobs.pendingCount > 0) {
        this.stopWalking();
        return true;
      }
    }
    // Si amaneció mientras iba a dormir, a rondar o a cubrir una torreta,
    // vuelve al trabajo. Salvo el que va a descansar: ese sigue hasta la cabaña.
    const toBed = this.intent === 'shelter' && this.resting;
    if (
      (this.intent === 'shelter' || this.intent === 'patrol' || this.intent === 'turret') &&
      !night &&
      !toBed
    ) {
      this.stopWalking();
      return true;
    }
    return false;
  }

  private updateWorking(delta: number, context: VillagerContext): void {
    this.workLeft -= delta;
    if (this.workLeft > 0) return;

    const job = this.job;
    this.job = null;
    this.intent = 'none';
    this.state = 'idle';
    this.idleWait = 0;
    if (!job) return;

    this.finishJob(job, context);
    context.jobs.unclaim(job);
  }

  // --- Decisiones --------------------------------------------------------

  /** Intenta agarrar un trabajo. Devuelve false si no había o no se podía llegar. */
  private takeJob(context: VillagerContext): boolean {
    const job = context.jobs.claim(this.tile);
    if (!job) return false;

    const path = findPath(this.tile, job.tile, context.pathQuery);
    if (!path) {
      // Inalcanzable por ahora (el río en el medio, por ejemplo). Que lo agarre otro.
      context.jobs.unclaim(job);
      return false;
    }

    this.job = job;
    this.startWalking(path, 'job');
    return true;
  }

  /**
   * Camina hasta el borde de lo explorado.
   *
   * El destino es el tile pisable más cercano que siga con niebla, así que a
   * medida que caminan y despejan, el borde se corre y el próximo viaje arranca
   * desde donde quedaron.
   */
  private goExplore(context: VillagerContext): void {
    const home = context.home();
    const path = findNearestMatching(
      this.tile,
      context.pathQuery,
      (tile) => !context.isRevealed(tile) && this.withinExploreRange(tile, home),
      VILLAGER.exploreSearchLimit,
    );
    if (path) {
      this.startWalking(path, 'explore');
      return;
    }

    // Ya no queda niebla al alcance. Si quedó lejos, que se vuelva caminando.
    if (!this.withinExploreRange(this.tile, home)) {
      const back = findPath(this.tile, home, context.pathQuery);
      if (back) this.startWalking(back, 'return');
    }
  }

  private withinExploreRange(tile: number, home: number): boolean {
    const dx = tileX(tile) - tileX(home);
    const dy = tileY(tile) - tileY(home);
    return dx * dx + dy * dy <= VILLAGER.exploreRange * VILLAGER.exploreRange;
  }

  /**
   * Qué hace un guardia de noche cuando no tiene a nadie a quien pelear.
   *
   * Primero se cubren las torretas, que sin operador no disparan; recién si
   * todas tienen a alguien se sale a rondar. El que ya reservó un puesto vuelve
   * a ese, por ejemplo después de una pelea que lo sacó del camino.
   */
  private takePostOrPatrol(context: VillagerContext): void {
    this.post ??= context.freeTurretPost(this.worldX, this.worldY);

    if (this.post !== null) {
      if (this.tile === this.post) {
        this.enterTurret();
        return;
      }
      const path = findPath(this.tile, this.post, context.patrolQuery);
      if (path) {
        this.startWalking(path, 'turret');
        return;
      }
      // No se llega (quedó del otro lado del río, por ejemplo): que pruebe otro.
      this.post = null;
    }

    this.goPatrol(context);
  }

  /**
   * Manda al guardia adonde va su escuadra, siempre por lo ya explorado.
   *
   * Usa `patrolQuery`, que no deja pisar niebla: un guardia no explora, recorre
   * lo conocido. Como el camino cuesta menos que el pasto, el A* lo hace ir por
   * los bordes pavimentados cuando le quedan de paso.
   */
  private goPatrol(context: VillagerContext): void {
    const target = context.patrolTarget(this.id);
    if (target === null || target === this.tile) return;

    const path = findPath(this.tile, target, context.patrolQuery);
    if (path) this.startWalking(path, 'patrol');
  }

  /** Va a la cabaña y se mete: a dormir de noche, o a descansar de la guardia. */
  private goHome(context: VillagerContext): void {
    const home = context.home();
    if (this.tile === home) {
      this.enterShelter(context);
      return;
    }

    const path = findPath(this.tile, home, context.pathQuery);
    if (path) this.startWalking(path, 'shelter');
  }

  private enterShelter(context: VillagerContext): void {
    this.sheltered = true;
    this.intent = 'none';
    this.state = 'idle';
    this.sprite.setVisible(false);
    this.torch.setVisible(false);
    this.bar.update(0, 0, 1);
    this.lastSeenTile = context.home();
  }

  private leaveShelter(context: VillagerContext): void {
    this.sheltered = false;
    this.sprite.setVisible(true);
    const home = context.home();
    this.sprite.setPosition((tileX(home) + 0.5) * TILE, (tileY(home) + 0.5) * TILE);
    this.idleWait = 0;
  }

  /** Aplica el efecto del trabajo terminado sobre el mundo. */
  private finishJob(job: Job, context: VillagerContext): void {
    context.onLife({ kind: 'trabajo', id: this.id, tile: job.tile });
    switch (job.kind) {
      case 'clear': {
        // El premio se lee antes de borrar el prop: depende de qué era.
        const reward = context.jobs.rewardOf(job);
        context.world.prop[job.tile] = PROP.none;
        context.onPropCleared(job.tile);
        context.onMoney(reward);
        break;
      }
      case 'till':
        context.crops.till(job.tile);
        break;
      case 'plant':
        context.crops.plant(job.tile);
        context.onSown();
        break;
      case 'harvest':
        context.crops.harvest(job.tile);
        // Parte se guarda para comer y parte se vende.
        context.onFood(HARVEST.food * this.bonus.harvestFood, this.worldX, this.worldY);
        context.onMoney(HARVEST.money * this.bonus.harvestMoney);
        break;
    }
  }

  // --- Auxiliares --------------------------------------------------------

  /** Levanta niebla al entrar a un tile nuevo, no en cada frame. */
  private lookAround(context: VillagerContext): void {
    const tile = this.tile;
    if (tile === this.lastSeenTile) return;
    this.lastSeenTile = tile;
    context.revealAround(tile);
  }

  private updateTorch(): void {
    // El que está en la torreta no lleva antorcha: la que se ilumina es ella.
    const lit = this.onDuty && !this.sheltered && !this.operating;
    // El halo lo pinta `NightSky` a partir de `torchLit`.
    this.torch.setVisible(lit).setPosition(this.sprite.x, this.sprite.y);
  }

  /** La herramienta sube despacio y cae de golpe, girando desde la mano. */
  private updateTool(): void {
    const shown = this.state === 'working' && this.toolFrame !== null && !this.onDuty && this.visible;
    if (!shown) {
      this.tool?.setVisible(false);
      return;
    }
    this.tool ??= this.sprite.scene.add.image(0, 0, 'herramientas', TOOL.azada).setOrigin(0.5, 15 / 16).setScale(TOOL_SCALE);
    // Mirando a la izquierda se espeja. De espaldas va detrás de la persona.
    const side = this.facing === FACE.left ? -1 : 1;
    const beat = (this.workLeft * SWING.perSecond) % 1;
    // El reloj corre para atrás: de 1 a 0.35 levanta y de ahí a 0 pega.
    const lift = beat > 0.35 ? (1 - beat) / 0.65 : beat / 0.35;
    this.tool
      .setVisible(true)
      .setFrame(this.toolFrame!)
      .setFlipX(side < 0)
      .setDepth(this.facing === FACE.up ? 5.9 : 6.1)
      .setPosition(this.sprite.x + side * 4, this.sprite.y + 4)
      .setAngle(side * (SWING.to + (SWING.from - SWING.to) * lift));
  }

  private startWalking(path: number[], intent: Intent): void {
    this.path = path;
    this.pathStep = 0;
    this.intent = intent;
    this.state = 'walking';
  }

  private stopWalking(): void {
    this.path = [];
    this.pathStep = 0;
    this.intent = 'none';
    this.state = 'idle';
    this.idleWait = 0;
    this.sprite.setFrame(unitFrame(this.sprite, this.facing, 0));
  }

  private arrive(context: VillagerContext): void {
    this.path = [];
    this.pathStep = 0;
    this.sprite.setFrame(unitFrame(this.sprite, this.facing, 0));

    switch (this.intent) {
      case 'job':
        if (!this.job) {
          this.stopWalking();
          return;
        }
        this.state = 'working';
        this.workLeft = context.jobs.durationOf(this.job);
        this.toolFrame = context.toolFor(this.job);
        return;
      case 'shelter':
        this.enterShelter(context);
        return;
      case 'turret':
        this.enterTurret();
        return;
      default:
        this.stopWalking();
    }
  }

  /** Se mete adentro de la torreta: deja de verse y deja de pelear cuerpo a cuerpo. */
  private enterTurret(): void {
    this.operating = true;
    this.intent = 'none';
    this.state = 'idle';
    this.sprite.setVisible(false);
    this.torch.setVisible(false);
    this.bar.update(0, 0, 1);
  }

  /** Voltearon la torreta que tenía reservada. Devuelve true si estaba adentro. */
  loseTurret(): boolean {
    const inside = this.operating;
    this.post = null;
    if (inside) {
      this.leaveTurret();
      this.ousted = true;
    } else this.stopWalking();
    return inside;
  }

  private leaveTurret(): void {
    this.operating = false;
    this.sprite.setVisible(true);
    this.idleWait = 0;
  }

  private face(dx: number, dy: number): void {
    if (Math.abs(dx) > Math.abs(dy)) this.facing = dx > 0 ? FACE.right : FACE.left;
    else this.facing = dy > 0 ? FACE.down : FACE.up;
  }

  /** Alterna los dos frames de caminata de la fila que mira el aldeano. */
  private animateStep(delta: number): void {
    this.stepTimer += delta * 1000;
    if (this.stepTimer >= VILLAGER.stepMs) {
      this.stepTimer = 0;
      this.stepFrame++;
    }
    this.sprite.setFrame(unitFrame(this.sprite, this.facing, this.stepFrame));
  }
}

export class VillagerManager {
  private readonly scene: Phaser.Scene;
  private readonly villagers: Villager[] = [];
  /** Lo que eligió el jugador. En null manda el default de media población. */
  private chosenGuards: number | null = null;
  /** Próximo `id` de aldeano. Nunca se reusa, ni después de una muerte. */
  private nextId = 1;
  /** Lo que aprendió la aldea: lo comparten todos. */
  private readonly bonus: Bonus;

  constructor(scene: Phaser.Scene, bonus: Bonus) {
    this.scene = scene;
    this.bonus = bonus;
  }

  get count(): number {
    return this.villagers.length;
  }

  /**
   * Por defecto hace la guardia la mitad de la aldea, redondeando para abajo, y
   * se ajusta sola cuando cambia la población. Si el jugador elige un número, se
   * respeta ese y deja de seguir a la población.
   */
  get guardCount(): number {
    if (this.chosenGuards === null) return Math.floor(this.villagers.length / 2);
    return Math.min(this.chosenGuards, this.villagers.length);
  }

  /** Suma un aldeano y devuelve su `id`. */
  spawn(tile: number, pace = 1): number {
    const villager = new Villager(this.scene, tile, this.nextId++, this.bonus, pace);
    this.villagers.push(villager);
    this.applyGuards();
    return villager.id;
  }


  toSave(): { villagers: VillagerSave[]; chosenGuards: number | null; nextVillagerId: number } {
    return {
      villagers: this.villagers.map((v) => v.toSave()),
      chosenGuards: this.chosenGuards,
      nextVillagerId: this.nextId,
    };
  }

  /**
   * Vuelve a poblar la aldea desde una partida guardada. El orden importa: los
   * primeros sanos de la lista son los anotados para la guardia (`applyGuards`).
   */
  restore(
    saves: VillagerSave[],
    chosenGuards: number | null,
    nextId: number,
    context: VillagerContext,
  ): void {
    this.nextId = nextId;
    for (const save of saves) {
      const villager = new Villager(this.scene, save.tile, save.id, this.bonus, save.pace ?? 1);
      villager.restore(save, context);
      this.villagers.push(villager);
    }
    this.chosenGuards = chosenGuards;
    this.applyGuards();
  }

  /** Se lleva a un aldeano: lo usa el hambre. Devuelve su `id`, o null si no quedaba ninguno. */
  removeOne(context: VillagerContext): number | null {
    const victim = this.villagers.pop();
    if (!victim) return null;
    victim.destroy(context);
    this.applyGuards();
    return victim.id;
  }

  /** El aldeano visible más cercano a un punto del mundo, o null. Es el click del jugador. */
  villagerAt(x: number, y: number, withinPixels: number): number | null {
    let best: number | null = null;
    let bestGap = withinPixels;
    for (const villager of this.villagers) {
      if (!villager.visible) continue;
      const gap = pixelDistance(x, y, villager.worldX, villager.worldY);
      if (gap > bestGap) continue;
      bestGap = gap;
      best = villager.id;
    }
    return best;
  }

  /** Dónde está un aldeano y si se lo ve, o null si ya no está. */
  positionOf(id: number): { x: number; y: number; visible: boolean } | null {
    const villager = this.villagers.find((v) => v.id === id);
    if (!villager) return null;
    return { x: villager.worldX, y: villager.worldY, visible: villager.visible };
  }

  /** Los que puede repartir `Squads`: de turno, afuera y sin torreta. */
  fighters(): Fighter[] {
    return this.villagers.filter((villager) => villager.available);
  }

  /** Los de guardia afuera y enteros cerca de un punto, del más cercano al más lejano. */
  defendersNear(x: number, y: number, withinPixels: number, except: number): number[] {
    return this.villagers
      .filter((v) => v.id !== except && v.defending)
      .map((v) => ({ id: v.id, gap: pixelDistance(x, y, v.worldX, v.worldY) }))
      .filter((v) => v.gap <= withinPixels)
      .sort((a, b) => a.gap - b.gap)
      .map((v) => v.id);
  }

  /** Cuántos hacen la guardia de noche. Se recorta solo si no alcanza la gente. */
  setGuardCount(count: number): void {
    this.chosenGuards = Phaser.Math.Clamp(count, 0, this.villagers.length);
    this.applyGuards();
  }

  /** Al borrar un área, los que estaban trabajando ahí sueltan lo que tenían. */
  abandonJobsIn(tiles: ReadonlySet<number>): void {
    for (const villager of this.villagers) villager.abandonJobIn(tiles);
  }

  /** Subió la vida máxima: la de cada uno sube en la misma proporción. */
  toughen(factor: number): void {
    for (const villager of this.villagers) villager.toughen(factor);
  }

  /** Cuántos están convalecientes y no pueden trabajar. */
  get woundedCount(): number {
    return this.villagers.filter((v) => v.wounded).length;
  }

  /** Cuántos pasan el día descansando de la guardia de anoche. */
  get restingCount(): number {
    return this.villagers.filter((v) => v.isResting).length;
  }

  /** Amanece: los de la guardia se quedan a descansar y los heridos mejoran. Devuelve los que se curaron. */
  startDay(): number[] {
    const healed: number[] = [];
    for (const villager of this.villagers) {
      if (villager.startDay()) healed.push(villager.id);
    }
    // Los que cayeron anoche dejan su lugar y los que se curaron lo recuperan.
    this.applyGuards();
    return healed;
  }

  /** ¿Algún guardia reservó este puesto, esté yendo o ya adentro? */
  isPostTaken(post: number): boolean {
    return this.villagers.some((villager) => villager.turretPost === post);
  }

  /** Cayó la torreta de este puesto. Devuelve el id del que estaba adentro, o null. */
  turretFell(post: number): number | null {
    const villager = this.villagers.find((v) => v.turretPost === post);
    return villager?.loseTurret() ? villager.id : null;
  }

  /**
   * ¿Hay alguien metido en la torreta de este puesto?
   *
   * Va aparte de `nearestOutside` a propósito: el que opera está adentro y por
   * eso cuenta como `gone`, así que aquella búsqueda no lo ve. Se busca por la
   * reserva y no por distancia: con dos torretas pegadas, un mismo operador
   * alcanzaba para prender las dos.
   */
  isOperating(post: number): boolean {
    return this.villagers.some(
      (villager) => villager.operatingTurret && villager.turretPost === post,
    );
  }

  /**
   * El aldeano a la intemperie más cercano a un punto.
   *
   * Es con quien se cruza un enemigo. Los que están adentro de la cabaña, los
   * heridos y los que operan una torreta no cuentan: estar bajo techo protege.
   */
  nearestOutside(x: number, y: number, withinPixels: number): Target | null {
    let best: Villager | null = null;
    let bestGap = withinPixels;

    for (const villager of this.villagers) {
      if (villager.gone) continue;
      const gap = pixelDistance(x, y, villager.worldX, villager.worldY);
      if (gap > bestGap) continue;
      bestGap = gap;
      best = villager;
    }
    return best;
  }

  /**
   * Anota para la guardia a los primeros de la lista que estén sanos. Si no
   * alcanzan, salen menos.
   */
  private applyGuards(): void {
    let left = this.guardCount;
    for (const villager of this.villagers) {
      villager.guard = left > 0 && !villager.convalescent;
      if (villager.guard) left--;
    }
  }

  update(deltaSeconds: number, context: VillagerContext): void {
    for (const villager of this.villagers) villager.update(deltaSeconds, context);
  }

  /** Recorre las antorchas prendidas, para que la noche les abra un charco de luz. */
  forEachLight(fn: (x: number, y: number) => void): void {
    for (const villager of this.villagers) {
      if (villager.torchLit) fn(villager.worldX, villager.worldY);
    }
  }
}
