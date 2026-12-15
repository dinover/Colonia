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
 * Letras. Serif para lo que se lee de lejos (títulos, números grandes) y una
 * sans limpia para el texto chico: la monoespaciada de antes era lo que más
 * hacía ver al HUD como una consola.
 */
export const FONT = {
  display: '"Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif',
  body: '"Trebuchet MS", "Segoe UI", Tahoma, sans-serif',
};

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
  return {
    fontFamily: size >= 18 ? FONT.display : FONT.body,
    fontSize: `${size}px`,
    color: COLOR.ink,
    // Con `pixelArt: true` el texto se escala sin suavizar: a doble resolución
    // se ve nítido y no pixelado.
    resolution: 2,
    ...extra,
  };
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

/** Lado de un ícono en pantalla: 16 px de textura a la escala de la interfaz. */
export const ICON_SIZE = 32;

/**
 * Un ícono que no está en `ui-iconos`: el cuadro número `frame` de una tira
 * horizontal de cuadros de 16 px. El camino usa su propio tile, que se
 * reconoce mejor que cualquier dibujo.
 */
export interface IconRef {
  key: string;
  frame: number;
}

/**
 * Un ícono a la escala de la interfaz, o null si el arte no está: quien lo usa
 * tiene que verse bien sin él, porque sin la tanda 5 el juego igual arranca.
 */
export function iconImage(
  scene: Phaser.Scene,
  x: number,
  y: number,
  icon: number | IconRef,
): Phaser.GameObjects.Image | null {
  if (typeof icon === 'number') {
    if (!scene.textures.exists('ui-iconos')) return null;
    return scene.add.image(x, y, 'ui-iconos', icon).setScale(ICON_SIZE / 16);
  }
  if (!scene.textures.exists(icon.key)) return null;
  // Las hojas de terreno se cargan como imagen entera (las corta `Tileset`), así
  // que el cuadro se agrega acá la primera vez que alguien lo pide.
  const texture = scene.textures.get(icon.key);
  const name = `icono-${icon.frame}`;
  if (!texture.has(name)) texture.add(name, 0, icon.frame * 16, 0, 16, 16);
  return scene.add.image(x, y, icon.key, name).setScale(ICON_SIZE / 16);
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
const BUTTON_FRAME: Partial<Record<PanelKind, number>> = {
  boton: 0,
  'boton-hover': 1,
  'boton-activo': 2,
  'boton-apagado': 3,
};

/** Borde de los nine-slice, en píxeles de la textura. */
const SLICE = 4;
/**
 * Escala del arte de interfaz. El HUD no tiene zoom, así que un píxel de
 * textura a x1 sería un tercio del píxel del mundo y se vería de otro juego.
 */
const UI_PIXEL = 2;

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
      if (this.kind !== 'panel' && frame !== undefined) this.slice.setFrame(frame);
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

export interface ButtonOptions {
  width: number;
  height: number;
  label: string;
  /** Texto chico a la derecha: un precio, un contador. */
  detail?: string;
  /** Letra del atajo de teclado, se muestra en la esquina. */
  hotkey?: string;
  /** Lo que aparece al pasar el mouse. */
  tooltip?: string;
  /** Cuadro de `ui-iconos`, o de otra hoja. Sin `label`, el botón es solo el ícono. */
  icon?: number | IconRef;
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
  private readonly bg: Panel;
  private readonly labelText: Phaser.GameObjects.Text;
  private readonly detailText: Phaser.GameObjects.Text | null = null;
  private readonly keyText: Phaser.GameObjects.Text | null = null;
  private readonly iconImage: Phaser.GameObjects.Image | null = null;
  private readonly options: ButtonOptions;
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

    this.bg = new Panel(scene, 0, 0, width, height, 'boton');
    this.add(this.bg);

    // El ícono va a la izquierda y corre el texto; si no hay texto, va centrado.
    if (options.icon !== undefined) {
      const alone = options.label === '';
      this.iconImage = iconImage(scene, alone ? 0 : -width / 2 + 4 + ICON_SIZE / 2, 0, options.icon);
      if (this.iconImage) this.add(this.iconImage);
    }
    const indent = this.iconImage && options.label !== '' ? ICON_SIZE + 4 : 0;

    const hasDetail = options.detail !== undefined;
    this.labelText = scene.add
      .text(hasDetail ? -width / 2 + 12 + indent : indent / 2, 0, options.label, textStyle(size, { fontStyle: 'bold' }))
      .setOrigin(hasDetail ? 0 : 0.5, 0.5)
      .setShadow(0, 1, '#000000', 0, false, true);
    this.add(this.labelText);

    if (hasDetail) {
      this.detailText = scene.add
        .text(width / 2 - (options.hotkey ? 22 : 12), 0, options.detail ?? '', textStyle(size, { color: COLOR.gold }))
        .setOrigin(1, 0.5);
      this.add(this.detailText);
    }

    if (options.hotkey) {
      this.keyText = scene.add
        .text(width / 2 - 5, -height / 2 + 3, options.hotkey, textStyle(10, { color: COLOR.muted }))
        .setOrigin(1, 0);
      this.add(this.keyText);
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

  get tooltip(): string | undefined {
    return this.options.tooltip;
  }

  /** Lo mismo que un click: lo usan los atajos de teclado. */
  press(): void {
    if (!this.visible) return;
    soundFor(this.scene)?.play(this.disabled ? 'error' : 'click');
    // Se hunde un píxel y vuelve: el click se siente aunque no cambie nada.
    this.scene.tweens.add({ targets: this.bg, y: { from: 1, to: 0 }, duration: 90 });
    this.options.onClick();
  }

  setIcon(frame: number): this {
    this.iconImage?.setFrame(frame);
    return this;
  }

  setLabel(label: string): this {
    this.labelText.setText(label);
    return this;
  }

  setDetail(detail: string): this {
    this.detailText?.setText(detail);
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
    this.bg.setKind(kind);
    this.labelText.setColor(this.disabled ? COLOR.faint : this.selected ? COLOR.gold : COLOR.ink);
    this.detailText?.setColor(this.disabled ? COLOR.faint : COLOR.gold);
    this.iconImage?.setAlpha(this.disabled ? 0.45 : 1);
  }
}
