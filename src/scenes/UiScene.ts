import Phaser from 'phaser';
import { STARTING_MONEY, STARTING_VILLAGERS, TURRET, VILLAGER } from '../config';
import type { Phase } from '../sim/colony';

/**
 * HUD.
 *
 * Va en una escena aparte a propósito: la cámara del mundo corre con zoom 3, y
 * el zoom escala también a los objetos con scrollFactor 0, así que cualquier UI
 * dibujada en la escena del juego termina fuera de pantalla. Esta escena tiene
 * su propia cámara sin zoom.
 */
/** Cuánto queda en pantalla un mensaje de `flash`, en milisegundos. */
const FLASH_MS = 2600;

export class UiScene extends Phaser.Scene {
  private seedText!: Phaser.GameObjects.Text;
  private statsText!: Phaser.GameObjects.Text;
  private areasText!: Phaser.GameObjects.Text;
  private hintText!: Phaser.GameObjects.Text;
  private flashText!: Phaser.GameObjects.Text;
  private phaseText!: Phaser.GameObjects.Text;
  private threatText!: Phaser.GameObjects.Text;
  private buyButton!: Phaser.GameObjects.Text;
  private guardButton!: Phaser.GameObjects.Text;
  private deleteButton!: Phaser.GameObjects.Text;
  private turretButton!: Phaser.GameObjects.Text;
  private flashEvent?: Phaser.Time.TimerEvent;
  private canBuy = false;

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
    const small: Phaser.Types.GameObjects.Text.TextStyle = {
      ...style,
      fontSize: '12px',
      color: '#cbbfa8',
    };

    this.statsText = this.add.text(10, 10, '', style);
    this.areasText = this.add.text(10, 40, '', small);
    this.seedText = this.add.text(10, 66, `semilla ${data.seed}`, small);
    this.phaseText = this.add.text(0, 10, '', style).setOrigin(1, 0);
    this.threatText = this.add.text(0, 40, '', small).setOrigin(1, 0);

    this.hintText = this.add.text(10, 0, '', small).setOrigin(0, 1);
    this.flashText = this.add
      .text(0, 0, '', { ...style, color: '#f4e07a' })
      .setOrigin(0.5, 1)
      .setVisible(false);

    this.buildBuyButton(style);

    this.scale.on('resize', () => this.layout());
    this.layout();

    this.setStats({ money: STARTING_MONEY, population: STARTING_VILLAGERS, food: 0, day: 1 });
    this.setAreas(0, 0);
    this.setPhase('dia', 0);

    // La escena del mundo maneja el arrastre de cámara; la UI no debe robarle el puntero.
    this.input.setTopOnly(true);
  }

  /**
   * Botón de comprar aldeano.
   *
   * Avisa por el emisor de la escena en vez de llamar a GameScene: el HUD no
   * tiene por qué saber quién lo escucha. El flag `uiHover` del registry es lo
   * que evita que el click además dispare el dibujo de áreas, porque el puntero
   * llega a las dos escenas por separado.
   */
  private buildBuyButton(style: Phaser.Types.GameObjects.Text.TextStyle): void {
    this.buyButton = this.makeButton(style, '#4a6fa5', 'comprar-aldeano');
    this.guardButton = this.makeButton(style, '#6b4423', 'cambiar-guardias');
    this.deleteButton = this.makeButton(style, '#8a3129', 'borrar-area');
    this.turretButton = this.makeButton(style, '#675c52', 'poner-torreta');
    this.setCanBuy(false);
    this.setGuards(0, 0);
    this.setMode('dibujar');
  }

  private makeButton(
    style: Phaser.Types.GameObjects.Text.TextStyle,
    background: string,
    event: string,
  ): Phaser.GameObjects.Text {
    const button = this.add
      .text(0, 0, '', { ...style, backgroundColor: background })
      .setOrigin(1, 1)
      .setInteractive({ useHandCursor: true });

    button.on('pointerover', () => this.registry.set('uiHover', true));
    button.on('pointerout', () => this.registry.set('uiHover', false));
    button.on('pointerdown', () => this.events.emit(event));
    return button;
  }

  /** Ancla lo que depende del tamaño de la ventana. */
  private layout(): void {
    const { width, height } = this.scale;
    this.hintText.setPosition(10, height - 10);
    this.flashText.setPosition(width / 2, height - 76);
    this.phaseText.setPosition(width - 10, 10);
    this.threatText.setPosition(width - 10, 40);
    this.buyButton.setPosition(width - 10, height - 10);
    this.guardButton.setPosition(width - 10, height - 16 - this.buyButton.height);
    this.deleteButton.setPosition(
      width - 10,
      height - 22 - this.buyButton.height - this.guardButton.height,
    );
    this.turretButton.setPosition(
      width - 10,
      height - 28 - this.buyButton.height - this.guardButton.height - this.deleteButton.height,
    );
  }

  /** Cuántos aldeanos se quedan afuera de noche; el resto se guarda en la cabaña. */
  setGuards(guards: number, population: number): void {
    this.guardButton.setText(`guardias de noche  ${guards}/${population}`);
  }

  /** Estado de la amenaza: enemigos, heridos, salud de la cabaña y próxima oleada. */
  setThreat(threat: {
    enemies: number;
    wounded: number;
    nightsToWave: number;
    cabinHealth: number;
  }): void {
    const partes: string[] = [];
    if (threat.enemies > 0) partes.push(`enemigos ${threat.enemies}`);
    if (threat.wounded > 0) partes.push(`heridos ${threat.wounded}`);
    if (threat.cabinHealth < 1) partes.push(`cabaña ${Math.ceil(threat.cabinHealth * 100)}%`);
    partes.push(
      threat.nightsToWave === 0 ? 'oleada esta noche' : `oleada en ${threat.nightsToWave} noches`,
    );

    this.threatText.setText(partes.join('   '));
    this.threatText.setColor(
      threat.cabinHealth < 1 || threat.enemies > 0 ? '#b5453a' : '#cbbfa8',
    );
  }

  /** Refleja qué hace el botón izquierdo: crear áreas, borrarlas o poner torretas. */
  setMode(mode: 'dibujar' | 'borrar' | 'torreta'): void {
    const deleting = mode === 'borrar';
    const building = mode === 'torreta';

    this.deleteButton.setText(deleting ? 'borrando · click en un área' : 'borrar un área');
    this.deleteButton.setBackgroundColor(deleting ? '#b5453a' : '#8a3129');

    this.turretButton.setText(
      building ? `ubicando torreta · $${TURRET.cost}` : `poner torreta  $${TURRET.cost}`,
    );
    this.turretButton.setBackgroundColor(building ? '#8f8378' : '#675c52');

    const hints: Record<string, string> = {
      borrar:
        'MODO BORRAR · click sobre un área para darla de baja · botón derecho: mover el mapa · ESC para salir',
      torreta:
        'MODO TORRETA · click para ubicarla · necesita un guardia al lado para disparar · ESC para salir',
      dibujar:
        'botón izquierdo: arrastrá para crear un área de cultivo · botón derecho: mover el mapa · rueda: zoom',
    };
    this.hintText.setText(hints[mode]);
    this.hintText.setColor(mode === 'dibujar' ? '#cbbfa8' : '#f4e07a');
  }

  /** Muestra la fase del día y cuánto trabajo hay sin tomar. */
  setPhase(phase: Phase, pendingJobs: number): void {
    const label = phase === 'dia' ? 'día' : 'noche';
    this.phaseText.setText(`${label}   trabajos ${pendingJobs}`);
    this.phaseText.setColor(phase === 'dia' ? '#f4e07a' : '#8fb8e0');
  }

  /** Prende o apaga el botón de compra según alcance la plata. */
  setCanBuy(canBuy: boolean): void {
    if (canBuy === this.canBuy && this.buyButton.text !== '') return;
    this.canBuy = canBuy;
    this.buyButton.setText(`comprar aldeano  $${VILLAGER.cost}`);
    this.buyButton.setBackgroundColor(canBuy ? '#4a6fa5' : '#3a3330');
    this.buyButton.setColor(canBuy ? '#f4ecd8' : '#8a7f75');
  }

  setAreas(count: number, tiles: number): void {
    this.areasText.setText(`áreas ${count}   tiles cultivables ${tiles}`);
  }


  /** Muestra un mensaje breve centrado abajo. */
  flash(message: string): void {
    this.flashText.setText(message).setVisible(true);
    this.flashEvent?.remove();
    this.flashEvent = this.time.delayedCall(FLASH_MS, () => this.flashText.setVisible(false));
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
