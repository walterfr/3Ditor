// Modelo do documento: árvore lógica sem perdas + estado espacial por nó.
// - Ordem de leitura = ordem em `children` (página → raízes → filhos). Posição no espaço é só visual.
// - Quebrar = expandir (o pai continua existindo); Reagrupar = recolher. Texto dos filhos concatenado === texto do pai.
// - Operações mutam um rascunho (o store clona antes) e devolvem Result.
import { INITIAL_PAGES, LEVELS, type Level } from './levels';
import { splitInto } from '../linguistics/segment';

export interface Vec3 { x: number; y: number; z: number }

export interface TextNode {
  id: string;
  level: Level;
  text: string; // texto exato (com espaço final); em nós expandidos fica desatualizado — use fullText()
  parent: string | null;
  children: string[] | null; // null = folha visível
  pageId: string; // página que contém a raiz deste nó
  anchored: boolean; // true: posição = página + offset; false: posição = pos (mundo)
  offset: Vec3;
  pos: Vec3;
  scale: number;
}

export interface Page { id: string; title: string; children: string[] }
export interface Doc { pages: Page[]; nodes: Record<string, TextNode> }

export type Result = { select: string[]; msg?: string } | { error: string };
export type PosOf = (id: string) => Vec3;

export const vec = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });
const uid = () => crypto.randomUUID();

function makeNode(doc: Doc, p: Partial<TextNode> & Pick<TextNode, 'level' | 'text' | 'pageId'>): TextNode {
  const n: TextNode = { id: uid(), parent: null, children: null, anchored: false, offset: vec(), pos: vec(), scale: 1, ...p };
  doc.nodes[n.id] = n;
  return n;
}

function addPageTo(doc: Doc, title: string, paragraphs: string[], y0: number, dy: number): Page {
  const page: Page = { id: uid(), title, children: [] };
  doc.pages.push(page);
  paragraphs.forEach((text, i) => {
    const n = makeNode(doc, { level: 'paragraph', text, pageId: page.id, anchored: true, offset: vec(0, y0 - i * dy, 0.15) });
    page.children.push(n.id);
  });
  return page;
}

export function createDoc(pages = INITIAL_PAGES): Doc {
  const doc: Doc = { pages: [], nodes: {} };
  pages.forEach((p) => addPageTo(doc, p.title, p.paragraphs, 1.4, 2.5));
  return doc;
}

// ---------- consultas ----------

export function fullText(doc: Doc, id: string): string {
  const n = doc.nodes[id];
  return n.children ? n.children.map((c) => fullText(doc, c)).join('') : n.text;
}

export function visibleIds(doc: Doc): string[] {
  const out: string[] = [];
  const walk = (id: string) => {
    const n = doc.nodes[id];
    if (n.children) n.children.forEach(walk);
    else out.push(id);
  };
  doc.pages.forEach((p) => p.children.forEach(walk));
  return out;
}

export function siblingsOf(doc: Doc, id: string): string[] {
  const n = doc.nodes[id];
  return n.parent ? doc.nodes[n.parent].children! : doc.pages.find((p) => p.id === n.pageId)!.children;
}

/** Cima→baixo (Y desc, tolerância 0.45), depois esquerda→direita. */
export function spatialCompare(a: Vec3, b: Vec3): number {
  return Math.abs(a.y - b.y) > 0.45 ? b.y - a.y : a.x - b.x;
}

export function toMarkdown(doc: Doc): string {
  return doc.pages
    .map((p) => [`# ${p.title}`, ...p.children.map((id) => fullText(doc, id).trim()).filter(Boolean)].join('\n\n'))
    .join('\n\n---\n\n');
}

// ---------- utilidades internas ----------

function deleteSubtree(doc: Doc, id: string) {
  doc.nodes[id].children?.forEach((c) => deleteSubtree(doc, c));
  delete doc.nodes[id];
}

/** Tira o nó da lista de irmãos. Pai que fica sem filhos é removido também (em cascata). */
function detach(doc: Doc, id: string) {
  const sibs = siblingsOf(doc, id);
  sibs.splice(sibs.indexOf(id), 1);
  const parent = doc.nodes[id].parent;
  if (parent && sibs.length === 0) {
    detach(doc, parent);
    delete doc.nodes[parent];
  }
}

const trailingWs = (s: string) => s.match(/\s*$/)![0];

function setTrailing(doc: Doc, id: string, ws: string) {
  let n = doc.nodes[id];
  while (n.children) n = doc.nodes[n.children[n.children.length - 1]];
  n.text = n.text.replace(/\s*$/, ws);
}

const centroid = (ps: Vec3[]): Vec3 =>
  vec(...(['x', 'y', 'z'] as const).map((k) => ps.reduce((s, p) => s + p[k], 0) / ps.length) as [number, number, number]);

// ---------- operações ----------

export function split(doc: Doc, id: string, origin: Vec3): Result {
  const n = doc.nodes[id];
  if (!LEVELS[n.level].next) return { error: 'Nível mínimo atingido (Letra).' };
  // Desce níveis até haver ≥2 pedaços (período único → palavras; monossílabo → letras)
  let level: Level = n.level;
  let pieces: string[] = [];
  while (LEVELS[level].next && pieces.length < 2) {
    pieces = splitInto(n.text, level);
    level = LEVELS[level].next!;
  }
  if (pieces.length < 2) return { error: 'Este bloco não possui subdivisões suficientes.' };
  const next = level;

  const cols = next === 'sentence' ? 1 : Math.min(pieces.length, next === 'word' ? 4 : 6);
  const dx = next === 'word' ? 1.85 : next === 'syllable' ? 1.15 : 0.85;
  const dy = next === 'sentence' ? 1.45 : 0.95;
  const rows = Math.ceil(pieces.length / cols);

  n.children = pieces.map((text, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const pos = vec(origin.x + (col - (cols - 1) / 2) * dx, origin.y - (row - (rows - 1) / 2) * dy, origin.z + 0.45);
    return makeNode(doc, { level: next, text, parent: id, pageId: n.pageId, pos }).id;
  });
  return { select: [n.children[0]], msg: `Quebrado em ${pieces.length} ${LEVELS[next].label.toLowerCase()}(s).` };
}

/** Reagrupa a família do nó: o pai volta a ser um bloco único com o texto atual dos filhos. */
export function regroup(doc: Doc, id: string): Result {
  const parentId = doc.nodes[id].parent;
  if (!parentId) return { error: 'Este bloco não pertence a uma família quebrada.' };
  const p = doc.nodes[parentId];
  p.text = fullText(doc, parentId);
  p.children!.forEach((c) => deleteSubtree(doc, c));
  p.children = null;
  return { select: [parentId], msg: `Família reagrupada como ${LEVELS[p.level].label}.` };
}

/** Grava a disposição espacial atual como ordem lógica entre os irmãos do nó. */
export function applySpatialOrder(doc: Doc, id: string, posOf: PosOf): Result {
  const sibs = siblingsOf(doc, id);
  const seps = sibs.map((s) => trailingWs(fullText(doc, s)));
  const sorted = [...sibs].sort((a, b) => spatialCompare(posOf(a), posOf(b)));
  if (sorted.every((s, i) => s === sibs[i])) return { error: 'A ordem espacial já coincide com a ordem do texto.' };
  sibs.splice(0, sibs.length, ...sorted);
  sibs.forEach((s, i) => setTrailing(doc, s, seps[i])); // separadores ficam na posição, não com o pedaço
  return { select: [id], msg: 'Ordem do texto atualizada pela posição espacial.' };
}

/** Une blocos visíveis arbitrários (ordem espacial) num novo bloco, no lugar do primeiro. */
export function merge(doc: Doc, ids: string[], posOf: PosOf): Result {
  if (ids.length < 2) return { error: 'Use Shift + Clique para selecionar 2 ou mais blocos.' };
  const order = [...ids].sort((a, b) => spatialCompare(posOf(a), posOf(b)));
  const nodes = order.map((id) => doc.nodes[id]);
  const subWord = nodes.every((n) => n.level === 'syllable' || n.level === 'letter');
  const text = nodes
    .map((n, i) => (i < nodes.length - 1 && !subWord && !/\s$/.test(n.text) ? n.text + ' ' : n.text))
    .join('');
  const level: Level = subWord ? 'word' : nodes.some((n) => n.level === 'paragraph') ? 'paragraph' : 'sentence';

  const first = nodes[0];
  const merged = makeNode(doc, { level, text, parent: first.parent, pageId: first.pageId, pos: centroid(order.map(posOf)) });
  const sibs = siblingsOf(doc, first.id);
  sibs.splice(sibs.indexOf(first.id), 0, merged.id);
  order.forEach((id) => { detach(doc, id); deleteSubtree(doc, id); });
  return { select: [merged.id], msg: `${ids.length} blocos unidos em um novo bloco.` };
}

export function remove(doc: Doc, ids: string[]): Result {
  if (!ids.length) return { error: 'Nada selecionado.' };
  ids.forEach((id) => { if (doc.nodes[id]) { detach(doc, id); deleteSubtree(doc, id); } });
  return { select: [], msg: 'Bloco(s) removido(s).' };
}

export function editText(doc: Doc, id: string, text: string): Result {
  const n = doc.nodes[id];
  if (!text.trim()) return { error: 'Digite algum texto antes de confirmar.' };
  n.text = text.trim() + trailingWs(n.text);
  return { select: [id], msg: 'Texto atualizado.' };
}

export function moveTo(doc: Doc, ids: string[], pos: (id: string) => Vec3): Result {
  ids.forEach((id) => Object.assign(doc.nodes[id], { anchored: false, pos: pos(id) }));
  return { select: ids };
}

export function setScale(doc: Doc, ids: string[], scale: number): Result {
  ids.forEach((id) => (doc.nodes[id].scale = scale));
  return { select: ids };
}

/** Ancora na página. Se for outra página, o bloco muda de lugar no texto (vai para o fim dela). */
export function anchor(doc: Doc, id: string, pageId: string, offset: Vec3): Result {
  const n = doc.nodes[id];
  const page = doc.pages.find((p) => p.id === pageId)!;
  const moved = n.pageId !== pageId;
  if (moved) {
    detach(doc, id);
    n.parent = null;
    n.pageId = pageId;
    page.children.push(id);
  }
  Object.assign(n, { anchored: true, offset });
  return { select: [id], msg: `Ancorado na ${page.title.split('—')[0].trim()}${moved ? ' (movido para o fim do texto dela)' : ''}.` };
}

export function addBlock(doc: Doc, text: string, pageIndex: number, pos: Vec3): Result {
  text = text.trim();
  if (!text) return { error: 'Digite algum texto antes de confirmar.' };
  const page = doc.pages[pageIndex] ?? addPageTo(doc, 'Página 1 — Nova Seção', [], 0, 0);
  const level: Level = text.length > 90 ? 'paragraph' : text.includes(' ') ? 'sentence' : 'word';
  const n = makeNode(doc, { level, text, pageId: page.id, pos });
  page.children.push(n.id);
  return { select: [n.id], msg: 'Novo bloco flutuante adicionado.' };
}

export function addPage(doc: Doc, text: string): Result {
  const paras = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  if (!paras.length) return { error: 'Digite algum texto antes de confirmar.' };
  addPageTo(doc, `Página ${doc.pages.length + 1} — Nova Seção`, paras, 1.6, 2.2);
  return { select: [], msg: 'Nova página criada no espaço.' };
}
