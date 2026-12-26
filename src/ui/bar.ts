/**
 * Piezas de la barra de la aldea: el cuerpo de madera, el cielo y el reparto de
 * los lugares a lo ancho.
 *
 * Las medidas están en píxeles de textura, como las del arte; `T` las pasa a
 * píxeles de pantalla. Todas las piezas de la barra tienen la misma forma, el
 * dibujo arriba y el número abajo, y por eso comparten estos renglones.
 */

import Phaser from 'phaser';
import { UI_PIXEL } from './kit';

/** Píxeles de textura a píxeles de pantalla. */
export const T = (texels: number) => texels * UI_PIXEL;

/**
 * El arte mide 60 de alto y quedaba apretado: los números tocaban el dibujo y el
 * borde. Se repiten filas lisas (la fila y cuántas veces de más), que en la
 * madera no se notan y a la soga le agregan vueltas de la trenza.
 */
const TALLER = {
  'ui-barra': [[12, 3], [40, 2], [43, 2], [48, 2]],
  // La trenza se repite cada tres filas: se copian tres vueltas enteras.
  'ui-poste': [[43, 9]],
} as const;
const HEIGHT = 69;

export const BAR = {
  height: T(HEIGHT),
  /** Centro de los dibujos y de los botones. */
  iconY: T(27),
  /** Centro de cada una de las dos tablas, para lo que va de a dos en vertical. */
  planks: [T(15), T(36)],
  /** Arriba de los números. */
  numberY: T(52),
  /** Más ancha que esto las piezas quedan perdidas: se centra. */
  maxWidth: 960,
};

/** La hoja `key` con las filas de más. Se arma una vez y queda. */
export function tallTexture(scene: Phaser.Scene, key: keyof typeof TALLER): string {
  const tall = `${key}-alta`;
  if (scene.textures.exists(tall)) return tall;
  const source = scene.textures.get(key).getSourceImage() as HTMLImageElement;
  const { width } = source;
  const canvas = scene.textures.createCanvas(tall, width, HEIGHT)!;
  const ctx = canvas.getContext();
  let from = 0;
  let y = 0;
  const copy = (row: number, rows: number) => {
    ctx.drawImage(source, 0, row, width, rows, 0, y, width, rows);
    y += rows;
  };
  for (const [row, extra] of TALLER[key]) {
    copy(from, row + 1 - from);
    if (key === 'ui-poste') copy(row + 1 - extra, extra);
    else for (let i = 0; i < extra; i++) copy(row, 1);
    from = row + 1;
  }
  copy(from, source.height - from);
  canvas.refresh();
  return tall;
}

/** Punta izquierda, medio que se repite y punta derecha de `ui-barra`. */
const CAP = 16;
const MIDDLE = 32;

/**
 * El cuerpo de la barra. Se arma en un canvas al ancho justo en vez de estirar:
 * las vetas y los clavos del medio se repiten, y la última copia se corta donde
 * toque.
 */
export class BarBody extends Phaser.GameObjects.Image {
  private texels = 0;

  constructor(scene: Phaser.Scene, private readonly id: string) {
    super(scene, 0, 0, 'ui-barra');
    this.setOrigin(0, 0).setScale(UI_PIXEL);
    scene.add.existing(this);
  }

  /** Ancho en píxeles de textura. */
  setTexels(width: number): this {
    if (width === this.texels) return this;
    const { textures } = this.scene;
    const key = `ui-barra-${this.id}-${width}`;
    if (!textures.exists(key)) {
      const canvas = textures.createCanvas(key, width, HEIGHT)!;
      const source = textures.get(tallTexture(this.scene, 'ui-barra')).getSourceImage() as HTMLCanvasElement;
      const ctx = canvas.getContext();
      const paint = (from: number, w: number, x: number) => ctx.drawImage(source, from, 0, w, HEIGHT, x, 0, w, HEIGHT);
      paint(0, CAP, 0);
      for (let x = CAP; x < width - CAP; x += MIDDLE) paint(CAP, Math.min(MIDDLE, width - CAP - x), x);
      paint(CAP + MIDDLE, CAP, width - CAP);
      canvas.refresh();
    }
    const old = this.texture.key;
    this.setTexture(key);
    // Agrandar la ventana arrastrando pasa por cientos de anchos.
    if (old !== 'ui-barra' && old !== key) textures.remove(old);
    this.texels = width;
    return this;
  }
}

/** Un lugar de la barra: `node` tiene el origen en su centro, arriba de todo. */
export interface Slot {
  node: Phaser.GameObjects.Container;
  /** Ancho que ocupa, en píxeles de textura. */
  width: number;
  /** Separación mínima con el anterior de su zona, si no es la común. */
  gap?: number;
}

/** Separaciones mínimas, y cuánto crece cada una con el espacio que sobra. */
const GAP = { inner: 3, post: 4, edge: 13 };
const GROW = { inner: 1, post: 1.5, edge: 1.3 };
const POST = 8;

/** Cuánto ocupa como mínimo una barra con estas zonas, en píxeles de textura. */
export function barWidth(zones: Slot[][]): number {
  const slots = zones.flat().reduce((sum, s) => sum + s.width, 0);
  const inner = zones.reduce((sum, zone) => sum + zone.slice(1).reduce((n, s) => n + (s.gap ?? GAP.inner), 0), 0);
  const posts = zones.length - 1;
  return slots + inner + posts * (POST + GAP.post * 2) + GAP.edge * 2;
}

/**
 * Reparte las zonas a lo ancho. Lo que sobra va casi parejo: con más peso al
 * lado de los postes las zonas se separaban y las piezas seguían amontonadas.
 * Devuelve dónde van los postes, en píxeles de pantalla.
 */
export function arrangeBar(zones: Slot[][], width: number, y: number): number[] {
  const inner = zones.reduce((sum, zone) => sum + zone.length - 1, 0);
  const shares = inner * GROW.inner + (zones.length - 1) * 2 * GROW.post + 2 * GROW.edge;
  const unit = Math.max(0, width - barWidth(zones)) / shares;

  const posts: number[] = [];
  let x = GAP.edge + unit * GROW.edge;
  zones.forEach((zone, i) => {
    if (i > 0) {
      x += GAP.post + unit * GROW.post;
      posts.push(T(Math.round(x)));
      x += POST + GAP.post + unit * GROW.post;
    }
    zone.forEach((slot, j) => {
      if (j > 0) x += (slot.gap ?? GAP.inner) + unit * GROW.inner;
      // Redondeado a la textura: si no, los píxeles de las piezas no coinciden.
      slot.node.setPosition(T(Math.round(x + slot.width / 2)), y);
      x += slot.width;
    });
  });
  return posts;
}

const SKY = { width: 56, height: 32, astro: 12 };
/** Hasta cuándo es amanecer y desde cuándo es atardecer, en partes del día. */
const DAWN = 0.12;
const DUSK = 0.84;

/**
 * El reloj: una ventana donde el sol cruza durante el día y la luna durante la
 * noche. Se ve cuánto falta sin leer segundos. Origen en el centro.
 */
export class SkyClock extends Phaser.GameObjects.Container {
  private readonly sky: Phaser.GameObjects.Image;
  private readonly astro: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y);
    this.sky = scene.add.image(0, 0, 'ui-cielo', 1).setScale(UI_PIXEL);
    this.astro = scene.add.image(0, 0, 'ui-astros', 0).setOrigin(0, 0).setScale(UI_PIXEL);
    const frame = scene.add.image(0, 0, 'ui-cielo-marco').setScale(UI_PIXEL);
    this.add([this.sky, this.astro, frame]);
    scene.add.existing(this);
  }

  /** `t` va de 0 (recién salió) a 1 (se está por esconder). */
  setTime(night: boolean, t: number): this {
    this.sky.setFrame(night ? 3 : t < DAWN ? 0 : t < DUSK ? 1 : 2);
    this.astro.setFrame(night ? 1 : 0);

    const { width, height, astro } = SKY;
    const x = Math.round(-astro / 2 + width * t);
    const y = Math.round(22 - 18 * Math.sin(Math.PI * t));
    this.astro.setPosition(T(x - width / 2), T(y - height / 2));
    // Al salir y al esconderse asoma por el costado: se recorta contra el marco.
    const left = Math.max(0, 1 - x);
    const right = Math.min(astro, width - 1 - x);
    const bottom = Math.min(astro, height - 1 - y);
    this.astro.setCrop(left, 0, Math.max(0, right - left), Math.max(0, bottom));
    return this;
  }
}
