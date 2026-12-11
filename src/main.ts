import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene';
import { EndScene } from './scenes/EndScene';
import { GameScene } from './scenes/GameScene';
import { TitleScene } from './scenes/TitleScene';
import { UiScene } from './scenes/UiScene';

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
