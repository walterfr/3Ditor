// Cena = projeção do estado. sync() reconcilia doc/view → meshes; tick() anima.
// Posições "ao vivo" (arraste, sliders) mexem só no mesh e viram commit ao soltar.
import * as THREE from 'three';
import { LEVELS } from '../model/levels';
import { fullText, pieceCount, spatialCompare, spatialMismatch, vec, visibleIds, type Doc, type TextNode, type Vec3 } from '../model/doc';
import type { View } from '../store/store';
import { camera, content, controls, renderer, scene, setGridTheme } from './setup';
import { createLabelTexture, createPageTexture } from './textures';
import { cardLayer, cardLayoutVersion, cardText, createCard, disposeCard, placeCard, setCardOpacity, updateCard, type Card } from './card';

type PlaneMesh = THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;

/** obj = grupo do cartão (pose + alvo de clique; moldura e textos são desenhados em lote); é ele que se move. */
/** `cap` = teto de opacidade: 1 normal; menor = fantasma (filtro por nível), sem clique e sem fio. */
interface BlockView { obj: THREE.Group; card: Card; slot: number; key: string; target: THREE.Vector3; animating: boolean; node: TextNode; cap: number }
/** `scale` = escala alvo (prateleira encolhe); o texto ancorado escala junto. */
export interface PageView { mesh: PlaneMesh; key: string; target: THREE.Vector3; targetRot: THREE.Euler; scale: number; /** altura da folha (8; a alongada cresce para baixo, o topo fica em y = 4) */ h: number }

export const blocks = new Map<string, BlockView>();
const pages = new Map<string, PageView>();
/** Ponto de encaixe numa página: inserir antes/depois de `ref` (null = página vazia). */
export interface Drop { pageId: string; index: number; ref: string | null; side: 'before' | 'after' }
/**
 * Arraste em curso: `id` = bloco agarrado; `ids` = todos que se movem junto (seleção);
 * `moved` = já saiu do lugar (só então sai do fluxo); `drop` = encaixe sob o bloco, se houver.
 */
export const drag = { id: null as string | null, ids: new Set<string>(), moved: false, drop: null as Drop | null, snap: null as Snap | null };
/** Bloco sob o mouse / raio do controle (fio fraco); posto por interaction.ts e xr.ts. */
export const hover = { id: null as string | null };
/**
 * Peça irmã sob o bloco arrastado. `hit` = colisão (soltar reagrupa); false = só encostou (só dica).
 * `impact` = chegou rápido: reagrupa na hora, sem soltar.
 */
export interface Snap { id: string; side: 'before' | 'after'; axis: 'x' | 'y'; hit: boolean; impact: boolean }
/** Posição local (no plano da página) de cada bloco ancorado, calculada pelo fluxo. */
const flowPos = new Map<string, THREE.Vector3>();
let flowKey = '';

let doc: Doc;
let view: View;
let gridDark: boolean | null = null;
let camTween: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;

const toVec = (v: THREE.Vector3): Vec3 => vec(v.x, v.y, v.z);
const GHOST = 0.13; // opacidade do bloco escondido pelo filtro
const MICRO_DIM = 0.05; // páginas fora do Microscópio
const MICRO_HIDE = 0; // blocos fora do Microscópio somem (esmaecidos, o texto embolava atrás das peças)
/** `id` é `root` ou está dentro da família dele. */
const within = (d: Doc, id: string, root: string) => {
  for (let k: string | null = id; k; k = d.nodes[k].parent) if (k === root) return true;
  return false;
};

export function sync(d: Doc, v: View) {
  doc = d;
  view = v;
  if (gridDark !== v.dark) setGridTheme((gridDark = v.dark));

  // Páginas
  const livePages = new Set(d.pages.map((p) => p.id));
  for (const [id, pv] of pages) if (!livePages.has(id)) { disposeMesh(pv.mesh); pages.delete(id); }
  for (const p of d.pages) {
    let pv = pages.get(p.id);
    if (!pv) {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(6.4, 8),
        new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false }),
      );
      content.add(mesh);
      pv = { mesh, key: '', target: new THREE.Vector3(), targetRot: new THREE.Euler(), scale: 1, h: PAGE_H };
      pages.set(p.id, pv);
    }
    if (!p.tall) setHeight(pv, PAGE_H);
  }
  paintPages();
  layoutPages();
  flowKey = ''; // doc/visão mudou → refaz o fluxo no próximo quadro

  // Microscópio: o resto da cena (páginas e blocos de fora) esmaece e não recebe clique.
  const micro = v.microscope && d.nodes[v.microscope] ? v.microscope : null;
  const staging = !!stage.id && !stage.back; // palco: o resto da cena escurece e não recebe clique
  for (const [id, pv] of pages) pv.mesh.material.opacity = (micro ? MICRO_DIM : staging ? STAGE_DIM : buried.has(id) ? BURIED_DIM : 1) * (fade.get(id) ?? 1);

  // Blocos: cria antes de remover, para filhos nascerem na posição do pai
  const visible = visibleIds(d);
  const sel = new Set(v.selection);
  if (stage.id && !visible.includes(stage.id)) { stage.id = null; placeholder.visible = false; }
  for (const id of visible) {
    const node = d.nodes[id];
    const bv = blocks.get(id) ?? createBlock(id, node);
    bv.node = node;
    bv.cap = micro && !within(d, id, micro) ? MICRO_HIDE : v.hidden.includes(node.level) || (v.looseOnly && node.anchored) ? GHOST : 1;
    if (staging && id !== stage.id) bv.cap = Math.min(bv.cap, STAGE_DIM);
    if (node.anchored && buried.has(node.pageId)) bv.cap = 0; // folha de trás do maço: o texto some
    if (node.anchored && (fade.get(node.pageId) ?? 1) < 1) bv.cap = Math.min(bv.cap, fade.get(node.pageId)!); // fita: bordas esmaecem, sem clique
    // Recolhido: texto atual das peças + selo "N peças" (moldura tracejada).
    const text = (node.collapsed ? fullText(d, id) : node.text).trim();
    const pieces = node.collapsed ? pieceCount(d, id) : 0;
    const key = `${text}|${pieces}|${node.level}|${sel.has(id)}|${v.dark}|${v.frame}|${v.labels}|${node.anchored && kOf(node.pageId)}`;
    if (bv.key !== key) restyle(bv, key, sel.has(id), text, pieces);
    // Sem escala própria (node.scale é ignorado): o tamanho na tela vem só da distância. Só a prateleira encolhe.
    bv.obj.scale.setScalar(node.anchored ? (pages.get(node.pageId)?.scale ?? 1) * kOf(node.pageId) : 1);
    targetOf(node, bv.target);
    if (!drag.ids.has(id)) bv.animating = true;
  }
  const liveBlocks = new Set(visible);
  for (const [id, bv] of blocks) {
    if (liveBlocks.has(id)) continue;
    content.remove(bv.obj);
    disposeCard(bv.card);
    blocks.delete(id);
  }
  rebuildTethers();
}

const PAGE_H = 8;
const BURIED_DIM = 0.35;
/** Folhas de trás de um maço grampeado (só a da frente mostra o texto e recebe encaixe). */
const buried = new Set<string>();
/** Escala da letra nos blocos ancorados da página (modo "letra menor" do PDF). */
const kOf = (pageId: string) => doc.pages.find((p) => p.id === pageId)?.k ?? 1;
/** Fim da folha (y local): linha "fim da folha" e lixeira ficam abaixo dele. */
const bottomOf = (pv: PageView) => PAGE_H / 2 - pv.h;
/** Troca a altura da folha (topo fixo em y = 4). Devolve se mudou. */
function setHeight(pv: PageView, h: number) {
  if (pv.h === h) return false;
  pv.mesh.geometry.dispose();
  pv.mesh.geometry = new THREE.PlaneGeometry(6.4, h).translate(0, (PAGE_H - h) / 2, 0);
  pv.h = h;
  return true;
}

/** Textura da página: título, tema e aviso de página cheia. */
function paintPages() {
  for (const p of doc.pages) {
    const pv = pages.get(p.id)!;
    const extra = overflow.get(p.id)?.extra ?? 0;
    const key = `${p.title}|${view.dark}|${extra}|${pv.h}`;
    if (pv.key === key) continue;
    pv.mesh.material.map?.dispose();
    pv.mesh.material.map = createPageTexture(p.title, view.dark, extra, pv.h);
    pv.mesh.material.needsUpdate = true;
    pv.key = key;
  }
}

function createBlock(id: string, node: TextNode): BlockView {
  const card = createCard(id);
  card.group.position.copy(spawnPos(node));
  content.add(card.group);
  const bv: BlockView = { obj: card.group, card, slot: 0, key: '', target: new THREE.Vector3(), animating: true, node, cap: 1 };
  blocks.set(id, bv);
  return bv;
}

/** Filho nasce no pai; pai reagrupado nasce no centro dos filhos; o resto nasce no alvo. */
function spawnPos(node: TextNode): THREE.Vector3 {
  const parent = node.parent && blocks.get(node.parent);
  if (parent) return parent.obj.position.clone();
  const kids = [...blocks.values()].filter((b) => b.node.parent === node.id);
  if (kids.length) return kids.reduce((s, b) => s.add(b.obj.position), new THREE.Vector3()).divideScalar(kids.length);
  return targetOf(node, new THREE.Vector3());
}

function restyle(bv: BlockView, key: string, selected: boolean, text: string, pieces: number) {
  updateCard(bv.card, text, bv.node.level, selected, view.dark, view.frame, view.labels, pieces, bv.node.anchored ? 1 / kOf(bv.node.pageId) : 1);
  bv.key = key;
}

// Molduras e textos de todos os cartões são 2 lotes (ver card.ts), desenhados depois das páginas.
content.add(cardLayer);

// Fios de referência (bloco solto → página): todos num único LineSegments = 1 draw call.
// Só no contexto: selecionados e arrastados (forte) e o bloco sob o mouse/raio (fraco); os demais têm comprimento zero.
const tethers = new THREE.LineSegments(
  new THREE.BufferGeometry(),
  new THREE.LineBasicMaterial({ vertexColors: true, transparent: true }),
);
tethers.frustumCulled = false;
content.add(tethers);

function rebuildTethers() {
  const pos = new Float32Array(blocks.size * 6);
  const col = new Float32Array(blocks.size * 8); // RGBA: o alfa (forte/fraco) é posto a cada quadro
  const c = new THREE.Color();
  let i = 0;
  for (const b of blocks.values()) {
    b.slot = i;
    c.set(LEVELS[b.node.level].color);
    col.set([c.r, c.g, c.b, 0, c.r, c.g, c.b, 0], i * 8);
    i++;
  }
  tethers.geometry.dispose();
  tethers.geometry = new THREE.BufferGeometry();
  tethers.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  tethers.geometry.setAttribute('color', new THREE.BufferAttribute(col, 4));
}

function disposeMesh(mesh: PlaneMesh) {
  content.remove(mesh);
  mesh.geometry.dispose();
  mesh.material.map?.dispose();
  mesh.material.dispose();
}

function targetOf(node: TextNode, out: THREE.Vector3): THREE.Vector3 {
  const pv = node.anchored && pages.get(node.pageId);
  if (!pv) return out.set(node.pos.x, node.pos.y, node.pos.z);
  return out.copy(flowPos.get(node.id) ?? node.offset).multiplyScalar(pv.scale).applyEuler(pv.targetRot).add(pv.target);
}

// ---------- fluxo: ancorados se dispõem na página pela ordem do texto ----------

const FLOW = { width: 5.8, top: 3.25, gap: 0.14, z: 0.15, bottom: -3.75 }; // bottom = linha "fim da folha" (folha de altura 8; ver textures.ts)
/**
 * Página cheia (pelo fluxo real): `extra` = blocos que passam do fim da folha; `keep` = quantos blocos da
 * página (ordem do texto) ficam nela no ⤵ Repaginar — a família do 1º que transborda vai inteira.
 */
export const overflow = new Map<string, { extra: number; keep: number }>();
/**
 * Avisado depois de cada refluxo (página cheia, encaixe) e quando muda `mismatch` (irmãos do selecionado fora da ordem espacial,
 * como em applySpatialOrder): o HUD atualiza o que depende disso.
 */
export const flowInfo = {
  onChange: () => {},
  mismatch: [] as string[],
  /** Encaixe em curso: textos em volta do ponto de entrada (more = há mais antes/depois). */
  drop: null as { before: string[]; moving: string[]; after: string[]; more: [boolean, boolean] } | null,
};

/** Blocos no fluxo da página, em ordem de leitura (os que estão sendo arrastados saem). */
function flowItems(pageId: string, order: string[]) {
  return order.filter((id) => {
    const n = doc.nodes[id];
    return n.anchored && n.pageId === pageId && !(drag.moved && drag.ids.has(id));
  });
}

function sizeOf(id: string) {
  const b = blocks.get(id);
  const s = stage.id === id && !stage.back ? stage.size : b?.card.size.w ? b.card.size : { w: 2, h: 0.8 }; // antes do 1º layout do texto; no palco, o lugar fica guardado
  const k = b?.node.anchored ? kOf(b.node.pageId) : 1;
  return { w: s.w * k, h: s.h * k };
}

/** Linhas centralizadas, quebrando pela largura da página. O encaixe em curso abre espaço (placeholder). */
function layoutFlow() {
  let grew = false;
  flowPos.clear();
  overflow.clear();
  ghosts.length = 0;
  dropFlow = [];
  const order = visibleIds(doc);
  for (const page of doc.pages) {
    const items: { id: string | null; w: number; h: number }[] = flowItems(page.id, order).map((id) => ({ id, ...sizeOf(id) }));
    if (drag.drop?.pageId === page.id) {
      items.splice(drag.drop.index, 0, ...[...drag.ids].map((id) => ({ id: null, ...sizeOf(id) })));
      dropFlow = items.map((it) => it.id);
    }
    let y = FLOW.top;
    let row: typeof items = [];
    const over: string[] = [];
    const rowW = () => row.reduce((s, it) => s + it.w, 0) + FLOW.gap * (row.length - 1);
    const flush = () => {
      const h = Math.max(...row.map((it) => it.h));
      let x = -rowW() / 2;
      for (const it of row) {
        if (it.id) flowPos.set(it.id, new THREE.Vector3(x + it.w / 2, y - h / 2, FLOW.z));
        if (it.id && y - h < FLOW.bottom) over.push(it.id);
        if (!it.id) ghosts.push({ x: x + it.w / 2, y: y - h / 2, w: it.w, h: it.h });
        x += it.w + FLOW.gap;
      }
      y -= h + FLOW.gap;
      row = [];
    };
    for (const it of items) {
      if (row.length && rowW() + FLOW.gap + it.w > FLOW.width) flush();
      row.push(it);
    }
    if (row.length) flush();
    if (page.tall) { grew = setHeight(pages.get(page.id)!, Math.max(PAGE_H, Math.ceil((PAGE_H / 2 - y + 0.25) * 2) / 2)) || grew; continue; }
    let root = over[0];
    while (root && doc.nodes[root].parent) root = doc.nodes[root].parent!;
    if (root) overflow.set(page.id, { extra: over.length, keep: page.children.indexOf(root) });
  }
  if (grew) layoutPages(); // folha alongada mudou de altura: a cascata e a prateleira abrem espaço
}

/** Chamado durante o arraste: acha a página sob o bloco agarrado e onde ele entraria no texto. */
export function updateDrop() {
  const lead = drag.id && blocks.get(drag.id);
  if (!lead) return;
  drag.drop = null;
  drag.snap = findSnap(lead);
  placeSnapMark();
  if (drag.snap?.hit) { if (dropKey !== '-') { dropKey = '-'; flowKey = ''; } return; } // colisão vence o encaixe na página
  const order = visibleIds(doc);
  for (const [pageId, pv] of pages) {
    const inv = new THREE.Euler(-pv.targetRot.x, -pv.targetRot.y, -pv.targetRot.z);
    const local = lead.obj.position.clone().sub(pv.target).applyEuler(inv).divideScalar(pv.scale);
    if (buried.has(pageId) || Math.abs(local.x) > 3.6 || local.y > 4.3 || local.y < bottomOf(pv) - 0.6 || Math.abs(local.z) > 1.2) continue;
    const flow = flowItems(pageId, order);
    let index = flow.findIndex((id) => flowPos.has(id) && spatialCompare(local, flowPos.get(id)!) < 0);
    if (index < 0) index = flow.length;
    drag.drop = index < flow.length
      ? { pageId, index, ref: flow[index], side: 'before' }
      : { pageId, index, ref: flow.at(-1) ?? null, side: 'after' };
    break;
  }
  const key = drag.drop ? `${drag.drop.pageId}|${drag.drop.index}` : '-';
  if (key !== dropKey) { dropKey = key; flowKey = ''; }
}
let dropKey = '';

// ---------- reencaixe por colisão entre peças irmãs ----------

const HIT_IN = 0.3; // sobreposição (fração do cartão menor) para colidir…
const HIT_OUT = 0.15; // …e para deixar de colidir com o alvo atual (sem piscar)
const TOUCH_GAP = 0.15; // bordas a esta distância ou menos = encostou
// Impacto forte: velocidade de aproximação (no eixo do choque) que já reagrupa sem soltar.
// ponytail: limiar fixo por modo; calibrar no Quest (mão treme e atrasa) e no mouse se disparar à toa.
const IMPACT_SPEED = () => (renderer.xr.isPresenting ? 0.5 : 25); // AR: m/s; tela: unidades/s
const SPEED_WINDOW = 80; // ms de histórico para medir a velocidade (filtra o tremor)

/** Posições recentes do bloco agarrado (mundo), para a velocidade. */
const trail: { p: THREE.Vector3; t: number }[] = [];
let trailLead: string | null = null;
/** Chamado ao agarrar: a 1ª amostra é a posição de partida (senão um salto de um quadro mede velocidade 0). */
export function startTrail() {
  const lead = drag.id && blocks.get(drag.id);
  trail.length = 0;
  trailLead = drag.id;
  if (lead) trail.push({ p: lead.obj.getWorldPosition(new THREE.Vector3()), t: performance.now() });
}
function leadVelocity(lead: BlockView): THREE.Vector3 {
  const now = performance.now();
  if (trailLead !== drag.id) startTrail();
  // Parado não gera amostras: o repouso não conta como tempo de movimento.
  const last = trail.at(-1);
  if (last && now - last.t > SPEED_WINDOW) trail.splice(0, trail.length, { p: last.p, t: now - SPEED_WINDOW });
  trail.push({ p: lead.obj.getWorldPosition(new THREE.Vector3()), t: now });
  while (trail.length > 2 && now - trail[1].t > SPEED_WINDOW) trail.shift();
  const [a, b] = [trail[0], trail.at(-1)!];
  const dt = (b.t - a.t) / 1000;
  return dt > 0.005 ? b.p.clone().sub(a.p).divideScalar(dt) : new THREE.Vector3();
}

/**
 * Irmã mais próxima que o bloco arrastado colide ou encosta (todos os arrastados têm de ser irmãos dela).
 * Eixo do choque = o de menor penetração (caixas): esquerda/direita ou cima/baixo decide antes/depois.
 */
function findSnap(lead: BlockView): Snap | null {
  const parent = lead.node.parent;
  if (!parent || [...drag.ids].some((id) => doc.nodes[id]?.parent !== parent)) return null;
  const v = leadVelocity(lead);
  const a = lead.obj.position;
  const sa = sizeOf(drag.id!);
  let best: { id: string; overlap: number; dist: number; axis: 'x' | 'y' } | null = null;
  for (const [id, b] of blocks) {
    // Irmã ainda animando (ex.: recém-quebrada, nascendo sobreposta no lugar do pai) não é alvo.
    if (drag.ids.has(id) || b.node.parent !== parent || b.obj.position.distanceTo(b.target) > 0.3) continue;
    const p = b.obj.position;
    if (Math.abs(p.z - a.z) > 0.8) continue;
    const sb = sizeOf(id);
    const gx = Math.abs(p.x - a.x) - (sa.w + sb.w) / 2; // < 0 = sobrepõe no eixo
    const gy = Math.abs(p.y - a.y) - (sa.h + sb.h) / 2;
    if (gx > TOUCH_GAP || gy > TOUCH_GAP) continue;
    const overlap = (Math.max(0, -gx) * Math.max(0, -gy)) / Math.min(sa.w * sa.h, sb.w * sb.h);
    const dist = a.distanceTo(p);
    if (!best || overlap > best.overlap || (overlap === best.overlap && dist < best.dist)) best = { id, overlap, dist, axis: gx >= gy ? 'x' : 'y' };
  }
  if (!best) return null;
  // Lado e sentido do choque pela direção de onde o bloco veio (1ª amostra recente), não pelos centros:
  // caindo bem em cima da irmã os centros coincidem e não dizem nada. (content não gira: eixos do mundo valem.)
  const ax = best.axis;
  const p = blocks.get(best.id)!.obj.getWorldPosition(new THREE.Vector3());
  const from = trail[0]?.p ?? lead.obj.getWorldPosition(new THREE.Vector3());
  const side = (ax === 'x' ? from.x < p.x : from.y > p.y) ? 'before' : 'after';
  const closing = v[ax] * Math.sign(p[ax] - from[ax]); // > 0 = indo de encontro à irmã
  const impact = closing >= IMPACT_SPEED();
  const keep = drag.snap?.hit && drag.snap.id === best.id;
  const hit = impact || best.overlap >= (keep ? HIT_OUT : HIT_IN);
  return { id: best.id, side, axis: ax, hit, impact };
}

// Marca do encaixe: barra na borda do alvo, do lado do choque. Fraca = encostou; forte = colidiu; clarão = impacto.
const snapMark = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false }));
snapMark.renderOrder = 5;
snapMark.visible = false;
content.add(snapMark);
let flash = 0; // 1 → 0: "solda" depois de um impacto

function placeSnapMark() {
  const t = drag.snap && blocks.get(drag.snap.id);
  snapMark.visible = !!t;
  if (!t || !drag.snap) return;
  const { side, axis, hit, impact } = drag.snap;
  const s = sizeOf(drag.snap.id);
  const sign = (side === 'before') === (axis === 'x') ? -1 : 1; // antes = esquerda (x) ou acima (y)
  const k = hit ? 1.15 : 0.8;
  snapMark.position.copy(t.obj.position).add(axis === 'x'
    ? new THREE.Vector3(sign * (s.w / 2 + 0.07), 0, 0.03)
    : new THREE.Vector3(0, sign * (s.h / 2 + 0.07), 0.03));
  snapMark.scale.set(axis === 'x' ? 0.08 : s.w * k, axis === 'x' ? s.h * k : 0.08, 1);
  snapMark.material.color.set(impact ? 0xffffff : LEVELS[t.node.level].color);
  snapMark.material.opacity = hit ? 1 : 0.35;
  if (impact) { flash = 1; snapMark.scale.multiplyScalar(1.6); }
}
/** Some com a marca (arraste acabou ou foi cancelado); depois de um impacto, ela some aos poucos. */
export function clearSnap() {
  drag.snap = null;
  if (!flash) snapMark.visible = false;
}

// ---------- prévia do encaixe na página ----------
// Linha verde no ponto de entrada, fantasma tracejado no lugar aberto, "↓ desce" nos blocos que andam e
// etiqueta "entra antes de … · posição N" junto do bloco arrastado. A tira "ORDEM AO SOLTAR" (PC) fica no HUD.

/** Lugares abertos pelo encaixe (local da página) e ids do fluxo da página do encaixe (null = lugar aberto). */
const ghosts: { x: number; y: number; w: number; h: number }[] = [];
let dropFlow: (string | null)[] = [];
const MAX_DOWN = 64;
const onTop = <T extends THREE.Object3D>(o: T) => { o.renderOrder = 6; o.frustumCulled = false; return o; };
const dropPreview = new THREE.Group(); // filho da página do encaixe
const insertLine = onTop(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x22c55e, depthTest: false })));
const ghostLines = onTop(new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: 0x38bdf8, dashSize: 0.12, gapSize: 0.08, depthTest: false })));
const downTag = createLabelTexture('↓ desce', '#f59e0b');
const downs = onTop(new THREE.InstancedMesh(new THREE.PlaneGeometry(0.2 * downTag.aspect, 0.2), new THREE.MeshBasicMaterial({ map: downTag.texture, transparent: true, depthTest: false }), MAX_DOWN));
dropPreview.add(insertLine, ghostLines, downs);
const dropLabel = onTop(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false })));
dropLabel.visible = false;
content.add(dropLabel);
let dropLabelText = '';
const short = (id: string) => { const t = fullText(doc, id).trim(); return t.length > 30 ? `${t.slice(0, 30)}…` : t; };

function placeDropPreview() {
  const pv = drag.drop && pages.get(drag.drop.pageId);
  dropPreview.visible = dropLabel.visible = !!pv && ghosts.length > 0;
  if (!pv || !drag.drop || !ghosts.length) { flowInfo.drop = null; return; }
  pv.mesh.add(dropPreview);
  const z = FLOW.z + 0.03;
  const [g] = ghosts;
  insertLine.position.set(g.x, g.y + g.h / 2 + FLOW.gap / 2, z);
  insertLine.scale.set(g.w + 0.2, 0.05, 1);
  const seg = ghosts.flatMap(({ x, y, w, h }) => {
    const [l, r, t, b] = [x - w / 2, x + w / 2, y + h / 2, y - h / 2];
    return [l, t, z, r, t, z, r, t, z, r, b, z, r, b, z, l, b, z, l, b, z, l, t, z];
  });
  ghostLines.geometry.dispose();
  ghostLines.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(seg, 3));
  ghostLines.computeLineDistances();
  // Blocos depois do ponto de entrada: descem (ou andam na linha) para abrir espaço.
  const after = dropFlow.slice(dropFlow.lastIndexOf(null) + 1) as string[];
  const m = new THREE.Matrix4();
  downs.count = Math.min(after.length, MAX_DOWN);
  after.slice(0, MAX_DOWN).forEach((id, i) => {
    const p = flowPos.get(id)!;
    const s = sizeOf(id);
    downs.setMatrixAt(i, m.makeTranslation(p.x + s.w / 2 - 0.1 * downTag.aspect - 0.04, p.y - s.h / 2 + 0.14, z));
  });
  downs.instanceMatrix.needsUpdate = true;
  const { index, ref, side } = drag.drop;
  const text = `${ref && side === 'before' ? `entra antes de "${short(ref)}"` : ref ? 'entra no fim da página' : 'entra na página vazia'} · posição ${index + 1}`;
  if (text !== dropLabelText) {
    dropLabelText = text;
    const tag = createLabelTexture(text, '#e2e8f0');
    dropLabel.material.map?.dispose();
    dropLabel.material.map = tag.texture;
    dropLabel.material.needsUpdate = true;
    dropLabel.scale.set(0.26 * tag.aspect, 0.26, 1);
  }
  const before = dropFlow.slice(0, index) as string[];
  const order = visibleIds(doc);
  flowInfo.drop = {
    before: before.slice(-2).map(short), moving: [...drag.ids].sort((a, b) => order.indexOf(a) - order.indexOf(b)).map(short),
    after: after.slice(0, 2).map(short), more: [before.length > 2, after.length > 2],
  };
}

/** Etiqueta do encaixe acompanha o bloco arrastado (logo abaixo dele). */
function followDropLabel() {
  const lead = drag.id && blocks.get(drag.id);
  if (!dropLabel.visible || !lead) return;
  dropLabel.position.copy(lead.obj.position).add(new THREE.Vector3(0, -sizeOf(drag.id!).h / 2 - 0.22, 0.05));
}

/** Página sob cuja base está o bloco agarrado (fora dela, na largura dela) = lixeira do AR; senão null. */
export function belowPage(): PageView | null {
  const lead = drag.id && blocks.get(drag.id);
  if (!lead) return null;
  for (const [id, pv] of pages) {
    const local = lead.obj.position.clone().sub(pv.target).applyEuler(new THREE.Euler(-pv.targetRot.x, -pv.targetRot.y, -pv.targetRot.z)).divideScalar(pv.scale);
    const y = local.y - bottomOf(pv);
    if (!buried.has(id) && Math.abs(local.x) < 3.6 && y < -0.6 && y > -10 && Math.abs(local.z) < 1.2) return pv;
  }
  return null;
}

// Ordem espacial pendente: ponto âmbar no canto dos irmãos soltos fora do lugar (família do selecionado).
const MAX_DOTS = 64;
const dots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.075, 16), new THREE.MeshBasicMaterial({ color: 0xf59e0b, depthTest: false }), MAX_DOTS);
dots.renderOrder = 5;
dots.frustumCulled = false;
dots.count = 0;
content.add(dots);
const dotMatrix = new THREE.Matrix4();
/** Posição de destino (o arrastado vale onde está): não pisca enquanto os blocos animam. */
const goalOf = (id: string) => {
  const b = blocks.get(id);
  return b ? toVec(drag.ids.has(id) ? b.obj.position : b.target) : worldPos(doc, id);
};
function markMismatch() {
  const sel = view.selection[0];
  const mis = sel && doc.nodes[sel] ? spatialMismatch(doc, sel, goalOf) : [];
  if (mis.join() !== flowInfo.mismatch.join()) { flowInfo.mismatch = mis; flowInfo.onChange(); }
  let k = 0;
  for (const id of mis) {
    const b = blocks.get(id);
    if (!b || b.node.anchored || b.cap < 1 || k === MAX_DOTS) continue;
    const s = sizeOf(id);
    const p = b.obj.position;
    dots.setMatrixAt(k++, dotMatrix.makeTranslation(p.x + s.w / 2 - 0.04, p.y + s.h / 2 - 0.04, p.z + 0.03));
  }
  dots.count = k;
  dots.instanceMatrix.needsUpdate = true;
}

/**
 * Lugares do layout: páginas seguidas do mesmo maço (`stack`, folhas grampeadas) dividem um lugar só.
 * Na pilha e na fita, só as páginas no layout contam (as da prateleira/soltas não deixam buraco).
 */
export function slotsOf(d: Doc, layout: View['layout']) {
  return d.pages.map((_, i) => i).filter((i) => layout === 'cascade' || !d.pages[i].pose).reduce<number[][]>((acc, i) => {
    const last = acc.at(-1);
    const st = d.pages[i].stack;
    if (last && st && d.pages[last[0]].stack === st) last.push(i); else acc.push([i]);
    return acc;
  }, []);
}
/** Página ativa depois de andar `n` lugares na fita/pilha (um maço = 1 lugar), sem passar das pontas. */
export function stripStep(n: number): number {
  const slots = slotsOf(doc, view.layout);
  if (!slots.length) return view.activePage;
  const cur = Math.max(0, slots.findIndex((sl) => sl.includes(view.activePage)));
  return slots[THREE.MathUtils.clamp(cur + n, 0, slots.length - 1)][0];
}
/** Fita: opacidade das páginas pela distância da ativa (1 inteira, 0,35 metade na borda, 0 fora da vista). */
const fade = new Map<string, number>();
/** Arraste da fita em curso, em lugares (+ = fita anda para a direita). */
let stripShift = 0;
export function stripDrag(units: number) {
  stripShift = units;
  layoutPages();
  for (const p of doc.pages) followPage(p.id);
}
/** Páginas inteiras de cada lado da ativa: tela comum 1; tela muito larga (dois monitores) 2; AR 2. */
const stripHalf = () => (renderer.xr.isPresenting || camera.aspect >= 3 ? 2 : 1);

function layoutPages() {
  // No maço, a folha ativa fica na frente (senão a 1ª); as outras logo atrás, deslocadas, esmaecidas e sem texto (`buried`).
  // ponytail: ordem da pilha = ordem do documento; devolver uma página fora de sequência não a põe
  // exatamente à frente da antiga ativa (precisaria de ordem de pilha própria, separada do texto).
  const stack = view.layout === 'stack';
  const slots = slotsOf(doc, view.layout);
  const count = slots.length;
  const front = Math.max(0, slots.findIndex((sl) => sl.includes(view.activePage)));
  const hOf = (sl: number[]) => Math.max(...sl.map((i) => pages.get(doc.pages[i].id)!.h));
  let cascadeY = 1.5;
  buried.clear();
  fade.clear();
  slots.forEach((sl, si) => {
    const base = new THREE.Vector3();
    const rot = new THREE.Euler();
    if (stack) {
      const rel = (si - front + count) % Math.max(1, count);
      base.set(rel * 0.45, -rel * 0.15, -rel * 3.4);
    } else if (view.layout === 'side') {
      // Fita (ideia do PaperWM): a ativa no centro, as vizinhas pela metade nas bordas; rola para os lados.
      // AR: arco de raio fixo em volta de quem vê (~1,3 m), cada página virada para os olhos.
      const off = si - front + stripShift;
      if (renderer.xr.isPresenting) {
        const a = (off * 7.2) / ARC_R;
        base.set(ARC_R * Math.sin(a), 0, ARC_R - ARC_R * Math.cos(a));
        rot.set(0, -a, 0);
      } else base.set(off * 7.2, 0, 0);
      const d = Math.abs(off) - stripHalf();
      const f = d <= 0.5 ? 1 : d <= 1.5 ? 0.35 : 0;
      for (const i of sl) fade.set(doc.pages[i].id, f);
    } else {
      base.set(0, cascadeY, 0);
      cascadeY -= hOf(sl) + 0.8; // folha alongada empurra as de baixo
    }
    const top = Math.max(0, sl.indexOf(view.activePage));
    sl.forEach((idx, k) => {
      const j = (k - top + sl.length) % sl.length;
      const pv = pages.get(doc.pages[idx].id)!;
      pv.target.copy(base).add(new THREE.Vector3(0.22 * j, -0.22 * j, -0.12 * j).applyEuler(rot));
      pv.targetRot.copy(rot);
      pv.scale = 1;
      if (j) buried.add(doc.pages[idx].id);
    });
  });
  // Páginas tiradas do layout: soltas onde foram largadas, ou na prateleira (coluna à esquerda, menores).
  const free = doc.pages.filter((p) => !p.pose).map((p) => pages.get(p.id)!.target.x);
  const shelfX = Math.min(0, ...free) - 3.2 - SHELF_SCALE * 3.2 - 0.8;
  const shelved = doc.pages.filter((p) => p.pose && 'shelf' in p.pose).sort((a, b) => shelfOf(a) - shelfOf(b));
  let shelfY = 2.4;
  for (const p of shelved) {
    pages.get(p.id)!.target.set(shelfX, shelfY, 0);
    shelfY -= (pages.get(p.id)!.h * SHELF_SCALE + 0.4);
  }
  for (const p of doc.pages) {
    const pv = pages.get(p.id)!;
    if (!p.pose) continue;
    buried.delete(p.id);
    pv.targetRot.set(0, 0, 0);
    if ('pos' in p.pose) pv.target.set(p.pose.pos.x, p.pose.pos.y, p.pose.pos.z);
    else pv.scale = SHELF_SCALE;
  }
  // Prateleira viva: a espiada sai em tamanho normal por cima do próprio lugar (o ponteiro continua sobre ela);
  // a segurada fica ao lado da página da frente.
  if (peek.id && !isShelved(peek.id)) Object.assign(peek, { id: null, hold: false });
  const pk = peek.id ? pages.get(peek.id) : undefined;
  const fr = pages.get(doc.pages[view.activePage]?.id ?? '');
  if (pk && peek.hold && fr && fr !== pk) pk.target.set(fr.target.x - 6.7, fr.target.y, fr.target.z + 0.6);
  else if (pk) pk.target.set(shelfX + 2.6, pk.target.y - PAGE_H / 2 * (1 - SHELF_SCALE), 1); // topo alinhado com o da miniatura
  if (pk) pk.scale = 1;
  swapBtn.visible = !!pk;
  if (pk && swapBtn.parent !== pk.mesh) pk.mesh.add(swapBtn);
  if (pk) swapBtn.position.set(0, bottomOf(pk) + 0.45, 0.05);
}
const SHELF_SCALE = 0.6;

// ---------- prateleira viva (ideias do OwlhTuck): espiar, segurar, trocar ----------
// Ponteiro (mouse ou raio do controle) parado ~0,4 s sobre uma página da prateleira → ela sai por cima (espiar);
// saiu dela por 0,3 s → volta. Clique nela → fica ao lado da da frente (segurar). Botão ⇄ = trocar com a da frente.

/** Página da prateleira espiada ou segurada (`hold`): estado de visualização, fora do documento e do Desfazer. */
export const peek = { id: null as string | null, hold: false };
/** Último raio do ponteiro (mouse ou controle do Quest); null = fora da cena. */
export const aimRay = { ray: null as THREE.Ray | null };
const DWELL = 400; // ms parado sobre a página da prateleira para espiar
const GRACE = 300; // ms fora dela para voltar
let cand = { id: '', t: 0 };
let away = 0;
let mute = false; // depois de trocar: a que foi para a prateleira fica sob o ponteiro e não deve sair de novo na hora
const isShelved = (id: string) => { const p = doc.pages.find((x) => x.id === id); return !!p?.pose && 'shelf' in p.pose; };
const swapTag = createLabelTexture('⇄ Trocar com a da frente', '#38bdf8');
const swapBtn = new THREE.Mesh(new THREE.PlaneGeometry(0.42 * swapTag.aspect, 0.42), new THREE.MeshBasicMaterial({ map: swapTag.texture, transparent: true, depthTest: false }));
swapBtn.renderOrder = 6;
swapBtn.visible = false;

/** Página da prateleira atingida pelo raio (a mais próxima; inclui a espiada/segurada), ou null. */
export function shelfAt(ray: THREE.Ray): string | null {
  pageRaycaster.ray.copy(ray);
  const shelved = [...pages].filter(([id]) => isShelved(id));
  const hit = pageRaycaster.intersectObjects(shelved.map(([, pv]) => pv.mesh), false)[0];
  return hit ? shelved.find(([, pv]) => pv.mesh === hit.object)![0] : null;
}
/** O raio aperta o botão ⇄ da página espiada: devolve o id dela. */
export function swapAt(ray: THREE.Ray): string | null {
  if (!swapBtn.visible || !peek.id) return null;
  pageRaycaster.ray.copy(ray);
  return pageRaycaster.intersectObject(swapBtn, false).length ? peek.id : null;
}
/** `quiet`: só volta a espiar depois que o ponteiro sair da prateleira. */
export function setPeek(id: string | null, hold = false, quiet = false) {
  mute = quiet;
  if (peek.id === id && peek.hold === hold) return;
  const old = peek.id;
  Object.assign(peek, { id, hold });
  cand.id = '';
  away = 0;
  layoutPages();
  for (const p of new Set([old, id])) {
    if (!p) continue;
    followPage(p);
    for (const b of blocks.values()) if (b.node.anchored && b.node.pageId === p) b.obj.scale.setScalar((pages.get(p)?.scale ?? 1) * kOf(p));
  }
}
/** A cada quadro: espera o ponteiro parar sobre uma página da prateleira; devolve a espiada quando ele sai. */
function peekTick() {
  if (drag.id || !doc) return;
  const ray = aimRay.ray;
  const id = ray ? shelfAt(ray) : null;
  if (mute) { mute = !!id; return; }
  const now = performance.now();
  if (peek.id && !peek.hold) {
    if (id === peek.id) away = 0;
    else if (!away) away = now;
    else if (now - away > GRACE) setPeek(null);
  }
  if (peek.hold || !id || id === peek.id) { cand.id = ''; return; }
  if (cand.id !== id) cand = { id, t: now };
  else if (now - cand.t > DWELL) setPeek(id);
}
const ARC_R = 16.25; // raio do arco no AR, em unidades de página (1,3 m na escala 0,08 de xr.ts)
const shelfOf = (p: Doc['pages'][number]) => (p.pose && 'shelf' in p.pose ? p.pose.shelf : 0);

// ---------- páginas agarradas pela faixa do título ----------

const HANDLE = 0.6; // altura (unidades da página) da faixa do título, no topo; o resto da página gira a câmera
const pageRaycaster = new THREE.Raycaster();
/** Página cuja faixa do título o raio atinge (a mais próxima), ou null. */
export function pageHandleAt(ray: THREE.Ray): string | null {
  pageRaycaster.ray.copy(ray);
  const meshes = [...pages.values()].map((pv) => pv.mesh);
  for (const hit of pageRaycaster.intersectObjects(meshes, false)) {
    if (hit.object.worldToLocal(hit.point.clone()).y > 4 - HANDLE) return [...pages].find(([, pv]) => pv.mesh === hit.object)![0];
  }
  return null;
}
export const pageView = (id: string) => pages.get(id);
/** Página (qualquer parte da folha, fora as de trás do maço e as invisíveis da fita) atingida pelo raio, ou null. */
export function pageAt(ray: THREE.Ray): string | null {
  pageRaycaster.ray.copy(ray);
  const live = [...pages].filter(([id]) => !buried.has(id) && (fade.get(id) ?? 1) > 0);
  const hit = pageRaycaster.intersectObjects(live.map(([, pv]) => pv.mesh), false)[0];
  return hit ? live.find(([, pv]) => pv.mesh === hit.object)![0] : null;
}
/** Z do plano da página do bloco: referência do "tamanho" no inspetor (tamanho 1 = no papel). */
export const planeZ = (id: string) => (pages.get(blocks.get(id)?.node.pageId ?? '')?.target.z ?? 0) + FLOW.z;
/** Texto ancorado da página acompanha o novo alvo dela (arraste levando o texto). */
export function followPage(id: string) {
  for (const b of blocks.values()) {
    if (!b.node.anchored || b.node.pageId !== id) continue;
    targetOf(b.node, b.target);
    b.animating = true;
  }
}

export function tick() {
  peekTick();
  const key = `${cardLayoutVersion}|${drag.moved}|${dropKey}`;
  if (doc && key !== flowKey) {
    flowKey = key;
    layoutFlow();
    paintPages();
    placeDropPreview();
    flowInfo.onChange();
    for (const [id, b] of blocks) {
      if (!b.node.anchored || drag.ids.has(id)) continue;
      targetOf(b.node, b.target);
      b.animating = true;
    }
  }
  for (const pv of pages.values()) {
    pv.mesh.position.lerp(pv.target, 0.09);
    pv.mesh.scale.setScalar(THREE.MathUtils.lerp(pv.mesh.scale.x, pv.scale, 0.09));
    const r = pv.mesh.rotation;
    r.set(THREE.MathUtils.lerp(r.x, pv.targetRot.x, 0.09), THREE.MathUtils.lerp(r.y, pv.targetRot.y, 0.09), THREE.MathUtils.lerp(r.z, pv.targetRot.z, 0.09));
  }

  const focus = blocks.get(view.selection[0]);
  const focalZ = focus ? focus.obj.position.z : (pages.get(doc.pages[view.activePage]?.id)?.mesh.position.z ?? 0);

  const tetherPos = tethers.geometry.attributes.position as THREE.BufferAttribute | undefined;
  const tetherCol = tethers.geometry.attributes.color as THREE.BufferAttribute | undefined;
  for (const [id, b] of blocks) {
    if (b.animating && !drag.ids.has(id)) {
      b.obj.position.lerp(b.target, 0.11);
      if (b.obj.position.distanceTo(b.target) < 0.01) {
        b.obj.position.copy(b.target);
        b.animating = false;
      }
    }

    const page = pages.get(b.node.pageId);
    if (b.node.anchored && page && !drag.ids.has(id)) b.obj.rotation.copy(page.mesh.rotation);
    else b.obj.rotation.y = THREE.MathUtils.lerp(b.obj.rotation.y, 0, 0.08);
    if (stage.id === id) flyStage(b); // no palco a pose vem do voo (sobrepõe o que veio acima)

    if (tetherPos && tetherCol) {
      // Ancorado ou fora do contexto: segmento de comprimento zero (invisível)
      const strong = drag.ids.has(id) || view.selection.includes(id);
      const alpha = b.cap < 1 ? 0 : strong ? 0.85 : hover.id === id ? 0.3 : 0;
      const p = b.obj.position;
      const q = alpha && !b.node.anchored && page ? page.mesh.position : p;
      tetherPos.setXYZ(b.slot * 2, p.x, p.y, p.z - 0.02);
      tetherPos.setXYZ(b.slot * 2 + 1, q.x, q.y, q.z);
      tetherCol.setW(b.slot * 2, alpha);
      tetherCol.setW(b.slot * 2 + 1, alpha);
    }

    const target = Math.min(b.cap, view.depthFocus ? THREE.MathUtils.clamp(1 - Math.abs(b.obj.position.z - focalZ) * 0.22, 0.14, 1) : 1);
    const opacity = b.card.opacity;
    if (Math.abs(opacity - target) > 0.001) setCardOpacity(b.card, target ? THREE.MathUtils.lerp(opacity, target, 0.12) : 0); // escondido (Microscópio): some na hora
    placeCard(b.card);
  }
  if (tetherPos && tetherCol) tetherPos.needsUpdate = tetherCol.needsUpdate = true;
  markMismatch();
  followDropLabel();
  if (flash > 0 && !drag.snap) {
    flash = Math.max(0, flash - 0.06);
    snapMark.material.opacity = flash;
    snapMark.scale.multiplyScalar(1.02);
    snapMark.visible = flash > 0;
  }

  if (camTween) {
    camera.position.lerp(camTween.pos, 0.08);
    controls.target.lerp(camTween.look, 0.08);
    if (camera.position.distanceTo(camTween.pos) < 0.05) camTween = null;
  }
  controls.update();
  renderer.render(scene, camera);
}

// ---------- consultas usadas por ações/UI ----------

/** Histórico de câmera (PC): cada salto por flyTo vira parada; ◀ ▶ / Alt+←→ andam nele. Máx. 30, fora do arquivo. */
export const camHistory = { stops: [] as { pos: Vec3; look: Vec3; label: string }[], at: -1, onChange: () => {} };

export function flyTo(pos: Vec3, look: Vec3, label = '') {
  const h = camHistory;
  if (h.at < 0) h.stops = [{ pos: toVec(camera.position), look: toVec(controls.target), label: 'Início' }];
  h.stops.length = Math.max(h.at, 0) + 1; // saltar depois de voltar descarta o "avançar"
  h.stops.push({ pos, look, label });
  if (h.stops.length > 30) h.stops.shift();
  h.at = h.stops.length - 1;
  camStep(0);
}

/** -1 volta, +1 avança, 0 = voa para a parada atual. */
export function camStep(d: number) {
  const s = camHistory.stops[camHistory.at + d];
  if (!s) return;
  camHistory.at += d;
  camTween = { pos: new THREE.Vector3(s.pos.x, s.pos.y, s.pos.z), look: new THREE.Vector3(s.look.x, s.look.y, s.look.z) };
  camHistory.onChange();
}

// ---------- palco: o bloco em edição voa para perto dos olhos ----------
// Só visual: o bloco (mesh) sai do lugar; o doc não muda até o commit. Um tracejado marca o lugar.

const STAGE_MS = 300;
const STAGE_DIM = 0.4; // resto da cena: ~60% mais escuro
export const stage = {
  id: null as string | null,
  back: false, // voltando para o lugar
  t0: 0,
  size: { w: 0, h: 0 }, // tamanho guardado no fluxo enquanto está no palco
  from: new THREE.Vector3(),
  fromQ: new THREE.Quaternion(),
  to: new THREE.Vector3(),
  toQ: new THREE.Quaternion(),
};
const placeholder = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: 0xfacc15, dashSize: 0.18, gapSize: 0.12, transparent: true, opacity: 0.8 }));
placeholder.visible = false;
content.add(placeholder);

/** Leva o bloco ao palco: no AR 0,6 m à frente na altura dos olhos (pose da cabeça); na tela, no centro, perto da câmera. */
export function openStage(id: string) {
  const b = blocks.get(id);
  if (!b) return;
  const xr = renderer.xr.isPresenting;
  const eye = new THREE.Vector3();
  const q = new THREE.Quaternion();
  (xr ? renderer.xr.getCamera() : camera).matrixWorld.decompose(eye, q, new THREE.Vector3());
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  let dist = 0.6;
  if (xr) {
    dir.setY(0).normalize(); // na altura dos olhos, virado para quem vê (só o giro horizontal da cabeça)
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-dir.x, -dir.z));
  } else {
    // Perto o bastante para ficar grande (~60% da largura/altura da tela), sem passar disso.
    const s = b.obj.scale.x;
    const tan = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    dist = Math.max(4, (b.card.size.w * s) / (0.6 * tan * camera.aspect), (b.card.size.h * s) / (0.6 * tan));
  }
  content.updateMatrixWorld();
  Object.assign(stage, { id, back: false, t0: performance.now(), size: { ...b.card.size } });
  stage.from.copy(b.obj.position);
  stage.fromQ.copy(b.obj.quaternion);
  stage.to.copy(content.worldToLocal(eye.addScaledVector(dir, dist)));
  stage.toQ.copy(q); // content não gira: quaternion do mundo = local
  // Tracejado no lugar de origem, do tamanho do bloco.
  const [w, h] = [b.card.size.w * b.obj.scale.x / 2 + 0.06, b.card.size.h * b.obj.scale.x / 2 + 0.06];
  placeholder.geometry.setFromPoints([[-w, h], [w, h], [w, -h], [-w, -h], [-w, h]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
  placeholder.computeLineDistances();
  placeholder.position.copy(b.target);
  placeholder.quaternion.copy(b.obj.quaternion);
  placeholder.visible = true;
  sync(doc, view);
}

/** Volta voando para o lugar (alvo atual: se o texto mudou, o fluxo já o reposicionou). */
export function closeStage() {
  const b = stage.id && blocks.get(stage.id);
  placeholder.visible = false;
  if (!b) return void (stage.id = null);
  Object.assign(stage, { back: true, t0: performance.now() });
  stage.from.copy(b.obj.position);
  stage.fromQ.copy(b.obj.quaternion);
  b.key = ''; // texto ao vivo (AR) é refeito pelo do doc
  flowKey = ''; // o tamanho guardado deixa de valer
  sync(doc, view);
}

/** Texto ao vivo no bloco do palco (AR: o teclado do sistema não mostra o que se digita). */
export function stageText(text: string) {
  const b = stage.id && blocks.get(stage.id);
  if (b) restyle(b, '', true, text, 0);
}

function flyStage(b: BlockView) {
  const k = Math.min(1, (performance.now() - stage.t0) / STAGE_MS);
  const e = k * (2 - k);
  const page = pages.get(b.node.pageId);
  const home = b.node.anchored && page ? page.mesh.quaternion : new THREE.Quaternion();
  b.obj.position.lerpVectors(stage.from, stage.back ? b.target : stage.to, e);
  b.obj.quaternion.slerpQuaternions(stage.fromQ, stage.back ? home : stage.toQ, e);
  if (stage.back && k === 1) { stage.id = null; b.animating = false; }
}

/** Refaz o layout das páginas (ex.: entrar/sair do AR muda o arco do Lado a Lado). */
export const relayout = () => doc && sync(doc, view);

/** Posição atual no mundo: do mesh (bloco visível) ou centro dos descendentes visíveis (nó expandido). */
export function worldPos(d: Doc, id: string): Vec3 {
  const b = blocks.get(id);
  if (b) return toVec(b.obj.position);
  const n = d.nodes[id];
  const kids = (!n?.collapsed && n?.children) || []; // recolhido sem mesh (dentro de outro recolhido): para aqui
  const ps = kids.map((k) => worldPos(d, k));
  return ps.length ? vec(...(['x', 'y', 'z'] as const).map((k) => ps.reduce((s, p) => s + p[k], 0) / ps.length) as [number, number, number]) : n ? { ...n.pos } : vec();
}

/** Página mais próxima e offset local (no plano da página) para ancorar. */
export function nearestPage(pos: Vec3): { pageId: string; offset: Vec3 } {
  const p = new THREE.Vector3(pos.x, pos.y, pos.z);
  let best: [string, PageView] | null = null;
  for (const e of pages) if (!buried.has(e[0]) && (!best || e[1].mesh.position.distanceTo(p) < best[1].mesh.position.distanceTo(p))) best = e;
  const [pageId, pv] = best!;
  const inv = new THREE.Euler(-pv.targetRot.x, -pv.targetRot.y, -pv.targetRot.z);
  const rel = p.sub(pv.mesh.position).applyEuler(inv).divideScalar(pv.scale);
  return { pageId, offset: vec(THREE.MathUtils.clamp(rel.x, -2.2, 2.2), THREE.MathUtils.clamp(rel.y, bottomOf(pv) + 0.8, 2.8), 0.15) };
}

/** Prévia ao vivo (sliders): move o mesh sem commit. */
export function preview(id: string, fn: (o: THREE.Object3D) => void) {
  const b = blocks.get(id);
  if (!b) return;
  fn(b.obj);
  b.target.copy(b.obj.position);
  b.animating = false;
}

/** Alvos de clique: só as molduras (userData.id = id do nó); fantasmas ficam de fora. */
export const hitTargets = () => [...blocks.values()].filter((b) => b.cap === 1).map((b) => b.card.chrome);

/** Diagnóstico (?stress): bytes do atlas de glifos compartilhado do troika. */
export function glyphAtlasBytes(): number {
  const img = (cardText.material as { uniforms?: { uTroikaSDFTexture?: { value?: { image?: { width: number; height: number } } } } } | undefined)
    ?.uniforms?.uTroikaSDFTexture?.value?.image;
  return img ? img.width * img.height * 4 : 0;
}
