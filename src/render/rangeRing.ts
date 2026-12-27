/**
 * Círculo con el alcance de la torreta mientras se le elige lugar.
 *
 * Se dibuja de a píxeles de mundo, como el resto del arte: con `strokeCircle`
 * el borde saldría liso y desentona con todo lo que tiene abajo.
 */

import Phaser from 'phaser';

const LOOK = {
  valid: 0xa8d86a,
  invalid: 0xe0604a,
  fill: 0.12,
  line: 0.85,
  /** Largo del guion y del hueco, en píxeles de borde. */
  dash: 5,
};

export class RangeRing {
  private readonly graphics: Phaser.GameObjects.Graphics;
  /** Lo último dibujado: moverlo es gratis, redibujarlo no. */
  private drawn = '';

  constructor(scene: Phaser.Scene, depth: number) {
    this.graphics = scene.add.graphics().setDepth(depth).setVisible(false);
  }

  /** Centro y radio en píxeles de mundo. */
  show(x: number, y: number, radius: number, valid: boolean): void {
    const wanted = `${Math.round(radius)}:${valid}`;
    if (wanted !== this.drawn) {
      this.drawn = wanted;
      this.draw(Math.round(radius), valid ? LOOK.valid : LOOK.invalid);
    }
    this.graphics.setPosition(x, y).setVisible(true);
  }

  hide(): void {
    this.graphics.setVisible(false);
  }

  private draw(radius: number, color: number): void {
    const g = this.graphics.clear();
    g.fillStyle(color, LOOK.fill);
    for (let y = -radius; y < radius; y++) {
      const half = Math.round(Math.sqrt(radius * radius - (y + 0.5) * (y + 0.5)));
      g.fillRect(-half, y, half * 2, 1);
    }

    g.fillStyle(color, LOOK.line);
    const steps = Math.ceil(radius * 2 * Math.PI);
    const dashes = Math.round(steps / (LOOK.dash * 2));
    for (let i = 0; i < steps; i++) {
      // Cantidad entera de guiones, así no queda uno cortado donde cierra.
      if (((i / steps) * dashes) % 1 >= 0.5) continue;
      const angle = (i / steps) * Math.PI * 2;
      g.fillRect(Math.round(Math.cos(angle) * radius), Math.round(Math.sin(angle) * radius), 1, 1);
    }
  }
}
