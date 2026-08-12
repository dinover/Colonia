import Phaser from 'phaser';
import { STARTING_MONEY, STARTING_VILLAGERS } from '../config';

/**
 * HUD.
 *
 * Va en una escena aparte a propósito: la cámara del mundo corre con zoom 3, y
 * el zoom escala también a los objetos con scrollFactor 0, así que cualquier UI
 * dibujada en la escena del juego termina fuera de pantalla. Esta escena tiene
 * su propia cámara sin zoom.
 */
export class UiScene extends Phaser.Scene {
  private seedText!: Phaser.GameObjects.Text;
  private statsText!: Phaser.GameObjects.Text;

  constructor() {
    super({ key: 'ui', active: false });
  }

  create(data: { seed: string }): void {
    const style: Phaser.Types.GameObjects.Text.TextStyle = {
      fontFamily: 'monospace',
      fontSize: '14px',
      color: '#f4ecd8',
      backgroundColor: '#2b2320',
      padding: { x: 8, y: 5 },
    };

    this.statsText = this.add.text(10, 10, '', style);
    this.seedText = this.add.text(10, 40, `semilla ${data.seed}`, {
      ...style,
      fontSize: '12px',
      color: '#cbbfa8',
    });

    this.setStats({ money: STARTING_MONEY, population: STARTING_VILLAGERS, food: 0, day: 1 });

    // La escena del mundo maneja el arrastre de cámara; la UI no debe robarle el puntero.
    this.input.setTopOnly(true);
  }

  setStats(stats: { money: number; population: number; food: number; day: number }): void {
    this.statsText.setText(
      `$ ${stats.money}   pob ${stats.population}   comida ${stats.food}   día ${stats.day}`,
    );
  }

  setSeed(seed: string): void {
    this.seedText.setText(`semilla ${seed}`);
  }
}
