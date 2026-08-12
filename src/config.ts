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

/** Aldeanos necesarios por tile de área de cultivo. */
export const VILLAGERS_PER_TILE = 2;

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
  stageSeconds: 20,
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
};

/** Combate: el aldeano pega 1.5x lo que pega el enemigo. */
export const COMBAT = {
  villagerDamageMultiplier: 1.5,
  /** Días de juego que tarda un aldeano herido en curarse del todo. */
  woundedHealDays: 2,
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

/** Oleadas. La primera tarda ~20 noches para dar aire a la fase de crecimiento. TUNE */
export const WAVES = {
  firstWaveNight: 20,
  /** Multiplicador de frecuencia/tamaño por dificultad. */
  scale: { facil: 0.7, normal: 1, dificil: 1.4 } as Record<Difficulty, number>,
};

/** Duración en segundos reales de cada fase del ciclo día/noche. TUNE */
export const DAY_CYCLE = { daySeconds: 120, nightSeconds: 60 };

export const STARTING_VILLAGERS = 2;
export const STARTING_MONEY = 50;
