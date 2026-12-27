/**
 * Piezas compartidas entre los dos bandos.
 *
 * Aldeanos y enemigos se pegan entre sí, así que ninguno de los dos módulos
 * puede importar al otro sin quedar en círculo. Lo que necesitan en común
 * (a quién se le puede pegar, la barra de vida, medir distancias) vive acá.
 */

import Phaser from 'phaser';
import { COMBAT, TILE } from '../config';

/** Algo a lo que se le puede pegar. */
export interface Target {
  /** Posición en píxeles del mundo. */
  readonly worldX: number;
  readonly worldY: number;
  /** Ya no cuenta como blanco: murió, se retiró o se curó adentro. */
  readonly gone: boolean;
  /** Cuánto ocupa desde su centro, en tiles. Falta en las personas, que son un punto. */
  readonly radius?: number;
  hurt(amount: number): void;
}

export const pixelDistance = (ax: number, ay: number, bx: number, by: number): number =>
  Math.hypot(ax - bx, ay - by);

/** ¿Está a tiro de golpe? A una construcción se le pega en la pared, no en el centro. */
export const withinReach = (x: number, y: number, target: Target): boolean =>
  pixelDistance(x, y, target.worldX, target.worldY) <=
  tilesToPixels(COMBAT.reachTiles + (target.radius ?? 0));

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

/**
 * Cuadro de una hoja de unidad según para dónde mira y el paso de la caminata.
 *
 * La disposición se lee del tamaño del PNG en vez de fijarla: las hojas de la
 * v1 traen 2 cuadros por dirección y las de la v2 traen 4, y así el código
 * anda con cualquiera de las dos. Hojas de 4 filas: una fila por dirección
 * (abajo, arriba, izquierda, derecha) y una columna por paso. Tiras de una
 * fila (el herido): un cuadro por dirección si hay 4, y si no, el único que hay.
 */
export function unitFrame(
  sprite: Phaser.GameObjects.Sprite,
  facing: number,
  step: number,
): number {
  const source = sprite.texture.getSourceImage();
  const columns = Math.max(1, Math.floor(source.width / TILE));
  const rows = Math.max(1, Math.floor(source.height / TILE));
  if (rows >= 4) return facing * columns + (step % columns);
  return columns >= 4 ? facing : 0;
}

/** Cuánto dura el destello blanco de un golpe, en milisegundos. */
const HIT_FLASH_MS = 70;

/**
 * Destello blanco de un par de frames sobre quien recibe un golpe.
 *
 * Es lo que hace que un golpe se sienta, aunque el sprite no tenga animación
 * de daño. `tint` es el tinte de base al que vuelve, para el jefe.
 */
export function flashHit(
  sprite: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image,
  tint?: number,
): void {
  if (!sprite.active) return;
  sprite.setTintFill(0xffffff);
  sprite.scene.time.delayedCall(HIT_FLASH_MS, () => {
    if (!sprite.active) return;
    if (tint === undefined) sprite.clearTint();
    else sprite.setTint(tint);
  });
}

/** Clave de la animación de impacto que crea GameScene. */
export const IMPACT_ANIM = 'impacto';

/** Clave del parpadeo de la llama de la antorcha. Ver `Effects`. */
export const TORCH_ANIM = 'antorcha-llama';
