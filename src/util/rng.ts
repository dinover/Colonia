/** PRNG determinístico + ruido de valor, para que una semilla reproduzca el mismo mapa. */

/** Hashea un string de semilla a un entero de 32 bits. */
export function hashSeed(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/** mulberry32: chico, rápido y suficientemente bueno para generación de mapa. */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * El mismo mulberry32, pero con el estado a la vista para poder guardarlo:
 * la vida de los aldeanos tira dados durante toda la partida, y al cargar
 * tiene que seguir la misma secuencia y no empezar otra.
 */
export class Rng {
  state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** En [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  chance(probability: number): boolean {
    return this.next() < probability;
  }

  pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.next() * list.length)];
  }
}

/** Genera una semilla legible y compartible, tipo "8F3K-2QD9". */
export function randomSeedString(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 8; i++) {
    if (i === 4) out += '-';
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

/**
 * Ruido de valor 2D con interpolación suave. No es Perlin, pero para biomas en
 * grilla el resultado es indistinguible y no necesita tabla de gradientes.
 */
export class ValueNoise {
  private readonly seed: number;

  constructor(seed: number) {
    this.seed = seed >>> 0;
  }

  /** Ruido determinístico en el punto entero (x, y), en [0, 1). */
  private hash(x: number, y: number): number {
    let h = this.seed;
    h ^= Math.imul(x | 0, 0x27d4eb2d);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h ^= Math.imul(y | 0, 0x165667b1);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  /** Ruido interpolado en coordenadas continuas, en [0, 1]. */
  at(x: number, y: number): number {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const tx = smoothstep(x - xi);
    const ty = smoothstep(y - yi);

    const a = this.hash(xi, yi);
    const b = this.hash(xi + 1, yi);
    const c = this.hash(xi, yi + 1);
    const d = this.hash(xi + 1, yi + 1);

    const top = a + (b - a) * tx;
    const bottom = c + (d - c) * tx;
    return top + (bottom - top) * ty;
  }

  /**
   * Ruido fractal: suma octavas de frecuencia creciente y amplitud decreciente.
   * `scale` es el tamaño (en tiles) de la feature más grande.
   */
  fbm(x: number, y: number, octaves = 4, scale = 48): number {
    let value = 0;
    let amplitude = 1;
    let total = 0;
    let frequency = 1 / scale;

    for (let i = 0; i < octaves; i++) {
      value += this.at(x * frequency, y * frequency) * amplitude;
      total += amplitude;
      amplitude *= 0.5;
      frequency *= 2;
    }
    return value / total;
  }
}
