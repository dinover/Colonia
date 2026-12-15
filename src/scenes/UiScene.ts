import Phaser from 'phaser';
import { ARRIVAL, DAY_CYCLE, JOB_PRIORITY, STARTING_MONEY, STARTING_VILLAGERS, TURRET, VILLAGER } from '../config';
import type { FoodReport, FoodStatus, Phase } from '../sim/colony';
import { JOB_KINDS, PRIORITY_LEVELS, type JobKind } from '../sim/jobs';
import type { LogEntry, PersonCard } from '../sim/social';
import { soundFor } from '../audio/sound';
import { COLOR, fitText, ICON, ICON_SIZE, iconImage, Panel, textStyle, UiButton, type ButtonOptions } from '../ui/kit';

/**
 * HUD.
 *
 * Va en una escena aparte a propósito: la cámara del mundo corre con zoom 3, y
 * el zoom escala también a los objetos con scrollFactor 0, así que cualquier UI
 * dibujada en la escena del juego termina fuera de pantalla. Esta escena tiene
 * su propia cámara sin zoom.
 *
 * Todo vive en una sola barra abajo, partida en tres zonas según lo que se
 * decide mirándolas: a la izquierda la aldea (lo que se tiene, y comprar gente),
 * al centro las órdenes (qué hacer) y a la derecha la noche (lo que viene, la
 * cabaña y los guardias). Antes eran seis paneles sueltos que tapaban el mapa
 * por todos lados; así el mapa queda libre arriba, que es por donde también
 * llegan los enemigos. Las prioridades y el registro son cajones que suben
 * desde la barra.
 */

/** Cuánto queda en pantalla un mensaje de `flash`, en milisegundos. */
const FLASH_MS = 2600;

// Medidas pensadas para Press Start 2P, que es monoespaciada: cada letra mide
// lo que el tamaño (12 px de texto son 12 px de ancho por letra).
/** Alto de un renglón de la barra; en ventanas angostas las órdenes bajan a un segundo renglón de `ordersRow`. */
const DOCK = { height: 116, ordersRow: 56, margin: 10 };
const VILLAGE = { width: 350, cell: 112 };
/** Zona de la noche: las barras de la cabaña y del día arrancan en `barX`. */
const NIGHT = { width: 340, barX: 74, barWidth: 186 };
const SIDE = { width: 56 };
/** Botones de órdenes: con nombre si entran, y si no solo el ícono y la tecla. */
const TOOLS = { narrow: 140, wide: 200, compact: 56, compactWide: 110, height: 40, gap: 8 };
const TABS = { width: 190, height: 30, gap: 8 };
const PRIORITIES = { width: 320, row: 28, button: 26, gap: 4 };
const PRIORITIES_BODY = PRIORITIES.row * JOB_KINDS.length + 10;
const LOG = { width: 420, pad: 12 };
const CARD = { width: 340, pad: 14 };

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

/** Qué hace el botón izquierdo del mouse sobre el mapa. */
export type Mode = 'cultivo' | 'camino' | 'borrar' | 'torreta';

type StatKey = 'money' | 'population' | 'food';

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
  lleno: { label: 'LLENA ✦', color: '#ffd76e' },
};

export class UiScene extends Phaser.Scene {
  // La barra y sus zonas. Cada zona es un contenedor con el origen en su
  // esquina de arriba a la izquierda; `layout()` las ubica según el ancho.
  private dock!: Phaser.GameObjects.Container;
  private dockPanel!: Panel;
  private dockLines!: Phaser.GameObjects.Graphics;
  private dockZone!: Phaser.GameObjects.Zone;
  private village!: Phaser.GameObjects.Container;
  private orders!: Phaser.GameObjects.Container;
  private night!: Phaser.GameObjects.Container;
  private side!: Phaser.GameObjects.Container;
  /** Los botones de órdenes van con nombre o solo con ícono; se rehacen al cambiar. */
  private toolsCompact: boolean | null = null;
  private tools: UiButton[] = [];
  private mode: Mode = 'cultivo';

  private stats!: Record<StatKey, StatCell>;
  private areasText!: Phaser.GameObjects.Text;
  /** Color del número de comida según el estado de la despensa. */
  private foodColor: string = COLOR.ink;
  private foodStatus: FoodStatus | null = null;
  private foodTip = '';
  /** El mouse está sobre la celda de comida: la ayuda se actualiza en vivo. */
  private foodHover = false;
  private foodCell!: Phaser.GameObjects.Zone;
  private areaCount = 0;
  private areaTiles = 0;
  private pendingJobs = 0;

  private cabinBar!: Phaser.GameObjects.Graphics;
  private cabinValue!: Phaser.GameObjects.Text;
  private lastCabin = 1;
  private phaseBar!: Phaser.GameObjects.Graphics;
  private phaseLabel!: Phaser.GameObjects.Text;
  private phaseValue!: Phaser.GameObjects.Text;
  private threatTitle!: Phaser.GameObjects.Text;
  private threatDetail!: Phaser.GameObjects.Text;
  private guardValue!: Phaser.GameObjects.Text;

  private priorityToggle!: UiButton;
  private priorityDrawer!: Phaser.GameObjects.Container;
  private prioritiesOpen = false;
  private priorityButtons = {} as Record<JobKind, UiButton[]>;
  private priorityCounts = {} as Record<JobKind, Phaser.GameObjects.Text>;

  private muteButton!: UiButton;
  private pauseButton!: UiButton;

  private logToggle!: UiButton;
  private logDrawer!: Phaser.GameObjects.Container;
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

  private fieldButton!: UiButton;
  private roadButton!: UiButton;
  private turretButton!: UiButton;
  private deleteButton!: UiButton;
  private buyButton!: UiButton;

  private hintText!: Phaser.GameObjects.Text;
  private flashText!: Phaser.GameObjects.Text;
  private flashY = 0;
  private flashEvent?: Phaser.Time.TimerEvent;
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

  create(): void {
    this.buildDock();
    this.buildVillage();
    this.buildOrders();
    this.buildNight();
    this.buildSide();
    this.buildPriorities();
    this.buildLog();
    this.buildMessages();
    this.buildTooltip();
    this.buildBanner();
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

  private buildDock(): void {
    this.dock = this.add.container(0, 0);
    // La barra entera frena el puntero: sin esto, un click en un hueco de la
    // barra le llegaría al mapa y marcaría un campo abajo de ella.
    this.dockZone = this.add.zone(0, 0, 10, 10);
    this.blockPointer(this.dockZone);
    this.dockPanel = new Panel(this, 0, 0, 10, 10);
    this.dockLines = this.add.graphics();
    this.village = this.add.container(0, 0);
    this.orders = this.add.container(0, 0);
    this.night = this.add.container(0, 0);
    this.side = this.add.container(0, 0);
    this.dock.add([this.dockZone, this.dockPanel, this.dockLines, this.village, this.orders, this.night, this.side]);
  }

  /** La aldea: oro, aldeanos y comida, cómo van los campos, y comprar gente. */
  private buildVillage(): void {
    const { cell } = VILLAGE;
    const labels: Record<StatKey, string> = { money: 'ORO', population: 'ALDEANOS', food: 'COMIDA' };
    const icons: Record<StatKey, number> = { money: ICON.oro, population: ICON.aldeanos, food: ICON.comida };
    const cells = {} as Record<StatKey, StatCell>;
    (Object.keys(labels) as StatKey[]).forEach((key, i) => {
      const left = 10 + i * cell;
      const icon = iconImage(this, left + ICON_SIZE / 2, 26, icons[key]);
      if (icon) this.village.add(icon);
      // Sin el arte de la tanda 5 no hay ícono y el texto ocupa su lugar.
      const x = left + (icon ? ICON_SIZE + 4 : 0);
      const label = this.add.text(x, 10, labels[key], textStyle(10, { color: COLOR.muted }));
      const value = this.add
        .text(x, 22, '', textStyle(16, { color: key === 'money' ? COLOR.gold : COLOR.ink }))
        .setShadow(0, 2, '#000000', 0, false, true);
      this.village.add([label, value]);
      cells[key] = { label, value, last: null };
    });
    this.stats = cells;

    // La celda de comida explica su color al pasar el mouse: el estado sale de
    // una cuenta (días que alcanza) que el número solo no dice.
    this.foodCell = this.add
      .zone(10 + 2 * cell, 0, cell, 44)
      .setOrigin(0, 0)
      .setInteractive();
    this.foodCell.on('pointerover', () => {
      this.foodHover = true;
      this.registry.set('uiHover', true);
      this.showFoodTip();
    });
    this.foodCell.on('pointerout', () => {
      this.foodHover = false;
      this.showTip(null, 0, 0);
    });
    this.village.add(this.foodCell);

    this.areasText = this.add.text(10, 50, '', textStyle(10, { color: COLOR.muted }));
    this.village.add(this.areasText);

    // Comprar va al lado del número de aldeanos: es la misma decisión.
    this.buyButton = new UiButton(this, 10 + 120, 88, {
      width: 240,
      height: 32,
      label: 'Aldeano',
      detail: `$${VILLAGER.cost}`,
      hotkey: 'C',
      icon: ICON.aldeanos,
      fontSize: 12,
      tooltip: 'Un trabajador más. De noche puede hacer guardia.',
      onClick: () => this.events.emit('comprar-aldeano'),
    });
    this.buyButton.onHover = (target, over) => this.showTooltip(target, over);
    this.village.add(this.buyButton);
  }

  /**
   * Las órdenes: los cuatro modos del mouse y las pestañas de prioridades y
   * registro. Los modos se arman en `buildTools`, que se rehace con el ancho.
   */
  private buildOrders(): void {
    this.priorityToggle = new UiButton(this, 0, 0, {
      width: TABS.width,
      height: TABS.height,
      label: '',
      fontSize: 12,
      hotkey: 'P',
      tooltip: 'Qué hacen primero los aldeanos: limpiar, arar, sembrar o cosechar.',
      onClick: () => this.setPrioritiesOpen(!this.prioritiesOpen),
    });
    this.priorityToggle.onHover = (target, over) => this.showTooltip(target, over);
    this.logToggle = new UiButton(this, 0, 0, {
      width: TABS.width,
      height: TABS.height,
      label: '',
      fontSize: 12,
      hotkey: 'L',
      tooltip: 'Lo que fue pasando en la aldea: quién llegó, quién cayó herido, quiénes se hicieron amigos.',
      onClick: () => this.setLogOpen(!this.logOpen),
    });
    this.logToggle.onHover = (target, over) => this.showTooltip(target, over);
    this.orders.add([this.priorityToggle, this.logToggle]);
  }

  /**
   * Los botones de los modos. Con lugar llevan el nombre; si no, el ícono y la
   * tecla, y el nombre pasa a la ayuda. Se rehacen enteros al cambiar porque un
   * `UiButton` no cambia de ancho.
   */
  private buildTools(compact: boolean): void {
    for (const b of this.tools) b.destroy();
    this.toolsCompact = compact;
    // `shown` es lo que se lee en el botón; `name`, cómo se llama en la ayuda.
    const make = (width: number, name: string, event: string, extra: Partial<ButtonOptions>, shown = compact ? '' : name) => {
      const label = name;
      const b = new UiButton(this, 0, 0, {
        width,
        height: TOOLS.height,
        label: shown,
        fontSize: 12,
        onClick: () => this.events.emit(event),
        ...extra,
        tooltip: compact ? `${label}: ${extra.tooltip}` : extra.tooltip,
      });
      b.onHover = (target, over) => this.showTooltip(target, over);
      this.orders.add(b);
      return b;
    };
    const narrow = compact ? TOOLS.compact : TOOLS.narrow;
    this.fieldButton = make(narrow, 'Cultivo', 'modo-cultivo', {
      hotkey: 'A',
      icon: ICON.comida,
      tooltip: 'Arrastrá un rectángulo para marcar un campo. Los aldeanos lo limpian, lo aran y lo siembran.',
    });
    this.roadButton = make(narrow, 'Camino', 'modo-camino', {
      hotkey: 'R',
      icon: { key: 'terrain-camino', frame: 0 },
      tooltip: 'Arrastrá para trazar un camino, con un codo. Los aldeanos andan más rápido encima. Es gratis.',
    });
    // Sin nombre, el precio queda como texto: es lo que hay que saber antes de apretar.
    this.turretButton = make(
      compact ? TOOLS.compactWide : TOOLS.wide,
      'Torreta',
      'poner-torreta',
      {
        detail: compact ? undefined : `$${TURRET.cost}`,
        hotkey: 'T',
        icon: ICON.torreta,
        tooltip: `Cuesta $${TURRET.cost}. Dispara de noche si un guardia la opera. Click en el mapa para ubicarla.`,
      },
      compact ? `$${TURRET.cost}` : 'Torreta',
    );
    this.deleteButton = make(narrow, 'Borrar', 'borrar', {
      hotkey: 'B',
      icon: ICON.borrar,
      tooltip: 'Click sobre un campo o un camino para sacarlo. Del camino se va el último tramo que pasa por ahí.',
    });
    this.tools = [this.fieldButton, this.roadButton, this.turretButton, this.deleteButton];
    // Un botón destruido con el mouse encima nunca avisa que el mouse se fue.
    this.registry.set('uiHover', false);
    this.setMode(this.mode);
  }

  private toolsWidth(compact: boolean): number {
    const widths = compact
      ? [TOOLS.compact, TOOLS.compact, TOOLS.compactWide, TOOLS.compact]
      : [TOOLS.narrow, TOOLS.narrow, TOOLS.wide, TOOLS.narrow];
    return widths.reduce((sum, w) => sum + w, 0) + TOOLS.gap * (widths.length - 1);
  }

  /** Ancho de la zona de órdenes: las pestañas abajo de los modos, o al lado. */
  private ordersWidth(compact: boolean, inline: boolean): number {
    const tabs = TABS.width * 2 + TABS.gap;
    const tools = this.toolsWidth(compact);
    return (inline ? tools + 16 + tabs : Math.max(tools, tabs)) + 20;
  }

  /** Acomoda modos y pestañas adentro de la zona, en dos renglones o en uno. */
  private arrangeOrders(inline: boolean): void {
    let x = 10;
    const toolsY = inline ? DOCK.ordersRow / 2 : 34;
    for (const b of this.tools) {
      b.setPosition(x + b.width / 2, toolsY);
      x += b.width + TOOLS.gap;
    }
    // Abajo de los modos van centradas: recostadas a la izquierda la zona se veía torcida.
    const tabs = TABS.width * 2 + TABS.gap;
    const tools = x - TOOLS.gap - 10;
    const tabsLeft = inline ? x - TOOLS.gap + 16 : 10 + Math.max(0, Math.round((tools - tabs) / 2));
    const tabsY = inline ? DOCK.ordersRow / 2 : 88;
    this.priorityToggle.setPosition(tabsLeft + TABS.width / 2, tabsY);
    this.logToggle.setPosition(tabsLeft + TABS.width + TABS.gap + TABS.width / 2, tabsY);
  }

  /** La noche: cuál es, cómo está la aldea, la cabaña, el reloj y los guardias. */
  private buildNight(): void {
    const { barX } = NIGHT;
    const right = NIGHT.width - 10;
    this.threatTitle = this.add.text(10, 8, '', textStyle(16)).setShadow(0, 2, '#000000', 0, false, true);
    this.threatDetail = this.add.text(10, 30, '', textStyle(12, { color: COLOR.muted }));
    this.night.add([this.threatTitle, this.threatDetail]);

    this.night.add(this.add.text(10, 52, 'CABAÑA', textStyle(10, { color: COLOR.muted })));
    this.cabinBar = this.add.graphics();
    this.cabinValue = this.add.text(right, 52, '', textStyle(10)).setOrigin(1, 0);
    this.phaseLabel = this.add.text(10, 68, '', textStyle(10));
    this.phaseBar = this.add.graphics();
    this.phaseValue = this.add.text(right, 68, '', textStyle(10, { color: COLOR.muted })).setOrigin(1, 0);
    this.night.add([this.cabinBar, this.cabinValue, this.phaseLabel, this.phaseBar, this.phaseValue]);

    // Guardias de noche: un número con menos y más.
    this.night.add(this.add.text(10, 92, 'GUARDIAS', textStyle(10, { color: COLOR.muted })));
    this.guardValue = this.add.text(barX + 8, 90, '', textStyle(12));
    this.night.add(this.guardValue);
    const step = (label: string, x: number, event: string, tip: string) => {
      const b = new UiButton(this, x, 96, { width: 26, height: 26, label, fontSize: 12, tooltip: tip, onClick: () => this.events.emit(event) });
      b.onHover = (target, over) => this.showTooltip(target, over);
      this.night.add(b);
    };
    step('-', right - 44, 'menos-guardias', 'Uno menos de guardia: se queda en la cabaña de noche. Tecla −');
    step('+', right - 13, 'mas-guardias', 'Uno más de guardia: sale a rondar y opera las torretas. Al día siguiente descansa en la cabaña y no trabaja. Tecla +');
  }

  /** Pausa y sonido, en el borde derecho de la barra. */
  private buildSide(): void {
    // El silencio lo maneja el HUD solo: el sonido es uno para todo el juego y
    // no es parte de la partida. Queda guardado entre partidas.
    const audio = soundFor(this);
    // Con el arte es solo el ícono; sin el arte, una letra (ver refreshMute).
    const iconOnly = this.textures.exists('ui-iconos');
    this.pauseButton = new UiButton(this, SIDE.width / 2, 30, {
      width: 40,
      height: 38,
      label: 'II',
      fontSize: 12,
      tooltip: 'Pausa: guardar la partida o salir. Tecla ESC',
      onClick: () => this.events.emit('pausa'),
    });
    this.pauseButton.onHover = (button, over) => this.showTooltip(button, over);
    this.muteButton = new UiButton(this, SIDE.width / 2, 76, {
      width: 40,
      height: 38,
      label: '',
      icon: ICON.sonido,
      hotkey: 'M',
      fontSize: 8,
      tooltip: 'Silenciar o volver a prender el sonido.',
      onClick: () => {
        audio?.toggleMute();
        this.refreshMute();
      },
    });
    this.muteButton.setVisible(audio !== null);
    this.muteButton.onHover = (button, over) => this.showTooltip(button, over);
    if (!iconOnly) this.muteButton.setLabel('M');
    this.refreshMute();
    this.side.add([this.pauseButton, this.muteButton]);
  }

  /**
   * Qué hacen primero los aldeanos. Cada fila es un trabajo con tres botones,
   * y el elegido queda prendido. Sirve para planificar: marcar campos con
   * limpiar y arar en 3 y que no los toquen hasta terminar lo demás.
   */
  private buildPriorities(): void {
    const { width, row, button, gap } = PRIORITIES;
    this.priorityDrawer = this.add.container(0, 0);
    const zone = this.add.zone(0, 0, width, PRIORITIES_BODY);
    this.blockPointer(zone);
    this.priorityDrawer.add([zone, new Panel(this, width / 2, PRIORITIES_BODY / 2, width, PRIORITIES_BODY)]);

    const buttonsLeft = width - 10 - button * PRIORITY_LEVELS.length - gap * (PRIORITY_LEVELS.length - 1);
    JOB_KINDS.forEach((kind, i) => {
      const y = 5 + i * row + row / 2;
      this.priorityDrawer.add(this.add.text(12, y, JOB_LABEL[kind], textStyle(12)).setOrigin(0, 0.5));
      // Cuántos de ese trabajo esperan: es lo que dice si hace falta subirlo.
      const count = this.add.text(buttonsLeft - 10, y, '', textStyle(11, { color: COLOR.muted })).setOrigin(1, 0.5);
      this.priorityDrawer.add(count);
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
        this.priorityDrawer.add(b);
        return b;
      });
    });
    this.setPrioritiesOpen(false);
  }

  /** Abre o cierra un cajón. Uno solo a la vez: los dos suben del mismo lugar y se pisarían. */
  private setPrioritiesOpen(open: boolean): void {
    this.prioritiesOpen = open;
    if (open && this.logOpen) this.setLogOpen(false);
    if (!open && this.priorityDrawer.visible) this.registry.set('uiHover', false);
    this.priorityDrawer.setVisible(open);
    // La letra no trae ▸ ni ▾: con esos el navegador mezclaba otra fuente.
    this.priorityToggle.setLabel(`${open ? '-' : '+'} Prioridades`).setSelected(open);
    this.placeDrawers();
  }

  private markPriority(kind: JobKind, level: number): void {
    this.priorityButtons[kind].forEach((b, j) => b.setSelected(PRIORITY_LEVELS[j] === level));
  }

  /**
   * Una zona invisible detrás de un panel que avisa que el mouse está en el
   * HUD: sin esto, un click sobre la barra, el registro o la ficha también le
   * llegaría al mapa y empezaría a marcar un campo.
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
    const { width } = LOG;
    this.logDrawer = this.add.container(0, 0);
    this.logZone = this.add.zone(0, 0, width, 40);
    this.blockPointer(this.logZone);
    this.logPanel = new Panel(this, width / 2, 20, width, 40);
    this.logText = this.add.text(LOG.pad, LOG.pad, '', textStyle(12, { wordWrap: { width: width - LOG.pad * 2 } }));
    this.logDrawer.add([this.logZone, this.logPanel, this.logText]);
    this.setLog([]);
    this.setLogOpen(false);
  }

  private setLogOpen(open: boolean): void {
    this.logOpen = open;
    if (open) {
      this.logUnread = false;
      if (this.prioritiesOpen) this.setPrioritiesOpen(false);
    } else if (this.logDrawer.visible) this.registry.set('uiHover', false);
    this.logDrawer.setVisible(open);
    this.refreshLogToggle();
    this.placeDrawers();
  }

  private refreshLogToggle(): void {
    const mark = this.logUnread ? ' •' : '';
    this.logToggle.setLabel(`${this.logOpen ? '-' : '+'} Registro${mark}`).setSelected(this.logOpen);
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
    this.placeDrawers();
  }

  /**
   * Los cajones suben desde la barra, alineados con su pestaña. Mientras hay
   * uno abierto la ayuda del modo se esconde: quedaba por debajo del cajón.
   */
  private placeDrawers(): void {
    if (!this.dock || !this.priorityDrawer || !this.logDrawer) return;
    const { width } = this.scale;
    const top = this.dock.y - 6;
    const place = (drawer: Phaser.GameObjects.Container, tab: UiButton, w: number, h: number) => {
      const m = tab.getWorldTransformMatrix();
      const left = m.tx - (tab.width / 2) * m.scaleX;
      drawer.setPosition(Math.round(Phaser.Math.Clamp(left, 10, width - w - 10)), Math.round(top - h));
    };
    place(this.priorityDrawer, this.priorityToggle, PRIORITIES.width, PRIORITIES_BODY);
    place(this.logDrawer, this.logToggle, LOG.width, this.logPanel.panelHeight);
    this.hintText?.setVisible(!this.prioritiesOpen && !this.logOpen);
    // El aviso va en el medio, justo donde sube el cajón: si hay uno abierto, por encima.
    if (this.flashText?.visible && !this.tweens.isTweening(this.flashText)) this.flashText.y = this.flashTop();
  }

  /** Dónde va el aviso: arriba de la ayuda del modo, o del cajón abierto. */
  private flashTop(): number {
    const drawer = this.prioritiesOpen ? this.priorityDrawer : this.logOpen ? this.logDrawer : null;
    return drawer ? Math.min(this.flashY, drawer.y - 10) : this.flashY;
  }

  /** Ficha de un aldeano: se abre con un click sobre él y se cierra con ESC o la cruz. */
  private buildCard(): void {
    const { width, pad } = CARD;
    this.cardZone = this.add.zone(0, 0, width, 100);
    this.blockPointer(this.cardZone);
    this.cardPanel = new Panel(this, width / 2, 50, width, 100);
    this.cardName = this.add
      .text(pad, pad, '', textStyle(20, { color: COLOR.gold }))
      .setShadow(0, 2, '#000000', 0, false, true);
    this.cardBody = this.add.text(pad, pad + 28, '', textStyle(12, { wordWrap: { width: width - pad * 2 }, lineSpacing: 3 }));
    this.cardClose = new UiButton(this, width - 20, 20, {
      width: 24,
      height: 24,
      label: '×',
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

  /** Abajo a la izquierda, por encima de los avisos y de la barra. */
  private placeCard(): void {
    const bottom = this.flashY - 18;
    this.card.setPosition(10, Math.round(bottom - this.cardPanel.panelHeight));
  }

  /**
   * Menú de pausa. Tapa la pantalla con una capa que se come los clicks: con
   * el mundo en pausa, la barra de acciones igual seguiría mandando órdenes.
   * La semilla se ve acá: en la pantalla de juego no hacía falta tenerla siempre.
   */
  private buildPause(): void {
    const w = 380;
    const h = 300;
    this.pauseShade = this.add
      .rectangle(0, 0, 10, 10, 0x080504, 0.6)
      .setOrigin(0, 0)
      .setDepth(40)
      .setInteractive()
      .setVisible(false);

    const title = this.add
      .text(0, -h / 2 + 30, 'PAUSA', textStyle(30, { color: COLOR.gold }))
      .setOrigin(0.5)
      .setShadow(0, 3, '#000000', 4, true, true);
    this.pauseInfo = this.add.text(0, -h / 2 + 62, '', textStyle(12, { color: COLOR.muted })).setOrigin(0.5);
    this.pauseStatus = this.add.text(0, h / 2 - 22, '', textStyle(12, { color: COLOR.good })).setOrigin(0.5);

    const option = (y: number, label: string, onClick: () => void, primary = false) => {
      const button = new UiButton(this, 0, y, { width: 280, height: 36, label, fontSize: 15, onClick });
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
    fitText(this.pauseInfo.setText(`día ${info.day} · semilla ${info.seed}`), 360);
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
    fitText(this.pauseStatus, 360);
  }

  private buildMessages(): void {
    this.hintText = this.add
      .text(0, 0, '', textStyle(12, { color: COLOR.muted, backgroundColor: 'rgba(12,8,6,0.72)', padding: { x: 10, y: 4 }, align: 'center' }))
      .setOrigin(0.5, 1);
    this.flashText = this.add
      .text(0, 0, '', textStyle(18, { color: COLOR.gold, stroke: '#140c08', strokeThickness: 4 }))
      .setOrigin(0.5, 1)
      .setVisible(false);
  }

  private buildTooltip(): void {
    this.tooltipPanel = new Panel(this, 0, 0, 100, 30);
    this.tooltipText = this.add
      .text(0, 0, '', textStyle(12, { wordWrap: { width: 300 } }))
      .setOrigin(0.5);
    this.tooltip = this.add.container(0, 0, [this.tooltipPanel, this.tooltipText]).setDepth(30).setVisible(false);
  }

  private buildBanner(): void {
    this.bannerTitle = this.add
      .text(0, 0, '', textStyle(46, { color: COLOR.gold, stroke: '#140c08', strokeThickness: 8 }))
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

  /**
   * Arma la barra según el ancho de la ventana. Prueba de más cómodo a más
   * apretado: todo en un renglón con nombres en los modos; en un renglón con
   * los modos solo con ícono; y en dos renglones, con las órdenes abajo. Si ni
   * así entra, la barra se achica entera.
   */
  private layout(): void {
    const { width, height } = this.scale;
    const avail = width - DOCK.margin * 2;
    const fixed = VILLAGE.width + NIGHT.width + SIDE.width;
    let compact = false;
    let twoRows = false;
    if (fixed + this.ordersWidth(false, false) > avail) {
      if (fixed + this.ordersWidth(true, false) <= avail) compact = true;
      else {
        twoRows = true;
        compact = this.ordersWidth(false, true) > avail;
      }
    }
    if (compact !== this.toolsCompact) this.buildTools(compact);
    this.arrangeOrders(twoRows);

    const needed = twoRows ? Math.max(fixed, this.ordersWidth(compact, true)) : 0;
    const scale = twoRows ? Math.min(1, avail / needed) : 1;
    // La barra va de lado a lado: si se achica, se dibuja más ancha para que
    // achicada siga llenando la ventana.
    const dockW = Math.round(avail / scale);
    const dockH = DOCK.height + (twoRows ? DOCK.ordersRow : 0);
    this.dockPanel.resize(dockW, dockH).setPosition(dockW / 2, dockH / 2);
    this.resizeZone(this.dockZone, dockW, dockH);

    const nightX = dockW - SIDE.width - NIGHT.width;
    this.village.setPosition(0, 0);
    this.night.setPosition(nightX, 0);
    this.side.setPosition(dockW - SIDE.width, 0);
    const ordersW = this.ordersWidth(compact, twoRows);
    if (twoRows) this.orders.setPosition(Math.round((dockW - ordersW) / 2), DOCK.height);
    else this.orders.setPosition(Math.round(VILLAGE.width + (nightX - VILLAGE.width - ordersW) / 2), 0);

    // Separadores entre zonas: una línea oscura con el borde claro al lado,
    // como las juntas de los tablones del panel.
    const lines = this.dockLines.clear();
    const seam = (x: number, y: number, w: number, h: number) => {
      lines.fillStyle(0x0b0706, 1).fillRect(x, y, w, h);
      lines.fillStyle(0x6e5338, 0.5).fillRect(x + (w > h ? 0 : w), y + (w > h ? h : 0), w > h ? w : 1, w > h ? 1 : h);
    };
    const inner = DOCK.height - 16;
    if (!twoRows) seam(VILLAGE.width - 1, 8, 2, inner);
    seam(nightX - 1, 8, 2, inner);
    seam(dockW - SIDE.width - 1, 8, 2, inner);
    if (twoRows) {
      seam(VILLAGE.width - 1, 8, 2, inner);
      seam(8, DOCK.height - 1, dockW - 16, 2);
    }

    this.dock.setScale(scale).setPosition(DOCK.margin, Math.round(height - DOCK.margin - dockH * scale));

    this.pauseShade.setSize(width, height);
    this.pauseShade.input?.hitArea.setSize(width, height);
    this.pauseMenu.setPosition(Math.round(width / 2), Math.round(height / 2));

    this.placeMessages();
  }

  /**
   * La ayuda del modo va pegada arriba de la barra, y el aviso y la ficha
   * arriba de ella. La ayuda puede ocupar dos renglones, así que se rehace
   * también al cambiar de modo.
   */
  private placeMessages(): void {
    const { width } = this.scale;
    const above = this.dock.y - 8;
    // En ventanas angostas ni a 8 px entra en un renglón: parte en dos antes que salirse.
    this.hintText.setWordWrapWidth(width - 40).setPosition(Math.round(width / 2), Math.round(above));
    this.flashY = Math.round(above - this.hintText.height - 10);
    if (!this.tweens.isTweening(this.flashText)) this.flashText.setPosition(Math.round(width / 2), this.flashTop());
    else this.flashText.x = Math.round(width / 2);
    this.placeCard();
    this.placeDrawers();
  }

  // --- Ayuda al pasar el mouse ------------------------------------------

  /** Ayuda suelta, para lo que no es un botón. `bottom` es dónde termina el cuadro. */
  private showTip(text: string | null, x: number, bottom: number): void {
    if (!text) {
      this.tooltip.setVisible(false);
      return;
    }
    this.tooltipText.setText(text);
    // Margen parejo alrededor del texto: la letra pixelart pega el renglón al borde.
    const w = Math.ceil(this.tooltipText.width) + 24;
    const h = Math.ceil(this.tooltipText.height) + 22;
    this.tooltipPanel.resize(w, h);
    const cx = Phaser.Math.Clamp(x, w / 2 + 6, this.scale.width - w / 2 - 6);
    this.tooltip.setPosition(Math.round(cx), Math.round(bottom - h / 2)).setVisible(true);
  }

  /** La ayuda de la comida, arriba de su celda. */
  private showFoodTip(): void {
    const m = this.foodCell.getWorldTransformMatrix();
    this.showTip(this.foodTip, m.tx + (VILLAGE.cell / 2) * m.scaleX, this.dock.y - 6);
  }

  private showTooltip(button: UiButton, over: boolean, beside = false): void {
    if (!over || !button.tooltip) {
      this.tooltip.setVisible(false);
      return;
    }
    this.tooltipText.setText(button.tooltip);
    // Margen parejo alrededor del texto: la letra pixelart pega el renglón al borde.
    const w = Math.ceil(this.tooltipText.width) + 24;
    const h = Math.ceil(this.tooltipText.height) + 22;
    this.tooltipPanel.resize(w, h);

    // Por la matriz del mundo y no por `getBounds`: el botón está adentro de un
    // contenedor (escalado en ventanas angostas) y los bounds salían corridos.
    const m = button.getWorldTransformMatrix();
    const half = (button.height / 2) * m.scaleY;
    const { width } = this.scale;
    // Al costado del cajón de prioridades: arriba tapaba las otras filas. Si
    // a la derecha no entra, va a la izquierda.
    if (beside) {
      const drawer = this.priorityDrawer.x;
      let x = drawer + PRIORITIES.width + 8 + w / 2;
      if (x + w / 2 > width - 6) x = drawer - 8 - w / 2;
      this.tooltip.setPosition(Math.round(x), Math.round(m.ty)).setVisible(true);
      return;
    }
    // Arriba del botón: todo lo que tiene ayuda está en la barra de abajo.
    const x = Phaser.Math.Clamp(m.tx, w / 2 + 6, width - w / 2 - 6);
    this.tooltip.setPosition(Math.round(x), Math.round(m.ty - half - h / 2 - 6)).setVisible(true);
  }

  // --- Lo que pide GameScene --------------------------------------------

  /** El día no tiene celda propia: lo dice el título de la noche. */
  setStats(stats: { money: number; population: number; food: number; day: number }): void {
    this.setStat('money', stats.money);
    this.setStat('population', stats.population);
    this.setStat('food', stats.food);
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
    // Lo que queda de la celda después del ícono: con la plata en miles no entra a 16.
    fitText(cell.value, VILLAGE.cell - ICON_SIZE - 10);

    // La comida lleva el color de su estado (ver `setFood`).
    const base = key === 'money' ? COLOR.gold : key === 'food' ? this.foodColor : COLOR.ink;
    if (previous === null) {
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
    if (this.foodHover) this.showFoodTip();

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
      `${this.areaTiles} tiles`,
      `${this.pendingJobs} ${this.pendingJobs === 1 ? 'trabajo' : 'trabajos'} sin tomar`,
    ];
    fitText(this.areasText.setText(parts.join(' · ')), VILLAGE.width - 20);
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
    this.phaseValue.setText(`${left}s`);

    const { barX: x, barWidth: width } = NIGHT;
    this.phaseBar.clear();
    this.phaseBar.fillStyle(0x0b0706, 1);
    this.phaseBar.fillRect(x - 1, 68, width + 2, 8);
    this.phaseBar.fillStyle(night ? 0x22344c : 0x3a2c18, 1);
    this.phaseBar.fillRect(x, 69, width, 6);
    this.phaseBar.fillStyle(night ? 0x7aa6d8 : 0xe8b850, 1);
    this.phaseBar.fillRect(x, 69, Math.round(width * progress), 6);
  }

  /**
   * Vida de la cabaña, siempre a la vista.
   *
   * Antes aparecía como un porcentaje recién después del primer golpe, y para
   * cuando el jugador lo veía ya era tarde. Si la cabaña cae se pierde todo:
   * tiene que estar a la vista desde el principio.
   */
  setCabin(ratio: number): void {
    const clamped = Phaser.Math.Clamp(ratio, 0, 1);
    const color = clamped > 0.6 ? 0x6fae5a : clamped > 0.3 ? 0xd9a83c : 0xc0443a;
    const { barX: x, barWidth: width } = NIGHT;

    this.cabinBar.clear();
    this.cabinBar.fillStyle(0x0b0706, 1);
    this.cabinBar.fillRect(x - 1, 50, width + 2, 12);
    this.cabinBar.fillStyle(0x3a2a22, 1);
    this.cabinBar.fillRect(x, 51, width, 10);
    this.cabinBar.fillStyle(color, 1);
    this.cabinBar.fillRect(x, 51, Math.round(width * clamped), 10);
    // Brillo de arriba: sin esto la barra se ve como un rectángulo de Paint.
    this.cabinBar.fillStyle(0xffffff, 0.2);
    this.cabinBar.fillRect(x, 51, Math.round(width * clamped), 2);

    this.cabinValue.setText(`${Math.ceil(clamped * 100)}%`);
    this.cabinValue.setColor(clamped > 0.3 ? COLOR.ink : COLOR.bad);

    // Un golpe se nota: la barra parpadea si bajó desde la última vez.
    if (clamped < this.lastCabin) {
      this.tweens.add({ targets: this.cabinBar, alpha: { from: 0.3, to: 1 }, duration: 180 });
    }
    this.lastCabin = clamped;
  }

  /**
   * Estado de la amenaza: qué noche es y cómo está la aldea.
   *
   * La regla de cuántos vienen no se muestra en ningún lado, a propósito: el
   * jugador la intuye. Lo único que ve es la leyenda, que cambia en el momento
   * en que compra o pierde gente: "bulliciosa" si con la aldea como está esa
   * noche vienen, "en calma" si no.
   */
  setThreat(threat: {
    enemies: number;
    wounded: number;
    resting: number;
    night: number;
    finalNight: number;
    coming: boolean;
  }): void {
    const last = threat.night === threat.finalNight;
    const fighting = threat.enemies > 0;
    const loud = fighting || threat.coming;
    const room = NIGHT.width - 20;

    fitText(this.threatTitle.setText(last ? 'ÚLTIMA NOCHE' : `NOCHE ${threat.night} DE ${threat.finalNight}`), room);
    this.threatTitle.setColor(loud ? COLOR.bad : COLOR.ink);

    const parts: string[] = [];
    if (fighting) parts.push(`${threat.enemies} ${threat.enemies === 1 ? 'enemigo' : 'enemigos'} en el mapa`);
    else parts.push(threat.coming ? 'la aldea está bulliciosa' : 'la aldea está en calma');
    if (threat.wounded > 0) parts.push(`${threat.wounded} ${threat.wounded === 1 ? 'herido' : 'heridos'}`);
    if (threat.resting > 0) parts.push(`${threat.resting} ${threat.resting === 1 ? 'descansa' : 'descansan'}`);
    // Con heridos y descansando no entra a 12: se achica antes que salirse de la zona.
    fitText(this.threatDetail.setText(parts.join(' · ')), room);
    this.threatDetail.setColor(loud ? '#e8a08f' : COLOR.muted);
  }

  /** Cuántos aldeanos se quedan afuera de noche; el resto se guarda en la cabaña. */
  setGuards(guards: number, population: number): void {
    // Hasta los botones de menos y más.
    fitText(this.guardValue.setText(`${guards} de ${population}`), NIGHT.width - 70 - this.guardValue.x);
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
    this.mode = mode;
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
    this.hintText.setText(hints[mode]).setColor(mode === 'cultivo' ? COLOR.muted : COLOR.gold);
    if (this.dock) this.placeMessages();
  }

  /** Muestra un mensaje breve arriba de la barra. */
  flash(message: string): void {
    this.tweens.killTweensOf(this.flashText);
    fitText(this.flashText.setText(message), this.scale.width - 20).setVisible(true).setAlpha(1);
    const y = this.flashTop();
    this.tweens.add({ targets: this.flashText, y: { from: y + 6, to: y }, duration: 180 });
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

  private refreshMute(): void {
    const muted = soundFor(this)?.muted ?? false;
    if (this.textures.exists('ui-iconos')) this.muteButton.setIcon(muted ? ICON.mudo : ICON.sonido);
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
    fitText(this.bannerTitle.setText(title).setColor(color), width - 20);
    fitText(this.bannerSubtitle.setText(subtitle), width - 20);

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
