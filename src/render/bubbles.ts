/**
 * Globitos sobre la cabeza de los aldeanos: un corazón, una nube, un rayo.
 *
 * Los dibuja el código, píxel por píxel, como las demás texturas de respaldo
 * de `fx.ts`: son 12x12 y con un PNG no ganarían casi nada. Cuándo sale uno lo
 * decide `Society`; acá solo se dibuja y se lo hace seguir al aldeano.
 */

import Phaser from 'phaser';
import { SOCIAL } from '../config';
import type { BubbleIcon } from '../sim/social';

/** Cada ícono: filas de 7 de ancho, `X` es color. */
const ICONS: Record<BubbleIcon, { color: string; rows: string[] }> = {
  corazon: { color: '#d8464a', rows: ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'] },
  nube: { color: '#6c7fa0', rows: ['..XXX..', '.XXXXX.', 'XXXXXXX', '.......', '.X..X..', '..X..X.'] },
  rayo: { color: '#e0a826', rows: ['...XX..', '..XX...', '.XXXX..', '...XX..', '..XX...', '..X....'] },
  estrella: { color: '#e8b830', rows: ['...X...', '..XXX..', 'XXXXXXX', '.XXXXX.', '.XX.XX.', '.X...X.'] },
  // Un destello, no una lamparita: acá no hay.
  idea: { color: '#e08a2a', rows: ['...X...', '.X...X.', '..XXX..', 'X.XXX.X', '..XXX..', '.X...X.'] },
  pregunta: { color: '#9a6a3a', rows: ['..XXX..', '.X...X.', '....X..', '...X...', '.......', '...X...'] },
};

const EDGE = '#2a1d16';
const FILL = '#f4ead6';

export class Bubbles {
  private readonly scene: Phaser.Scene;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    for (const icon of Object.keys(ICONS) as BubbleIcon[]) this.buildTexture(icon);
  }

  /** Muestra un globito que sigue a `follow` mientras devuelva una posición. */
  show(icon: BubbleIcon, follow: () => { x: number; y: number } | null): void {
    const at = follow();
    if (!at) return;
    const image = this.scene.add
      .image(at.x, at.y - 9, `globito-${icon}`)
      .setOrigin(0.5, 1)
      // Por encima de la noche: si no, de noche se vería gris.
      .setDepth(11.7)
      .setScale(0.2);

    const track = () => {
      const where = follow();
      if (where) image.setPosition(Math.round(where.x), Math.round(where.y - 9));
    };
    this.scene.events.on(Phaser.Scenes.Events.UPDATE, track);
    const ms = SOCIAL.bubbleShowSeconds * 1000;
    this.scene.tweens.chain({
      targets: image,
      tweens: [
        { scale: 1, duration: 220, ease: 'Back.easeOut' },
        { scale: 1, duration: ms },
        { alpha: 0, y: '-=4', duration: 400 },
      ],
      onComplete: () => {
        this.scene.events.off(Phaser.Scenes.Events.UPDATE, track);
        image.destroy();
      },
    });
  }

  /** Globo blanco con borde oscuro y una colita abajo, con el ícono adentro. */
  private buildTexture(icon: BubbleIcon): void {
    const key = `globito-${icon}`;
    if (this.scene.textures.exists(key)) return;
    const canvas = this.scene.textures.createCanvas(key, 11, 11);
    if (!canvas) return;
    const ctx = canvas.getContext();
    const px = (x: number, y: number, color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    };

    // Cuerpo de 11x9 con las esquinas recortadas.
    ctx.fillStyle = EDGE;
    ctx.fillRect(1, 0, 9, 9);
    ctx.fillRect(0, 1, 11, 7);
    ctx.fillStyle = FILL;
    ctx.fillRect(1, 1, 9, 7);
    // Colita.
    px(4, 9, EDGE);
    px(5, 9, EDGE);
    px(5, 10, EDGE);
    px(5, 8, FILL);

    const { color, rows } = ICONS[icon];
    rows.forEach((row, y) => {
      [...row].forEach((cell, x) => {
        if (cell === 'X') px(2 + x, 1 + y, color);
      });
    });
    canvas.refresh();
  }
}
