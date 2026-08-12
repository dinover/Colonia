import Phaser from 'phaser';
import { TILE } from '../config';

/**
 * Los assets vienen en spritesheets separados de 16x16. Phaser quiere un único
 * tileset por capa de tilemap, así que acá los recortamos y los pegamos en una
 * sola textura de canvas, guardando el índice de cada frame por nombre.
 */

/** Cada entrada es [clave de la imagen cargada, cantidad de frames horizontales]. */
const SHEETS: Array<[string, number]> = [
  ['terrain-pradera', 4],
  ['terrain-monte', 3],
  ['terrain-cerro', 3],
  ['terrain-rio', 4],
  ['terrain-camino', 4],
  ['terrain-transiciones', 3],
  ['terrain-arado', 1],
  ['crop-wheat', 4],
  ['prop-weed', 2],
  ['prop-tree', 3],
  ['prop-rock', 3],
  ['overlay-fog', 1],
  ['overlay-highlight-valid', 1],
  ['overlay-highlight-invalid', 1],
];

const COLUMNS = 8;

export const TILESET_KEY = 'tileset';

export class Tileset {
  /** Índice de tilemap por nombre "sheet:frame", ej. "terrain-rio:0". */
  readonly index = new Map<string, number>();
  readonly columns = COLUMNS;
  readonly rows: number;

  private readonly canvas: Phaser.Textures.CanvasTexture;
  private readonly scene: Phaser.Scene;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;

    const total = SHEETS.reduce((sum, [, frames]) => sum + frames, 0);
    this.rows = Math.ceil(total / COLUMNS);

    const texture = scene.textures.createCanvas(
      TILESET_KEY,
      COLUMNS * TILE,
      this.rows * TILE,
    );
    if (!texture) throw new Error('No se pudo crear la textura del tileset');
    this.canvas = texture;

    const ctx = this.canvas.getContext();
    ctx.imageSmoothingEnabled = false;

    let slot = 0;
    for (const [key, frames] of SHEETS) {
      const source = scene.textures.get(key).getSourceImage() as CanvasImageSource;
      for (let frame = 0; frame < frames; frame++) {
        const dx = (slot % COLUMNS) * TILE;
        const dy = Math.floor(slot / COLUMNS) * TILE;
        ctx.drawImage(source, frame * TILE, 0, TILE, TILE, dx, dy, TILE, TILE);
        this.index.set(`${key}:${frame}`, slot);
        slot++;
      }
    }

    this.canvas.refresh();
  }

  /** Índice de tilemap de un frame. Lanza si el nombre no existe, para no dibujar basura. */
  at(sheet: string, frame = 0): number {
    const found = this.index.get(`${sheet}:${frame}`);
    if (found === undefined) throw new Error(`Frame desconocido: ${sheet}:${frame}`);
    return found;
  }

  /**
   * Repinta el slot de un frame con otro frame del mismo sheet.
   *
   * Sirve para animar el agua sin tocar los tiles del mapa: en vez de recorrer
   * miles de tiles cada tick, cambiamos el píxel del tileset una sola vez y
   * todos los tiles que lo usan cambian juntos.
   */
  repaint(sheet: string, targetFrame: number, sourceFrame: number): void {
    const slot = this.at(sheet, targetFrame);
    const dx = (slot % COLUMNS) * TILE;
    const dy = Math.floor(slot / COLUMNS) * TILE;

    const source = this.scene.textures.get(sheet).getSourceImage() as CanvasImageSource;
    const ctx = this.canvas.getContext();
    ctx.clearRect(dx, dy, TILE, TILE);
    ctx.drawImage(source, sourceFrame * TILE, 0, TILE, TILE, dx, dy, TILE, TILE);
    this.canvas.refresh();
  }
}
