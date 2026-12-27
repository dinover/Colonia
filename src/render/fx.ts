/**
 * Efectos: lo que hace que las cosas se sientan, no que pasen.
 *
 * Nada de acá cambia la simulación salvo el virote, que aplica el daño de la
 * torreta recién cuando llega: si el golpe se aplicara al disparar, el enemigo
 * se ponía blanco antes de que la flecha saliera de la torre.
 *
 * Las texturas se dibujan en runtime porque el set de assets no las trae. Si
 * algún día llega arte de verdad, se reemplazan en `buildTextures()` con los
 * mismos nombres.
 */

import Phaser from 'phaser';
import { TILE } from '../config';
import { IMPACT_ANIM, TORCH_ANIM, type Target } from '../sim/combat';
import { soundFor, type SoundBoard } from '../audio/sound';

/** Velocidad del virote, en píxeles de mundo por segundo. */
const BOLT_SPEED = 300;

/** Cuánto se sacude la cámara según qué pasó. Intensidad en fracción de pantalla. */
const SHAKES = {
  /** Un golpe a la cabaña. */
  leve: { ms: 140, intensity: 0.0025 },
  /** El jefe golpeando la cabaña. */
  fuerte: { ms: 260, intensity: 0.007 },
  /** El jefe cae. */
  enorme: { ms: 700, intensity: 0.012 },
} as const;

/** Brasas que suelta cada luz por segundo. */
const EMBERS_PER_SECOND = 2.5;
/** Luciérnagas que aparecen por segundo en la pantalla, de noche. */
const FIREFLIES_PER_SECOND = 3;

export type Shake = keyof typeof SHAKES;

/** Lo que vuela: el virote sale de la torreta, la piedra de la honda de un guardia. */
export type Shot = 'virote' | 'virote-hierro' | 'piedra-honda';

interface Bolt {
  image: Phaser.GameObjects.Image;
  target: Target;
  onHit: () => void;
  /** Deja una estela de luz. La piedra no brilla. */
  trail: boolean;
}

export class Effects {
  private readonly scene: Phaser.Scene;
  /** Cada efecto que se ve también suena, desde donde se ve. */
  private readonly audio: SoundBoard | null;
  private readonly bolts: Bolt[] = [];
  private readonly smoke: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly embers: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly fireflies: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly trail: Phaser.GameObjects.Particles.ParticleEmitter;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.audio = soundFor(scene);
    Effects.buildTextures(scene);

    if (!scene.anims.exists(IMPACT_ANIM)) {
      scene.anims.create({
        key: IMPACT_ANIM,
        frames: scene.anims.generateFrameNumbers('fx-impact', { start: 0, end: 2 }),
        frameRate: 8,
      });
    }

    // Solo si el PNG trae los cuadros: la antorcha de respaldo que dibuja
    // `buildTextures` es uno solo y no hay nada que animar.
    if (!scene.anims.exists(TORCH_ANIM) && scene.textures.get('antorcha').frameTotal > 2) {
      scene.anims.create({
        key: TORCH_ANIM,
        frames: scene.anims.generateFrameNumbers('antorcha', {}),
        frameRate: 8,
        repeat: -1,
      });
    }

    this.smoke = scene.add
      .particles(0, 0, 'humo', {
        emitting: false,
        speed: { min: 8, max: 34 },
        angle: { min: 0, max: 360 },
        lifespan: { min: 450, max: 900 },
        scale: { start: 0.6, end: 1.6 },
        alpha: { start: 0.85, end: 0 },
        gravityY: -18,
        tint: [0x8a8078, 0x5c534d, 0xb0a698],
      })
      .setDepth(8);

    // Por encima del oscurecido: una brasa tiene que brillar de noche.
    this.embers = scene.add
      .particles(0, 0, 'chispa', {
        emitting: false,
        speedY: { min: -26, max: -12 },
        speedX: { min: -7, max: 7 },
        lifespan: { min: 700, max: 1400 },
        alpha: { start: 1, end: 0 },
        scale: { start: 1, end: 0.4 },
        tint: [0xffd27a, 0xf0a040, 0xff7a30],
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(11.7);

    this.fireflies = scene.add
      .particles(0, 0, 'chispa', {
        emitting: false,
        speed: { min: 2, max: 9 },
        angle: { min: 0, max: 360 },
        lifespan: { min: 1800, max: 3200 },
        // Se prenden y se apagan en vez de aparecer de golpe.
        alpha: {
          onEmit: () => 0,
          onUpdate: (_particle, _key, t) => Math.sin(t * Math.PI),
        },
        tint: [0xd8f07a, 0xb8e070],
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(11.7);

    this.trail = scene.add
      .particles(0, 0, 'chispa', {
        emitting: false,
        lifespan: 160,
        alpha: { start: 0.7, end: 0 },
        tint: 0xffe2a0,
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(11.7);
  }

  /**
   * Chispazo de golpe. Se destruye solo al terminar la animación.
   *
   * Va por encima del oscurecido de la noche, como los ojos: es luz, y abajo
   * del velo quedaba como una mancha gris justo cuando más se mira.
   */
  impact(x: number, y: number): void {
    const fx = this.scene.add.sprite(x, y, 'fx-impact', 0).setDepth(11.6);
    fx.play(IMPACT_ANIM);
    this.audio?.play('golpe', x, y);
    fx.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => fx.destroy());
  }

  /**
   * Un tiro. Persigue al blanco (que se mueve) y recién al llegar llama a
   * `onHit`. Si el blanco cae antes por otro golpe, se pierde.
   */
  bolt(fromX: number, fromY: number, target: Target, onHit: () => void, shot: Shot = 'virote'): void {
    const stone = shot === 'piedra-honda';
    // Pivotea en la punta, que es el último píxel a la derecha: así el golpe
    // cae cuando la punta toca al blanco y no cuando llega el centro del asta.
    const image = this.scene.add.image(fromX, fromY, shot).setDepth(8);
    if (!stone) image.setOrigin((image.width - 0.5) / image.width, 0.5);
    image.setRotation(Math.atan2(target.worldY - fromY, target.worldX - fromX));
    this.bolts.push({ image, target, onHit, trail: !stone });
    this.audio?.play(stone ? 'honda' : 'virote', fromX, fromY);
  }

  /** Muerte de un enemigo: se deshace en humo. El jefe además sacude todo. */
  death(x: number, y: number, boss: boolean): void {
    this.smoke.explode(boss ? 46 : 12, x, y);
    this.audio?.play(boss ? 'muerte-jefe' : 'muerte', x, y);
    if (!boss) return;
    this.embers.explode(30, x, y);
    this.shake('enorme');
  }

  /** Polvo de obra: algo se acaba de levantar ahí. */
  dust(x: number, y: number): void {
    this.smoke.explode(18, x, y);
    this.audio?.play('obra', x, y);
  }

  /** Una construcción que se viene abajo. */
  collapse(x: number, y: number): void {
    this.smoke.explode(30, x, y);
    this.embers.explode(14, x, y);
    this.audio?.play('obra', x, y);
    this.shake('fuerte');
  }

  /** Chispas de algo nuevo que apareció en la aldea. Sin sonido: lo pone el aviso. */
  sparkle(x: number, y: number): void {
    this.embers.explode(16, x, y);
  }

  shake(kind: Shake): void {
    const { ms, intensity } = SHAKES[kind];
    // Sin forzar: si ya se está sacudiendo, no se reinicia. Diez enemigos
    // golpeando la cabaña no tienen que dejar la pantalla temblando sin parar.
    this.scene.cameras.main.shake(ms, intensity);
  }

  /** Humo de chimenea: la cabaña está habitada. */
  chimney(x: number, y: number): void {
    this.scene.add
      .particles(x, y, 'humo', {
        frequency: 420,
        speedY: { min: -11, max: -6 },
        speedX: { min: 2, max: 6 },
        lifespan: { min: 2600, max: 3600 },
        scale: { start: 0.35, end: 1.4 },
        alpha: { start: 0.45, end: 0 },
        tint: [0xcfc6b8, 0xa89f94],
      })
      .setDepth(5.5);
  }

  /**
   * Avanza los virotes y suelta las partículas de ambiente.
   *
   * `forEachLight` recorre las antorchas y torretas encendidas; de cada una
   * salen brasas. Las luciérnagas aparecen solo de noche y solo en pantalla.
   */
  update(
    deltaSeconds: number,
    night: boolean,
    forEachLight: (fn: (x: number, y: number) => void) => void,
  ): void {
    this.updateBolts(deltaSeconds);

    const emberChance = EMBERS_PER_SECOND * deltaSeconds;
    forEachLight((x, y) => {
      if (Math.random() < emberChance) this.embers.emitParticleAt(x + Phaser.Math.Between(-2, 2), y - 6);
    });

    if (night && Math.random() < FIREFLIES_PER_SECOND * deltaSeconds) {
      const view = this.scene.cameras.main.worldView;
      this.fireflies.emitParticleAt(
        view.x + Math.random() * view.width,
        view.y + Math.random() * view.height,
      );
    }
  }

  private updateBolts(deltaSeconds: number): void {
    const step = BOLT_SPEED * deltaSeconds;

    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const bolt = this.bolts[i];
      if (bolt.target.gone) {
        bolt.image.destroy();
        this.bolts.splice(i, 1);
        continue;
      }

      const dx = bolt.target.worldX - bolt.image.x;
      const dy = bolt.target.worldY - bolt.image.y;
      const gap = Math.hypot(dx, dy);
      if (gap <= step) {
        bolt.onHit();
        this.impact(bolt.target.worldX, bolt.target.worldY);
        bolt.image.destroy();
        this.bolts.splice(i, 1);
        continue;
      }

      bolt.image.x += (dx / gap) * step;
      bolt.image.y += (dy / gap) * step;
      bolt.image.setRotation(Math.atan2(dy, dx));
      if (bolt.trail) this.trail.emitParticleAt(bolt.image.x, bolt.image.y);
    }
  }

  /**
   * Dibuja las texturas que el set de assets no trae.
   *
   * Se chequea que no existan porque las texturas son globales al juego y
   * sobreviven a que la escena se reinicie.
   */
  static buildTextures(scene: Phaser.Scene): void {
    const canvas = (key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) => {
      if (scene.textures.exists(key)) return;
      const texture = scene.textures.createCanvas(key, w, h);
      if (!texture) return;
      draw(texture.getContext());
      texture.refresh();
    };

    // Antorcha del guardia: un palito con llama que se superpone al sprite.
    canvas('antorcha', TILE, TILE, (ctx) => {
      ctx.fillStyle = '#6b4423';
      ctx.fillRect(11, 7, 2, 6);
      ctx.fillStyle = '#d9a83c';
      ctx.fillRect(10, 3, 4, 4);
      ctx.fillStyle = '#f4e07a';
      ctx.fillRect(11, 4, 2, 2);
    });

    // Halo cálido que se suma por encima de la oscuridad.
    canvas('luz-antorcha', 128, 128, (ctx) => {
      const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      gradient.addColorStop(0, 'rgba(255, 214, 130, 0.7)');
      gradient.addColorStop(0.45, 'rgba(240, 165, 70, 0.22)');
      gradient.addColorStop(1, 'rgba(230, 150, 50, 0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 128, 128);
    });

    // Máscara para recortar la oscuridad: blanco opaco en el centro que se
    // desvanece. Lo que importa es el alfa, el color no se ve nunca.
    canvas('luz-mascara', 128, 128, (ctx) => {
      const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
      gradient.addColorStop(0.5, 'rgba(255, 255, 255, 0.75)');
      gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 128, 128);
    });

    // Virote de ballesta, apuntando a la derecha: punta, asta y plumas.
    canvas('virote', 9, 3, (ctx) => {
      ctx.fillStyle = '#e8dcc0';
      ctx.fillRect(0, 0, 2, 1);
      ctx.fillRect(0, 2, 2, 1);
      ctx.fillStyle = '#8a5a30';
      ctx.fillRect(0, 1, 7, 1);
      ctx.fillStyle = '#c8ccd0';
      ctx.fillRect(7, 0, 1, 3);
      ctx.fillRect(8, 1, 1, 1);
    });

    // Ojos del enemigo: dos puntos rojos con un halo apenas más grande.
    canvas('ojos', 7, 3, (ctx) => {
      ctx.fillStyle = 'rgba(255, 60, 40, 0.35)';
      ctx.fillRect(0, 0, 3, 3);
      ctx.fillRect(4, 0, 3, 3);
      ctx.fillStyle = '#ff5a3a';
      ctx.fillRect(1, 1, 1, 1);
      ctx.fillRect(5, 1, 1, 1);
    });

    // Partícula de un píxel y medio: brasas, luciérnagas, estela del virote.
    canvas('chispa', 2, 2, (ctx) => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 2, 2);
    });

    // Bocanada de humo: un círculo pixelado de bordes ralos.
    canvas('humo', 6, 6, (ctx) => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(1, 0, 4, 6);
      ctx.fillRect(0, 1, 6, 4);
    });
  }
}
