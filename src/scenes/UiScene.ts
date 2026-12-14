import Phaser from 'phaser';
import { DAY_CYCLE, STARTING_MONEY, STARTING_VILLAGERS, TURRET, VILLAGER } from '../config';
import type { Phase } from '../sim/colony';
import { soundFor } from '../audio/sound';
import { COLOR, Panel, textStyle, UiButton, type ButtonOptions } from '../ui/kit';

/**
 * HUD.
 *
 * Va en una escena aparte a propósito: la cámara del mundo corre con zoom 3, y
 * el zoom escala también a los objetos con scrollFactor 0, así que cualquier UI
 * dibujada en la escena del juego termina fuera de pantalla. Esta escena tiene
 * su propia cámara sin zoom.
 *
 * Se lee en tres esquinas y una barra: arriba a la izquierda lo que se tiene,
 * arriba al centro lo que se cuida (la cabaña y cuánto falta para la noche),
 * arriba a la derecha lo que viene, y abajo lo que se puede hacer.
 */

/** Cuánto queda en pantalla un mensaje de `flash`, en milisegundos. */
const FLASH_MS = 2600;

const RESOURCES = { width: 344, height: 74, cell: 82 };
const CENTER = { width: 340, height: 58 };
/** Dónde arrancan y cuánto miden las dos barras del centro, desde el centro del panel. */
const CENTER_BAR = { x: -96, width: 140 };
const THREAT = { width: 250, height: 58 };
const ACTIONS = { button: 160, height: 40, gap: 8, pad: 8 };

type StatKey = 'money' | 'population' | 'food' | 'day';

interface StatCell {
  value: Phaser.GameObjects.Text;
  last: number | null;
}

export class UiScene extends Phaser.Scene {
  private resources!: Phaser.GameObjects.Container;
  private stats!: Record<StatKey, StatCell>;
  private areasText!: Phaser.GameObjects.Text;
  private areaCount = 0;
  private areaTiles = 0;
  private pendingJobs = 0;

  private center!: Phaser.GameObjects.Container;
  private cabinBar!: Phaser.GameObjects.Graphics;
  private cabinValue!: Phaser.GameObjects.Text;
  private lastCabin = 1;
  private phaseBar!: Phaser.GameObjects.Graphics;
  private phaseLabel!: Phaser.GameObjects.Text;
  private phaseValue!: Phaser.GameObjects.Text;

  private threat!: Phaser.GameObjects.Container;
  private threatTitle!: Phaser.GameObjects.Text;
  private threatDetail!: Phaser.GameObjects.Text;
  private muteButton!: UiButton;

  private actions!: Phaser.GameObjects.Container;
  private actionPanel!: Panel;
  private turretButton!: UiButton;
  private deleteButton!: UiButton;
  private buyButton!: UiButton;
  private guardValue!: Phaser.GameObjects.Text;

  private hintText!: Phaser.GameObjects.Text;
  private flashText!: Phaser.GameObjects.Text;
  private flashY = 0;
  private flashEvent?: Phaser.Time.TimerEvent;
  private seedText!: Phaser.GameObjects.Text;
  private tooltip!: Phaser.GameObjects.Container;
  private tooltipPanel!: Panel;
  private tooltipText!: Phaser.GameObjects.Text;

  private banner!: Phaser.GameObjects.Container;
  private bannerTitle!: Phaser.GameObjects.Text;
  private bannerSubtitle!: Phaser.GameObjects.Text;
  private bannerTween?: Phaser.Tweens.TweenChain;

  constructor() {
    super({ key: 'ui', active: false });
  }

  create(data: { seed: string }): void {
    this.buildResources();
    this.buildCenter();
    this.buildThreat();
    this.buildActions();
    this.buildMessages(data.seed);
    this.buildTooltip();
    this.buildBanner();
    this.bindKeys();

    this.scale.on('resize', this.layout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off('resize', this.layout, this));
    this.layout();

    this.setStats({ money: STARTING_MONEY, population: STARTING_VILLAGERS, food: 0, day: 1 });
    this.setAreas(0, 0);
    this.setPhase('dia', 0, 0);
    this.setCanBuy(false);
    this.setGuards(0, 0);
    this.setMode('dibujar');
    this.setCabin(1);

    // La escena del mundo maneja el arrastre de cámara; la UI no debe robarle el puntero.
    this.input.setTopOnly(true);
  }

  // --- Armado ------------------------------------------------------------

  private buildResources(): void {
    const { width, height, cell } = RESOURCES;
    this.resources = this.add.container(0, 0);
    this.resources.add(new Panel(this, width / 2, height / 2, width, height));

    const labels: Record<StatKey, string> = { money: 'ORO', population: 'ALDEANOS', food: 'COMIDA', day: 'DÍA' };
    const cells = {} as Record<StatKey, StatCell>;
    (Object.keys(labels) as StatKey[]).forEach((key, i) => {
      const x = 14 + i * cell;
      this.resources.add(this.add.text(x, 9, labels[key], textStyle(10, { color: COLOR.muted, letterSpacing: 1 })));
      const value = this.add
        .text(x, 22, '', textStyle(22, { fontStyle: 'bold', color: key === 'money' ? COLOR.gold : COLOR.ink }))
        .setShadow(0, 2, '#000000', 0, false, true);
      this.resources.add(value);
      cells[key] = { value, last: null };
    });
    this.stats = cells;

    this.areasText = this.add.text(14, 54, '', textStyle(11, { color: COLOR.muted }));
    this.resources.add(this.areasText);
  }

  private buildCenter(): void {
    const { width, height } = CENTER;
    this.center = this.add.container(0, 0);
    this.center.add(new Panel(this, 0, height / 2, width, height));

    const left = -width / 2 + 14;
    this.center.add(this.add.text(left, 10, 'CABAÑA', textStyle(10, { color: COLOR.muted, letterSpacing: 1 })));
    this.cabinBar = this.add.graphics();
    this.center.add(this.cabinBar);
    this.cabinValue = this.add.text(width / 2 - 14, 8, '', textStyle(12, { fontStyle: 'bold' })).setOrigin(1, 0);
    this.center.add(this.cabinValue);

    this.phaseLabel = this.add.text(left, 34, '', textStyle(10, { letterSpacing: 1 }));
    this.center.add(this.phaseLabel);
    this.phaseBar = this.add.graphics();
    this.center.add(this.phaseBar);
    this.phaseValue = this.add.text(width / 2 - 14, 31, '', textStyle(12, { color: COLOR.muted })).setOrigin(1, 0);
    this.center.add(this.phaseValue);
  }

  private buildThreat(): void {
    const { width, height } = THREAT;
    this.threat = this.add.container(0, 0);
    this.threat.add(new Panel(this, -width / 2, height / 2, width, height));
    this.threatTitle = this.add
      .text(-width + 14, 7, '', textStyle(18, { fontStyle: 'bold' }))
      .setShadow(0, 2, '#000000', 0, false, true);
    this.threatDetail = this.add.text(-width + 14, 34, '', textStyle(12, { color: COLOR.muted }));
    this.threat.add([this.threatTitle, this.threatDetail]);

    // El silencio lo maneja el HUD solo: el sonido es uno para todo el juego y
    // no es parte de la partida. Queda guardado entre partidas.
    const audio = soundFor(this);
    this.muteButton = new UiButton(this, 0, 0, {
      width: 104,
      height: 24,
      label: '',
      hotkey: 'M',
      fontSize: 11,
      tooltip: 'Silenciar o volver a prender el sonido.',
      onClick: () => {
        audio?.toggleMute();
        this.refreshMute();
      },
    });
    this.muteButton.setVisible(audio !== null);
    this.muteButton.onHover = (button, over) => this.showTooltip(button, over);
    this.refreshMute();
  }

  /**
   * Barra de acciones. Avisa por el emisor de la escena en vez de llamar a
   * GameScene: el HUD no tiene por qué saber quién lo escucha.
   */
  private buildActions(): void {
    const { button, height, gap, pad } = ACTIONS;
    const total = button * 4 + gap * 3 + pad * 2;
    this.actions = this.add.container(0, 0);
    this.actionPanel = new Panel(this, 0, 0, total, height + pad * 2);
    this.actions.add(this.actionPanel);

    const slot = (i: number) => -total / 2 + pad + button / 2 + i * (button + gap);
    const make = (i: number, label: string, event: string, extra: Partial<ButtonOptions>) => {
      const b = new UiButton(this, slot(i), 0, {
        width: button,
        height,
        label,
        onClick: () => this.events.emit(event),
        ...extra,
      });
      b.onHover = (target, over) => this.showTooltip(target, over);
      this.actions.add(b);
      return b;
    };

    this.turretButton = make(0, 'Torreta', 'poner-torreta', {
      detail: `$${TURRET.cost}`,
      hotkey: 'T',
      tooltip: 'Dispara de noche si un guardia la opera. Click en el mapa para ubicarla.',
    });
    this.deleteButton = make(1, 'Borrar área', 'borrar-area', {
      hotkey: 'B',
      tooltip: 'Click sobre un área de cultivo para darla de baja.',
    });
    this.buildGuardControl(slot(2));
    this.buyButton = make(3, 'Aldeano', 'comprar-aldeano', {
      detail: `$${VILLAGER.cost}`,
      hotkey: 'C',
      tooltip: 'Un trabajador más. De noche puede hacer guardia.',
    });
  }

  /**
   * Guardias de noche: un número con menos y más. Antes era un botón que subía
   * de a uno y volvía a cero al pasarse, y para bajar uno había que dar toda
   * la vuelta.
   */
  private buildGuardControl(x: number): void {
    const { button, height } = ACTIONS;
    const box = this.add.container(x, 0);
    box.add(new Panel(this, 0, 0, button, height, 'boton-apagado'));
    box.add(this.add.text(-button / 2 + 12, -14, 'GUARDIAS', textStyle(10, { color: COLOR.muted, letterSpacing: 1 })));
    this.guardValue = this.add.text(-button / 2 + 12, -1, '', textStyle(14, { fontStyle: 'bold' }));
    box.add(this.guardValue);

    const step = (label: string, dx: number, event: string, tip: string) => {
      const b = new UiButton(this, dx, 0, {
        width: 28,
        height: 28,
        label,
        fontSize: 16,
        tooltip: tip,
        onClick: () => this.events.emit(event),
      });
      b.onHover = (target, over) => this.showTooltip(target, over);
      box.add(b);
    };
    step('−', button / 2 - 52, 'menos-guardias', 'Uno menos de guardia: se queda en la cabaña de noche. Tecla −');
    step('+', button / 2 - 20, 'mas-guardias', 'Uno más de guardia: sale a rondar y opera las torretas. Tecla +');
    this.actions.add(box);
  }

  private buildMessages(seed: string): void {
    this.hintText = this.add
      .text(0, 0, '', textStyle(12, { color: COLOR.muted, backgroundColor: 'rgba(12,8,6,0.72)', padding: { x: 10, y: 4 } }))
      .setOrigin(0.5, 1);
    this.flashText = this.add
      .text(0, 0, '', textStyle(18, { fontStyle: 'bold', color: COLOR.gold, stroke: '#140c08', strokeThickness: 5 }))
      .setOrigin(0.5, 1)
      .setVisible(false);
    this.seedText = this.add.text(10, 0, '', textStyle(10, { color: COLOR.faint })).setOrigin(0, 1);
    this.setSeed(seed);
  }

  private buildTooltip(): void {
    this.tooltipPanel = new Panel(this, 0, 0, 100, 30);
    this.tooltipText = this.add
      .text(0, 0, '', textStyle(12, { wordWrap: { width: 240 }, lineSpacing: 2 }))
      .setOrigin(0.5);
    this.tooltip = this.add.container(0, 0, [this.tooltipPanel, this.tooltipText]).setDepth(30).setVisible(false);
  }

  private buildBanner(): void {
    this.bannerTitle = this.add
      .text(0, 0, '', textStyle(46, { fontStyle: 'bold', color: COLOR.gold, stroke: '#140c08', strokeThickness: 8 }))
      .setOrigin(0.5, 1)
      .setShadow(0, 4, '#000000', 6, true, true);
    this.bannerSubtitle = this.add
      .text(0, 8, '', textStyle(18, { stroke: '#140c08', strokeThickness: 5 }))
      .setOrigin(0.5, 0);
    this.banner = this.add
      .container(0, 0, [this.bannerTitle, this.bannerSubtitle])
      .setVisible(false)
      .setDepth(20);
  }

  private bindKeys(): void {
    const keys = this.input.keyboard;
    if (!keys) return;
    keys.on('keydown-T', () => this.turretButton.press());
    keys.on('keydown-B', () => this.deleteButton.press());
    keys.on('keydown-C', () => this.buyButton.press());
    keys.on('keydown-M', () => this.muteButton.press());
    keys.on('keydown-PLUS', () => this.events.emit('mas-guardias'));
    keys.on('keydown-NUMPAD_ADD', () => this.events.emit('mas-guardias'));
    keys.on('keydown-MINUS', () => this.events.emit('menos-guardias'));
    keys.on('keydown-NUMPAD_SUBTRACT', () => this.events.emit('menos-guardias'));
  }

  /** Ancla lo que depende del tamaño de la ventana. */
  private layout(): void {
    const { width, height } = this.scale;
    this.resources.setPosition(10, 10);
    // Si no entran las tres arriba, el panel del centro baja abajo de los
    // recursos: pisados no se lee ninguno de los dos.
    // Va centrado, así que lo que cuenta es que su mitad no llegue a los costados.
    const fits = width / 2 - CENTER.width / 2 >= 10 + Math.max(RESOURCES.width, THREAT.width) + 10;
    if (fits) this.center.setPosition(Math.round(width / 2), 10);
    else this.center.setPosition(10 + CENTER.width / 2, 10 + RESOURCES.height + 8);
    this.threat.setPosition(width - 10, 10);
    this.muteButton.setPosition(width - 10 - 52, 10 + THREAT.height + 18);

    const barHeight = ACTIONS.height + ACTIONS.pad * 2;
    // Si la ventana es angosta la barra se achica entera en vez de salirse.
    const scale = Math.min(1, (width - 20) / this.actionPanel.panelWidth);
    this.actions.setScale(scale).setPosition(Math.round(width / 2), Math.round(height - 10 - (barHeight * scale) / 2));

    const above = height - 10 - barHeight * scale - 8;
    this.hintText.setPosition(Math.round(width / 2), Math.round(above));
    this.flashY = Math.round(above - 30);
    this.flashText.setPosition(Math.round(width / 2), this.flashY);
    this.seedText.setPosition(10, height - 6);
  }

  // --- Ayuda al pasar el mouse ------------------------------------------

  private showTooltip(button: UiButton, over: boolean): void {
    if (!over || !button.tooltip) {
      this.tooltip.setVisible(false);
      return;
    }
    this.tooltipText.setText(button.tooltip);
    const w = Math.ceil(this.tooltipText.width) + 20;
    const h = Math.ceil(this.tooltipText.height) + 14;
    this.tooltipPanel.resize(w, h);

    // Por la matriz del mundo y no por `getBounds`: el botón está adentro de un
    // contenedor (escalado en ventanas angostas) y los bounds salían corridos.
    const m = button.getWorldTransformMatrix();
    const half = (button.height / 2) * m.scaleY;
    const { width } = this.scale;
    // Arriba del botón si es de la barra de abajo; abajo si es de arriba.
    const below = m.ty < this.scale.height / 2;
    const x = Phaser.Math.Clamp(m.tx, w / 2 + 6, width - w / 2 - 6);
    const y = below ? m.ty + half + h / 2 + 6 : m.ty - half - h / 2 - 6;
    this.tooltip.setPosition(Math.round(x), Math.round(y)).setVisible(true);
  }

  // --- Lo que pide GameScene --------------------------------------------

  setStats(stats: { money: number; population: number; food: number; day: number }): void {
    this.setStat('money', stats.money);
    this.setStat('population', stats.population);
    this.setStat('food', stats.food);
    this.setStat('day', stats.day);
  }

  /**
   * Cambia un número y, si cambió, lo hace saltar en verde o en rojo. Así se ve
   * entrar la plata de una cosecha sin tener que estar mirando el número.
   */
  private setStat(key: StatKey, value: number): void {
    const cell = this.stats[key];
    if (cell.last === value) return;
    const previous = cell.last;
    cell.last = value;
    cell.value.setText(String(value));

    // Sin comida el número queda en rojo: se nota antes de que alguien se muera de hambre.
    const base = key === 'money' ? COLOR.gold : key === 'food' && value <= 0 ? COLOR.bad : COLOR.ink;
    if (previous === null || key === 'day') {
      cell.value.setColor(base);
      return;
    }

    const rise = value > previous;
    cell.value.setColor(rise ? COLOR.good : COLOR.bad);
    this.tweens.killTweensOf(cell.value);
    this.tweens.add({
      targets: cell.value,
      scale: { from: rise ? 1.14 : 0.92, to: 1 },
      duration: 260,
      ease: 'Back.easeOut',
      onComplete: () => cell.value.setColor(base),
    });
  }

  setAreas(count: number, tiles: number): void {
    this.areaCount = count;
    this.areaTiles = tiles;
    this.refreshAreas();
  }

  private refreshAreas(): void {
    const parts = [
      `${this.areaCount} ${this.areaCount === 1 ? 'área' : 'áreas'}`,
      `${this.areaTiles} tiles cultivables`,
      `${this.pendingJobs} ${this.pendingJobs === 1 ? 'trabajo' : 'trabajos'} sin tomar`,
    ];
    this.areasText.setText(parts.join('  ·  '));
  }

  /**
   * Fase del día y cuánto le queda. El reloj es lo que deja planear: antes no
   * había forma de saber si daba el tiempo para una cosecha más antes de la noche.
   */
  setPhase(phase: Phase, pendingJobs: number, progress = 0): void {
    if (pendingJobs !== this.pendingJobs) {
      this.pendingJobs = pendingJobs;
      this.refreshAreas();
    }

    const night = phase === 'noche';
    const total = night ? DAY_CYCLE.nightSeconds : DAY_CYCLE.daySeconds;
    const left = Math.max(0, Math.ceil(total * (1 - progress)));
    this.phaseLabel.setText(night ? 'NOCHE' : 'DÍA').setColor(night ? COLOR.night : COLOR.gold);
    this.phaseValue.setText(`${night ? 'amanece' : 'anochece'} en ${left}s`);

    const { x, width } = CENTER_BAR;
    this.phaseBar.clear();
    this.phaseBar.fillStyle(0x0b0706, 1);
    this.phaseBar.fillRect(x - 1, 36, width + 2, 8);
    this.phaseBar.fillStyle(night ? 0x22344c : 0x3a2c18, 1);
    this.phaseBar.fillRect(x, 37, width, 6);
    this.phaseBar.fillStyle(night ? 0x7aa6d8 : 0xe8b850, 1);
    this.phaseBar.fillRect(x, 37, Math.round(width * progress), 6);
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
    const color = clamped > 0.6 ? 0x6fae5a : clamped > 0.3 ? 0xd9a83c : 0xc0443a;
    const { x, width } = CENTER_BAR;

    this.cabinBar.clear();
    this.cabinBar.fillStyle(0x0b0706, 1);
    this.cabinBar.fillRect(x - 1, 11, width + 2, 12);
    this.cabinBar.fillStyle(0x3a2a22, 1);
    this.cabinBar.fillRect(x, 12, width, 10);
    this.cabinBar.fillStyle(color, 1);
    this.cabinBar.fillRect(x, 12, Math.round(width * clamped), 10);
    // Brillo de arriba: sin esto la barra se ve como un rectángulo de Paint.
    this.cabinBar.fillStyle(0xffffff, 0.2);
    this.cabinBar.fillRect(x, 12, Math.round(width * clamped), 2);

    this.cabinValue.setText(`${Math.ceil(clamped * 100)}%`);
    this.cabinValue.setColor(clamped > 0.3 ? COLOR.ink : COLOR.bad);

    // Un golpe se nota: la barra parpadea si bajó desde la última vez.
    if (clamped < this.lastCabin) {
      this.tweens.add({ targets: this.cabinBar, alpha: { from: 0.3, to: 1 }, duration: 180 });
    }
    this.lastCabin = clamped;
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
    const last = threat.nextWave === threat.totalWaves;
    const tonight = threat.nightsToWave === 0;
    const fighting = threat.enemies > 0;

    this.threatTitle.setText(last ? 'ÚLTIMA OLEADA' : `OLEADA ${threat.nextWave} DE ${threat.totalWaves}`);
    this.threatTitle.setColor(fighting || tonight ? COLOR.bad : COLOR.ink);

    const parts: string[] = [];
    if (fighting) parts.push(`${threat.enemies} ${threat.enemies === 1 ? 'enemigo' : 'enemigos'} en el mapa`);
    else if (tonight) parts.push('llega esta noche');
    else parts.push(`en ${threat.nightsToWave} ${threat.nightsToWave === 1 ? 'noche' : 'noches'}`);
    if (threat.wounded > 0) parts.push(`${threat.wounded} ${threat.wounded === 1 ? 'herido' : 'heridos'}`);
    this.threatDetail.setText(parts.join('  ·  '));
    this.threatDetail.setColor(fighting || tonight ? '#e8a08f' : COLOR.muted);
  }

  /** Cuántos aldeanos se quedan afuera de noche; el resto se guarda en la cabaña. */
  setGuards(guards: number, population: number): void {
    this.guardValue.setText(`${guards} de ${population}`);
  }

  /** Prende o apaga el botón de compra según alcance la plata. */
  setCanBuy(canBuy: boolean): void {
    this.buyButton.setDisabled(!canBuy);
  }

  /** Refleja qué hace el botón izquierdo: crear áreas, borrarlas o poner torretas. */
  setMode(mode: 'dibujar' | 'borrar' | 'torreta'): void {
    this.deleteButton.setSelected(mode === 'borrar');
    this.turretButton.setSelected(mode === 'torreta');

    const hints: Record<string, string> = {
      borrar: 'BORRAR · click sobre un área para darla de baja · ESC para salir',
      torreta: 'TORRETA · click para ubicarla · necesita un guardia que la opere · ESC para salir',
      dibujar: 'arrastrá con el botón izquierdo para crear un área · botón derecho: mover · rueda: zoom',
    };
    this.hintText.setText(hints[mode]);
    this.hintText.setColor(mode === 'dibujar' ? COLOR.muted : COLOR.gold);
  }

  /** Muestra un mensaje breve arriba de la barra de acciones. */
  flash(message: string): void {
    this.tweens.killTweensOf(this.flashText);
    this.flashText.setText(message).setVisible(true).setAlpha(1);
    this.tweens.add({ targets: this.flashText, y: { from: this.flashY + 6, to: this.flashY }, duration: 180 });
    this.flashEvent?.remove();
    this.flashEvent = this.time.delayedCall(FLASH_MS, () => {
      this.tweens.add({
        targets: this.flashText,
        alpha: 0,
        duration: 300,
        onComplete: () => this.flashText.setVisible(false),
      });
    });
  }

  setSeed(seed: string): void {
    this.seedText.setText(`semilla ${seed}`);
  }

  private refreshMute(): void {
    const muted = soundFor(this)?.muted ?? false;
    this.muteButton.setLabel(muted ? 'sin sonido' : 'sonido');
    this.muteButton.setSelected(muted);
  }

  /**
   * Cartel grande en el medio de la pantalla: cae la noche de una oleada, llega
   * el jefe, amanece. Entra, se queda un momento y se va solo.
   */
  announce(title: string, subtitle: string, color: string = COLOR.gold): void {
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
}
