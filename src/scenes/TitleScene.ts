import Phaser from 'phaser';
import { WAVES, type Difficulty } from '../config';
import { Effects } from '../render/fx';
import { randomSeedString } from '../util/rng';
import { readSave, type SaveData } from '../save/savegame';
import { COLOR, FONT, Panel, textStyle, UiButton } from '../ui/kit';

/**
 * Pantalla de título.
 *
 * Elige semilla y dificultad y arranca la partida, o sigue la guardada si hay
 * una. Con `?seed=` en la URL se saltea (ver `BootScene`): es lo que usan
 * "jugar otra vez" y las pruebas.
 */

const DIFFICULTIES: Array<{ key: Difficulty; label: string }> = [
  { key: 'facil', label: 'fácil' },
  { key: 'normal', label: 'normal' },
  { key: 'dificil', label: 'difícil' },
];

export class TitleScene extends Phaser.Scene {
  private seed = '';
  private difficulty: Difficulty = 'normal';
  private seedText!: Phaser.GameObjects.Text;
  private difficultyButtons: Array<{ key: Difficulty; button: UiButton }> = [];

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
        fontFamily: FONT.display,
        fontSize: '96px',
        resolution: 2,
        letterSpacing: 6,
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
        textStyle(17, { fontFamily: FONT.display, fontStyle: 'italic', color: COLOR.muted }),
      )
      .setOrigin(0.5);

    // Las opciones van en un panel: sueltas sobre el fondo parecían un formulario.
    const rowY = height * 0.58;
    new Panel(this, cx, rowY + 30, 420, 132);
    this.add
      .text(cx, rowY - 20, 'DIFICULTAD', textStyle(10, { color: COLOR.muted, letterSpacing: 2 }))
      .setOrigin(0.5);
    DIFFICULTIES.forEach((option, i) => {
      const button = new UiButton(this, cx + (i - 1) * 126, rowY + 10, {
        width: 116,
        height: 34,
        label: option.label,
        onClick: () => this.pickDifficulty(option.key),
      });
      this.difficultyButtons.push({ key: option.key, button });
    });
    this.pickDifficulty(this.difficulty);

    this.seedText = this.add
      .text(cx - 40, rowY + 62, '', textStyle(13, { color: COLOR.muted }))
      .setOrigin(0.5);
    new UiButton(this, cx + 130, rowY + 62, {
      width: 64,
      height: 26,
      label: 'otra',
      fontSize: 12,
      onClick: () => this.rerollSeed(),
    });
    this.rerollSeed(this.seed);

    // Con partida guardada, seguirla es lo principal y empezar otra pasa abajo.
    const save = readSave();
    if (save) {
      const resume = new UiButton(this, cx, rowY + 140, {
        width: 240,
        height: 52,
        label: 'CONTINUAR',
        fontSize: 24,
        onClick: () => this.resume(save),
      });
      resume.setSelected(true);
      this.add
        .text(cx, rowY + 176, this.describeSave(save), textStyle(12, { color: COLOR.muted }))
        .setOrigin(0.5);
      new UiButton(this, cx, rowY + 218, {
        width: 200,
        height: 36,
        label: 'nueva partida',
        fontSize: 15,
        onClick: () => this.begin(),
      });
      this.add
        .text(cx, rowY + 246, 'la guardada se reemplaza cuando se guarde la nueva', textStyle(11, { color: COLOR.faint }))
        .setOrigin(0.5);
      this.input.keyboard?.once('keydown-ENTER', () => this.resume(save));
    } else {
      const start = new UiButton(this, cx, rowY + 140, {
        width: 240,
        height: 52,
        label: 'EMPEZAR',
        fontSize: 24,
        onClick: () => this.begin(),
      });
      // El botón principal va marcado en oro desde el principio: es el único camino.
      start.setSelected(true);
      this.input.keyboard?.once('keydown-ENTER', () => this.begin());
    }

    this.add
      .text(
        cx,
        height - 28,
        'marcá campos y trazá caminos · poné torretas · elegí cuántos hacen guardia',
        textStyle(12, { color: COLOR.faint }),
      )
      .setOrigin(0.5);

  }

  /** Una línea con lo que se va a continuar: cuándo, en qué día y con qué mapa. */
  private describeSave(save: SaveData): string {
    const minutes = Math.max(0, Math.round((Date.now() - save.savedAt) / 60000));
    let ago = 'recién';
    if (minutes >= 60 * 24) ago = `hace ${Math.round(minutes / (60 * 24))} d`;
    else if (minutes >= 60) ago = `hace ${Math.round(minutes / 60)} h`;
    else if (minutes > 0) ago = `hace ${minutes} min`;
    const difficulty = DIFFICULTIES.find((d) => d.key === save.difficulty)?.label ?? save.difficulty;
    return `día ${save.colony.day}  ·  ${difficulty}  ·  semilla ${save.seed}  ·  guardada ${ago}`;
  }

  private resume(save: SaveData): void {
    this.cameras.main.fadeOut(400, 0, 0, 0);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start('game', { seed: save.seed, difficulty: save.difficulty, save });
    });
  }

  private pickDifficulty(key: Difficulty): void {
    this.difficulty = key;
    for (const option of this.difficultyButtons) option.button.setSelected(option.key === key);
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
