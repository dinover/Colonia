import Phaser from 'phaser';
import { BIOME, MAP_H, MAP_W, TILE, ZOOM } from '../config';
import { Tileset, TILESET_KEY } from '../render/tileset';
import { generateWorld, idx, inBounds, PROP, type World } from '../world/worldgen';
import { randomSeedString } from '../util/rng';

/** Radio en tiles que la cabaña revela al empezar la partida. */
const INITIAL_REVEAL = 14;

/** Cuántos píxeles tiene que moverse el puntero para contar como arrastre y no como click. */
const DRAG_THRESHOLD = 4;

export class GameScene extends Phaser.Scene {
  private world!: World;
  private tileset!: Tileset;
  private fogLayer!: Phaser.Tilemaps.TilemapLayer;

  private dragging = false;
  private dragMoved = 0;
  private lastPointer = new Phaser.Math.Vector2();

  constructor() {
    super('game');
  }

  create(): void {
    const seed = new URLSearchParams(location.search).get('seed') ?? randomSeedString();
    this.world = generateWorld(seed);
    this.tileset = new Tileset(this);

    this.buildGroundLayer();
    this.buildPropLayer();
    this.buildFogLayer();
    this.placeCabin();

    this.setupCamera();
    this.animateWater();
    this.revealCircle(this.world.cabin.x + 1, this.world.cabin.y + 1, INITIAL_REVEAL);
    this.scene.launch('ui', { seed });
  }

  // --- Capas -------------------------------------------------------------

  /** Crea un tilemap de una sola capa a partir de una matriz de índices. */
  private layerFromData(data: number[][]): Phaser.Tilemaps.TilemapLayer {
    const map = this.make.tilemap({ data, tileWidth: TILE, tileHeight: TILE });
    const tiles = map.addTilesetImage(TILESET_KEY, TILESET_KEY, TILE, TILE, 0, 0);
    if (!tiles) throw new Error('No se pudo registrar el tileset');

    const layer = map.createLayer(0, tiles, 0, 0);
    if (!layer) throw new Error('No se pudo crear la capa del tilemap');
    return layer;
  }

  private buildGroundLayer(): void {
    const { biome, variant } = this.world;
    const data: number[][] = [];

    for (let y = 0; y < MAP_H; y++) {
      const row: number[] = [];
      for (let x = 0; x < MAP_W; x++) {
        const i = idx(x, y);
        const v = variant[i];
        switch (biome[i]) {
          case BIOME.monte:
            row.push(this.tileset.at('terrain-monte', v % 3));
            break;
          case BIOME.cerro:
            row.push(this.tileset.at('terrain-cerro', v % 3));
            break;
          case BIOME.rio:
            row.push(this.tileset.at('terrain-rio', 0));
            break;
          default:
            row.push(this.tileset.at('terrain-pradera', v % 3));
        }
      }
      data.push(row);
    }

    this.layerFromData(data).setDepth(0);
  }

  private buildPropLayer(): void {
    const { prop, variant } = this.world;
    const data: number[][] = [];

    for (let y = 0; y < MAP_H; y++) {
      const row: number[] = [];
      for (let x = 0; x < MAP_W; x++) {
        const i = idx(x, y);
        const v = variant[i];
        switch (prop[i]) {
          case PROP.weed:
            row.push(this.tileset.at('prop-weed', 0));
            break;
          case PROP.tree:
            row.push(this.tileset.at('prop-tree', v % 2));
            break;
          case PROP.rock:
            row.push(this.tileset.at('prop-rock', v % 2));
            break;
          default:
            row.push(-1);
        }
      }
      data.push(row);
    }

    this.layerFromData(data).setDepth(1);
  }

  private buildFogLayer(): void {
    const fog = this.tileset.at('overlay-fog');
    const data: number[][] = [];
    for (let y = 0; y < MAP_H; y++) data.push(new Array<number>(MAP_W).fill(fog));

    this.fogLayer = this.layerFromData(data);
    this.fogLayer.setDepth(10);
  }

  /** Descubre permanentemente un círculo de niebla. */
  private revealCircle(cx: number, cy: number, radius: number): void {
    const r2 = radius * radius;
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy * dy > r2) continue;
        const x = cx + dx;
        const y = cy + dy;
        if (inBounds(x, y)) this.fogLayer.putTileAt(-1, x, y);
      }
    }
  }

  private placeCabin(): void {
    const { cabin } = this.world;
    this.add
      .image(cabin.x * TILE, cabin.y * TILE, 'building-cabin')
      .setOrigin(0, 0)
      .setDepth(5);
  }

  // --- Cámara ------------------------------------------------------------

  private setupCamera(): void {
    const cam = this.cameras.main;
    cam.setZoom(ZOOM);
    cam.setBounds(0, 0, MAP_W * TILE, MAP_H * TILE);
    cam.centerOn((this.world.cabin.x + 1.5) * TILE, (this.world.cabin.y + 1.5) * TILE);
    cam.roundPixels = true;

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.dragging = true;
      this.dragMoved = 0;
      this.lastPointer.set(pointer.x, pointer.y);
    });

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!this.dragging) return;
      const dx = pointer.x - this.lastPointer.x;
      const dy = pointer.y - this.lastPointer.y;
      this.dragMoved += Math.abs(dx) + Math.abs(dy);
      // El puntero se mueve en píxeles de pantalla; el scroll es en píxeles de mundo.
      cam.scrollX -= dx / cam.zoom;
      cam.scrollY -= dy / cam.zoom;
      this.lastPointer.set(pointer.x, pointer.y);
    });

    this.input.on('pointerup', () => {
      this.dragging = false;
    });

    this.input.on(
      'wheel',
      (_p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
        const next = Phaser.Math.Clamp(cam.zoom - Math.sign(dy) * 0.5, 2, 5);
        cam.setZoom(next);
      },
    );
  }

  /** ¿El último gesto fue un arrastre de cámara? Sirve para no confundirlo con un click. */
  wasDrag(): boolean {
    return this.dragMoved > DRAG_THRESHOLD;
  }

  // --- Animación ---------------------------------------------------------

  private animateWater(): void {
    let frame = 0;
    this.time.addEvent({
      delay: 500,
      loop: true,
      callback: () => {
        frame = frame === 0 ? 1 : 0;
        this.tileset.repaint('terrain-rio', 0, frame);
      },
    });
  }
}
