// Navegação no PC: breadcrumb do Inspetor (Alt+↑/↓) e histórico de câmera (◀ ▶, Alt+←/→).
import { leavesOf, ownerOf, pathOf } from '../model/path';
import { actions, store } from '../app';
import { camHistory, camStep } from '../scene/view';

const $ = <T extends HTMLElement = HTMLButtonElement>(id: string) => document.getElementById(id) as T;
/** Filhos de onde se subiu (Alt+↑ / clique no caminho): Alt+↓ volta para eles. */
const trail: string[] = [];
let expanded = false;
let lastOwner: string | null = null;

/** Ancestral entra na seleção como todos os seus blocos visíveis (a seleção só guarda folhas). */
const selectCrumb = (id: string | null) => actions.select(id ? leavesOf(store.doc, id) : []);

function up(to: string | null) {
  const owner = ownerOf(store.doc, store.view.selection);
  if (owner) trail.push(owner);
  selectCrumb(to);
}

function down() {
  const owner = ownerOf(store.doc, store.view.selection);
  while (trail.length) {
    const child = trail.pop()!;
    if (pathOf(store.doc, child).some((c) => c.id === owner) && child !== owner) return selectCrumb(child);
  }
}

function renderCrumbs() {
  const owner = ownerOf(store.doc, store.view.selection);
  if (owner !== lastOwner) expanded = false;
  lastOwner = owner;
  const path = pathOf(store.doc, owner);
  // Caminho longo (sílaba/letra): encolhe o meio em "…", que abre a lista completa.
  const items = path.length > 5 && !expanded ? [path[0], path[1], null, ...path.slice(-2)] : path;
  const nav = $('insp-breadcrumb');
  nav.replaceChildren(...items.flatMap((c, i) => {
    const b = document.createElement('button');
    const last = i === items.length - 1;
    b.className = last ? 'font-bold px-0.5' : 'text-sky-400 hover:underline px-0.5';
    if (c) {
      b.textContent = c.label;
      b.title = c.id ? `Selecionar ${c.label}${c === path.at(-2) ? ' (Alt+↑)' : ''}` : 'Limpar a seleção';
      b.addEventListener('click', () => (last ? selectCrumb(c.id) : up(c.id)));
    } else {
      b.textContent = '…';
      b.title = 'Mostrar o caminho completo';
      b.addEventListener('click', () => { expanded = true; renderCrumbs(); });
    }
    return i ? [Object.assign(document.createElement('span'), { className: 'opacity-50', textContent: '›' }), b] : [b];
  }));
}

function renderCam() {
  const { stops, at } = camHistory;
  const btn = (id: string, s: (typeof stops)[number] | undefined, verb: string, key: string) => {
    $(id).disabled = !s;
    $(id).title = s ? `${verb}: “${s.label}” (${key})` : `${verb} câmera (${key})`;
  };
  btn('btn-cam-back', stops[at - 1], 'Voltar', 'Alt+←');
  btn('btn-cam-fwd', stops[at + 1], 'Avançar', 'Alt+→');
}

export function initNav() {
  store.subscribe(renderCrumbs);
  camHistory.onChange = renderCam;
  $('btn-cam-back').addEventListener('click', () => camStep(-1));
  $('btn-cam-fwd').addEventListener('click', () => camStep(1));
  addEventListener('keydown', (e) => {
    const tag = (document.activeElement as HTMLElement | null)?.tagName;
    if (!e.altKey || tag === 'TEXTAREA' || tag === 'INPUT') return;
    if (e.key === 'ArrowUp' && store.view.selection.length) { e.preventDefault(); up(pathOf(store.doc, ownerOf(store.doc, store.view.selection)).at(-2)?.id ?? null); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); down(); }
    // preventDefault: no navegador Alt+← também é "voltar página".
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); camStep(e.key === 'ArrowLeft' ? -1 : 1); }
  });
}
