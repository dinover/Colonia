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
 * de noche patrullan con una antorcha en vez de tocar los cultivos.
 */

import Phaser from 'phaser';
import { COMBAT, HARVEST, TILE, VILLAGER } from '../config';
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
import type { Job, JobBoard } from './jobs';

/** Filas del spritesheet de unidades. */
const FACE = { down: 0, up: 1, left: 2, right: 3 } as const;

/** Segundos que espera un aldeano sin nada que hacer antes de volver a fijarse. */
const IDLE_RETRY = 0.8;

/** Texturas del aldeano común y del que está de guardia. */
const SKIN = { villager: 'unit-villager', guard: 'unit-guard' } as const;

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
  /** Adónde mandar a un guardia a rondar. */
  patrolTarget: () => number | null;
  /** Puesto de torreta sin reservar más cercano, o null si ya tienen todas a alguien. */
  freeTurretPost: (x: number, y: number) => number | null;
  isRoad: (tile: number) => boolean;
  /** ¿Este tile ya está sin niebla? */
  isRevealed: (tile: number) => boolean;
  /** El aldeano pisó un tile nuevo y ve a su alrededor. */
  revealAround: (tile: number) => void;
  /** El enemigo más cercano al que salir a interceptar, o null. */
  nearestEnemy: (x: number, y: number, withinPixels: number) => Target | null;
  showImpact: (x: number, y: number) => void;
  /** Un guardia cayó herido y se retira a curarse. */
  onWounded: () => void;
  onMoney: (amount: number) => void;
  /** Comida cosechada; la posición es para que la cosecha suene donde pasó. */
  onFood: (amount: number, x: number, y: number) => void;
  /** Un prop dejó de existir y hay que borrarlo del render. */
  onPropCleared: (tile: number) => void;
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
  readonly sprite: Phaser.GameObjects.Sprite;
  /** Halo de la antorcha; solo se ve de noche y solo en guardias. */
  private readonly torchLight: Phaser.GameObjects.Image;
  private readonly torch: Phaser.GameObjects.Sprite;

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
  /** Último tile pisado, para levantar niebla una vez por tile y no por frame. */
  private lastSeenTile = -1;

  private readonly bar: HealthBar;
  private hp = COMBAT.villagerHp;
  /** Días de juego que le faltan para volver a estar entero. */
  private woundedDays = 0;
  private attackIn = 0;
  private foe: Target | null = null;

  constructor(scene: Phaser.Scene, tile: number) {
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
    // Por encima del oscurecido de noche, para que abra un charco de luz.
    this.torchLight = scene.add
      .image(x, y, 'luz-antorcha')
      .setDepth(11.5)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setVisible(false);
  }

  /** ¿Está anotado para la guardia? De día sigue siendo un aldeano más. */
  get guard(): boolean {
    return this.assigned;
  }

  /** De turno, afuera y entero: es a quien los enemigos van a buscar. */
  get defending(): boolean {
    return this.onDuty && !this.gone;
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
    // Terminó el turno (amaneció o lo desanotaron): la torreta queda para otro.
    if (!onDuty) this.post = null;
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

  /** ¿Está en condiciones de trabajar o pelear? */
  get fit(): boolean {
    return !this.wounded;
  }

  hurt(amount: number): void {
    if (this.wounded) return;
    this.hp -= amount;
    flashHit(this.sprite);
  }

  /**
   * Pasa un día.
   *
   * El que llegó lastimado pero en pie se repone de un día para el otro; el que
   * cayó necesita sus días de convalecencia. Sin lo primero, un guardia que
   * zafó de milagro arrastraba esa vida para siempre y a la tercera noche era
   * carne de cañón.
   */
  advanceHealing(): void {
    if (!this.wounded) {
      this.hp = COMBAT.villagerHp;
      return;
    }

    this.woundedDays--;
    if (this.woundedDays > 0) return;

    this.hp = COMBAT.villagerHp;
    this.sprite.setTexture(SKIN.villager);
    this.sprite.setFrame(unitFrame(this.sprite, this.facing, 0));
    this.idleWait = 0;
  }

  destroy(context: VillagerContext): void {
    if (this.job) context.jobs.unclaim(this.job);
    this.sprite.destroy();
    this.torch.destroy();
    this.torchLight.destroy();
    this.bar.destroy();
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
    this.attackIn -= delta;
    this.updateDuty(context);

    // Caer herido corta cualquier cosa que estuviera haciendo.
    if (this.hp <= 0 && !this.wounded) this.fall(context);

    // Adentro de la torreta no hace nada más: no sale a pelear, la maneja.
    if (this.operating) {
      if (context.isNight() && this.onDuty) {
        this.updateTorch();
        return;
      }
      this.leaveTurret();
    }

    if (this.sheltered) {
      // Un herido no sale hasta curarse, pase lo que pase afuera.
      if (this.wounded) return;
      // Los demás siguen guardados hasta que amanece o hasta que los anotan.
      if (context.isNight() && !this.assigned) return;
      this.leaveShelter(context);
    }

    this.lookAround(context);

    if (this.updateFight(delta, context)) {
      this.updateTorch();
      return;
    }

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
    this.bar.update(this.worldX, this.worldY, this.hp / COMBAT.villagerHp);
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

    if (!this.foe || this.foe.gone) {
      // El que va a cubrir una torreta no se desvía a cazar: adentro pega el
      // triple y de más lejos. Solo se defiende si se le vienen encima.
      const sight = this.post === null ? COMBAT.guardSightTiles : COMBAT.encounterTiles;
      this.foe = context.nearestEnemy(this.worldX, this.worldY, tilesToPixels(sight));
    }
    if (!this.foe) return false;

    const gap = pixelDistance(this.worldX, this.worldY, this.foe.worldX, this.foe.worldY);
    if (gap <= tilesToPixels(COMBAT.reachTiles)) {
      if (this.attackIn <= 0) {
        this.attackIn = COMBAT.attackSeconds;
        this.foe.hurt(COMBAT.enemyDamage * COMBAT.villagerDamageMultiplier);
        context.showImpact(this.foe.worldX, this.foe.worldY);
      }
      this.bar.update(this.worldX, this.worldY, this.hp / COMBAT.villagerHp);
      return true;
    }

    // Todavía lejos: encarar. Se repite el camino seguido porque el otro se mueve.
    if (this.intent !== 'fight' || this.pathStep >= this.path.length) {
      const goal = idx(
        Math.floor(this.foe.worldX / TILE),
        Math.floor(this.foe.worldY / TILE),
      );
      const path = findPath(this.tile, goal, context.patrolQuery);
      if (path) this.startWalking(path, 'fight');
    }

    this.updateWalking(delta, context);
    this.bar.update(this.worldX, this.worldY, this.hp / COMBAT.villagerHp);
    return true;
  }

  /** Lo dejaron sin vida: se retira a la cabaña a convalecer unos días. */
  private fall(context: VillagerContext): void {
    this.woundedDays = COMBAT.woundedHealDays;
    this.hp = 0;
    this.foe = null;
    this.post = null;
    if (this.job) {
      context.jobs.unclaim(this.job);
      this.job = null;
    }
    this.sprite.setTexture('unit-villager-hurt');
    this.sprite.setFrame(unitFrame(this.sprite, this.facing, 0));
    this.enterShelter(context);
    context.onWounded();
  }

  // --- Estados -----------------------------------------------------------

  private updateIdle(delta: number, context: VillagerContext): void {
    this.idleWait -= delta;
    if (this.idleWait > 0) return;
    this.idleWait = IDLE_RETRY;

    if (context.isNight()) {
      if (this.onDuty) this.takePostOrPatrol(context);
      else this.retireForTheNight(context);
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
    const tx = (tileX(target) + 0.5) * TILE;
    const ty = (tileY(target) + 0.5) * TILE;

    let speed = VILLAGER.speed * TILE;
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
    // vuelve al trabajo.
    if (
      (this.intent === 'shelter' || this.intent === 'patrol' || this.intent === 'turret') &&
      !night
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
   * Manda al guardia a otro punto de lo ya explorado.
   *
   * Usa `patrolQuery`, que no deja pisar niebla: un guardia no explora, recorre
   * lo conocido. Como el camino cuesta menos que el pasto, el A* lo hace ir por
   * los bordes pavimentados cuando le quedan de paso.
   */
  private goPatrol(context: VillagerContext): void {
    const target = context.patrolTarget();
    if (target === null || target === this.tile) return;

    const path = findPath(this.tile, target, context.patrolQuery);
    if (path) this.startWalking(path, 'patrol');
  }

  private retireForTheNight(context: VillagerContext): void {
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
    this.foe = null;
    this.sprite.setVisible(false);
    this.torch.setVisible(false);
    this.torchLight.setVisible(false);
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
        break;
      case 'harvest':
        context.crops.harvest(job.tile);
        // Parte se guarda para comer y parte se vende.
        context.onFood(HARVEST.food, this.worldX, this.worldY);
        context.onMoney(HARVEST.money);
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
    this.torch.setVisible(lit).setPosition(this.sprite.x, this.sprite.y);
    this.torchLight.setVisible(lit).setPosition(this.sprite.x, this.sprite.y);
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
    this.foe = null;
    this.sprite.setVisible(false);
    this.torch.setVisible(false);
    this.torchLight.setVisible(false);
    this.bar.update(0, 0, 1);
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

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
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

  spawn(tile: number): void {
    this.villagers.push(new Villager(this.scene, tile));
    this.applyGuards();
  }

  /** Se lleva a un aldeano: lo usa el hambre. Devuelve false si no quedaba ninguno. */
  removeOne(context: VillagerContext): boolean {
    const victim = this.villagers.pop();
    if (!victim) return false;
    victim.destroy(context);
    this.applyGuards();
    return true;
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

  /** Cuántos están convalecientes y no pueden trabajar. */
  get woundedCount(): number {
    return this.villagers.filter((v) => v.wounded).length;
  }

  /** Cuántos están en condiciones de trabajar. */
  get fitCount(): number {
    return this.villagers.filter((v) => v.fit).length;
  }

  /** Pasa un día de convalecencia para todos los heridos. */
  advanceHealing(): void {
    for (const villager of this.villagers) villager.advanceHealing();
  }

  /** ¿Algún guardia reservó este puesto, esté yendo o ya adentro? */
  isPostTaken(post: number): boolean {
    return this.villagers.some((villager) => villager.turretPost === post);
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

  private applyGuards(): void {
    const guards = this.guardCount;
    this.villagers.forEach((villager, i) => {
      villager.guard = i < guards;
    });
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
