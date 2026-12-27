import Phaser from 'phaser';
import type { Difficulty } from '../config';

/** Sheets de 16x16 que se combinan en el tileset. */
const TILE_SHEETS = [
  'terrain-pradera',
  'terrain-monte',
  'terrain-cerro',
  'terrain-rio',
  'terrain-camino',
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
  // La torreta con alguien adentro: brasero prendido y tronera iluminada.
  'building-turret-lit',
  'building-bridge',
];

/**
 * Unidades: 4 filas (abajo, arriba, izq, der) y una columna por cuadro de
 * caminata. Las nuevas traen 4 y las viejas 2; `unitFrame` se adapta a las dos.
 */
const UNITS = ['unit-villager', 'unit-hunter', 'unit-guard', 'unit-enemy', 'unit-deer', 'unit-boar'];

export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  preload(): void {
    this.load.setPath('assets');

    for (const key of TILE_SHEETS) this.load.image(key, `${key}.png`);
    // Bordes entre biomas: no va en el tileset, los combina `render/borders.ts`.
    this.load.image('terrain-bordes', 'terrain-bordes.png');
    for (const key of BUILDINGS) this.load.image(key, `${key}.png`);
    for (const key of UNITS) {
      this.load.spritesheet(key, `${key}.png`, { frameWidth: 16, frameHeight: 16 });
    }

    // Lo que aprende la aldea (tanda 9) y los detalles al crecer (tanda 10). Las
    // capas van como imagen entera: las recorta `render/skins.ts`.
    for (const key of [
      'terrain-arado-surcos',
      'trigo-elegido',
      'guardia-capas',
      'aldeano-capas',
      'torreta-capas',
      'torreta-adornos',
      'cabana-capas',
      'cabana-adornos',
      'virote-hierro',
      'piedra-honda',
    ]) {
      this.load.image(key, `${key}.png`);
    }
    for (const key of [
      'herramientas',
      'saberes-objetos',
      'olla-comun',
      'deco-casa',
      'deco-campo',
      'deco-camino',
      'deco-torre',
      'gallina',
      'ui-pestana',
    ]) {
      this.load.spritesheet(key, `${key}.png`, { frameWidth: 16, frameHeight: 16 });
    }
    this.load.spritesheet('saberes-grandes', 'saberes-grandes.png', { frameWidth: 32, frameHeight: 32 });

    // Spritesheet aunque la v1 sea un solo cuadro: la v2 trae uno por dirección.
    this.load.spritesheet('unit-villager-hurt', 'unit-villager-hurt.png', { frameWidth: 16, frameHeight: 16 });
    // Antorcha y virote: si faltan, `Effects.buildTextures` dibuja unos de respaldo.
    this.load.spritesheet('antorcha', 'antorcha.png', { frameWidth: 16, frameHeight: 16 });
    this.load.image('virote', 'virote.png');
    this.load.spritesheet('fx-impact', 'fx-impact.png', { frameWidth: 16, frameHeight: 16 });
    this.load.spritesheet('ui-healthbar', 'ui-healthbar.png', { frameWidth: 16, frameHeight: 6 });
    // Interfaz: `ui/kit.ts` los usa como nine-slice si están, y si no dibuja.
    this.load.image('ui-panel', 'ui-panel.png');
    this.load.spritesheet('ui-boton', 'ui-boton.png', { frameWidth: 16, frameHeight: 16 });
    this.load.spritesheet('ui-iconos', 'ui-iconos.png', { frameWidth: 16, frameHeight: 16 });
    // La barra de la aldea (tanda 8): ver `ui/bar.ts` y `ui/help.ts`.
    for (const key of ['ui-barra', 'ui-poste', 'ui-cielo-marco', 'ui-vida', 'ui-ayuda', 'ui-ayuda-punta', 'ui-tecla']) {
      this.load.image(key, `${key}.png`);
    }
    for (const [key, frameWidth, frameHeight] of [
      ['ui-orden', 32, 32],
      ['ui-iconos-grandes', 24, 24],
      ['ui-iconos-chicos', 16, 16],
      ['ui-cielo', 56, 32],
      ['ui-astros', 12, 12],
      ['ui-etiqueta', 16, 12],
      ['ui-marcas', 8, 8],
      ['ui-saber', 32, 32],
      ['saberes-iconos', 24, 24],
    ] as const) {
      this.load.spritesheet(key, `${key}.png`, { frameWidth, frameHeight });
    }
    // Logo de la tanda 6: si falta, el título sale con letras.
    this.load.image('titulo', 'titulo.png');
  }

  /**
   * Con `?seed=` en la URL se va directo a jugar ese mapa, sin pasar por el
   * título: es lo que usa "repetir semilla" y lo que conviene para probar.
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
