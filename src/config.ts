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

/** Campos de cultivo que el jugador marca sobre la grilla. TUNE */
export const AREA = {
  /** Tope de tiles por campo: lo que pasa de esto no hay aldea que lo trabaje. */
  maxTiles: 900,
};

/** Caminos que traza el jugador. TUNE */
export const ROAD = {
  /** Tope de tiles por trazo; más largo se arma con varios. */
  maxTiles: 200,
  /** Lo que gasta de la despensa cada tile nuevo. Pasar por camino ya hecho no cuesta. */
  foodPerTile: 1,
};

/**
 * Prioridad de arranque de cada trabajo: 1 es lo primero, 3 lo que hacen si
 * no hay otra cosa. El jugador la cambia en el panel de prioridades. Así
 * arrancada se comporta casi como antes del panel: cosechar primero (la comida
 * es la vida), después limpiar y arar, y al final sembrar.
 */
export const JOB_PRIORITY = { clear: 2, till: 2, plant: 3, harvest: 1 } as const;

/** Aldeanos. TUNE */
export const VILLAGER = {
  /** Velocidad al caminar, en tiles por segundo. */
  speed: 2.4,
  /** Multiplicador de velocidad sobre camino: es lo que justifica trazarlos. */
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
  /** Semilla: lo que sale de la despensa al sembrar un tile. */
  seedPerTile: 1,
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

/**
 * Estado de la despensa, en días de comida. TUNE
 *
 * Se mide como (guardado + lo cosechado en el último día) / lo que come la
 * aldea por día. Por debajo de `lowDays` es poco; desde `fullDays`, y si
 * además se cosecha al menos lo que se come, la despensa está llena.
 */
export const FOOD_STATUS = {
  lowDays: 2,
  fullDays: 5,
};

/**
 * Gente que llega sola cuando la despensa está llena. TUNE
 *
 * Uno por amanecer como mucho, y la despensa paga su llegada: así la comida
 * que sobra se convierte en aldea en vez de acumularse, y el estado vuelve a
 * bajar solo si se crece más rápido de lo que se cosecha.
 */
export const ARRIVAL = {
  foodCost: 40,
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
  /**
   * Vida. Con alguien adentro le gana a uno o dos enemigos; tres juntos la
   * dejan temblando y cuatro la voltean. Al amanecer la arreglan. TUNE
   */
  hp: 80,
  /**
   * Desde qué distancia de su centro la ve un enemigo y va a voltearla, en
   * tiles. Es corta, como con los aldeanos: atacan la que tienen en el camino, no
   * salen a buscarlas. Con 3 pasaban de largo con la torreta ya tirándoles. TUNE
   */
  sightTiles: 4,
};

/**
 * Descanso de los guardias. TUNE
 *
 * El que hizo la guardia de noche se pasa el día siguiente en la cabaña: no
 * trabaja el campo. Es lo que hace que la guardia cueste algo y que haya que
 * rotarla. Adentro se cura de a poco; `healDays` es cuánto tarda en volver a
 * estar entero alguien que llegó con la vida en cero (sin caer herido).
 */
export const REST = {
  healDays: 1,
};

/**
 * Hondas: con esa mejora, los guardias tiran piedras mientras se acercan. TUNE
 *
 * Una piedra vale medio golpe. En lo que tardan en juntarse tiran una o dos, así
 * que entre tres se ahorran un golpe largo: no reemplaza al cuerpo a cuerpo.
 */
export const SLING = {
  rangeTiles: 4.5,
  seconds: 1.5,
  /** Daño respecto del golpe del enemigo (`COMBAT.enemyDamage`). */
  damage: 0.75,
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
  /** Hasta cuánto se corre cada enemigo del centro del tile, en tiles, para no taparse. */
  crowdOffset: 0.25,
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
  /**
   * Con la guardia en escuadras, 24 dejaba la partida entera sin un rasguño.
   * Ojo al subirla, que hay un precipicio: con 36 el bot gana apretado y con 44
   * pierde en la segunda invasión.
   */
  enemyHp: 30,
  /** Daño por golpe del enemigo; el aldeano pega esto por el multiplicador. */
  enemyDamage: 4,
  enemySpeed: 1.9,
  /** Cada cuánto un enemigo recalcula el camino, porque su blanco se mueve. */
  repathSeconds: 1.2,
};

/**
 * Cómo pelea la guardia: en escuadras y no de a uno. Ver `sim/squads.ts`. TUNE
 *
 * Uno contra uno el guardia gana casi sin vida; entre tres lo bajan en dos
 * golpes.
 */
export const SQUAD = {
  /** Cuántos van juntos a un mismo enemigo, y cuántos al jefe. */
  size: 3,
  bossSize: 6,
  /** Cada cuánto se reparten de nuevo. */
  thinkSeconds: 0.5,
  /** A qué distancia de la cabaña tiene que estar un enemigo para salirle. */
  alertTiles: 12,
  /** A qué distancia del medio de la cabaña esperan la invasión. */
  rallyTiles: 4,
  /** Cuánto puede adelantarse uno a su escuadra antes de esperarla. */
  spreadTiles: 2.5,
  /** Con el enemigo más cerca que esto ya no se espera a nadie. */
  holdTiles: 4,
  /** Cuánto más lejos sigue yendo al mismo enemigo antes que cambiar por otro. */
  loyaltyTiles: 3,
  /** Tope de segundos que una escuadra espera a los suyos en un punto de ronda. */
  patrolSeconds: 25,
  /**
   * Con esta parte de la vida o menos se retira a la cabaña a curarse: es a un
   * golpe de caer. Más alto parece prudente y es peor: con 0.4 media guardia se
   * pasaba la noche adentro mientras volteaban la cabaña.
   */
  retreatHealth: 0.2,
  /** Vuelve a salir esa misma noche al llegar a esta. */
  returnHealth: 0.5,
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
 * Invasiones. TUNE
 *
 * El tamaño sale de la aldea: la mitad de la población menos uno. Si da menos
 * de `minSize`, esa noche no viene nadie. Así el jugador ve que crecer atrae
 * enemigos: el que compra mucha gente al principio los tiene enseguida, y el
 * que crece despacio tiene tiempo de armarse.
 *
 * No todas las noches son de riesgo: el calendario alterna tramos de riesgo y
 * de calma sorteados con la semilla (`riskRuns` y `calmRuns`, en noches),
 * así puede haber dos o tres invasiones seguidas y después un respiro. La
 * noche anterior a la última es siempre de calma.
 *
 * Ganar es aguantar hasta el amanecer de la noche `finalNight`, la del jefe:
 * una partida entera dura alrededor de 70 minutos.
 */
export const WAVES = {
  villagersPerEnemy: 2,
  discount: 1,
  minSize: 2,
  /** Multiplicador del tamaño por dificultad. En fácil hace falta más gente para atraerlos. */
  scale: { facil: 0.7, normal: 1, dificil: 1.4 } as Record<Difficulty, number>,
  riskRuns: [1, 1, 2, 2, 3],
  calmRuns: [1, 1, 2],
  finalNight: 28,
  /**
   * Cuánto varía, en tiles, la distancia de la que sale cada uno. Es lo que los
   * separa en el tiempo: viniendo todos derecho y de la misma distancia llegaban
   * a la vez, y la cabaña caía antes de que la guardia diera abasto.
   */
  spawnDepth: 25,
  /** La última noche trae este múltiplo de enemigos, además del jefe, y nunca menos de `finalMin`. */
  finalWaveScale: 1.3,
  finalMin: 4,
};

/**
 * Segunda chance. Si la aldea se queda sin nadie y no alcanza la plata para
 * comprar un aldeano, al rato se muda alguien solo. Hace todo al doble (camina,
 * trabaja, pelea y se cura) y trae algo de comida, para no morirse de hambre
 * antes de la primera cosecha. Pasa cada vez que la aldea quede vacía. TUNE
 */
export const RESCUE = {
  delaySeconds: 4,
  pace: 2,
  food: 24,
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
  /**
   * Cuántos tiles más lejos sale. Llega detrás de su tropa y con parte de la
   * noche por delante; si sale del fondo de `WAVES.spawnDepth`, amanece antes.
   */
  spawnDepth: 12,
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
 * Interfaz. La barra casi no tiene texto y las palabras están en los carteles,
 * así que la demora es un equilibrio: menos de un segundo molesta al que pasa
 * de largo, y más hace creer que no hay ayuda. Con un cartel abierto, pasar al
 * de al lado no espera. TUNE
 */
export const HUD = {
  tooltipDelayMs: 1000,
  /** Cuánto después de cerrarse un cartel el siguiente todavía sale al toque. */
  tooltipWarmMs: 300,
  /** Cuánto queda la ayuda de cada modo arriba de la barra. */
  hintMs: 5000,
  /** La primera de la partida queda más: es la que enseña a mover el mapa. */
  firstHintMs: 12000,
};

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

/**
 * Guardado en el navegador. Una sola partida por navegador, en localStorage.
 * Si cambia la forma de lo que se guarda, subir `version`: las partidas viejas
 * se descartan en vez de cargarse a medias.
 */
export const SAVE = {
  key: 'colonia.partida',
  version: 2,
};

/**
 * Vida de los aldeanos (ver `PLAN-VIDA-ALDEANOS.md`). TUNE
 *
 * Es un experimento: nada de esto cambia la simulación. Los números solo
 * deciden qué historias salen y cada cuánto se ven. `enabled` en false apaga
 * todo, y así se puede comparar una partida con y sin.
 */
export const SOCIAL = {
  enabled: true,
  /** Recuerdos por aldeano: se quedan los de más peso. */
  maxMemories: 12,
  /** Un recuerdo de peso hasta `smallWeight` se olvida pasados estos días. */
  forgetDays: 6,
  smallWeight: 3,
  /** Cuánto pesa en el ánimo un recuerdo de ayer comparado con uno de hoy. */
  moodDecay: 0.75,
  /** Ánimo que suma cada amigo vivo (hasta `moodFriendsCap` amigos), y la pareja. */
  moodPerFriend: 4,
  moodFriendsCap: 3,
  moodPartner: 10,
  /** Un cambio de ánimo de un día para el otro desde este tamaño se nota (globito). */
  moodSwing: 25,
  /** Umbrales de la relación, de -100 a 100. */
  friendAt: 40,
  rivalAt: -35,
  peaceAt: -15,
  /**
   * Afinidad de cada par, que se tira al conocerse: multiplica lo bueno que
   * viven juntos. Por debajo de cero son incompatibles, pero eso solo pesa
   * con la comida corta: ahí compartir la ronda o el campo los aleja. Con la
   * despensa bien, dos incompatibles simplemente no se hacen amigos.
   */
  affinityMin: -1,
  affinityMax: 1.5,
  /** Hace falta este puntaje y estos días seguidos así para poder juntarse. */
  coupleAt: 75,
  coupleDays: 3,
  coupleChance: 0.35,
  /** Una pareja de estos días, con la despensa llena, puede esperar un hijo. */
  childAfterDays: 4,
  childChance: 0.25,
  /**
   * Días que pasan hasta que el hijo ya es grande y se suma a la aldea. Es gente
   * de más, aparte de la que llega con la despensa llena. TUNE
   */
  childGrowDays: 2,
  childrenMax: 3,
  /** Con cuánta relación arranca un hijo con sus padres y hermanos. */
  kinScore: 60,
  /**
   * Tristeza por una muerte: con qué chance le pega a cada uno y cuántos días le
   * dura. Hoy solo se ve; a futuro va a cambiar cómo trabajan (`Society.isSad`).
   */
  grief: {
    friend: { chance: 0.45, days: 3 },
    family: { chance: 0.9, days: 6 },
  },
  /**
   * Cuánto mueve la relación cada cosa vivida juntos. Lo bueno se multiplica
   * por la afinidad del par y por `food.bond`: con los mismos días vividos,
   * unos se hacen amigos y otros, si la comida no alcanza, no se soportan.
   */
  gain: {
    guardia: 4,
    pelea: 6,
    campo: 2,
    gratitud: 12,
    culpa: -14,
    hambre: -10,
    discusion: -6,
  },
  /**
   * La despensa marca el clima de la aldea. Con poca comida lo compartido une
   * menos, aparecen roces y peleas por las raciones, y de ahí salen las
   * rivalidades. Con la despensa llena se llevan mejor, los rivales se van
   * ablandando y andan contentos, aunque igual les pasen cosas.
   */
  food: {
    /** Multiplica lo bueno que vivieron juntos ese día (la ronda, el campo, la pelea). */
    bond: { hambre: 0.25, poco: 0.6, bien: 1, lleno: 1.4 },
    /** Chance por par de que los que compartieron el día terminen con un roce. */
    friction: { hambre: 0.3, poco: 0.12, bien: 0, lleno: 0 },
    frictionLoss: -8,
    /** Chance de una pelea por la comida en el amanecer, entre dos de la aldea. */
    quarrel: { hambre: 1, poco: 0.4, bien: 0, lleno: 0 },
    /** Multiplica la chance de que dos rivales discutan. */
    argue: { hambre: 1.6, poco: 1.3, bien: 1, lleno: 0.3 },
    /**
     * Cuánto se acerca a cero por día una relación mala: unos puntos fijos más
     * una parte de lo que falta, así un rencor grande también se pasa.
     */
    mend: { hambre: 0, poco: 0, bien: 1, lleno: 3 },
    mendShare: { hambre: 0, poco: 0, bien: 0.02, lleno: 0.08 },
    /** Ánimo de todos según la despensa, aparte de los recuerdos. */
    mood: { hambre: -10, poco: -6, bien: 0, lleno: 10 },
  },
  /** Cuando alguien cae herido, chance de que culpe al que tenía cerca en vez de agradecerle. */
  blameChance: 0.3,
  /** Dos que no se soportan y coincidieron en el día: chance de que discutan. */
  argueChance: 0.5,
  /** Como mucho un comentario sobre lo que hace el jugador cada tantos días. */
  commentCooldownDays: 1,
  /** Como mucho un globito cada tantos segundos en toda la aldea. */
  bubbleSeconds: 40,
  bubbleShowSeconds: 3,
  /** Entradas que guarda el registro de la aldea. */
  logSize: 60,
};

/** Las tres cosas en las que la aldea puede mejorar. */
export type Branch = 'tierra' | 'guardia' | 'monte';

/** En qué se le va el tiempo a un aldeano, de lo que enseña algo. */
export type Activity = 'sembrar' | 'cosechar' | 'rondar' | 'operar' | 'pelear' | 'limpiar' | 'explorar';

/** Lo que una mejora puede cambiar. Cada una es un multiplicador que arranca en 1. */
export type BonusKey =
  | 'sowSpeed'
  | 'harvestSpeed'
  | 'growth'
  | 'harvestFood'
  | 'harvestMoney'
  | 'appetite'
  | 'guardDamage'
  | 'turretDamage'
  | 'turretRange'
  | 'villagerHp'
  | 'woundedDays'
  | 'clearSpeed'
  | 'vision'
  | 'propMoney'
  | 'walkSpeed'
  | 'cabinHp'
  | 'turretCost';

export type SkillId =
  | 'surcos'
  | 'hoz'
  | 'semilla'
  | 'trilla'
  | 'feria'
  | 'olla'
  | 'filo'
  | 'virotes'
  | 'escudos'
  | 'mira'
  | 'vendas'
  | 'hondas'
  | 'hachas'
  | 'baqueanos'
  | 'lena'
  | 'paso'
  | 'vigas'
  | 'piedra';

/** Una mejora. Agregar otra es sumar una fila en `KNOWLEDGE.skills` (y su `SkillId`). */
export interface Skill {
  id: SkillId;
  /** Cómo se llama en el libro. */
  name: string;
  branch: Branch;
  /** Escalón dentro de la rama, desde 0. */
  step: number;
  /** Lo que se dice al descubrirlo: "le encontró la vuelta a …". */
  craft: string;
  /** Qué cambia, en palabras y sin números. */
  text: string;
  effect: Partial<Record<BonusKey, number>>;
  /** Qué hace la gente que descubre esto. Vacío: no hay costumbre que lo incline. */
  habits: readonly Activity[];
  /** No la eligen solos si la aldea no tiene ninguna torreta. */
  needsTurret?: boolean;
}

/**
 * Lo que la aldea aprende sola (ver `PLAN-SABERES.md` y `sim/knowledge.ts`). TUNE
 *
 * Se gana lo mismo por día tenga la aldea dos personas o cuarenta: si crecer
 * diera mejoras, y las mejoras hicieran crecer, la partida se decidiría en la
 * primera semana. Los tres escalones de las tres ramas suman 33 puntos y una
 * partida da unos 27: no se llega a todo, a propósito.
 */
export const KNOWLEDGE = {
  enabled: true,
  pointsPerDay: 1,
  /** Lo que cuesta cada escalón, igual en las tres ramas. */
  stepCost: [2.5, 3.5, 5],
  /** Con esta parte del escalón hecha se avisa que alguien anda en algo: es el momento de elegir. */
  hintAt: 0.75,
  /**
   * A qué rama enseña cada cosa, y cuánto vale un segundo. Pelear enseña el
   * doble. El monte, el triple: se limpia una vez y se cosecha siempre, y sin
   * eso se llevaba el 5 % del tiempo y no aprendía nada hasta el final.
   */
  activities: {
    sembrar: { branch: 'tierra', weight: 1 },
    cosechar: { branch: 'tierra', weight: 1 },
    rondar: { branch: 'guardia', weight: 1 },
    operar: { branch: 'guardia', weight: 1 },
    pelear: { branch: 'guardia', weight: 2 },
    limpiar: { branch: 'monte', weight: 3 },
    explorar: { branch: 'monte', weight: 3 },
  } as Record<Activity, { branch: Branch; weight: number }>,
  /**
   * Las mejoras. En cada escalón se toma una y la otra queda cerrada por esa
   * partida. Las que aceleran son velocidades: el tiempo se divide por ellas.
   *
   * Ojo con el daño: los golpes son enteros. Un enemigo de 30 de vida cae en 5
   * golpes de 6, y con 15 % más seguirían siendo 5. Con 25 % son 4 (y la torreta
   * pasa de 3 tiros a 2). Si se toca `COMBAT.enemyHp`, rehacer esta cuenta.
   */
  skills: [
    {
      id: 'surcos', name: 'Surcos derechos', branch: 'tierra', step: 0, craft: 'los surcos', text: 'aran y siembran más rápido',
      effect: { sowSpeed: 1.25 }, habits: ['sembrar'],
    },
    {
      id: 'hoz', name: 'Hoz afilada', branch: 'tierra', step: 0, craft: 'la hoz', text: 'cosechan más rápido',
      effect: { harvestSpeed: 1.3 }, habits: ['cosechar'],
    },
    {
      id: 'semilla', name: 'Semilla elegida', branch: 'tierra', step: 1, craft: 'la semilla', text: 'el trigo crece antes',
      effect: { growth: 1.15 }, habits: ['sembrar'],
    },
    {
      id: 'trilla', name: 'Buena trilla', branch: 'tierra', step: 1, craft: 'la trilla', text: 'cada cosecha rinde más comida',
      effect: { harvestFood: 1.2 }, habits: ['cosechar'],
    },
    {
      id: 'feria', name: 'Día de feria', branch: 'tierra', step: 2, craft: 'la feria', text: 'la cosecha se vende mejor',
      effect: { harvestMoney: 1.25 }, habits: [],
    },
    {
      id: 'olla', name: 'Olla común', branch: 'tierra', step: 2, craft: 'la olla común', text: 'la comida alcanza para más',
      effect: { appetite: 0.85 }, habits: [],
    },
    {
      id: 'filo', name: 'Buen filo', branch: 'guardia', step: 0, craft: 'el filo', text: 'los guardias pegan más fuerte',
      effect: { guardDamage: 1.25 }, habits: ['rondar', 'pelear'],
    },
    {
      id: 'virotes', name: 'Virotes de hierro', branch: 'guardia', step: 0, craft: 'los virotes', text: 'las torretas pegan más fuerte',
      effect: { turretDamage: 1.25 }, habits: ['operar'], needsTurret: true,
    },
    {
      id: 'escudos', name: 'Escudos', branch: 'guardia', step: 1, craft: 'los escudos', text: 'aguantan más golpes',
      effect: { villagerHp: 1.2 }, habits: ['rondar', 'pelear'],
    },
    {
      id: 'mira', name: 'Mira larga', branch: 'guardia', step: 1, craft: 'la mira', text: 'las torretas llegan más lejos',
      effect: { turretRange: 1.2 }, habits: ['operar'], needsTurret: true,
    },
    {
      id: 'vendas', name: 'Vendas', branch: 'guardia', step: 2, craft: 'las vendas', text: 'los heridos se curan antes',
      effect: { woundedDays: 0.5 }, habits: ['pelear'],
    },
    // La única que no cambia un número: ver `SLING`.
    {
      id: 'hondas', name: 'Hondas', branch: 'guardia', step: 2, craft: 'las hondas',
      text: 'los guardias tiran piedras antes de chocar',
      effect: {}, habits: ['operar'],
    },
    {
      id: 'hachas', name: 'Buenas hachas', branch: 'monte', step: 0, craft: 'las hachas', text: 'limpian el terreno más rápido',
      effect: { clearSpeed: 1.3 }, habits: ['limpiar'],
    },
    {
      id: 'baqueanos', name: 'Baqueanos', branch: 'monte', step: 0, craft: 'las sendas', text: 'ven más lejos en la niebla',
      effect: { vision: 1.4 }, habits: ['explorar'],
    },
    {
      id: 'lena', name: 'Leña vendida', branch: 'monte', step: 1, craft: 'la leña', text: 'árboles y piedras se venden mejor',
      effect: { propMoney: 1.25 }, habits: ['limpiar'],
    },
    {
      id: 'paso', name: 'Buen paso', branch: 'monte', step: 1, craft: 'las botas', text: 'todos caminan más rápido',
      effect: { walkSpeed: 1.1 }, habits: ['explorar'],
    },
    {
      id: 'vigas', name: 'Vigas nuevas', branch: 'monte', step: 2, craft: 'las vigas', text: 'la cabaña aguanta más',
      effect: { cabinHp: 1.25 }, habits: [],
    },
    {
      id: 'piedra', name: 'Piedra labrada', branch: 'monte', step: 2, craft: 'la piedra', text: 'las torretas cuestan menos',
      effect: { turretCost: 0.8 }, habits: [], needsTurret: true,
    },
  ] as readonly Skill[],
};

/**
 * Detalles sueltos que aparecen al crecer la aldea (`render/decor.ts`). No hacen
 * nada ni frenan a nadie. TUNE
 */
export const DECOR = {
  /**
   * Con cuánta gente se llega a cada nivel. Cuenta el máximo que hubo, no la de
   * ahora: si muere gente, lo que ya estaba queda.
   */
  steps: [4, 7, 11, 16, 22, 29, 37, 46],
  /** Cada campo y cada torreta lleva uno de cada tantos detalles: entre dos los tienen todos. */
  spread: 2,
  /** Un detalle cada tantos tiles de camino. */
  roadEvery: 8,
  /** Topes en toda la aldea, para que el mapa no se llene. */
  max: { campo: 14, camino: 16, torre: 14 },
  /** Nivel en que se suma cada adorno: flores y banderines; paño y banderín. */
  cabinLayers: [3, 6],
  turretLayers: [3, 6],
  /** Nivel en que llega cada gallina, y cuánto se alejan de la cabaña, en tiles. */
  hens: [2, 4, 6],
  henRange: 4,
  /** Tiles por segundo. */
  henSpeed: 0.8,
};

/** Nombres de los aldeanos, con su género para conjugar "herido" o "herida". */
export const VILLAGER_NAMES: ReadonlyArray<{ name: string; g: 'f' | 'm' }> = [
  { name: 'Tomasa', g: 'f' }, { name: 'Ciro', g: 'm' }, { name: 'Ana', g: 'f' }, { name: 'Bruno', g: 'm' },
  { name: 'Elvira', g: 'f' }, { name: 'Anselmo', g: 'm' }, { name: 'Rosario', g: 'f' }, { name: 'Fermín', g: 'm' },
  { name: 'Juana', g: 'f' }, { name: 'Eusebio', g: 'm' }, { name: 'Dolores', g: 'f' }, { name: 'Ramiro', g: 'm' },
  { name: 'Inés', g: 'f' }, { name: 'Teodoro', g: 'm' }, { name: 'Clara', g: 'f' }, { name: 'Baltasar', g: 'm' },
  { name: 'Josefa', g: 'f' }, { name: 'Lisandro', g: 'm' }, { name: 'Amalia', g: 'f' }, { name: 'Benito', g: 'm' },
  { name: 'Pilar', g: 'f' }, { name: 'Crisanto', g: 'm' }, { name: 'Remedios', g: 'f' }, { name: 'Gregorio', g: 'm' },
  { name: 'Luisa', g: 'f' }, { name: 'Nicanor', g: 'm' }, { name: 'Mercedes', g: 'f' }, { name: 'Aurelio', g: 'm' },
  { name: 'Catalina', g: 'f' }, { name: 'Simón', g: 'm' }, { name: 'Felisa', g: 'f' }, { name: 'Damián', g: 'm' },
  { name: 'Herminia', g: 'f' }, { name: 'Ulises', g: 'm' }, { name: 'Paulina', g: 'f' }, { name: 'Evaristo', g: 'm' },
  { name: 'Consuelo', g: 'f' }, { name: 'Hilario', g: 'm' }, { name: 'Delfina', g: 'f' }, { name: 'Leandro', g: 'm' },
  { name: 'Aurora', g: 'f' }, { name: 'Matías', g: 'm' }, { name: 'Celestina', g: 'f' }, { name: 'Prudencio', g: 'm' },
  { name: 'Eulalia', g: 'f' }, { name: 'Ignacio', g: 'm' }, { name: 'Rufina', g: 'f' }, { name: 'Bartolo', g: 'm' },
  { name: 'Natalia', g: 'f' }, { name: 'Severino', g: 'm' }, { name: 'Engracia', g: 'f' }, { name: 'Melchor', g: 'm' },
  { name: 'Victoria', g: 'f' }, { name: 'Abundio', g: 'm' }, { name: 'Socorro', g: 'f' }, { name: 'Faustino', g: 'm' },
  { name: 'Lucía', g: 'f' }, { name: 'Gaspar', g: 'm' }, { name: 'Brígida', g: 'f' }, { name: 'Casimiro', g: 'm' },
  { name: 'Olga', g: 'f' }, { name: 'Ruperto', g: 'm' }, { name: 'Trinidad', g: 'f' }, { name: 'Valentín', g: 'm' },
  { name: 'Úrsula', g: 'f' }, { name: 'Zenón', g: 'm' }, { name: 'Genoveva', g: 'f' }, { name: 'Marcial', g: 'm' },
  { name: 'Petrona', g: 'f' }, { name: 'Indalecio', g: 'm' }, { name: 'Leonor', g: 'f' }, { name: 'Onofre', g: 'm' },
  { name: 'Graciela', g: 'f' }, { name: 'Celedonio', g: 'm' }, { name: 'Carmela', g: 'f' }, { name: 'Wenceslao', g: 'm' },
];

/**
 * Lo que dicen los aldeanos de una decisión del jugador. `good` con buen
 * ánimo, `bad` con malo. Son solo las decisiones grandes, nunca cada click.
 */
export const COMMENTS: Record<string, { good: string[]; bad: string[] }> = {
  torreta: {
    good: ['Ahora sí dormimos tranquilos.', 'Linda torre. Que vengan.'],
    bad: ['Otra torre, ¿y quién la cuida?', 'La piedra no come, nosotros sí.'],
  },
  campoNuevo: {
    good: ['Más tierra, más pan.', 'Ese campo pinta bien.'],
    bad: ['¿Y quién va a arar todo eso?', 'Más surcos para la misma espalda.'],
  },
  campoBorrado: {
    good: ['Bueno, ya habrá otra cosecha.'],
    bad: ['¡Con todo el trigo adentro!', 'Tanto trabajo para nada.'],
  },
  guardiaSube: {
    good: ['Más antorchas esta noche, mejor.', 'Que no nos agarren solos.'],
    bad: ['Otra noche sin dormir...', 'Mañana no hay quien levante una azada.'],
  },
  guardiaBaja: {
    good: ['Menos ronda, más sueño.'],
    bad: ['¿Tan pocos, con lo que viene?', 'Esta noche no la cuento.'],
  },
  llegada: {
    good: ['¡Una cara nueva!', 'Uno más a la mesa, bienvenido sea.'],
    bad: ['Otra boca más...', 'A ver cuánto aguanta.'],
  },
};
