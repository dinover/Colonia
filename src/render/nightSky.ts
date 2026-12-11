/**
 * La oscuridad de la noche, con agujeros donde hay luz.
 *
 * Antes era un rectángulo azul semitransparente parejo y las antorchas sumaban
 * un brillo encima: de noche se veía todo igual, solo más azul. Ahora es una
 * textura que se llena de oscuro y se le "borra" un círculo difuso por cada
 * luz, así que fuera de las antorchas casi no se ve nada y los guardias son lo
 * que sostiene la aldea a la vista.
 *
 * La textura vive en coordenadas de mundo y sigue a la cámara en vez de ir
 * fija a la pantalla: con zoom, Phaser escala también lo que tiene
 * scrollFactor 0, y la cuenta de dónde cae cada luz se volvía un lío.
 */

import Phaser from 'phaser';
import { TILE } from '../config';
import type { Phase } from '../sim/colony';

/** Qué tan oscuro llega a ponerse en lo más cerrado de la noche. */
const NIGHT_ALPHA = 0.8;
/** Qué tan oscuro está al terminar el atardecer, cuando arranca la noche. */
const DUSK_ALPHA = 0.5;
/** Fracción final del día que ocupa el atardecer. */
const DUSK_SPAN = 0.15;
/** Fracción inicial del día que ocupa el amanecer. */
const DAWN_SPAN = 0.1;
/** Fracción inicial de la noche en que termina de cerrarse la oscuridad. */
const NIGHTFALL_SPAN = 0.12;

const COLOR = {
  dusk: 0x2e1838,
  night: 0x070b1c,
  /**
   * Las noches de oleada el cielo tira a rojo: algo viene. Tiene que ser apenas
   * un tinte: un rojo saturado encima del pasto verde da marrón barro.
   */
  wave: 0x170814,
};

/** Margen en píxeles alrededor de lo que ve la cámara, para tapar el frame de atraso. */
const MARGIN = 32;

export interface Sky {
  alpha: number;
  color: number;
}

/**
 * Cuánta oscuridad y de qué color, según la fase y cuánto va de ella.
 *
 * Lógica pura: no toca la escena, así se puede pensar sola.
 */
export function skyAt(phase: Phase, progress: number, waveNight: boolean): Sky {
  const night = waveNight ? COLOR.wave : COLOR.night;

  if (phase === 'dia') {
    if (progress < DAWN_SPAN) {
      const t = 1 - progress / DAWN_SPAN;
      return { alpha: NIGHT_ALPHA * t, color: COLOR.dusk };
    }
    if (progress > 1 - DUSK_SPAN) {
      const t = (progress - (1 - DUSK_SPAN)) / DUSK_SPAN;
      return { alpha: DUSK_ALPHA * t, color: COLOR.dusk };
    }
    return { alpha: 0, color: COLOR.dusk };
  }

  const t = Math.min(1, progress / NIGHTFALL_SPAN);
  return {
    alpha: DUSK_ALPHA + (NIGHT_ALPHA - DUSK_ALPHA) * t,
    color: lerpColor(COLOR.dusk, night, t),
  };
}

function lerpColor(from: number, to: number, t: number): number {
  const a = Phaser.Display.Color.IntegerToColor(from);
  const b = Phaser.Display.Color.IntegerToColor(to);
  const mix = Phaser.Display.Color.Interpolate.ColorWithColor(a, b, 100, Math.round(t * 100));
  return Phaser.Display.Color.GetColor(mix.r, mix.g, mix.b);
}

export class NightSky {
  private readonly texture: Phaser.GameObjects.RenderTexture;
  /** Sello de luz que se pasa por `erase`. No está en la escena: solo se usa para borrar. */
  private readonly stamp: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene) {
    this.texture = scene.add.renderTexture(0, 0, 64, 64).setOrigin(0, 0).setDepth(11);
    this.stamp = scene.make.image({ key: 'luz-mascara', add: false });
  }

  /**
   * Redibuja la oscuridad sobre lo que ve la cámara.
   *
   * `forEachLight` recorre las luces con su radio en tiles. Con el cielo claro
   * no se dibuja nada y la textura se apaga.
   */
  update(
    camera: Phaser.Cameras.Scene2D.Camera,
    sky: Sky,
    forEachLight: (fn: (x: number, y: number, radiusTiles: number) => void) => void,
  ): void {
    if (sky.alpha <= 0.01) {
      this.texture.setVisible(false);
      return;
    }

    const view = camera.worldView;
    const width = Math.ceil(view.width) + MARGIN * 2;
    const height = Math.ceil(view.height) + MARGIN * 2;
    if (this.texture.width !== width || this.texture.height !== height) {
      this.texture.resize(width, height);
    }

    const left = Math.floor(view.x) - MARGIN;
    const top = Math.floor(view.y) - MARGIN;
    this.texture.setPosition(left, top).setVisible(true);
    this.texture.clear();
    this.texture.fill(sky.color, sky.alpha);

    // El sello mide 128 px: su radio útil son 64.
    forEachLight((x, y, radiusTiles) => {
      const scale = (radiusTiles * TILE) / 64;
      this.stamp.setPosition(x - left, y - top).setScale(scale);
      this.texture.erase(this.stamp);
    });
  }
}
