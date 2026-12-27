/**
 * Guardado de la partida en el navegador.
 *
 * El mapa no se guarda: sale de la semilla, igual que al empezar. Lo que se
 * guarda es todo lo que el jugador y el tiempo le cambiaron encima (niebla,
 * props limpiados, campos, caminos, cultivos, torretas, gente), y cada sistema
 * sabe armar y leer su parte (`toSave` / `restore`). Acá solo están la forma
 * del archivo y el acceso a `localStorage`.
 *
 * Los trabajos no se guardan: `JobBoard` los deriva del estado de los tiles,
 * así que alcanza con devolverle los campos para que los vuelva a pedir.
 */

import { SAVE, type Difficulty } from '../config';
import type { ColonySave } from '../sim/colony';
import type { EnemySave } from '../sim/enemies';
import type { JobKind } from '../sim/jobs';
import type { KnowledgeSave } from '../sim/knowledge';
import type { SocietySave } from '../sim/social';
import type { VillagerSave } from '../sim/villagers';
import type { RunStats } from '../scenes/EndScene';

export interface SaveData {
  version: number;
  /** `Date.now()` del guardado, para mostrar hace cuánto en el título. */
  savedAt: number;
  seed: string;
  difficulty: Difficulty;
  colony: ColonySave;
  cabinHp: number;
  stats: RunStats;
  /** Niebla levantada, en tramos alternados (ver `encodeRuns`). */
  revealed: number[];
  /** Tiles que tenían prop al generarse el mapa y ya no lo tienen. */
  clearedProps: number[];
  fields: number[][];
  /** Trazos de camino en el orden en que se hicieron: borrar saca el más nuevo. */
  roads: number[][];
  /** Ternas planas: tile, etapa, décimas de segundo en la etapa. */
  crops: number[];
  /** Origen y puesto de cada torreta. */
  turrets: Array<[number, number]>;
  villagers: VillagerSave[];
  chosenGuards: number | null;
  /** Próximo `id` de aldeano: no se reusan, ni los de los muertos. */
  nextVillagerId: number;
  /** Vida de los aldeanos, o null si el experimento estaba apagado. */
  social: SocietySave | null;
  /** Lo que aprendió la aldea. Falta en partidas viejas: arrancan sin nada aprendido. */
  knowledge?: KnowledgeSave;
  /** El máximo de gente que tuvo la aldea: de ahí salen los adornos. Falta en partidas viejas. */
  peakPopulation?: number;
  priorities: Record<JobKind, number>;
  enemies: EnemySave[];
  lastWave: number;
  camera: { x: number; y: number; zoom: number };
}

/** Guarda la partida. Devuelve false si el navegador no dejó (sin espacio, modo privado). */
export function writeSave(data: SaveData): boolean {
  try {
    localStorage.setItem(SAVE.key, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

/**
 * La partida guardada, o null si no hay o es de otra versión. Una partida de
 * otra versión se descarta entera: cargarla a medias deja un mundo roto que
 * cuesta más entender que empezar de nuevo.
 */
export function readSave(): SaveData | null {
  try {
    const raw = localStorage.getItem(SAVE.key);
    if (!raw) return null;
    const data = JSON.parse(raw) as SaveData;
    return data.version === SAVE.version ? data : null;
  } catch {
    return null;
  }
}

export function clearSave(): void {
  try {
    localStorage.removeItem(SAVE.key);
  } catch {
    // Sin acceso al almacenamiento no hay nada que borrar.
  }
}

/**
 * Comprime un mapa de ceros y unos en largos de tramo, empezando por ceros.
 * La niebla levantada es una mancha alrededor de la aldea: son unos pocos
 * cientos de tramos contra cien mil tiles.
 */
export function encodeRuns(bits: Uint8Array): number[] {
  const runs: number[] = [];
  let current = 0;
  let length = 0;
  for (const bit of bits) {
    const value = bit ? 1 : 0;
    if (value === current) {
      length++;
      continue;
    }
    runs.push(length);
    current = value;
    length = 1;
  }
  runs.push(length);
  return runs;
}

/** Recorre los tiles en uno de un mapa guardado con `encodeRuns`. */
export function forEachSetRun(runs: number[], fn: (index: number) => void): void {
  let index = 0;
  runs.forEach((length, i) => {
    if (i % 2 === 1) for (let k = 0; k < length; k++) fn(index + k);
    index += length;
  });
}
