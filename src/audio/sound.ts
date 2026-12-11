/**
 * Sonido del juego, sintetizado entero con Web Audio.
 *
 * No hay archivos: cada efecto se arma con osciladores y ruido filtrado, y la
 * música se genera nota por nota. Así no hay nada que bajar ni licencias que
 * cuidar, y el juego entero sigue siendo código más PNGs.
 *
 * Se usa el `AudioContext` de Phaser y no uno propio porque Phaser ya resuelve
 * el desbloqueo: los navegadores no dejan sonar nada hasta el primer click, y
 * Phaser reanuda su contexto en ese click.
 *
 * Es un solo objeto para todo el juego (`soundFor`): el HUD y el mundo están en
 * escenas distintas y tienen que tocar el mismo volumen y el mismo silencio.
 */

import Phaser from 'phaser';
import { AUDIO } from '../config';

export type Sfx =
  | 'golpe'
  | 'virote'
  | 'muerte'
  | 'muerte-jefe'
  | 'obra'
  | 'cuerno'
  | 'cosecha'
  | 'compra'
  | 'error'
  | 'herido'
  | 'cabana'
  | 'amanecer'
  | 'victoria'
  | 'derrota'
  | 'click';

/** Qué música suena: la del día, la de la noche tranquila o la de oleada. */
export type Mood = 'silencio' | 'dia' | 'noche' | 'oleada';

/** Cada capa de la música tiene su bus, y los fundidos se hacen entre buses. */
type MusicBus = Exclude<Mood, 'silencio'>;

/** Lo que hace falta saber de la cámara para ubicar un sonido en el mundo. */
interface Listener {
  x: number;
  y: number;
  width: number;
}

/**
 * Separación mínima entre dos disparos del mismo efecto, en segundos. Diez
 * enemigos pegándole a la cabaña en el mismo frame no tienen que sonar diez
 * veces más fuerte: suenan una, y el resto se pierde en el ruido.
 */
const MIN_GAP: Partial<Record<Sfx, number>> = {
  golpe: 0.06,
  virote: 0.05,
  muerte: 0.08,
  cosecha: 0.12,
  cabana: 0.12,
  herido: 0.3,
  click: 0.04,
};

const STORAGE_KEY = 'colonia-silencio';

/** Hz de una nota MIDI. Las escalas de la música se escriben en MIDI. */
const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** Pentatónica mayor de do, de do4 a la5: el día no tiene notas que choquen. */
const DAY_SCALE = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81];
/** Bajos del día, uno por compás: I, V, vi, IV en do. */
const DAY_BASS = [48, 43, 45, 41];
/** Pentatónica menor de la, grave: la noche va por abajo. */
const NIGHT_SCALE = [45, 48, 50, 52, 55, 57, 60, 62];
/** Ostinato de la oleada, en la menor. */
const WAVE_RIFF = [45, 45, 48, 45, 52, 45, 50, 48];

interface Bus {
  gain: GainNode;
  /** Próximo instante (en tiempo del contexto) que hay que programar. */
  next: number;
  step: number;
}

class SoundBoard {
  private readonly ctx: AudioContext;
  private readonly master: GainNode;
  private readonly sfxBus: GainNode;
  private readonly musicBus: GainNode;
  private readonly noise: AudioBuffer;
  private readonly last = new Map<Sfx, number>();
  private readonly buses: Record<MusicBus, Bus>;
  private listener: (() => Listener) | null = null;
  private mood: Mood = 'silencio';
  private melody = 4;
  private droneStarted = false;
  private mutedFlag: boolean;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.mutedFlag = readMuted();

    this.master = ctx.createGain();
    this.master.gain.value = this.mutedFlag ? 0 : AUDIO.master;
    this.master.connect(ctx.destination);

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = AUDIO.sfx;
    this.sfxBus.connect(this.master);

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = AUDIO.music;
    this.musicBus.connect(this.master);

    const bus = (): Bus => {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(this.musicBus);
      return { gain, next: 0, step: 0 };
    };
    this.buses = { dia: bus(), noche: bus(), oleada: bus() };

    // Un segundo de ruido blanco que todos los efectos de ruido reusan,
    // arrancando cada vez en un punto distinto.
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    // La música se programa con un poco de anticipación, en tandas cortas:
    // el temporizador de JS es impreciso, el reloj del contexto no.
    window.setInterval(() => this.scheduleMusic(), 100);
  }

  get muted(): boolean {
    return this.mutedFlag;
  }

  toggleMute(): boolean {
    this.mutedFlag = !this.mutedFlag;
    try {
      window.localStorage.setItem(STORAGE_KEY, this.mutedFlag ? '1' : '0');
    } catch {
      // Sin almacenamiento (modo privado estricto) el silencio dura la partida.
    }
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(this.mutedFlag ? 0 : AUDIO.master, now, 0.05);
    return this.mutedFlag;
  }

  /** De dónde se escucha: el centro de la cámara. Sin esto todo suena centrado. */
  setListener(listener: () => Listener): void {
    this.listener = listener;
  }

  /**
   * Cambia la música con un fundido. Llamarlo con la misma de antes no hace
   * nada, así que se puede llamar en cada frame.
   */
  setMood(mood: Mood): void {
    if (mood === this.mood) return;
    this.mood = mood;
    const now = this.ctx.currentTime;
    const target: Record<MusicBus, number> = {
      dia: mood === 'dia' ? 1 : 0,
      // La oleada suena encima del zumbido de la noche, no en su lugar.
      noche: mood === 'noche' || mood === 'oleada' ? 1 : 0,
      oleada: mood === 'oleada' ? 1 : 0,
    };
    for (const key of Object.keys(this.buses) as MusicBus[]) {
      const gain = this.buses[key].gain.gain;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(gain.value, now);
      gain.linearRampToValueAtTime(target[key], now + AUDIO.crossfadeSeconds);
    }
  }

  /**
   * Dispara un efecto. Con posición, suena más bajo y paneado según dónde está
   * respecto de la cámara; sin posición, es un sonido de interfaz o de toda la
   * aldea y suena centrado.
   */
  play(sfx: Sfx, x?: number, y?: number): void {
    const now = this.ctx.currentTime;
    const gap = MIN_GAP[sfx] ?? 0;
    if (gap > 0 && now - (this.last.get(sfx) ?? -1) < gap) return;

    const place = this.place(x, y);
    if (place.volume <= 0.02) return;
    this.last.set(sfx, now);

    const out = this.ctx.createGain();
    out.gain.value = place.volume;
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = place.pan;
    out.connect(pan).connect(this.sfxBus);

    RECIPES[sfx](this, out, now);
  }

  private place(x?: number, y?: number): { volume: number; pan: number } {
    if (x === undefined || y === undefined || !this.listener) return { volume: 1, pan: 0 };
    const view = this.listener();
    const dx = x - view.x;
    const distance = Math.hypot(dx, y - view.y);
    const half = view.width / 2;
    const reach = view.width * AUDIO.hearingScreens;
    // Adentro de la pantalla suena entero; afuera se apaga hasta `reach`.
    const volume = distance <= half ? 1 : Math.max(0, 1 - (distance - half) / (reach - half));
    return { volume, pan: Phaser.Math.Clamp(dx / half, -1, 1) * 0.7 };
  }

  // --- Primitivas ----------------------------------------------------------

  /** Un oscilador con envolvente de ataque y caída exponencial. */
  tone(
    out: AudioNode,
    at: number,
    opts: {
      type: OscillatorType;
      freq: number;
      to?: number;
      dur: number;
      gain: number;
      attack?: number;
      lowpass?: number;
      detune?: number;
    },
  ): void {
    const osc = this.ctx.createOscillator();
    osc.type = opts.type;
    osc.frequency.setValueAtTime(opts.freq, at);
    if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, at + opts.dur);
    if (opts.detune) osc.detune.value = opts.detune;

    const env = this.envelope(at, opts.dur, opts.gain, opts.attack ?? 0.005);
    let head: AudioNode = osc;
    if (opts.lowpass) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = opts.lowpass;
      head = head.connect(filter);
    }
    head.connect(env).connect(out);
    osc.start(at);
    osc.stop(at + opts.dur + 0.05);
  }

  /** Ruido blanco filtrado, con la frecuencia del filtro opcionalmente en barrido. */
  hiss(
    out: AudioNode,
    at: number,
    opts: {
      filter: BiquadFilterType;
      freq: number;
      to?: number;
      dur: number;
      gain: number;
      attack?: number;
      q?: number;
    },
  ): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = opts.filter;
    filter.Q.value = opts.q ?? 0.8;
    filter.frequency.setValueAtTime(opts.freq, at);
    if (opts.to) filter.frequency.exponentialRampToValueAtTime(opts.to, at + opts.dur);

    const env = this.envelope(at, opts.dur, opts.gain, opts.attack ?? 0.003);
    src.connect(filter).connect(env).connect(out);
    src.start(at, Math.random() * 0.9);
    src.stop(at + opts.dur + 0.05);
  }

  private envelope(at: number, dur: number, peak: number, attack: number): GainNode {
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.linearRampToValueAtTime(peak, at + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(dur, attack + 0.01));
    return env;
  }

  // --- Música --------------------------------------------------------------

  private scheduleMusic(): void {
    const horizon = this.ctx.currentTime + 0.3;
    // Un bus apagado no programa notas: no se oirían y llenarían el grafo.
    const live = (bus: Bus) => bus.gain.gain.value > 0.001 || this.isTarget(bus);

    if (live(this.buses.dia)) this.run(this.buses.dia, horizon, 0.42, (at, step) => this.dayStep(at, step));
    if (live(this.buses.noche)) {
      this.startDrone();
      this.run(this.buses.noche, horizon, 1.2, (at) => this.nightStep(at));
    }
    if (live(this.buses.oleada)) this.run(this.buses.oleada, horizon, 0.3, (at, step) => this.waveStep(at, step));
  }

  private isTarget(bus: Bus): boolean {
    if (this.mood === 'dia') return bus === this.buses.dia;
    if (this.mood === 'noche') return bus === this.buses.noche;
    if (this.mood === 'oleada') return bus !== this.buses.dia;
    return false;
  }

  private run(bus: Bus, horizon: number, stepSeconds: number, play: (at: number, step: number) => void): void {
    // Si el bus estuvo callado, arranca ahora y no intenta recuperar lo perdido.
    if (bus.next < this.ctx.currentTime) bus.next = this.ctx.currentTime + 0.05;
    while (bus.next < horizon) {
      play(bus.next, bus.step);
      bus.next += stepSeconds;
      bus.step++;
    }
  }

  /** Día: punteos que caminan por la pentatónica y un bajo por compás. */
  private dayStep(at: number, step: number): void {
    const out = this.buses.dia.gain;
    if (step % 8 === 0) {
      const root = DAY_BASS[(step / 8) % DAY_BASS.length];
      this.tone(out, at, { type: 'sine', freq: hz(root), dur: 3.2, gain: 0.16, attack: 0.08 });
      this.tone(out, at, { type: 'triangle', freq: hz(root + 12), dur: 2.4, gain: 0.05, attack: 0.3 });
    }
    if (Math.random() < 0.55) {
      this.melody = Phaser.Math.Clamp(this.melody + Phaser.Math.Between(-2, 2), 0, DAY_SCALE.length - 1);
      this.tone(out, at, {
        type: 'triangle',
        freq: hz(DAY_SCALE[this.melody]),
        dur: 1.1,
        gain: 0.09,
        attack: 0.01,
      });
    }
  }

  /**
   * Zumbido de la noche: dos sierras casi iguales que baten entre sí, por un
   * filtro que respira. Arranca una vez y queda sonando en su bus para siempre;
   * lo que se apaga es el bus.
   */
  private startDrone(): void {
    if (this.droneStarted) return;
    this.droneStarted = true;
    const out = this.buses.noche.gain;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;
    filter.Q.value = 2;
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const depth = this.ctx.createGain();
    depth.gain.value = 140;
    lfo.connect(depth).connect(filter.frequency);
    lfo.start();

    const level = this.ctx.createGain();
    level.gain.value = 0.14;
    filter.connect(level).connect(out);

    for (const [freq, detune] of [[hz(33), 0], [hz(33), 9], [hz(40), -5]]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;
      osc.detune.value = detune;
      osc.connect(filter);
      osc.start();
    }
  }

  /** Noche: notas graves sueltas sobre el zumbido. */
  private nightStep(at: number): void {
    if (Math.random() > 0.35) return;
    const note = NIGHT_SCALE[Phaser.Math.Between(0, NIGHT_SCALE.length - 1)];
    this.tone(this.buses.noche.gain, at, {
      type: 'triangle',
      freq: hz(note),
      dur: 2.6,
      gain: 0.08,
      attack: 0.04,
      lowpass: 900,
    });
  }

  /** Oleada: bombo, tambor, un chasquido y un ostinato que no para. */
  private waveStep(at: number, step: number): void {
    const out = this.buses.oleada.gain;
    const beat = step % 8;
    if (beat === 0 || beat === 4 || beat === 5) {
      this.tone(out, at, { type: 'sine', freq: 120, to: 42, dur: 0.32, gain: 0.32 });
    }
    if (beat === 2 || beat === 6) {
      this.tone(out, at, { type: 'triangle', freq: 190, to: 110, dur: 0.22, gain: 0.22 });
      this.hiss(out, at, { filter: 'bandpass', freq: 900, dur: 0.12, gain: 0.12 });
    }
    this.hiss(out, at, { filter: 'highpass', freq: 6000, dur: 0.04, gain: 0.035 });
    this.tone(out, at, {
      type: 'sawtooth',
      freq: hz(WAVE_RIFF[beat]),
      dur: 0.26,
      gain: 0.06,
      lowpass: 700,
    });
  }
}

/**
 * Cómo suena cada efecto. Cada receta recibe el nodo de salida, que ya trae el
 * volumen y el paneo de la posición, y el instante en que arranca.
 */
const RECIPES: Record<Sfx, (s: SoundBoard, out: AudioNode, t: number) => void> = {
  golpe: (s, out, t) => {
    const pitch = Phaser.Math.FloatBetween(0.85, 1.15);
    s.hiss(out, t, { filter: 'bandpass', freq: 2200 * pitch, to: 500, dur: 0.09, gain: 0.85, q: 1.2 });
    s.tone(out, t, { type: 'square', freq: 150 * pitch, to: 55, dur: 0.1, gain: 0.3, lowpass: 1200 });
  },
  virote: (s, out, t) => {
    s.tone(out, t, { type: 'triangle', freq: 1100, to: 380, dur: 0.07, gain: 0.26 });
    s.hiss(out, t + 0.01, { filter: 'highpass', freq: 2600, to: 5000, dur: 0.16, gain: 0.22, attack: 0.03 });
  },
  muerte: (s, out, t) => {
    s.hiss(out, t, { filter: 'lowpass', freq: 1400, to: 180, dur: 0.5, gain: 0.55, attack: 0.02 });
    s.tone(out, t, { type: 'sawtooth', freq: 240, to: 70, dur: 0.42, gain: 0.17, lowpass: 900 });
  },
  'muerte-jefe': (s, out, t) => {
    s.hiss(out, t, { filter: 'lowpass', freq: 1800, to: 90, dur: 1.4, gain: 0.5, attack: 0.02 });
    s.tone(out, t, { type: 'sawtooth', freq: 130, to: 32, dur: 1.3, gain: 0.22, lowpass: 700 });
    s.tone(out, t, { type: 'sine', freq: 62, to: 30, dur: 1.2, gain: 0.5 });
  },
  obra: (s, out, t) => {
    for (const offset of [0, 0.16, 0.32]) {
      s.tone(out, t + offset, { type: 'sine', freq: 140, to: 55, dur: 0.13, gain: 0.45 });
      s.hiss(out, t + offset, { filter: 'lowpass', freq: 700, dur: 0.08, gain: 0.25 });
    }
  },
  cuerno: (s, out, t) => {
    // Dos toques de cuerno grave, con una quinta encima y algo de vibrato.
    for (const [start, length] of [[0, 1.1], [1.35, 1.7]]) {
      for (const [freq, gain] of [[hz(45), 0.22], [hz(45) * 1.004, 0.18], [hz(52), 0.1]]) {
        s.tone(out, t + start, {
          type: 'sawtooth',
          freq: freq * 0.94,
          to: freq,
          dur: length,
          gain,
          attack: 0.22,
          lowpass: 850,
        });
      }
    }
  },
  cosecha: (s, out, t) => {
    s.tone(out, t, { type: 'triangle', freq: hz(76), dur: 0.22, gain: 0.16 });
    s.tone(out, t + 0.06, { type: 'triangle', freq: hz(81), dur: 0.3, gain: 0.14 });
  },
  compra: (s, out, t) => {
    s.tone(out, t, { type: 'square', freq: hz(83), dur: 0.08, gain: 0.12 });
    s.tone(out, t + 0.07, { type: 'square', freq: hz(88), dur: 0.32, gain: 0.12 });
  },
  error: (s, out, t) => {
    s.tone(out, t, { type: 'square', freq: 190, to: 150, dur: 0.12, gain: 0.08, lowpass: 1400 });
    s.tone(out, t + 0.14, { type: 'square', freq: 170, to: 130, dur: 0.16, gain: 0.08, lowpass: 1400 });
  },
  herido: (s, out, t) => {
    s.tone(out, t, { type: 'sawtooth', freq: 480, to: 200, dur: 0.38, gain: 0.2, lowpass: 1500 });
    s.hiss(out, t, { filter: 'bandpass', freq: 1200, dur: 0.12, gain: 0.32 });
  },
  cabana: (s, out, t) => {
    s.tone(out, t, { type: 'sine', freq: 95, to: 40, dur: 0.28, gain: 0.55 });
    s.hiss(out, t, { filter: 'lowpass', freq: 650, to: 200, dur: 0.22, gain: 0.35 });
  },
  amanecer: (s, out, t) => {
    [72, 76, 79, 84].forEach((note, i) => {
      s.tone(out, t + i * 0.14, { type: 'triangle', freq: hz(note), dur: 1.4, gain: 0.12, attack: 0.02 });
    });
  },
  victoria: (s, out, t) => {
    [60, 64, 67, 72].forEach((note, i) => {
      s.tone(out, t + i * 0.16, { type: 'square', freq: hz(note), dur: 0.3, gain: 0.07, lowpass: 2400 });
    });
    for (const note of [60, 64, 67, 72]) {
      s.tone(out, t + 0.72, { type: 'triangle', freq: hz(note), dur: 2.2, gain: 0.1, attack: 0.04 });
    }
  },
  derrota: (s, out, t) => {
    [57, 53, 50, 45].forEach((note, i) => {
      s.tone(out, t + i * 0.45, {
        type: 'sawtooth',
        freq: hz(note),
        dur: i === 3 ? 2.6 : 0.6,
        gain: 0.12,
        attack: 0.05,
        lowpass: 900,
      });
    });
  },
  click: (s, out, t) => {
    s.tone(out, t, { type: 'square', freq: 1250, dur: 0.03, gain: 0.05 });
  },
};

function readMuted(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

let board: SoundBoard | null = null;

/**
 * El sonido del juego, o null si el navegador no tiene Web Audio (Phaser cae
 * entonces a HTML5 Audio o a nada, y sin contexto no hay qué sintetizar).
 */
export function soundFor(scene: Phaser.Scene): SoundBoard | null {
  if (board) return board;
  const manager = scene.sound;
  if (!(manager instanceof Phaser.Sound.WebAudioSoundManager)) return null;
  board = new SoundBoard(manager.context);
  return board;
}

/** Si el jugador silenció el juego, aun antes de que exista el sonido. */
export function isMuted(): boolean {
  return board ? board.muted : readMuted();
}

export type { SoundBoard };
