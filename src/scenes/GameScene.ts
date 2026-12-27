import Phaser from 'phaser';
import {
  BIOME,
  BOSS,
  COMBAT,
  CROP,
  DECOR,
  MAP_H,
  MAP_W,
  ARRIVAL,
  SAVE,
  SOCIAL,
  STARTING_VILLAGERS,
  TILE,
  TURRET,
  VILLAGER,
  WAVES,
  RESCUE,
  ZOOM,
  type Branch,
  type Difficulty,
  type SkillId,
  FOOD,
  ROAD,
} from '../config';
import { Tileset, TILESET_KEY } from '../render/tileset';
import { Effects } from '../render/fx';
import { SKIN, Skins, TOOL } from '../render/skins';
import { Decor } from '../render/decor';
import { soundFor, type Mood, type SoundBoard } from '../audio/sound';
import { NightSky, skyAt } from '../render/nightSky';
import { DIR, roadPiece } from '../render/roads';
import { BORDERS_KEY, buildBorders } from '../render/borders';
import { generateWorld, idx, inBounds, PROP, type World } from '../world/worldgen';
import { AreaManager, tileX, tileY, type Area, type TileCheck } from '../world/areas';
import { RoadNetwork } from '../world/roadNetwork';
import { CropField } from '../world/crops';
import type { PathQuery } from '../world/pathfinding';
import { ShapeDrawer } from '../input/ShapeDrawer';
import { JOB_KINDS, JobBoard, type JobKind } from '../sim/jobs';
import { VillagerManager, type LifeEvent, type VillagerContext } from '../sim/villagers';
import { Society, type Decision, type SocietyHooks } from '../sim/social';
import { Knowledge, type Discovery, type Hint } from '../sim/knowledge';
import { Bubbles } from '../render/bubbles';
import { EnemyManager, WaveCalendar, type EnemyContext } from '../sim/enemies';
import { Squads, type SquadContext } from '../sim/squads';
import { RangeRing } from '../render/rangeRing';
import { TurretManager, type TurretContext } from '../sim/turrets';
import type { Target } from '../sim/combat';
import { FlowField } from '../world/flowfield';
import { Colony, type ColonyHooks } from '../sim/colony';
import { clearSave, encodeRuns, forEachSetRun, writeSave, type SaveData } from '../save/savegame';
import type { KnowledgeView } from '../ui/book';
import type { Mode, UiScene } from './UiScene';
import type { EndData, RunStats } from './EndScene';

/** Radio en tiles que la cabaña revela al empezar la partida. */
const INITIAL_REVEAL = 14;

/** Cuántos píxeles tiene que moverse el puntero para contar como arrastre y no como click. */
const DRAG_THRESHOLD = 4;

/** Opacidad del relleno que marca el interior de un área ya creada. */
const AREA_TINT_ALPHA = 0.35;

/** Cada cuántos segundos se refrescan los textos del HUD. */
const UI_REFRESH = 0.2;

/** Radio en tiles del charco de luz de cada fuente, de noche. */
const LIGHT_RADIUS = { torch: 4.5, turret: 6, cabin: 3.5 };

/** Cuánto tarda la cámara en ir a mirar la oleada y cuánto se queda ahí, en ms. */
const WAVE_LOOK = { panMs: 900, holdMs: 1600 };

/** En qué anda el que está por descubrir algo, según la rama. */
const TINKERS: Record<Branch, string> = {
  tierra: 'en los campos',
  guardia: 'con las armas',
  monte: 'en el monte',
};

/** Pausa entre que se decide la partida y aparece el cartel, para ver qué pasó. */
const END_DELAY_MS = 1800;

export class GameScene extends Phaser.Scene {
  private world!: World;
  private tileset!: Tileset;
  private areas!: AreaManager;
  private roads!: RoadNetwork;
  private drawer!: ShapeDrawer;

  private crops!: CropField;
  private jobs!: JobBoard;
  private villagers!: VillagerManager;
  private enemies!: EnemyManager;
  private readonly squads = new Squads();
  private squadContext!: SquadContext;
  private colony!: Colony;
  private villagerContext!: VillagerContext;
  private enemyContext!: EnemyContext;
  private colonyHooks!: ColonyHooks;

  private groundLayer!: Phaser.Tilemaps.TilemapLayer;
  private borderLayer!: Phaser.Tilemaps.TilemapLayer;
  private roadLayer!: Phaser.Tilemaps.TilemapLayer;
  private propLayer!: Phaser.Tilemaps.TilemapLayer;
  private areaLayer!: Phaser.Tilemaps.TilemapLayer;
  private cropLayer!: Phaser.Tilemaps.TilemapLayer;
  private previewLayer!: Phaser.Tilemaps.TilemapLayer;
  private rangeRing!: RangeRing;
  private fogLayer!: Phaser.Tilemaps.TilemapLayer;
  private sky!: NightSky;
  private fx!: Effects;
  private audio: SoundBoard | null = null;
  private cabinSprite!: Phaser.GameObjects.Image;
  private seed = '';
  /** Se decidió la partida, para bien o para mal. Ya no se aceptan órdenes. */
  private ended = false;
  /** Props tal como salieron de la semilla: el guardado anota solo lo que cambió. */
  private originalProp!: Uint8Array;
  /** El jugador eligió salir sin guardar: al cerrar la página no se autoguarda. */
  private skipAutosave = false;
  /** Qué noches son de riesgo: sale de la semilla, no se guarda. */
  private waves!: WaveCalendar;
  /** Segundos que lleva la aldea vacía y sin plata para comprar a nadie. */
  private emptyFor = 0;
  /** Vida de los aldeanos. En null si el experimento está apagado (`SOCIAL.enabled`). */
  private society: Society | null = null;
  private societyHooks!: SocietyHooks;
  /** Lo que la aldea va aprendiendo sola, y los multiplicadores que da. */
  private knowledge!: Knowledge;
  private bubbles!: Bubbles;
  /** Cómo se ve la aldea según lo que sabe y cuánto creció. */
  private skins!: Skins;
  private decor!: Decor;
  /** El máximo de gente que tuvo la aldea: los adornos no se van si alguien muere. */
  private peakPopulation = 0;
  /** Versión del registro que ya tiene el HUD. */
  private shownLog = -1;
  /** Dónde arrancó el click izquierdo, para distinguir un click de un arrastre. */
  private clickStart: { x: number; y: number } | null = null;
  private readonly stats: RunStats = {
    days: 1,
    wavesSurvived: 0,
    enemiesKilled: 0,
    foodHarvested: 0,
    population: 0,
    starved: 0,
    turrets: 0,
  };

  /** Niebla levantada por tile. Espeja a fogLayer, pero se consulta sin tocar el tilemap. */
  private revealed!: Uint8Array;
  /** Cuántos trazos de camino pasan por cada tile (es `roads.count`): mayor que cero es camino. */
  private road!: Uint16Array;
  /** Tile libre pegado a la cabaña: ahí nacen los aldeanos y ahí vuelven de noche. */
  private homeTile = 0;
  /** Tiles ya explorados, en lista, para sortear puntos de aparición. */
  private revealedTiles: number[] = [];
  /**
   * Alrededor de qué rondan los guardias: la cabaña (clave 0) y el centro de
   * cada campo de cultivo, por id. Es lo que hay que cuidar.
   */
  private readonly guardAnchors = new Map<number, number>();
  /** Qué hace el botón izquierdo. */
  private mode: Mode = 'ninguno';
  private turrets!: TurretManager;
  private turretContext!: TurretContext;
  /** Distancias hasta la cabaña para los enemigos, que vadean el río. */
  private enemyFlow!: FlowField;
  private cabinTarget!: Target;
  private cabinHp = COMBAT.cabinHp;
  private defeated = false;

  /** Tiles pintados en la vista previa, para borrarlos sin recorrer el mapa entero. */
  private previewPainted: number[] = [];

  private panning = false;
  private dragMoved = 0;
  private lastPointer = new Phaser.Math.Vector2();
  private uiElapsed = 0;

  constructor() {
    super('game');
  }

  create(data: { seed: string; difficulty: Difficulty; save?: SaveData }): void {
    const { seed } = data;
    this.seed = seed;
    this.world = generateWorld(seed);
    this.originalProp = this.world.prop.slice();
    this.tileset = new Tileset(this);
    this.revealed = new Uint8Array(MAP_W * MAP_H);
    // Campos y caminos no se pisan: cada uno le pregunta al otro antes de aceptar un tile.
    this.areas = new AreaManager(this.world, this.revealed, (t) => this.roads.has(t));
    this.roads = new RoadNetwork(this.world, this.revealed, (t) => this.areas.owner[t] !== -1);
    this.road = this.roads.count;

    this.crops = new CropField(this.world);
    this.knowledge = new Knowledge(seed);
    const { bonus } = this.knowledge;
    this.jobs = new JobBoard(this.world, this.crops, bonus);
    this.villagers = new VillagerManager(this, bonus);
    this.enemies = new EnemyManager(this);
    this.turrets = new TurretManager(this);
    this.colony = new Colony(data.difficulty, bonus);

    // Antes que nada: arma las texturas de antorcha que usan los aldeanos al nacer.
    this.fx = new Effects(this);
    this.skins = new Skins(this, this.tileset);
    this.buildGroundLayer();
    this.buildBorderLayer();
    this.buildRoadLayer();
    this.buildPropLayer();
    this.buildAreaLayer();
    this.buildCropLayer();
    this.buildFogLayer();
    this.buildPreviewLayer();
    this.placeCabin();
    this.sky = new NightSky(this);

    this.setupCamera();
    this.cameras.main.fadeIn(600, 0, 0, 0);
    this.setupSound();
    this.setupDrawing();
    this.setupSimulation();
    this.setupSociety(seed);
    this.setupDecor();
    this.waves = new WaveCalendar(seed);
    this.animateWater();
    this.revealCircle(this.world.cabin.x + 1, this.world.cabin.y + 1, INITIAL_REVEAL);
    if (data.save) {
      this.restore(data.save);
    } else {
      for (let i = 0; i < STARTING_VILLAGERS; i++) {
        const id = this.villagers.spawn(this.freeTileNear(this.world.cabin.x + i, this.world.cabin.y + 3));
        this.society?.arrive(id, 1, 'fundador');
      }
    }
    this.setupAutosave();
    this.peakPopulation = Math.max(this.peakPopulation, this.villagers.count);
    this.refreshLook();

    this.scene.launch('ui', { seed });
    const ui = this.scene.get('ui').events;
    ui.on('comprar-aldeano', () => this.buyVillager());
    ui.on('mas-guardias', () => this.adjustGuards(1));
    ui.on('menos-guardias', () => this.adjustGuards(-1));
    ui.on('modo-cultivo', () => this.toggleMode('cultivo'));
    ui.on('modo-camino', () => this.toggleMode('camino'));
    ui.on('borrar', () => this.toggleMode('borrar'));
    ui.on('poner-torreta', () => this.toggleMode('torreta'));
    ui.on('prioridad', (kind: JobKind, level: number) => this.jobs.setPriority(kind, level));
    ui.on('preferir-saber', (branch: Branch, id: SkillId) => {
      // Apretar el que ya estaba marcado lo suelta: vuelven a decidir ellos.
      this.knowledge.prefer(branch, this.knowledge.view(branch).preferred === id ? null : id);
      this.ui()?.setKnowledge(this.knowledgeView());
    });
    ui.on('escape', () => this.escape());
    ui.on('pausa', () => this.pause());
    ui.on('guardar', () => this.ui()?.saved(this.saveGame(), this.colony.day));
    ui.on('guardar-y-salir', () => {
      if (this.saveGame()) this.exitToTitle();
      else this.ui()?.saved(false, this.colony.day);
    });
    ui.on('salir-sin-guardar', () => {
      this.skipAutosave = true;
      this.exitToTitle();
    });
  }

  update(_time: number, delta: number): void {
    // Al perder el mundo se congela; al ganar sigue andando detrás del cartel.
    if (this.defeated) return;
    const seconds = delta / 1000;

    this.colony.update(seconds, this.colonyHooks);
    this.squads.update(seconds, this.squadContext);
    this.villagers.update(seconds, this.villagerContext);
    this.enemies.update(seconds, this.enemyContext, (x, y, boss) => this.onEnemyKilled(x, y, boss));
    this.turrets.update(seconds, this.turretContext);
    this.society?.update(seconds, this.societyHooks);
    this.checkEmptyVillage(seconds);

    // El trigo que maduró en este tick genera trabajo de cosecha.
    // Con mejor semilla, para el trigo pasa más tiempo que para el resto.
    for (const tile of this.crops.update(seconds * this.knowledge.bonus.growth)) this.jobs.refresh(tile);
    this.repaintCrops();
    this.decor.update(seconds, this.colony.isNight);

    this.fx.update(seconds, this.colony.isNight, (fn) => {
      this.villagers.forEachLight(fn);
      this.turrets.forEachLight(fn);
    });
    // La barra avisa que tiene el mouse después del último movimiento: sin esto,
    // el lugar y el alcance de la torreta quedaban marcados al borde de ella.
    if (this.mode === 'torreta' && this.previewPainted.length > 0 && this.registry.get('uiHover')) this.paintPreview(null);
    this.updateNight();
    this.refreshUi(seconds);
    this.audio?.setMood(this.currentMood());
  }

  // --- Sonido ------------------------------------------------------------

  private setupSound(): void {
    this.audio = soundFor(this);
    const cam = this.cameras.main;
    this.audio?.setListener(() => ({
      x: cam.midPoint.x,
      y: cam.midPoint.y,
      width: cam.worldView.width,
    }));
  }

  /**
   * Qué música corresponde ahora. La de oleada depende de que haya enemigos y
   * no de la fase: una noche sin oleada es tranquila, y la música tensa se
   * apaga sola cuando cae el último aunque falte para el amanecer.
   */
  private currentMood(): Mood {
    if (this.ended) return 'silencio';
    if (!this.colony.isNight) return 'dia';
    return this.enemies.count > 0 ? 'oleada' : 'noche';
  }

  // --- Capas -------------------------------------------------------------

  /** Crea un tilemap de una sola capa a partir de una matriz de índices. */
  private layerFromData(data: number[][], texture = TILESET_KEY): Phaser.Tilemaps.TilemapLayer {
    const map = this.make.tilemap({ data, tileWidth: TILE, tileHeight: TILE });
    const tiles = map.addTilesetImage(texture, texture, TILE, TILE, 0, 0);
    if (!tiles) throw new Error('No se pudo registrar el tileset');

    const layer = map.createLayer(0, tiles, 0, 0);
    if (!layer) throw new Error('No se pudo crear la capa del tilemap');
    return layer;
  }

  /** Matriz del tamaño del mapa llena de un mismo índice. */
  private filledData(index: number): number[][] {
    const data: number[][] = [];
    for (let y = 0; y < MAP_H; y++) data.push(new Array<number>(MAP_W).fill(index));
    return data;
  }

  /** Tile de terreno que le corresponde a una posición. */
  private groundTileFor(i: number): number {
    const v = this.world.variant[i];
    switch (this.world.biome[i]) {
      case BIOME.monte:
        return this.tileset.at('terrain-monte', v % 3);
      case BIOME.cerro:
        return this.tileset.at('terrain-cerro', v % 3);
      case BIOME.rio:
        // Ver animateWater: los dos slots se animan a contratiempo.
        return this.tileset.at('terrain-rio', v % 2);
      default:
        return this.tileset.at('terrain-pradera', v % 3);
    }
  }

  private buildGroundLayer(): void {
    const data: number[][] = [];
    for (let y = 0; y < MAP_H; y++) {
      const row: number[] = [];
      for (let x = 0; x < MAP_W; x++) row.push(this.groundTileFor(idx(x, y)));
      data.push(row);
    }

    this.groundLayer = this.layerFromData(data);
    this.groundLayer.setDepth(0);
  }

  /** Los bordes entre biomas, sobre el suelo y debajo de los props. */
  private buildBorderLayer(): void {
    const borders = buildBorders(this, this.world);
    const data: number[][] = [];
    for (let y = 0; y < MAP_H; y++) data.push(Array.from(borders.subarray(idx(0, y), idx(0, y) + MAP_W)));
    this.borderLayer = this.layerFromData(data, BORDERS_KEY);
    this.borderLayer.setDepth(0.5);
  }

  /** Los caminos, sobre el suelo y sus bordes: donde la pieza no tiene tierra se ven ellos. */
  private buildRoadLayer(): void {
    this.roadLayer = this.layerFromData(this.filledData(-1));
    this.roadLayer.setDepth(0.6);
  }

  private buildPropLayer(): void {
    const { prop, variant } = this.world;
    const data: number[][] = [];

    for (let y = 0; y < MAP_H; y++) {
      const row: number[] = [];
      for (let x = 0; x < MAP_W; x++) {
        const i = idx(x, y);
        const v = variant[i];
        switch (prop[i]) {
          case PROP.weed:
            row.push(this.tileset.at('prop-weed', 0));
            break;
          case PROP.tree:
            row.push(this.tileset.at('prop-tree', v % 2));
            break;
          case PROP.rock:
            row.push(this.tileset.at('prop-rock', v % 2));
            break;
          default:
            row.push(-1);
        }
      }
      data.push(row);
    }

    this.propLayer = this.layerFromData(data);
    this.propLayer.setDepth(1);
  }

  private buildAreaLayer(): void {
    this.areaLayer = this.layerFromData(this.filledData(-1));
    this.areaLayer.setDepth(2);
    this.areaLayer.setAlpha(AREA_TINT_ALPHA);
  }

  private buildCropLayer(): void {
    // Los frames de trigo son opacos y ya traen el suelo arado dibujado, así que
    // una sola capa alcanza para el arado y para las tres etapas del cultivo.
    this.cropLayer = this.layerFromData(this.filledData(-1));
    this.cropLayer.setDepth(3);
  }

  private buildFogLayer(): void {
    this.fogLayer = this.layerFromData(this.filledData(this.tileset.at('overlay-fog')));
    this.fogLayer.setDepth(10);
  }

  private buildPreviewLayer(): void {
    // Va por encima de la niebla a propósito: si el jugador intenta encerrar
    // terreno sin explorar, tiene que ver el rojo igual.
    this.previewLayer = this.layerFromData(this.filledData(-1));
    this.previewLayer.setDepth(12);
    this.rangeRing = new RangeRing(this, 12);
  }

  /** Descubre permanentemente un círculo de niebla. */
  private revealCircle(cx: number, cy: number, radius: number): void {
    const r2 = radius * radius;
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy * dy > r2) continue;
        const x = cx + dx;
        const y = cy + dy;
        if (!inBounds(x, y)) continue;

        this.revealTile(idx(x, y));
      }
    }
  }

  private revealTile(tile: number): void {
    if (this.revealed[tile]) return;
    this.revealed[tile] = 1;
    this.revealedTiles.push(tile);
    this.fogLayer.putTileAt(-1, tileX(tile), tileY(tile));
  }

  private placeCabin(): void {
    const { cabin } = this.world;
    this.cabinSprite = this.add
      .image(cabin.x * TILE, cabin.y * TILE, SKIN.cabin)
      .setOrigin(0, 0)
      .setDepth(5);
    // Arriba a la derecha del techo: más o menos donde iría la chimenea.
    this.fx.chimney((cabin.x + 2.2) * TILE, (cabin.y + 0.3) * TILE);
  }

  // --- Simulación --------------------------------------------------------

  private setupSimulation(): void {
    const { cabin } = this.world;
    this.homeTile = this.freeTileNear(cabin.x + 1, cabin.y + 3);
    this.guardAnchors.set(0, this.homeTile);

    // El camino cuesta menos, así que el A* prefiere ir por camino aunque dé
    // un rodeo antes que cortar campo traviesa.
    const cost = (tile: number): number => (this.road[tile] ? 0.6 : 1);
    const pathQuery: PathQuery = { walkable: (tile) => this.isWalkable(tile), cost };
    // Los guardias vigilan lo conocido: no pisan niebla ni para pasar de largo.
    const patrolQuery: PathQuery = {
      walkable: (tile) => this.isWalkable(tile) && this.revealed[tile] === 1,
      cost,
    };

    this.squadContext = {
      fighters: () => this.villagers.fighters(),
      threats: () => this.enemies.threats(),
      centre: () => idx(cabin.x + 1, cabin.y + 1),
      patrolTarget: () => this.patrolTarget(),
      standable: patrolQuery.walkable,
    };

    this.villagerContext = {
      world: this.world,
      crops: this.crops,
      jobs: this.jobs,
      pathQuery,
      patrolQuery,
      isNight: () => this.colony.isNight,
      home: () => this.homeTile,
      patrolTarget: (id) => this.squads.patrolFor(id, this.squadContext),
      squadOrder: (id) => this.squads.orderFor(id),
      freeTurretPost: (x, y) =>
        this.turrets.freePost(x, y, (post) => this.villagers.isPostTaken(post)),
      isRoad: (tile) => this.road[tile] > 0,
      nearestEnemy: (x, y, within) => this.enemies.nearest(x, y, within),
      showImpact: (x, y) => this.fx.impact(x, y),
      hasSlings: () => this.knowledge.has('hondas'),
      sling: (x, y, target, damage) => this.fx.bolt(x, y, target, () => target.hurt(damage), 'piedra-honda'),
      toolFor: ({ kind, tile }) => {
        const rock = this.world.prop[tile] === PROP.rock;
        if (kind === 'clear' && this.knowledge.has('hachas')) return rock ? TOOL.pico : TOOL.hacha;
        if (kind === 'till' && this.knowledge.has('surcos')) return TOOL.azada;
        return kind === 'harvest' && this.knowledge.has('hoz') ? TOOL.hoz : null;
      },
      onWounded: () => {
        this.audio?.play('herido');
        this.ui()?.flash('un guardia cayó herido');
      },
      isRevealed: (tile) => this.revealed[tile] === 1,
      revealAround: (tile) => {
        const radius = Math.round(VILLAGER.visionRadius * this.knowledge.bonus.vision);
        this.revealCircle(tileX(tile), tileY(tile), radius);
      },
      onMoney: (amount) => {
        this.colony.money += amount;
      },
      onFood: (amount, x, y) => {
        this.audio?.play('cosecha', x, y);
        this.colony.addFood(amount);
        this.stats.foodHarvested += amount;
      },
      onSown: () => this.colony.paySeed(),
      onPropCleared: (tile) => {
        this.propLayer.putTileAt(-1, tileX(tile), tileY(tile), false);
      },
      onLife: (event) => this.onLife(event),
      onPractice: (id, activity, seconds) => this.knowledge.practice(id, activity, seconds),
    };

    // Los enemigos vadean el río y no les importa la niebla: el agua frena la
    // expansión del jugador, no al que viene de afuera.
    const enemyPathQuery: PathQuery = {
      walkable: (tile) => this.world.blocked[tile] === 0,
      cost: () => 1,
    };
    this.enemyFlow = new FlowField(this.homeTile, enemyPathQuery.walkable);

    const cabinCenter = {
      x: (this.world.cabin.x + 1.5) * TILE,
      y: (this.world.cabin.y + 1.5) * TILE,
    };
    this.cabinTarget = {
      worldX: cabinCenter.x,
      worldY: cabinCenter.y,
      radius: 1.5,
      // La cabaña nunca deja de ser blanco: cuando cae, se termina la partida.
      get gone() {
        return false;
      },
      hurt: (amount: number) => this.damageCabin(amount),
    };

    this.enemyContext = {
      pathQuery: enemyPathQuery,
      nearestVillager: (x, y, within) => this.villagers.nearestOutside(x, y, within),
      nearestTurret: (x, y, within) => this.turrets.nearest(x, y, within),
      cabin: () => this.cabinTarget,
      stepHome: (tile, from) => this.enemyFlow.next(tile, from),
      stepsHome: (tile) => this.enemyFlow.stepsFrom(tile),
      showImpact: (x, y) => this.fx.impact(x, y),
      onCabinHit: (boss) => {
        this.fx.shake(boss ? 'fuerte' : 'leve');
        this.audio?.play('cabana', cabinCenter.x, cabinCenter.y);
      },
    };

    this.turretContext = {
      bonus: this.knowledge.bonus,
      nearestEnemy: (x, y, within) => this.enemies.nearest(x, y, within),
      hasOperator: (post) => this.villagers.isOperating(post),
      fire: (x, y, target, damage) =>
        this.fx.bolt(x, y, target, () => target.hurt(damage), this.knowledge.has('virotes') ? 'virote-hierro' : 'virote'),
      onFallen: (origin, post) => this.onTurretFallen(origin, post),
    };

    this.colonyHooks = {
      population: () => this.villagers.count,
      onStarve: () => {
        const id = this.villagers.removeOne(this.villagerContext);
        if (id !== null) {
          this.society?.die(id, this.colony.day, 'hambre');
          this.knowledge.forget(id);
        }
        this.stats.starved++;
        this.ui()?.flash('un aldeano murió de hambre');
      },
      onNewDay: (day) => this.dawn(day),
      onNightfall: (night) => this.startWave(night),
    };
  }

  /**
   * Adónde mandar a una escuadra a rondar.
   *
   * Sortea una de las anclas (la cabaña o alguna de las áreas de cultivo) y da
   * una vuelta a su alrededor. Antes se sorteaba sobre todo el mapa explorado y
   * los guardias terminaban a cuarenta tiles de la aldea, cuidando pasto. Nunca
   * devuelve un tile con niebla: un guardia vigila lo conocido, no explora.
   */
  private patrolTarget(): number | null {
    const anchors = [...this.guardAnchors.values()];
    if (anchors.length === 0) return null;

    for (let attempt = 0; attempt < 30; attempt++) {
      const anchor = anchors[Math.floor(Math.random() * anchors.length)];
      const angle = Math.random() * Math.PI * 2;
      const distance = Math.random() * VILLAGER.patrolRange;
      const x = Math.round(tileX(anchor) + Math.cos(angle) * distance);
      const y = Math.round(tileY(anchor) + Math.sin(angle) * distance);
      if (!inBounds(x, y)) continue;

      const tile = idx(x, y);
      if (this.revealed[tile] && this.isWalkable(tile)) return tile;
    }
    return null;
  }

  /** Tile representativo de un área, para que los guardias la ronden. */
  private centreOf(area: Area): number {
    let sumX = 0;
    let sumY = 0;
    for (const t of area.tiles) {
      sumX += tileX(t);
      sumY += tileY(t);
    }
    const count = area.tiles.length || 1;
    return idx(Math.round(sumX / count), Math.round(sumY / count));
  }

  /**
   * Larga la oleada de la noche, si esta noche toca.
   *
   * La anuncia con un cartel y lleva la cámara un momento hacia donde vienen:
   * aparecen en la niebla, así que lo que se ve son los ojos. Después vuelve
   * adonde estaba el jugador.
   */
  private startWave(night: number): void {
    const population = this.villagers.count;
    const size = this.waves.sizeFor(night, population, this.colony.difficulty);
    const boss = this.waves.isFinalNight(night);
    this.society?.nightfall(night, size > 0, this.villagers.guardCount);
    if (size === 0 && !boss) return;
    const spawned = this.enemies.startNight(night, size, boss, (angle, chief) => this.enemySpawnPoint(angle, chief));
    if (spawned === 0) return;

    this.audio?.play('cuerno');
    const ui = this.ui();
    if (boss) {
      ui?.announce('LA ÚLTIMA NOCHE', `${spawned - 1} enemigos y su jefe vienen por la aldea`, '#ff6a50');
    } else {
      ui?.announce('INVASIÓN', `${spawned} enemigos vienen por la aldea`, '#ff8a6a');
    }
    this.lookAtWave();
  }

  private lookAtWave(): void {
    // Vienen de todos lados: se mira al que está más cerca, que es el primero
    // que va a llegar. El promedio de todos caería en el medio de la aldea.
    const first = this.enemies.nearest(this.cabinTarget.worldX, this.cabinTarget.worldY, Infinity);
    if (!first) return;
    const where = { x: first.worldX, y: first.worldY };

    const cam = this.cameras.main;
    const back = { x: cam.midPoint.x, y: cam.midPoint.y };
    // A mitad de camino: los enemigos aparecen lejos y la idea es ver de qué
    // lado vienen, no perder de vista la aldea.
    const x = back.x + (where.x - back.x) * 0.6;
    const y = back.y + (where.y - back.y) * 0.6;
    cam.pan(x, y, WAVE_LOOK.panMs, 'Sine.easeInOut');
    this.time.delayedCall(WAVE_LOOK.panMs + WAVE_LOOK.holdMs, () => {
      cam.pan(back.x, back.y, WAVE_LOOK.panMs, 'Sine.easeInOut');
    });
  }

  /**
   * Amanece: los enemigos que quedaron se retiran y los heridos mejoran.
   *
   * Si la noche que terminó fue la de la última oleada y la cabaña sigue en
   * pie, se ganó.
   */
  private dawn(day: number): void {
    const left = this.enemies.count;
    this.enemies.clear();
    this.turrets.repair();
    const healed = this.villagers.startDay();
    const newcomer = this.defeated ? null : this.welcomeNewcomer();
    const births = this.defeated ? [] : this.welcomeChildren(day);
    // Comparten renglón: un nacimiento dice más que un recién llegado, y los dos quedan en el registro.
    const arrived =
      births.length > 1 ? `${births.length} hijos de la aldea ya son grandes y se suman a trabajar` : (births[0] ?? newcomer);
    const night = day - 1;
    const final = this.waves.isFinalNight(night);
    // Hubo invasión si anoche salió alguien: el calendario solo dice que era
    // de riesgo, y una aldea chica pasa esas noches sin que venga nadie.
    const invaded = this.enemies.lastWave === night && !this.defeated;
    if (invaded) this.stats.wavesSurvived++;
    this.society?.dawn({
      day,
      waveSurvived: invaded ? this.stats.wavesSurvived : 0,
      finalWave: invaded && final,
      food: this.colony.foodReport(this.villagers.count).status,
      healed,
    });
    const discovery = final || this.defeated ? null : this.learn(day);
    // Se pide siempre, así no queda para mañana, pero con una noticia por día alcanza.
    const hint = this.knowledge.takeHint();
    if (arrived) this.comment('llegada');
    // Cada amanecer queda guardado: si se cierra la pestaña sin querer, se
    // pierde como mucho un día. El de la victoria no, la partida termina ahí.
    if (!final) this.saveGame();

    if (final && !this.defeated) {
      this.ui()?.announce('AMANECE', 'la aldea sobrevivió', '#f4c860');
      this.audio?.play('victoria');
      this.time.delayedCall(END_DELAY_MS, () => this.endGame(true));
      return;
    }
    if (invaded) {
      if (arrived) this.ui()?.flash(arrived);
      this.ui()?.announce('AMANECE', 'la aldea resistió la invasión', '#f4e07a');
      this.audio?.play('amanecer');
      if (discovery) this.tellDiscovery(discovery, arrived ? 5600 : 2800);
      else if (hint) this.tellHint(hint, day, arrived ? 5600 : 2800);
      return;
    }
    if (arrived) this.ui()?.flash(arrived);
    // Que se descubrió algo dice más que el número del día, que está en la barra.
    if (discovery) this.tellDiscovery(discovery, arrived ? 5600 : 0);
    else if (hint) this.tellHint(hint, day, arrived ? 2800 : 0);
    else if (!arrived) this.ui()?.flash(left > 0 ? `amaneció · se retiraron ${left} enemigos` : `día ${day}`);
  }

  /** Lo que la aldea aprendió ayer, si completó algo. */
  private learn(day: number): Discovery | null {
    const cabinBefore = this.cabinMaxHp;
    const hpBefore = this.knowledge.bonus.villagerHp;
    const discovery = this.knowledge.dawn(day, this.turrets.count);
    if (!discovery) return null;
    // Reforzarla suma lo nuevo, no repara lo que ya estaba roto.
    this.cabinHp += this.cabinMaxHp - cabinBefore;
    this.villagers.toughen(this.knowledge.bonus.villagerHp / hpBefore);
    this.society?.learned(discovery.by, day, discovery.skill.craft, discovery.skill.text);
    this.refreshLook();
    return discovery;
  }

  private knowledgeView(): KnowledgeView {
    return {
      branches: {
        tierra: this.knowledge.view('tierra'),
        guardia: this.knowledge.view('guardia'),
        monte: this.knowledge.view('monte'),
      },
      learned: this.knowledge.list().map(({ id, day, by }) => ({
        id,
        day,
        by: by !== null && this.society ? this.society.nameOf(by) : null,
      })),
    };
  }

  /** El aviso espera a que pasen los otros del amanecer: comparten el mismo renglón. */
  private tellDiscovery({ by, skill }: Discovery, delayMs: number): void {
    const who = by !== null && this.society ? this.society.nameOf(by) : 'La aldea';
    this.time.delayedCall(delayMs, () => {
      this.audio?.play('compra');
      this.ui()?.flash(`${who} le encontró la vuelta a ${skill.craft} · ${skill.text}`);
      this.ui()?.notice('saberes');
      for (const { x, y } of this.decor.spotsOf(skill.id)) this.fx.sparkle(x, y);
    });
  }

  /** Alguien está por descubrir algo. Nada se frena: el libro espera al que quiera elegir. */
  private tellHint({ branch, by }: Hint, day: number, delayMs: number): void {
    const who = by !== null && this.society ? this.society.nameOf(by) : 'Alguien';
    if (by !== null) this.society?.inspired(by, day);
    this.time.delayedCall(delayMs, () => {
      this.ui()?.flash(`${who} anda probando algo ${TINKERS[branch]}`);
      this.ui()?.notice('saberes');
    });
  }

  private get cabinMaxHp(): number {
    return COMBAT.cabinHp * this.knowledge.bonus.cabinHp;
  }

  private get turretCost(): number {
    return Math.round(TURRET.cost * this.knowledge.bonus.turretCost);
  }

  /**
   * Con la despensa llena llega alguien a vivir a la aldea, y la despensa paga
   * su llegada. Se mira recién al amanecer, después de que la aldea comió:
   * así cuenta lo que de verdad sobró. Devuelve cómo contarlo, o null si no
   * llegó nadie.
   */
  private welcomeNewcomer(): string | null {
    if (this.colony.foodReport(this.villagers.count).status !== 'lleno') return null;
    this.colony.food = Math.max(0, this.colony.food - ARRIVAL.foodCost);
    const id = this.villagers.spawn(this.homeTile);
    const news = this.society?.arrive(id, this.colony.day, 'llego');
    this.audio?.play('compra');
    return news ?? 'la despensa estaba llena · llegó alguien a vivir a la aldea';
  }

  /** Los hijos que ya crecieron se suman a la aldea, además del que pueda llegar solo. */
  private welcomeChildren(day: number): string[] {
    const { society } = this;
    if (!society) return [];
    const news = society.grownChildren(day).map((couple) => society.arrive(this.villagers.spawn(this.homeTile), day, 'hijo', couple));
    if (news.length > 0) this.audio?.play('compra');
    return news;
  }

  private onEnemyKilled(x: number, y: number, boss: boolean): void {
    this.stats.enemiesKilled++;
    this.fx.death(x, y, boss);
    if (boss) this.ui()?.announce('¡CAYÓ EL JEFE!', 'aguantá hasta el amanecer', '#f4c860');
  }

  /** Se decidió la partida: frena las órdenes y muestra el cartel del final. */
  private endGame(victory: boolean): void {
    if (this.ended) return;
    this.ended = true;
    // Una partida terminada no se continúa.
    clearSave();
    this.setMode('ninguno');
    this.input.enabled = false;
    this.scene.sleep('ui');

    this.stats.days = this.colony.day;
    this.stats.foodHarvested = Math.round(this.stats.foodHarvested);
    this.stats.population = this.villagers.count;
    this.stats.turrets = this.turrets.count;
    const data: EndData = {
      victory,
      stats: { ...this.stats },
      seed: this.seed,
      difficulty: this.colony.difficulty,
    };
    this.scene.launch('end', data);
  }

  /**
   * Dónde aparece un enemigo: lejos de la cabaña, afuera de lo explorado y del
   * lado que le tocó. Si de ese lado no hay lugar, sale de cualquiera.
   *
   * Salen de la oscuridad, no del medio del campo sembrado. Si el jugador
   * exploró tanto que no queda niebla cerca, se cae al anillo de distancia igual.
   */
  private enemySpawnPoint(side: number, chief: boolean): number | null {
    const ring = VILLAGER.exploreRange + 6;
    for (let attempt = 0; attempt < 60; attempt++) {
      const angle = attempt < 20 ? side + (Math.random() - 0.5) * 0.3 : Math.random() * Math.PI * 2;
      const distance = ring + (chief ? BOSS.spawnDepth : Math.random() * WAVES.spawnDepth);
      const x = Math.round(tileX(this.homeTile) + Math.cos(angle) * distance);
      const y = Math.round(tileY(this.homeTile) + Math.sin(angle) * distance);
      if (!inBounds(x, y)) continue;

      const tile = idx(x, y);
      // Tiene que poder llegar caminando hasta la aldea, si no nunca aparece.
      if (!this.enemyFlow.reachable(tile)) continue;
      // Después de 40 intentos ya no se exige que sea oscuro.
      if (attempt < 40 && this.revealed[tile]) continue;
      return tile;
    }
    return null;
  }

  /** Tiles del footprint de una torreta apoyada en ese tile. */
  private turretFootprint(origin: number): number[] {
    const tiles: number[] = [];
    for (let dy = 0; dy < TURRET.footprint; dy++) {
      for (let dx = 0; dx < TURRET.footprint; dx++) {
        const x = tileX(origin) + dx;
        const y = tileY(origin) + dy;
        if (inBounds(x, y)) tiles.push(idx(x, y));
      }
    }
    return tiles;
  }

  /** Motivo por el que no se puede poner una torreta acá, o null si se puede. */
  private turretProblem(origin: number): string | null {
    const tiles = this.turretFootprint(origin);
    if (tiles.length < TURRET.footprint * TURRET.footprint) return 'no entra en el mapa';

    for (const tile of tiles) {
      if (!this.revealed[tile]) return 'no podés construir en la niebla';
      if (this.world.biome[tile] === BIOME.rio) return 'no se puede construir sobre el río';
      if (this.world.blocked[tile]) return 'ya hay algo construido ahí';
      if (this.areas.owner[tile] !== -1) return 'eso es un área de cultivo';
      // Taparle el puesto la dejaría sin operador para siempre.
      if (this.turrets.isPost(tile)) return 'ahí se para el guardia de otra torreta';
    }
    return null;
  }

  /**
   * Levanta una torreta.
   *
   * El footprint pasa a estar bloqueado, así que hay que rehacer el campo de
   * distancias de los enemigos: si no, seguirían intentando pasar por donde
   * ahora hay una pared.
   */
  private buildTurret(origin: number): void {
    if (this.colony.money < this.turretCost) {
      this.ui()?.flash(`faltan $${Math.ceil(this.turretCost - this.colony.money)} para una torreta`);
      return;
    }

    const problem = this.turretProblem(origin);
    if (problem) {
      this.ui()?.flash(problem);
      return;
    }

    // El footprint se bloquea antes de elegir el puesto: si no, cuando al lado
    // hay río, la búsqueda en espiral podía dejar el puesto adentro de la torre.
    for (const tile of this.turretFootprint(origin)) this.world.blocked[tile] = 1;
    // Cada torreta tiene su puesto propio y a la vista: compartido, un solo
    // guardia la cubría; con niebla, ninguno llegaba a pisarlo.
    const post = this.freeTileNear(
      tileX(origin) + TURRET.footprint,
      tileY(origin) + 1,
      (tile) => this.revealed[tile] === 1 && !this.turrets.isPost(tile),
    );

    this.colony.money -= this.turretCost;
    this.placeTurret(origin, post);
    // Ya está puesta: el alcance vuelve a verse al mover el mouse a otro lugar.
    this.paintPreview(null);
    this.comment('torreta');
    this.enemyFlow = new FlowField(this.homeTile, (tile) => this.world.blocked[tile] === 0);
    this.decor.refresh();

    const { x, y } = this.turretCentre(origin);
    this.fx.dust(x, y);
    this.ui()?.flash('torreta lista · necesita un guardia que la opere');
  }

  /**
   * Pone la torreta en el mundo, sin cobrar ni avisar. El que llama rehace
   * `enemyFlow`: al cargar una partida se hace una sola vez para todas.
   */
  private placeTurret(origin: number, post: number, hp?: number): void {
    for (const tile of this.turretFootprint(origin)) this.world.blocked[tile] = 1;
    this.turrets.build(origin, post, hp);
    this.guardAnchors.set(this.turretAnchor(origin), origin);
  }

  /** Clave en `guardAnchors`: negativa, para no chocar con los ids de los campos ni con la cabaña. */
  private turretAnchor(origin: number): number {
    return -origin - 1;
  }

  /** Los enemigos voltearon una torreta: el terreno queda libre y el de adentro, a la intemperie. */
  private onTurretFallen(origin: number, post: number): void {
    for (const tile of this.turretFootprint(origin)) this.world.blocked[tile] = 0;
    this.guardAnchors.delete(this.turretAnchor(origin));
    this.enemyFlow = new FlowField(this.homeTile, (tile) => this.world.blocked[tile] === 0);
    this.decor.refresh();

    const { x, y } = this.turretCentre(origin);
    this.fx.collapse(x, y);
    const id = this.villagers.turretFell(post);
    const who = id === null ? null : (this.society?.nameOf(id) ?? 'el guardia');
    this.ui()?.flash(who ? `cayó una torreta · ${who} sale a pelear` : 'cayó una torreta');
  }

  private turretCentre(origin: number): { x: number; y: number } {
    const half = TURRET.footprint / 2;
    return { x: (tileX(origin) + half) * TILE, y: (tileY(origin) + half) * TILE };
  }

  /** Golpe recibido por la cabaña. Si se queda sin vida, se acabó. */
  private damageCabin(amount: number): void {
    if (this.defeated) return;

    this.cabinHp = Math.max(0, this.cabinHp - amount);
    if (this.cabinHp > 0) return;

    // El mundo se congela (ver `update`), pero las partículas y los tweens
    // siguen: la cabaña se viene abajo en humo antes del cartel.
    this.defeated = true;
    this.audio?.play('derrota');
    // `update` ya no corre, así que la música no se entera sola de que terminó.
    this.audio?.setMood('silencio');
    this.fx.death(this.cabinTarget.worldX, this.cabinTarget.worldY, true);
    this.tweens.add({
      targets: this.cabinSprite,
      y: this.cabinSprite.y + 6,
      angle: -4,
      duration: 900,
      ease: 'Quad.easeIn',
      onStart: () => this.cabinSprite.setTint(0x4a3a36),
    });
    this.time.delayedCall(END_DELAY_MS, () => this.endGame(false));
  }

  private isWalkable(tile: number): boolean {
    // Los props no frenan a nadie: se caminan por arriba y se limpian estando encima.
    return !this.world.blocked[tile] && this.world.biome[tile] !== BIOME.rio;
  }

  /** Primer tile pisable buscando en espiral desde el que se pide. */
  private freeTileNear(
    x: number,
    y: number,
    accept: (tile: number) => boolean = () => true,
  ): number {
    for (let radius = 0; radius < 20; radius++) {
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const px = x + dx;
          const py = y + dy;
          if (!inBounds(px, py)) continue;
          const tile = idx(px, py);
          if (this.isWalkable(tile) && accept(tile)) return tile;
        }
      }
    }
    return idx(x, y);
  }

  private buyVillager(): void {
    if (!this.colony.canBuyVillager()) {
      this.audio?.play('error');
      this.ui()?.flash(`faltan $${Math.ceil(this.colony.villagerCost - this.colony.money)} para un aldeano`);
      return;
    }
    this.colony.buyVillager();
    const id = this.villagers.spawn(this.homeTile);
    this.society?.arrive(id, this.colony.day, 'comprado');
    this.audio?.play('compra');
    this.ui()?.flash(this.society ? `llegó ${this.society.nameOf(id)} a la aldea` : 'llegó un aldeano nuevo');
    this.comment('llegada');
  }

  /**
   * Uno más o uno menos de guardia. No da la vuelta: en el tope el botón
   * simplemente no hace nada, y el error lo dice.
   */
  private adjustGuards(delta: number): void {
    const before = this.villagers.guardCount;
    this.villagers.setGuardCount(before + delta);
    if (this.villagers.guardCount === before) {
      this.audio?.play('error');
      return;
    }
    this.ui()?.setGuards(this.villagers.guardCount, this.villagers.count);
    // Solo da para comentario si se viene una oleada: el resto del tiempo es rutina.
    if ((this.waves.nightsUntilRisk(this.colony.day) ?? Infinity) <= 1) {
      this.comment(delta > 0 ? 'guardiaSube' : 'guardiaBaja');
    }
  }

  // --- Cómo se ve la aldea -----------------------------------------------

  private setupDecor(): void {
    const { cabin } = this.world;
    const house: number[] = [];
    for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) house.push(idx(cabin.x + dx, cabin.y + dy));
    this.decor = new Decor(this, {
      seed: this.seed,
      has: (id) => this.knowledge.has(id),
      level: () => this.villageLevel,
      free: (tile) => this.isBare(tile),
      cabin: () => house,
      fields: () => [...this.areas.areas.values()].map((area) => area.tiles),
      roads: () => this.roads.strokeList(),
      turrets: () => this.turrets.toSave().map(([origin]) => this.turretFootprint(origin)),
    });
  }

  /** Suelo pelado y a la vista, donde un adorno no tapa nada ni se para nadie. */
  private isBare(tile: number): boolean {
    return (
      this.revealed[tile] === 1 &&
      this.isWalkable(tile) &&
      this.world.prop[tile] === PROP.none &&
      this.areas.owner[tile] === -1 &&
      this.road[tile] === 0 &&
      tile !== this.homeTile &&
      !this.turrets.isPost(tile)
    );
  }

  /** Cuántos escalones de `DECOR.steps` pasó la aldea. */
  private get villageLevel(): number {
    return DECOR.steps.filter((people) => this.peakPopulation >= people).length;
  }

  /** Cambió lo que se sabe o el tamaño de la aldea: se repinta y se acomodan los detalles. */
  private refreshLook(): void {
    this.skins.refresh((id) => this.knowledge.has(id), this.villageLevel);
    this.decor.refresh();
  }

  private trackGrowth(): void {
    if (this.villagers.count <= this.peakPopulation) return;
    const before = this.villageLevel;
    this.peakPopulation = this.villagers.count;
    if (this.villageLevel !== before) this.refreshLook();
  }

  // --- Vida de los aldeanos ----------------------------------------------

  private setupSociety(seed: string): void {
    this.bubbles = new Bubbles(this);
    if (!SOCIAL.enabled) return;
    this.society = new Society(seed);
    this.societyHooks = {
      // Después del aviso propio de la acción, que si no lo taparía.
      say: (text) => this.time.delayedCall(2800, () => this.ui()?.flash(text)),
      bubble: (id, icon) => {
        const at = this.villagers.positionOf(id);
        if (!at?.visible) return false;
        this.bubbles.show(icon, () => {
          const where = this.villagers.positionOf(id);
          return where?.visible ? where : null;
        });
        return true;
      },
    };
  }

  /** Lo que les pasa a los aldeanos, traducido para `Society`. */
  private onLife(event: LifeEvent): void {
    const society = this.society;
    if (!society) return;
    switch (event.kind) {
      case 'turno':
        society.onDuty(event.id);
        break;
      case 'golpe':
        society.struck(event.id);
        break;
      case 'trabajo': {
        const field = this.areas.owner[event.tile];
        if (field !== -1) society.worked(event.id, field);
        break;
      }
      case 'herido':
        society.wounded(
          event.id,
          this.colony.day,
          this.villagers.defendersNear(event.x, event.y, 6 * TILE, event.id),
        );
        break;
    }
  }

  private comment(kind: Decision): void {
    this.society?.decision(kind, this.colony.day, this.societyHooks);
  }

  /** Cuántos enemigos vendrían esta noche con la aldea como está ahora. */
  private invasionTonight(): number {
    return this.waves.sizeFor(this.colony.day, this.villagers.count, this.colony.difficulty);
  }

  /**
   * Segunda chance: con la aldea vacía y sin plata para comprar a nadie, al
   * rato se muda alguien que hace todo al doble y trae algo de comida. Si
   * alcanza la plata no pasa: comprar es decisión del jugador.
   */
  private checkEmptyVillage(seconds: number): void {
    if (this.ended || this.defeated || this.villagers.count > 0 || this.colony.canBuyVillager()) {
      this.emptyFor = 0;
      return;
    }
    this.emptyFor += seconds;
    if (this.emptyFor < RESCUE.delaySeconds) return;
    this.emptyFor = 0;

    const id = this.villagers.spawn(this.homeTile, RESCUE.pace);
    this.colony.food += RESCUE.food;
    this.society?.arrive(id, this.colony.day, 'rescate');
    this.audio?.play('compra');
    const name = this.society?.nameOf(id) ?? 'Alguien';
    this.ui()?.flash(`${name}: «¡Qué desastre!» · se muda a la aldea vacía y trabaja al doble`);
  }

  /** Click sin arrastre sobre el mapa: si cae sobre un aldeano, abre su ficha y devuelve true. */
  private pickVillager(pointer: Phaser.Input.Pointer): boolean {
    if (!this.society) return false;
    const world = pointer.positionToCamera(this.cameras.main) as Phaser.Math.Vector2;
    const id = this.villagers.villagerAt(world.x, world.y, TILE * 0.8);
    const card = id === null ? null : this.society.card(id);
    if (card) this.ui()?.showPerson(card);
    else this.ui()?.hidePerson();
    return card !== null;
  }

  /** Pinta los tiles de cultivo que cambiaron de etapa. */
  private repaintCrops(): void {
    for (const tile of this.crops.consumeDirty()) {
      this.cropLayer.putTileAt(
        this.cropTile(this.crops.stage[tile]),
        tileX(tile),
        tileY(tile),
        false,
      );
    }
  }

  private cropTile(stage: number): number {
    switch (stage) {
      case CROP.tilled:
        return this.tileset.at('terrain-arado', 0);
      case CROP.planted:
        return this.tileset.at('crop-wheat', 0);
      case CROP.growing:
        return this.tileset.at('crop-wheat', 1);
      case CROP.mature:
        return this.tileset.at('crop-wheat', 2);
      default:
        return -1;
    }
  }

  /**
   * Oscurece según la hora y abre luz en cada antorcha, cada torreta prendida y
   * las ventanas de la cabaña, que siempre tiene a alguien adentro de noche.
   */
  private updateNight(): void {
    const sky = skyAt(
      this.colony.phase,
      this.colony.phaseProgress,
      this.enemies.count > 0 || this.invasionTonight() > 0,
    );
    this.sky.update(this.cameras.main, sky, (fn) => {
      this.villagers.forEachLight((x, y) => fn(x, y, LIGHT_RADIUS.torch));
      this.turrets.forEachLight((x, y) => fn(x, y, LIGHT_RADIUS.turret));
      this.decor.forEachLight(fn);
      // Luz de las ventanas: de noche adentro hay gente, y la cabaña es lo que se defiende.
      if (!this.defeated) {
        fn(this.cabinTarget.worldX, this.cabinTarget.worldY + TILE, LIGHT_RADIUS.cabin);
      }
    });
  }

  private refreshUi(deltaSeconds: number): void {
    this.uiElapsed += deltaSeconds;
    if (this.uiElapsed < UI_REFRESH) return;
    this.uiElapsed = 0;
    this.trackGrowth();

    const ui = this.ui();
    if (!ui) return;
    ui.setFood(this.colony.foodReport(this.villagers.count));
    ui.setTurretCost(this.turretCost);
    ui.setStats({
      money: Math.floor(this.colony.money),
      population: this.villagers.count,
      food: Math.floor(this.colony.food),
      day: this.colony.day,
    });
    ui.setAreas(this.areas.areas.size, this.areas.totalTiles());
    ui.setPhase(this.colony.phase, this.jobs.pendingCount, this.colony.phaseProgress);
    const levels = {} as Record<JobKind, number>;
    for (const kind of JOB_KINDS) levels[kind] = this.jobs.priorityOf(kind);
    ui.setPriorities(levels, this.jobs.pendingByKind());
    if (this.society && this.society.logVersion !== this.shownLog) {
      this.shownLog = this.society.logVersion;
      ui.setLog(this.society.recentLog(16));
    }
    ui.setKnowledge(this.knowledgeView());
    ui.setCanBuy(this.colony.canBuyVillager());
    ui.setGuards(this.villagers.guardCount, this.villagers.count);
    ui.setThreat({
      enemies: this.enemies.count,
      wounded: this.villagers.woundedCount,
      resting: this.villagers.restingCount,
      night: this.colony.day,
      finalNight: this.waves.finalNight,
      // La invasión se decide al caer la noche: después, comprar gente ya no
      // trae a nadie más, y lo que haya en el mapa lo cuenta `enemies`.
      coming: !this.colony.isNight && this.invasionTonight() > 0,
    });
    ui.setCabin(this.cabinHp / this.cabinMaxHp);
  }

  // --- Campos y caminos --------------------------------------------------

  private setupDrawing(): void {
    // El mismo arrastre sirve para las dos herramientas: el modo decide la
    // forma, quién la valida y qué se construye al soltar.
    this.drawer = new ShapeDrawer(this, {
      evaluate: (tiles) => (this.mode === 'camino' ? this.evaluateRoad(tiles) : this.areas.evaluate(tiles)),
      onPreview: (check) => {
        this.paintPreview(check);
        this.ui()?.setDrawing(check && this.describeShape(check));
      },
      onCommit: (check) => (this.mode === 'camino' ? this.createRoad(check) : this.createArea(check)),
      onReject: (reason) => {
        this.audio?.play('error');
        this.ui()?.flash(reason);
      },
    });

  }

  /** Tile del mundo bajo el puntero. Se clampea al mapa, no devuelve nada inválido. */
  private tileUnder(pointer: Phaser.Input.Pointer): number {
    const world = pointer.positionToCamera(this.cameras.main) as Phaser.Math.Vector2;
    const x = Phaser.Math.Clamp(Math.floor(world.x / TILE), 0, MAP_W - 1);
    const y = Phaser.Math.Clamp(Math.floor(world.y / TILE), 0, MAP_H - 1);
    return idx(x, y);
  }

  private setMode(mode: Mode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.drawer.setShape(mode === 'camino' ? 'path' : 'rect');
    this.paintPreview(null);
    // Con la tecla, el mouse ya está sobre el mapa: se ve sin tener que moverlo.
    if (mode === 'torreta') this.previewTurret(this.input.activePointer);
    this.ui()?.setMode(mode);
  }

  /** Los botones de modo alternan: volver a apretarlos suelta la herramienta. */
  private toggleMode(mode: Mode): void {
    this.setMode(this.mode === mode ? 'ninguno' : mode);
  }

  /** Marca en verde o rojo dónde caería la torreta que se está por poner y hasta dónde llega. */
  private previewTurret(pointer: Phaser.Input.Pointer): void {
    // Sobre la barra no se está eligiendo ningún lugar.
    if (this.registry.get('uiHover')) {
      this.paintPreview(null);
      return;
    }
    const origin = this.tileUnder(pointer);
    const valid = this.turretProblem(origin) === null && this.colony.money >= this.turretCost;
    const tile = this.tileset.at(
      valid ? 'overlay-highlight-valid' : 'overlay-highlight-invalid',
    );

    for (const t of this.previewPainted) {
      this.previewLayer.putTileAt(-1, tileX(t), tileY(t), false);
    }
    this.previewPainted.length = 0;
    for (const t of this.turretFootprint(origin)) this.paintPreviewTile(tile, t);

    const { x, y } = this.turretCentre(origin);
    this.rangeRing.show(x, y, TURRET.rangeTiles * this.knowledge.bonus.turretRange * TILE, valid);
  }

  /** Repinta la vista previa del trazo. `null` la borra. */
  private paintPreview(check: TileCheck | null): void {
    this.rangeRing.hide();
    for (const t of this.previewPainted) {
      this.previewLayer.putTileAt(-1, tileX(t), tileY(t), false);
    }
    this.previewPainted.length = 0;
    if (!check) return;

    const tile = this.tileset.at(
      check.ok ? 'overlay-highlight-valid' : 'overlay-highlight-invalid',
    );
    for (const t of check.tiles) this.paintPreviewTile(tile, t);
  }

  private paintPreviewTile(tile: number, t: number): void {
    this.previewLayer.putTileAt(tile, tileX(t), tileY(t), false);
    this.previewPainted.push(t);
  }

  /** Registra el campo, lo pinta y publica el trabajo. */
  private createArea(check: TileCheck & { ok: true }): void {
    const area = this.addField(check);
    this.decor.refresh();
    this.comment('campoNuevo');
    const ui = this.ui();
    ui?.setAreas(this.areas.areas.size, this.areas.totalTiles());
    ui?.flash(
      `campo de ${area.tiles.length} tiles · rinde con ${this.areas.recommendedVillagers(area)} aldeanos`,
    );
  }

  /** La parte de `createArea` que no avisa: también la usa la carga de partida. */
  private addField(check: TileCheck & { ok: true }): Area {
    const area = this.areas.commit(check);

    const tint = this.tileset.at('overlay-highlight-valid');
    for (const t of area.tiles) {
      this.areaLayer.putTileAt(tint, tileX(t), tileY(t), false);
    }

    this.jobs.addArea(area);
    this.guardAnchors.set(area.id, this.centreOf(area));
    return area;
  }

  /**
   * Pavimenta un trazo de camino.
   *
   * Los props que pisa se pierden sin dar dinero: el camino los tapa. Gasta
   * comida por tile nuevo, así que trazar de más compite con lo que se come.
   */
  private createRoad(check: TileCheck & { ok: true }): void {
    const cost = this.roadCost(check.tiles);
    this.colony.food -= cost;
    this.addRoad(check);
    this.decor.refresh();
    this.ui()?.flash(`camino de ${check.tiles.length} tiles · gastó ${cost} de comida`);
  }

  /** Comida que gasta un trazo: solo los tiles que todavía no son camino. */
  private roadCost(tiles: readonly number[]): number {
    return tiles.filter((t) => this.road[t] === 0).length * ROAD.foodPerTile;
  }

  /** Si el trazo sirve y además lo que cuesta no vacía la despensa. La carga no pasa por acá. */
  private evaluateRoad(tiles: ReadonlySet<number>): TileCheck {
    const check = this.roads.evaluate(tiles);
    if (!check.ok) return check;
    const cost = this.roadCost(check.tiles);
    if (this.colony.canSpendFood(cost)) return check;
    return { ok: false, reason: `ese camino gasta ${cost} de comida y vaciaría la despensa`, tiles: check.tiles };
  }

  /** Lo que se está dibujando, para verlo antes de soltar: cuánto gasta o por qué no se puede. */
  private describeShape(check: TileCheck): string {
    if (!check.ok) return check.reason;
    return this.mode === 'camino'
      ? `CAMINO · gasta ${this.roadCost(check.tiles)} de comida`
      : `CAMPO · ${check.tiles.length} tiles · sembrarlo entero gasta ${check.tiles.length * FOOD.seedPerTile} de comida`;
  }

  /** La parte de `createRoad` que no avisa: también la usa la carga de partida. */
  private addRoad(check: TileCheck & { ok: true }): void {
    const added = this.roads.commit(check);
    for (const t of added) {
      this.world.prop[t] = PROP.none;
      this.propLayer.putTileAt(-1, tileX(t), tileY(t), false);
    }
    this.repaintRoadsAround(check.tiles);
  }

  /** Lo que el jugador clickeó con Borrar: un campo, o si no el camino que pase por ahí. */
  private deleteAt(tile: number): void {
    const area = this.areas.areaAt(tile);
    if (area) {
      this.deleteArea(area);
      return;
    }
    const stroke = this.roads.strokeAt(tile);
    if (stroke !== null) {
      this.deleteRoad(stroke);
      return;
    }
    this.ui()?.flash('ahí no hay ningún campo ni camino');
  }

  /** Da de baja un campo: borra el cultivo que hubiera y saca el trabajo de circulación. */
  private deleteArea(area: Area): void {
    if (area.tiles.some((t) => this.crops.stage[t] >= CROP.planted)) this.comment('campoBorrado');
    this.areas.remove(area.id);
    this.jobs.removeArea(area);
    this.guardAnchors.delete(area.id);
    this.villagers.abandonJobsIn(new Set(area.tiles));

    for (const t of area.tiles) {
      this.areaLayer.putTileAt(-1, tileX(t), tileY(t), false);
      this.crops.reset(t);
    }
    this.decor.refresh();

    const ui = this.ui();
    ui?.setAreas(this.areas.areas.size, this.areas.totalTiles());
    ui?.flash(`campo borrado · ${area.tiles.length} tiles liberados`);
  }

  /**
   * Levanta un trazo de camino y deja a la vista el suelo donde no pasa
   * otro. Los props que se pavimentaron no vuelven: esa tierra ya quedó
   * despejada.
   */
  private deleteRoad(stroke: number): void {
    const freed = this.roads.remove(stroke);
    for (const t of freed) this.roadLayer.putTileAt(-1, tileX(t), tileY(t), false);
    this.repaintRoadsAround(freed);
    this.decor.refresh();
    this.ui()?.flash('camino borrado');
  }

  /**
   * Repinta los caminos de esos tiles y de sus vecinos: al aparecer o
   * desaparecer un tramo cambia la pieza que les toca a los de al lado.
   */
  private repaintRoadsAround(tiles: number[]): void {
    const dirty = new Set<number>();
    for (const t of tiles) {
      if (this.road[t]) dirty.add(t);
      this.forEachNeighbour(t, (n) => {
        if (this.road[n]) dirty.add(n);
      });
    }
    for (const t of dirty) this.paintRoadTile(t);
  }

  private paintRoadTile(t: number): void {
    const x = tileX(t);
    const y = tileY(t);

    let mask = 0;
    if (inBounds(x, y - 1) && this.road[idx(x, y - 1)]) mask |= DIR.n;
    if (inBounds(x + 1, y) && this.road[idx(x + 1, y)]) mask |= DIR.e;
    if (inBounds(x, y + 1) && this.road[idx(x, y + 1)]) mask |= DIR.s;
    if (inBounds(x - 1, y) && this.road[idx(x - 1, y)]) mask |= DIR.w;

    const piece = roadPiece(mask);
    const tile = this.roadLayer.putTileAt(
      this.tileset.at('terrain-camino', piece.frame),
      x,
      y,
      false,
    );
    if (tile) tile.rotation = piece.rotation;
  }

  private forEachNeighbour(t: number, fn: (neighbour: number) => void): void {
    const x = tileX(t);
    const y = tileY(t);
    if (inBounds(x, y - 1)) fn(idx(x, y - 1));
    if (inBounds(x + 1, y)) fn(idx(x + 1, y));
    if (inBounds(x, y + 1)) fn(idx(x, y + 1));
    if (inBounds(x - 1, y)) fn(idx(x - 1, y));
  }

  // --- Guardado ----------------------------------------------------------

  /** Todo lo que la partida cambió sobre el mapa de la semilla. */
  private snapshot(): SaveData {
    const clearedProps: number[] = [];
    this.originalProp.forEach((prop, tile) => {
      if (prop !== this.world.prop[tile]) clearedProps.push(tile);
    });
    const priorities = {} as Record<JobKind, number>;
    for (const kind of JOB_KINDS) priorities[kind] = this.jobs.priorityOf(kind);
    const cam = this.cameras.main;

    return {
      version: SAVE.version,
      savedAt: Date.now(),
      seed: this.seed,
      difficulty: this.colony.difficulty,
      colony: this.colony.toSave(),
      cabinHp: this.cabinHp,
      stats: { ...this.stats },
      revealed: encodeRuns(this.revealed),
      clearedProps,
      fields: [...this.areas.areas.values()].map((area) => area.tiles),
      roads: this.roads.strokeList(),
      crops: this.crops.toSave(),
      turrets: this.turrets.toSave(),
      ...this.villagers.toSave(),
      social: this.society?.toSave() ?? null,
      knowledge: this.knowledge.toSave(),
      peakPopulation: this.peakPopulation,
      priorities,
      enemies: this.enemies.toSave(),
      lastWave: this.enemies.lastWave,
      camera: { x: Math.round(cam.midPoint.x), y: Math.round(cam.midPoint.y), zoom: cam.zoom },
    };
  }

  /** Guarda si la partida sigue en juego. Devuelve false si no se pudo. */
  private saveGame(): boolean {
    if (this.ended || this.defeated) return false;
    return writeSave(this.snapshot());
  }

  /**
   * Rearma una partida guardada sobre el mapa recién generado de su semilla.
   *
   * El orden importa: la niebla antes que los campos y caminos (no se valida
   * nada en la niebla), los props y el trigo antes que los campos (`JobBoard`
   * deriva los trabajos de cómo está cada tile al recibir el campo), y las
   * torretas antes del campo de distancias de los enemigos. Los saberes van
   * primero: de ellos sale cuánta vida tiene cada uno.
   */
  private restore(save: SaveData): void {
    if (save.knowledge) this.knowledge.restore(save.knowledge);
    this.colony.restore(save.colony);
    this.cabinHp = save.cabinHp;
    this.peakPopulation = save.peakPopulation ?? 0;
    Object.assign(this.stats, save.stats);

    forEachSetRun(save.revealed, (tile) => this.revealTile(tile));
    for (const tile of save.clearedProps) {
      this.world.prop[tile] = PROP.none;
      this.propLayer.putTileAt(-1, tileX(tile), tileY(tile), false);
    }
    this.crops.restore(save.crops);
    this.repaintCrops();

    for (const [origin, post, hp] of save.turrets) this.placeTurret(origin, post, hp);
    this.enemyFlow = new FlowField(this.homeTile, (tile) => this.world.blocked[tile] === 0);

    for (const tiles of save.fields) {
      const check = this.areas.evaluate(new Set(tiles));
      if (check.ok) this.addField(check);
    }
    for (const tiles of save.roads) {
      const check = this.roads.evaluate(new Set(tiles));
      if (check.ok) this.addRoad(check);
    }
    for (const kind of JOB_KINDS) this.jobs.setPriority(kind, save.priorities[kind]);

    this.villagers.restore(save.villagers, save.chosenGuards, save.nextVillagerId, this.villagerContext);
    if (save.social) this.society?.restore(save.social);
    this.enemies.restore(save.enemies, save.lastWave);

    const cam = this.cameras.main;
    cam.setZoom(save.camera.zoom);
    cam.centerOn(save.camera.x, save.camera.y);
  }

  /**
   * Autoguardado al cerrar o recargar la pestaña. `pagehide` y no
   * `beforeunload`: es el que los navegadores garantizan también en celulares.
   */
  private setupAutosave(): void {
    const onHide = () => {
      if (!this.skipAutosave) this.saveGame();
    };
    window.addEventListener('pagehide', onHide);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => window.removeEventListener('pagehide', onHide));
  }

  /**
   * Vuelve al título recargando la página sin semilla: reiniciar las escenas
   * deja campos de la partida anterior (ver "Cómo se reinicia una partida").
   */
  private exitToTitle(): void {
    window.location.href = window.location.pathname;
  }

  /**
   * ESC: primero cancela lo que se esté haciendo (un trazo, un modo); si no
   * hay nada, abre la pausa. Lo decide esta escena porque es la que sabe si
   * hay algo para cancelar; la tecla la escucha el HUD, que sigue andando
   * mientras el mundo está en pausa.
   */
  private escape(): void {
    if (this.ended) return;
    if (this.ui()?.hidePerson()) return;
    if (this.drawer.isDrawing() || this.mode !== 'ninguno') {
      this.drawer.cancel();
      this.setMode('ninguno');
      return;
    }
    this.pause();
  }

  private pause(): void {
    if (this.ended) return;
    this.drawer.cancel();
    this.paintPreview(null);
    this.ui()?.openPause({ day: this.colony.day, seed: this.seed });
  }

  private ui(): UiScene | undefined {
    return this.scene.get('ui') as UiScene | undefined;
  }

  // --- Cámara ------------------------------------------------------------

  private setupCamera(): void {
    const cam = this.cameras.main;
    cam.setZoom(ZOOM);
    cam.setBounds(0, 0, MAP_W * TILE, MAP_H * TILE);
    cam.centerOn((this.world.cabin.x + 1.5) * TILE, (this.world.cabin.y + 1.5) * TILE);
    cam.roundPixels = true;

    // En modo dibujo el botón derecho sigue sirviendo para mover la cámara.
    this.input.mouse?.disableContextMenu();

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      // El HUD está en otra escena y recibe el puntero por su cuenta; sin esto,
      // apretar un botón del HUD además empezaría a dibujar o a mover la cámara.
      if (this.registry.get('uiHover')) return;

      if (pointer.leftButtonDown()) {
        if (this.mode === 'borrar') this.deleteAt(this.tileUnder(pointer));
        else if (this.mode === 'torreta') this.buildTurret(this.tileUnder(pointer));
        else {
          this.clickStart = { x: pointer.x, y: pointer.y };
          if (this.mode !== 'ninguno') this.drawer.pointerDown(pointer);
        }
        // Sin herramienta en la mano, el izquierdo también mueve el mapa.
        if (this.mode !== 'ninguno') return;
      }
      this.panning = true;
      this.dragMoved = 0;
      this.lastPointer.set(pointer.x, pointer.y);
    });

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (this.drawer.isDrawing()) {
        this.drawer.pointerMove(pointer);
        return;
      }
      if (this.mode === 'torreta' && !this.panning) {
        this.previewTurret(pointer);
        return;
      }
      if (!this.panning) return;

      const dx = pointer.x - this.lastPointer.x;
      const dy = pointer.y - this.lastPointer.y;
      this.dragMoved += Math.abs(dx) + Math.abs(dy);
      // El puntero se mueve en píxeles de pantalla; el scroll es en píxeles de mundo.
      cam.scrollX -= dx / cam.zoom;
      cam.scrollY -= dy / cam.zoom;
      this.lastPointer.set(pointer.x, pointer.y);
    });

    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      this.panning = false;
      // Un click quieto sobre un aldeano abre su ficha en vez de marcar un
      // campo de un tile, que es lo que haría el dibujo con un click solo.
      const start = this.clickStart;
      this.clickStart = null;
      const quiet = start !== null && Math.abs(pointer.x - start.x) + Math.abs(pointer.y - start.y) <= DRAG_THRESHOLD;
      if (quiet && this.pickVillager(pointer)) this.drawer.cancel();
      else this.drawer.pointerUp();
    });

    this.input.on(
      'wheel',
      (_p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
        const next = Phaser.Math.Clamp(cam.zoom - Math.sign(dy) * 0.5, 2, 5);
        cam.setZoom(next);
      },
    );
  }

  /** ¿El último gesto fue un arrastre de cámara? Sirve para no confundirlo con un click. */
  wasDrag(): boolean {
    return this.dragMoved > DRAG_THRESHOLD;
  }

  // --- Animación ---------------------------------------------------------

  /**
   * Los dos slots del agua van a contratiempo: mientras uno muestra el cuadro
   * 0, el otro muestra el 1. Con un solo tile en todo el río, el brillo de cada
   * tile se repetía en grilla; mezclando los dos slots por variante, la grilla
   * se rompe y el río sigue animado.
   */
  private animateWater(): void {
    let frame = 0;
    this.time.addEvent({
      delay: 500,
      loop: true,
      callback: () => {
        frame = frame === 0 ? 1 : 0;
        this.tileset.repaint('terrain-rio', 0, frame);
        this.tileset.repaint('terrain-rio', 1, 1 - frame);
      },
    });
  }
}
