// Instância do store + ações de alto nível usadas por botões e atalhos.
import {
  addBlock, addPage, anchor, applySpatialOrder, collapse, createDoc, expand, editText, merge, movePage, moveTo, place, regroup, remove, repaginate, swapShelf, resetPage, restorePage, importText, snapTo, split, vec, visibleIds,
  type Doc, type Result, type Vec3,
} from './model/doc';
import { createStore, DEFAULT_VIEW } from './store/store';
import { loadLocal } from './store/persistence';
import { flyTo, nearestPage, overflow, worldPos, type Drop } from './scene/view';
import { camera, controls } from './scene/setup';

/** ?stress → documento novo, explodido até letras, sem salvar (ver main.ts). */
export const STRESS = new URLSearchParams(location.search).has('stress');

const saved = STRESS ? null : loadLocal();
export const store = createStore(saved?.doc ?? createDoc(), { ...DEFAULT_VIEW, ...saved?.prefs });

let toastTimer: ReturnType<typeof setTimeout> | undefined;
let toast3D: ((msg: string, err: boolean) => void) | null = null;
/** Em sessão XR o aviso vira nota 3D: xr.ts liga ao entrar e desliga (null) ao sair. */
export const setToast3D = (f: typeof toast3D) => (toast3D = f);
/** `err`: falha (no Quest sai em vermelho e vibra). */
export function toast(msg: string, err = false) {
  if (toast3D) return toast3D(msg, err);
  const el = document.getElementById('toast')!;
  el.textContent = msg;
  el.style.opacity = '1';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.style.opacity = '0'), 2400);
}

export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function run(op: (d: Doc) => Result): Result {
  const r = store.commit(op);
  if ('error' in r) toast(r.error, true);
  else if (r.msg) toast(r.msg);
  return r;
}

/** Ação concluída. Som e tutorial escutam (o mesmo caminho para mouse e controle). */
export type Done = 'mover' | 'encaixar' | 'quebrar' | 'reagrupar' | 'excluir' | 'desfazer';
export const onDone = new Set<(k: Done) => void>();
const ok = (k: Done, r: Result) => { if (!('error' in r)) onDone.forEach((f) => f(k)); return r; };

const sel = () => store.view.selection;
let camBack: { pos: Vec3; look: Vec3 } | null = null; // câmera antes do Microscópio
export const posOf = (id: string) => worldPos(store.doc, id);
const withZ = (z: (p: Vec3) => number) => (id: string) => { const p = posOf(id); return vec(p.x, p.y, z(p)); };

export const actions = {
  select: (ids: string[]) => store.setView({ selection: ids }),
  split: () => { const [id] = sel(); if (sel().length === 1) ok('quebrar', run((d) => split(d, id, posOf(id), store.view.microscope ? 'letter' : 'sentence'))); },
  /** Isola o bloco selecionado (família recolhida se expande) e voa até ele; de novo = sair. */
  microscope: () => {
    const [id] = sel();
    if (store.view.microscope) return actions.exitMicroscope();
    if (sel().length !== 1) return toast('Selecione um bloco para abrir o Microscópio.');
    if (store.doc.nodes[id].collapsed) run((d) => expand(d, id));
    store.setView({ microscope: id, selection: [id] });
    camBack = { pos: camera.position.clone(), look: controls.target.clone() };
    const p = posOf(id);
    flyTo({ x: p.x, y: p.y, z: p.z + 7 }, p);
  },
  /** Sair do Microscópio recolhe as peças de volta no bloco (um passo de Desfazer; nada se perde). */
  exitMicroscope: () => {
    const id = store.view.microscope;
    if (!id) return;
    store.setView({ microscope: null });
    if (camBack) flyTo(camBack.pos, camBack.look); // câmera volta para onde estava
    const n = store.doc.nodes[id];
    if (n?.children && !n.collapsed) run((d) => collapse(d, id));
  },
  regroup: () => { const [id] = sel(); if (id) ok('reagrupar', run((d) => regroup(d, id))); },
  /** Recolhe a família da peça selecionada (o pai reaparece; as peças ficam guardadas). */
  collapse: () => { const [id] = sel(); const p = id && store.doc.nodes[id]?.parent; if (p) run((d) => collapse(d, p)); },
  expand: () => { const [id] = sel(); if (id) run((d) => expand(d, id)); },
  merge: () => ok('reagrupar', run((d) => merge(d, sel(), posOf))),
  spatialOrder: () => { const [id] = sel(); if (id) run((d) => applySpatialOrder(d, id, posOf)); },
  remove: () => { if (sel().length) ok('excluir', run((d) => remove(d, sel()))); },
  edit: (text: string) => run((d) => editText(d, sel()[0], text)),
  addBlock: (text: string) => run((d) => addBlock(d, text, store.view.activePage, vec(0, 0.5, 1.8))),
  addPage: (text: string) => {
    const r = run((d) => addPage(d, text));
    if (!('error' in r)) store.setView({ activePage: store.doc.pages.length - 1 });
    return r;
  },
  /** Texto (.txt/.md/colado) vira páginas novas no fim; a primeira delas passa a ser a da frente. */
  importText: (text: string, name: string) => {
    const first = store.doc.pages.length;
    const r = run((d) => importText(d, text, name));
    if (!('error' in r)) store.setView({ activePage: first });
  },
  snap: (ids: string[], target: string, side: 'before' | 'after') => ok('encaixar', run((d) => snapTo(d, ids, target, side))),
  /** Tira a página do layout; se era a da frente, a seguinte (ainda no layout) passa a ser a ativa. */
  movePage: (id: string, pose: { pos: Vec3 } | 'shelf', keepText: boolean, where: (id: string) => Vec3) => {
    const idx = store.doc.pages.findIndex((p) => p.id === id);
    const r = run((d) => movePage(d, id, pose, keepText, where));
    const n = store.doc.pages.length;
    if ('error' in r || idx !== store.view.activePage) return;
    for (let k = 1; k < n; k++) {
      const j = (idx + k) % n;
      if (!store.doc.pages[j].pose) return store.setView({ activePage: j });
    }
  },
  restorePage: (id: string) => run((d) => restorePage(d, id)),
  /** Devolve a página ao layout como a da frente: a que estava à frente fica logo atrás (na pilha). */
  dockPage: (id: string) => {
    const r = run((d) => restorePage(d, id));
    if (!('error' in r)) store.setView({ activePage: store.doc.pages.findIndex((p) => p.id === id) });
  },
  /** Página da prateleira (espiada) vira a da frente; a da frente vai para o lugar dela na prateleira. */
  swapPage: (id: string) => {
    const r = run((d) => swapShelf(d, id, store.doc.pages[store.view.activePage]?.id ?? ''));
    if (!('error' in r)) store.setView({ activePage: store.doc.pages.findIndex((p) => p.id === id) });
  },
  resetPage: () => run((d) => resetPage(d, store.view.activePage)),
  /** Página da frente cheia: a sobra vai para a continuação "Título (2)" (um passo de Desfazer). */
  repaginate: () => {
    const p = store.doc.pages[store.view.activePage];
    const o = p && overflow.get(p.id);
    if (o) run((d) => repaginate(d, p.id, o.keep));
  },
  /** `from` = onde os blocos estavam (família recolhida leva as peças pelo mesmo deslocamento). */
  moveTo: (ids: string[], pos: (id: string) => Vec3, from: (id: string) => Vec3 = posOf) => { if (ids.length) ok('mover', store.commit((d) => moveTo(d, ids, pos, from))); },
  /** Encaixa na página pelo fluxo; `ids` vão em ordem de leitura. */
  place: (ids: string[], drop: Drop) => {
    const order = visibleIds(store.doc);
    const sorted = [...ids].sort((a, b) => order.indexOf(a) - order.indexOf(b));
    ok('mover', run((d) => place(d, sorted, drop.pageId, drop.ref, drop.side)));
  },
  nudgeZ: (dz: number) => actions.moveTo(sel(), withZ((p) => p.z + dz)),
  anchor: () => {
    const [id] = sel();
    if (!id) return;
    const { pageId, offset } = nearestPage(posOf(id));
    run((d) => anchor(d, id, pageId, offset));
  },
  undo: () => { if (store.undo()) onDone.forEach((f) => f('desfazer')); else toast('Nada para desfazer.'); },
  redo: () => { if (!store.redo()) toast('Nada para refazer.'); },
};
