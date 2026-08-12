/**
 * Piezas compartidas entre los dos bandos.
 *
 * Aldeanos y enemigos se pegan entre sí, así que ninguno de los dos módulos
 * puede importar al otro sin quedar en círculo. Lo que necesitan en común
 * (a quién se le puede pegar, la barra de vida, medir distancias) vive acá.
 */

import Phaser from 'phaser';
import { TILE } from '../config';

/** Algo a lo que se le puede pegar. */
export interface Target {
  /** Posición en píxeles del mundo. */
  readonly worldX: number;
  readonly worldY: number;
  /** Ya no cuenta como blanco: murió, se retiró o se curó adentro. */
  readonly gone: boolean;
  hurt(amount: number): void;
}

export const pixelDistance = (ax: number, ay: number, bx: number, by: number): number =>
  Math.hypot(ax - bx, ay - by);

/** Distancia en tiles convertida a píxeles, que es como se compara todo acá. */
export const tilesToPixels = (tiles: number): number => tiles * TILE;

/**
 * Barra de vida chiquita sobre una unidad.
 *
 * El asset trae tres frames (llena, media, baja) y no una barra que se acorte,
 * así que la vida se muestra por color y no por largo. Se esconde con la vida
 * al full para no llenar la pantalla de barras.
 */
export class HealthBar {
  private readonly image: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene, depth: number) {
    this.image = scene.add.image(0, 0, 'ui-healthbar', 0).setDepth(depth).setVisible(false);
  }

  update(x: number, y: number, ratio: number): void {
    if (ratio >= 1 || ratio <= 0) {
      this.image.setVisible(false);
      return;
    }
    const frame = ratio > 0.66 ? 0 : ratio > 0.33 ? 1 : 2;
    this.image.setFrame(frame).setPosition(x, y - TILE * 0.7).setVisible(true);
  }

  destroy(): void {
    this.image.destroy();
  }
}

/** Clave de la animación de impacto que crea GameScene. */
export const IMPACT_ANIM = 'impacto';
