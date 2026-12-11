import Phaser from 'phaser';
import type { Difficulty } from '../config';

/** Sheets de 16x16 que se combinan en el tileset. */
const TILE_SHEETS = [
  'terrain-pradera',
  'terrain-monte',
  'terrain-cerro',
  'terrain-rio',
  'terrain-camino',
  'terrain-transiciones',
  'terrain-arado',
  'crop-wheat',
  'prop-weed',
  'prop-tree',
  'prop-rock',
  'overlay-fog',
  'overlay-highlight-valid',
  'overlay-highlight-invalid',
];

/** Construcciones: se dibujan como sprites sueltos, no como tiles. */
const BUILDINGS = [
  'building-cabin',
  'building-barracks',
  'building-hut',
  'building-turret',
  'building-bridge',
];

/** Unidades: 2 columnas (frames de caminata) x 4 filas (abajo, arriba, izq, der). */
const UNITS = ['unit-villager', 'unit-hunter', 'unit-guard', 'unit-enemy', 'unit-deer', 'unit-boar'];

export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  preload(): void {
    this.load.setPath('assets');

    for (const key of TILE_SHEETS) this.load.image(key, `${key}.png`);
    for (const key of BUILDINGS) this.load.image(key, `${key}.png`);
    for (const key of UNITS) {
      this.load.spritesheet(key, `${key}.png`, { frameWidth: 16, frameHeight: 16 });
    }

    this.load.image('unit-villager-hurt', 'unit-villager-hurt.png');
    this.load.spritesheet('fx-impact', 'fx-impact.png', { frameWidth: 16, frameHeight: 16 });
    this.load.spritesheet('ui-icons', 'ui-icons.png', { frameWidth: 16, frameHeight: 16 });
    this.load.spritesheet('ui-healthbar', 'ui-healthbar.png', { frameWidth: 16, frameHeight: 6 });
  }

  /**
   * Con `?seed=` en la URL se va directo a jugar ese mapa, sin pasar por el
   * título: es lo que usa "jugar otra vez" y lo que conviene para probar.
   */
  create(): void {
    const params = new URLSearchParams(location.search);
    const seed = params.get('seed');
    if (!seed) {
      this.scene.start('title');
      return;
    }
    const dif = params.get('dif');
    const difficulty: Difficulty = dif === 'facil' || dif === 'dificil' ? dif : 'normal';
    this.scene.start('game', { seed, difficulty });
  }
}
