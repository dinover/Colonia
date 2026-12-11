import Phaser from 'phaser';
import { STARTING_MONEY, STARTING_VILLAGERS, TURRET, VILLAGER } from '../config';
import type { Phase } from '../sim/colony';
import { soundFor } from '../audio/sound';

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

/** Tamaño de la barra de vida de la cabaña, en píxeles de pantalla. */
const CABIN_BAR = { width: 220, height: 14 };

export class UiScene extends Phaser.Scene {
  private cabinBar!: Phaser.GameObjects.Graphics;
  private cabinLabel!: Phaser.GameObjects.Text;
  private lastCabin = 1;
  private banner!: Phaser.GameObjects.Container;
  private bannerTitle!: Phaser.GameObjects.Text;
  private bannerSubtitle!: Phaser.GameObjects.Text;
  private bannerTween?: Phaser.Tweens.TweenChain;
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
  private muteButton!: Phaser.GameObjects.Text;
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
    this.buildMuteButton(small);

    this.cabinBar = this.add.graphics();
    this.cabinLabel = this.add
      .text(0, 0, '', { fontFamily: 'monospace', fontSize: '11px', color: '#f4ecd8' })
      .setOrigin(0.5, 0.5)
      .setShadow(1, 1, '#000000', 0, false, true);
    this.lastCabin = 1;
    this.buildBanner();

    this.scale.on('resize', this.layout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off('resize', this.layout, this));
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

  /**
   * Silencio. Lo maneja el HUD solo, sin pasar por GameScene: el sonido es uno
   * para todo el juego y no es parte de la partida. Queda guardado entre
   * partidas, porque el que lo apagó una vez lo quiere apagado siempre.
   */
  private buildMuteButton(style: Phaser.Types.GameObjects.Text.TextStyle): void {
    this.muteButton = this.makeButton(style, '#2b2320', 'silenciar').setOrigin(1, 0);
    const audio = soundFor(this);
    const label = () => {
      this.muteButton.setText(audio?.muted ? 'sonido: no  [M]' : 'sonido: sí  [M]');
    };
    const toggle = () => {
      audio?.toggleMute();
      label();
    };
    this.events.on('silenciar', toggle);
    this.input.keyboard?.on('keydown-M', toggle);
    if (!audio) this.muteButton.setVisible(false);
    label();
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
    button.on('pointerdown', () => {
      soundFor(this)?.play('click');
      this.events.emit(event);
    });
    return button;
  }

  private buildBanner(): void {
    this.bannerTitle = this.add
      .text(0, 0, '', {
        fontFamily: 'monospace',
        fontSize: '44px',
        fontStyle: 'bold',
        color: '#f4e07a',
        stroke: '#1a1210',
        strokeThickness: 8,
      })
      .setOrigin(0.5, 1)
      .setShadow(0, 4, '#000000', 6, true, true);
    this.bannerSubtitle = this.add
      .text(0, 8, '', {
        fontFamily: 'monospace',
        fontSize: '18px',
        color: '#f4ecd8',
        stroke: '#1a1210',
        strokeThickness: 5,
      })
      .setOrigin(0.5, 0);
    this.banner = this.add
      .container(0, 0, [this.bannerTitle, this.bannerSubtitle])
      .setVisible(false)
      .setDepth(20);
  }

  /** Ancla lo que depende del tamaño de la ventana. */
  private layout(): void {
    const { width, height } = this.scale;
    this.setCabin(this.lastCabin);
    this.hintText.setPosition(10, height - 10);
    this.flashText.setPosition(width / 2, height - 76);
    this.phaseText.setPosition(width - 10, 10);
    this.threatText.setPosition(width - 10, 40);
    this.muteButton.setPosition(width - 10, 66);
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

  /**
   * Estado de la amenaza: enemigos, heridos y próxima oleada.
   *
   * `nextWave` es el número de la oleada que viene (1 la primera) y
   * `totalWaves` cuántas hay que aguantar: saber cuánto falta es lo que le da
   * forma a la partida.
   */
  setThreat(threat: {
    enemies: number;
    wounded: number;
    nightsToWave: number;
    nextWave: number;
    totalWaves: number;
  }): void {
    const partes: string[] = [];
    if (threat.enemies > 0) partes.push(`enemigos ${threat.enemies}`);
    if (threat.wounded > 0) partes.push(`heridos ${threat.wounded}`);

    const last = threat.nextWave === threat.totalWaves;
    const which = last ? 'la última oleada' : `oleada ${threat.nextWave}/${threat.totalWaves}`;
    partes.push(
      threat.nightsToWave === 0
        ? `${which} esta noche`
        : `${which} en ${threat.nightsToWave} ${threat.nightsToWave === 1 ? 'noche' : 'noches'}`,
    );

    this.threatText.setText(partes.join('   '));
    this.threatText.setColor(threat.enemies > 0 || threat.nightsToWave === 0 ? '#e0705f' : '#cbbfa8');
  }

  /**
   * Vida de la cabaña, siempre a la vista arriba al centro.
   *
   * Antes aparecía como un porcentaje recién después del primer golpe, y para
   * cuando el jugador lo veía ya era tarde. Si la cabaña cae se pierde todo:
   * tiene que estar a la vista desde el principio.
   */
  setCabin(ratio: number): void {
    const clamped = Phaser.Math.Clamp(ratio, 0, 1);
    const { width } = this.scale;
    const x = Math.round(width / 2 - CABIN_BAR.width / 2);
    const y = 14;
    const color = clamped > 0.6 ? 0x6fae5a : clamped > 0.3 ? 0xd9a83c : 0xc0443a;

    this.cabinBar.clear();
    this.cabinBar.fillStyle(0x2b2320, 1);
    this.cabinBar.fillRect(x - 3, y - 3, CABIN_BAR.width + 6, CABIN_BAR.height + 6);
    this.cabinBar.fillStyle(0x4a3c34, 1);
    this.cabinBar.fillRect(x, y, CABIN_BAR.width, CABIN_BAR.height);
    this.cabinBar.fillStyle(color, 1);
    this.cabinBar.fillRect(x, y, Math.round(CABIN_BAR.width * clamped), CABIN_BAR.height);
    // Brillo de arriba: sin esto la barra se ve como un rectángulo de Paint.
    this.cabinBar.fillStyle(0xffffff, 0.18);
    this.cabinBar.fillRect(x, y, Math.round(CABIN_BAR.width * clamped), 3);

    this.cabinLabel.setPosition(width / 2, y + CABIN_BAR.height / 2);
    this.cabinLabel.setText(`cabaña ${Math.ceil(clamped * 100)}%`);

    // Un golpe se nota: la barra parpadea si bajó desde la última vez.
    if (clamped < this.lastCabin) {
      this.tweens.add({ targets: this.cabinBar, alpha: { from: 0.35, to: 1 }, duration: 180 });
    }
    this.lastCabin = clamped;
  }

  /**
   * Cartel grande en el medio de la pantalla: cae la noche de una oleada, llega
   * el jefe, amanece. Entra, se queda un momento y se va solo.
   */
  announce(title: string, subtitle: string, color = '#f4e07a'): void {
    const { width, height } = this.scale;
    this.bannerTween?.stop();
    this.banner
      .setPosition(width / 2, height * 0.3)
      .setVisible(true)
      .setAlpha(0)
      .setScale(1.25);
    this.bannerTitle.setText(title).setColor(color);
    this.bannerSubtitle.setText(subtitle);

    this.bannerTween = this.tweens.chain({
      targets: this.banner,
      tweens: [
        { alpha: 1, scale: 1, duration: 450, ease: 'Back.easeOut' },
        { alpha: 1, duration: 2200 },
        { alpha: 0, y: height * 0.3 - 20, duration: 600, ease: 'Quad.easeIn' },
      ],
      onComplete: () => this.banner.setVisible(false),
    });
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
