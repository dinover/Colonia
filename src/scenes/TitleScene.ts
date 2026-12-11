import Phaser from 'phaser';
import { WAVES, type Difficulty } from '../config';
import { Effects } from '../render/fx';
import { randomSeedString } from '../util/rng';

/**
 * Pantalla de título.
 *
 * Elige semilla y dificultad y arranca la partida. Con `?seed=` en la URL se
 * saltea (ver `BootScene`): es lo que usan "jugar otra vez" y las pruebas.
 */

const DIFFICULTIES: Array<{ key: Difficulty; label: string }> = [
  { key: 'facil', label: 'fácil' },
  { key: 'normal', label: 'normal' },
  { key: 'dificil', label: 'difícil' },
];

const BUTTON: Phaser.Types.GameObjects.Text.TextStyle = {
  fontFamily: 'monospace',
  fontSize: '16px',
  color: '#f4ecd8',
  backgroundColor: '#3a2e28',
  padding: { x: 12, y: 7 },
};

export class TitleScene extends Phaser.Scene {
  private seed = '';
  private difficulty: Difficulty = 'normal';
  private seedText!: Phaser.GameObjects.Text;
  private difficultyButtons: Phaser.GameObjects.Text[] = [];

  constructor() {
    super('title');
  }

  create(): void {
    Effects.buildTextures(this);
    this.seed = randomSeedString();
    this.difficultyButtons = [];
    const { width, height } = this.scale;
    const cx = width / 2;

    this.cameras.main.setBackgroundColor('#120c0e');

    // Una fogata en el medio y brasas que suben: es de noche y algo se acerca.
    this.add
      .image(cx, height * 0.36, 'luz-antorcha')
      .setScale(7)
      .setAlpha(0.55)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.add
      .particles(0, 0, 'chispa', {
        x: { min: 0, max: width },
        y: height + 10,
        speedY: { min: -70, max: -25 },
        speedX: { min: -12, max: 12 },
        lifespan: { min: 4000, max: 9000 },
        frequency: 70,
        scale: { min: 1, max: 2.5 },
        alpha: { start: 0.9, end: 0 },
        tint: [0xffd27a, 0xf0a040, 0xff7a30],
        blendMode: Phaser.BlendModes.ADD,
      });

    const title = this.add
      .text(cx, height * 0.3, 'COLONIA', {
        fontFamily: 'monospace',
        fontSize: '84px',
        fontStyle: 'bold',
        color: '#f4c860',
        stroke: '#2a1408',
        strokeThickness: 12,
      })
      .setOrigin(0.5)
      .setShadow(0, 6, '#000000', 10, true, true);
    this.tweens.add({
      targets: title,
      y: title.y - 6,
      duration: 2400,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    this.add
      .text(
        cx,
        height * 0.3 + 64,
        `cultivá de día · resistí de noche · aguantá ${WAVES.finalWave} oleadas`,
        { fontFamily: 'monospace', fontSize: '16px', color: '#cbbfa8' },
      )
      .setOrigin(0.5);

    const rowY = height * 0.56;
    DIFFICULTIES.forEach((option, i) => {
      const button = this.add
        .text(cx + (i - 1) * 130, rowY, option.label, BUTTON)
        .setOrigin(0.5)
        .setInteractive({ useHandCursor: true })
        .on('pointerdown', () => this.pickDifficulty(option.key));
      button.setData('key', option.key);
      this.difficultyButtons.push(button);
    });
    this.pickDifficulty(this.difficulty);

    this.seedText = this.add
      .text(cx - 20, rowY + 52, '', { fontFamily: 'monospace', fontSize: '14px', color: '#cbbfa8' })
      .setOrigin(0.5);
    this.add
      .text(cx + 130, rowY + 52, 'otra', { ...BUTTON, fontSize: '13px', padding: { x: 8, y: 4 } })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.rerollSeed());
    this.rerollSeed(this.seed);

    const start = this.add
      .text(cx, rowY + 120, 'EMPEZAR', {
        ...BUTTON,
        fontSize: '26px',
        fontStyle: 'bold',
        color: '#1a1210',
        backgroundColor: '#f4c860',
        padding: { x: 28, y: 12 },
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.begin())
      .on('pointerover', () => start.setScale(1.06))
      .on('pointerout', () => start.setScale(1));

    this.add
      .text(
        cx,
        height - 28,
        'arrastrá para crear áreas de cultivo · poné torretas · elegí cuántos hacen guardia',
        { fontFamily: 'monospace', fontSize: '12px', color: '#8a7f75' },
      )
      .setOrigin(0.5);

    this.input.keyboard?.once('keydown-ENTER', () => this.begin());
  }

  private pickDifficulty(key: Difficulty): void {
    this.difficulty = key;
    for (const button of this.difficultyButtons) {
      const selected = button.getData('key') === key;
      button.setBackgroundColor(selected ? '#8a5a30' : '#3a2e28');
      button.setColor(selected ? '#fff4d8' : '#a89f94');
    }
  }

  private rerollSeed(seed = randomSeedString()): void {
    this.seed = seed;
    this.seedText.setText(`semilla ${seed}`);
  }

  private begin(): void {
    this.cameras.main.fadeOut(400, 0, 0, 0);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start('game', { seed: this.seed, difficulty: this.difficulty });
    });
  }
}
