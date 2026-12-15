import Phaser from 'phaser';
import { ARRIVAL, DAY_CYCLE, JOB_PRIORITY, STARTING_MONEY, STARTING_VILLAGERS, TURRET, VILLAGER } from '../config';
import type { FoodReport, FoodStatus, Phase } from '../sim/colony';
import { JOB_KINDS, PRIORITY_LEVELS, type JobKind } from '../sim/jobs';
import type { LogEntry, PersonCard } from '../sim/social';
import { soundFor } from '../audio/sound';
import { COLOR, ICON, ICON_SIZE, iconImage, Panel, textStyle, UiButton, type ButtonOptions } from '../ui/kit';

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

const RESOURCES = { width: 384, height: 74, cell: 92 };
const CENTER = { width: 340, height: 58 };
/** Dónde arrancan y cuánto miden las dos barras del centro, desde el centro del panel. */
const CENTER_BAR = { x: -96, width: 140 };
const THREAT = { width: 270, height: 58 };
/** Panel de prioridades: `header` es el botón que lo despliega, `row` cada fila. */
const PRIORITIES = { width: 256, header: 30, row: 28, button: 26, gap: 4 };
const PRIORITIES_BODY = PRIORITIES.row * JOB_KINDS.length + 10;
/** Registro de la aldea, arriba a la derecha, y ficha de un aldeano, abajo a la izquierda. */
const LOG = { width: 300, header: 30, pad: 12 };
const CARD = { width: 300, pad: 14 };

const JOB_LABEL: Record<JobKind, string> = {
  clear: 'Limpiar',
  till: 'Arar',
  plant: 'Sembrar',
  harvest: 'Cosechar',
};
const JOB_TIP: Record<JobKind, string> = {
  clear: 'Sacar yuyos, árboles y piedras de los campos. Da plata.',
  till: 'Arar lo que ya está limpio.',
  plant: 'Sembrar lo que ya está arado.',
  harvest: 'Juntar el trigo maduro: es la comida.',
};
const LEVEL_TIP: Record<number, string> = {
  1: 'Prioridad 1: es lo primero que hacen.',
  2: 'Prioridad 2: después de lo que tenga 1.',
  3: 'Prioridad 3: solo si no queda otra cosa.',
};
/** `narrow` es para los botones sin precio: Cultivo, Camino y Borrar. */
const ACTIONS = { button: 176, narrow: 132, height: 40, gap: 8, pad: 8 };

/** Qué hace el botón izquierdo del mouse sobre el mapa. */
export type Mode = 'cultivo' | 'camino' | 'borrar' | 'torreta';

type StatKey = 'money' | 'population' | 'food' | 'day';

interface StatCell {
  label: Phaser.GameObjects.Text;
  value: Phaser.GameObjects.Text;
  last: number | null;
}

/**
 * Cómo se ve la despensa en cada estado. El amarillo de `poco` y el oro de
 * `lleno` se parecen, así que lo que los separa es el rótulo y la marca.
 */
const FOOD_LOOK: Record<FoodStatus, { label: string; color: string }> = {
  hambre: { label: 'HAMBRE', color: COLOR.bad },
  poco: { label: 'POCA', color: '#e6cf4a' },
  bien: { label: 'COMIDA', color: COLOR.good },
  lleno: { label: 'LLENA \u2726', color: '#ffd76e' },
};

export class UiScene extends Phaser.Scene {
  private resources!: Phaser.GameObjects.Container;
  private stats!: Record<StatKey, StatCell>;
  private areasText!: Phaser.GameObjects.Text;
  /** Color del número de comida según el estado de la despensa. */
  private foodColor: string = COLOR.ink;
  private foodStatus: FoodStatus | null = null;
  private foodTip = '';
  /** El mouse está sobre la celda de comida: la ayuda se actualiza en vivo. */
  private foodHover = false;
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

  private priorities!: Phaser.GameObjects.Container;
  private priorityToggle!: UiButton;
  private priorityBody!: Phaser.GameObjects.Container;
  private prioritiesOpen = false;
  private priorityButtons = {} as Record<JobKind, UiButton[]>;
  private priorityCounts = {} as Record<JobKind, Phaser.GameObjects.Text>;

  private threat!: Phaser.GameObjects.Container;
  private threatTitle!: Phaser.GameObjects.Text;
  private threatDetail!: Phaser.GameObjects.Text;
  private muteButton!: UiButton;
  private pauseButton!: UiButton;

  private log!: Phaser.GameObjects.Container;
  private logToggle!: UiButton;
  private logBody!: Phaser.GameObjects.Container;
  private logPanel!: Panel;
  private logText!: Phaser.GameObjects.Text;
  private logZone!: Phaser.GameObjects.Zone;
  private logOpen = false;
  /** Hay entradas nuevas que el jugador no vio: el botón lo marca. */
  private logUnread = false;

  private card!: Phaser.GameObjects.Container;
  private cardPanel!: Panel;
  private cardZone!: Phaser.GameObjects.Zone;
  private cardName!: Phaser.GameObjects.Text;
  private cardBody!: Phaser.GameObjects.Text;
  private cardClose!: UiButton;

  private pauseMenu!: Phaser.GameObjects.Container;
  private pauseShade!: Phaser.GameObjects.Rectangle;
  private pauseInfo!: Phaser.GameObjects.Text;
  private pauseStatus!: Phaser.GameObjects.Text;
  private pauseOpen = false;

  private actions!: Phaser.GameObjects.Container;
  private actionPanel!: Panel;
  private fieldButton!: UiButton;
  private roadButton!: UiButton;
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
    this.buildPriorities();
    this.buildThreat();
    this.buildActions();
    this.buildMessages(data.seed);
    this.buildTooltip();
    this.buildBanner();
    this.buildLog();
    this.buildCard();
    this.buildPause();
    this.bindKeys();

    this.scale.on('resize', this.layout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off('resize', this.layout, this));
    this.layout();

    this.setStats({ money: STARTING_MONEY, population: STARTING_VILLAGERS, food: 0, day: 1 });
    this.setAreas(0, 0);
    this.setPhase('dia', 0, 0);
    this.setCanBuy(false);
    this.setGuards(0, 0);
    this.setMode('cultivo');
    this.setCabin(1);
    this.setPriorities({ ...JOB_PRIORITY }, { clear: 0, till: 0, plant: 0, harvest: 0 });

    // La escena del mundo maneja el arrastre de cámara; la UI no debe robarle el puntero.
    this.input.setTopOnly(true);
  }

  // --- Armado ------------------------------------------------------------

  private buildResources(): void {
    const { width, height, cell } = RESOURCES;
    this.resources = this.add.container(0, 0);
    this.resources.add(new Panel(this, width / 2, height / 2, width, height));

    const labels: Record<StatKey, string> = { money: 'ORO', population: 'ALDEANOS', food: 'COMIDA', day: 'DÍA' };
    const icons: Record<StatKey, number> = { money: ICON.oro, population: ICON.aldeanos, food: ICON.comida, day: ICON.dia };
    const cells = {} as Record<StatKey, StatCell>;
    (Object.keys(labels) as StatKey[]).forEach((key, i) => {
      const icon = iconImage(this, 10 + i * cell + ICON_SIZE / 2, 30, icons[key]);
      if (icon) this.resources.add(icon);
      // Sin el arte de la tanda 5 no hay ícono y el texto ocupa su lugar.
      const x = 10 + i * cell + (icon ? ICON_SIZE + 4 : 4);
      const label = this.add.text(x, 9, labels[key], textStyle(10, { color: COLOR.muted, letterSpacing: 1 }));
      this.resources.add(label);
      const value = this.add
        .text(x, 22, '', textStyle(22, { fontStyle: 'bold', color: key === 'money' ? COLOR.gold : COLOR.ink }))
        .setShadow(0, 2, '#000000', 0, false, true);
      this.resources.add(value);
      cells[key] = { label, value, last: null };
    });
    this.stats = cells;

    // La celda de comida explica su color al pasar el mouse: el estado sale de
    // una cuenta (días que alcanza) que el número solo no dice.
    const foodCell = this.add
      .zone(10 + 2 * cell, 0, cell, height)
      .setOrigin(0, 0)
      .setInteractive();
    foodCell.on('pointerover', () => {
      this.foodHover = true;
      this.showTip(this.foodTip, 10 + 2.5 * cell + 10, 10 + height + 6);
    });
    foodCell.on('pointerout', () => {
      this.foodHover = false;
      this.showTip(null, 0, 0);
    });
    this.resources.add(foodCell);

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

  /**
   * Qué hacen primero los aldeanos. Cada fila es un trabajo con tres botones,
   * y el elegido queda prendido. Sirve para planificar: marcar campos con
   * limpiar y arar en 3 y que no los toquen hasta terminar lo demás.
   */
  private buildPriorities(): void {
    const { width, header, row, button, gap } = PRIORITIES;
    this.priorities = this.add.container(0, 0);

    // Arranca cerrado: se toca al planificar, no se mira todo el tiempo.
    this.priorityToggle = new UiButton(this, width / 2, header / 2, {
      width,
      height: header,
      label: '',
      fontSize: 12,
      hotkey: 'P',
      tooltip: 'Qué hacen primero los aldeanos: limpiar, arar, sembrar o cosechar.',
      onClick: () => this.setPrioritiesOpen(!this.prioritiesOpen),
    });
    this.priorityToggle.onHover = (target, over) => this.showTooltip(target, over, true);
    this.priorities.add(this.priorityToggle);

    this.priorityBody = this.add.container(0, header + 4);
    this.priorities.add(this.priorityBody);
    this.priorityBody.add(new Panel(this, width / 2, PRIORITIES_BODY / 2, width, PRIORITIES_BODY));

    const buttonsLeft = width - 10 - button * PRIORITY_LEVELS.length - gap * (PRIORITY_LEVELS.length - 1);
    JOB_KINDS.forEach((kind, i) => {
      const y = 5 + i * row + row / 2;
      this.priorityBody.add(this.add.text(12, y, JOB_LABEL[kind], textStyle(12)).setOrigin(0, 0.5));
      // Cuántos de ese trabajo esperan: es lo que dice si hace falta subirlo.
      const count = this.add.text(buttonsLeft - 10, y, '', textStyle(11, { color: COLOR.muted })).setOrigin(1, 0.5);
      this.priorityBody.add(count);
      this.priorityCounts[kind] = count;

      this.priorityButtons[kind] = PRIORITY_LEVELS.map((level, j) => {
        const b = new UiButton(this, buttonsLeft + button / 2 + j * (button + gap), y, {
          width: button,
          height: 22,
          label: String(level),
          fontSize: 12,
          tooltip: `${JOB_TIP[kind]} ${LEVEL_TIP[level]}`,
          onClick: () => {
            this.markPriority(kind, level);
            this.events.emit('prioridad', kind, level);
          },
        });
        b.onHover = (target, over) => this.showTooltip(target, over, true);
        this.priorityBody.add(b);
        return b;
      });
    });
    this.setPrioritiesOpen(false);
  }

  private setPrioritiesOpen(open: boolean): void {
    this.prioritiesOpen = open;
    this.priorityBody.setVisible(open);
    this.priorityToggle.setLabel(`${open ? '▾' : '▸'}  Prioridades`).setSelected(open);
  }

  private markPriority(kind: JobKind, level: number): void {
    this.priorityButtons[kind].forEach((b, j) => b.setSelected(PRIORITY_LEVELS[j] === level));
  }

  private buildThreat(): void {
    const { width, height } = THREAT;
    this.threat = this.add.container(0, 0);
    this.threat.add(new Panel(this, -width / 2, height / 2, width, height));
    const icon = iconImage(this, -width + 10 + ICON_SIZE / 2, height / 2, ICON.oleada);
    if (icon) this.threat.add(icon);
    const left = -width + (icon ? 14 + ICON_SIZE : 14);
    this.threatTitle = this.add
      .text(left, 7, '', textStyle(18, { fontStyle: 'bold' }))
      .setShadow(0, 2, '#000000', 0, false, true);
    this.threatDetail = this.add.text(left, 34, '', textStyle(12, { color: COLOR.muted }));
    this.threat.add([this.threatTitle, this.threatDetail]);

    // El silencio lo maneja el HUD solo: el sonido es uno para todo el juego y
    // no es parte de la partida. Queda guardado entre partidas.
    const audio = soundFor(this);
    // Con el arte es solo el ícono; sin el arte, un texto (ver refreshMute).
    const iconOnly = this.textures.exists('ui-iconos');
    this.muteButton = new UiButton(this, 0, 0, {
      width: iconOnly ? 44 : 104,
      height: iconOnly ? 38 : 24,
      label: '',
      icon: ICON.sonido,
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

    this.pauseButton = new UiButton(this, 0, 0, {
      width: 44,
      height: iconOnly ? 38 : 24,
      label: 'II',
      fontSize: 15,
      tooltip: 'Pausa: guardar la partida o salir. Tecla ESC',
      onClick: () => this.events.emit('pausa'),
    });
    this.pauseButton.onHover = (button, over) => this.showTooltip(button, over);
  }

  /**
   * Una zona invisible detrás de un panel que avisa que el mouse está en el
   * HUD: sin esto, un click sobre el registro o la ficha también le llegaría
   * al mapa y empezaría a marcar un campo.
   */
  private blockPointer(zone: Phaser.GameObjects.Zone): void {
    zone.setOrigin(0, 0).setInteractive();
    zone.on('pointerover', () => this.registry.set('uiHover', true));
    zone.on('pointerout', () => this.registry.set('uiHover', false));
  }

  private resizeZone(zone: Phaser.GameObjects.Zone, w: number, h: number): void {
    zone.setSize(w, h);
    zone.input?.hitArea.setSize(w, h);
  }

  /**
   * Registro de la aldea: lo que fue pasando, de lo más nuevo a lo más viejo.
   * Arranca cerrado, como las prioridades; el botón avisa si hay algo nuevo.
   */
  private buildLog(): void {
    const { width, header } = LOG;
    this.log = this.add.container(0, 0);
    this.logToggle = new UiButton(this, -width / 2, header / 2, {
      width,
      height: header,
      label: '',
      fontSize: 12,
      hotkey: 'L',
      tooltip: 'Lo que fue pasando en la aldea: quién llegó, quién cayó herido, quiénes se hicieron amigos.',
      onClick: () => this.setLogOpen(!this.logOpen),
    });
    this.logToggle.onHover = (target, over) => this.showTooltip(target, over);
    this.log.add(this.logToggle);

    this.logBody = this.add.container(-width, header + 4);
    this.logZone = this.add.zone(0, 0, width, 40);
    this.blockPointer(this.logZone);
    this.logPanel = new Panel(this, width / 2, 20, width, 40);
    this.logText = this.add.text(LOG.pad, LOG.pad, '', textStyle(12, { wordWrap: { width: width - LOG.pad * 2 }, lineSpacing: 3 }));
    this.logBody.add([this.logZone, this.logPanel, this.logText]);
    this.log.add(this.logBody);
    this.setLog([]);
    this.setLogOpen(false);
  }

  private setLogOpen(open: boolean): void {
    this.logOpen = open;
    if (open) this.logUnread = false;
    else if (this.logBody.visible) this.registry.set('uiHover', false);
    this.logBody.setVisible(open);
    this.refreshLogToggle();
  }

  private refreshLogToggle(): void {
    const mark = this.logUnread ? '  \u2022' : '';
    this.logToggle.setLabel(`${this.logOpen ? '\u25be' : '\u25b8'}  Registro${mark}`).setSelected(this.logOpen);
  }

  /** Las últimas entradas del registro, de la más nueva a la más vieja. */
  setLog(entries: LogEntry[]): void {
    const text = entries.length > 0
      ? entries.map((entry) => `día ${entry.day} · ${entry.text}`).join('\n')
      : 'Todavía no pasó nada que contar.';
    this.logText.setText(text);
    const h = Math.ceil(this.logText.height) + LOG.pad * 2;
    this.logPanel.resize(LOG.width, h).setPosition(LOG.width / 2, h / 2);
    this.resizeZone(this.logZone, LOG.width, h);
    if (!this.logOpen && entries.length > 0) {
      this.logUnread = true;
      this.refreshLogToggle();
    }
  }

  /** Ficha de un aldeano: se abre con un click sobre él y se cierra con ESC o la cruz. */
  private buildCard(): void {
    const { width, pad } = CARD;
    this.cardZone = this.add.zone(0, 0, width, 100);
    this.blockPointer(this.cardZone);
    this.cardPanel = new Panel(this, width / 2, 50, width, 100);
    this.cardName = this.add
      .text(pad, pad - 2, '', textStyle(20, { fontStyle: 'bold', color: COLOR.gold }))
      .setShadow(0, 2, '#000000', 0, false, true);
    this.cardBody = this.add.text(pad, pad + 28, '', textStyle(12, { wordWrap: { width: width - pad * 2 }, lineSpacing: 3 }));
    this.cardClose = new UiButton(this, width - 20, 20, {
      width: 24,
      height: 24,
      label: '\u00d7',
      fontSize: 16,
      onClick: () => this.hidePerson(),
    });
    this.card = this.add
      .container(0, 0, [this.cardZone, this.cardPanel, this.cardName, this.cardBody, this.cardClose])
      .setVisible(false);
  }

  showPerson(card: PersonCard): void {
    const lines = [`${card.mood} · ${card.since}`, ...card.lines];
    if (card.memories.length > 0) lines.push('', 'Recuerda:', ...card.memories);
    this.cardName.setText(card.name);
    this.cardBody.setText(lines.join('\n'));
    const h = Math.ceil(this.cardBody.y + this.cardBody.height) + CARD.pad;
    this.cardPanel.resize(CARD.width, h).setPosition(CARD.width / 2, h / 2);
    this.resizeZone(this.cardZone, CARD.width, h);
    this.card.setVisible(true);
    this.placeCard();
  }

  /** Cierra la ficha. Devuelve si estaba abierta: así ESC la cierra antes de pausar. */
  hidePerson(): boolean {
    if (!this.card.visible) return false;
    this.card.setVisible(false);
    this.registry.set('uiHover', false);
    return true;
  }

  /** Abajo a la izquierda, por encima de los avisos y de la barra de acciones. */
  private placeCard(): void {
    const bottom = this.flashY - 18;
    this.card.setPosition(10, Math.round(bottom - this.cardPanel.panelHeight));
  }

  /**
   * Menú de pausa. Tapa la pantalla con una capa que se come los clicks: con
   * el mundo en pausa, la barra de acciones igual seguiría mandando órdenes.
   */
  private buildPause(): void {
    const w = 300;
    const h = 300;
    this.pauseShade = this.add
      .rectangle(0, 0, 10, 10, 0x080504, 0.6)
      .setOrigin(0, 0)
      .setDepth(40)
      .setInteractive()
      .setVisible(false);

    const title = this.add
      .text(0, -h / 2 + 30, 'PAUSA', textStyle(30, { fontStyle: 'bold', color: COLOR.gold }))
      .setOrigin(0.5)
      .setShadow(0, 3, '#000000', 4, true, true);
    this.pauseInfo = this.add.text(0, -h / 2 + 62, '', textStyle(12, { color: COLOR.muted })).setOrigin(0.5);
    this.pauseStatus = this.add.text(0, h / 2 - 22, '', textStyle(12, { color: COLOR.good })).setOrigin(0.5);

    const option = (y: number, label: string, onClick: () => void, primary = false) => {
      const button = new UiButton(this, 0, y, { width: 220, height: 36, label, fontSize: 15, onClick });
      if (primary) button.setSelected(true);
      return button;
    };
    this.pauseMenu = this.add
      .container(0, 0, [
        new Panel(this, 0, 0, w, h),
        title,
        this.pauseInfo,
        option(-34, 'Seguir jugando', () => this.closePause(), true),
        option(10, 'Guardar', () => this.events.emit('guardar')),
        option(54, 'Guardar y salir', () => this.events.emit('guardar-y-salir')),
        option(98, 'Salir sin guardar', () => this.events.emit('salir-sin-guardar')),
        this.pauseStatus,
      ])
      .setDepth(41)
      .setVisible(false);
  }

  /** Frena el mundo y muestra el menú. Lo pide `GameScene` cuando ESC no tenía nada que cancelar. */
  openPause(info: { day: number; seed: string }): void {
    if (this.pauseOpen) return;
    this.pauseOpen = true;
    this.scene.pause('game');
    this.tooltip.setVisible(false);
    this.pauseInfo.setText(`día ${info.day}  ·  semilla ${info.seed}`);
    this.pauseStatus.setText('');
    this.pauseShade.setVisible(true);
    this.pauseMenu.setVisible(true);
  }

  private closePause(): void {
    if (!this.pauseOpen) return;
    this.pauseOpen = false;
    this.pauseShade.setVisible(false);
    this.pauseMenu.setVisible(false);
    this.tooltip.setVisible(false);
    // El botón que se apretó se esconde con el mouse encima y nunca le llega
    // el `pointerout`: sin esto el mundo creería que el mouse sigue en el HUD.
    this.registry.set('uiHover', false);
    this.scene.resume('game');
  }

  /** Resultado de un guardado pedido desde el menú. */
  saved(ok: boolean, day: number): void {
    this.pauseStatus
      .setText(ok ? `partida guardada · día ${day}` : 'no se pudo guardar: el navegador no dejó')
      .setColor(ok ? COLOR.good : COLOR.bad);
  }

  /**
   * Barra de acciones. Avisa por el emisor de la escena en vez de llamar a
   * GameScene: el HUD no tiene por qué saber quién lo escucha.
   */
  private buildActions(): void {
    const { button, narrow, height, gap, pad } = ACTIONS;
    // Ancho de cada lugar de la barra, en orden: cultivo, camino, torreta,
    // borrar, guardias, aldeano.
    const widths = [narrow, narrow, button, narrow, button, button];
    const total = widths.reduce((sum, w) => sum + w, 0) + gap * (widths.length - 1) + pad * 2;
    this.actions = this.add.container(0, 0);
    this.actionPanel = new Panel(this, 0, 0, total, height + pad * 2);
    this.actions.add(this.actionPanel);

    const slot = (i: number) => {
      let x = -total / 2 + pad;
      for (let j = 0; j < i; j++) x += widths[j] + gap;
      return x + widths[i] / 2;
    };
    const make = (i: number, label: string, event: string, extra: Partial<ButtonOptions>) => {
      const b = new UiButton(this, slot(i), 0, {
        width: widths[i],
        height,
        label,
        onClick: () => this.events.emit(event),
        ...extra,
      });
      b.onHover = (target, over) => this.showTooltip(target, over);
      this.actions.add(b);
      return b;
    };

    this.fieldButton = make(0, 'Cultivo', 'modo-cultivo', {
      hotkey: 'A',
      icon: ICON.comida,
      tooltip: 'Arrastrá un rectángulo para marcar un campo. Los aldeanos lo limpian, lo aran y lo siembran.',
    });
    this.roadButton = make(1, 'Camino', 'modo-camino', {
      hotkey: 'R',
      icon: { key: 'terrain-camino', frame: 0 },
      tooltip: 'Arrastrá para trazar un camino, con un codo. Los aldeanos andan más rápido encima. Es gratis.',
    });
    this.turretButton = make(2, 'Torreta', 'poner-torreta', {
      detail: `$${TURRET.cost}`,
      hotkey: 'T',
      icon: ICON.torreta,
      tooltip: 'Dispara de noche si un guardia la opera. Click en el mapa para ubicarla.',
    });
    this.deleteButton = make(3, 'Borrar', 'borrar', {
      hotkey: 'B',
      icon: ICON.borrar,
      tooltip: 'Click sobre un campo o un camino para sacarlo. Del camino se va el último tramo que pasa por ahí.',
    });
    this.buildGuardControl(slot(4));
    this.buyButton = make(5, 'Aldeano', 'comprar-aldeano', {
      detail: `$${VILLAGER.cost}`,
      hotkey: 'C',
      icon: ICON.aldeanos,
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
    const icon = iconImage(this, -button / 2 + 4 + ICON_SIZE / 2, 0, ICON.guardia);
    if (icon) box.add(icon);
    const left = -button / 2 + (icon ? 8 + ICON_SIZE : 12);
    box.add(this.add.text(left, -14, 'GUARDIAS', textStyle(10, { color: COLOR.muted, letterSpacing: 1 })));
    this.guardValue = this.add.text(left, -1, '', textStyle(14, { fontStyle: 'bold' }));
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
    step('+', button / 2 - 20, 'mas-guardias', 'Uno más de guardia: sale a rondar y opera las torretas. Al día siguiente descansa en la cabaña y no trabaja. Tecla +');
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
    // En pausa solo andan ESC y el silencio: el resto daría órdenes al mundo frenado.
    const on = (key: string, fn: () => void) =>
      keys.on(key, () => {
        if (!this.pauseOpen) fn();
      });
    on('keydown-A', () => this.fieldButton.press());
    on('keydown-R', () => this.roadButton.press());
    on('keydown-P', () => this.priorityToggle.press());
    on('keydown-L', () => this.logToggle.press());
    on('keydown-T', () => this.turretButton.press());
    on('keydown-B', () => this.deleteButton.press());
    on('keydown-C', () => this.buyButton.press());
    on('keydown-PLUS', () => this.events.emit('mas-guardias'));
    on('keydown-NUMPAD_ADD', () => this.events.emit('mas-guardias'));
    on('keydown-MINUS', () => this.events.emit('menos-guardias'));
    on('keydown-NUMPAD_SUBTRACT', () => this.events.emit('menos-guardias'));
    keys.on('keydown-M', () => this.muteButton.press());
    keys.on('keydown-ESC', () => {
      if (this.pauseOpen) this.closePause();
      else this.events.emit('escape');
    });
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
    // Las prioridades van abajo de lo que haya a la izquierda.
    const leftBottom = 10 + RESOURCES.height + (fits ? 0 : 8 + CENTER.height);
    this.priorities.setPosition(10, leftBottom + 8);
    this.threat.setPosition(width - 10, 10);
    const underThreat = 10 + THREAT.height + 6;
    this.muteButton.setPosition(width - 10 - this.muteButton.width / 2, underThreat + this.muteButton.height / 2);
    // La pausa va a la izquierda del silencio, o en su lugar si no hay sonido.
    const pauseRight = this.muteButton.visible ? width - 10 - this.muteButton.width - 6 : width - 10;
    this.pauseButton.setPosition(pauseRight - this.pauseButton.width / 2, underThreat + this.pauseButton.height / 2);
    this.log.setPosition(width - 10, underThreat + this.muteButton.height + 8);
    this.pauseShade.setSize(width, height);
    this.pauseShade.input?.hitArea.setSize(width, height);
    this.pauseMenu.setPosition(Math.round(width / 2), Math.round(height / 2));

    const barHeight = ACTIONS.height + ACTIONS.pad * 2;
    // Si la ventana es angosta la barra se achica entera en vez de salirse.
    const scale = Math.min(1, (width - 20) / this.actionPanel.panelWidth);
    this.actions.setScale(scale).setPosition(Math.round(width / 2), Math.round(height - 10 - (barHeight * scale) / 2));

    const above = height - 10 - barHeight * scale - 8;
    this.hintText.setPosition(Math.round(width / 2), Math.round(above));
    this.flashY = Math.round(above - 30);
    this.flashText.setPosition(Math.round(width / 2), this.flashY);
    this.placeCard();
    this.seedText.setPosition(10, height - 6);
  }

  // --- Ayuda al pasar el mouse ------------------------------------------

  /** Ayuda suelta, para lo que no es un botón. `top` es dónde arranca el cuadro. */
  private showTip(text: string | null, x: number, top: number): void {
    if (!text) {
      this.tooltip.setVisible(false);
      return;
    }
    this.tooltipText.setText(text);
    const w = Math.ceil(this.tooltipText.width) + 20;
    const h = Math.ceil(this.tooltipText.height) + 14;
    this.tooltipPanel.resize(w, h);
    const cx = Phaser.Math.Clamp(x, w / 2 + 6, this.scale.width - w / 2 - 6);
    this.tooltip.setPosition(Math.round(cx), Math.round(top + h / 2)).setVisible(true);
  }

  private showTooltip(button: UiButton, over: boolean, beside = false): void {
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
    // Al costado del panel de prioridades: arriba o abajo tapaba las otras filas.
    if (beside) {
      const right = this.priorities.x + PRIORITIES.width + 8;
      this.tooltip.setPosition(Math.round(right + w / 2), Math.round(m.ty)).setVisible(true);
      return;
    }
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

    // La comida lleva el color de su estado (ver `setFood`).
    const base = key === 'money' ? COLOR.gold : key === 'food' ? this.foodColor : COLOR.ink;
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

  /**
   * Estado de la despensa: tiñe el número y cambia el rótulo de la celda.
   * Rojo es que ya se muere gente; amarillo, que alcanza para poco; verde, que
   * está bien; oro con marca, que sobra y por eso llega gente nueva.
   */
  setFood(report: FoodReport): void {
    const days = Number.isFinite(report.days) ? Math.floor(report.days) : 0;
    const numbers = `Alcanza para ${days} ${days === 1 ? 'día' : 'días'}: se cosecharon ${report.production} en el último día y la aldea come ${report.consumption} por día.`;
    const tips: Record<FoodStatus, string> = {
      hambre: 'No queda comida: cada minuto se muere alguien de hambre. Hay que cosechar ya.',
      poco: `Queda poca comida. ${numbers}`,
      bien: `${numbers}\nCon la despensa llena llega gente nueva.`,
      lleno: `Despensa llena: al amanecer llega alguien a vivir a la aldea y la despensa paga ${ARRIVAL.foodCost} de comida por recibirlo.\n${numbers}`,
    };
    this.foodTip = tips[report.status];
    if (this.foodHover) this.showTip(this.foodTip, 10 + 2.5 * RESOURCES.cell + 10, 10 + RESOURCES.height + 6);

    if (report.status === this.foodStatus) return;
    this.foodStatus = report.status;
    const look = FOOD_LOOK[report.status];
    this.foodColor = look.color;
    const cell = this.stats.food;
    cell.label.setText(look.label).setColor(report.status === 'bien' ? COLOR.muted : look.color);
    cell.value.setColor(look.color);
  }

  setAreas(count: number, tiles: number): void {
    this.areaCount = count;
    this.areaTiles = tiles;
    this.refreshAreas();
  }

  private refreshAreas(): void {
    const parts = [
      `${this.areaCount} ${this.areaCount === 1 ? 'campo' : 'campos'}`,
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
    resting: number;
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
    if (threat.resting > 0) parts.push(`${threat.resting} ${threat.resting === 1 ? 'descansa' : 'descansan'}`);
    this.threatDetail.setText(parts.join('  ·  '));
    this.threatDetail.setColor(fighting || tonight ? '#e8a08f' : COLOR.muted);
  }

  /** Cuántos aldeanos se quedan afuera de noche; el resto se guarda en la cabaña. */
  setGuards(guards: number, population: number): void {
    this.guardValue.setText(`${guards} de ${population}`);
  }

  /** Refleja la prioridad de cada trabajo y cuántos de cada uno esperan. */
  setPriorities(levels: Record<JobKind, number>, pending: Record<JobKind, number>): void {
    for (const kind of JOB_KINDS) {
      this.markPriority(kind, levels[kind]);
      const count = pending[kind];
      this.priorityCounts[kind].setText(count > 0 ? `${count} esperan` : '').setColor(COLOR.muted);
    }
  }

  /** Prende o apaga el botón de compra según alcance la plata. */
  setCanBuy(canBuy: boolean): void {
    this.buyButton.setDisabled(!canBuy);
  }

  /** Refleja qué hace el botón izquierdo: marcar campos, trazar caminos, borrar o poner torretas. */
  setMode(mode: Mode): void {
    this.fieldButton.setSelected(mode === 'cultivo');
    this.roadButton.setSelected(mode === 'camino');
    this.deleteButton.setSelected(mode === 'borrar');
    this.turretButton.setSelected(mode === 'torreta');

    const hints: Record<string, string> = {
      borrar: 'BORRAR · click sobre un campo o un camino · ESC para salir',
      camino: 'CAMINO · arrastrá para trazarlo, dobla una vez · ESC para salir',
      torreta: 'TORRETA · click para ubicarla · necesita un guardia que la opere · ESC para salir',
      cultivo: 'arrastrá con el botón izquierdo para marcar un campo · botón derecho: mover · rueda: zoom',
    };
    this.hintText.setText(hints[mode]);
    this.hintText.setColor(mode === 'cultivo' ? COLOR.muted : COLOR.gold);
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
    if (this.textures.exists('ui-iconos')) this.muteButton.setIcon(muted ? ICON.mudo : ICON.sonido);
    else this.muteButton.setLabel(muted ? 'sin sonido' : 'sonido');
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
