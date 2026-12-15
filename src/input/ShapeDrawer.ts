/**
 * Arrastre de campos y caminos.
 *
 * Se arrastra con el botón izquierdo de un punto a otro y sale una forma:
 *
 * - `rect`, para los campos: el rectángulo entero entre las dos esquinas. Se
 *   probaron también líneas sueltas formando un polígono y un lazo a mano
 *   alzada: daban más control pero eran incómodos, y el garabato terminaba en
 *   campos con formas que nadie quería. El rectángulo se entiende sin que nadie
 *   lo explique.
 * - `path`, para los caminos: una L entre los dos puntos, con un solo codo.
 *   Hacia dónde dobla lo decide el primer tramo del arrastre: si arranca hacia
 *   el costado va primero en horizontal. Con eso alcanza para rodear un campo
 *   en dos trazos, y una curva más se arma con otro trazo que empalma.
 *
 * Lo único propio de acá es armar el conjunto de tiles. Si sirve o no lo
 * decide quien lo recibe (`AreaManager` o `RoadNetwork`).
 */

import Phaser from 'phaser';
import { TILE } from '../config';
import { idx, inBounds } from '../world/worldgen';
import type { TileCheck } from '../world/areas';

export type Shape = 'rect' | 'path';

export interface ShapeDrawerCallbacks {
  /** Dice si la forma sirve. Se llama en cada cambio, para la vista previa. */
  evaluate: (tiles: ReadonlySet<number>) => TileCheck;
  /** Se llama en cada cambio de la forma para repintar la vista previa. */
  onPreview: (check: TileCheck | null) => void;
  /** Se llama al soltar con una forma válida. */
  onCommit: (check: TileCheck & { ok: true }) => void;
  /** Se llama al soltar con una forma inválida, con el motivo. */
  onReject: (reason: string) => void;
}

interface Point {
  x: number;
  y: number;
}

export class ShapeDrawer {
  private readonly scene: Phaser.Scene;
  private readonly callbacks: ShapeDrawerCallbacks;

  private shape: Shape = 'rect';
  private drawing = false;
  private start: Point = { x: 0, y: 0 };
  private current: Point = { x: 0, y: 0 };
  /** Por dónde sale el camino: lo fija el primer tile que se aleja del inicio. */
  private firstAxis: 'x' | 'y' | null = null;

  constructor(scene: Phaser.Scene, callbacks: ShapeDrawerCallbacks) {
    this.scene = scene;
    this.callbacks = callbacks;
  }

  isDrawing(): boolean {
    return this.drawing;
  }

  setShape(shape: Shape): void {
    this.cancel();
    this.shape = shape;
  }

  /** Descarta la forma en curso y limpia la vista previa. */
  cancel(): void {
    if (!this.drawing) return;
    this.drawing = false;
    this.callbacks.onPreview(null);
  }

  // --- Puntero -----------------------------------------------------------

  pointerDown(pointer: Phaser.Input.Pointer): void {
    const tile = this.tileUnder(pointer);
    if (!tile) return;

    this.drawing = true;
    this.start = tile;
    this.current = tile;
    this.firstAxis = null;
    this.refresh();
  }

  pointerMove(pointer: Phaser.Input.Pointer): void {
    if (!this.drawing) return;
    const tile = this.tileUnder(pointer);
    if (!tile) return;
    if (tile.x === this.current.x && tile.y === this.current.y) return;

    this.current = tile;
    const dx = Math.abs(tile.x - this.start.x);
    const dy = Math.abs(tile.y - this.start.y);
    // Volver al punto de partida deja elegir de nuevo hacia dónde dobla.
    if (dx === 0 && dy === 0) this.firstAxis = null;
    else if (this.firstAxis === null) this.firstAxis = dx >= dy ? 'x' : 'y';
    this.refresh();
  }

  pointerUp(): void {
    if (!this.drawing) return;
    this.drawing = false;
    this.callbacks.onPreview(null);

    // Un click suelto no es un error, es que no llegó a arrastrar nada.
    if (this.start.x === this.current.x && this.start.y === this.current.y) return;

    const check = this.callbacks.evaluate(this.tiles());
    if (check.ok) this.callbacks.onCommit(check);
    else this.callbacks.onReject(check.reason);
  }

  // --- Interno -----------------------------------------------------------

  /** Tile bajo el puntero, o null si cae fuera del mapa. */
  private tileUnder(pointer: Phaser.Input.Pointer): Point | null {
    const world = pointer.positionToCamera(this.scene.cameras.main) as Phaser.Math.Vector2;
    const x = Math.floor(world.x / TILE);
    const y = Math.floor(world.y / TILE);
    return inBounds(x, y) ? { x, y } : null;
  }

  private tiles(): Set<number> {
    return this.shape === 'rect' ? this.rect() : this.path();
  }

  private rect(): Set<number> {
    const x0 = Math.min(this.start.x, this.current.x);
    const x1 = Math.max(this.start.x, this.current.x);
    const y0 = Math.min(this.start.y, this.current.y);
    const y1 = Math.max(this.start.y, this.current.y);

    const tiles = new Set<number>();
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) tiles.add(idx(x, y));
    }
    return tiles;
  }

  /** La L de inicio a fin, 4-conexa: cada tile pega con el anterior por un lado. */
  private path(): Set<number> {
    const { start, current } = this;
    const corner = this.firstAxis === 'y' ? { x: start.x, y: current.y } : { x: current.x, y: start.y };

    const tiles = new Set<number>();
    // Cada tramo es recto: o cambia x o cambia y, nunca los dos.
    const walk = (from: Point, to: Point): void => {
      const sx = Math.sign(to.x - from.x);
      const sy = Math.sign(to.y - from.y);
      let x = from.x;
      let y = from.y;
      tiles.add(idx(x, y));
      while (x !== to.x || y !== to.y) {
        x += sx;
        y += sy;
        tiles.add(idx(x, y));
      }
    };
    walk(start, corner);
    walk(corner, current);
    return tiles;
  }

  private refresh(): void {
    this.callbacks.onPreview(this.callbacks.evaluate(this.tiles()));
  }
}
