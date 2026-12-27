/**
 * Cómo se ve la aldea según lo que aprendió y cuánto creció.
 *
 * Las mejoras se combinan de cualquier manera, así que el arte viene en capas
 * transparentes. En vez de sumarle a cada unidad un sprite más por capa, hay una
 * sola hoja por aldea: una copia de la de base con las capas que correspondan
 * pegadas. Cuando se aprende algo se vuelve a pintar esa copia y todos los que
 * la usan cambian juntos, sin cambiarles la textura.
 */

import Phaser from 'phaser';
import { DECOR, TILE, type SkillId } from '../config';
import type { Tileset } from './tileset';

/** Hojas de la aldea: las usan los aldeanos, las torretas y la cabaña. */
export const SKIN = {
  villager: 'aldea-villager',
  guard: 'aldea-guard',
  turret: 'aldea-turret',
  turretLit: 'aldea-turret-lit',
  cabin: 'aldea-cabin',
} as const;

/** Cuadros de `herramientas`: lo que se ve en la mano del que trabaja. */
export const TOOL = { azada: 0, hoz: 1, hacha: 2, pico: 3 } as const;

interface Layer {
  sheet: string;
  /** Esquina del recorte: mide lo mismo que la hoja de base. */
  x: number;
  y: number;
  when: SkillId | { level: number };
}

const TURRET_LAYERS: Layer[] = [
  { sheet: 'torreta-capas', x: 0, y: 0, when: 'piedra' },
  { sheet: 'torreta-capas', x: 32, y: 0, when: 'virotes' },
  { sheet: 'torreta-capas', x: 64, y: 0, when: 'mira' },
  { sheet: 'torreta-adornos', x: 0, y: 0, when: { level: DECOR.turretLayers[0] } },
  { sheet: 'torreta-adornos', x: 32, y: 0, when: { level: DECOR.turretLayers[1] } },
];

/** `cell` es el lado del cuadro en las hojas de unidades; las construcciones son uno solo. */
const SHEETS: Array<{ key: string; base: string; cell?: number; layers: Layer[] }> = [
  {
    key: SKIN.villager,
    base: 'unit-villager',
    cell: TILE,
    layers: [
      { sheet: 'aldeano-capas', x: 0, y: 0, when: 'paso' },
      { sheet: 'aldeano-capas', x: 0, y: 64, when: 'baqueanos' },
    ],
  },
  {
    key: SKIN.guard,
    base: 'unit-guard',
    cell: TILE,
    layers: [
      { sheet: 'guardia-capas', x: 0, y: 0, when: 'filo' },
      { sheet: 'guardia-capas', x: 0, y: 64, when: 'escudos' },
      { sheet: 'guardia-capas', x: 0, y: 128, when: 'hondas' },
    ],
  },
  { key: SKIN.turret, base: 'building-turret', layers: TURRET_LAYERS },
  { key: SKIN.turretLit, base: 'building-turret-lit', layers: TURRET_LAYERS },
  {
    key: SKIN.cabin,
    base: 'building-cabin',
    layers: [
      { sheet: 'cabana-capas', x: 0, y: 0, when: 'vigas' },
      { sheet: 'cabana-capas', x: 48, y: 0, when: 'escudos' },
      { sheet: 'cabana-adornos', x: 0, y: 0, when: { level: DECOR.cabinLayers[0] } },
      { sheet: 'cabana-adornos', x: 48, y: 0, when: { level: DECOR.cabinLayers[1] } },
    ],
  },
];

const imageOf = (scene: Phaser.Scene, key: string) => scene.textures.get(key).getSourceImage() as HTMLImageElement;

/** Un tile suelto donde dibujar. */
function tileCanvas(): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = TILE;
  canvas.height = TILE;
  return canvas.getContext('2d', { willReadFrequently: true })!;
}

export class Skins {
  private readonly scene: Phaser.Scene;
  private readonly tileset: Tileset;

  /** Arma las hojas sin ninguna capa. Tiene que existir antes que la cabaña y los aldeanos. */
  constructor(scene: Phaser.Scene, tileset: Tileset) {
    this.scene = scene;
    this.tileset = tileset;
    for (const { key, base, cell } of SHEETS) {
      if (scene.textures.exists(key)) continue;
      const { width, height } = imageOf(scene, base);
      const texture = scene.textures.createCanvas(key, width, height);
      if (!texture) throw new Error(`No se pudo crear la hoja ${key}`);
      if (!cell) continue;
      let frame = 0;
      for (let y = 0; y < height; y += cell) {
        for (let x = 0; x < width; x += cell) texture.add(frame++, 0, x, y, cell, cell);
      }
    }
    this.refresh(() => false, 0);
  }

  /** Vuelve a pintar todo con lo aprendido y el nivel de `DECOR.steps` alcanzado. */
  refresh(has: (id: SkillId) => boolean, level: number): void {
    for (const { key, base, layers } of SHEETS) {
      const texture = this.scene.textures.get(key) as Phaser.Textures.CanvasTexture;
      const ctx = texture.getContext();
      const { width, height } = texture;
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(imageOf(this.scene, base), 0, 0);
      for (const { sheet, x, y, when } of layers) {
        const worn = typeof when === 'string' ? has(when) : level >= when.level;
        if (worn) ctx.drawImage(imageOf(this.scene, sheet), x, y, width, height, 0, 0, width, height);
      }
      texture.refresh();
    }
    this.paintFields(has);
  }

  /**
   * El suelo y las plantas cambian por separado, y `crop-wheat` los trae juntos:
   * planta es todo píxel que no sea igual al del suelo arado.
   */
  private paintFields(has: (id: SkillId) => boolean): void {
    const soil = imageOf(this.scene, has('surcos') ? 'terrain-arado-surcos' : 'terrain-arado');
    this.tileset.paint('terrain-arado', 0, soil);

    const plain = tileCanvas();
    plain.drawImage(imageOf(this.scene, 'terrain-arado'), 0, 0);
    const bare = plain.getImageData(0, 0, TILE, TILE).data;

    for (let frame = 0; frame < 3; frame++) {
      const plants = tileCanvas();
      if (has('semilla')) {
        plants.drawImage(imageOf(this.scene, 'trigo-elegido'), -frame * TILE, 0);
      } else {
        plants.drawImage(imageOf(this.scene, 'crop-wheat'), -frame * TILE, 0);
        const image = plants.getImageData(0, 0, TILE, TILE);
        const { data } = image;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] === bare[i] && data[i + 1] === bare[i + 1] && data[i + 2] === bare[i + 2]) data[i + 3] = 0;
        }
        plants.putImageData(image, 0, 0);
      }
      const both = tileCanvas();
      both.drawImage(soil, 0, 0);
      both.drawImage(plants.canvas, 0, 0);
      this.tileset.paint('crop-wheat', frame, both.canvas);
    }
  }
}
