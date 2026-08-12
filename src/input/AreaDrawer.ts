/**
 * Dibujo de áreas de cultivo.
 *
 * Se arrastra con el botón izquierdo de una esquina a la otra y sale un
 * rectángulo. Se probó también con líneas sueltas formando un polígono y con un
 * lazo a mano alzada: los dos daban más control pero eran incómodos de usar, y
 * el garabato terminaba en áreas casi todas borde. El rectángulo se entiende sin
 * que nadie lo explique, que para esto vale más.
 *
 * Lo único propio de acá es armar el conjunto de tiles del borde: el interior lo
 * resuelve el flood fill de `areas.ts` y la validación (niebla, río,
 * construcciones, superposición) es la misma para cualquier forma.
 */

import Phaser from 'phaser';
import { TILE } from '../config';
import { idx, inBounds } from '../world/worldgen';
import type { AreaCheck, AreaManager } from '../world/areas';

/** Lado mínimo del rectángulo: con menos de 3 no queda nada encerrado. */
const MIN_SIDE = 3;

export interface AreaDrawerCallbacks {
  /** Se llama en cada cambio del rectángulo para repintar la vista previa. */
  onPreview: (check: AreaCheck | null) => void;
  /** Se llama al soltar con un rectángulo válido. */
  onCommit: (check: AreaCheck & { ok: true }) => void;
  /** Se llama al soltar con un rectángulo inválido, con el motivo. */
  onReject: (reason: string) => void;
}

export class AreaDrawer {
  private readonly scene: Phaser.Scene;
  private readonly areas: AreaManager;
  private readonly callbacks: AreaDrawerCallbacks;

  private drawing = false;
  private start = { x: 0, y: 0 };
  private current = { x: 0, y: 0 };

  constructor(scene: Phaser.Scene, areas: AreaManager, callbacks: AreaDrawerCallbacks) {
    this.scene = scene;
    this.areas = areas;
    this.callbacks = callbacks;
  }

  isDrawing(): boolean {
    return this.drawing;
  }

  /** Descarta el rectángulo en curso y limpia la vista previa. */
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
    this.refresh();
  }

  pointerMove(pointer: Phaser.Input.Pointer): void {
    if (!this.drawing) return;
    const tile = this.tileUnder(pointer);
    if (!tile) return;
    if (tile.x === this.current.x && tile.y === this.current.y) return;

    this.current = tile;
    this.refresh();
  }

  pointerUp(): void {
    if (!this.drawing) return;
    this.drawing = false;
    this.callbacks.onPreview(null);

    if (this.width() < MIN_SIDE || this.height() < MIN_SIDE) {
      // Un click suelto cae acá: no es un error, es que no llegó a dibujar nada.
      if (this.width() > 1 || this.height() > 1) {
        this.callbacks.onReject(`el área mínima es de ${MIN_SIDE}x${MIN_SIDE} tiles`);
      }
      return;
    }

    const check = this.areas.evaluate(this.border());
    if (check.ok) this.callbacks.onCommit(check);
    else this.callbacks.onReject(check.reason);
  }

  // --- Interno -----------------------------------------------------------

  private width(): number {
    return Math.abs(this.current.x - this.start.x) + 1;
  }

  private height(): number {
    return Math.abs(this.current.y - this.start.y) + 1;
  }

  /** Tile bajo el puntero, o null si cae fuera del mapa. */
  private tileUnder(pointer: Phaser.Input.Pointer): { x: number; y: number } | null {
    const world = pointer.positionToCamera(this.scene.cameras.main) as Phaser.Math.Vector2;
    const x = Math.floor(world.x / TILE);
    const y = Math.floor(world.y / TILE);
    return inBounds(x, y) ? { x, y } : null;
  }

  /** Tiles del perímetro del rectángulo, que es por donde va el camino. */
  private border(): Set<number> {
    const x0 = Math.min(this.start.x, this.current.x);
    const x1 = Math.max(this.start.x, this.current.x);
    const y0 = Math.min(this.start.y, this.current.y);
    const y1 = Math.max(this.start.y, this.current.y);

    const tiles = new Set<number>();
    const add = (x: number, y: number): void => {
      if (inBounds(x, y)) tiles.add(idx(x, y));
    };

    for (let x = x0; x <= x1; x++) {
      add(x, y0);
      add(x, y1);
    }
    for (let y = y0; y <= y1; y++) {
      add(x0, y);
      add(x1, y);
    }
    return tiles;
  }

  private refresh(): void {
    this.callbacks.onPreview(this.areas.evaluate(this.border()));
  }
}
