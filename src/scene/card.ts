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

/** Medidas em "pixels de cartão", como no protótipo; 125 px = 1 unidade do mundo. */
const SIZES: Record<Level, { maxW: number; font: number; padX: number; padY: number; line: number; minW: number }> = {
  paragraph: { maxW: 680, font: 26, padX: 14, padY: 10, line: 36, minW: 140 },
  sentence: { maxW: 560, font: 25, padX: 12, padY: 9, line: 34, minW: 120 },
  word: { maxW: 360, font: 30, padX: 10, padY: 8, line: 38, minW: 60 },
  syllable: { maxW: 220, font: 34, padX: 10, padY: 8, line: 40, minW: 50 },
  letter: { maxW: 120, font: 42, padX: 10, padY: 8, line: 46, minW: 44 },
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
  state: { level: Level; selected: boolean; dark: boolean };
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
  const card: Card = { group, chrome, label, body, slot, opacity: 1, size: { w: 0, h: 0 }, state: { level: 'paragraph', selected: false, dark: true } };
  setCardOpacity(card, 1);
  return card;
}

export function updateCard(card: Card, text: string, level: Level, selected: boolean, dark: boolean) {
  card.state = { level, selected, dark };
  const s = SIZES[level];
  const cfg = LEVELS[level];
  const inline = level === 'word' || level === 'syllable' || level === 'letter';

  const { label, body } = card;
  // Rótulo só em parágrafo/período: em cartões pequenos, o sublinhado colorido já diz o nível.
  label.visible = !inline;
  label.text = inline ? '' : cfg.label.toUpperCase();
  label.fontSize = 11 * U;
  label.color = cfg.color;
  body.text = text;
  body.fontSize = s.font * U;
  body.lineHeight = s.line / s.font;
  body.color = dark ? '#f8fafc' : '#0f172a';
  body.anchorX = inline ? 'center' : 'left';
  body.textAlign = inline ? 'center' : 'left';
  body.whiteSpace = inline ? 'nowrap' : 'normal';
  body.overflowWrap = 'break-word';
  body.maxWidth = inline ? Infinity : (s.maxW - s.padX * 2) * U;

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
  const sz = SIZES[st.level];
  const inline = st.level === 'word' || st.level === 'syllable' || st.level === 'letter';
  const [x0, y0, x1, y1] = info.blockBounds;
  const badge = inline ? 0 : 18;
  const w = Math.max(sz.minW, Math.min(sz.maxW, Math.ceil((x1 - x0) / U + sz.padX * 2 + 12)));
  const h = Math.ceil(Math.max(y1 - y0, sz.line * U) / U + sz.padY * 2 + badge);

  if (card.size.w !== w * U || card.size.h !== h * U) { card.size = { w: w * U, h: h * U }; cardLayoutVersion++; }
  card.label.position.set((-w / 2 + sz.padX) * U, (h / 2 - sz.padY - 6) * U, TEXT_Z);
  card.body.position.set(inline ? 0 : (-w / 2 + sz.padX) * U, (h / 2 - sz.padY - badge) * U, TEXT_Z);
  // Alvo de clique = cartão inteiro; o que se vê é só a sombra das linhas.
  card.chrome.geometry.dispose();
  card.chrome.geometry = new THREE.ShapeGeometry(rect(w, h, 0, 8)).scale(U, U, 1);
  const shadow = chromeGeometry(lineBoxes(card.body), st.level, st.selected, st.dark);
  frames.setGeometryAt(card.slot, shadow);
  shadow.dispose();
  frames.setVisibleAt(card.slot, true);
}

const tint = new THREE.Vector4();
export function setCardOpacity(card: Card, opacity: number) {
  card.opacity = opacity;
  frames.setColorAt(card.slot, tint.set(1, 1, 1, opacity));
  card.label.fillOpacity = opacity;
  card.body.fillOpacity = opacity;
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
  const caret = (body.textRenderInfo as { caretPositions?: Float32Array } | undefined)?.caretPositions;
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

/** Sombra justa em cada linha + sublinhado na cor do nível (mais forte e tingido quando selecionado). */
function chromeGeometry(lines: Box[], level: Level, selected: boolean, dark: boolean) {
  const cfg = LEVELS[level];
  const PAD_X = 6;
  const PAD_Y = 3;
  const line = selected ? 3.5 : 1.6;
  // Ordem importa: peças posteriores desenham por cima (mesma profundidade, depthFunc <=).
  const parts: THREE.BufferGeometry[] = [];
  lines.forEach((k, i) => {
    // Linhas vizinhas se encontram no meio do vão: a sombra não escurece em dobro onde se tocam.
    const top = i ? (lines[i - 1].b + k.t) / 2 : k.t + PAD_Y;
    const bottom = i < lines.length - 1 ? (k.b + lines[i + 1].t) / 2 : k.b - PAD_Y;
    const box = (l: number, t: number, w: number, h: number, r: number) => roundedRect(new THREE.Shape(), l, t, w, h, r);
    const w = k.r - k.l + PAD_X * 2;
    parts.push(painted(box(k.l - PAD_X, top, w, top - bottom, 7), dark ? cfg.bgDark : cfg.bgLight));
    if (selected) parts.push(painted(box(k.l - PAD_X, top, w, top - bottom, 7), cfg.color.replace(/^#(..)(..)(..)$/, (_, r, g, b) => `rgba(${parseInt(r, 16)}, ${parseInt(g, 16)}, ${parseInt(b, 16)}, 0.22)`)));
    parts.push(painted(box(k.l - PAD_X + 4, k.b + line / 2 - 1, w - 8, line, line / 2), cfg.color));
  });
  if (!parts.length) return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([], 3)).setAttribute('color', new THREE.Float32BufferAttribute([], 4));
  const merged = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return merged.scale(U, U, 1);
}

// ---------- lotes (1 draw call para todas as molduras, 1 para todos os textos) ----------

// Ordem de desenho: páginas (renderOrder 0) → molduras (1) → textos (2).
// Molduras: o BatchedMesh ordena as instâncias de trás para frente (transparência correta entre cartões).
// Depois da cor, um passe só de profundidade das molduras quase opacas: o texto de um cartão que está
// atrás de outro cartão não "vaza" por cima dele. Molduras esmaecidas (foco de profundidade) não gravam
// profundidade, então o texto atrás delas continua aparecendo.
const FRAME_MATERIAL = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
const FRAME_DEPTH = new THREE.MeshBasicMaterial({ vertexColors: true, colorWrite: false, alphaTest: 0.5, side: THREE.DoubleSide });
// Reserva fixa por cartão: a sombra do pior caso (MAX_LINES linhas, selecionada); menos linhas cabem nela.
const SAMPLE = chromeGeometry(Array.from({ length: MAX_LINES }, (_, i) => ({ l: -300, r: 300, b: -i * 40 - 30, t: -i * 40 })), 'paragraph', true, true);
const VERTS = SAMPLE.attributes.position.count;
const INDICES = SAMPLE.index!.count;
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
  return frames.addInstance(frames.addGeometry(SAMPLE));
}
