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

/** Margen en píxeles de mundo alrededor de lo que ve la cámara. */
const MARGIN = 32;

/** Radio del halo cálido respecto del agujero de luz: un poco más chico, así el borde es oscuro y no naranja. */
const GLOW_RATIO = 0.8;
/**
 * Intensidad de la capa de halos. Como los halos se saturan en vez de sumarse,
 * una antorcha sola queda más tenue que antes y un grupo apenas más fuerte.
 */
const GLOW_ALPHA = 0.6;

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
  private readonly scene: Phaser.Scene;
  private texture!: Phaser.GameObjects.RenderTexture;
  /**
   * Los halos cálidos de todas las luces, juntos en una sola textura.
   *
   * Antes cada antorcha era una imagen suelta en modo ADD, y donde se juntaban
   * cuatro guardias la luz se sumaba cuatro veces y quemaba a blanco. Acá se
   * pintan en modo normal, que satura en el color del halo en vez de sumarse,
   * y recién la textura entera se suma a la escena.
   */
  private glow!: Phaser.GameObjects.RenderTexture;
  /** Sello de luz que se pasa por `erase`. No está en la escena: solo se usa para borrar. */
  private readonly stamp: Phaser.GameObjects.Image;
  private readonly glowStamp: Phaser.GameObjects.Image;
  /** Las luces del cuadro, en coordenadas de la textura. Se reusa para no crear basura. */
  private readonly lights: { x: number; y: number; scale: number }[] = [];

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.build(64, 64);
    this.stamp = scene.make.image({ key: 'luz-mascara', add: false });
    this.glowStamp = scene.make.image({ key: 'luz-antorcha', add: false });
  }

  /**
   * Arma las dos texturas a un tamaño fijo.
   *
   * No se usa `resize`: en Phaser 3.90 agranda el cuadro pero no la superficie
   * de WebGL donde se dibuja, que queda en el tamaño con que se creó. La
   * oscuridad se pintaba en 64x64 y se estiraba a toda la pantalla, así que los
   * agujeros de luz caían corridos y se movían al arrastrar la cámara.
   */
  private build(width: number, height: number): void {
    this.texture?.destroy();
    this.glow?.destroy();
    this.texture = this.scene.add.renderTexture(0, 0, width, height).setOrigin(0, 0).setDepth(11);
    // Por encima del oscurecido: si no, de noche el halo queda gris.
    this.glow = this.scene.add
      .renderTexture(0, 0, width, height)
      .setOrigin(0, 0)
      .setDepth(11.5)
      .setBlendMode(Phaser.BlendModes.ADD);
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
      this.glow.setVisible(false);
      return;
    }

    const view = currentView(camera);
    // Se rehace solo si no alcanza: cambia con el zoom y con la ventana, no al
    // arrastrar. Redondeado hacia arriba para no rehacerla por un píxel.
    const width = roundUp(Math.ceil(view.width) + MARGIN * 2);
    const height = roundUp(Math.ceil(view.height) + MARGIN * 2);
    if (this.texture.width < width || this.texture.height < height) {
      this.build(Math.max(width, this.texture.width), Math.max(height, this.texture.height));
    }

    const left = Math.floor(view.x) - MARGIN;
    const top = Math.floor(view.y) - MARGIN;
    this.texture.setPosition(left, top).setVisible(true);
    this.texture.clear();
    this.texture.fill(sky.color, sky.alpha);
    // El halo acompaña a la oscuridad: al atardecer y al amanecer se apaga con ella.
    this.glow.setPosition(left, top).setVisible(true).setAlpha(GLOW_ALPHA * Math.min(1, sky.alpha / NIGHT_ALPHA));
    this.glow.clear();

    // Los dos sellos miden 128 px: su radio útil son 64.
    this.lights.length = 0;
    forEachLight((x, y, radiusTiles) => {
      this.lights.push({ x: x - left, y: y - top, scale: (radiusTiles * TILE) / 64 });
    });
    for (const light of this.lights) {
      this.stamp.setPosition(light.x, light.y).setScale(light.scale);
      this.texture.erase(this.stamp);
    }
    for (const light of this.lights) {
      this.glowStamp.setPosition(light.x, light.y).setScale(light.scale * GLOW_RATIO);
      this.glow.draw(this.glowStamp);
    }
  }
}

function roundUp(n: number): number {
  return Math.ceil(n / 64) * 64;
}

/**
 * Lo que la cámara va a mostrar en este cuadro.
 *
 * `camera.worldView` se recalcula recién al dibujar, así que durante el
 * `update` todavía es la del cuadro anterior: al arrastrar, la oscuridad
 * quedaba corrida un cuadro detrás de la vista. Se rehace la misma cuenta con
 * el scroll de ahora, recortado a los bordes del mapa como hace Phaser.
 */
function currentView(camera: Phaser.Cameras.Scene2D.Camera): Phaser.Geom.Rectangle {
  const scrollX = camera.useBounds ? camera.clampX(camera.scrollX) : camera.scrollX;
  const scrollY = camera.useBounds ? camera.clampY(camera.scrollY) : camera.scrollY;
  const width = camera.width / camera.zoom;
  const height = camera.height / camera.zoom;
  return new Phaser.Geom.Rectangle(
    scrollX + camera.width * camera.originX - width * camera.originX,
    scrollY + camera.height * camera.originY - height * camera.originY,
    width,
    height,
  );
}
