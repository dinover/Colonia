import Phaser from 'phaser';
import {
  BIOME,
  COMBAT,
  CROP,
  MAP_H,
  MAP_W,
  STARTING_VILLAGERS,
  TILE,
  TURRET,
  VILLAGER,
  ZOOM,
} from '../config';
import { Tileset, TILESET_KEY } from '../render/tileset';
import { DIR, roadPiece } from '../render/roads';
import { generateWorld, idx, inBounds, PROP, type World } from '../world/worldgen';
import { AreaManager, tileX, tileY, type Area, type AreaCheck } from '../world/areas';
import { CropField } from '../world/crops';
import type { PathQuery } from '../world/pathfinding';
import { AreaDrawer } from '../input/AreaDrawer';
import { JobBoard } from '../sim/jobs';
import { VillagerManager, type VillagerContext } from '../sim/villagers';
import { EnemyManager, type EnemyContext } from '../sim/enemies';
import { TurretManager, type TurretContext } from '../sim/turrets';
import { IMPACT_ANIM, type Target } from '../sim/combat';
import { FlowField } from '../world/flowfield';
import { Colony, type ColonyHooks } from '../sim/colony';
import { randomSeedString } from '../util/rng';
import type { UiScene } from './UiScene';

/** Radio en tiles que la cabaña revela al empezar la partida. */
const INITIAL_REVEAL = 14;

/** Cuántos píxeles tiene que moverse el puntero para contar como arrastre y no como click. */
const DRAG_THRESHOLD = 4;

/** Opacidad del relleno que marca el interior de un área ya creada. */
const AREA_TINT_ALPHA = 0.35;

/** Qué tan oscura se pone la pantalla de noche. */
const NIGHT_ALPHA = 0.45;

/** Cada cuántos segundos se refrescan los textos del HUD. */
const UI_REFRESH = 0.2;

/** Qué hace el botón izquierdo del mouse. */
export type Mode = 'dibujar' | 'borrar' | 'torreta';

export class GameScene extends Phaser.Scene {
  private world!: World;
  private tileset!: Tileset;
  private areas!: AreaManager;
  private drawer!: AreaDrawer;

  private crops!: CropField;
  private jobs!: JobBoard;
  private villagers!: VillagerManager;
  private enemies!: EnemyManager;
  private colony!: Colony;
  private villagerContext!: VillagerContext;
  private enemyContext!: EnemyContext;
  private colonyHooks!: ColonyHooks;

  private groundLayer!: Phaser.Tilemaps.TilemapLayer;
  private propLayer!: Phaser.Tilemaps.TilemapLayer;
  private areaLayer!: Phaser.Tilemaps.TilemapLayer;
  private cropLayer!: Phaser.Tilemaps.TilemapLayer;
  private previewLayer!: Phaser.Tilemaps.TilemapLayer;
  private fogLayer!: Phaser.Tilemaps.TilemapLayer;
  private nightOverlay!: Phaser.GameObjects.Rectangle;

  /** Niebla levantada por tile. Espeja a fogLayer, pero se consulta sin tocar el tilemap. */
  private revealed!: Uint8Array;
  /** Tiles con camino, para que los bordes de áreas vecinas se empalmen. */
  private road!: Uint8Array;
  /** Tile libre pegado a la cabaña: ahí nacen los aldeanos y ahí vuelven de noche. */
  private homeTile = 0;
  /** Tiles con camino, en lista, para poder recorrerlos sin barrer el mapa. */
  private roadTiles: number[] = [];
  /** Tiles ya explorados, en lista, para sortear puntos de aparición. */
  private revealedTiles: number[] = [];
  /**
   * Alrededor de qué rondan los guardias: la cabaña (clave 0) y el centro de
   * cada área de cultivo, por id. Es lo que hay que cuidar.
   */
  private readonly guardAnchors = new Map<number, number>();
  /** Qué hace el botón izquierdo. */
  private mode: Mode = 'dibujar';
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

  create(): void {
    const seed = new URLSearchParams(location.search).get('seed') ?? randomSeedString();
    this.world = generateWorld(seed);
    this.tileset = new Tileset(this);
    this.revealed = new Uint8Array(MAP_W * MAP_H);
    this.road = new Uint8Array(MAP_W * MAP_H);
    this.areas = new AreaManager(this.world, this.revealed);

    this.crops = new CropField(this.world);
    this.jobs = new JobBoard(this.world, this.crops);
    this.villagers = new VillagerManager(this);
    this.enemies = new EnemyManager(this);
    this.turrets = new TurretManager(this);
    this.colony = new Colony();

    this.buildTorchTextures();
    this.buildGroundLayer();
    this.buildPropLayer();
    this.buildAreaLayer();
    this.buildCropLayer();
    this.buildFogLayer();
    this.buildPreviewLayer();
    this.placeCabin();
    this.buildNightOverlay();

    this.anims.create({
      key: IMPACT_ANIM,
      frames: this.anims.generateFrameNumbers('fx-impact', { start: 0, end: 2 }),
      frameRate: 8,
    });

    this.setupCamera();
    this.setupDrawing();
    this.setupSimulation();
    this.animateWater();
    this.revealCircle(this.world.cabin.x + 1, this.world.cabin.y + 1, INITIAL_REVEAL);

    this.scene.launch('ui', { seed });
    const ui = this.scene.get('ui').events;
    ui.on('comprar-aldeano', () => this.buyVillager());
    ui.on('cambiar-guardias', () => this.cycleGuards());
    ui.on('borrar-area', () => this.toggleMode('borrar'));
    ui.on('poner-torreta', () => this.toggleMode('torreta'));
  }

  update(_time: number, delta: number): void {
    if (this.defeated) return;
    const seconds = delta / 1000;

    this.colony.update(seconds, this.colonyHooks);
    this.villagers.update(seconds, this.villagerContext);
    this.enemies.update(seconds, this.enemyContext);
    this.turrets.update(seconds, this.turretContext);

    // El trigo que maduró en este tick genera trabajo de cosecha.
    for (const tile of this.crops.update(seconds)) this.jobs.refresh(tile);
    this.repaintCrops();

    this.updateNight(seconds);
    this.refreshUi(seconds);
  }

  // --- Capas -------------------------------------------------------------

  /** Crea un tilemap de una sola capa a partir de una matriz de índices. */
  private layerFromData(data: number[][]): Phaser.Tilemaps.TilemapLayer {
    const map = this.make.tilemap({ data, tileWidth: TILE, tileHeight: TILE });
    const tiles = map.addTilesetImage(TILESET_KEY, TILESET_KEY, TILE, TILE, 0, 0);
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

  /** Tile de terreno que le corresponde a una posición, sin camino encima. */
  private groundTileFor(i: number): number {
    const v = this.world.variant[i];
    switch (this.world.biome[i]) {
      case BIOME.monte:
        return this.tileset.at('terrain-monte', v % 3);
      case BIOME.cerro:
        return this.tileset.at('terrain-cerro', v % 3);
      case BIOME.rio:
        return this.tileset.at('terrain-rio', 0);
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

  /**
   * Dibuja las dos texturas de la antorcha del guardia.
   *
   * Los assets del handoff no traen antorcha, así que se arman en runtime: un
   * palito con llama que se superpone al sprite, y un degradado radial que se
   * dibuja por encima del oscurecido de la noche para abrir un charco de luz.
   */
  private buildTorchTextures(): void {
    const torch = this.textures.createCanvas('antorcha', TILE, TILE);
    if (torch) {
      const ctx = torch.getContext();
      ctx.fillStyle = '#6b4423';
      ctx.fillRect(11, 7, 2, 6);
      ctx.fillStyle = '#d9a83c';
      ctx.fillRect(10, 3, 4, 4);
      ctx.fillStyle = '#f4e07a';
      ctx.fillRect(11, 4, 2, 2);
      torch.refresh();
    }

    const size = 128;
    const light = this.textures.createCanvas('luz-antorcha', size, size);
    if (light) {
      const ctx = light.getContext();
      const half = size / 2;
      const gradient = ctx.createRadialGradient(half, half, 0, half, half, half);
      gradient.addColorStop(0, 'rgba(255, 214, 130, 0.75)');
      gradient.addColorStop(0.45, 'rgba(240, 165, 70, 0.25)');
      gradient.addColorStop(1, 'rgba(230, 150, 50, 0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, size, size);
      light.refresh();
    }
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
  }

  private buildNightOverlay(): void {
    const { width, height } = this.scale;
    this.nightOverlay = this.add
      .rectangle(0, 0, width, height, 0x1b2a4a, 0)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(11);

    this.scale.on('resize', (size: Phaser.Structs.Size) => {
      this.nightOverlay.setSize(size.width, size.height);
    });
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

        const tile = idx(x, y);
        if (this.revealed[tile]) continue;
        this.revealed[tile] = 1;
        this.revealedTiles.push(tile);
        this.fogLayer.putTileAt(-1, x, y);
      }
    }
  }

  private placeCabin(): void {
    const { cabin } = this.world;
    this.add
      .image(cabin.x * TILE, cabin.y * TILE, 'building-cabin')
      .setOrigin(0, 0)
      .setDepth(5);
  }

  // --- Simulación --------------------------------------------------------

  private setupSimulation(): void {
    const { cabin } = this.world;
    this.homeTile = this.freeTileNear(cabin.x + 1, cabin.y + 3);
    this.guardAnchors.set(0, this.homeTile);

    // El camino cuesta menos, así que el A* prefiere rodear por el borde
    // pavimentado antes que cruzar el campo en línea recta.
    const cost = (tile: number): number => (this.road[tile] ? 0.6 : 1);
    const pathQuery: PathQuery = { walkable: (tile) => this.isWalkable(tile), cost };
    // Los guardias vigilan lo conocido: no pisan niebla ni para pasar de largo.
    const patrolQuery: PathQuery = {
      walkable: (tile) => this.isWalkable(tile) && this.revealed[tile] === 1,
      cost,
    };

    this.villagerContext = {
      world: this.world,
      crops: this.crops,
      jobs: this.jobs,
      pathQuery,
      patrolQuery,
      isNight: () => this.colony.isNight,
      home: () => this.homeTile,
      patrolTarget: () => this.patrolTarget(),
      freeTurretPost: (x, y) => this.turrets.freePost(x, y, this.turretContext),
      isTurretPost: (tile) => this.turrets.isPost(tile),
      isRoad: (tile) => this.road[tile] === 1,
      nearestEnemy: (x, y, within) => this.enemies.nearest(x, y, within),
      showImpact: (x, y) => this.showImpact(x, y),
      onWounded: () => this.ui()?.flash('un guardia cayó herido'),
      isRevealed: (tile) => this.revealed[tile] === 1,
      revealAround: (tile) => {
        this.revealCircle(tileX(tile), tileY(tile), VILLAGER.visionRadius);
      },
      onMoney: (amount) => {
        this.colony.money += amount;
      },
      onFood: (amount) => {
        this.colony.food += amount;
      },
      onPropCleared: (tile) => {
        this.propLayer.putTileAt(-1, tileX(tile), tileY(tile), false);
      },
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
      // La cabaña nunca deja de ser blanco: cuando cae, se termina la partida.
      get gone() {
        return false;
      },
      hurt: (amount: number) => this.damageCabin(amount),
    };

    this.enemyContext = {
      pathQuery: enemyPathQuery,
      nearestVillager: (x, y, within) => this.villagers.nearestOutside(x, y, within),
      cabin: () => this.cabinTarget,
      stepHome: (tile) => this.enemyFlow.next(tile),
      stepsHome: (tile) => this.enemyFlow.stepsFrom(tile),
      showImpact: (x, y) => this.showImpact(x, y),
    };

    this.turretContext = {
      nearestEnemy: (x, y, within) => this.enemies.nearest(x, y, within),
      hasOperator: (x, y) =>
        this.villagers.hasOperatorAt(x, y, TURRET.operatorReachTiles * TILE),
      showImpact: (x, y) => this.showImpact(x, y),
    };

    this.colonyHooks = {
      population: () => this.villagers.count,
      onStarve: () => {
        this.villagers.removeOne(this.villagerContext);
        this.ui()?.flash('un aldeano murió de hambre');
      },
      onNewDay: (day) => {
        // Amanece: los enemigos que quedaron se retiran y los heridos mejoran.
        const left = this.enemies.count;
        this.enemies.clear();
        this.villagers.advanceHealing();
        this.ui()?.flash(left > 0 ? `amaneció · se retiraron ${left} enemigos` : `día ${day}`);
      },
      onNightfall: (night) => this.startWave(night),
    };

    for (let i = 0; i < STARTING_VILLAGERS; i++) {
      this.villagers.spawn(this.freeTileNear(cabin.x + i, cabin.y + 3));
    }
  }

  /**
   * Adónde mandar a un guardia.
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
    for (const t of area.interior) {
      sumX += tileX(t);
      sumY += tileY(t);
    }
    const count = area.interior.length || 1;
    return idx(Math.round(sumX / count), Math.round(sumY / count));
  }

  /** Larga la oleada de la noche, si esta noche toca. */
  private startWave(night: number): void {
    const spawned = this.enemies.startNight(night, this.colony.difficulty, () =>
      this.enemySpawnPoint(),
    );
    if (spawned > 0) this.ui()?.flash(`¡oleada! ${spawned} enemigos vienen por la aldea`);
  }

  /**
   * Dónde aparece un enemigo: lejos de la cabaña y afuera de lo explorado.
   *
   * Salen de la oscuridad, no del medio del campo sembrado. Si el jugador
   * exploró tanto que no queda niebla cerca, se cae al anillo de distancia igual.
   */
  private enemySpawnPoint(): number | null {
    const ring = VILLAGER.exploreRange + 6;
    for (let attempt = 0; attempt < 60; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const distance = ring + Math.random() * 10;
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
    if (this.colony.money < TURRET.cost) {
      this.ui()?.flash(`faltan $${TURRET.cost - this.colony.money} para una torreta`);
      return;
    }

    const problem = this.turretProblem(origin);
    if (problem) {
      this.ui()?.flash(problem);
      return;
    }

    const post = this.freeTileNear(tileX(origin) + TURRET.footprint, tileY(origin) + 1);
    const footprint = this.turretFootprint(origin);
    for (const tile of footprint) this.world.blocked[tile] = 1;

    this.colony.money -= TURRET.cost;
    this.turrets.build(origin, post);
    this.guardAnchors.set(-this.turrets.count, origin);
    this.enemyFlow = new FlowField(this.homeTile, (tile) => this.world.blocked[tile] === 0);

    this.ui()?.flash('torreta lista · necesita un guardia que la opere');
  }

  /** Golpe recibido por la cabaña. Si se queda sin vida, se acabó. */
  private damageCabin(amount: number): void {
    if (this.defeated) return;

    this.cabinHp = Math.max(0, this.cabinHp - amount);
    if (this.cabinHp > 0) return;

    this.defeated = true;
    this.enemies.clear();
    this.ui()?.flash('la cabaña cayó · se terminó la partida');
  }

  /** Chispazo de golpe. Se destruye solo al terminar la animación. */
  private showImpact(x: number, y: number): void {
    const fx = this.add.sprite(x, y, 'fx-impact', 0).setDepth(8);
    fx.play(IMPACT_ANIM);
    fx.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => fx.destroy());
  }

  private isWalkable(tile: number): boolean {
    // Los props no frenan a nadie: se caminan por arriba y se limpian estando encima.
    return !this.world.blocked[tile] && this.world.biome[tile] !== BIOME.rio;
  }

  /** Primer tile pisable buscando en espiral desde el que se pide. */
  private freeTileNear(x: number, y: number): number {
    for (let radius = 0; radius < 20; radius++) {
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const px = x + dx;
          const py = y + dy;
          if (!inBounds(px, py)) continue;
          const tile = idx(px, py);
          if (this.isWalkable(tile)) return tile;
        }
      }
    }
    return idx(x, y);
  }

  private buyVillager(): void {
    if (!this.colony.canBuyVillager()) {
      this.ui()?.flash(`faltan $${this.colony.villagerCost - this.colony.money} para un aldeano`);
      return;
    }
    this.colony.buyVillager();
    this.villagers.spawn(this.homeTile);
    this.ui()?.flash('llegó un aldeano nuevo');
  }

  /**
   * Sube en uno la cantidad de guardias y vuelve a cero al pasarse.
   *
   * Un solo botón alcanza mientras no haya oleadas: lo único que cambia hoy es
   * quién se queda afuera de noche en vez de meterse en la cabaña.
   */
  private cycleGuards(): void {
    const next = this.villagers.guardCount >= this.villagers.count
      ? 0
      : this.villagers.guardCount + 1;
    this.villagers.setGuardCount(next);
    this.ui()?.flash(`guardias de noche: ${this.villagers.guardCount}`);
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

  private updateNight(deltaSeconds: number): void {
    const target = this.colony.isNight ? NIGHT_ALPHA : 0;
    const current = this.nightOverlay.fillAlpha;
    // Fundido suave para que el cambio de fase no sea un salto seco.
    this.nightOverlay.setFillStyle(0x1b2a4a, current + (target - current) * Math.min(1, deltaSeconds * 1.5));
  }

  private refreshUi(deltaSeconds: number): void {
    this.uiElapsed += deltaSeconds;
    if (this.uiElapsed < UI_REFRESH) return;
    this.uiElapsed = 0;

    const ui = this.ui();
    if (!ui) return;
    ui.setStats({
      money: Math.floor(this.colony.money),
      population: this.villagers.count,
      food: Math.floor(this.colony.food),
      day: this.colony.day,
    });
    ui.setPhase(this.colony.phase, this.jobs.pendingCount);
    ui.setCanBuy(this.colony.canBuyVillager());
    ui.setGuards(this.villagers.guardCount, this.villagers.count);
    ui.setThreat({
      enemies: this.enemies.count,
      wounded: this.villagers.woundedCount,
      nightsToWave: EnemyManager.nightsUntilWave(this.colony.day),
      cabinHealth: this.cabinHp / COMBAT.cabinHp,
    });
  }

  // --- Áreas -------------------------------------------------------------

  private setupDrawing(): void {
    this.drawer = new AreaDrawer(this, this.areas, {
      onPreview: (check) => this.paintPreview(check),
      onCommit: (check) => this.createArea(check),
      onReject: (reason) => this.ui()?.flash(reason),
    });

    this.input.keyboard?.on('keydown-ESC', () => {
      this.drawer.cancel();
      this.setMode('dibujar');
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
    this.drawer.cancel();
    this.paintPreview(null);
    this.ui()?.setMode(mode);
  }

  /** Los botones de modo alternan: volver a apretarlos vuelve a dibujar. */
  private toggleMode(mode: Mode): void {
    this.setMode(this.mode === mode ? 'dibujar' : mode);
  }

  /** Marca en verde o rojo dónde caería la torreta que se está por poner. */
  private previewTurret(pointer: Phaser.Input.Pointer): void {
    const origin = this.tileUnder(pointer);
    const valid = this.turretProblem(origin) === null && this.colony.money >= TURRET.cost;
    const tile = this.tileset.at(
      valid ? 'overlay-highlight-valid' : 'overlay-highlight-invalid',
    );

    for (const t of this.previewPainted) {
      this.previewLayer.putTileAt(-1, tileX(t), tileY(t), false);
    }
    this.previewPainted.length = 0;
    for (const t of this.turretFootprint(origin)) this.paintPreviewTile(tile, t);
  }

  /** Repinta la vista previa del trazo. `null` la borra. */
  private paintPreview(check: AreaCheck | null): void {
    for (const t of this.previewPainted) {
      this.previewLayer.putTileAt(-1, tileX(t), tileY(t), false);
    }
    this.previewPainted.length = 0;
    if (!check) return;

    const tile = this.tileset.at(
      check.ok ? 'overlay-highlight-valid' : 'overlay-highlight-invalid',
    );
    for (const t of check.border) this.paintPreviewTile(tile, t);
    for (const t of check.interior) this.paintPreviewTile(tile, t);
  }

  private paintPreviewTile(tile: number, t: number): void {
    this.previewLayer.putTileAt(tile, tileX(t), tileY(t), false);
    this.previewPainted.push(t);
  }

  /** Registra el área, pinta el interior, genera el camino y publica el trabajo. */
  private createArea(check: AreaCheck & { ok: true }): void {
    const area = this.areas.commit(check);

    const tint = this.tileset.at('overlay-highlight-valid');
    for (const t of area.interior) {
      this.areaLayer.putTileAt(tint, tileX(t), tileY(t), false);
    }

    this.buildRoad(area);
    this.jobs.addArea(area);
    this.guardAnchors.set(area.id, this.centreOf(area));

    const ui = this.ui();
    ui?.setAreas(this.areas.areas.size, this.areas.totalInterior());
    ui?.flash(
      `área de ${area.interior.length} tiles · rinde con ${this.areas.recommendedVillagers(area)} aldeanos`,
    );
  }

  /**
   * Pavimenta el borde del área.
   *
   * Los props del borde se pierden sin dar dinero: el camino los tapa. Los del
   * interior quedan en pie porque son trabajo para los aldeanos.
   */
  private buildRoad(area: Area): void {
    for (const t of area.border) {
      this.road[t] = 1;
      this.roadTiles.push(t);
      this.world.prop[t] = PROP.none;
      this.propLayer.putTileAt(-1, tileX(t), tileY(t), false);
    }

    // Al agregar un tile de camino cambia la forma de sus vecinos, así que se
    // repintan también los de alrededor.
    const dirty = new Set<number>();
    for (const t of area.border) {
      dirty.add(t);
      this.forEachNeighbour(t, (n) => {
        if (this.road[n]) dirty.add(n);
      });
    }
    for (const t of dirty) this.paintRoadTile(t);
  }

  /**
   * Da de baja el área que ocupe ese tile.
   *
   * Levanta el camino y devuelve el suelo original, borra el cultivo que
   * hubiera y saca el trabajo de circulación. Los props que se pavimentaron no
   * vuelven: esa tierra ya quedó despejada.
   */
  private deleteAreaAt(tile: number): void {
    const area = this.areas.areaAt(tile);
    if (!area) {
      this.ui()?.flash('ahí no hay ningún área');
      return;
    }

    this.areas.remove(area.id);
    this.jobs.removeArea(area);
    this.guardAnchors.delete(area.id);
    this.villagers.abandonJobsIn(new Set([...area.border, ...area.interior]));

    for (const t of area.border) this.road[t] = 0;
    this.roadTiles = this.roadTiles.filter((t) => this.road[t] === 1);

    for (const t of area.border) {
      const ground = this.groundLayer.putTileAt(this.groundTileFor(t), tileX(t), tileY(t), false);
      if (ground) ground.rotation = 0;
    }

    // Los caminos que sobreviven al lado cambian de forma al perder vecinos.
    const dirty = new Set<number>();
    for (const t of area.border) {
      this.forEachNeighbour(t, (n) => {
        if (this.road[n]) dirty.add(n);
      });
    }
    for (const t of dirty) this.paintRoadTile(t);

    for (const t of area.interior) {
      this.areaLayer.putTileAt(-1, tileX(t), tileY(t), false);
      this.crops.reset(t);
    }

    const ui = this.ui();
    ui?.setAreas(this.areas.areas.size, this.areas.totalInterior());
    ui?.flash(`área borrada · ${area.interior.length} tiles liberados`);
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
    const tile = this.groundLayer.putTileAt(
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
        if (this.mode === 'borrar') this.deleteAreaAt(this.tileUnder(pointer));
        else if (this.mode === 'torreta') this.buildTurret(this.tileUnder(pointer));
        else this.drawer.pointerDown(pointer);
        return;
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

    this.input.on('pointerup', () => {
      this.drawer.pointerUp();
      this.panning = false;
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

  private animateWater(): void {
    let frame = 0;
    this.time.addEvent({
      delay: 500,
      loop: true,
      callback: () => {
        frame = frame === 0 ? 1 : 0;
        this.tileset.repaint('terrain-rio', 0, frame);
      },
    });
  }
}
