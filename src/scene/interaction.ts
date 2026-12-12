// Mouse/toque e teclado. Arraste mexe só no mesh; ao soltar vira um commit (uma entrada de Undo).
import * as THREE from 'three';
import { camera, content, controls, renderer } from './setup';
import { aimRay, pageAt, stripDrag, stripStep, blocks, clearSnap, drag, followPage, hitTargets, hover, pageHandleAt, pageView, peek, setPeek, shelfAt, startTrail, swapAt, updateDrop } from './view';
import { actions, posOf, store } from '../app';
import { snapZ, syncSliders } from '../ui/hud';
import { LEVELS } from '../model/levels';
import { editInline } from '../ui/modal';
import type { TextNode } from '../model/doc';

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const plane = new THREE.Plane();
const grabOffset = new THREE.Vector3();
let startY = 0;
let startZ = 0;
/** Z mudado por Shift+arraste ou roda neste arraste (ao soltar, ímã nas camadas). */
let zMoved = false;
/** Posição inicial de cada bloco arrastado; os outros seguem o deslocamento do agarrado. */
const starts = new Map<string, THREE.Vector3>();
let last = { id: '', t: 0 };

function aim(e: { clientX: number; clientY: number }) {
  pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  return raycaster.ray;
}

/** Bloco atingido pelo raio (o mais próximo), ou null. */
export function blockAt(ray: THREE.Ray): string | null {
  raycaster.ray.copy(ray);
  return raycaster.intersectObjects(hitTargets(), false)[0]?.object.userData.id ?? null;
}

// Entrada única: mouse/toque e controle/mão XR viram o mesmo "agarrar → mover raio → soltar".
// Posições do arraste são locais ao grupo `content` (que em AR tem escala/posição próprias).

/**
 * Agarra o bloco atingido pelo raio, ou a página pela faixa do título, ou limpa a seleção.
 * Dois toques rápidos = Quebrar (bloco) / devolver ao layout (página). `leaveText`: a página sai sem o texto.
 */
export function grab(ray: THREE.Ray, additive = false, leaveText = false) {
  // Prateleira viva: ⇄ troca; clique na espiada a segura; com uma segurada, clique em outra da prateleira a devolve.
  const swap = swapAt(ray);
  if (swap) { setPeek(null, false, true); return actions.swapPage(swap); }
  const shelf = shelfAt(ray);
  if (peek.id && !peek.hold && shelf === peek.id) return setPeek(peek.id, true);
  if (peek.hold && shelf && shelf !== peek.id) return setPeek(null);
  raycaster.ray.copy(ray);
  const hit = raycaster.intersectObjects(hitTargets(), false)[0];
  const sel = store.view.selection;
  const page = hit || store.view.microscope ? null : pageHandleAt(ray);
  if (page) return grabPage(page, !leaveText);
  if (!hit) {
    if (!additive) actions.select([]);
    if (peek.hold) setPeek(null); // clique no vazio devolve a segurada
    if (store.view.layout === 'side') startStrip(ray);
    return;
  }
  const id: string = hit.object.userData.id;

  const now = performance.now();
  if (last.id === id && now - last.t < 320 && !additive) {
    actions.select([id]);
    // Fora do Microscópio, Quebrar para no período: clique duplo abaixo do parágrafo abre o Microscópio.
    const n = store.doc.nodes[id];
    if (!store.view.microscope && n.level !== 'paragraph' && LEVELS[n.level].next) actions.microscope();
    else actions.split();
    last = { id: '', t: 0 };
    return;
  }
  last = { id, t: now };

  if (additive) actions.select(sel.includes(id) ? sel.filter((s) => s !== id) : [...sel, id]);
  else if (!sel.includes(id)) actions.select([id]);

  const mesh = blocks.get(id)!.obj;
  drag.id = id;
  // Bloco agarrado faz parte da seleção → arrasta a seleção inteira; senão, só ele.
  drag.ids = new Set(store.view.selection.includes(id) ? store.view.selection : [id]);
  starts.clear();
  for (const s of drag.ids) {
    const b = blocks.get(s);
    if (b) { b.animating = false; starts.set(s, b.obj.position.clone()); }
  }
  drag.moved = false;
  drag.drop = null;
  controls.enabled = false;
  const eye = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera;
  plane.setFromNormalAndCoplanarPoint(eye.getWorldDirection(new THREE.Vector3()).negate(), mesh.getWorldPosition(new THREE.Vector3()));
  const p = new THREE.Vector3();
  raycaster.ray.intersectPlane(plane, p);
  grabOffset.copy(mesh.position).sub(content.worldToLocal(p));
  startZ = mesh.position.z;
  zMoved = false;
  startTrail();
}

/** Leva o bloco (ou a página) agarrado para onde o raio cruza o plano de arraste. */
export function dragTo(ray: THREE.Ray) {
  if (strip) return dragStrip(ray);
  if (pageDrag.id) return dragPage(ray);
  const b = drag.id && blocks.get(drag.id);
  const p = new THREE.Vector3();
  if (!b || !ray.intersectPlane(plane, p)) return;
  content.worldToLocal(p).add(grabOffset);
  // Tremor de mão/controle não conta como arraste (senão um toque desancora o bloco).
  if (!drag.moved && Math.hypot(p.x - b.obj.position.x, p.y - b.obj.position.y) < 0.05) return;
  b.obj.position.x = p.x;
  b.obj.position.y = p.y;
  startZ = b.obj.position.z;
  drag.moved = true;
  follow(b.obj.position);
  syncSliders();
}

// ---------- página agarrada pela faixa do título ----------
// Devagar = leva o texto ancorado junto. Alt (mouse), a outra mão (XR) ou um puxão rápido = a folha sai
// por baixo e o texto fica no ar. Ao soltar: no centro (lugar da página da frente) → uma página fora do
// layout volta para a pilha como ativa, empurrando a da frente para trás; à esquerda → prateleira;
// à direita → fica onde caiu.

const pageDrag = {
  id: null as string | null, keepText: true, moved: false, start: new THREE.Vector3(),
  /** Página da frente (a que recua) e o lugar dela no layout = o "centro". */
  front: null as string | null, slot: new THREE.Vector3(), pushed: false,
};
const PUSH_BACK = 2; // quanto a página da frente recua enquanto outra paira no centro
const inCenter = (p: THREE.Vector3) => Math.abs(p.x - pageDrag.slot.x) < 2.5 && Math.abs(p.y - pageDrag.slot.y) < 3;
const isPosed = (id: string) => !!store.doc.pages.find((p) => p.id === id)?.pose;
/** Página da frente recua (prévia) ou volta ao lugar. */
function pushFront(on: boolean) {
  const fv = pageDrag.front && pageView(pageDrag.front);
  if (!fv || pageDrag.pushed === on) return;
  pageDrag.pushed = on;
  fv.target.z = pageDrag.slot.z - (on ? PUSH_BACK : 0);
  followPage(pageDrag.front!);
}
const pageTrail: { p: THREE.Vector3; t: number }[] = [];
// ponytail: limiar fixo por modo (acima do impacto de blocos); calibrar no Quest.
const YANK_SPEED = () => (renderer.xr.isPresenting ? 1 : 50); // AR: m/s; tela: unidades/s
let lastPage = { id: '', t: 0 };
export const isPageDrag = () => !!pageDrag.id;
/** A partir de agora a página sai sem o texto (o texto fica onde está). */
export function leavePageText() { pageDrag.keepText = false; }

function grabPage(id: string, keepText: boolean) {
  const now = performance.now();
  if (lastPage.id === id && now - lastPage.t < 320 && isPosed(id)) { // fora do lugar; no lugar, cliques seguidos folheiam o maço
    lastPage = { id: '', t: 0 };
    actions.restorePage(id);
    return;
  }
  lastPage = { id, t: now };
  const pv = pageView(id)!;
  Object.assign(pageDrag, { id, keepText, moved: false, pushed: false });
  pageDrag.start.copy(pv.target);
  const front = store.doc.pages[store.view.activePage]?.id ?? null;
  pageDrag.front = front && front !== id && !isPosed(front) ? front : null;
  pageDrag.slot.copy(pageDrag.front ? pageView(pageDrag.front)!.target : pv.target);
  pageTrail.length = 0;
  controls.enabled = false;
  const eye = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera;
  plane.setFromNormalAndCoplanarPoint(eye.getWorldDirection(new THREE.Vector3()).negate(), pv.mesh.getWorldPosition(new THREE.Vector3()));
  const p = new THREE.Vector3();
  raycaster.ray.intersectPlane(plane, p);
  grabOffset.copy(pv.target).sub(content.worldToLocal(p));
}

function dragPage(ray: THREE.Ray) {
  const pv = pageView(pageDrag.id!);
  const p = new THREE.Vector3();
  if (!pv || !ray.intersectPlane(plane, p)) return;
  content.worldToLocal(p).add(grabOffset);
  if (!pageDrag.moved && Math.hypot(p.x - pv.target.x, p.y - pv.target.y) < 0.05) return;
  pv.target.x = p.x;
  pv.target.y = p.y;
  pageDrag.moved = true;
  const now = performance.now();
  pageTrail.push({ p: pv.target.clone(), t: now });
  while (pageTrail.length > 2 && now - pageTrail[1].t > 80) pageTrail.shift();
  const [a, b] = [pageTrail[0], pageTrail.at(-1)!];
  const dt = (b.t - a.t) / 1000;
  if (pageDrag.keepText && dt > 0.005 && (b.p.distanceTo(a.p) * content.scale.x) / dt >= YANK_SPEED()) leavePageText();
  if (pageDrag.keepText) followPage(pageDrag.id!);
  pushFront(isPosed(pageDrag.id!) && inCenter(pv.target));
}

/** Clique (sem arrastar) no título de uma folha grampeada: a folha seguinte do maço vem para a frente. */
function flipSheet(id: string) {
  const ps = store.doc.pages;
  const st = ps.find((p) => p.id === id)?.stack;
  if (!st || isPosed(id)) return;
  const sheets = ps.flatMap((p, j) => (p.stack === st && !p.pose ? [j] : []));
  const cur = Math.max(0, sheets.indexOf(store.view.activePage));
  store.setView({ activePage: sheets[(cur + 1) % sheets.length] });
}

function releasePage() {
  const id = pageDrag.id!;
  const pv = pageView(id);
  pageDrag.id = null;
  controls.enabled = true;
  pushFront(false);
  if (pv && !pageDrag.moved) return flipSheet(id);
  if (!pv) return;
  const at = pv.target;
  if (inCenter(at)) {
    if (isPosed(id)) return actions.dockPage(id); // volta para a pilha como a da frente
    pv.target.copy(pageDrag.start); // página do layout solta no próprio lugar: nada muda
    return followPage(id);
  }
  // Texto deixado no ar fica onde está indo agora (alvo), não no meio da animação, e um pouco à frente:
  // a página seguinte vem para o mesmo lugar e os textos se sobreporiam.
  const where = (s: string) => { const b = blocks.get(s); return b ? { x: b.target.x, y: b.target.y, z: b.target.z + 0.8 } : posOf(s); };
  actions.movePage(id, at.x < pageDrag.start.x ? 'shelf' : { pos: { x: at.x, y: at.y, z: at.z } }, pageDrag.keepText, where);
}

// ---------- seleção por região (PC): Alt + arrastar no vazio ----------
// Pega os blocos cujo centro projetado cai no retângulo. Depois de começar: Shift mantido soma à seleção,
// Alt mantido tira (sem nenhum = seleção nova). Fantasmas, filtrados e fora do Microscópio ficam de fora.

const region = { on: false, x: 0, y: 0, base: [] as string[], result: [] as string[] };
const regionLayer = document.getElementById('region-layer')!;

/** Na pilha, o texto ancorado das páginas de trás (visto através da da frente) não entra. */
const behind = (n: TextNode) => store.view.layout === 'stack' && n.anchored && n.pageId !== store.doc.pages[store.view.activePage]?.id
  && !store.doc.pages.find((p) => p.id === n.pageId)?.pose;

function startRegion(e: PointerEvent) {
  Object.assign(region, { on: true, x: e.clientX, y: e.clientY, base: [...store.view.selection], result: [...store.view.selection] });
  controls.enabled = false;
  regionLayer.style.display = 'block';
  moveRegion(e);
}

function moveRegion(e: PointerEvent) {
  const [l, t] = [Math.min(region.x, e.clientX), Math.min(region.y, e.clientY)];
  const [w, h] = [Math.abs(e.clientX - region.x), Math.abs(e.clientY - region.y)];
  const toScreen = (v: THREE.Vector3) => { v.project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; };
  const inside: { id: string; rect: number[] }[] = [];
  for (const mesh of hitTargets()) {
    const b = blocks.get(mesh.userData.id)!;
    if (behind(b.node)) continue;
    const [cx, cy] = toScreen(b.obj.getWorldPosition(new THREE.Vector3()));
    if (cx < l || cx > l + w || cy < t || cy > t + h) continue;
    const { w: bw, h: bh } = b.card.size;
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => toScreen(b.obj.localToWorld(new THREE.Vector3((sx * bw) / 2, (sy * bh) / 2, 0))));
    const xs = corners.map((c) => c[0]), ys = corners.map((c) => c[1]);
    inside.push({ id: mesh.userData.id, rect: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
  }
  const ids = inside.map((i) => i.id);
  const remove = !e.shiftKey && e.altKey;
  region.result = e.shiftKey ? [...new Set([...region.base, ...ids])] : remove ? region.base.filter((s) => !ids.includes(s)) : ids;
  // Prévia: azul = entra na seleção; vermelho = sai (Alt mantido).
  const outline = ([x0, y0, x1, y1]: number[], color: string) => `<div style="position:absolute;left:${x0 - 3}px;top:${y0 - 3}px;width:${x1 - x0 + 6}px;height:${y1 - y0 + 6}px;border:2px solid ${color};border-radius:8px"></div>`;
  regionLayer.innerHTML = `<div style="position:absolute;left:${l}px;top:${t}px;width:${w}px;height:${h}px;border:1.5px dashed ${remove ? '#f87171' : '#38bdf8'};background:${remove ? 'rgba(248,113,113,0.08)' : 'rgba(56,189,248,0.08)'}"></div>`
    + inside.filter((i) => !remove || region.base.includes(i.id)).map((i) => outline(i.rect, remove ? '#f87171' : '#38bdf8')).join('')
    + `<div style="position:absolute;left:${l + w + 8}px;top:${t}px" class="glass-panel rounded-lg px-2 py-0.5 text-[11px] font-semibold">▭ ${region.result.length} selecionado${region.result.length === 1 ? '' : 's'}</div>`;
}

/** Fecha o retângulo; `apply` = grava a seleção (Esc cancela sem mudar nada). */
function endRegion(apply: boolean) {
  region.on = false;
  regionLayer.style.display = 'none';
  regionLayer.innerHTML = '';
  controls.enabled = true;
  if (apply) actions.select(region.result);
}

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  const ray = aim(e);
  const shelf = e.altKey && !pageHandleAt(ray) ? shelfAt(ray) : null;
  if (shelf) { setPeek(null, false, true); return actions.swapPage(shelf); } // Alt+clique numa página da prateleira = trocar com a da frente
  if (e.altKey && !blockAt(ray) && (store.view.microscope || !pageHandleAt(ray))) return startRegion(e);
  grab(ray, e.shiftKey, e.altKey);
  startY = e.clientY;
});

addEventListener('pointermove', (e) => {
  aimRay.ray = e.target === renderer.domElement ? aim(e).clone() : null;
  if (region.on) return moveRegion(e);
  if (pageDrag.id) return dragTo(aim(e));
  if (strip) return dragTo(aim(e));
  const b = drag.id && blocks.get(drag.id);
  if (!b) { hover.id = e.target === renderer.domElement ? blockAt(aim(e)) : null; return; }
  if (!e.shiftKey) {
    dragTo(aim(e));
    startY = e.clientY;
    return;
  }
  b.obj.position.z = THREE.MathUtils.clamp(startZ + (startY - e.clientY) * 0.025, -14, 10);
  drag.moved = zMoved = true;
  follow(b.obj.position);
  syncSliders();
});

/** Aplica aos demais blocos arrastados o mesmo deslocamento do bloco agarrado. */
function follow(lead: THREE.Vector3) {
  const delta = lead.clone().sub(starts.get(drag.id!)!);
  for (const [s, start] of starts) if (s !== drag.id) blocks.get(s)?.obj.position.copy(start).add(delta);
  updateDrop();
  if (drag.snap?.impact) release(); // bateu forte numa irmã: reagrupa já, sem esperar soltar
}

addEventListener('pointerup', (e) => {
  if (region.on) return endRegion(true);
  // Ímã das 3 camadas no Z do arraste (Alt = livre); os demais blocos seguem o mesmo deslocamento.
  const b = zMoved && !e.altKey && drag.id && blocks.get(drag.id);
  if (b) {
    const dz = snapZ(drag.id!, b.obj.position.z) - b.obj.position.z;
    for (const s of drag.ids) { const o = blocks.get(s)?.obj; if (o) o.position.z += dz; }
  }
  release();
});

/** Desiste do arraste em curso: blocos voltam para onde estavam, sem commit. */
export function cancelDrag() {
  if (strip) { strip = null; controls.enabled = true; stripDrag(0); }
  if (pageDrag.id) {
    pushFront(false);
    pageView(pageDrag.id)?.target.copy(pageDrag.start);
    followPage(pageDrag.id);
    pageDrag.id = null;
  }
  for (const [s, start] of starts) blocks.get(s)?.obj.position.copy(start);
  Object.assign(drag, { id: null, ids: new Set(), moved: false, drop: null });
  clearSnap();
  controls.enabled = true;
}

// ---------- fita (Lado a Lado): arrastar no vazio na horizontal rola as páginas ----------
// Medido em ângulo do raio (yaw), igual no mouse e no controle do Quest: um lugar = ângulo entre o centro da
// página ativa e o da vizinha, visto do olho. Arraste mais vertical que horizontal fica com a câmera (PC).

let strip: { yaw: number; pitch: number; per: number; on: boolean; ray: THREE.Ray; cam: THREE.Vector3; look: THREE.Vector3 } | null = null;
let lastRay: THREE.Ray | undefined; // último raio do arraste da fita (para soltar no lugar certo)
const yawOf = (r: THREE.Ray) => Math.atan2(r.direction.x, -r.direction.z);
const pitchOf = (r: THREE.Ray) => Math.asin(THREE.MathUtils.clamp(r.direction.y, -1, 1));
function startStrip(ray: THREE.Ray) {
  const eye = ray.origin;
  const a = content.localToWorld(new THREE.Vector3(0, 0, 0)).sub(eye);
  const b = content.localToWorld(new THREE.Vector3(7.2, 0, 0)).sub(eye);
  strip = { yaw: yawOf(ray), pitch: pitchOf(ray), per: a.angleTo(b) || 0.4, on: false, ray: ray.clone(), cam: camera.position.clone(), look: controls.target.clone() };
  lastRay = ray.clone();
}
function dragStrip(ray: THREE.Ray) {
  const s = strip!;
  lastRay = ray.clone();
  const dy = yawOf(ray) - s.yaw;
  if (!s.on) {
    if (Math.abs(pitchOf(ray) - s.pitch) > Math.abs(dy) && Math.abs(pitchOf(ray) - s.pitch) > 0.02) { strip = null; return; } // vertical: câmera
    if (Math.abs(dy) < s.per * 0.06) return;
    s.on = true;
    controls.enabled = false;
    // Desfaz o pouco que a câmera girou antes de saber que era a fita (sem amortecimento, update() zera o giro pendente).
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
    camera.position.copy(s.cam);
    controls.target.copy(s.look);
  }
  stripDrag(dy / s.per);
}
/** Solta a fita no lugar mais perto; clique sem arrastar numa página da borda a traz para o centro. */
function releaseStrip(ray?: THREE.Ray) {
  const s = strip!;
  strip = null;
  controls.enabled = true;
  if (!s.on) {
    const id = pageAt(s.ray);
    const i = store.doc.pages.findIndex((p) => p.id === id);
    if (i >= 0 && i !== store.view.activePage && !(ray && Math.abs(yawOf(ray) - s.yaw) > 0.02)) store.setView({ activePage: i });
    return;
  }
  const n = -Math.round((ray ? yawOf(ray) - s.yaw : 0) / s.per);
  stripDrag(0);
  if (n) store.setView({ activePage: stripStep(n) });
}

/** Solta: um commit para todos os blocos arrastados (`discard` = excluí-los, também desfazível). */
export function release(discard = false) {
  if (strip) return releaseStrip(lastRay);
  if (pageDrag.id) return releasePage();
  if (!drag.id) return;
  const ids = [...drag.ids].filter((s) => blocks.has(s));
  const { moved, drop, snap } = drag;
  Object.assign(drag, { id: null, ids: new Set(), moved: false, drop: null });
  clearSnap();
  controls.enabled = true;
  // Um commit para todos (uma entrada de Undo). Só um clique não desancora.
  if (!moved) return;
  if (snap?.hit) actions.snap(ids, snap.id, snap.side); // colidiu com irmã: vence até o gesto de excluir
  else if (discard) { actions.select(ids); actions.remove(); }
  else if (drop) actions.place(ids, drop);
  else actions.moveTo(ids, (s) => ({ ...blocks.get(s)!.obj.position }), (s) => starts.get(s) ?? posOf(s));
}

// Fita: Shift + roda (ou rolagem horizontal do touchpad) anda uma página por "clique" da roda.
let wheelAcc = 0;
renderer.domElement.addEventListener('wheel', (e) => {
  if (store.view.layout !== 'side' || drag.id) return;
  const d = e.shiftKey ? e.deltaY || e.deltaX : Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : 0;
  if (!d) return;
  e.preventDefault();
  e.stopImmediatePropagation(); // a roda não dá zoom na câmera
  wheelAcc += d;
  if (Math.abs(wheelAcc) < 60) return;
  store.setView({ activePage: stripStep(Math.sign(wheelAcc)) });
  wheelAcc = 0;
}, { capture: true, passive: false });

addEventListener('wheel', (e) => {
  const b = drag.id && blocks.get(drag.id);
  if (!b) return;
  e.preventDefault();
  b.obj.position.z = THREE.MathUtils.clamp(b.obj.position.z - e.deltaY * 0.004, -14, 10);
  startZ = b.obj.position.z;
  drag.moved = zMoved = true;
  follow(b.obj.position);
  syncSliders();
}, { passive: false });

addEventListener('keydown', (e) => {
  const tag = (document.activeElement as HTMLElement | null)?.tagName;
  if (tag === 'TEXTAREA' || tag === 'INPUT') return;
  const mod = e.ctrlKey || e.metaKey;
  const hasSel = store.view.selection.length > 0;

  if (e.key === 'Escape' && region.on) endRegion(false);
  else if (e.key === 'Escape' && store.view.microscope) actions.exitMicroscope();
  else if (e.key === 'Escape' && peek.id) setPeek(null);
  else if (mod && e.code === 'KeyZ') { e.preventDefault(); e.shiftKey ? actions.redo() : actions.undo(); }
  else if (mod && e.code === 'KeyY') { e.preventDefault(); actions.redo(); }
  else if (mod) return;
  else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && store.view.layout === 'side') {
    e.preventDefault();
    store.setView({ activePage: stripStep(e.key === 'ArrowLeft' ? -1 : 1) });
  }
  else if (e.code === 'Space' && store.view.selection.length === 1) { e.preventDefault(); actions.split(); }
  else if ((e.key === 'Enter' || e.key === 'F2') && store.view.selection.length === 1) { e.preventDefault(); editInline(); }
  else if ((e.code === 'KeyW' || e.code === 'KeyQ') && hasSel) actions.nudgeZ(-0.35);
  else if ((e.code === 'KeyS' || e.code === 'KeyE') && hasSel) actions.nudgeZ(0.35);
  else if ((e.key === 'Delete' || e.key === 'Backspace') && hasSel) actions.remove();
});
