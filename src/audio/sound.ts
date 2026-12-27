/**
 * Sonido del juego, sintetizado entero con Web Audio.
 *
 * No hay archivos: cada efecto se arma con osciladores y ruido filtrado, y la
 * música se genera nota por nota. Así no hay nada que bajar ni licencias que
 * cuidar, y el juego entero sigue siendo código más PNGs.
 *
 * El timbre busca algo de leyenda y no de consola vieja: senos y triángulos en
 * vez de ondas cuadradas, una reverb larga y un filtro general que corta los
 * agudos. La primera versión sonaba a 8 bits y cansaba a la media hora; lo que
 * cansa son los agudos y los bordes duros, no el volumen.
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
  | 'honda'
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
  honda: 0.05,
  muerte: 0.08,
  cosecha: 0.15,
  cabana: 0.12,
  herido: 0.3,
  click: 0.04,
};

/**
 * Cuánto de cada efecto va a la reverb. Lo que es campana o anuncio (cosecha,
 * compra, cuerno, amanecer) queda flotando; lo que es golpe tiene que ser seco
 * o la pelea se vuelve una masa.
 */
const REVERB_SEND: Partial<Record<Sfx, number>> = {
  cosecha: 0.6,
  compra: 0.6,
  cuerno: 0.55,
  amanecer: 0.8,
  victoria: 0.7,
  derrota: 0.7,
  'muerte-jefe': 0.4,
  error: 0.25,
};
const DEFAULT_REVERB_SEND = 0.12;

const STORAGE_KEY = 'colonia-silencio';

/** Hz de una nota MIDI. Las escalas de la música se escriben en MIDI. */
const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** Segundos por paso de la música de día: lenta, para que respire. */
const DAY_STEP = 0.5;
/** Pasos que dura cada acorde del día: dos compases de cuatro. */
const DAY_CHORD_STEPS = 16;

/**
 * Progresión del día: Fmaj7, G6, Em7, Am7. Todo en notas blancas, sin un solo
 * choque, pero con séptimas y sextas: eso es lo que la saca de canción
 * infantil y la lleva a algo de leyenda.
 */
const DAY_CHORDS = [
  { bass: 41, pad: [53, 57, 60, 64] },
  { bass: 43, pad: [55, 59, 62, 64] },
  { bass: 40, pad: [55, 59, 62, 64] },
  { bass: 45, pad: [57, 60, 64, 67] },
];

/** Notas de la melodía: do mayor de do4 a re5. Más arriba empieza a picar. */
const MELODY_SCALE = [60, 62, 64, 65, 67, 69, 71, 72, 74];

/**
 * Motivos de la melodía: [grados sobre el ancla, pasos que dura]; `null` es
 * silencio. Una melodía que se recuerda repite; una que elige nota por nota al
 * azar nunca termina de decir nada, que era el problema de la versión anterior.
 */
type Motif = [number | null, number][];
const MOTIFS: Record<string, Motif> = {
  sube: [[0, 2], [1, 1], [2, 1], [1, 4]],
  baja: [[2, 3], [1, 1], [0, 4]],
  arco: [[0, 1], [2, 1], [4, 2], [3, 2], [2, 2]],
  cae: [[4, 2], [3, 2], [1, 2], [0, 2]],
  calla: [[null, 8]],
};
/**
 * Una frase cada medio acorde: pregunta, silencio, respuesta. Se recorre en
 * vueltas de 32 segundos y cada tanto cambia una frase para que no sea un loop.
 */
const DAY_FORM = ['sube', 'calla', 'baja', 'calla', 'arco', 'cae', 'sube', 'calla'];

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
  private readonly reverb: GainNode;
  private readonly noise: AudioBuffer;
  private readonly last = new Map<Sfx, number>();
  private readonly buses: Record<MusicBus, Bus>;
  private listener: (() => Listener) | null = null;
  private mood: Mood = 'silencio';
  /** La frase de la melodía que está sonando: [paso en que arranca, nota]. */
  private phrase: [number, number, number][] = [];
  private droneStarted = false;
  private mutedFlag: boolean;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.mutedFlag = readMuted();

    // Un pasabajos general: ningún sonido del juego necesita lo que hay arriba
    // de esto, y es lo que más cansa en una partida larga.
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = AUDIO.lowpassHz;
    tone.Q.value = 0.5;
    tone.connect(ctx.destination);

    this.master = ctx.createGain();
    this.master.gain.value = this.mutedFlag ? 0 : AUDIO.master;
    this.master.connect(tone);

    this.reverb = ctx.createGain();
    const convolver = ctx.createConvolver();
    convolver.buffer = this.impulse(AUDIO.reverbSeconds);
    this.reverb.connect(convolver).connect(this.master);

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = AUDIO.sfx;
    this.sfxBus.connect(this.master);

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = AUDIO.music;
    this.musicBus.connect(this.master);

    const bus = (wet: number): Bus => {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(this.musicBus);
      if (wet > 0) {
        const send = ctx.createGain();
        send.gain.value = wet * AUDIO.music;
        gain.connect(send).connect(this.reverb);
      }
      return { gain, next: 0, step: 0 };
    };
    // La noche y la oleada quedan secas: la noche ya sonaba bien así.
    this.buses = { dia: bus(0.9), noche: bus(0), oleada: bus(0) };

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

    const send = this.ctx.createGain();
    send.gain.value = (REVERB_SEND[sfx] ?? DEFAULT_REVERB_SEND) * AUDIO.sfx;
    pan.connect(send).connect(this.reverb);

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

  /**
   * Respuesta de una sala grande hecha a mano: ruido que se apaga solo, más
   * oscuro a medida que se apaga (los agudos mueren antes, como en una sala de
   * piedra de verdad). Estéreo con ruido distinto por canal, para que abra.
   */
  private impulse(seconds: number): AudioBuffer {
    const rate = this.ctx.sampleRate;
    const length = Math.floor(rate * seconds);
    const buffer = this.ctx.createBuffer(2, length, rate);
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      let smooth = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        // El filtro de un polo se cierra con el tiempo: brillo al principio, nada al final.
        const k = 0.5 - 0.42 * t;
        smooth += k * (Math.random() * 2 - 1 - smooth);
        data[i] = smooth * (1 - t) ** 2.5;
      }
    }
    return buffer;
  }

  // --- Primitivas ----------------------------------------------------------

  /**
   * Un oscilador con envolvente. Sin `release` la caída es exponencial desde
   * el pico (golpes, campanas); con `release` se sostiene y se suelta al final
   * (acordes de fondo).
   */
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
      release?: number;
      lowpass?: number;
      detune?: number;
    },
  ): void {
    const osc = this.ctx.createOscillator();
    osc.type = opts.type;
    osc.frequency.setValueAtTime(opts.freq, at);
    if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, at + opts.dur);
    if (opts.detune) osc.detune.value = opts.detune;

    const env = this.envelope(at, opts.dur, opts.gain, opts.attack ?? 0.005, opts.release);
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

  /**
   * Una campana suave: el seno y un parcial una octava arriba que se apaga
   * antes. Es la voz de la melodía y de todo lo que es buena noticia.
   */
  bell(out: AudioNode, at: number, midi: number, gain: number, dur = 2.2): void {
    const f = hz(midi);
    this.tone(out, at, { type: 'sine', freq: f, dur, gain, attack: 0.02 });
    this.tone(out, at, { type: 'sine', freq: f * 2, dur: dur * 0.35, gain: gain * 0.22, attack: 0.01 });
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

  private envelope(at: number, dur: number, peak: number, attack: number, release?: number): GainNode {
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.linearRampToValueAtTime(peak, at + attack);
    if (release !== undefined) {
      env.gain.setValueAtTime(peak, at + Math.max(attack, dur - release));
    }
    env.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(dur, attack + 0.01));
    return env;
  }

  // --- Música --------------------------------------------------------------

  private scheduleMusic(): void {
    const horizon = this.ctx.currentTime + 0.3;
    // Un bus apagado no programa notas: no se oirían y llenarían el grafo.
    const live = (bus: Bus) => bus.gain.gain.value > 0.001 || this.isTarget(bus);

    if (live(this.buses.dia)) this.run(this.buses.dia, horizon, DAY_STEP, (at, step) => this.dayStep(at, step));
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

  /**
   * Día: un colchón de acordes que entra despacio, un bajo redondo y una
   * melodía de campana que dice una frase y deja silencio para la respuesta.
   */
  private dayStep(at: number, step: number): void {
    const out = this.buses.dia.gain;
    const chord = DAY_CHORDS[Math.floor(step / DAY_CHORD_STEPS) % DAY_CHORDS.length];
    const chordSeconds = DAY_CHORD_STEPS * DAY_STEP;

    if (step % DAY_CHORD_STEPS === 0) {
      // Se pisan un poco con el acorde siguiente: el cambio es un fundido, no un corte.
      for (const note of chord.pad) {
        for (const detune of [-7, 7]) {
          this.tone(out, at, {
            type: 'triangle',
            freq: hz(note),
            dur: chordSeconds + 1.5,
            gain: 0.022,
            attack: 2.5,
            release: 2.5,
            lowpass: 1100,
            detune,
          });
        }
      }
      this.tone(out, at, { type: 'sine', freq: hz(chord.bass), dur: chordSeconds, gain: 0.13, attack: 0.4, release: 2 });
    }

    if (step % 8 === 0) this.phrase = this.nextPhrase(step, chord.pad[0] + 12);
    for (const [start, midi, length] of this.phrase) {
      if (start === step) this.bell(out, at, midi, 0.075, Math.max(1.6, length * DAY_STEP * 1.6));
    }
  }

  /** Arma la frase de ocho pasos que empieza en `step`, anclada en el acorde. */
  private nextPhrase(step: number, anchorMidi: number): [number, number, number][] {
    const slot = Math.floor(step / 8) % DAY_FORM.length;
    let name = DAY_FORM[slot];
    // Cada tanto una frase cambia por otra: el oído reconoce la forma pero no
    // llega a anticipar todo.
    if (name !== 'calla' && Math.random() < 0.25) {
      const others = Object.keys(MOTIFS).filter((key) => key !== 'calla' && key !== name);
      name = others[Phaser.Math.Between(0, others.length - 1)];
    }

    let anchor = 0;
    for (let i = 0; i < MELODY_SCALE.length; i++) {
      if (Math.abs(MELODY_SCALE[i] - anchorMidi) < Math.abs(MELODY_SCALE[anchor] - anchorMidi)) anchor = i;
    }

    const notes: [number, number, number][] = [];
    let at = step;
    for (const [degree, length] of MOTIFS[name]) {
      if (degree !== null) {
        const index = Phaser.Math.Clamp(anchor + degree, 0, MELODY_SCALE.length - 1);
        notes.push([at, MELODY_SCALE[index], length]);
      }
      at += length;
    }
    return notes;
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

  /**
   * Oleada: bombo, tambor y un ostinato que no para. Sin platillos: el
   * chasquido agudo de cada paso era lo primero que molestaba.
   */
  private waveStep(at: number, step: number): void {
    const out = this.buses.oleada.gain;
    const beat = step % 8;
    if (beat === 0 || beat === 4 || beat === 5) {
      this.tone(out, at, { type: 'sine', freq: 110, to: 40, dur: 0.34, gain: 0.34 });
    }
    if (beat === 2 || beat === 6) {
      this.tone(out, at, { type: 'triangle', freq: 170, to: 100, dur: 0.24, gain: 0.2 });
      this.hiss(out, at, { filter: 'bandpass', freq: 600, dur: 0.14, gain: 0.12 });
    }
    this.tone(out, at, {
      type: 'sawtooth',
      freq: hz(WAVE_RIFF[beat]),
      dur: 0.26,
      gain: 0.06,
      lowpass: 550,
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
    s.hiss(out, t, { filter: 'bandpass', freq: 1000 * pitch, to: 260, dur: 0.11, gain: 1.4, q: 1 });
    s.tone(out, t, { type: 'triangle', freq: 170 * pitch, to: 60, dur: 0.13, gain: 0.55, lowpass: 800 });
  },
  virote: (s, out, t) => {
    s.hiss(out, t, { filter: 'bandpass', freq: 900, to: 420, dur: 0.2, gain: 0.8, q: 1.5, attack: 0.03 });
    s.tone(out, t, { type: 'sine', freq: 560, to: 240, dur: 0.09, gain: 0.32 });
  },
  // Más corta y más suave que el virote: es un trapo que se suelta.
  honda: (s, out, t) => {
    s.hiss(out, t, { filter: 'bandpass', freq: 1500, to: 700, dur: 0.12, gain: 0.45, q: 1.2, attack: 0.02 });
  },
  muerte: (s, out, t) => {
    s.hiss(out, t, { filter: 'lowpass', freq: 900, to: 140, dur: 0.6, gain: 0.7, attack: 0.02 });
    s.tone(out, t, { type: 'triangle', freq: 200, to: 60, dur: 0.5, gain: 0.24, lowpass: 700 });
  },
  'muerte-jefe': (s, out, t) => {
    s.hiss(out, t, { filter: 'lowpass', freq: 1100, to: 80, dur: 1.5, gain: 0.6, attack: 0.02 });
    s.tone(out, t, { type: 'sawtooth', freq: 130, to: 32, dur: 1.3, gain: 0.2, lowpass: 500 });
    s.tone(out, t, { type: 'sine', freq: 62, to: 30, dur: 1.2, gain: 0.5 });
  },
  obra: (s, out, t) => {
    for (const offset of [0, 0.18, 0.36]) {
      s.tone(out, t + offset, { type: 'sine', freq: 130, to: 55, dur: 0.14, gain: 0.45 });
      s.hiss(out, t + offset, { filter: 'lowpass', freq: 500, dur: 0.08, gain: 0.25 });
    }
  },
  cuerno: (s, out, t) => {
    // Dos toques de cuerno grave, con una quinta encima.
    for (const [start, length] of [[0, 1.2], [1.45, 1.9]]) {
      for (const [freq, gain] of [[hz(45), 0.22], [hz(45) * 1.004, 0.18], [hz(52), 0.1]]) {
        s.tone(out, t + start, {
          type: 'sawtooth',
          freq: freq * 0.94,
          to: freq,
          dur: length,
          gain,
          attack: 0.25,
          lowpass: 650,
        });
      }
    }
  },
  cosecha: (s, out, t) => {
    s.bell(out, t, 69, 0.12, 1.4);
    s.bell(out, t + 0.11, 76, 0.07, 1.6);
  },
  compra: (s, out, t) => {
    [67, 72, 76].forEach((note, i) => s.bell(out, t + i * 0.1, note, 0.11, 2));
  },
  error: (s, out, t) => {
    s.tone(out, t, { type: 'triangle', freq: 220, to: 190, dur: 0.16, gain: 0.16, lowpass: 700 });
    s.tone(out, t + 0.16, { type: 'triangle', freq: 196, to: 150, dur: 0.22, gain: 0.16, lowpass: 700 });
  },
  herido: (s, out, t) => {
    s.tone(out, t, { type: 'triangle', freq: 400, to: 170, dur: 0.42, gain: 0.28, lowpass: 900 });
    s.hiss(out, t, { filter: 'bandpass', freq: 700, dur: 0.14, gain: 0.3 });
  },
  cabana: (s, out, t) => {
    s.tone(out, t, { type: 'sine', freq: 95, to: 40, dur: 0.28, gain: 0.55 });
    s.hiss(out, t, { filter: 'lowpass', freq: 550, to: 180, dur: 0.22, gain: 0.35 });
  },
  amanecer: (s, out, t) => {
    [60, 64, 67, 72].forEach((note, i) => s.bell(out, t + i * 0.22, note, 0.11, 2.8));
  },
  victoria: (s, out, t) => {
    [60, 64, 67, 72].forEach((note, i) => s.bell(out, t + i * 0.18, note, 0.12, 2.4));
    for (const note of [48, 55, 60, 64]) {
      s.tone(out, t + 0.7, {
        type: 'triangle',
        freq: hz(note),
        dur: 3.4,
        gain: 0.07,
        attack: 0.8,
        release: 1.6,
        lowpass: 1000,
      });
    }
  },
  derrota: (s, out, t) => {
    [57, 53, 50, 45].forEach((note, i) => {
      s.tone(out, t + i * 0.5, {
        type: 'triangle',
        freq: hz(note),
        dur: i === 3 ? 3 : 0.7,
        gain: 0.16,
        attack: 0.06,
        lowpass: 700,
      });
    });
  },
  click: (s, out, t) => {
    s.tone(out, t, { type: 'sine', freq: 520, to: 340, dur: 0.06, gain: 0.12 });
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
