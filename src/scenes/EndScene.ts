import Phaser from 'phaser';
import type { Difficulty } from '../config';

/** Lo que se cuenta a lo largo de la partida para el resumen del final. */
export interface RunStats {
  days: number;
  wavesSurvived: number;
  totalWaves: number;
  enemiesKilled: number;
  foodHarvested: number;
  population: number;
  starved: number;
  turrets: number;
}

export interface EndData {
  victory: boolean;
  stats: RunStats;
  seed: string;
  difficulty: Difficulty;
}

/**
 * Cartel del final, por encima del mundo.
 *
 * Para empezar de nuevo se recarga la página en vez de reiniciar las escenas:
 * `GameScene` arma mucho estado en sus campos y Phaser reusa la misma
 * instancia al reiniciarla, así que cada campo olvidado sería un bug de "la
 * segunda partida arranca rara". Recargar es instantáneo y no deja nada atrás.
 */
export class EndScene extends Phaser.Scene {
  constructor() {
    super('end');
  }

  create(data: EndData): void {
    const { width, height } = this.scale;
    const cx = width / 2;

    const shade = this.add.rectangle(0, 0, width, height, 0x0a0608, 0).setOrigin(0, 0);
    this.tweens.add({ targets: shade, fillAlpha: 0.72, duration: 900 });

    const panel = this.add.container(cx, height / 2).setAlpha(0);
    const title = data.victory ? 'LA ALDEA RESISTIÓ' : 'LA CABAÑA CAYÓ';
    const color = data.victory ? '#f4c860' : '#e0574a';
    const { stats } = data;
    const subtitle = data.victory
      ? `aguantaste las ${stats.totalWaves} oleadas`
      : `cayó en el día ${stats.days} · ${stats.wavesSurvived} de ${stats.totalWaves} oleadas resistidas`;

    panel.add(
      this.add
        .text(0, -150, title, {
          fontFamily: 'monospace',
          fontSize: '52px',
          fontStyle: 'bold',
          color,
          stroke: '#1a1210',
          strokeThickness: 10,
        })
        .setOrigin(0.5)
        .setShadow(0, 5, '#000000', 8, true, true),
    );
    panel.add(
      this.add
        .text(0, -96, subtitle, { fontFamily: 'monospace', fontSize: '17px', color: '#f4ecd8' })
        .setOrigin(0.5),
    );

    const lines = [
      ['días', stats.days],
      ['enemigos abatidos', stats.enemiesKilled],
      ['comida cosechada', stats.foodHarvested],
      ['aldeanos al final', stats.population],
      ['muertos de hambre', stats.starved],
      ['torretas', stats.turrets],
    ] as const;
    lines.forEach(([label, value], i) => {
      const y = -48 + i * 26;
      panel.add(
        this.add
          .text(-150, y, label, { fontFamily: 'monospace', fontSize: '15px', color: '#a89f94' })
          .setOrigin(0, 0.5),
      );
      panel.add(
        this.add
          .text(150, y, String(value), { fontFamily: 'monospace', fontSize: '15px', color: '#f4ecd8' })
          .setOrigin(1, 0.5),
      );
    });

    panel.add(this.button(-110, 140, 'jugar otra vez', '#f4c860', '#1a1210', () => this.again(data)));
    panel.add(this.button(110, 140, 'nueva partida', '#3a2e28', '#f4ecd8', () => this.fresh()));

    this.tweens.add({ targets: panel, alpha: 1, duration: 700, delay: 300 });
  }

  private button(
    x: number,
    y: number,
    label: string,
    background: string,
    color: string,
    onClick: () => void,
  ): Phaser.GameObjects.Text {
    const button = this.add
      .text(x, y, label, {
        fontFamily: 'monospace',
        fontSize: '17px',
        color,
        backgroundColor: background,
        padding: { x: 14, y: 9 },
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    button.on('pointerdown', onClick);
    button.on('pointerover', () => button.setScale(1.06));
    button.on('pointerout', () => button.setScale(1));
    return button;
  }

  /** Mismo mapa y misma dificultad: la semilla va en la URL y Boot la toma. */
  private again(data: EndData): void {
    const params = new URLSearchParams({ seed: data.seed, dif: data.difficulty });
    location.search = params.toString();
  }

  /** Vuelve al título, sin semilla en la URL. */
  private fresh(): void {
    location.href = location.pathname;
  }
}
