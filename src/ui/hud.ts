// Barra superior, inspetor espacial e barra de ações.
import { LEVELS, type Level } from '../model/levels';
import { LAYERS, SNAP_BAND, snapSize } from '../model/layers';
import { fullText, type Doc } from '../model/doc';
import { ownerOf, pathOf } from '../model/path';
import { FRAME_LABEL, FRAME_THEMES, type FrameTheme, type Layout, type View } from '../store/store';
import { parseSave, serialize } from '../store/persistence';
import { actions, download, posOf, store, toast } from '../app';
import { blocks, drag, flowInfo, flyTo, overflow, planeZ, preview, slotsOf } from '../scene/view';
import { importPdf } from './pdf';
import { renderer } from '../scene/setup';

const $ = <T extends HTMLElement = HTMLButtonElement>(id: string) => document.getElementById(id) as T;
const on = (id: string, fn: (e: Event) => void, ev = 'click') => $(id).addEventListener(ev, fn);

const CAMERA: Record<Layout, [[number, number, number], [number, number, number]]> = {
  stack: [[0, 1.4, 11.5], [0, 0.2, 0]],
  side: [[0, 1.2, 16.5], [0, 0, 0]],
  cascade: [[0, -2.5, 16], [0, -3.5, 0]],
};
/**
 * "Tamanho" no inspetor = quanto maior o bloco parece em relação ao papel, visto da câmera padrão.
 * Muda o Z, não a escala: perspectiva com a câmera a D do papel → tamanho s ⇔ Z = papel + D·(1 − 1/s).
 */
const D = CAMERA.stack[0][2];
const zForSize = (id: string, s: number) => planeZ(id) + D * (1 - 1 / s);
const sizeForZ = (id: string, z: number) => D / (D - (z - planeZ(id)));
/** Z com ímã nas 3 camadas da página do bloco (`free` = Alt, sem ímã). */
export const snapZ = (id: string, z: number, free = false) => zForSize(id, snapSize(sizeForZ(id, z), free));
/** Leva a seleção para uma camada (um passo de Desfazer). */
const toLayer = (s: number) => actions.moveTo(store.view.selection, (id) => ({ ...posOf(id), z: zForSize(id, s) }));
/** Ímã do slider: mouse sem Alt. Teclado = livre (senão as setas nunca saem da faixa do ímã). */
let magnet = true;
const fly = ([p, l]: [[number, number, number], [number, number, number]], label: string) =>
  flyTo({ x: p[0], y: p[1], z: p[2] }, { x: l[0], y: l[1], z: l[2] }, label);
const LAYOUT_LABEL: Record<Layout, string> = { stack: 'Empilhadas', side: 'Lado a Lado', cascade: 'Cascata' };

/** UTF-8; se não for UTF-8 válido, o arquivo veio de um editor antigo do Windows (acentos em windows-1252). */
const decode = (buf: ArrayBuffer) => {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); }
};

/** .json abre o projeto (substitui); .txt/.md/.pdf entram como páginas novas no fim. */
async function openFile(file: File) {
  if (/\.json$/i.test(file.name)) {
    try {
      const { doc, prefs } = parseSave(await file.text());
      store.replace(doc);
      store.setView({ ...prefs, activePage: 0 });
      toast(`Projeto "${file.name}" aberto. Ctrl+Z desfaz.`);
    } catch (err) {
      toast((err as Error).message, true);
    }
  } else if (/\.(txt|text|md|markdown)$/i.test(file.name) || file.type.startsWith('text/')) {
    actions.importText(decode(await file.arrayBuffer()), file.name);
  } else if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
    await importPdf(file);
  } else {
    toast(`"${file.name}": formato não suportado (use .txt, .md, .pdf ou .json).`, true);
  }
}

/** Voa a câmera para a frente do bloco (botão Focar, clique no Texto Montado). */
export function focusBlock(id: string) {
  const p = posOf(id);
  flyTo({ x: p.x, y: p.y + 0.3, z: p.z + 5.2 }, p, `Focar — ${pathOf(store.doc, id).at(-1)!.label}`);
}

export function initHud() {
  // A barra de cima quebra em 2 linhas em telas estreitas: o que fica abaixo dela (Inspetor, aviso,
  // faixa do Microscópio) usa --hdr = base real da barra + folga.
  const header = document.querySelector('header')!;
  new ResizeObserver(() => document.documentElement.style.setProperty('--hdr', `${header.getBoundingClientRect().bottom + 8}px`)).observe(header);
  for (const mode of ['stack', 'side', 'cascade'] as const) {
    on(`btn-layout-${mode}`, () => { store.setView({ layout: mode }); fly(CAMERA[mode], LAYOUT_LABEL[mode]); });
  }
  /** ◀ ▶: próxima/anterior página que está na pilha (pula as da prateleira e as soltas). */
  const turn = (d: number) => {
    const n = store.doc.pages.length;
    for (let k = 1; k < n; k++) {
      const j = (store.view.activePage + d * k + n * k) % n;
      if (!store.doc.pages[j].pose) return store.setView({ activePage: j });
    }
  };
  on('btn-prev-page', () => turn(-1));
  on('btn-next-page', () => turn(1));
  on('btn-reset-page', actions.resetPage);
  on('btn-repaginate', actions.repaginate);
  flowInfo.onChange = renderFlow;
  $('strip-map').onclick = (e) => { const p = (e.target as HTMLElement).dataset.p; if (p) store.setView({ activePage: +p }); };

  on('btn-cam-macro', () => fly([[0, 4.5, 23], [0, store.view.layout === 'cascade' ? -6 : 0, -2]], 'Ver Tudo'));
  on('btn-cam-reset', () => fly(CAMERA.stack, 'Resetar'));
  on('btn-cam-focus', () => {
    const [id] = store.view.selection;
    if (!id) return toast('Selecione um bloco para focar.');
    focusBlock(id);
  });
  on('btn-depth-focus', () => store.setView({ depthFocus: !store.view.depthFocus }));
  on('btn-theme-toggle', () => store.setView({ dark: !store.view.dark }));
  const frameSel = $<HTMLSelectElement>('sel-frame');
  frameSel.append(...FRAME_THEMES.map((f) => new Option(FRAME_LABEL[f], f)));
  on('btn-labels', () => store.setView({ labels: !store.view.labels }));
  on('sel-frame', () => store.setView({ frame: frameSel.value as FrameTheme }), 'change');

  on('btn-undo', actions.undo);
  on('btn-redo', actions.redo);
  on('btn-export-json', () => {
    download('texto-espacial.json', serialize(store.doc, store.view), 'application/json');
    toast('Projeto baixado como .json.');
  });
  on('btn-import-json', () => $('input-import-json').click());
  on('input-import-json', (e) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) openFile(file);
  }, 'change');

  // Arrastar um arquivo para a janela ou colar texto (fora de um campo) também importa.
  const overlay = $<HTMLDivElement>('drop-overlay');
  const showDrop = (on: boolean) => (overlay.style.display = on ? 'flex' : 'none');
  addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); showDrop(true); } });
  addEventListener('dragleave', (e) => { if (!e.relatedTarget) showDrop(false); });
  addEventListener('drop', (e) => {
    e.preventDefault();
    showDrop(false);
    const file = e.dataTransfer?.files[0];
    if (file) openFile(file);
  });
  addEventListener('paste', (e) => {
    if ((e.target as HTMLElement).closest?.('input, textarea, [contenteditable]')) return;
    const file = e.clipboardData?.files[0];
    const text = e.clipboardData?.getData('text/plain');
    if (file) openFile(file);
    else if (text?.trim()) actions.importText(text, 'Texto colado');
    else return;
    e.preventDefault();
  });

  // Inspetor: 'input' = prévia no mesh; 'change' = commit
  for (const axis of ['x', 'y', 'z'] as const) {
    on(`slider-${axis}`, (e) => {
      const [id] = store.view.selection;
      const v = parseFloat((e.target as HTMLInputElement).value);
      if (id) preview(id, (m) => (m.position[axis] = v));
      $(`val-${axis}`).textContent = v.toFixed(2);
    }, 'input');
    on(`slider-${axis}`, () => {
      const [id] = store.view.selection;
      const b = id && blocks.get(id);
      if (b) actions.moveTo([id], () => ({ ...b.obj.position }));
    }, 'change');
  }
  addEventListener('pointerdown', (e) => (magnet = !e.altKey), true);
  addEventListener('pointermove', (e) => (magnet = !e.altKey), true);
  addEventListener('keydown', () => (magnet = false), true);
  on('slider-scale', (e) => {
    const v = snapSize(parseFloat((e.target as HTMLInputElement).value), !magnet);
    store.view.selection.forEach((id) => preview(id, (m) => (m.position.z = zForSize(id, v))));
    $('val-scale').textContent = `${v.toFixed(2)}x`;
  }, 'input');
  on('slider-scale', () => actions.moveTo(store.view.selection, (id) => ({ ...blocks.get(id)!.obj.position })), 'change');
  // Faixas claras no trilho = zona do ímã de cada camada.
  const slider = $<HTMLInputElement>('slider-scale');
  const pct = (s: number) => `${((s - +slider.min) / (+slider.max - +slider.min)) * 100}%`;
  const track = 'rgba(148, 163, 184, 0.35)', band = 'rgba(56, 189, 248, 0.6)';
  const stops = [...LAYERS].reverse().map((l) => `${track} ${pct(l.size - SNAP_BAND)}, ${band} ${pct(l.size - SNAP_BAND)} ${pct(l.size + SNAP_BAND)}, ${track} ${pct(l.size + SNAP_BAND)}`);
  slider.style.background = `linear-gradient(90deg, ${stops.join(', ')})`;
  for (const l of LAYERS) {
    const b = document.createElement('button');
    b.className = 'glass-btn py-1 rounded-lg text-[10px] font-medium';
    b.textContent = `${l.label} ${String(l.size).replace('.', ',')}×`;
    b.addEventListener('click', () => toLayer(l.size));
    $('layer-buttons').append(b);
  }

  on('btn-bring-front', () => toLayer(LAYERS[0].size));
  on('btn-send-back', () => toLayer(LAYERS[2].size));
  on('btn-anchor-page', actions.anchor);

  // Filtro por nível: um chip por nível + "Só soltos". Clique liga/desliga; clique direito = só este.
  const filter = $<HTMLDivElement>('level-filter');
  for (const level of LEVEL_KEYS) {
    const chip = filterChip(level, LEVELS[level].label);
    chip.onclick = () => { const h = store.view.hidden; store.setView({ hidden: h.includes(level) ? h.filter((l) => l !== level) : [...h, level] }); };
    chip.oncontextmenu = (e) => { e.preventDefault(); store.setView({ hidden: LEVEL_KEYS.filter((l) => l !== level) }); };
    filter.append(chip);
  }
  const loose = filterChip('loose', 'Só soltos');
  loose.onclick = loose.oncontextmenu = (e) => { e.preventDefault(); store.setView({ looseOnly: !store.view.looseOnly }); };
  filter.append(loose);

  on('btn-split', actions.split);
  on('btn-microscope', actions.microscope);
  on('btn-micro-exit', actions.exitMicroscope);
  splitTitle = $('btn-split').title;
  on('btn-regroup', actions.regroup);
  on('btn-collapse', actions.collapse);
  on('btn-expand', actions.expand);
  on('btn-merge', actions.merge);
  on('btn-spatial-order', actions.spatialOrder);
  on('btn-delete-block', actions.remove);

  const collapsible = (btn: string, body: string) => on(btn, (e) => {
    const hidden = $(body).classList.toggle('hidden');
    (e.currentTarget as HTMLElement).textContent = hidden ? '+' : '−';
  });
  collapsible('btn-toggle-inspector', 'inspector-body');
  collapsible('btn-toggle-shortcuts', 'shortcuts-body');
  // Celular: Inspetor começa recolhido para não cobrir os blocos.
  if (matchMedia('(max-width: 640px)').matches) $('btn-toggle-inspector').click();
}

const LEVEL_KEYS = Object.keys(LEVELS) as Level[];
let splitTitle = '';
function filterChip(key: string, text: string) {
  const b = document.createElement('button');
  b.dataset.filter = key;
  b.className = 'px-2.5 py-1 rounded-full text-[11px] font-semibold border transition';
  b.textContent = text;
  return b;
}

/** Mapa da fita: um traço por lugar (maço = 1); azul = ativa, claros = à vista. */
let stripKey = '';
function renderStripMap(doc: Doc, view: View) {
  const map = $('strip-map');
  const slots = view.layout === 'side' && !renderer.xr.isPresenting ? slotsOf(doc, 'side') : [];
  map.style.display = slots.length > 1 ? 'flex' : 'none';
  const front = slots.findIndex((sl) => sl.includes(view.activePage));
  const key = `${front}|${slots.map((sl) => sl.map((i) => doc.pages[i].id).join(',')).join(';')}|${doc.pages.map((p) => p.title).join('|')}`;
  if (key === stripKey) return;
  stripKey = key;
  const w = slots.length > 80 ? 'w-1.5' : 'w-2.5';
  map.replaceChildren(...slots.map((sl, i) => {
    const b = document.createElement('button');
    b.dataset.p = String(sl[0]);
    b.title = doc.pages[sl[0]].title.replace(/ · folha \d+\/\d+$/, '');
    b.setAttribute('aria-label', b.title);
    if (i === front) b.setAttribute('aria-current', 'page');
    b.className = `${w} h-3.5 rounded-sm ${i === front ? 'bg-sky-400' : Math.abs(i - front) <= 1 ? 'bg-slate-400' : 'bg-slate-600 hover:bg-slate-500'}`;
    return b;
  }));
}

export function renderHud(doc: Doc, view: View) {
  // Chip ligado: borda e texto na cor do nível. Desligado (oculto): riscado e apagado.
  for (const chip of document.querySelectorAll<HTMLButtonElement>('#level-filter [data-filter]')) {
    const key = chip.dataset.filter!;
    const on = key === 'loose' ? view.looseOnly : !view.hidden.includes(key as Level);
    const color = key === 'loose' ? '#fde047' : LEVELS[key as Level].color;
    chip.style.color = on ? color : '';
    chip.style.borderColor = on ? color : 'rgba(148, 163, 184, 0.3)';
    chip.style.background = on ? `color-mix(in srgb, ${color} 16%, transparent)` : 'transparent';
    chip.style.textDecoration = on ? '' : 'line-through';
    chip.style.opacity = on ? '1' : '0.5';
  }

  for (const mode of ['stack', 'side', 'cascade'] as const) $(`btn-layout-${mode}`).classList.toggle('active', view.layout === mode);
  $('stack-controls').style.display = view.layout !== 'cascade' ? 'flex' : 'none'; // ◀ ▶ folheiam a pilha e rolam a fita
  $('stack-page-indicator').textContent = `Pág ${view.activePage + 1}/${doc.pages.length}`;
  renderStripMap(doc, view);

  const depth = $('btn-depth-focus');
  depth.classList.toggle('active', view.depthFocus);
  depth.textContent = `Foco Z: ${view.depthFocus ? 'On' : 'Off'}`;
  document.body.classList.toggle('theme-dark', view.dark);
  document.body.classList.toggle('theme-ar', !view.dark);
  $('btn-theme-toggle').textContent = view.dark ? 'AR Claro' : 'Espaço Escuro';
  $<HTMLSelectElement>('sel-frame').value = view.frame;
  $('btn-labels').textContent = `Rótulos: ${view.labels ? 'On' : 'Off'}`;
  $('btn-labels').classList.toggle('active', view.labels);
  $('btn-undo').disabled = !store.canUndo;
  $('btn-redo').disabled = !store.canRedo;

  const sel = view.selection;
  const first = sel[0] ? doc.nodes[sel[0]] : null;
  // Fora do Microscópio, Quebrar para no período (recolhido = expandir, vale sempre).
  const canSplit = sel.length === 1 && !!first && !!LEVELS[first.level].next;
  const limit = canSplit && !view.microscope && first.level !== 'paragraph' && !first.collapsed;
  $('btn-split').disabled = !canSplit || limit;
  $('btn-split').title = limit ? 'Período é o limite aqui. Palavras, sílabas e letras: abra o ◎ Microscópio.' : splitTitle;
  $('btn-microscope').disabled = !view.microscope && !canSplit;
  $('btn-microscope').classList.toggle('active', !!view.microscope);
  $('btn-microscope').querySelector('span')!.textContent = view.microscope ? '◎ Sair do Microscópio' : '◎ Microscópio';
  const micro = view.microscope && doc.nodes[view.microscope];
  // Faixa logo abaixo da barra de cima (que pode ocupar 1 ou 2 linhas); o aviso desce para baixo dela.
  const banner = $('micro-banner');
  banner.style.display = micro ? 'flex' : 'none';
  banner.style.top = 'var(--hdr, 5rem)';
  $('toast').style.top = micro ? `${banner.getBoundingClientRect().bottom + 8}px` : 'var(--hdr, 5rem)';
  if (micro) {
    const t = fullText(doc, micro.id).trim();
    $('micro-text').textContent = `◎ Microscópio · ${LEVELS[micro.level].label} "${t.length > 40 ? `${t.slice(0, 40)}…` : t}" — Esc / Sair`;
  }
  $('btn-regroup').disabled = !first?.parent && !first?.collapsed;
  $('btn-collapse').disabled = !first?.parent;
  $('btn-expand').disabled = !first?.collapsed;
  $('btn-merge').disabled = sel.length < 2;
  $('btn-edit-block').disabled = sel.length !== 1 || !!first?.collapsed;
  $('btn-delete-block').disabled = sel.length === 0;

  $('inspector-empty').classList.toggle('hidden', !!first);
  $('inspector-content').classList.toggle('hidden', !first);
  if (!first) return;
  // Selo e prévia seguem o breadcrumb: ancestral selecionado (todas as folhas dele) mostra o nível dele.
  const shown = doc.nodes[ownerOf(doc, sel) ?? ''] ?? first;
  const cfg = LEVELS[shown.level];
  const badge = $('insp-level-badge');
  badge.textContent = cfg.label;
  badge.style.color = cfg.color;
  badge.style.borderColor = cfg.color;
  $('insp-selection-count').textContent = sel.length > 1 ? `${sel.length} selecionados` : first.anchored ? 'Ancorado' : 'Flutuante';
  $('insp-preview').textContent = fullText(doc, shown.id).trim();
  syncSliders();
}

/** O que depende do fluxo das páginas (refeito no quadro seguinte a cada mudança). */
function renderFlow() {
  const p = store.doc.pages[store.view.activePage];
  const o = p && overflow.get(p.id);
  const btn = $('btn-repaginate');
  btn.disabled = !o || o.keep < 1 || o.keep >= p.children.length;
  btn.style.color = btn.style.borderColor = btn.disabled ? '' : '#f59e0b';
  // Ordem espacial pendente: contador = irmãos fora do lugar; sem diferença, apagado.
  const n = flowInfo.mismatch.length;
  $('btn-spatial-order').disabled = !n;
  $('spatial-count').textContent = String(n);
  $('spatial-count').classList.toggle('hidden', !n);
  // Encaixe em curso: ordem do texto em volta do ponto de entrada, peça nova em verde (no AR, só a prévia 3D).
  const d = flowInfo.drop;
  $('drop-strip').style.display = d && !renderer.xr.isPresenting ? 'block' : 'none';
  if (!d) return;
  const part = (t: string, cls: string) => Object.assign(document.createElement('span'), { textContent: `${t} `, className: cls });
  $('drop-strip-text').replaceChildren(
    ...[...(d.more[0] ? ['…'] : []), ...d.before].map((t) => part(t, 'opacity-70')),
    ...d.moving.map((t) => part(t, 'px-1 rounded bg-emerald-500/25 text-emerald-300 font-semibold')),
    ...[...d.after, ...(d.more[1] ? ['…'] : [])].map((t) => part(t, 'opacity-70')),
  );
}

/** Sliders mostram o destino do bloco (ou o mesh, durante o arraste). */
export function syncSliders() {
  const [id] = store.view.selection;
  const b = blocks.get(id);
  if (!b) return;
  const p = drag.ids.has(id) ? b.obj.position : b.target;
  for (const axis of ['x', 'y', 'z'] as const) {
    $<HTMLInputElement>(`slider-${axis}`).value = p[axis].toFixed(2);
    $(`val-${axis}`).textContent = p[axis].toFixed(2);
  }
  const s = sizeForZ(id, p.z);
  $<HTMLInputElement>('slider-scale').value = s.toFixed(2);
  $('val-scale').textContent = `${s.toFixed(2)}x`;
  [...$('layer-buttons').children].forEach((b, i) => b.classList.toggle('active', Math.abs(s - LAYERS[i].size) < 0.005));
}
