/**
 * Enemigos y oleadas.
 *
 * Aparecen de noche en el borde de lo explorado, repartidos alrededor de la
 * aldea, y cada uno viene derecho desde su lado. Si un
 * guardia se les cruza, lo pelean; si pasan al lado de una torreta, la voltean;
 * y si no, siguen hasta la cabaña. Al amanecer los que queden se retiran: la noche es la ventana de
 * peligro y de día el mapa vuelve a estar tranquilo.
 *
 * El blanco se recalcula cada tanto y no en cada frame, porque cada recálculo
 * es un A* y pueden ser muchos.
 */

import Phaser from 'phaser';
import { BOSS, COMBAT, TILE, TURRET, WAVES, type Difficulty } from '../config';
import { findPath, type PathQuery } from '../world/pathfinding';
import { tileX, tileY } from '../world/areas';
import { idx } from '../world/worldgen';
import { hashSeed, Rng } from '../util/rng';
import {
  flashHit,
  HealthBar,
  pixelDistance,
  tilesToPixels,
  unitFrame,
  withinReach,
  type Target,
} from './combat';

/** Filas del spritesheet de unidades. */
const FACE = { down: 0, up: 1, left: 2, right: 3 } as const;

export interface EnemyContext {
  pathQuery: PathQuery;
  /** El aldeano con el que se cruza de cerca, o null. */
  nearestVillager: (x: number, y: number, withinPixels: number) => Target | null;
  /** La torreta en pie que tiene al lado del camino, o null. */
  nearestTurret: (x: number, y: number, withinPixels: number) => Target | null;
  /** La cabaña: es a lo que vienen. */
  cabin: () => Target;
  /** Próximo tile hacia la cabaña por la línea que sale de `from`, o -1 si no hay camino. */
  stepHome: (tile: number, from: number) => number;
  /** A cuántos pasos de la cabaña quedó un tile. */
  stepsHome: (tile: number) => number;
  showImpact: (x: number, y: number) => void;
  /** Golpe a la cabaña: la escena decide cuánto se sacude la cámara. */
  onCabinHit: (boss: boolean) => void;
}

/** Lo que se guarda de un enemigo: dónde está, cuánta vida le queda y si es el jefe. */
export interface EnemySave {
  x: number;
  y: number;
  hp: number;
  boss: boolean;
}

class Enemy implements Target {
  private readonly sprite: Phaser.GameObjects.Sprite;
  private readonly bar: HealthBar;
  /** Dos puntitos rojos por encima de la niebla: se los ve venir antes de verlos. */
  private readonly eyes: Phaser.GameObjects.Image;
  readonly boss: boolean;
  private readonly maxHp: number;

  private hp: number;
  private path: number[] = [];
  private pathStep = 0;
  private repathIn = 0;
  private attackIn = 0;
  private facing: number = FACE.down;
  private stepTimer = 0;
  private stepFrame = 0;
  private victim: Target | null = null;
  private retired = false;
  /** De dónde arrancó a marchar: define su línea hasta la aldea. -1 si hay que fijarla. */
  private lane = -1;
  /** Tile al que va marchando, o -1. Se elige uno nuevo recién al llegar. */
  private heading = -1;
  /** Corrimiento propio respecto del centro del tile: dos en el mismo no se tapan. */
  private readonly offsetX = (Math.random() - 0.5) * 2 * COMBAT.crowdOffset * TILE;
  private readonly offsetY = (Math.random() - 0.5) * 2 * COMBAT.crowdOffset * TILE;

  constructor(scene: Phaser.Scene, tile: number, boss = false) {
    const x = (tileX(tile) + 0.5) * TILE;
    const y = (tileY(tile) + 0.5) * TILE;
    this.boss = boss;
    this.maxHp = COMBAT.enemyHp * (boss ? BOSS.hpMultiplier : 1);
    this.hp = this.maxHp;

    this.sprite = scene.add.sprite(x, y, 'unit-enemy', 0).setDepth(6);
    if (boss) this.sprite.setScale(BOSS.scale).setTint(0xc8506a);
    this.bar = new HealthBar(scene, 7);
    // Por encima de la niebla y del oscurecido: es lo único que se ve de ellos
    // mientras vienen por la parte sin explorar.
    this.eyes = scene.add
      .image(x, y, 'ojos')
      .setDepth(11.6)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(boss ? BOSS.scale : 1);
  }

  get worldX(): number {
    return this.sprite.x;
  }

  get worldY(): number {
    return this.sprite.y;
  }

  get gone(): boolean {
    return this.retired || this.hp <= 0;
  }

  get tile(): number {
    return idx(Math.floor(this.sprite.x / TILE), Math.floor(this.sprite.y / TILE));
  }

  hurt(amount: number): void {
    if (this.hp <= 0) return;
    this.hp -= amount;
    flashHit(this.sprite, this.boss ? 0xc8506a : undefined);
  }

  toSave(): EnemySave {
    return { x: Math.round(this.sprite.x), y: Math.round(this.sprite.y), hp: this.hp, boss: this.boss };
  }

  /** Lo deja donde y como estaba en la partida guardada. */
  place(x: number, y: number, hp: number): void {
    this.sprite.setPosition(x, y);
    this.hp = hp;
  }

  /** ¿Cayó peleando? Los que se retiran al amanecer no cuentan como abatidos. */
  get killed(): boolean {
    return this.hp <= 0;
  }

  destroy(): void {
    this.retired = true;
    this.sprite.destroy();
    this.eyes.destroy();
    this.bar.destroy();
  }

  update(delta: number, context: EnemyContext): void {
    this.attackIn -= delta;
    this.repathIn -= delta;

    if (this.repathIn <= 0) {
      this.repathIn = COMBAT.repathSeconds;
      this.chooseTarget(context);
    }

    const hunting = this.victim !== null && !this.victim.gone;

    if (hunting) {
      // Lo sacaron de su línea: al terminar arma una nueva desde donde quedó.
      this.lane = -1;
      this.heading = -1;
      if (withinReach(this.worldX, this.worldY, this.victim!)) this.strike(this.victim!, context);
      else this.followPath(delta);
    } else {
      this.marchHome(delta, context);
    }

    this.bar.update(this.worldX, this.worldY, this.hp / this.maxHp);
    this.updateEyes();
  }

  /** Los ojos siguen a la cabeza según para dónde mira, y parpadean cada tanto. */
  private updateEyes(): void {
    const scale = this.boss ? BOSS.scale : 1;
    const blink = Math.random() < 0.01;
    this.eyes
      .setPosition(this.sprite.x, this.sprite.y - 3 * scale)
      .setVisible(this.facing !== FACE.up && !blink);
  }

  /**
   * Elige a quién ir.
   *
   * Vienen a voltear la cabaña; solo se desvían si se cruzan a un aldeano o una
   * torreta de cerca, y hasta ahí van con A*, que a esa distancia es barato. El
   * aldeano va primero: el que está golpeando una torreta se da vuelta si lo
   * vienen a pelear. El viaje
   * hasta la aldea, en cambio, sale por el campo de distancias: son 60 tiles o
   * más y un A* para eso es carísimo.
   */
  private chooseTarget(context: EnemyContext): void {
    const villager = context.nearestVillager(
      this.worldX,
      this.worldY,
      tilesToPixels(COMBAT.encounterTiles),
    );

    this.victim =
      villager ?? context.nearestTurret(this.worldX, this.worldY, tilesToPixels(TURRET.sightTiles));
    if (!this.victim) return;

    // El centro de la torreta no se pisa, pero `findPath` acepta un destino
    // ocupado y al llegar al lado ya la tiene a tiro.
    const goal = idx(Math.floor(this.victim.worldX / TILE), Math.floor(this.victim.worldY / TILE));
    const path = findPath(this.tile, goal, context.pathQuery);
    if (path) {
      this.path = path;
      this.pathStep = 0;
    } else this.victim = null;
  }

  private strike(victim: Target, context: EnemyContext): void {
    if (this.attackIn > 0) return;
    this.attackIn = COMBAT.attackSeconds;
    victim.hurt(COMBAT.enemyDamage * (this.boss ? BOSS.damageMultiplier : 1));
    context.showImpact(victim.worldX, victim.worldY);
    if (victim === context.cabin()) context.onCabinHit(this.boss);
  }

  /** Persigue a su blanco por el camino que le calculó el A*. */
  private followPath(delta: number): void {
    if (this.pathStep >= this.path.length) return;

    const target = this.path[this.pathStep];
    if (this.stepTowards(delta, target)) this.pathStep++;
  }

  /**
   * Va hacia la aldea siguiendo el campo de distancias, tile a tile, y al
   * llegar se pone a golpear la cabaña hasta voltearla.
   */
  private marchHome(delta: number, context: EnemyContext): void {
    const cabin = context.cabin();
    if (withinReach(this.worldX, this.worldY, cabin)) {
      this.strike(cabin, context);
      return;
    }

    if (this.lane < 0) this.lane = this.tile;
    // Si levantaron algo encima del tile al que iba, ese ya no sirve.
    if (this.heading < 0 || context.stepsHome(this.heading) < 0) {
      this.heading = context.stepHome(this.tile, this.lane);
      if (this.heading < 0) return;
    }
    if (this.stepTowards(delta, this.heading)) this.heading = -1;
  }

  /** Avanza hacia el centro de un tile. Devuelve true si lo alcanzó. */
  private stepTowards(delta: number, target: number): boolean {
    const tx = (tileX(target) + 0.5) * TILE + this.offsetX;
    const ty = (tileY(target) + 0.5) * TILE + this.offsetY;

    const dx = tx - this.sprite.x;
    const dy = ty - this.sprite.y;
    const gap = Math.hypot(dx, dy);
    const move = COMBAT.enemySpeed * (this.boss ? BOSS.speedMultiplier : 1) * TILE * delta;

    if (gap <= move) {
      this.sprite.setPosition(tx, ty);
      return true;
    }

    this.sprite.x += (dx / gap) * move;
    this.sprite.y += (dy / gap) * move;
    this.face(dx, dy);
    this.animateStep(delta);
    return false;
  }

  private face(dx: number, dy: number): void {
    if (Math.abs(dx) > Math.abs(dy)) this.facing = dx > 0 ? FACE.right : FACE.left;
    else this.facing = dy > 0 ? FACE.down : FACE.up;
  }

  private animateStep(delta: number): void {
    this.stepTimer += delta * 1000;
    if (this.stepTimer >= 180) {
      this.stepTimer = 0;
      this.stepFrame++;
    }
    this.sprite.setFrame(unitFrame(this.sprite, this.facing, this.stepFrame));
  }
}

/**
 * Qué noches son de riesgo y cuántos vienen.
 *
 * Las noches de riesgo salen de la semilla y no del juego: el mismo mapa tiene
 * el mismo calendario, y guardar la partida no necesita guardarlo. Cuántos
 * vienen sí depende del juego, de la población al caer la noche.
 */
export class WaveCalendar {
  /** Por noche (índice = número de noche): ¿es de riesgo? */
  private readonly risky: boolean[] = [];

  constructor(seed: string) {
    // Rng propio: sortear el calendario no le mueve el azar a nadie más.
    const rng = new Rng(hashSeed(`${seed}:oleadas`));
    let night = 1;
    let risk = true;
    while (night < WAVES.finalNight) {
      const run = rng.pick(risk ? WAVES.riskRuns : WAVES.calmRuns);
      for (let i = 0; i < run && night < WAVES.finalNight; i++) this.risky[night++] = risk;
      risk = !risk;
    }
    // La calma antes de la tormenta: la última noche se anuncia sola.
    this.risky[WAVES.finalNight - 1] = false;
    this.risky[WAVES.finalNight] = true;
  }

  get finalNight(): number {
    return WAVES.finalNight;
  }

  isFinalNight(night: number): boolean {
    return night === WAVES.finalNight;
  }

  isRisky(night: number): boolean {
    return this.risky[night] === true;
  }

  /**
   * Cuántos enemigos vienen esa noche con esa población, sin contar al jefe.
   * Cero si la noche es de calma o si la aldea es tan chica que no llega a
   * `minSize`. La última noche viene siempre.
   */
  sizeFor(night: number, population: number, difficulty: Difficulty): number {
    if (!this.isRisky(night)) return 0;
    const raw = Math.max(0, Math.floor(population / WAVES.villagersPerEnemy) - WAVES.discount);
    const size = Math.round(raw * WAVES.scale[difficulty]);
    if (this.isFinalNight(night)) return Math.max(WAVES.finalMin, Math.round(size * WAVES.finalWaveScale));
    return size >= WAVES.minSize ? size : 0;
  }

  /** Noches que faltan para la próxima de riesgo: 0 si es esta, null si no queda ninguna. */
  nightsUntilRisk(night: number): number | null {
    for (let n = night; n <= WAVES.finalNight; n++) {
      if (this.isRisky(n)) return n - night;
    }
    return null;
  }
}

export class EnemyManager {
  private readonly scene: Phaser.Scene;
  private readonly enemies: Enemy[] = [];
  private lastWaveNight = 0;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  get count(): number {
    return this.enemies.length;
  }

  get lastWave(): number {
    return this.lastWaveNight;
  }

  /**
   * Larga una invasión de `size` enemigos, más el jefe si `boss`. Cuántos y
   * cuándo lo decide `WaveCalendar`.
   *
   * A cada uno le toca un sector distinto alrededor de la aldea, así no llegan
   * amontonados. `spawnPoint` recibe el ángulo y la pone la escena, que es la que
   * sabe qué terreno hay; devuelve null si no encontró dónde, y en ese caso el
   * enemigo simplemente no aparece.
   */
  startNight(
    night: number,
    size: number,
    boss: boolean,
    spawnPoint: (angle: number, chief: boolean) => number | null,
  ): number {
    let spawned = 0;
    const total = size + (boss ? 1 : 0);
    const turn = Math.random();
    for (let i = 0; i < total; i++) {
      const chief = boss && i === size;
      const tile = spawnPoint((turn + (i + Math.random() * 0.6) / total) * Math.PI * 2, chief);
      if (tile === null) continue;
      this.enemies.push(new Enemy(this.scene, tile, chief));
      spawned++;
    }

    if (spawned > 0) this.lastWaveNight = night;
    return spawned;
  }

  toSave(): EnemySave[] {
    return this.enemies.filter((enemy) => !enemy.gone).map((enemy) => enemy.toSave());
  }

  /** Devuelve al mapa a los que estaban en pie al guardar, a mitad de la noche. */
  restore(saves: EnemySave[], lastWave: number): void {
    for (const save of saves) {
      const tile = idx(Math.floor(save.x / TILE), Math.floor(save.y / TILE));
      const enemy = new Enemy(this.scene, tile, save.boss);
      enemy.place(save.x, save.y, save.hp);
      this.enemies.push(enemy);
    }
    this.lastWaveNight = lastWave;
  }

  /** Al amanecer los que sobrevivieron se retiran. */
  clear(): void {
    for (const enemy of this.enemies) enemy.destroy();
    this.enemies.length = 0;
  }

  /** Los que siguen en pie, para que la guardia se reparta. */
  threats(): Array<{ target: Target; boss: boolean }> {
    return this.enemies.filter((enemy) => !enemy.gone).map((enemy) => ({ target: enemy, boss: enemy.boss }));
  }

  /** El enemigo más cercano a un punto, para que los guardias sepan a quién ir. */
  nearest(x: number, y: number, withinPixels: number): Target | null {
    let best: Enemy | null = null;
    let bestGap = withinPixels;

    for (const enemy of this.enemies) {
      if (enemy.gone) continue;
      const gap = pixelDistance(x, y, enemy.worldX, enemy.worldY);
      if (gap > bestGap) continue;
      bestGap = gap;
      best = enemy;
    }
    return best;
  }

  /**
   * `onKilled` avisa de cada caído en combate, con su posición, para el humo y
   * para la cuenta del final. Los que se retiran al amanecer no pasan por acá.
   */
  update(
    deltaSeconds: number,
    context: EnemyContext,
    onKilled: (x: number, y: number, boss: boolean) => void,
  ): void {
    for (const enemy of this.enemies) {
      if (!enemy.gone) enemy.update(deltaSeconds, context);
    }

    // Los caídos y los que ya entraron se sacan recién acá, para no modificar
    // la lista mientras se la recorre.
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i];
      if (!enemy.gone) continue;
      if (enemy.killed) onKilled(enemy.worldX, enemy.worldY, enemy.boss);
      enemy.destroy();
      this.enemies.splice(i, 1);
    }
  }
}
