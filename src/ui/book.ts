/**
 * El libro de la aldea: lo que saben (Saberes) y lo que fue pasando (Registro).
 *
 * Cada rama es una fila con tres escalones de a dos lados. Lo aprendido va en
 * bronce, el lado que quedó afuera hundido y gris, y lo que falta es una
 * silueta: se sabe que hay algo, no qué. En el escalón en curso los dos lados se
 * pueden apretar, y el marcado en oro es para donde van a ir. Si no se marca
 * nada eligen ellos.
 *
 * Los números no se muestran, ni acá ni en los carteles: el avance va en una
 * barra y en palabras.
 */

import Phaser from 'phaser';
import { KNOWLEDGE, type Branch, type Skill, type SkillId } from '../config';
import type { BranchView } from '../sim/knowledge';
import type { LogEntry } from '../sim/social';
import { fitText, Panel, SLICE, textStyle, UI_PIXEL, type Tip } from './kit';
import type { TipPlace } from './help';

export type Page = 'saberes' | 'registro';

/** Lo que manda `GameScene` para dibujar la página de saberes. */
export interface KnowledgeView {
  branches: Record<Branch, BranchView>;
  learned: Array<{ id: SkillId; day: number; by: string | null }>;
}

const INK = '#2b2320';
const INK_SOFT = '#6b4426';
const PAPER_PAD = 12;
const TAB = { width: 156, height: 38, gap: 8, left: 22 };
const PLATE = 64;
const ROW = 112;
/** Centro del primer lado de cada escalón, y cuánto hay entre los dos lados. */
const PAIRS = [144, 308, 472];
const SIDES = 68;
/** Las filas y el renglón de abajo. */
const PAGE = ROW * 3 + 70;

export const BOOK = { width: 620, height: PAGE + PAPER_PAD * 2 + TAB.height - 6 };

/** Cuadros de `ui-saber`. */
const LOOK = { learned: 0, open: 1, chosen: 2, sunken: 3 };
/** Cuadro de `saberes-iconos` de cada mejora: filas por rama, de a pares. */
const ICONS: Record<SkillId, number> = {
  surcos: 0, hoz: 1, semilla: 2, trilla: 3, feria: 4, olla: 5,
  filo: 6, virotes: 7, escudos: 8, mira: 9, vendas: 10, hondas: 11,
  hachas: 12, baqueanos: 13, lena: 14, paso: 15, vigas: 16, piedra: 17,
};
const UNKNOWN = 21;
const BRANCH: Record<Branch, { emblem: number; name: string; text: string }> = {
  tierra: { emblem: 18, name: 'La tierra', text: 'Se aprende arando, sembrando y cosechando.' },
  guardia: { emblem: 19, name: 'La guardia', text: 'Se aprende rondando de noche, en las torretas y peleando.' },
  monte: { emblem: 20, name: 'El monte', text: 'Se aprende limpiando el terreno y explorando.' },
};
const ORDER: readonly Branch[] = ['tierra', 'guardia', 'monte'];

const sidesOf = (branch: Branch, step: number) => KNOWLEDGE.skills.filter((s) => s.branch === branch && s.step === step);
const sentence = (text: string) => `${text[0].toUpperCase()}${text.slice(1)}.`;

function progressWord(progress: number): string {
  if (progress < 0.05) return 'sin empezar';
  if (progress < 0.4) return 'empezando';
  return progress < KNOWLEDGE.hintAt ? 'a mitad' : 'falta poco';
}

/** Lo que el libro le pide al HUD. */
export interface BookHooks {
  /** El mouse está encima (o se fue): el mundo no tiene que recibir ese click. */
  hover: (over: boolean) => void;
  help: (tip: () => Tip | null, place: () => TipPlace) => void;
  leaveHelp: () => void;
  /** Apretó un lado del escalón en curso: lo marca, o lo suelta si ya estaba marcado. */
  prefer: (branch: Branch, id: SkillId) => void;
  click: () => void;
  turnTo: (page: Page) => void;
}

/** El cuadrado de una mejora: marco, dibujo y cartel. */
class SkillPlate {
  private readonly frame: Phaser.GameObjects.Image;
  private readonly icon: Phaser.GameObjects.Image;
  private readonly zone: Phaser.GameObjects.Zone;

  constructor(
    book: Book,
    private readonly skill: Skill,
    x: number,
    y: number,
  ) {
    const { scene } = book;
    this.frame = scene.add.image(x, y, 'ui-saber', LOOK.sunken).setScale(UI_PIXEL);
    this.icon = scene.add.image(x, y, 'saberes-iconos', UNKNOWN).setScale(UI_PIXEL);
    this.zone = book.hoverZone(x - PLATE / 2, y - PLATE / 2, PLATE, PLATE, () => book.tipFor(skill), x, y - PLATE / 2);
    this.zone.on('pointerdown', () => book.press(skill));
    book.saberes.add([this.frame, this.icon, this.zone]);
  }

  draw(view: KnowledgeView): void {
    const { id, branch, step } = this.skill;
    const { step: current, preferred } = view.branches[branch];
    const learned = view.learned.some((entry) => entry.id === id);
    const open = step === current;
    this.frame.setFrame(learned ? LOOK.learned : !open ? LOOK.sunken : preferred === id ? LOOK.chosen : LOOK.open);
    this.icon.setFrame(step > current ? UNKNOWN : ICONS[id]).clearTint();
    // El lado que quedó afuera se ve, apagado: es lo que se dejó pasar.
    if (step < current && !learned) this.icon.setTint(0x8c867e);
    this.zone.input!.cursor = open ? 'pointer' : 'default';
  }
}

export class Book extends Phaser.GameObjects.Container {
  readonly saberes: Phaser.GameObjects.Container;
  private readonly log: Phaser.GameObjects.Text;
  private readonly hooks: BookHooks;
  private readonly tabs = {} as Record<Page, { back: Phaser.GameObjects.NineSlice; label: Phaser.GameObjects.Text; mark: Phaser.GameObjects.Image }>;
  private readonly plates: SkillPlate[] = [];
  private readonly bars = {} as Record<Branch, { fill: Phaser.GameObjects.Graphics; word: Phaser.GameObjects.Text }>;
  private view: KnowledgeView | null = null;
  page: Page = 'saberes';

  constructor(scene: Phaser.Scene, hooks: BookHooks) {
    super(scene, 0, 0);
    this.hooks = hooks;
    scene.add.existing(this);

    const top = TAB.height - 6;
    const height = BOOK.height - top;
    const block = scene.add.zone(0, 0, BOOK.width, BOOK.height).setOrigin(0, 0).setInteractive();
    block.on('pointerover', () => hooks.hover(true));
    block.on('pointerout', () => hooks.hover(false));
    this.add(block);

    this.addTab('saberes', 'Saberes', 0);
    this.addTab('registro', 'Registro', 1);
    this.add(new Panel(scene, BOOK.width / 2, top + height / 2, BOOK.width, height));
    // La pestaña de adelante tapa el borde del panel: así se ve que son una cosa.
    this.add(
      scene.add
        .nineslice(PAPER_PAD, top + PAPER_PAD, 'ui-ayuda', undefined, (BOOK.width - PAPER_PAD * 2) / UI_PIXEL, (height - PAPER_PAD * 2) / UI_PIXEL, SLICE, SLICE, SLICE, SLICE)
        .setOrigin(0, 0)
        .setScale(UI_PIXEL),
    );

    this.saberes = scene.add.container(0, top + PAPER_PAD);
    this.log = scene.add.text(PAPER_PAD + 18, top + PAPER_PAD + 18, '', textStyle(12, { color: INK, wordWrap: { width: BOOK.width - PAPER_PAD * 2 - 36 }, lineSpacing: 10 }));
    this.add([this.saberes, this.log]);
    ORDER.forEach((branch, i) => this.addRow(branch, i * ROW + 14));
    this.saberes.add(
      scene.add.text(BOOK.width / 2, ROW * 3 + 44, 'Marcá un lado, o dejá que elijan ellos.', textStyle(12, { color: INK_SOFT })).setOrigin(0.5),
    );
    this.turn('saberes');
  }

  // --- Armado ------------------------------------------------------------

  private addTab(page: Page, label: string, i: number): void {
    const x = TAB.left + i * (TAB.width + TAB.gap);
    const back = this.scene.add
      .nineslice(x, 0, 'ui-pestana', 0, TAB.width / UI_PIXEL, TAB.height / UI_PIXEL, SLICE, SLICE, SLICE, SLICE)
      .setOrigin(0, 0)
      .setScale(UI_PIXEL);
    const text = this.scene.add.text(x + TAB.width / 2, TAB.height / 2 + 1, label, textStyle(12)).setOrigin(0.5);
    const mark = this.scene.add.image(x + TAB.width - 10, 8, 'ui-marcas', 2).setScale(UI_PIXEL).setVisible(false);
    const zone = this.hoverZone(x, 0, TAB.width, TAB.height, () => null, x, 0);
    zone.input!.cursor = 'pointer';
    zone.on('pointerdown', () => {
      if (this.page === page) return;
      this.hooks.click();
      this.hooks.turnTo(page);
    });
    this.tabs[page] = { back, label: text, mark };
    this.add([back, text, mark, zone]);
  }

  private addRow(branch: Branch, y: number): void {
    const look = BRANCH[branch];
    const middle = y + PLATE / 2 + 4;
    const emblem = this.scene.add.image(62, middle - 8, 'saberes-iconos', look.emblem).setScale(UI_PIXEL);
    const name = this.scene.add.text(62, middle + 30, look.name, textStyle(8, { color: INK })).setOrigin(0.5);
    this.saberes.add([
      emblem,
      name,
      this.hoverZone(16, y, 92, PLATE + 24, () => ({ title: look.name, text: look.text }), 62, y),
    ]);
    PAIRS.forEach((x, step) => {
      sidesOf(branch, step).forEach((skill, side) => {
        this.plates.push(new SkillPlate(this, skill, x + side * SIDES, middle));
      });
      if (step > 0) this.saberes.add(this.scene.add.rectangle(x - PLATE / 2 - 14, middle, 12, 4, 0x9a6a3a));
    });
    const word = this.scene.add.text(0, middle + PLATE / 2 + 20, '', textStyle(12, { color: INK_SOFT })).setOrigin(0.5, 0);
    const fill = this.scene.add.graphics().setPosition(0, middle + PLATE / 2 + 6);
    this.saberes.add([fill, word]);
    this.bars[branch] = { fill, word };
  }

  /** Zona invisible con cartel. También avisa que el mouse está en el HUD. */
  hoverZone(x: number, y: number, w: number, h: number, tip: () => Tip | null, atX: number, atY: number): Phaser.GameObjects.Zone {
    const zone = this.scene.add.zone(x, y, w, h).setOrigin(0, 0).setInteractive();
    zone.on('pointerover', () => {
      this.hooks.hover(true);
      this.hooks.help(tip, () => {
        const m = this.saberes.getWorldTransformMatrix();
        return { x: Math.round(m.tx + atX * m.scaleX), bottom: Math.round(m.ty + atY * m.scaleY) - 2 };
      });
    });
    zone.on('pointerout', () => {
      this.hooks.hover(false);
      this.hooks.leaveHelp();
    });
    return zone;
  }

  // --- Páginas -----------------------------------------------------------

  turn(page: Page): void {
    this.page = page;
    this.saberes.setVisible(page === 'saberes');
    this.log.setVisible(page === 'registro');
    for (const [key, { back, label }] of Object.entries(this.tabs)) {
      const front = key === page;
      back.setFrame(front ? 0 : 1);
      label.setAlpha(front ? 1 : 0.6);
    }
  }

  /** El lacre de novedad en una pestaña. */
  setMark(page: Page, on: boolean): void {
    this.tabs[page].mark.setVisible(on);
  }

  setKnowledge(view: KnowledgeView): void {
    this.view = view;
    for (const plate of this.plates) plate.draw(view);
    for (const branch of ORDER) this.drawProgress(branch, view.branches[branch]);
  }

  /** La barra va debajo del escalón en curso, así se ve de qué es. */
  private drawProgress(branch: Branch, { step, progress }: BranchView): void {
    const { fill, word } = this.bars[branch];
    fill.clear();
    word.setText('');
    if (progress === null) return;
    const left = PAIRS[step] - PLATE / 2;
    const width = SIDES + PLATE;
    const filled = 2 * Math.round(((width - 4) * progress) / 2);
    fill.fillStyle(0x6b4426, 1).fillRect(left, 0, width, 10);
    fill.fillStyle(0xcbb48a, 1).fillRect(left + 2, 2, width - 4, 6);
    fill.fillStyle(0xd08a2a, 1).fillRect(left + 2, 2, filled, 6);
    fitText(word.setText(progressWord(progress)), width).setX(left + width / 2);
  }

  /** Las últimas entradas, de la más nueva a la más vieja: tantas como entren en la página. */
  setLog(entries: LogEntry[]): void {
    const lines = entries.map((entry) => `día ${entry.day} · ${entry.text}`);
    if (lines.length === 0) lines.push('Todavía no pasó nada que contar.');
    do this.log.setText(lines.join('\n'));
    while (this.log.height > PAGE - 36 && lines.pop() !== undefined);
  }

  // --- Mejoras -----------------------------------------------------------

  press({ id, branch, step }: Skill): void {
    const state = this.view?.branches[branch];
    if (!state || state.step !== step) return;
    this.hooks.click();
    this.hooks.prefer(branch, id);
  }

  tipFor({ id, branch, step, name, text }: Skill): Tip | null {
    const state = this.view?.branches[branch];
    if (!this.view || !state) return null;
    if (step > state.step) return { title: 'Por descubrir', text: 'Primero tienen que aprender lo de antes.' };
    const entry = this.view.learned.find((e) => e.id === id);
    if (entry) return { title: name, text: `${sentence(text)} ${entry.by ?? 'La aldea'}, día ${entry.day}.` };
    if (step < state.step) return { title: name, text: 'La aldea fue para el otro lado.' };
    return {
      title: name,
      text: `${sentence(text)} ${state.preferred === id ? 'Es lo que van a aprender.' : 'Click para que prueben con esto.'}`,
    };
  }
}
