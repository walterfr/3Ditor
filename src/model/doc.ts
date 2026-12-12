// Modelo do documento: árvore lógica sem perdas + estado espacial por nó.
// - Ordem de leitura = ordem em `children` (página → raízes → filhos). Posição no espaço é só visual.
// - Quebrar = expandir (o pai continua existindo); Recolher guarda as peças; Reagrupar (fixar) as apaga. Texto dos filhos concatenado === texto do pai.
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
  /** Família recolhida: o nó aparece inteiro (texto = fullText) e os filhos ficam guardados, com posições e edições. */
  collapsed?: boolean;
  pageId: string; // página que contém a raiz deste nó
  anchored: boolean; // true: posição = página + offset; false: posição = pos (mundo)
  offset: Vec3;
  pos: Vec3;
  scale: number;
}

/** Página tirada do layout: solta onde foi largada (`pos`) ou na prateleira (`shelf` = ordem de chegada). */
export type PagePose = { pos: Vec3 } | { shelf: number };
/**
 * Formato das páginas importadas de PDF (1 página do PDF = 1 página): `stack` = folhas grampeadas (páginas com o
 * mesmo `stack` ocupam um lugar só, uma atrás da outra); `tall` = folha alongada (cresce para baixo até caber);
 * `k` = letra menor só nesta página (escala dos blocos ancorados).
 */
export interface Page { id: string; title: string; children: string[]; pose?: PagePose; stack?: string; tall?: true; k?: number }
export type PdfMode = 'folhas' | 'alongada' | 'menor';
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
    if (n.children && !n.collapsed) n.children.forEach(walk);
    else out.push(id);
  };
  doc.pages.forEach((p) => p.children.forEach(walk));
  return out;
}

/** Peças visíveis que a família recolhida guarda (o que reaparece ao expandir). */
export function pieceCount(doc: Doc, id: string): number {
  return doc.nodes[id].children!.reduce((s, c) => s + (doc.nodes[c].children && !doc.nodes[c].collapsed ? pieceCount(doc, c) : 1), 0);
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

/** Página do nó e de toda a família guardada nele (recolhida). */
function setPage(doc: Doc, id: string, pageId: string) {
  const n = doc.nodes[id];
  n.pageId = pageId;
  n.children?.forEach((c) => setPage(doc, c, pageId));
}

/** Peças soltas guardadas na família recolhida acompanham o deslocamento do bloco. */
function shiftPieces(doc: Doc, id: string, d: Vec3) {
  doc.nodes[id].children?.forEach((c) => {
    const k = doc.nodes[c];
    if (!k.anchored) k.pos = vec(k.pos.x + d.x, k.pos.y + d.y, k.pos.z + d.z);
    shiftPieces(doc, c, d);
  });
}

const centroid = (ps: Vec3[]): Vec3 =>
  vec(...(['x', 'y', 'z'] as const).map((k) => ps.reduce((s, p) => s + p[k], 0) / ps.length) as [number, number, number]);

// ---------- operações ----------

const ORDER = Object.keys(LEVELS) as Level[];

/** `deepest` = nível mais fino permitido para as peças (fora do Microscópio, Quebrar para no período). */
export function split(doc: Doc, id: string, origin: Vec3, deepest: Level = 'letter'): Result {
  const n = doc.nodes[id];
  if (n.collapsed) return expand(doc, id); // família guardada: quebrar = trazer as peças de volta
  if (!LEVELS[n.level].next) return { error: 'Nível mínimo atingido (Letra).' };
  // Desce níveis até haver ≥2 pedaços (período único → palavras; monossílabo → letras)
  let level: Level = n.level;
  let pieces: string[] = [];
  while (LEVELS[level].next && pieces.length < 2) {
    if (ORDER.indexOf(LEVELS[level].next!) > ORDER.indexOf(deepest)) {
      return { error: 'Fora do Microscópio, Quebrar para no período: abra o ◎ Microscópio (ou clique duplo no período).' };
    }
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

/**
 * Reagrupa (fixa) a família do nó: o pai volta a ser um bloco único com o texto atual dos filhos, e as
 * peças são apagadas. Num bloco recolhido, fixa a família dele.
 */
export function regroup(doc: Doc, id: string): Result {
  const parentId = doc.nodes[id].collapsed ? id : doc.nodes[id].parent;
  if (!parentId) return { error: 'Este bloco não pertence a uma família quebrada.' };
  const p = doc.nodes[parentId];
  p.text = fullText(doc, parentId);
  p.children!.forEach((c) => deleteSubtree(doc, c));
  p.children = null;
  delete p.collapsed;
  return { select: [parentId], msg: `Família reagrupada como ${LEVELS[p.level].label}.` };
}

/** Recolhe a família `id` (o pai): ele volta a aparecer inteiro; as peças ficam guardadas onde estão. */
export function collapse(doc: Doc, id: string): Result {
  const n = doc.nodes[id];
  if (!n?.children || n.collapsed) return { error: 'Este bloco não pertence a uma família quebrada.' };
  n.collapsed = true;
  return { select: [id], msg: `Família recolhida (${pieceCount(doc, id)} peças). ▸ Expandir traz as peças de volta.` };
}

/** Expande a família recolhida: as peças voltam exatamente onde estavam. */
export function expand(doc: Doc, id: string): Result {
  const n = doc.nodes[id];
  if (!n?.collapsed) return { error: 'Esta família não está recolhida.' };
  delete n.collapsed;
  return { select: [], msg: `Família expandida (${pieceCount(doc, id)} peças).` };
}

/**
 * Reencaixe por colisão: peças irmãs soltas antes/depois de `target` e a família se reagrupa nessa ordem.
 * Separadores (espaços) ficam na posição, como em applySpatialOrder.
 */
export function snapTo(doc: Doc, ids: string[], target: string, side: 'before' | 'after'): Result {
  const parent = doc.nodes[target]?.parent;
  if (!parent || !ids.length || ids.includes(target) || ids.some((id) => doc.nodes[id]?.parent !== parent)) {
    return { error: 'Só peças da mesma família se reencaixam.' };
  }
  const sibs = doc.nodes[parent].children!;
  const seps = sibs.map((s) => trailingWs(fullText(doc, s)));
  const moving = sibs.filter((s) => ids.includes(s));
  const rest = sibs.filter((s) => !ids.includes(s));
  rest.splice(rest.indexOf(target) + (side === 'after' ? 1 : 0), 0, ...moving);
  sibs.splice(0, sibs.length, ...rest);
  sibs.forEach((s, i) => setTrailing(doc, s, seps[i]));
  return regroup(doc, target);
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

/** Irmãos do nó fora do lugar que applySpatialOrder lhes daria (vazio = a ordem já coincide). */
export function spatialMismatch(doc: Doc, id: string, posOf: PosOf): string[] {
  const sibs = siblingsOf(doc, id);
  const sorted = [...sibs].sort((a, b) => spatialCompare(posOf(a), posOf(b)));
  return sibs.filter((s, i) => sorted[i] !== s);
}

/** Une blocos visíveis arbitrários (ordem espacial) num novo bloco, no lugar do primeiro. */
export function merge(doc: Doc, ids: string[], posOf: PosOf): Result {
  if (ids.length < 2) return { error: 'Use Shift + Clique para selecionar 2 ou mais blocos.' };
  const order = [...ids].sort((a, b) => spatialCompare(posOf(a), posOf(b)));
  const nodes = order.map((id) => doc.nodes[id]);
  const subWord = nodes.every((n) => n.level === 'syllable' || n.level === 'letter');
  const text = nodes
    .map((n) => fullText(doc, n.id)) // família recolhida entra com o texto atual das peças
    .map((t, i) => (i < nodes.length - 1 && !subWord && !/\s$/.test(t) ? t + ' ' : t))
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
  if (n.collapsed) return { error: 'Família recolhida: ▸ Expandir para editar as peças, ou Reagrupar (fixar).' };
  if (!text.trim()) return { error: 'Digite algum texto antes de confirmar.' };
  n.text = text.trim() + trailingWs(n.text);
  return { select: [id], msg: 'Texto atualizado.' };
}

/** `from` = posição atual de quem está ancorado (o doc não sabe onde o fluxo da página o pôs). */
export function moveTo(doc: Doc, ids: string[], pos: (id: string) => Vec3, from?: PosOf): Result {
  ids.forEach((id) => {
    const n = doc.nodes[id];
    const to = pos(id);
    const old = n.anchored ? from?.(id) : n.pos;
    if (n.collapsed && old) shiftPieces(doc, id, vec(to.x - old.x, to.y - old.y, to.z - old.z));
    Object.assign(n, { anchored: false, pos: to });
  });
  return { select: ids };
}

/**
 * Tira a página do layout (para a prateleira ou para `pose.pos`). `keepText` = o texto ancorado vai junto;
 * senão fica solto no ar onde está (`posOf`), ainda pertencendo à página (a ordem do texto não muda).
 */
export function movePage(doc: Doc, pageId: string, pose: { pos: Vec3 } | 'shelf', keepText: boolean, posOf: PosOf): Result {
  const page = doc.pages.find((p) => p.id === pageId);
  if (!page) return { error: 'Página inexistente.' };
  if (!keepText) {
    const loosen = (id: string) => {
      const n = doc.nodes[id];
      if (n.anchored) Object.assign(n, { anchored: false, pos: posOf(id) });
      n.children?.forEach(loosen);
    };
    page.children.forEach(loosen);
  }
  const shelf = Math.max(0, ...doc.pages.map((p) => (p.pose && 'shelf' in p.pose ? p.pose.shelf : 0))) + 1;
  page.pose = pose === 'shelf' ? { shelf } : pose;
  return { select: [], msg: `${pose === 'shelf' ? 'Página na prateleira' : 'Página movida'}${keepText ? '' : ' (texto ficou no ar)'}. Dois cliques no título a devolvem.` };
}

/** Troca uma página da prateleira com a da frente: a da prateleira volta ao layout, a da frente fica no lugar dela na prateleira. */
export function swapShelf(doc: Doc, shelfId: string, frontId: string): Result {
  const s = doc.pages.find((p) => p.id === shelfId);
  const f = doc.pages.find((p) => p.id === frontId);
  if (!s?.pose || !('shelf' in s.pose) || !f || f === s) return { error: 'Nada para trocar.' };
  if (f.pose) return { error: 'A página da frente está fora do lugar: devolva-a antes de trocar.' };
  f.pose = { shelf: s.pose.shelf };
  delete s.pose;
  return { select: [], msg: `"${s.title}" na frente; "${f.title}" na prateleira. Ctrl+Z desfaz.` };
}

/** Devolve a página ao layout (pilha / lado a lado / cascata). */
export function restorePage(doc: Doc, pageId: string): Result {
  const page = doc.pages.find((p) => p.id === pageId);
  if (!page?.pose) return { error: 'A página já está no lugar.' };
  delete page.pose;
  return { select: [], msg: 'Página de volta ao lugar.' };
}

/** Ancora na página. Se for outra página, o bloco muda de lugar no texto (vai para o fim dela). */
export function anchor(doc: Doc, id: string, pageId: string, offset: Vec3): Result {
  const n = doc.nodes[id];
  const page = doc.pages.find((p) => p.id === pageId)!;
  const moved = n.pageId !== pageId;
  if (moved) {
    detach(doc, id);
    n.parent = null;
    setPage(doc, id, pageId);
    page.children.push(id);
  }
  Object.assign(n, { anchored: true, offset });
  return { select: [id], msg: `Ancorado na ${page.title.split('—')[0].trim()}${moved ? ' (movido para o fim do texto dela)' : ''}.` };
}

/**
 * Encaixa blocos (em ordem de leitura) na página, logo antes/depois de `ref` na árvore; sem `ref`, no fim
 * da página. Ficam ancorados: a posição passa a vir do fluxo da página (ordem do texto).
 */
export function place(doc: Doc, ids: string[], pageId: string, ref: string | null, side: 'before' | 'after'): Result {
  const page = doc.pages.find((p) => p.id === pageId);
  if (!page || !ids.length || (ref && (!doc.nodes[ref] || ids.includes(ref)))) return { error: 'Encaixe inválido.' };
  for (const id of ids) {
    detach(doc, id);
    const n = doc.nodes[id];
    const r = ref ? doc.nodes[ref] : null;
    const sibs = r ? siblingsOf(doc, r.id) : page.children;
    sibs.splice(r ? sibs.indexOf(r.id) + (side === 'after' ? 1 : 0) : sibs.length, 0, id);
    Object.assign(n, { parent: r ? r.parent : null, anchored: true });
    setPage(doc, id, pageId);
    spaceOut(doc, sibs, sibs.indexOf(id));
    [ref, side] = [id, 'after']; // os seguintes vêm logo depois deste
  }
  return { select: ids };
}

const SUBWORD = new Set<Level>(['syllable', 'letter']);
/** Peça encaixada no meio de outras não pode colar nas vizinhas ("fim.Começo"). Dentro de palavra, sem espaço. */
function spaceOut(doc: Doc, sibs: string[], i: number) {
  for (const j of [i - 1, i]) {
    const id = sibs[j];
    if (j < 0 || j >= sibs.length - 1 || SUBWORD.has(doc.nodes[id].level)) continue;
    if (!trailingWs(fullText(doc, id))) setTrailing(doc, id, ' ');
  }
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
  const chunks = paginate(paras);
  const n0 = doc.pages.length;
  chunks.forEach((c, i) => addPageTo(doc, `Página ${n0 + i + 1} — Nova Seção`, c, 1.6, 2.2));
  return { select: [], msg: chunks.length > 1 ? `Texto distribuído em ${chunks.length} páginas.` : 'Nova página criada no espaço.' };
}

// ---------- importar texto (.txt / .md) ----------

/** Tira a marcação do Markdown de uma linha (o texto fica). Vale também para .txt. */
const plainLine = (l: string) => l
  .replace(/^\s*>\s?/, '') // citação
  .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '') // item de lista
  .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1') // [texto](link), ![alt](imagem)
  .replace(/(\*\*|__)(.+?)\1/g, '$2') // **negrito**
  .replace(/(^|[^\w*])[*_](?=\S)(.+?)(?<=\S)[*_](?![\w*])/g, '$1$2') // *itálico* (não mexe em snake_case)
  .replace(/`([^`]*)`/g, '$1');

/**
 * Seções do texto: `#` (qualquer nível) abre seção com aquele título; `---`, `***` ou quebra de página
 * (\f) abrem seção sem título. Linha em branco separa parágrafos; quebra simples vira espaço.
 */
export function parseText(text: string): { title: string | null; paras: string[] }[] {
  const sections: { title: string | null; lines: string[] }[] = [{ title: null, lines: [] }];
  for (const line of text.replace(/\r\n?/g, '\n').replace(/\f/g, '\n***\n').split('\n')) {
    const h = line.match(/^\s{0,3}#{1,6}\s+(.*?)[\s#]*$/);
    if (h || /^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) sections.push({ title: h ? plainLine(h[1]).trim() : null, lines: [] });
    else sections.at(-1)!.lines.push(plainLine(line));
  }
  return sections
    .map((s) => ({ title: s.title, paras: s.lines.join('\n').split(/\n\s*\n/).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean) }))
    .filter((s) => s.paras.length);
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/**
 * Texto extraído de PDF/OCR → parágrafos: linha em branco separa; as linhas de um bloco se juntam e
 * "pala-⏎vra" (hífen no fim da linha + minúscula) volta a ser "palavra"; "1990-⏎2000" fica "1990-2000".
 */
// ponytail: palavra composta quebrada no hífen ("guarda-⏎chuva") também perde o hífen; dicionário resolveria.
export const joinLines = (text: string) => text.replace(/\r\n?/g, '\n').split(/\n[ \t]*\n/)
  .map((b) => b.replace(/(\p{L})-[ \t]*\n[ \t]*(?=\p{Ll})/gu, '$1').replace(/([\p{L}\d])-[ \t]*\n[ \t]*(?=[\p{L}\d])/gu, '$1-')
    .replace(/\s+/g, ' ').trim())
  .filter(Boolean);

/** Acrescenta o texto como páginas novas no fim (títulos das seções; página cheia continua em "Título (2)"). */
export const importText = (doc: Doc, text: string, name: string) => importSections(doc, parseText(text), name);

/**
 * Seções já separadas (ex.: uma por página do PDF) → páginas novas no fim. Sem `mode`, seção que não cabe continua
 * em "Título (2)"; com `mode` (PDF), cada seção vira 1 página: folhas grampeadas, folha alongada ou letra menor.
 */
export function importSections(doc: Doc, sections: { title: string | null; paras: string[] }[], name: string, mode?: PdfMode): Result {
  if (!sections.length) return { error: `"${name}" não tem texto para importar.` };
  const base = name.replace(/\.[^.]+$/, '') || 'Texto importado';
  let part = 0;
  let pages = 0;
  let paras = 0;
  for (const s of sections) {
    const chunks = mode && mode !== 'folhas' ? [s.paras] : paginate(s.paras);
    const stack = mode && chunks.length > 1 ? uid() : undefined;
    chunks.forEach((chunk, i) => {
      const title = s.title ? (stack ? `${s.title} · folha ${i + 1}/${chunks.length}` : i ? `${s.title} (${i + 1})` : s.title) : `${base} — parte ${++part}`;
      const page = addPageTo(doc, title, chunk, 1.6, 2.2);
      if (stack) page.stack = stack;
      if (mode === 'alongada' && fitScale(chunk) < 1) page.tall = true;
      if (mode === 'menor' && fitScale(chunk) < 1) page.k = fitScale(chunk);
      pages++;
      paras += chunk.length;
    });
  }
  return { select: [], msg: `"${name}": ${plural(pages, 'página', 'páginas')}, ${plural(paras, 'parágrafo', 'parágrafos')} importados. Ctrl+Z desfaz.` };
}

/**
 * Página cheia: os blocos dela a partir do `fits`-ésimo (ordem do texto) vão para o começo da continuação
 * "Título (2)" ("(3)" se esta já é a 2…), criada logo depois se ainda não existir. A ordem do texto não muda.
 */
export function repaginate(doc: Doc, pageId: string, fits: number): Result {
  const i = doc.pages.findIndex((p) => p.id === pageId);
  const page = doc.pages[i];
  if (!page || fits < 1 || fits >= page.children.length) return { error: 'Nada a repaginar: a página não está cheia.' };
  const m = page.title.match(/^(.*) \((\d+)\)$/);
  const title = m ? `${m[1]} (${+m[2] + 1})` : `${page.title} (2)`;
  const next = doc.pages.find((p) => p.title === title) ?? { id: uid(), title, children: [], ...(page.stack && { stack: page.stack }), ...(page.k && { k: page.k }) };
  if (!doc.pages.includes(next)) doc.pages.splice(i + 1, 0, next);
  const moved = page.children.splice(fits);
  moved.forEach((id) => setPage(doc, id, next.id));
  next.children.unshift(...moved);
  return { select: [], msg: `${plural(moved.length, 'bloco foi', 'blocos foram')} para "${title}". Ctrl+Z desfaz.` };
}

/** Volta uma página da demonstração (reconhecida pelo título) aos parágrafos originais. */
export function resetPage(doc: Doc, pageIndex: number): Result {
  const page = doc.pages[pageIndex];
  const demo = INITIAL_PAGES.find((p) => p.title === page?.title);
  if (!page || !demo) return { error: 'Esta página não faz parte da demonstração.' };
  const drop = (id: string) => { doc.nodes[id].children?.forEach(drop); delete doc.nodes[id]; };
  page.children.forEach(drop);
  page.children = demo.paragraphs.map((text, i) =>
    makeNode(doc, { level: 'paragraph', text, pageId: page.id, anchored: true, offset: vec(0, 1.4 - i * 2.5, 0.15) }).id);
  return { select: [], msg: 'Página restaurada. Ctrl+Z desfaz.' };
}

// ponytail: altura estimada por contagem de caracteres (~46 por linha no cartão de parágrafo), não pelo
// texto renderizado. Encher a página depois (encaixes): ⤵ Repaginar (pelo fluxo real, ver view.ts).
const PAGE_LINES = 20;
const paraLines = (t: string) => Math.ceil(t.length / 46) + 2; // +2 ≈ rótulo, margens e espaço entre cartões

/** Escala da letra (passos de 0,05, mín. 0,4) para os parágrafos caberem numa folha: letra k× = k× mais letras por linha, linhas k× mais baixas. */
export function fitScale(paras: string[]) {
  let k = 1;
  while (k > 0.4 && paras.reduce((s, p) => s + Math.ceil((p.length * k) / 46) + 2, 0) * k > PAGE_LINES) k = Math.round((k - 0.05) * 100) / 100;
  return k;
}

/** Distribui parágrafos em páginas sem estourar a altura; parágrafo maior que uma página fica sozinho. */
export function paginate(paras: string[]): string[][] {
  const pages: string[][] = [];
  let used = Infinity;
  for (const p of paras) {
    const h = paraLines(p);
    if (used + h > PAGE_LINES) { pages.push([]); used = 0; }
    pages.at(-1)!.push(p);
    used += h;
  }
  return pages;
}
