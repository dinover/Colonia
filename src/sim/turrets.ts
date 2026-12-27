/**
 * Torretas.
 *
 * Pegan fuerte y de lejos, pero no disparan solas: necesitan un guardia parado
 * en su puesto. Eso es lo que las hace una decisión y no un botón de ganar —
 * cada torreta ocupa a alguien que si no estaría rondando, y el que la opera
 * queda parado en un lugar fijo, expuesto.
 *
 * El disparo sale como virote (`TurretContext.fire`) y el daño se aplica al
 * llegar, no al soltarlo.
 */

import Phaser from 'phaser';
import { COMBAT, TILE, TURRET } from '../config';
import { tileX, tileY } from '../world/areas';
import { pixelDistance, tilesToPixels, type Target } from './combat';
import type { Bonus } from './knowledge';
import { SKIN } from '../render/skins';

export interface TurretContext {
  /** Lo que aprendió la aldea. */
  bonus: Bonus;
  /** El enemigo más cercano dentro del alcance, o null. */
  nearestEnemy: (x: number, y: number, withinPixels: number) => Target | null;
  /** ¿Hay un guardia adentro operando la torreta de este puesto? */
  hasOperator: (post: number) => boolean;
  /**
   * Dispara un virote desde la torreta. El daño se aplica cuando llega, no al
   * soltarlo: así el golpe coincide con lo que se ve.
   */
  fire: (fromX: number, fromY: number, target: Target, damage: number) => void;
}

/**
 * Dónde está el brasero en `building-turret-lit`, en píxeles desde la esquina
 * del sprite. La luz sale de ahí y no del centro: si no, el halo queda corrido
 * respecto del fuego que se ve. Si cambia el dibujo, cambia esto.
 */
const BRAZIER = { x: 9, y: 6 };

class Turret {
  /** Tile superior izquierdo del footprint. */
  readonly origin: number;
  /** Tile desde donde se la opera. */
  readonly post: number;

  private readonly sprite: Phaser.GameObjects.Image;
  /** Dónde está el brasero: de ahí sale la luz cuando hay alguien adentro. */
  private readonly brazierX: number;
  private readonly brazierY: number;
  private readonly centreX: number;
  private readonly centreY: number;
  private fireIn = 0;
  /** Si en el último update tenía operador: es lo que dice si da luz de noche. */
  private lit = false;

  constructor(scene: Phaser.Scene, origin: number, post: number) {
    this.origin = origin;
    this.post = post;
    this.centreX = (tileX(origin) + TURRET.footprint / 2) * TILE;
    this.centreY = (tileY(origin) + TURRET.footprint / 2) * TILE;

    this.sprite = scene.add
      .image(tileX(origin) * TILE, tileY(origin) * TILE, SKIN.turret)
      .setOrigin(0, 0)
      .setDepth(5);

    this.brazierX = tileX(origin) * TILE + BRAZIER.x;
    this.brazierY = tileY(origin) * TILE + BRAZIER.y;
  }

  destroy(): void {
    this.sprite.destroy();
  }

  /** ¿Tiene a alguien operándola en este momento? */
  manned(context: TurretContext): boolean {
    if (!TURRET.requiresOperator) return true;
    return context.hasOperator(this.post);
  }

  update(delta: number, context: TurretContext): void {
    // El halo se resuelve siempre, antes de cualquier salida temprana: si no,
    // quedaría prendido con la torreta vacía mientras espera la recarga.
    const manned = this.manned(context);
    if (manned !== this.lit) {
      this.sprite.setTexture(manned ? SKIN.turretLit : SKIN.turret);
    }
    this.lit = manned;

    this.fireIn -= delta;
    if (this.fireIn > 0 || !manned) return;

    const enemy = context.nearestEnemy(
      this.centreX,
      this.centreY,
      tilesToPixels(TURRET.rangeTiles * context.bonus.turretRange),
    );
    if (!enemy) return;

    this.fireIn = TURRET.fireSeconds;
    // Sale de la tronera, arriba de la torre, y no del centro del footprint.
    context.fire(
      this.centreX,
      this.centreY - TILE * 0.6,
      enemy,
      COMBAT.enemyDamage * TURRET.damageMultiplier * context.bonus.turretDamage,
    );
  }

  /** El brasero, si la torreta está encendida. */
  lightAt(): { x: number; y: number } | null {
    return this.lit ? { x: this.brazierX, y: this.brazierY } : null;
  }
}

export class TurretManager {
  private readonly scene: Phaser.Scene;
  private readonly turrets: Turret[] = [];

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  get count(): number {
    return this.turrets.length;
  }

  build(origin: number, post: number): void {
    this.turrets.push(new Turret(this.scene, origin, post));
  }

  /** Origen y puesto de cada torreta, para el guardado. */
  toSave(): Array<[number, number]> {
    return this.turrets.map((turret) => [turret.origin, turret.post]);
  }

  /** ¿Este tile es el puesto de alguna torreta? */
  isPost(tile: number): boolean {
    return this.turrets.some((turret) => turret.post === tile);
  }

  /**
   * Puesto de torreta sin reservar más cercano a un punto, o null.
   *
   * Los guardias lo consultan antes de salir a rondar: primero se cubren las
   * torretas, y recién después se patrulla. Se mira la reserva y no si ya hay
   * alguien adentro: al anochecer salen todos juntos de la cabaña, y si "libre"
   * fuera "vacía", todos elegían la misma torreta y se metían ahí.
   */
  freePost(x: number, y: number, taken: (post: number) => boolean): number | null {
    let best: number | null = null;
    let bestGap = Infinity;

    for (const turret of this.turrets) {
      if (taken(turret.post)) continue;
      const gap = pixelDistance(
        x,
        y,
        (tileX(turret.post) + 0.5) * TILE,
        (tileY(turret.post) + 0.5) * TILE,
      );
      if (gap >= bestGap) continue;
      bestGap = gap;
      best = turret.post;
    }
    return best;
  }

  update(deltaSeconds: number, context: TurretContext): void {
    for (const turret of this.turrets) turret.update(deltaSeconds, context);
  }

  /** Recorre las torretas encendidas, para que la noche les abra un charco de luz. */
  forEachLight(fn: (x: number, y: number) => void): void {
    for (const turret of this.turrets) {
      const light = turret.lightAt();
      if (light) fn(light.x, light.y);
    }
  }
}
