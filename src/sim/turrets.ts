/**
 * Torretas.
 *
 * Pegan fuerte y de lejos, pero no disparan solas: necesitan un guardia parado
 * en su puesto. Eso es lo que las hace una decisión y no un botón de ganar —
 * cada torreta ocupa a alguien que si no estaría rondando, y el que la opera
 * queda parado en un lugar fijo, expuesto.
 *
 * El disparo es instantáneo: se descuenta la vida y se dibuja el impacto sobre
 * el enemigo. No hay proyectil que viaje.
 */

import Phaser from 'phaser';
import { COMBAT, TILE, TURRET } from '../config';
import { tileX, tileY } from '../world/areas';
import { pixelDistance, tilesToPixels, type Target } from './combat';

export interface TurretContext {
  /** El enemigo más cercano dentro del alcance, o null. */
  nearestEnemy: (x: number, y: number, withinPixels: number) => Target | null;
  /** ¿Hay un aldeano de turno parado en este puesto? */
  hasOperator: (x: number, y: number) => boolean;
  showImpact: (x: number, y: number) => void;
}

class Turret {
  /** Tile superior izquierdo del footprint. */
  readonly origin: number;
  /** Tile desde donde se la opera. */
  readonly post: number;

  private readonly sprite: Phaser.GameObjects.Image;
  /** Halo que se prende cuando hay alguien adentro: es cómo se ve que está en uso. */
  private readonly light: Phaser.GameObjects.Image;
  private readonly centreX: number;
  private readonly centreY: number;
  private fireIn = 0;

  constructor(scene: Phaser.Scene, origin: number, post: number) {
    this.origin = origin;
    this.post = post;
    this.centreX = (tileX(origin) + TURRET.footprint / 2) * TILE;
    this.centreY = (tileY(origin) + TURRET.footprint / 2) * TILE;

    this.sprite = scene.add
      .image(tileX(origin) * TILE, tileY(origin) * TILE, 'building-turret')
      .setOrigin(0, 0)
      .setDepth(5);

    // Por encima del oscurecido de la noche, como la antorcha del guardia.
    this.light = scene.add
      .image(this.centreX, this.centreY, 'luz-antorcha')
      .setDepth(11.5)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setVisible(false);
  }

  destroy(): void {
    this.sprite.destroy();
    this.light.destroy();
  }

  /** ¿Tiene a alguien operándola en este momento? */
  manned(context: TurretContext): boolean {
    if (!TURRET.requiresOperator) return true;
    return context.hasOperator((tileX(this.post) + 0.5) * TILE, (tileY(this.post) + 0.5) * TILE);
  }

  update(delta: number, context: TurretContext): void {
    // El halo se resuelve siempre, antes de cualquier salida temprana: si no,
    // quedaría prendido con la torreta vacía mientras espera la recarga.
    const manned = this.manned(context);
    this.light.setVisible(manned);

    this.fireIn -= delta;
    if (this.fireIn > 0 || !manned) return;

    const enemy = context.nearestEnemy(
      this.centreX,
      this.centreY,
      tilesToPixels(TURRET.rangeTiles),
    );
    if (!enemy) return;

    this.fireIn = TURRET.fireSeconds;
    enemy.hurt(COMBAT.enemyDamage * TURRET.damageMultiplier);
    context.showImpact(enemy.worldX, enemy.worldY);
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

  /** ¿Este tile es el puesto de alguna torreta? */
  isPost(tile: number): boolean {
    return this.turrets.some((turret) => turret.post === tile);
  }

  /**
   * Puesto de torreta sin operar más cercano a un punto, o null.
   *
   * Los guardias lo consultan antes de salir a rondar: primero se cubren las
   * torretas, y recién después se patrulla.
   */
  freePost(x: number, y: number, context: TurretContext): number | null {
    let best: number | null = null;
    let bestGap = Infinity;

    for (const turret of this.turrets) {
      if (turret.manned(context)) continue;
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
}
