/**
 * Piezas comunes de interfaz: paleta, letras, panel y botón.
 *
 * El HUD, el título y el cartel final las comparten para que el juego tenga
 * una sola cara. Antes cada escena armaba sus botones con `Text` y un color de
 * fondo distinto, y el conjunto se veía como cuatro juegos pegados.
 *
 * Los paneles y botones se dibujan con `Graphics` mientras no haya arte: si
 * existen las texturas `ui-panel` y `ui-boton` (ver `PROMPT-ASSETS-TANDA-5.md`)
 * se usan como nine-slice y el dibujo por código queda de respaldo, igual que
 * pasa con la antorcha en `render/fx.ts`.
 */

import Phaser from 'phaser';
import { soundFor } from '../audio/sound';

/**
 * Letras: Press Start 2P (OFL, `public/assets/fonts`), la misma para todo, para
 * que la interfaz sea del mismo pixelart que el mapa. La Palatino de antes
 * hacía ver al HUD como de otro juego, y Pixelify Sans se descartó porque su 5
 * es igual a la S. La carga `main.ts` antes de arrancar Phaser; si falla,
 * queda la sans del sistema.
 */
const PIXEL = '"Press Start 2P", "Trebuchet MS", "Segoe UI", sans-serif';
export const FONT = {
  display: PIXEL,
  body: PIXEL,
};

/**
 * Press Start 2P dibuja las mayúsculas con tilde como minúsculas: "DÍA" sale
 * "DíA" y "Úrsula", "úrsula". Se les saca la tilde a todos los textos, en
 * un solo lugar para que los nuevos lo hereden. La Ñ queda: sin la tilde es
 * otra palabra, y aunque salga chica se lee.
 */
const PLAIN_CAPS: Record<string, string> = { Á: 'A', É: 'E', Í: 'I', Ó: 'O', Ú: 'U' };
const plainCaps = (value: string) => value.replace(/[ÁÉÍÓÚ]/g, (c) => PLAIN_CAPS[c]);
const originalSetText = Phaser.GameObjects.Text.prototype.setText;
Phaser.GameObjects.Text.prototype.setText = function (this: Phaser.GameObjects.Text, value: string | string[]) {
  const fixed = Array.isArray(value) ? value.map(plainCaps) : typeof value === 'string' ? plainCaps(value) : value;
  return originalSetText.call(this, fixed);
};

/**
 * Tamaño real de la letra para un tamaño pedido. Los llamados siguen pidiendo
 * los tamaños de la letra de antes y acá se traducen: Press Start 2P está
 * dibujada en una grilla de 8 px y solo queda nítida en múltiplos de 8. El
 * texto corrido va a 12, que despareja apenas algún píxel pero se lee mucho
 * mejor que a 8; los rótulos chicos sí van a 8.
 */
export function pixelSize(size: number): number {
  if (size <= 11) return 8;
  if (size <= 15) return 12;
  if (size <= 20) return 16;
  if (size <= 30) return 24;
  if (size <= 50) return 32;
  return 40;
}

/** Colores de la interfaz: madera oscura, pergamino y oro, nada saturado. */
export const COLOR = {
  ink: '#f2e6cc',
  muted: '#a8977c',
  faint: '#6f6252',
  gold: '#f0c45c',
  good: '#9fd27a',
  bad: '#e8735f',
  night: '#9cc0e8',
  panel: 0x1d1512,
  panelEdge: 0x0b0706,
  bevelLight: 0x6e5338,
  bevelDark: 0x2e221b,
  trim: 0xb88a48,
};

/** Estilo de texto con las letras y la tinta de la casa, a doble resolución. */
export function textStyle(
  size: number,
  extra: Phaser.Types.GameObjects.Text.TextStyle = {},
): Phaser.Types.GameObjects.Text.TextStyle {
  const px = pixelSize(size);
  return {
    fontFamily: FONT.body,
    fontSize: `${px}px`,
    color: COLOR.ink,
    // Con `pixelArt: true` el texto se escala sin suavizar: a doble resolución
    // se ve nítido y no pixelado.
    resolution: 2,
    ...extra,
    // La letra es de una línea pegada a la otra: sin aire, los párrafos se apelmazan.
    lineSpacing: Math.max(extra.lineSpacing ?? 0, Math.round(px / 2)),
    // No trae negrita ni cursiva: el navegador las inventaría engordando o
    // inclinando los píxeles. Los títulos se distinguen por tamaño y color.
    fontStyle: '',
    // Ya es monoespaciada y con aire entre letras: separarlas más rompe la grilla.
    letterSpacing: 0,
  };
}

/**
 * Baja el texto de tamaño en tamaño de la grilla hasta que entre en `maxWidth`.
 * Esta letra es el doble de ancha que la de antes: una línea que entra en una
 * ventana grande puede no entrar en una angosta. Por debajo de 8 no baja.
 */
export function fitText(text: Phaser.GameObjects.Text, maxWidth: number): Phaser.GameObjects.Text {
  // El tamaño de arranque queda guardado: un texto que cambia vuelve a probar
  // desde ahí, si no un mensaje largo lo dejaría chico para siempre.
  const start = (text.getData('fitBase') as number | undefined) ?? parseInt(String(text.style.fontSize), 10);
  text.setData('fitBase', start);
  for (const px of [40, 32, 24, 16, 12, 8]) {
    if (px > start) continue;
    text.setFontSize(px);
    if (text.width <= maxWidth) break;
  }
  return text;
}

/** Cuadros de `ui-iconos.png`, en el orden del pedido de la tanda 5. */
export const ICON = {
  oro: 0,
  aldeanos: 1,
  comida: 2,
  dia: 3,
  noche: 4,
  cabana: 5,
  oleada: 6,
  guardia: 7,
  torreta: 8,
  borrar: 9,
  sonido: 10,
  mudo: 11,
} as const;

/** Cuadros de `ui-iconos-grandes.png` (24x24), en el orden de la tanda 8. */
export const BIG = {
  oro: 0,
  aldeanos: 1,
  comidaVacia: 2,
  comidaPoca: 3,
  comidaBien: 4,
  comidaLlena: 5,
  sumar: 6,
  cultivo: 7,
  camino: 8,
  torreta: 9,
  borrar: 10,
  prioridades: 11,
  registro: 12,
  guardias: 13,
  cabana: 14,
  cabanaDanada: 15,
  cabanaRuinas: 16,
  calma: 17,
  bulliciosa: 18,
  enemigos: 19,
} as const;

/** Cuadros de `ui-iconos-chicos.png` (16x16). */
export const SMALL = { limpiar: 0, arar: 1, sembrar: 2, cosechar: 3, pausa: 4 } as const;

/** Un cuadro de cualquier hoja de íconos. */
export interface IconRef {
  key: string;
  frame: number;
}

export const bigIcon = (frame: number): IconRef => ({ key: 'ui-iconos-grandes', frame });
export const smallIcon = (frame: number): IconRef => ({ key: 'ui-iconos-chicos', frame });

/** Un ícono a la escala de la interfaz. */
export function iconImage(scene: Phaser.Scene, x: number, y: number, icon: IconRef): Phaser.GameObjects.Image {
  return scene.add.image(x, y, icon.key, icon.frame).setScale(UI_PIXEL);
}

/**
 * Lo que dice un cartel de ayuda: nombre, una línea corta y las teclas. Es lo
 * que reemplaza a los rótulos de la barra, así que el nombre va siempre.
 */
export interface Tip {
  title: string;
  text?: string;
  keys?: string[];
}

export type PanelKind = 'panel' | 'boton' | 'boton-hover' | 'boton-activo' | 'boton-apagado';

/** Cómo se pinta cada variante cuando no hay textura. */
const PANEL_LOOK: Record<PanelKind, { fill: number; alpha: number; light: number; dark: number; trim?: number }> = {
  panel: { fill: COLOR.panel, alpha: 0.9, light: COLOR.bevelLight, dark: COLOR.bevelDark },
  boton: { fill: 0x3a2a1f, alpha: 1, light: 0x8a6a46, dark: 0x22170f },
  'boton-hover': { fill: 0x4c3626, alpha: 1, light: 0xb08a5a, dark: 0x2a1d13 },
  'boton-activo': { fill: 0x5a3e22, alpha: 1, light: 0xe0b060, dark: 0x2a1d13, trim: 0xf0c45c },
  'boton-apagado': { fill: 0x2a221e, alpha: 0.95, light: 0x463a30, dark: 0x1a1412 },
};

/** Frame de `ui-boton` que corresponde a cada estado, si llega el arte. */
const BUTTON_FRAME: Record<PanelKind, number> = {
  panel: 0,
  boton: 0,
  'boton-hover': 1,
  'boton-activo': 2,
  'boton-apagado': 3,
};

/** Borde de los nine-slice, en píxeles de la textura. */
export const SLICE = 4;
/**
 * Escala del arte de interfaz. El HUD no tiene zoom, así que un píxel de
 * textura a x1 sería un tercio del píxel del mundo y se vería de otro juego.
 */
export const UI_PIXEL = 2;

/**
 * Un rectángulo con marco. Con textura es un nine-slice; sin textura se dibuja:
 * borde oscuro, bisel claro arriba y oscuro abajo, y remaches de bronce en las
 * esquinas. El origen es el centro, como el resto de los objetos de Phaser.
 */
export class Panel extends Phaser.GameObjects.Container {
  private kind: PanelKind;
  private boxW: number;
  private boxH: number;
  private readonly graphics: Phaser.GameObjects.Graphics | null = null;
  private readonly slice: Phaser.GameObjects.NineSlice | null = null;

  constructor(scene: Phaser.Scene, x: number, y: number, w: number, h: number, kind: PanelKind = 'panel') {
    super(scene, x, y);
    this.kind = kind;
    this.boxW = w;
    this.boxH = h;

    const key = kind === 'panel' ? 'ui-panel' : 'ui-boton';
    if (scene.textures.exists(key)) {
      const frame = kind === 'panel' ? undefined : BUTTON_FRAME[kind];
      this.slice = scene.add
        .nineslice(0, 0, key, frame, w / UI_PIXEL, h / UI_PIXEL, SLICE, SLICE, SLICE, SLICE)
        .setScale(UI_PIXEL);
      this.add(this.slice);
    } else {
      this.graphics = scene.add.graphics();
      this.add(this.graphics);
    }
    this.redraw();
    scene.add.existing(this);
  }

  setKind(kind: PanelKind): this {
    if (kind === this.kind) return this;
    this.kind = kind;
    this.redraw();
    return this;
  }

  resize(w: number, h: number): this {
    if (w === this.boxW && h === this.boxH) return this;
    this.boxW = w;
    this.boxH = h;
    this.redraw();
    return this;
  }

  get panelWidth(): number {
    return this.boxW;
  }

  get panelHeight(): number {
    return this.boxH;
  }

  private redraw(): void {
    if (this.slice) {
      this.slice.setSize(this.boxW / UI_PIXEL, this.boxH / UI_PIXEL);
      const frame = BUTTON_FRAME[this.kind];
      if (this.kind !== 'panel') this.slice.setFrame(frame);
      return;
    }

    const g = this.graphics!;
    const look = PANEL_LOOK[this.kind];
    const x = -Math.round(this.boxW / 2);
    const y = -Math.round(this.boxH / 2);
    const w = this.boxW;
    const h = this.boxH;
    g.clear();

    // Sombra corta abajo: despega el panel del mapa sin ensuciar.
    g.fillStyle(0x000000, 0.35);
    g.fillRect(x + 2, y + 3, w, h);

    g.fillStyle(COLOR.panelEdge, 1);
    g.fillRect(x, y, w, h);
    g.fillStyle(look.fill, look.alpha);
    g.fillRect(x + 1, y + 1, w - 2, h - 2);

    // Bisel: una línea clara arriba y a la izquierda, una oscura abajo.
    g.fillStyle(look.light, 0.9);
    g.fillRect(x + 2, y + 2, w - 4, 1);
    g.fillRect(x + 2, y + 2, 1, h - 4);
    g.fillStyle(look.dark, 1);
    g.fillRect(x + 2, y + h - 3, w - 4, 1);
    g.fillRect(x + w - 3, y + 2, 1, h - 4);

    if (look.trim !== undefined) {
      g.lineStyle(1, look.trim, 1);
      g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }

    // Remaches: el detalle que lo hace madera con herrajes y no un div.
    if (this.kind === 'panel') {
      g.fillStyle(COLOR.trim, 1);
      for (const [cx, cy] of [[x + 4, y + 4], [x + w - 6, y + 4], [x + 4, y + h - 6], [x + w - 6, y + h - 6]]) {
        g.fillRect(cx, cy, 2, 2);
      }
    }
  }
}

/** Color de las tiritas de `ui-etiqueta` en cada estado. */
const TAG_STRING = 0xc99a63;
const TAG_STRING_OFF = 0x5b524b;

export interface ButtonOptions {
  width: number;
  height: number;
  label: string;
  /** Reemplaza al texto: el botón es solo el dibujo. */
  icon?: IconRef;
  /** El cuadrado grande de las órdenes (`ui-orden`, 64x64), que no se estira. */
  plate?: boolean;
  /** Precio en una etiqueta colgada abajo. En rojo si el botón está apagado. */
  price?: string;
  fontSize?: number;
  onClick: () => void;
}

/**
 * Botón con estados: normal, encima, apretado, activo (un modo prendido) y
 * apagado (no alcanza la plata). Al pasar el mouse marca `uiHover` en el
 * registry: el puntero también le llega a la escena del mundo, y sin ese flag
 * un click en el botón además dibujaría un área debajo.
 */
export class UiButton extends Phaser.GameObjects.Container {
  private readonly bg: Panel | Phaser.GameObjects.Image;
  private readonly labelText: Phaser.GameObjects.Text;
  private readonly tag: Phaser.GameObjects.NineSlice | null = null;
  private readonly priceText: Phaser.GameObjects.Text | null = null;
  private readonly strings: Phaser.GameObjects.Rectangle[] = [];
  private readonly iconImage: Phaser.GameObjects.Image | null = null;
  private readonly options: ButtonOptions;
  /** Ancho que le queda al texto: `setLabel` lo vuelve a ajustar a esto. */
  private labelRoom = 0;
  private hovered = false;
  // No se llama `active`: ese campo es de GameObject y apagarlo frena el objeto.
  private selected = false;
  private disabled = false;
  /** Avisa al HUD que hay que mostrar u ocultar la ayuda de este botón. */
  onHover: ((button: UiButton, over: boolean) => void) | null = null;

  constructor(scene: Phaser.Scene, x: number, y: number, options: ButtonOptions) {
    super(scene, x, y);
    this.options = options;
    const { width, height } = options;
    const size = options.fontSize ?? 15;

    this.bg = options.plate
      ? scene.add.image(0, 0, 'ui-orden', 0).setScale(UI_PIXEL)
      : new Panel(scene, 0, 0, width, height, 'boton');
    this.add(this.bg);

    if (options.icon) {
      this.iconImage = iconImage(scene, 0, 0, options.icon);
      this.add(this.iconImage);
    }

    this.labelText = scene.add
      .text(0, 0, options.label, textStyle(size))
      .setOrigin(0.5)
      .setShadow(0, 1, '#000000', 0, false, true);
    this.add(this.labelText);
    this.labelRoom = width - 16;
    fitText(this.labelText, this.labelRoom);

    if (options.price !== undefined) {
      // La etiqueta cuelga del botón a la altura de los números de la barra. Sus
      // tiritas miden dos píxeles y no llegan: se alargan con estas.
      this.strings = [0, 1].map(() => scene.add.rectangle(0, height / 2, UI_PIXEL, 10, TAG_STRING).setOrigin(0, 0));
      this.add(this.strings);
      this.tag = scene.add
        .nineslice(0, height / 2 + 22, 'ui-etiqueta', 0, 32, 12, SLICE, SLICE, SLICE, SLICE)
        .setScale(UI_PIXEL);
      this.priceText = scene.add.text(0, height / 2 + 25, '', textStyle(16)).setOrigin(0.5);
      this.add([this.tag, this.priceText]);
      this.setPrice(options.price);
    }

    this.setSize(width, height);
    this.setInteractive({ useHandCursor: true });
    this.on('pointerover', () => {
      this.hovered = true;
      scene.registry.set('uiHover', true);
      this.refresh();
      this.onHover?.(this, true);
    });
    this.on('pointerout', () => {
      this.hovered = false;
      scene.registry.set('uiHover', false);
      this.y = Math.round(this.y);
      this.refresh();
      this.onHover?.(this, false);
    });
    this.on('pointerdown', () => this.press());
    // Si la escena se va con el mouse encima (EMPEZAR cambia de escena en el
    // click), nunca llega el pointerout y el mundo quedaba sin poder dibujar.
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      if (this.hovered) scene.registry.set('uiHover', false);
    });

    scene.add.existing(this);
  }

  /** Lo mismo que un click: lo usan los atajos de teclado. */
  press(): void {
    if (!this.visible) return;
    this.nudge();
    this.options.onClick();
  }

  /** Suena y se hunde un píxel: el click se siente aunque no cambie nada. */
  nudge(): void {
    soundFor(this.scene)?.play(this.disabled ? 'error' : 'click');
    this.scene.tweens.add({ targets: this.bg, y: { from: 1, to: 0 }, duration: 90 });
  }

  setIcon(frame: number): this {
    this.iconImage?.setFrame(frame);
    return this;
  }

  setLabel(label: string): this {
    fitText(this.labelText.setText(label), this.labelRoom);
    return this;
  }

  setPrice(price: string): this {
    if (!this.tag || !this.priceText || this.priceText.text === price) return this;
    this.priceText.setText(price);
    // En píxeles de textura: el texto más el borde de cada lado.
    const width = Math.round(this.priceText.width / UI_PIXEL) + SLICE * 2 + 2;
    this.tag.setSize(width, 12);
    // Van en la tercera columna de cada lado, como en la hoja.
    this.strings.forEach((s, i) => (s.x = (i === 0 ? 2 - width / 2 : width / 2 - 3) * UI_PIXEL));
    return this;
  }

  /** Modo prendido: el botón queda marcado con borde de oro. */
  setSelected(selected: boolean): this {
    this.selected = selected;
    this.refresh();
    return this;
  }

  /**
   * Sin plata o sin sentido ahora. Se puede seguir apretando: así el juego
   * puede decir por qué no, en vez de que el click no haga nada.
   */
  setDisabled(disabled: boolean): this {
    if (disabled === this.disabled) return this;
    this.disabled = disabled;
    this.refresh();
    return this;
  }

  private refresh(): void {
    const kind: PanelKind = this.disabled
      ? 'boton-apagado'
      : this.selected
        ? 'boton-activo'
        : this.hovered
          ? 'boton-hover'
          : 'boton';
    if (this.bg instanceof Panel) this.bg.setKind(kind);
    else {
      // Una orden elegida se ve elegida aunque no alcance la plata: es lo que
      // va a hacer el mouse. Que no alcanza lo dice el precio en rojo.
      this.bg.setFrame(this.selected ? BUTTON_FRAME['boton-activo'] : BUTTON_FRAME[kind]);
    }
    this.labelText.setColor(this.disabled ? COLOR.faint : this.selected ? COLOR.gold : COLOR.ink);
    if (this.disabled && !this.selected) this.iconImage?.setTint(0x6e6864);
    else this.iconImage?.clearTint();
    this.tag?.setFrame(this.disabled ? 1 : 0);
    for (const s of this.strings) s.setFillStyle(this.disabled ? TAG_STRING_OFF : TAG_STRING);
    this.priceText?.setColor(this.disabled ? COLOR.bad : COLOR.ink);
  }
}
