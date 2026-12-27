import Phaser from 'phaser';
import { ARRIVAL, DAY_CYCLE, FOOD, HUD, JOB_PRIORITY, ROAD, STARTING_MONEY, STARTING_VILLAGERS, TURRET, VILLAGER } from '../config';
import type { FoodReport, FoodStatus, Phase } from '../sim/colony';
import { JOB_KINDS, PRIORITY_LEVELS, type JobKind } from '../sim/jobs';
import type { LogEntry, PersonCard } from '../sim/social';
import { soundFor } from '../audio/sound';
import { arrangeBar, BAR, BarBody, barWidth, SkyClock, T, tallTexture, type Slot } from '../ui/bar';
import { Book, BOOK, type KnowledgeView, type Page } from '../ui/book';
import { HelpTip, type TipPlace } from '../ui/help';
import { BIG, bigIcon, COLOR, fitText, ICON, iconImage, Panel, SMALL, smallIcon, textStyle, UiButton, type Tip } from '../ui/kit';

/**
 * HUD.
 *
 * Va en una escena aparte a propósito: la cámara del mundo corre con zoom 3, y
 * el zoom escala también a los objetos con scrollFactor 0, así que cualquier UI
 * dibujada en la escena del juego termina fuera de pantalla. Esta escena tiene
 * su propia cámara sin zoom.
 *
 * Todo vive en una sola barra abajo, que se lee de izquierda a derecha: lo que
 * tengo, lo que hago y lo que se viene. Cada pieza es un dibujo con su número
 * abajo, sin rótulos: las palabras están en los carteles de `ui/help.ts`. Lo
 * que se aprieta va en una placa de madera; lo que solo informa, apoyado en la
 * barra. Las prioridades y el libro de la aldea (`ui/book.ts`) son cajones que
 * suben desde su botón.
 */

/** Cuánto queda en pantalla un mensaje de `flash`, en milisegundos. */
const FLASH_MS = 2600;

const DOCK_MARGIN = 10;
/** Lado de los botones grandes y de los chicos. */
const PLATE = T(32);
const STEP = T(16);
/** Cajón de prioridades: ícono, tres niveles y cuántos esperan. */
const PRIORITIES = { width: 276, pad: 14, row: 42, button: 28, buttonsLeft: 76, pitch: 40 };
const PRIORITIES_BODY = PRIORITIES.row * JOB_KINDS.length + PRIORITIES.pad * 2;
const CARD = { width: 380, pad: 22 };

const JOB_LOOK: Record<JobKind, { icon: number; name: string; text: string }> = {
  clear: { icon: SMALL.limpiar, name: 'Limpiar', text: 'Sacar yuyos, árboles y piedras de los campos.' },
  till: { icon: SMALL.arar, name: 'Arar', text: 'Arar lo que ya está limpio.' },
  plant: { icon: SMALL.sembrar, name: 'Sembrar', text: 'Sembrar lo que ya está arado.' },
  harvest: { icon: SMALL.cosechar, name: 'Cosechar', text: 'Juntar el trigo maduro: es la comida.' },
};
const LEVEL_TIP: Record<number, string> = {
  1: 'Es lo primero que hacen.',
  2: 'Lo hacen después de lo que tenga 1.',
  3: 'Solo si no queda otra cosa.',
};

const MODE_HINT: Record<Mode, string> = {
  ninguno: 'elegí una orden en la barra · arrastrá para mover el mapa · rueda: zoom',
  borrar: 'BORRAR · click sobre un campo o un camino · ESC para salir',
  camino: 'CAMINO · arrastrá para trazarlo · gasta comida · ESC para salir',
  torreta: 'TORRETA · click para ubicarla · necesita un guardia que la opere · ESC para salir',
  cultivo: 'CAMPO · arrastrá para marcarlo · botón derecho: mover el mapa · ESC para salir',
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Qué hace el botón izquierdo del mouse sobre el mapa. Con `ninguno`, moverlo. */
export type Mode = 'ninguno' | 'cultivo' | 'camino' | 'borrar' | 'torreta';

type StatKey = 'money' | 'population' | 'food';

interface StatCell {
  value: Phaser.GameObjects.Text;
  /** Lo que puede medir el número sin pisar al de al lado. */
  room: number;
  last: number | null;
}

/** Cómo se ve la despensa en cada estado: el dibujo se llena o se vacía. */
const FOOD_LOOK: Record<FoodStatus, { icon: number; color: string; title: string }> = {
  hambre: { icon: BIG.comidaVacia, color: COLOR.bad, title: 'Despensa vacía' },
  poco: { icon: BIG.comidaPoca, color: '#e6cf4a', title: 'Queda poca comida' },
  bien: { icon: BIG.comidaBien, color: COLOR.ink, title: 'Despensa bien' },
  lleno: { icon: BIG.comidaLlena, color: COLOR.good, title: 'Despensa llena' },
};

type Mood = 'calma' | 'bulliciosa' | 'enemigos';
const MOOD_ICON: Record<Mood, number> = {
  calma: BIG.calma,
  bulliciosa: BIG.bulliciosa,
  enemigos: BIG.enemigos,
};

export class UiScene extends Phaser.Scene {
  /**
   * La barra. En ventanas angostas las órdenes pasan a una segunda, arriba de
   * la otra. Los lugares de cada zona los reparte `arrangeBar` según el ancho.
   */
  private dock!: Phaser.GameObjects.Container;
  private mainBar!: { body: BarBody; zone: Phaser.GameObjects.Zone };
  private ordersBar!: { body: BarBody; zone: Phaser.GameObjects.Zone };
  private posts: Phaser.GameObjects.Image[] = [];
  private village: Slot[] = [];
  private orders: Slot[] = [];
  private night: Slot[] = [];
  private side: Slot[] = [];
  private help!: HelpTip;
  private mode: Mode = 'ninguno';

  private stats = {} as Record<StatKey, StatCell>;
  private foodIcon!: Phaser.GameObjects.Image;
  private foodReport: FoodReport = { status: 'bien', days: 0, production: 0, consumption: 0 };
  private woundedMark!: Phaser.GameObjects.Image;
  private restingMark!: Phaser.GameObjects.Image;
  private wounded = 0;
  private resting = 0;
  private areaCount = 0;
  private areaTiles = 0;
  private pendingJobs = 0;
  private pendingText!: Phaser.GameObjects.Text;

  private sky!: SkyClock;
  private nightValue!: Phaser.GameObjects.Text;
  private isNight = false;
  /** Segundos que le quedan al día o a la noche. */
  private phaseLeft = 0;
  private nightNumber = 1;
  private finalNight = 1;
  private moodIcon!: Phaser.GameObjects.Image;
  private moodValue!: Phaser.GameObjects.Text;
  private mood: Mood | null = null;
  private enemyCount = 0;
  private cabinIcon!: Phaser.GameObjects.Image;
  private cabinBar!: Phaser.GameObjects.Graphics;
  private lastCabin = 1;
  private guardValue!: Phaser.GameObjects.Text;
  private guards = 0;
  private population = 0;

  private priorityToggle!: UiButton;
  private priorityDrawer!: Phaser.GameObjects.Container;
  private prioritiesOpen = false;
  private priorityButtons = {} as Record<JobKind, UiButton[]>;
  private priorityCounts = {} as Record<JobKind, Phaser.GameObjects.Text>;

  private muteButton!: UiButton;

  private bookToggle!: UiButton;
  private book!: Book;
  private bookOpen = false;
  /** Páginas con algo que el jugador no vio. */
  private readonly unread = new Set<Page>();
  /** El lacre que avisa que hay algo sin ver en el libro. */
  private bookMark!: Phaser.GameObjects.Image;
  /** Avance de la rama que esté más cerca, debajo del botón. */
  private bookBar!: Phaser.GameObjects.Graphics;
  private bookBarFrame!: Phaser.GameObjects.Image;
  /** Lo que muestra el libro, para rehacerlo solo si cambió. */
  private shownKnowledge = '';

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
  /** Puede bajar durante la partida: la manda `GameScene`. */
  private turretCost = TURRET.cost;
  private deleteButton!: UiButton;
  private buyButton!: UiButton;

  private hintText!: Phaser.GameObjects.Text;
  private hintEvent?: Phaser.Time.TimerEvent;
  private hintOn = false;
  private flashText!: Phaser.GameObjects.Text;
  private flashY = 0;
  private flashEvent?: Phaser.Time.TimerEvent;

  private banner!: Phaser.GameObjects.Container;
  private bannerTitle!: Phaser.GameObjects.Text;
  private bannerSubtitle!: Phaser.GameObjects.Text;
  private bannerTween?: Phaser.Tweens.TweenChain;

  constructor() {
    super({ key: 'ui', active: false });
  }

  create(): void {
    this.help = new HelpTip(this);
    this.buildDock();
    this.buildVillage();
    this.buildOrders();
    this.buildNight();
    this.buildSide();
    this.buildPriorities();
    this.buildBook();
    this.buildMessages();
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
    this.setMode('ninguno');
    this.showHint(HUD.firstHintMs);
    this.setCabin(1);
    this.setPriorities({ ...JOB_PRIORITY }, { clear: 0, till: 0, plant: 0, harvest: 0 });

    // La escena del mundo maneja el arrastre de cámara; la UI no debe robarle el puntero.
    this.input.setTopOnly(true);
  }

  update(): void {
    if (!this.pauseOpen) this.help.update();
    this.dodgeHelp();
  }

  /** El cartel sale justo donde están la ayuda del modo y el aviso: se corren. */
  private dodgeHelp(): void {
    this.hintText.setVisible(this.hintOn && !this.help.visible && !this.openDrawer());
    if (this.flashText.visible && !this.tweens.isTweening(this.flashText)) this.flashText.y = this.flashTop();
  }

  // --- Armado ------------------------------------------------------------

  private buildDock(): void {
    this.dock = this.add.container(0, 0);
    const bar = (id: string) => {
      // La barra entera frena el puntero: sin esto, un click en un hueco entre
      // piezas le llegaría al mapa y marcaría un campo abajo de ella.
      const zone = this.add.zone(0, 0, 10, 10);
      this.blockPointer(zone);
      const body = new BarBody(this, id);
      this.dock.add([zone, body]);
      return { body, zone };
    };
    this.ordersBar = bar('ordenes');
    this.mainBar = bar('aldea');
    this.posts = [0, 1, 2].map(() => this.add.image(0, 0, tallTexture(this, 'ui-poste')).setOrigin(0, 0).setScale(T(1)));
    this.dock.add(this.posts);
  }

  /** Un lugar de la barra, con el origen en su centro y arriba de todo. */
  private slot(zone: Slot[], width: number, gap?: number): Phaser.GameObjects.Container {
    const node = this.add.container(0, 0);
    this.dock.add(node);
    zone.push({ node, width, gap });
    return node;
  }

  /** El número de abajo de una pieza. */
  private numberText(node: Phaser.GameObjects.Container, color: string = COLOR.ink): Phaser.GameObjects.Text {
    const text = this.add.text(0, BAR.numberY, '', textStyle(16, { color })).setOrigin(0.5, 0);
    node.add(text);
    return text;
  }

  /** Lo que solo informa también tiene cartel: esta zona cubre el dibujo y su número. */
  private infoZone(node: Phaser.GameObjects.Container, width: number, tip: () => Tip): void {
    const zone = this.add.zone(-T(width) / 2, T(8), T(width), T(56)).setOrigin(0, 0).setInteractive();
    zone.on('pointerover', () => {
      this.registry.set('uiHover', true);
      this.help.enter({ tip, place: () => this.placeAbove(node) });
    });
    zone.on('pointerout', () => {
      this.registry.set('uiHover', false);
      this.help.leave();
    });
    node.add(zone);
  }

  private helpFor(button: UiButton, tip: () => Tip | null, place: () => TipPlace): UiButton {
    button.onHover = (_, over) => (over ? this.help.enter({ tip, place }) : this.help.leave());
    // Al apretar se va: tapaba el cajón que se abre o el mapa donde hay que dibujar.
    button.on('pointerdown', () => this.help.leave());
    return button;
  }

  /** Un botón cuadrado de la zona de órdenes o de la aldea. */
  private plate(
    zone: Slot[],
    icon: number,
    onClick: () => void,
    tip: () => Tip | null,
    extra: { price?: string; gap?: number } = {},
  ): { button: UiButton; node: Phaser.GameObjects.Container } {
    const node = this.slot(zone, 32, extra.gap);
    const button = new UiButton(this, 0, BAR.iconY, {
      width: PLATE,
      height: PLATE,
      label: '',
      plate: true,
      icon: bigIcon(icon),
      price: extra.price,
      onClick,
    });
    this.helpFor(button, tip, () => this.placeAbove(node));
    node.add(button);
    return { button, node };
  }

  /** La aldea: oro, aldeanos y comida, y sumar gente. */
  private buildVillage(): void {
    const cell = (key: StatKey, icon: number, width: number, tip: () => Tip) => {
      const node = this.slot(this.village, width);
      const image = iconImage(this, 0, BAR.iconY, bigIcon(icon));
      node.add(image);
      const value = this.numberText(node);
      this.stats[key] = { value, room: T(width + 2), last: null };
      this.infoZone(node, width, tip);
      return { node, image };
    };
    cell('money', BIG.oro, 34, () => ({
      title: 'Oro',
      text: 'Sale del trabajo en los campos. Con él sumás gente y torretas.',
    }));
    const people = cell('population', BIG.aldeanos, 28, () => this.peopleTip());
    this.foodIcon = cell('food', BIG.comidaBien, 34, () => this.foodTip()).image;

    const mark = (frame: number) => this.add.image(T(10), BAR.iconY - T(9), 'ui-marcas', frame).setScale(T(1)).setVisible(false);
    this.woundedMark = mark(0);
    this.restingMark = mark(1);
    people.node.add([this.woundedMark, this.restingMark]);

    this.buyButton = this.plate(
      this.village,
      BIG.sumar,
      () => this.events.emit('comprar-aldeano'),
      () => ({ title: 'Sumar un aldeano', text: 'Trabaja de día y puede hacer guardia.', keys: ['C'] }),
      { price: `$${VILLAGER.cost}` },
    ).button;
  }

  /** Las órdenes: los cuatro modos del mouse y los botones de los dos cajones. */
  private buildOrders(): void {
    const order = (icon: number, event: string, tip: () => Tip, price?: string) =>
      this.plate(this.orders, icon, () => this.events.emit(event), tip, { price }).button;

    this.fieldButton = order(BIG.cultivo, 'modo-cultivo', () => ({
      title: 'Campo',
      text:
        `Arrastrá un rectángulo en el mapa. Sembrar gasta ${FOOD.seedPerTile} de comida por tile.` +
        (this.areaCount > 0 ? ` Tenés ${plural(this.areaCount, 'campo', 'campos')}, ${this.areaTiles} tiles.` : ''),
      keys: ['A'],
    }));
    this.roadButton = order(BIG.camino, 'modo-camino', () => ({
      title: 'Camino',
      text: `Arrastrá para trazarlo. Por ahí van más rápido. Gasta ${ROAD.foodPerTile} de comida por tile.`,
      keys: ['R'],
    }));
    this.turretButton = order(
      BIG.torreta,
      'poner-torreta',
      () => ({ title: 'Torreta', text: 'Dispara de noche, con un guardia adentro. Los enemigos que pasan al lado la atacan.', keys: ['T'] }),
      `$${TURRET.cost}`,
    );
    this.deleteButton = order(BIG.borrar, 'borrar', () => ({
      title: 'Borrar',
      text: 'Click en un campo o un camino.',
      keys: ['B'],
    }));

    // Con su cajón abierto no hace falta el cartel: lo explica el cajón.
    const priorities = this.plate(
      this.orders,
      BIG.prioridades,
      () => this.setPrioritiesOpen(!this.prioritiesOpen),
      () => (this.prioritiesOpen ? null : {
        title: 'Prioridades',
        text: `Qué hacen primero los aldeanos. ${plural(this.pendingJobs, 'trabajo espera', 'trabajos esperan')}.`,
        keys: ['P'],
      }),
      { gap: 8 },
    );
    this.priorityToggle = priorities.button;
    this.pendingText = this.numberText(priorities.node);

    const book = this.plate(
      this.orders,
      BIG.registro,
      () => (this.bookOpen ? this.setBookOpen(false) : this.openBook(this.unread.has('saberes') ? 'saberes' : this.book.page)),
      () => (this.bookOpen ? null : {
        title: 'Libro de la aldea',
        text: 'Lo que aprenden solos, y lo que fue pasando.',
        keys: ['S', 'L'],
      }),
    );
    this.bookToggle = book.button;
    this.bookBar = this.add.graphics();
    this.bookBarFrame = this.add.image(0, BAR.numberY + T(4), 'ui-vida').setScale(T(1));
    this.bookMark = this.add.image(T(13), BAR.iconY - T(14), 'ui-marcas', 2).setScale(T(1)).setVisible(false);
    book.node.add([this.bookBar, this.bookBarFrame, this.bookMark]);
  }

  /** Lo que se viene: el cielo, cómo está la aldea, la cabaña y los guardias. */
  private buildNight(): void {
    const clock = this.slot(this.night, 56);
    this.sky = new SkyClock(this, 0, BAR.iconY);
    clock.add(this.sky);
    this.nightValue = this.numberText(clock);
    this.infoZone(clock, 56, () => ({
      title: this.nightNumber >= this.finalNight ? 'La última noche' : `Noche ${this.nightNumber} de ${this.finalNight}`,
      text: `${this.phaseLeft === 1 ? 'Falta' : 'Faltan'} ${plural(this.phaseLeft, 'segundo', 'segundos')} para que ${this.isNight ? 'amanezca' : 'oscurezca'}.`,
    }));

    const mood = this.slot(this.night, 28);
    this.moodIcon = iconImage(this, 0, BAR.iconY, bigIcon(BIG.calma));
    mood.add(this.moodIcon);
    this.moodValue = this.numberText(mood, COLOR.bad);
    this.infoZone(mood, 28, () => this.moodTip());

    const cabin = this.slot(this.night, 32);
    this.cabinIcon = iconImage(this, 0, BAR.iconY, bigIcon(BIG.cabana));
    this.cabinBar = this.add.graphics();
    cabin.add([this.cabinIcon, this.cabinBar, this.add.image(0, BAR.numberY + T(4), 'ui-vida').setScale(T(1))]);
    this.infoZone(cabin, 32, () => ({
      title: 'Cabaña',
      text: `Le queda ${Math.ceil(this.lastCabin * 100)} %. Si cae, se pierde la aldea.`,
    }));

    // Guardias de noche: el escudo entre el menos y el más.
    const guards = this.slot(this.night, 66);
    guards.add(iconImage(this, 0, BAR.iconY, bigIcon(BIG.guardias)));
    this.guardValue = this.numberText(guards);
    const tip = (): Tip => ({
      title: `${plural(this.guards, 'guardia', 'guardias')} de ${this.population}`,
      text: 'Salen de noche y al otro día descansan.',
      keys: ['-', '+'],
    });
    this.infoZone(guards, 66, tip);
    const step = (label: string, x: number, event: string) => {
      const b = new UiButton(this, x, BAR.iconY, {
        width: STEP - 2,
        height: STEP - 2,
        label,
        fontSize: 12,
        onClick: () => this.events.emit(event),
      });
      this.helpFor(b, tip, () => this.placeAbove(guards));
      guards.add(b);
    };
    step('-', -T(25), 'menos-guardias');
    step('+', T(25), 'mas-guardias');
  }

  /** Pausa y sonido en la punta de la barra, cada uno en su tabla. */
  private buildSide(): void {
    // El silencio lo maneja el HUD solo: el sonido es uno para todo el juego y
    // no es parte de la partida. Queda guardado entre partidas.
    const audio = soundFor(this);
    const node = this.slot(this.side, 16);
    const small = (y: number, icon: { key: string; frame: number }, tip: () => Tip, onClick: () => void) => {
      const b = new UiButton(this, 0, y, { width: STEP, height: STEP, label: '', icon, onClick });
      this.helpFor(b, tip, () => this.placeAbove(node));
      node.add(b);
      return b;
    };
    small(BAR.planks[0], smallIcon(SMALL.pausa), () => ({ title: 'Pausa', text: 'Guardar la partida o salir.', keys: ['ESC'] }), () =>
      this.events.emit('pausa'),
    );
    this.muteButton = small(
      BAR.planks[1],
      { key: 'ui-iconos', frame: ICON.sonido },
      () => ({ title: audio?.muted ? 'Prender el sonido' : 'Silenciar', keys: ['M'] }),
      () => {
        audio?.toggleMute();
        this.refreshMute();
      },
    );
    this.muteButton.setVisible(audio !== null);
    this.refreshMute();
  }

  /**
   * Qué hacen primero los aldeanos. Cada fila es un trabajo con tres botones,
   * y el elegido queda prendido. Sirve para planificar: marcar campos con
   * limpiar y arar en 3 y que no los toquen hasta terminar lo demás.
   */
  private buildPriorities(): void {
    const { width, pad, row, button, buttonsLeft, pitch } = PRIORITIES;
    this.priorityDrawer = this.add.container(0, 0);
    const zone = this.add.zone(0, 0, width, PRIORITIES_BODY);
    this.blockPointer(zone);
    this.priorityDrawer.add([zone, new Panel(this, width / 2, PRIORITIES_BODY / 2, width, PRIORITIES_BODY)]);

    JOB_KINDS.forEach((kind, i) => {
      const y = pad + i * row + row / 2;
      const look = JOB_LOOK[kind];
      this.priorityDrawer.add(iconImage(this, 38, y, smallIcon(look.icon)));
      // Cuántos de ese trabajo esperan: es lo que dice si hace falta subirlo.
      const count = this.add.text(width - 24, y, '', textStyle(16)).setOrigin(1, 0.5);
      this.priorityDrawer.add(count);
      this.priorityCounts[kind] = count;

      const name = this.add.zone(4, y - row / 2, width - 8, row).setOrigin(0, 0).setInteractive();
      name.on('pointerover', () => {
        this.registry.set('uiHover', true);
        this.help.enter({ tip: () => ({ title: look.name, text: look.text }), place: () => this.placeBeside(y) });
      });
      name.on('pointerout', () => {
        this.registry.set('uiHover', false);
        this.help.leave();
      });
      this.priorityDrawer.add(name);

      this.priorityButtons[kind] = PRIORITY_LEVELS.map((level, j) => {
        const b = new UiButton(this, buttonsLeft + button / 2 + j * pitch, y, {
          width: button,
          height: button,
          label: String(level),
          fontSize: 16,
          onClick: () => {
            this.markPriority(kind, level);
            this.events.emit('prioridad', kind, level);
          },
        });
        this.helpFor(b, () => ({ title: `${look.name}: ${level}`, text: LEVEL_TIP[level] }), () => this.placeBeside(y));
        this.priorityDrawer.add(b);
        return b;
      });
    });
    this.setPrioritiesOpen(false);
  }

  /** Abre o cierra un cajón. Uno solo a la vez: los dos suben del mismo lugar y se pisarían. */
  private setPrioritiesOpen(open: boolean): void {
    this.prioritiesOpen = open;
    if (open && this.bookOpen) this.setBookOpen(false);
    if (!open && this.priorityDrawer.visible) this.registry.set('uiHover', false);
    this.priorityDrawer.setVisible(open);
    this.help.leave();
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

  /** El libro de la aldea. Arranca cerrado; un lacre en el botón avisa si hay algo nuevo. */
  private buildBook(): void {
    this.book = new Book(this, {
      hover: (over) => this.registry.set('uiHover', over),
      help: (tip, place) => this.help.enter({ tip, place }),
      leaveHelp: () => this.help.leave(),
      prefer: (branch, id) => this.events.emit('preferir-saber', branch, id),
      click: () => soundFor(this)?.play('click'),
      turnTo: (page) => this.openBook(page),
    });
    this.book.setLog([]);
    this.setBookOpen(false);
  }

  private setBookOpen(open: boolean): void {
    this.bookOpen = open;
    if (open && this.prioritiesOpen) this.setPrioritiesOpen(false);
    if (!open && this.book.visible) this.registry.set('uiHover', false);
    this.book.setVisible(open);
    this.help.leave();
    this.placeDrawers();
  }

  private openBook(page: Page): void {
    this.book.turn(page);
    this.setUnread(page, false);
    this.setBookOpen(true);
  }

  /** Las teclas van a su página; si ya estaba a la vista, cierran el libro. */
  private toggleBook(page: Page): void {
    this.bookToggle.nudge();
    if (this.bookOpen && this.book.page === page) this.setBookOpen(false);
    else this.openBook(page);
  }

  private setUnread(page: Page, on: boolean): void {
    if (on) this.unread.add(page);
    else this.unread.delete(page);
    this.book.setMark(page, on);
    this.bookMark.setVisible(this.unread.size > 0);
  }

  /** Marca una página con algo nuevo, salvo que ya se esté leyendo. */
  notice(page: Page): void {
    if (!this.bookOpen || this.book.page !== page) this.setUnread(page, true);
  }

  /** Las últimas entradas del registro, de la más nueva a la más vieja. */
  setLog(entries: LogEntry[]): void {
    this.book.setLog(entries);
    if (entries.length > 0) this.notice('registro');
  }

  /** Lo que saben y lo que están aprendiendo. */
  setKnowledge(view: KnowledgeView): void {
    const signature = JSON.stringify(view);
    if (signature === this.shownKnowledge) return;
    this.shownKnowledge = signature;
    this.book.setKnowledge(view);

    // La misma pieza que la vida de la cabaña: `ui-vida` tiene 30x4 de hueco.
    const open = Object.values(view.branches).flatMap(({ progress }) => (progress === null ? [] : [progress]));
    this.bookBar.clear().setVisible(open.length > 0);
    this.bookBarFrame.setVisible(open.length > 0);
    const top = BAR.numberY + T(2);
    this.bookBar.fillStyle(0x1d1613, 1).fillRect(-T(15), top, T(30), T(4));
    this.bookBar.fillStyle(0xd9a83c, 1).fillRect(-T(15), top, T(Math.round(30 * Math.max(0, ...open))), T(4));
  }

  /**
   * Los cajones suben desde la barra, centrados en su botón. La ayuda del modo
   * y el aviso se acomodan solos en `dodgeHelp`.
   */
  private placeDrawers(): void {
    if (!this.dock || !this.priorityDrawer || !this.book) return;
    const { width } = this.scale;
    const top = this.dock.y - 10;
    const place = (drawer: Phaser.GameObjects.Container, tab: UiButton, w: number, h: number) => {
      const centre = tab.getWorldTransformMatrix().tx;
      drawer.setPosition(Math.round(Phaser.Math.Clamp(centre - w / 2, 10, width - w - 10)), Math.round(top - h));
    };
    place(this.priorityDrawer, this.priorityToggle, PRIORITIES.width, PRIORITIES_BODY);
    // En una ventana chica el libro se achica entero antes que salirse.
    const scale = Math.min(1, (width - 20) / BOOK.width, (top - 10) / BOOK.height);
    this.book.setScale(scale);
    place(this.book, this.bookToggle, BOOK.width * scale, BOOK.height * scale);
  }

  /** El cajón abierto, y su ancho. */
  private openDrawer(): { drawer: Phaser.GameObjects.Container; width: number } | null {
    if (this.prioritiesOpen) return { drawer: this.priorityDrawer, width: PRIORITIES.width };
    if (this.bookOpen) return { drawer: this.book, width: BOOK.width * this.book.scaleX };
    return null;
  }

  /** Dónde va el aviso: arriba de la ayuda del modo, del cartel o del cajón abierto. */
  private flashTop(): number {
    const tops = [this.flashY];
    const open = this.openDrawer();
    if (open) tops.push(open.drawer.y - 14);
    if (this.help.visible) tops.push(this.help.y - 14);
    return Math.min(...tops);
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
    this.cardBody = this.add.text(pad, pad + 34, '', textStyle(12, { wordWrap: { width: width - pad * 2 }, lineSpacing: 10 }));
    this.cardClose = new UiButton(this, width - 26, 28, {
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
    const lines = [`${card.mood} · ${card.since}`];
    if (card.family.length > 0) lines.push('', ...card.family);
    lines.push('', ...card.lines);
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
    // Con familia grande es alta: antes que cortarse arriba, con la cruz, se achica entera.
    const scale = Math.min(1, (bottom - 10) / this.cardPanel.panelHeight);
    this.card.setScale(scale).setPosition(10, Math.round(bottom - this.cardPanel.panelHeight * scale));
  }

  /**
   * Menú de pausa. Tapa la pantalla con una capa que se come los clicks: con
   * el mundo en pausa, la barra de acciones igual seguiría mandando órdenes.
   * La semilla se ve acá: en la pantalla de juego no hacía falta tenerla siempre.
   */
  private buildPause(): void {
    const w = 420;
    const h = 348;
    this.pauseShade = this.add
      .rectangle(0, 0, 10, 10, 0x080504, 0.6)
      .setOrigin(0, 0)
      .setDepth(40)
      .setInteractive()
      .setVisible(false);

    const title = this.add
      .text(0, -h / 2 + 42, 'PAUSA', textStyle(30, { color: COLOR.gold }))
      .setOrigin(0.5)
      .setShadow(0, 3, '#000000', 4, true, true);
    this.pauseInfo = this.add.text(0, -h / 2 + 80, '', textStyle(12, { color: COLOR.muted })).setOrigin(0.5);
    this.pauseStatus = this.add.text(0, h / 2 - 26, '', textStyle(12, { color: COLOR.good })).setOrigin(0.5);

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
        option(-42, 'Seguir jugando', () => this.closePause(), true),
        option(6, 'Guardar', () => this.events.emit('guardar')),
        option(54, 'Guardar y salir', () => this.events.emit('guardar-y-salir')),
        option(102, 'Salir sin guardar', () => this.events.emit('salir-sin-guardar')),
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
    this.help.leave();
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
    this.help.leave();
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
      .text(0, 0, '', textStyle(12, { color: COLOR.muted, backgroundColor: 'rgba(12,8,6,0.72)', padding: { x: 16, y: 9 }, align: 'center' }))
      .setOrigin(0.5, 1);
    this.flashText = this.add
      .text(0, 0, '', textStyle(18, { color: COLOR.gold, stroke: '#140c08', strokeThickness: 4 }))
      .setOrigin(0.5, 1)
      .setVisible(false);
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
    // Si caen dos teclas en el mismo cuadro, Phaser vuelve a mandar las dos: un
    // cajón se abría y se cerraba solo. Cada evento se atiende una vez.
    const seen = new WeakSet<KeyboardEvent>();
    const always = (key: string, fn: () => void) =>
      keys.on(key, (event: KeyboardEvent) => {
        if (seen.has(event)) return;
        seen.add(event);
        fn();
      });
    // En pausa solo andan ESC y el silencio: el resto daría órdenes al mundo frenado.
    const on = (key: string, fn: () => void) =>
      always(key, () => {
        if (!this.pauseOpen) fn();
      });
    on('keydown-A', () => this.fieldButton.press());
    on('keydown-R', () => this.roadButton.press());
    on('keydown-P', () => this.priorityToggle.press());
    on('keydown-S', () => this.toggleBook('saberes'));
    on('keydown-L', () => this.toggleBook('registro'));
    on('keydown-T', () => this.turretButton.press());
    on('keydown-B', () => this.deleteButton.press());
    on('keydown-C', () => this.buyButton.press());
    on('keydown-PLUS', () => this.events.emit('mas-guardias'));
    on('keydown-NUMPAD_ADD', () => this.events.emit('mas-guardias'));
    on('keydown-MINUS', () => this.events.emit('menos-guardias'));
    on('keydown-NUMPAD_SUBTRACT', () => this.events.emit('menos-guardias'));
    always('keydown-M', () => this.muteButton.press());
    always('keydown-ESC', () => {
      if (this.pauseOpen) this.closePause();
      else this.events.emit('escape');
    });
  }

  /**
   * Arma la barra según el ancho de la ventana. Con lugar es una sola fila; por
   * debajo de 1280 px las órdenes pasan a su propia barra, arriba de la
   * otra. Si ni así entra, se achica entera.
   */
  private layout(): void {
    const { width, height } = this.scale;
    const avail = width - DOCK_MARGIN * 2;
    const all = [this.village, this.orders, this.night, this.side];
    const rest = [this.village, this.night, this.side];
    const texels = Math.min(Math.floor(avail / T(1)), BAR.maxWidth);
    const stacked = barWidth(all) > texels;

    const mainWidth = stacked ? Math.max(barWidth(rest), texels) : texels;
    const scale = Math.min(1, avail / T(mainWidth));
    const mainY = stacked ? BAR.height : 0;
    const setBar = (bar: { body: BarBody; zone: Phaser.GameObjects.Zone }, w: number, x: number, y: number) => {
      bar.body.setTexels(w).setPosition(x, y);
      this.resizeZone(bar.zone, T(w), BAR.height);
      bar.zone.setPosition(x, y);
    };
    setBar(this.mainBar, mainWidth, 0, mainY);
    const posts = arrangeBar(stacked ? rest : all, mainWidth, mainY);
    this.posts.forEach((post, i) => post.setPosition(posts[i] ?? 0, mainY).setVisible(i < posts.length));

    this.ordersBar.body.setVisible(stacked);
    this.ordersBar.zone.setVisible(stacked);
    if (stacked) {
      const w = Math.min(barWidth([this.orders]) + 40, mainWidth);
      const x = T(Math.floor((mainWidth - w) / 2));
      setBar(this.ordersBar, w, x, 0);
      arrangeBar([this.orders], w, 0);
      for (const slot of this.orders) slot.node.x += x;
    }

    const dockHeight = (mainY + BAR.height) * scale;
    this.dock
      .setScale(scale)
      .setPosition(Math.round((width - T(mainWidth) * scale) / 2), Math.round(height - DOCK_MARGIN - dockHeight));

    this.pauseShade.setSize(width, height);
    this.pauseShade.input?.hitArea.setSize(width, height);
    this.pauseMenu.setPosition(Math.round(width / 2), Math.round(height / 2));

    this.help.leave();
    this.placeMessages();
  }

  /**
   * La ayuda del modo va pegada arriba de la barra, y el aviso y la ficha
   * arriba de ella. La ayuda puede ocupar dos renglones, así que se rehace
   * también al cambiar de modo.
   */
  private placeMessages(): void {
    const { width } = this.scale;
    const above = this.dock.y - 14;
    // En ventanas angostas ni a 8 px entra en un renglón: parte en dos antes que salirse.
    this.hintText.setWordWrapWidth(width - 40).setPosition(Math.round(width / 2), Math.round(above));
    this.flashY = Math.round(this.hintOn ? above - this.hintText.height - 14 : above);
    if (!this.tweens.isTweening(this.flashText)) this.flashText.setPosition(Math.round(width / 2), this.flashTop());
    else this.flashText.x = Math.round(width / 2);
    this.placeCard();
    this.placeDrawers();
  }

  // --- Ayuda al pasar el mouse ------------------------------------------

  /** Arriba de la barra, con la punta hacia la pieza. */
  private placeAbove(node: Phaser.GameObjects.Container): TipPlace {
    // Por la matriz del mundo: la pieza está adentro de la barra, que en
    // ventanas angostas va achicada.
    const m = node.getWorldTransformMatrix();
    const open = this.openDrawer();
    return {
      x: Math.round(m.tx),
      bottom: Math.round(m.ty) + 2,
      avoid: open ? { left: open.drawer.x, right: open.drawer.x + open.width, top: open.drawer.y } : undefined,
    };
  }

  /** Al costado del cajón de prioridades: arriba tapaba las otras filas. */
  private placeBeside(y: number): TipPlace {
    const { x, y: top } = this.priorityDrawer;
    const fits = x + PRIORITIES.width + 360 < this.scale.width;
    return {
      x: fits ? x + PRIORITIES.width + 8 : x - 8,
      bottom: Math.round(top + y + 34),
      loose: true,
      side: fits ? 'right' : 'left',
    };
  }

  private peopleTip(): Tip {
    const parts: string[] = [];
    if (this.wounded > 0) parts.push(plural(this.wounded, 'herido', 'heridos'));
    if (this.resting > 0) parts.push(plural(this.resting, 'descansa', 'descansan'));
    return {
      title: plural(this.population, 'aldeano', 'aldeanos'),
      text: parts.length > 0 ? `${parts.join(' y ')}.` : 'Click en uno para conocerlo.',
    };
  }

  private foodTip(): Tip {
    const { status, days, production, consumption } = this.foodReport;
    const lasts = Number.isFinite(days) ? Math.floor(days) : 0;
    const numbers = `Alcanza para ${plural(lasts, 'día', 'días')}. Entran ${Math.round(production)} y se comen ${Math.round(consumption)} por día.`;
    const texts: Record<FoodStatus, string> = {
      hambre: 'Se está muriendo gente de hambre. Hay que cosechar ya.',
      poco: numbers,
      bien: `${numbers} Si se llena, llega gente nueva.`,
      lleno: `Al amanecer llega alguien a vivir y se lleva ${ARRIVAL.foodCost}. ${numbers}`,
    };
    return { title: FOOD_LOOK[status].title, text: texts[status] };
  }

  /** La regla de cuántos vienen no se cuenta en ningún lado: ver `setThreat`. */
  private moodTip(): Tip {
    if (this.mood === 'enemigos') {
      return { title: `${plural(this.enemyCount, 'enemigo', 'enemigos')} en el mapa`, text: 'Van a voltear la cabaña.' };
    }
    return this.mood === 'bulliciosa'
      ? { title: 'La aldea está bulliciosa', text: 'Esta noche puede haber visitas.' }
      : { title: 'La aldea está en calma', text: 'Nada raro por ahora.' };
  }

  // --- Lo que pide GameScene --------------------------------------------

  /** El día no tiene lugar propio: es el número de abajo del cielo. */
  setStats(stats: { money: number; population: number; food: number; day: number }): void {
    this.setStat('money', stats.money);
    this.setStat('population', stats.population);
    this.setStat('food', stats.food);
    this.population = stats.population;
    this.turretButton.setDisabled(stats.money < this.turretCost);
  }

  setTurretCost(cost: number): void {
    this.turretCost = cost;
    this.turretButton.setPrice(`$${cost}`);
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
    // Con la plata en miles no entra a 16: baja de tamaño antes que pisar al de al lado.
    fitText(cell.value, cell.room);

    // La comida lleva el color de su estado (ver `setFood`).
    const base = () => (key === 'food' ? FOOD_LOOK[this.foodReport.status].color : COLOR.ink);
    if (previous === null) {
      cell.value.setColor(base());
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
      onComplete: () => cell.value.setColor(base()),
    });
  }

  /**
   * Estado de la despensa: cambia el dibujo de la canasta y el color del número.
   * Rojo es que ya se muere gente; amarillo, que alcanza para poco; verde, que
   * sobra y por eso llega gente nueva.
   */
  setFood(report: FoodReport): void {
    const changed = report.status !== this.foodReport.status;
    this.foodReport = report;
    if (!changed) return;
    const look = FOOD_LOOK[report.status];
    this.foodIcon.setFrame(look.icon);
    this.stats.food.value.setColor(look.color);
    this.pop(this.foodIcon);
  }

  /** Un salto corto: avisa que el dibujo cambió a quien no lo estaba mirando. */
  private pop(target: Phaser.GameObjects.Image): void {
    this.tweens.add({ targets: target, scale: { from: T(1) * 1.3, to: T(1) }, duration: 320, ease: 'Back.easeOut' });
  }

  setAreas(count: number, tiles: number): void {
    this.areaCount = count;
    this.areaTiles = tiles;
  }

  /**
   * Fase del día y cuánto le queda. El cielo es lo que deja planear: antes no
   * había forma de saber si daba el tiempo para una cosecha más antes de la noche.
   */
  setPhase(phase: Phase, pendingJobs: number, progress = 0): void {
    this.pendingJobs = pendingJobs;
    // Sin nada esperando no va nada: un cero ahí parecería un problema.
    fitText(this.pendingText.setText(pendingJobs > 0 ? String(pendingJobs) : ''), T(38));

    this.isNight = phase === 'noche';
    const total = this.isNight ? DAY_CYCLE.nightSeconds : DAY_CYCLE.daySeconds;
    this.phaseLeft = Math.max(0, Math.ceil(total * (1 - progress)));
    this.sky.setTime(this.isNight, progress);
    this.nightValue.setColor(this.isNight ? COLOR.night : COLOR.ink);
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
    const [icon, color] =
      clamped > 0.6 ? [BIG.cabana, 0x9fd27a] : clamped > 0.3 ? [BIG.cabanaDanada, 0xd9a83c] : [BIG.cabanaRuinas, 0xe8735f];
    this.cabinIcon.setFrame(icon);

    // El relleno va por debajo de `ui-vida`, que tiene 30x4 de hueco.
    const left = -T(15);
    const barTop = BAR.numberY + T(2);
    this.cabinBar.clear();
    this.cabinBar.fillStyle(0x1d1613, 1).fillRect(left, barTop, T(30), T(4));
    // Mientras quede algo se ve al menos un píxel.
    const filled = clamped > 0 ? Math.max(1, Math.round(30 * clamped)) : 0;
    this.cabinBar.fillStyle(color, 1).fillRect(left, barTop, T(filled), T(4));

    // Un golpe se nota: el dibujo parpadea si bajó desde la última vez.
    if (clamped < this.lastCabin) {
      this.tweens.add({ targets: [this.cabinBar, this.cabinIcon], alpha: { from: 0.3, to: 1 }, duration: 180 });
    }
    this.lastCabin = clamped;
  }

  /**
   * Estado de la amenaza: qué noche es y cómo está la aldea.
   *
   * La regla de cuántos vienen no se muestra en ningún lado, a propósito: el
   * jugador la intuye. Lo único que ve es el emblema, que cambia en el momento
   * en que compra o pierde gente: el cuerno si con la aldea como está esa noche
   * vienen, el farol si no.
   */
  setThreat(threat: {
    enemies: number;
    wounded: number;
    resting: number;
    night: number;
    finalNight: number;
    coming: boolean;
  }): void {
    this.nightNumber = threat.night;
    this.finalNight = threat.finalNight;
    this.nightValue.setText(`${threat.night}/${threat.finalNight}`);

    this.wounded = threat.wounded;
    this.resting = threat.resting;
    this.woundedMark.setVisible(threat.wounded > 0);
    // Si hay de los dos, la luna baja un lugar.
    this.restingMark.setVisible(threat.resting > 0).setY(BAR.iconY - T(threat.wounded > 0 ? 0 : 9));

    this.enemyCount = threat.enemies;
    this.moodValue.setText(threat.enemies > 0 ? String(threat.enemies) : '');
    const mood: Mood = threat.enemies > 0 ? 'enemigos' : threat.coming ? 'bulliciosa' : 'calma';
    if (mood === this.mood) return;
    const first = this.mood === null;
    this.mood = mood;
    this.moodIcon.setFrame(MOOD_ICON[mood]);
    if (!first) this.pop(this.moodIcon);
  }

  /** Cuántos aldeanos se quedan afuera de noche; el resto se guarda en la cabaña. */
  setGuards(guards: number, population: number): void {
    this.guards = guards;
    this.population = population;
    fitText(this.guardValue.setText(`${guards}/${population}`), T(66));
  }

  /** Refleja la prioridad de cada trabajo y cuántos de cada uno esperan. */
  setPriorities(levels: Record<JobKind, number>, pending: Record<JobKind, number>): void {
    for (const kind of JOB_KINDS) {
      this.markPriority(kind, levels[kind]);
      const count = pending[kind];
      fitText(this.priorityCounts[kind].setText(String(count)), 56).setColor(count > 0 ? COLOR.ink : COLOR.faint);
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
    this.showHint(HUD.hintMs);
  }

  /** Mientras se dibuja, la ayuda del modo dice qué va a salir. Con null vuelve a la de siempre. */
  setDrawing(text: string | null): void {
    this.showHint(HUD.hintMs, text ?? undefined);
  }

  /** La ayuda del modo se ve al cambiarlo y se va sola: fija era un renglón más de texto. */
  private showHint(ms: number, text = MODE_HINT[this.mode]): void {
    this.hintOn = true;
    this.hintText.setText(text).setColor(this.mode === 'ninguno' ? COLOR.muted : COLOR.gold);
    this.placeMessages();
    this.hintEvent?.remove();
    this.hintEvent = this.time.delayedCall(ms, () => {
      this.hintOn = false;
      this.placeMessages();
    });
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
    this.muteButton.setIcon(muted ? ICON.mudo : ICON.sonido);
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
