/**
 * Constantes de diseño y balance.
 *
 * Todo lo que sea "número mágico" del juego vive acá para poder tunearlo sin
 * tocar la lógica. Los valores marcados como TUNE son propuestas iniciales del
 * documento de diseño y se esperan ajustar jugando.
 */

export const TILE = 16;
export const ZOOM = 3;

/** Mapa finito y grande: ~6h de exploración promedio. TUNE */
export const MAP_W = 320;
export const MAP_H = 320;

export type Biome = 'pradera' | 'monte' | 'cerro' | 'rio';

/** Índice numérico del bioma tal como se guarda en la grilla del mundo. */
export const BIOME = {
  pradera: 0,
  monte: 1,
  cerro: 2,
  rio: 3,
} as const;

export const BIOME_NAMES: Biome[] = ['pradera', 'monte', 'cerro', 'rio'];

/** Props removibles que los aldeanos limpian al encerrar un área. */
export type PropKind = 'weed' | 'tree' | 'rock';

/** Dinero que da remover cada prop, y cuánto tarda un aldeano en hacerlo. TUNE */
export const PROP_STATS: Record<PropKind, { money: number; clearSeconds: number }> = {
  weed: { money: 1, clearSeconds: 1.5 },
  tree: { money: 8, clearSeconds: 6 },
  rock: { money: 20, clearSeconds: 12 },
};

/** Densidad de props por bioma (probabilidad por tile). TUNE */
export const PROP_DENSITY: Record<Biome, number> = {
  pradera: 0.22,
  monte: 0.55,
  cerro: 0.4,
  rio: 0,
};

/**
 * Tiles de cultivo que alcanza a atender un aldeano.
 *
 * Reemplaza al viejo VILLAGERS_PER_TILE = 2, que estaba al revés: pedía 50
 * aldeanos para un área de 5x5 cuando la partida arranca con 2. Es una
 * recomendación que se muestra al crear el área, no un límite duro. TUNE
 */
export const TILES_PER_VILLAGER = 6;

/** Áreas de cultivo que el jugador dibuja sobre la grilla. TUNE */
export const AREA = {
  /** Tiles encerrados mínimos: menos que esto no es un área, es un garabato. */
  minInterior: 1,
  /** Tope de tiles (borde + interior) por área, para acotar el flood fill. */
  maxTiles: 900,
};

/** Aldeanos. TUNE */
export const VILLAGER = {
  /** Velocidad al caminar, en tiles por segundo. */
  speed: 2.4,
  /** Multiplicador de velocidad sobre camino: por algo se pavimenta el borde. */
  roadSpeed: 1.6,
  /** Costo de sumar uno nuevo. */
  cost: 60,
  /** Segundos de trabajo para arar un tile ya limpio. */
  tillSeconds: 3,
  /** Segundos de trabajo para sembrar un tile arado. */
  plantSeconds: 2,
  /** Segundos de trabajo para cosechar un tile maduro. */
  harvestSeconds: 3,
  /** Cada cuánto alterna el frame de caminata, en milisegundos. */
  stepMs: 180,
  /** Radio en tiles que un aldeano le saca a la niebla mientras camina. */
  visionRadius: 5,
  /** Tope de tiles que revisa un aldeano buscando adónde explorar. */
  exploreSearchLimit: 3000,
  /**
   * Hasta qué distancia de la cabaña se alejan explorando.
   *
   * Sin este límite se van tan lejos que no llegan a volver antes de que
   * termine la noche. A `speed` tiles por segundo y con noches de
   * `DAY_CYCLE.nightSeconds`, el viaje de vuelta tiene que entrar holgado.
   */
  exploreRange: 45,
  /**
   * Cuánto se aleja un guardia de lo que está cuidando.
   *
   * La ronda no se sortea sobre todo el mapa explorado sino alrededor de la
   * cabaña y de cada área de cultivo; este número es el radio de esa vuelta. Un
   * guardia que se va al otro lado del mapa no está cuidando nada.
   */
  patrolRange: 10,
};

/**
 * Comida. TUNE
 *
 * Con los valores viejos (come 2, la cosecha da 12) un solo tile alimentaba a
 * quince aldeanos y para el día 13 había 23.000 de comida guardada. Ahora un
 * tile rinde unas 3 por día y un aldeano atiende unos 6: cada granjero se
 * banca a sí mismo y a un par más, que es lo que deja mandar a la mitad de
 * guardia. Medido con un bot que juega acelerado (ver CLAUDE.md).
 */
export const FOOD = {
  /** Lo que come cada aldeano al terminar el día. */
  perVillagerPerDay: 8,
};

/**
 * Lo que deja cosechar un tile de trigo maduro: se come y se vende. TUNE
 *
 * La plata es la que limita las torretas: con esto alcanza para una cada uno
 * o dos días con una aldea mediana, no diez de un saque.
 */
export const HARVEST = {
  food: 3,
  money: 2,
};

/** Etapas del tile de cultivo, en el orden en que avanzan. */
export const CROP = {
  none: 0,
  /** Arado y vacío: listo para sembrar. */
  tilled: 1,
  planted: 2,
  growing: 3,
  mature: 4,
} as const;

/** Multiplicadores de velocidad de crecimiento del trigo por vecindad. TUNE */
export const GROWTH = {
  base: 1,
  /** Bonus si hay río dentro de RIVER_RANGE tiles. */
  nearRiver: 1.35,
  riverRange: 3,
  /** Penalización si hay cerro dentro de HILL_RANGE tiles. */
  nearHill: 0.7,
  hillRange: 3,
  /** Segundos que tarda el trigo en pasar de una etapa a la siguiente. TUNE */
  stageSeconds: 30,
};

/** Puente: costo base + costo por tile de ancho de río cruzado. TUNE */
export const BRIDGE_COST = { base: 20, perTile: 10 };

/** Torreta defensiva. TUNE */
export const TURRET = {
  cost: 150,
  rangeTiles: 5,
  /** Daño relativo al de un aldeano. */
  damageMultiplier: 3,
  /** Requiere un aldeano operándola de noche (cuenta como defensor). */
  requiresOperator: true,
  /** Segundos entre disparo y disparo. */
  fireSeconds: 1.5,
  /** Lado del footprint, en tiles. Ver building-turret en el manifest. */
  footprint: 2,
};

/** Combate: el aldeano pega 1.5x lo que pega el enemigo. TUNE */
export const COMBAT = {
  villagerDamageMultiplier: 1.5,
  /** Días de juego que tarda un aldeano herido en curarse del todo. */
  woundedHealDays: 2,
  /** Segundos entre golpe y golpe, para los dos bandos. */
  attackSeconds: 1,
  /** A qué distancia en tiles se alcanza a pegar. Es cuerpo a cuerpo. */
  reachTiles: 1.1,
  /** Desde qué distancia en tiles un guardia sale a interceptar. */
  guardSightTiles: 12,
  /**
   * A qué distancia en tiles un enemigo se cruza con un aldeano y lo pelea.
   *
   * Es corta a propósito: el enemigo va a la cabaña y solo se desvía si se lo
   * encuentra de frente, no si lo ve a lo lejos.
   */
  encounterTiles: 4,
  /** Vida de la cabaña. Si cae, se termina la partida. */
  cabinHp: 200,
  villagerHp: 20,
  enemyHp: 24,
  /** Daño por golpe del enemigo; el aldeano pega esto por el multiplicador. */
  enemyDamage: 4,
  enemySpeed: 1.9,
  /** Cada cuánto un enemigo recalcula el camino, porque su blanco se mueve. */
  repathSeconds: 1.2,
};

/** Hambre: con comida en 0, un aldeano por vez pierde vida lentamente. */
export const HUNGER = {
  /** Segundos entre que un aldeano empieza a morirse de hambre y el siguiente. */
  secondsPerVictim: 60,
};

export type GameMode = 'infinito' | 'anio' | 'relax';
export type Difficulty = 'facil' | 'normal' | 'dificil';

/** Comida inicial de la aldea según dificultad. TUNE */
export const STARTING_FOOD: Record<Difficulty, number> = {
  facil: 300,
  normal: 180,
  dificil: 100,
};

/**
 * Oleadas. TUNE
 *
 * La primera llega en la noche 10, unos 25 minutos de juego: alcanza para
 * armar el campo y un par de torretas. Con la noche 20 de antes, la primera
 * hora no pasaba nada. La última (la 7ª) cae en la noche 28: una partida
 * entera dura alrededor de 70 minutos.
 */
export const WAVES = {
  firstWaveNight: 10,
  /** Multiplicador de frecuencia/tamaño por dificultad. */
  scale: { facil: 0.7, normal: 1, dificil: 1.4 } as Record<Difficulty, number>,
  /** Cada cuántas noches vuelve a haber oleada, después de la primera. */
  everyNights: 3,
  /** Enemigos de la primera oleada. */
  baseSize: 2,
  /** Cuántos se suman por cada oleada que pasa. */
  growthPerWave: 1,
  /**
   * Qué oleada es la última. Sobrevivirla, con la cabaña en pie hasta el
   * amanecer, es ganar la partida. Se cuenta en oleadas y no en noches para que
   * tocar `firstWaveNight` o `everyNights` no deje la victoria en una noche sin
   * oleada.
   */
  finalWave: 7,
  /** La última oleada trae este múltiplo de enemigos, además del jefe. */
  finalWaveScale: 1.3,
};

/**
 * El jefe de la última oleada. Es un enemigo más, con multiplicadores sobre los
 * números de `COMBAT`: no busca pelea distinta, solo aguanta y pega más. TUNE
 *
 * Con 8x de vida y 2.5x de daño volteaba solo la cabaña en veinte segundos si
 * llegaba: la última noche dependía de la suerte de por dónde aparecía.
 */
export const BOSS = {
  hpMultiplier: 6,
  damageMultiplier: 1.5,
  speedMultiplier: 0.7,
  /** Escala del sprite: tiene que leerse de lejos que ese no es uno más. */
  scale: 1.7,
};

/**
 * Duración en segundos reales de cada fase del ciclo día/noche. TUNE
 *
 * La noche no se acorta: los enemigos aparecen a unos 50 tiles y necesitan
 * cerca de medio minuto para llegar a la aldea.
 */
export const DAY_CYCLE = { daySeconds: 90, nightSeconds: 60 };

/**
 * Sonido. Todo se sintetiza en `audio/sound.ts`, no hay archivos. TUNE
 *
 * La música va bastante por debajo de los efectos: está para dar clima, y si
 * compite con el golpe o el cuerno se pierde la información.
 */
export const AUDIO = {
  master: 0.7,
  sfx: 0.9,
  music: 0.22,
  /** Corte de agudos de toda la mezcla. Más alto vuelve el sonido de 8 bits. */
  lowpassHz: 5200,
  /** Largo de la cola de la reverb: es la mitad de lo "místico". */
  reverbSeconds: 3.4,
  /** Segundos del fundido entre la música de día, de noche y de oleada. */
  crossfadeSeconds: 3,
  /**
   * Un sonido a más de esta cantidad de anchos de pantalla del centro de la
   * cámara ya no se oye. Así una pelea lejana no tapa lo que se está mirando.
   */
  hearingScreens: 1.2,
};

export const STARTING_VILLAGERS = 2;
export const STARTING_MONEY = 50;
