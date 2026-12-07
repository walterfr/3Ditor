// Cartão de bloco sem textura própria: moldura em geometria (cores por vértice) + texto vetorial
// MSDF (troika). Todas as fontes compartilham um único atlas de glifos.
// Draw calls constantes: todas as molduras num BatchedMesh e todos os textos num BatchedText
// (≈3 chamadas no total, não 3 por cartão). O grupo do cartão só guarda a posição e o alvo de clique.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BatchedText, Text } from 'troika-three-text';
import interMedium from '@fontsource/inter/files/inter-latin-500-normal.woff?url';
import interBold from '@fontsource/inter/files/inter-latin-700-normal.woff?url';
import { LEVELS, type Level } from '../model/levels';
import type { FrameTheme } from '../store/store';

/**
 * Medidas em "pixels de cartão", como no protótipo; 125 px = 1 unidade do mundo.
 * Fonte única em todos os níveis: no mesmo plano tudo tem o mesmo tamanho, e o tamanho na tela diz só a distância.
 */
const SIZES: Record<Level, { maxW: number; font: number; padX: number; padY: number; line: number; minW: number }> = {
  paragraph: { maxW: 680, font: 26, padX: 14, padY: 10, line: 36, minW: 140 },
  sentence: { maxW: 560, font: 26, padX: 12, padY: 9, line: 36, minW: 120 },
  word: { maxW: 360, font: 26, padX: 10, padY: 8, line: 36, minW: 60 },
  syllable: { maxW: 220, font: 26, padX: 10, padY: 8, line: 36, minW: 50 },
  letter: { maxW: 120, font: 26, padX: 10, padY: 8, line: 36, minW: 44 },
};
/** Tema E (bloco antigo): folgas maiores, cartão opaco inteiro. */
const BLOCK_PAD: Record<Level, { padX: number; padY: number; minW: number }> = {
  paragraph: { padX: 28, padY: 22, minW: 140 },
  sentence: { padX: 24, padY: 18, minW: 140 },
  word: { padX: 22, padY: 16, minW: 140 },
  syllable: { padX: 20, padY: 16, minW: 110 },
  letter: { padX: 18, padY: 16, minW: 84 },
};
const U = 1 / 125;
const TEXT_Z = 0.002;
/** Alvo de clique: malha invisível com a geometria da moldura (não desenha, só recebe o raio). */
const HIT_MATERIAL = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });

export interface Card {
  group: THREE.Group;
  /** Alvo de clique invisível (userData.id); a moldura visível é a instância `slot` do lote. */
  chrome: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  label: Text;
  body: Text;
  /** Instância (= geometria) no lote de molduras; -1 depois do dispose. */
  slot: number;
  opacity: number;
  /** Tamanho atual do cartão em unidades do mundo (0 até o primeiro layout). */
  size: { w: number; h: number };
  /** Parâmetros atuais (o sync do texto é assíncrono e usa sempre os mais recentes). */
  /** `wide` = multiplica a largura máxima (letra menor: o cartão encolhe pela escala e quebra a linha mais larga) */
  state: { level: Level; selected: boolean; dark: boolean; frame: FrameTheme; labels: boolean; pieces: number; wide: number };
  /** Opacidade do halo do texto (temas B/C) antes do esmaecimento. */
  halo: number;
}

export function createCard(id: string): Card {
  const group = new THREE.Group();
  const chrome = new THREE.Mesh(new THREE.BufferGeometry(), HIT_MATERIAL);
  chrome.visible = false;
  chrome.userData.id = id;
  const label = new Text();
  label.font = interBold;
  label.anchorX = 'left';
  label.anchorY = 'middle';
  const body = new Text();
  body.font = interMedium;
  body.anchorY = 'top';
  // Membros do lote ficam fora da cena: a matriz (relativa ao lote) é montada à mão em placeCard.
  label.matrixAutoUpdate = body.matrixAutoUpdate = false;
  cardText.addText(label);
  cardText.addText(body);
  group.add(chrome);
  const slot = takeSlot();
  frames.setVisibleAt(slot, false); // até o primeiro layout
  const card: Card = { group, chrome, label, body, slot, opacity: 1, size: { w: 0, h: 0 }, state: { level: 'paragraph', selected: false, dark: true, frame: 'lines', labels: true, pieces: 0, wide: 1 }, halo: 0 };
  setCardOpacity(card, 1);
  return card;
}

/** `pieces` > 0 = família recolhida: selo "› N PEÇAS" no rótulo e moldura tracejada. */
export function updateCard(card: Card, text: string, level: Level, selected: boolean, dark: boolean, frame: FrameTheme, labels: boolean, pieces = 0, wide = 1) {
  card.state = { level, selected, dark, frame, labels, pieces, wide };
  const s = { ...SIZES[level], ...(frame === 'block' ? BLOCK_PAD[level] : {}) };
  const cfg = LEVELS[level];
  const inline = level === 'word' || level === 'syllable' || level === 'letter';

  const { label, body } = card;
  // Rótulo só em parágrafo/período: em cartões pequenos, o sublinhado colorido já diz o nível.
  label.visible = (!inline && labels) || pieces > 0; // desligados: o nível fica só na cor
  label.text = [!inline && labels ? cfg.label.toUpperCase() : '', pieces ? `› ${pieces} PEÇAS` : ''].filter(Boolean).join(' · ');
  label.fontSize = 11 * U;
  label.color = pieces ? COLLAPSED : cfg.color;
  body.text = text;
  body.fontSize = s.font * U;
  body.lineHeight = s.line / s.font;
  body.color = dark ? '#f8fafc' : '#0f172a';
  body.anchorX = inline ? 'center' : 'left';
  body.textAlign = inline ? 'center' : 'left';
  body.whiteSpace = inline ? 'nowrap' : 'normal';
  body.overflowWrap = 'break-word';
  body.maxWidth = inline ? Infinity : (s.maxW * wide - s.padX * 2) * U;
  // Temas B/C: sem caixa, halo borrado em volta das letras (escuro ou na cor do nível).
  const halo = frame === 'halo' || frame === 'glow';
  body.outlineWidth = halo ? '6%' : 0;
  body.outlineBlur = halo ? '30%' : 0;
  body.outlineColor = selected || frame === 'glow' ? cfg.color : dark ? '#020617' : '#ffffff';
  card.halo = !halo ? 0 : selected ? 0.9 : frame === 'glow' ? 0.4 : 0.85;
  body.outlineOpacity = card.halo * card.opacity;

  label.sync();
  // Só cor/seleção mudou → o troika não refaz layout e o callback do sync não dispara.
  // Por isso redesenha já com o layout atual e de novo quando o texto novo ficar pronto.
  layout(card);
  body.sync(() => layout(card));
}

/** Sobe a cada relayout de algum cartão (o tamanho muda de forma assíncrona): o fluxo das páginas observa. */
export let cardLayoutVersion = 0;

function layout(card: Card) {
  const info = card.body.textRenderInfo;
  if (!info || card.slot < 0) return; // o sync pode terminar depois do dispose
  const st = card.state; // sempre os parâmetros mais recentes (o sync é assíncrono)
  const block = st.frame === 'block';
  const sz = { ...SIZES[st.level], ...(block ? BLOCK_PAD[st.level] : {}) };
  const inline = st.level === 'word' || st.level === 'syllable' || st.level === 'letter';
  const [x0, y0, x1, y1] = info.blockBounds;
  // Faixa do rótulo (no tema E também do ponto); some com os rótulos desligados.
  const badge = st.pieces ? (block ? 24 : 18) : !st.labels ? 0 : block ? (inline ? 16 : 24) : inline ? 0 : 18;
  // ponytail: largura do selo estimada (~7,5 px por letra do rótulo); medir o label se precisar de exatidão.
  const labelW = st.pieces ? (card.label.text as string).length * 7.5 + 11 : 0;
  const w = Math.max(sz.minW, labelW + sz.padX * 2, Math.min(sz.maxW * st.wide, Math.ceil((x1 - x0) / U + sz.padX * 2 + 12)));
  const h = Math.ceil(Math.max(y1 - y0, sz.line * U) / U + sz.padY * 2 + badge);

  if (card.size.w !== w * U || card.size.h !== h * U) { card.size = { w: w * U, h: h * U }; cardLayoutVersion++; }
  const dot = block || st.frame === 'halo' ? 11 : 0; // espaço do ponto colorido antes do rótulo
  card.label.position.set((-w / 2 + sz.padX + dot) * U, (h / 2 - sz.padY - (block ? 2 : 6)) * U, TEXT_Z);
  card.body.position.set(inline ? 0 : (-w / 2 + sz.padX) * U, (h / 2 - sz.padY - badge) * U, TEXT_Z);
  // Alvo de clique = cartão inteiro, qualquer que seja o tema.
  card.chrome.geometry.dispose();
  card.chrome.geometry = new THREE.ShapeGeometry(rect(w, h, 0, 8)).scale(U, U, 1);
  const g = frameGeometry(st.frame, w, h, lineBoxes(card.body), st.level, st.selected, st.dark, badge > 0, st.pieces > 0);
  frames.setGeometryAt(card.slot, g);
  g.dispose();
  frames.setVisibleAt(card.slot, true);
}

const tint = new THREE.Vector4();
export function setCardOpacity(card: Card, opacity: number) {
  card.opacity = opacity;
  frames.setColorAt(card.slot, tint.set(1, 1, 1, opacity));
  card.label.fillOpacity = opacity;
  card.body.fillOpacity = opacity;
  card.body.outlineOpacity = card.halo * opacity;
}

/** Copia a pose do grupo para a moldura e os textos no lote. Chamar a cada quadro, antes de desenhar. */
export function placeCard(card: Card) {
  const m = card.group.matrix;
  card.group.updateMatrix();
  frames.setMatrixAt(card.slot, m);
  card.label.updateMatrix();
  card.label.matrix.premultiply(m);
  card.body.updateMatrix();
  card.body.matrix.premultiply(m);
}

export function disposeCard(card: Card) {
  frames.setVisibleAt(card.slot, false);
  freeSlots.push(card.slot);
  card.slot = -1;
  card.chrome.geometry.dispose();
  cardText.removeText(card.label);
  cardText.removeText(card.body);
  card.label.dispose();
  card.body.dispose();
}

// ---------- moldura ----------

function roundedRect<T extends THREE.Path>(path: T, left: number, top: number, w: number, h: number, r: number) {
  const right = left + w;
  const bottom = top - h;
  path.moveTo(left + r, top);
  path.lineTo(right - r, top);
  path.quadraticCurveTo(right, top, right, top - r);
  path.lineTo(right, bottom + r);
  path.quadraticCurveTo(right, bottom, right - r, bottom);
  path.lineTo(left + r, bottom);
  path.quadraticCurveTo(left, bottom, left, bottom + r);
  path.lineTo(left, top - r);
  path.quadraticCurveTo(left, top, left + r, top);
  return path;
}

/** Retângulo arredondado recuado `inset` px da borda do cartão w×h (centrado na origem). */
const rect = (w: number, h: number, inset: number, r: number) =>
  roundedRect(new THREE.Shape(), -w / 2 + inset, h / 2 - inset, w - inset * 2, h - inset * 2, r);

const RGBA = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+))?\s*\)/;
function rgba(css: string): [THREE.Color, number] {
  const m = css.match(RGBA);
  if (!m) return [new THREE.Color(css), 1];
  return [new THREE.Color().setRGB(+m[1] / 255, +m[2] / 255, +m[3] / 255, THREE.SRGBColorSpace), m[4] ? +m[4] : 1];
}

function painted(shape: THREE.Shape, css: string) {
  const g = new THREE.ShapeGeometry(shape, 6);
  const [c, a] = rgba(css);
  const n = g.attributes.position.count;
  const colors = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b, a], i * 4);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  return g;
}

type Box = { l: number; r: number; b: number; t: number };
const MAX_LINES = 12;

/** Caixas das linhas do texto (px de cartão, origem no centro do cartão), pelos carets do troika. */
function lineBoxes(body: Text): Box[] {
  const caret = body.textRenderInfo?.caretPositions;
  const text = body.text as string;
  if (!caret) return [];
  const lines = new Map<number, Box>();
  for (let i = 0; i < text.length; i++) {
    if (/\s/.test(text[i])) continue; // espaço de quebra alongaria a linha
    const [x0, x1, b, t] = caret.subarray(i * 4, i * 4 + 4);
    const key = Math.round(b * 1000);
    const box = lines.get(key);
    if (box) { box.l = Math.min(box.l, x0, x1); box.r = Math.max(box.r, x0, x1); }
    else lines.set(key, { l: Math.min(x0, x1), r: Math.max(x0, x1), b, t });
  }
  const { x, y } = body.position;
  const boxes = [...lines.values()].sort((p, q) => q.t - p.t).map((k) => ({ l: (x + k.l) / U, r: (x + k.r) / U, b: (y + k.b) / U, t: (y + k.t) / U }));
  // ponytail: teto fixo de linhas (o lote reserva vértices fixos por cartão); o resto entra na última caixa.
  while (boxes.length > MAX_LINES) {
    const last = boxes.pop()!;
    const prev = boxes.at(-1)!;
    Object.assign(prev, { l: Math.min(prev.l, last.l), r: Math.max(prev.r, last.r), b: last.b });
  }
  return boxes;
}

const rgbaOf = (hex: string, a: number) => hex.replace(/^#(..)(..)(..)$/, (_, r, g, b) => `rgba(${parseInt(r, 16)}, ${parseInt(g, 16)}, ${parseInt(b, 16)}, ${a})`);
const box = (l: number, t: number, w: number, h: number, r: number) => roundedRect(new THREE.Shape(), l, t, w, h, r);
const disc = (x: number, y: number, r: number) => new THREE.Shape().absarc(x, y, r, 0, Math.PI * 2, false);

/** Geometria visível da moldura, por tema (cores por vértice, px de cartão → unidades). */
function frameGeometry(frame: FrameTheme, w: number, h: number, lines: Box[], level: Level, selected: boolean, dark: boolean, labelRow: boolean, collapsed = false) {
  const cfg = LEVELS[level];
  const s = { ...SIZES[level], ...(frame === 'block' ? BLOCK_PAD[level] : {}) };
  const bg = dark ? cfg.bgDark : cfg.bgLight;
  // Ordem importa: peças posteriores desenham por cima (mesma profundidade, depthFunc <=).
  const parts: THREE.BufferGeometry[] = [];
  const add = (shape: THREE.Shape, css: string) => parts.push(painted(shape, css));

  if (frame === 'lines') {
    // A: sombra justa em cada linha + sublinhado na cor do nível.
    const PAD_X = 6;
    const PAD_Y = 3;
    const line = selected ? 3.5 : 1.6;
    lines.forEach((k, i) => {
      // Linhas vizinhas se encontram no meio do vão: a sombra não escurece em dobro onde se tocam.
      const top = i ? (lines[i - 1].b + k.t) / 2 : k.t + PAD_Y;
      const bottom = i < lines.length - 1 ? (k.b + lines[i + 1].t) / 2 : k.b - PAD_Y;
      const bw = k.r - k.l + PAD_X * 2;
      add(box(k.l - PAD_X, top, bw, top - bottom, 7), bg);
      if (selected) add(box(k.l - PAD_X, top, bw, top - bottom, 7), rgbaOf(cfg.color, 0.22));
      add(box(k.l - PAD_X + 4, k.b + line / 2 - 1, bw - 8, line, line / 2), cfg.color);
    });
  } else if (frame === 'halo') {
    // B: só o ponto do nível (o halo é o contorno borrado do texto).
    const k = lines[0];
    if (k && !labelRow) add(disc(k.l - 9, (k.t + k.b) / 2, 3.5), cfg.color);
    else if (k) add(disc(-w / 2 + s.padX + 3, h / 2 - s.padY - 6, 3.5), cfg.color);
  } else if (frame === 'box' && lines.length) {
    // D: um retângulo justo no texto, translúcido, filete à esquerda e sombra projetada.
    const l = Math.min(...lines.map((k) => k.l)) - 10;
    const r = Math.max(...lines.map((k) => k.r)) + 10;
    const t = lines[0].t + 6;
    const b = lines.at(-1)!.b - 6;
    add(box(l + 3, t - 6, r - l, t - b, 8), 'rgba(0, 0, 0, 0.35)');
    add(box(l, t, r - l, t - b, 8), selected ? rgbaOf(cfg.color, 0.3) : dark ? 'rgba(15, 23, 42, 0.6)' : 'rgba(255, 255, 255, 0.7)');
    add(box(l, t, 3, t - b, 1.5), cfg.color);
    if (selected) add(ring(l - 2.5, t + 2.5, r - l + 5, t - b + 5, 1.5, 10), 'rgba(255, 255, 255, 0.9)');
  } else if (frame === 'block') {
    // E: cartão opaco inteiro com borda colorida (o visual antigo).
    add(rect(w, h, 4, 18), bg);
    add(ring(-w / 2 + 4, h / 2 - 4, w - 8, h - 8, selected ? 4.5 : 2.2, 18), selected ? '#ffffff' : cfg.color);
    if (selected) add(ring(-w / 2 + 8.5, h / 2 - 8.5, w - 17, h - 17, 2, 14), cfg.color);
    if (labelRow) add(disc(-w / 2 + s.padX, h / 2 - s.padY - 2, 4.5), cfg.color);
  }
  // C (glow): nada além do halo colorido do texto.
  if (collapsed) dashes(w - 4, h - 4).forEach((q) => add(q, COLLAPSED)); // família recolhida, em qualquer tema
  if (!parts.length) { // vazia, mas com os mesmos atributos das outras (exigência do BatchedMesh)
    const g = new THREE.BufferGeometry().setIndex([]);
    for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 4]] as const) g.setAttribute(k, new THREE.Float32BufferAttribute([], n));
    return g;
  }
  const merged = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return merged.scale(U, U, 1);
}

const COLLAPSED = '#fde047';
const quad = (l: number, t: number, w: number, h: number) => new THREE.Shape().moveTo(l, t).lineTo(l + w, t).lineTo(l + w, t - h).lineTo(l, t - h);
/** Borda tracejada do retângulo w×h centrado; número fixo de traços (o lote reserva vértices fixos por cartão). */
function dashes(w: number, h: number) {
  const T = 1.6;
  const out: THREE.Shape[] = [];
  const side = (x0: number, y0: number, dx: number, dy: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const [a, b] = [(i + 0.2) / n, (i + 0.8) / n];
      const [xa, ya] = [x0 + dx * a, y0 + dy * a];
      out.push(dx ? quad(xa, ya + T / 2, dx * (b - a), T) : quad(xa - T / 2, ya, T, -dy * (b - a)));
    }
  };
  side(-w / 2, h / 2, w, 0, 16);
  side(-w / 2, -h / 2, w, 0, 16);
  side(-w / 2, h / 2, 0, -h, 5);
  side(w / 2, h / 2, 0, -h, 5);
  return out;
}

/** Anel de espessura `th` dentro do retângulo arredondado (left, top, w, h). */
function ring(left: number, top: number, w: number, h: number, th: number, r: number) {
  const shape = box(left, top, w, h, r);
  shape.holes.push(roundedRect(new THREE.Path(), left + th, top - th, w - th * 2, h - th * 2, Math.max(r - th, 1)));
  return shape;
}

// ---------- lotes (1 draw call para todas as molduras, 1 para todos os textos) ----------

// Ordem de desenho: páginas (renderOrder 0) → molduras (1) → textos (2).
// Molduras: o BatchedMesh ordena as instâncias de trás para frente (transparência correta entre cartões).
// Depois da cor, um passe só de profundidade das molduras quase opacas: o texto de um cartão que está
// atrás de outro cartão não "vaza" por cima dele. Molduras esmaecidas (foco de profundidade) não gravam
// profundidade, então o texto atrás delas continua aparecendo.
const FRAME_MATERIAL = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
const FRAME_DEPTH = new THREE.MeshBasicMaterial({ vertexColors: true, colorWrite: false, alphaTest: 0.5, side: THREE.DoubleSide });
// Reserva fixa por cartão: o pior caso entre os temas (MAX_LINES linhas, selecionado); o resto cabe nela.
const SAMPLES = (['lines', 'box', 'block'] as const).map((f) =>
  frameGeometry(f, 600, 500, Array.from({ length: MAX_LINES }, (_, i) => ({ l: -300, r: 300, b: -i * 40 - 30, t: -i * 40 })), 'paragraph', true, true, true, true));
const SAMPLE = SAMPLES[0];
const VERTS = Math.max(...SAMPLES.map((g) => g.attributes.position.count));
const INDICES = Math.max(...SAMPLES.map((g) => g.index!.count));
let capacity = 64;
let used = 0;
const freeSlots: number[] = [];
const frames = new THREE.BatchedMesh(capacity, capacity * VERTS, capacity * INDICES, FRAME_MATERIAL);
frames.frustumCulled = false; // os limites do lote não acompanham setMatrixAt; o recorte por cartão continua
frames.renderOrder = 1;
frames.onAfterRender = (renderer, scene, camera, geometry) =>
  renderer.renderBufferDirect(camera, scene, geometry, FRAME_DEPTH, frames, null as unknown as THREE.GeometryGroup);

// Texto não grava profundidade (a moldura de um cartão por cima o cobre pelo passe acima).
// Cor/opacidade/visibilidade são por membro; o material do lote vale para todos.
export const cardText = new BatchedText();
cardText.material = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
cardText.renderOrder = 2;
cardText.frustumCulled = false;

/** Raiz dos lotes; fica no grupo `content`, ao lado dos grupos dos cartões (mesmo referencial). */
export const cardLayer = new THREE.Group().add(frames, cardText);

/** Slot livre (reaproveita os de cartões descartados; sem deleções, id da geometria = id da instância). */
function takeSlot(): number {
  const free = freeSlots.pop();
  if (free !== undefined) return free;
  if (used === capacity) {
    capacity *= 2;
    frames.setInstanceCount(capacity);
    frames.setGeometrySize(capacity * VERTS, capacity * INDICES);
  }
  used++;
  return frames.addInstance(frames.addGeometry(SAMPLE, VERTS, INDICES));
}
