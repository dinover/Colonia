import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene';
import { EndScene } from './scenes/EndScene';
import { GameScene } from './scenes/GameScene';
import { TitleScene } from './scenes/TitleScene';
import { UiScene } from './scenes/UiScene';

/**
 * La letra de la interfaz se carga antes de crear el juego: Phaser dibuja cada
 * texto una vez en un canvas y no se entera si la fuente llega después, así
 * que los textos de la primera pantalla quedarían con la del sistema.
 */
function loadFont(): Promise<unknown> {
  const font = new FontFace('Press Start 2P', 'url(assets/fonts/PressStart2P.ttf)');
  // Los tipos de DOM de este TypeScript no declaran `add`, aunque todos los navegadores lo tienen.
  (document.fonts as unknown as { add(face: FontFace): void }).add(font);
  // Si no carga, el juego arranca igual con la letra de respaldo.
  return font.load().catch(() => undefined);
}

function start(): Phaser.Game {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: '#2b2320',
    pixelArt: true,
    roundPixels: true,
    scale: {
      // El tamaño explícito evita que Phaser arranque con un canvas de 0x0 cuando
      // el layout del parent todavía no se resolvió.
      width: window.innerWidth,
      height: window.innerHeight,
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    scene: [BootScene, TitleScene, GameScene, UiScene, EndScene],
  });
  // Expuesto solo para inspeccionar el estado desde la consola durante el desarrollo.
  (window as unknown as { colonia: Phaser.Game }).colonia = game;
  return game;
}

void loadFont().then(start);
