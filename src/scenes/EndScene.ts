import Phaser from 'phaser';
import { WAVES, type Difficulty } from '../config';
import { COLOR, fitText, Panel, textStyle, UiButton } from '../ui/kit';

/** Lo que se cuenta a lo largo de la partida para el resumen del final. */
export interface RunStats {
  days: number;
  wavesSurvived: number;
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
    const color = data.victory ? COLOR.gold : COLOR.bad;
    // El resumen va en un panel: sobre el mapa oscurecido los números flotaban.
    panel.add(new Panel(this, 0, 20, 440, 200));
    const { stats } = data;
    const subtitle = data.victory
      ? `aguantaste las ${WAVES.finalNight} noches y ${invasions(stats.wavesSurvived)}`
      : `cayó en el día ${stats.days} de ${WAVES.finalNight} · ${invasions(stats.wavesSurvived)} resistidas`;

    panel.add(
      fitText(
        this.add
          .text(0, -150, title, textStyle(54, { color, stroke: '#140c08', strokeThickness: 8 }))
          .setOrigin(0.5)
          .setShadow(0, 5, '#000000', 8, true, true),
        width - 24,
      ),
    );
    panel.add(fitText(this.add.text(0, -100, subtitle, textStyle(18, { color: COLOR.muted })).setOrigin(0.5), width - 24));

    const lines = [
      ['días', stats.days],
      ['enemigos abatidos', stats.enemiesKilled],
      ['comida cosechada', stats.foodHarvested],
      ['aldeanos al final', stats.population],
      ['muertos de hambre', stats.starved],
      ['torretas', stats.turrets],
    ] as const;
    lines.forEach(([label, value], i) => {
      const y = -42 + i * 25;
      panel.add(
        this.add
          .text(-196, y, label, textStyle(14, { color: COLOR.muted }))
          .setOrigin(0, 0.5),
      );
      panel.add(
        this.add
          .text(196, y, String(value), textStyle(16))
          .setOrigin(1, 0.5),
      );
    });

    const again = this.button(-120, 160, 'repetir semilla', () => this.again(data));
    // El de seguir va marcado: es lo que casi siempre se quiere.
    again.setSelected(true);
    panel.add(again);
    panel.add(this.button(120, 160, 'volver al menú', () => this.fresh()));

    this.tweens.add({ targets: panel, alpha: 1, duration: 700, delay: 300 });
  }

  private button(x: number, y: number, label: string, onClick: () => void): UiButton {
    return new UiButton(this, x, y, { width: 220, height: 42, label, fontSize: 15, onClick });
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

function invasions(count: number): string {
  return count === 1 ? '1 invasión' : `${count} invasiones`;
}
