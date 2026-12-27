/**
 * Carteles de ayuda: nombre, una línea y la tecla, sobre pergamino claro.
 *
 * La barra no tiene rótulos, así que todo lo que se puede señalar tiene el suyo.
 * Aparecen un segundo después de posarse, para no saltarle a la cara al que
 * pasa de largo; si ya había uno abierto, el de al lado sale al toque, porque
 * ahí el jugador está leyendo.
 */

import Phaser from 'phaser';
import { HUD } from '../config';
import { SLICE, textStyle, UI_PIXEL, type Tip } from './kit';

/** Dónde apoya el cartel, en píxeles de pantalla. */
export interface TipPlace {
  x: number;
  /** Borde de abajo del cartel. */
  bottom: number;
  /** Sin punta: queda suelto, no pegado a lo que explica. */
  loose?: boolean;
  /** De qué lado de `x` se abre un cartel suelto; si no, va centrado. */
  side?: 'left' | 'right';
  /** Franja horizontal que tiene que esquivar: el cajón abierto. */
  avoid?: { left: number; right: number; top: number };
}

interface Source {
  tip: () => Tip | null;
  place: () => TipPlace;
}

const INK = '#2b2320';
const INK_SOFT = '#6b4426';
const PAD = 16;
const KEY = 24;
const TEXT_WIDTH = 310;
/** Lo mínimo entre la punta y la esquina del cartel. */
const POINT_ROOM = 20;

export class HelpTip extends Phaser.GameObjects.Container {
  private readonly paper: Phaser.GameObjects.NineSlice;
  private readonly point: Phaser.GameObjects.Image;
  private readonly title: Phaser.GameObjects.Text;
  private readonly line: Phaser.GameObjects.Text;
  private readonly keys: Array<{ cap: Phaser.GameObjects.NineSlice; letter: Phaser.GameObjects.Text }>;
  private source: Source | null = null;
  /** Cuándo toca mostrarlo. Con el reloj real: el de Phaser se atrasa si el juego va lento. */
  private dueAt = Infinity;
  private closedAt = -Infinity;
  /** Lo que está dibujado: el cartel se rehace solo si cambió. */
  private drawn = '';

  constructor(scene: Phaser.Scene) {
    super(scene, 0, 0);
    this.paper = scene.add
      .nineslice(0, 0, 'ui-ayuda', undefined, 40, 20, SLICE, SLICE, SLICE, SLICE)
      .setOrigin(0, 0)
      .setScale(UI_PIXEL);
    this.point = scene.add.image(0, 0, 'ui-ayuda-punta').setOrigin(0.5, 0).setScale(UI_PIXEL);
    this.title = scene.add.text(PAD, PAD, '', textStyle(16, { color: INK }));
    this.line = scene.add.text(PAD, 0, '', textStyle(12, { color: INK_SOFT, wordWrap: { width: TEXT_WIDTH }, lineSpacing: 8 }));
    this.add([this.paper, this.point, this.title, this.line]);
    this.keys = [0, 1].map(() => {
      const cap = scene.add
        .nineslice(0, 0, 'ui-tecla', undefined, KEY / UI_PIXEL, KEY / UI_PIXEL, SLICE, SLICE, SLICE, SLICE)
        .setScale(UI_PIXEL);
      const letter = scene.add.text(0, 0, '', textStyle(12, { color: INK })).setOrigin(0.5);
      this.add([cap, letter]);
      return { cap, letter };
    });
    this.setDepth(30).setVisible(false);
    scene.add.existing(this);
  }

  /** El mouse se posó en algo con ayuda. */
  enter(source: Source): void {
    const now = performance.now();
    const warm = this.visible || now - this.closedAt < HUD.tooltipWarmMs;
    this.source = source;
    this.dueAt = warm ? now : now + HUD.tooltipDelayMs;
    this.update();
  }

  /** El mouse se fue, o se apretó: no vuelve hasta posarse de nuevo. */
  leave(): void {
    this.source = null;
    this.dueAt = Infinity;
    if (this.visible) this.closedAt = performance.now();
    this.setVisible(false);
  }

  /**
   * En cada cuadro: lo muestra cuando toca, y lo rehace si cambió lo que dice
   * mientras se lee (los segundos, la comida, los enemigos).
   */
  update(): void {
    if (performance.now() >= this.dueAt) this.show();
  }

  private show(): void {
    const tip = this.source?.tip();
    if (!this.source || !tip) {
      this.setVisible(false);
      return;
    }
    const place = this.source.place();
    const signature = JSON.stringify([tip, place]);
    if (this.visible && signature === this.drawn) return;
    this.drawn = signature;
    this.draw(tip, place);
    this.setVisible(true);
  }

  private draw(tip: Tip, place: TipPlace): void {
    const labels = tip.keys ?? [];
    this.title.setText(tip.title);
    this.line.setText(tip.text ?? '').setVisible(Boolean(tip.text));

    let keysWidth = 0;
    this.keys.forEach(({ cap, letter }, i) => {
      const label = labels[i];
      cap.setVisible(label !== undefined);
      letter.setVisible(label !== undefined).setText(label ?? '');
      if (label === undefined) return;
      const w = Math.max(KEY, Math.ceil(letter.width) + 12);
      cap.setSize(w / UI_PIXEL, KEY / UI_PIXEL);
      keysWidth += w + 4;
    });

    const titleWidth = Math.ceil(this.title.width) + (keysWidth > 0 ? keysWidth + 18 : 0);
    // Pares: el pergamino va a x2 y con medidas impares se corre medio píxel.
    const w = 2 * Math.ceil((Math.max(titleWidth, tip.text ? this.line.width : 0) + PAD * 2) / 2);
    this.line.y = PAD + 30;
    const h = 2 * Math.ceil((tip.text ? this.line.y + this.line.height + PAD : PAD * 2 + 16) / 2);
    this.paper.setSize(w / UI_PIXEL, h / UI_PIXEL);

    let right = w - 12;
    for (let i = labels.length - 1; i >= 0; i--) {
      const { cap, letter } = this.keys[i];
      const capWidth = cap.width * UI_PIXEL;
      cap.setPosition(right - capWidth / 2, 12 + KEY / 2);
      letter.setPosition(right - capWidth / 2 + 1, 12 + KEY / 2 - 1);
      right -= capWidth + 4;
    }

    const { x: at, bottom, avoid } = place;
    let loose = place.loose ?? false;
    let left = place.side === 'right' ? at : place.side === 'left' ? at - w : at - w / 2;
    let min = 6;
    let max = this.scene.scale.width - 6 - w;
    let y = bottom - h;
    if (avoid) {
      // Con un cajón abierto el cartel se corre al costado sin despegar la
      // punta; si no puede, va por encima.
      if (at + POINT_ROOM <= avoid.left) max = Math.min(max, avoid.left - 2 - w);
      else if (at - POINT_ROOM >= avoid.right) min = Math.max(min, avoid.right + 2);
      if (max < min || (at + POINT_ROOM > avoid.left && at - POINT_ROOM < avoid.right)) {
        min = 6;
        max = this.scene.scale.width - 6 - w;
        y = avoid.top - 6 - h;
        loose = true;
      }
    }
    left = Math.round(Phaser.Math.Clamp(left, min, Math.max(min, max)));
    // Un cartel alto sobre algo que está arriba se saldría de la pantalla.
    this.setPosition(left, Math.max(6, Math.round(y)));

    // La primera fila de la punta pisa la última del cartel: así el borde se abre.
    this.point
      .setVisible(!loose)
      .setPosition(Math.round(Phaser.Math.Clamp(at - left, POINT_ROOM, w - POINT_ROOM)), h - UI_PIXEL);
  }
}
