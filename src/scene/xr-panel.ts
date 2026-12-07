// Painel A: botões essenciais dentro da cena AR (no Quest não há dom-overlay, a barra HTML some).
// Vive em `scene` (metros), não em `content`; só aparece durante a sessão. Controle aponta + gatilho.
// Editar usa o teclado do sistema via um textarea invisível (mas focável).
import * as THREE from 'three';
import { Text } from 'troika-three-text';
import interMedium from '@fontsource/inter/files/inter-latin-500-normal.woff?url';
import { scene } from './setup';
import { LEVELS, type Level } from '../model/levels';
import { fullText } from '../model/doc';
import { actions, store } from '../app';
import { FRAME_LABEL, FRAME_THEMES } from '../store/store';
import { setSound, soundOn } from '../ui/sound';
import { blocks, closeStage, openStage, stageText, type PageView } from './view';
import { noteMs } from '../ui/avisos';

const BTN_W = 0.1;
const BTN_H = 0.045;
const GAP = 0.012;
const COLS = 4;
const FONT = 0.016; // ~1,6 cm
export const PANEL_W = COLS * BTN_W + (COLS + 1) * GAP;

// Filtro por nível no painel: um botão que cicla Tudo → só Parágrafo → só Período → Só soltos.
const only = (level: Level) => (Object.keys(LEVELS) as Level[]).filter((l) => l !== level);
const FILTERS = [
  { name: 'Tudo', hidden: [], looseOnly: false },
  { name: 'Parágrafo', hidden: only('paragraph'), looseOnly: false },
  { name: 'Período', hidden: only('sentence'), looseOnly: false },
  { name: 'Soltos', hidden: [], looseOnly: true },
];
/** Estado atual do filtro na lista (-1 = combinação feita na tela). */
const filterIndex = () => FILTERS.findIndex((f) => f.looseOnly === store.view.looseOnly && f.hidden.join() === store.view.hidden.join());

/** Mesmas regras de renderHud (hud.ts) para ativar cada botão. */
const BUTTONS: { label: string; run: () => void; enabled: () => boolean; text?: () => string }[] = [
  { label: 'Quebrar', run: actions.split, enabled: () => canSplit() && (!!store.view.microscope || first()!.level === 'paragraph' || !!first()!.collapsed) },
  {
    label: 'Microscópio',
    run: actions.microscope,
    enabled: () => !!store.view.microscope || canSplit(),
    text: () => (store.view.microscope ? 'Sair do Microscópio' : 'Microscópio'),
  },
  { label: 'Reagrupar (fixar)', run: actions.regroup, enabled: () => !!first()?.parent || !!first()?.collapsed },
  {
    label: 'Recolher',
    run: () => (first()?.collapsed ? actions.expand() : actions.collapse()),
    enabled: () => !!first()?.parent || !!first()?.collapsed,
    text: () => (first()?.collapsed ? 'Expandir' : 'Recolher'),
  },
  { label: 'Unir', run: actions.merge, enabled: () => sel().length >= 2 },
  { label: 'Editar', run: startEdit, enabled: () => sel().length === 1 && !first()?.collapsed },
  { label: 'Excluir', run: actions.remove, enabled: () => sel().length > 0 },
  { label: 'Desfazer', run: actions.undo, enabled: () => store.canUndo },
  { label: 'Refazer', run: actions.redo, enabled: () => store.canRedo },
  { label: 'Novo', run: () => startEdit(true), enabled: () => true },
  {
    label: 'Moldura',
    run: () => store.setView({ frame: FRAME_THEMES[(FRAME_THEMES.indexOf(store.view.frame) + 1) % FRAME_THEMES.length] }),
    enabled: () => true,
    text: () => `Moldura ${FRAME_LABEL[store.view.frame][0]}`,
  },
  { label: 'Rótulos', run: () => store.setView({ labels: !store.view.labels }), enabled: () => true, text: () => `Rótulos ${store.view.labels ? 'On' : 'Off'}` },
  {
    label: 'Filtro',
    run: () => store.setView(FILTERS[(filterIndex() + 1) % FILTERS.length]),
    enabled: () => true,
    text: () => `Filtro: ${FILTERS[filterIndex()]?.name ?? '…'}`,
  },
  { label: '? Tutorial', run: () => document.getElementById('btn-tutorial')!.click(), enabled: () => true },
  { label: 'Som', run: () => { setSound(!soundOn()); refresh(); }, enabled: () => true, text: () => `Som: ${soundOn() ? 'ligado' : 'desligado'}` },
];
const ROWS = Math.ceil(BUTTONS.length / COLS);
export const PANEL_H = 0.05 + ROWS * BTN_H + (ROWS + 1) * GAP;
const sel = () => store.view.selection;
const first = () => (sel()[0] ? store.doc.nodes[sel()[0]] : null);
function canSplit() { const f = first(); return sel().length === 1 && !!f && !!LEVELS[f.level].next; }

export function roundedRect(w: number, h: number, r: number) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return new THREE.ShapeGeometry(s, 4);
}

export function label(text: string, size: number) {
  const t = new Text();
  t.font = interMedium;
  t.text = text;
  t.fontSize = size;
  t.anchorX = 'center';
  t.anchorY = 'middle';
  t.position.z = 0.002;
  t.renderOrder = 10; // depois dos cartões transparentes: painel por cima
  t.sync();
  return t;
}

export const panel = new THREE.Group();
panel.visible = false;
// Abaixo e à esquerda do conteúdo (que fica ~1,3 m à frente), virado para os olhos.
panel.position.set(-0.5, -0.5, -0.9);
panel.lookAt(0, 0, 0);
scene.add(panel);
panel.add(new THREE.Mesh(roundedRect(PANEL_W, PANEL_H, 0.015), new THREE.MeshBasicMaterial({ color: 0x0f172a })));

const status = label('', FONT * 0.85);
status.anchorX = 'left';
status.whiteSpace = 'nowrap';
status.position.set(-PANEL_W / 2 + GAP, PANEL_H / 2 - 0.025, 0.002);
panel.add(status);

const btnGeo = roundedRect(BTN_W, BTN_H, 0.01);
const buttons = BUTTONS.map((def, i) => {
  const mesh = new THREE.Mesh(btnGeo, new THREE.MeshBasicMaterial());
  const col = i % COLS;
  const row = Math.floor(i / COLS);
  mesh.position.set(-PANEL_W / 2 + GAP + BTN_W / 2 + col * (BTN_W + GAP), PANEL_H / 2 - 0.05 - GAP - BTN_H / 2 - row * (BTN_H + GAP), 0.001);
  const text = label(def.label, FONT);
  text.maxWidth = BTN_W - 0.008; // rótulo longo quebra em 2 linhas dentro do botão
  text.textAlign = 'center';
  text.lineHeight = 1.05;
  mesh.add(text);
  panel.add(mesh);
  return { def, mesh, text, enabled: false };
});

/** Ativa/apaga botões e atualiza a linha de status (seleção ou texto em edição). */
function refresh() {
  if (!panel.visible) return;
  for (const b of buttons) {
    b.enabled = b.def.enabled();
    b.mesh.material.color.set(b.enabled ? 0x0284c7 : 0x1e293b);
    b.text.color = b.enabled ? 0xf8fafc : 0x64748b;
    if (b.def.text) { b.text.text = b.def.text(); b.text.sync(); }
  }
  const f = first();
  const s = editing ? `${input.value}|` : f ? fullText(store.doc, f.id).trim() : 'Nada selecionado';
  // ponytail: corta por caracteres (fonte proporcional); clipRect do troika se precisar de exatidão.
  status.text = s.length > 48 ? (editing ? `…${s.slice(-47)}` : `${s.slice(0, 47)}…`) : s;
  status.color = editing ? 0xfde047 : 0xcbd5e1;
  for (const t of [status, ...buttons.map((b) => b.text)]) t.sync();
}
store.subscribe(refresh);

// Modo A = painel à vista; modo C = só gestos (o painel aparece só durante uma edição, para ver o texto).
let inXR = false;
let gestureMode = false;
const show = () => { panel.visible = inXR && (!gestureMode || editing); refresh(); };

export function setPanelVisible(v: boolean) {
  inXR = v;
  if (!v && editing) cancelEdit();
  show();
}
/** Palma para cima: alterna painel (A) ↔ só gestos (C). */
export function togglePanelMode() {
  gestureMode = !gestureMode;
  show();
}
export const isGestureMode = () => gestureMode;

const raycaster = new THREE.Raycaster();
/** Raio do controle no painel: aperta o botão atingido (se ativo). true = o painel consumiu o toque. */
export function panelPress(ray: THREE.Ray): boolean {
  if (!panel.visible) return false;
  raycaster.ray.copy(ray);
  const hit = raycaster.intersectObject(panel, true).find((h) => h.object instanceof THREE.Mesh && !(h.object instanceof Text));
  if (!hit) return false;
  const b = buttons.find((x) => x.mesh === hit.object);
  if (b?.enabled) b.def.run();
  return true;
}

/** Centro de um botão em coordenadas do mundo (para o autoteste apontar o controle). */
export function panelButtonPos(name: string) {
  const b = buttons.find((x) => x.def.label === name)!;
  return b.mesh.getWorldPosition(new THREE.Vector3());
}
export const panelVisible = () => panel.visible;

// Aviso 3D (no Quest o toast HTML não aparece): faixa acima do painel, cresce para cima com o texto.
// Cada aviso substitui o anterior; some em 2 s + 40 ms por letra (máx. 6 s). Erro = faixa vermelha.
// Fica visível também no modo só gestos, quando o painel está escondido.
const note = new THREE.Group();
note.visible = false;
const noteMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
const noteBg = new THREE.Mesh(roundedRect(PANEL_W, 0.05, 0.012), noteMat);
note.add(noteBg);
const noteText = label('', FONT);
noteText.maxWidth = PANEL_W - 2 * GAP;
noteText.textAlign = 'center';
note.add(noteText);
scene.add(note);
let noteTimer = 0;
export function showNote(msg: string, err = false) {
  panel.updateMatrixWorld();
  note.position.copy(panel.localToWorld(new THREE.Vector3(0, PANEL_H / 2 + 0.015, 0))); // base da faixa
  note.quaternion.copy(panel.quaternion);
  noteMat.color.set(err ? 0xb91c1c : 0x0f172a);
  noteText.text = msg;
  noteText.sync(() => {
    const b = noteText.textRenderInfo?.blockBounds;
    const h = Math.max(0.05, b ? b[3] - b[1] + 0.024 : 0.05);
    noteBg.scale.y = h / 0.05;
    noteBg.position.y = noteText.position.y = h / 2;
  });
  note.visible = true;
  clearTimeout(noteTimer);
  noteTimer = window.setTimeout(() => (note.visible = false), noteMs(msg));
}
export const noteShown = () => (note.visible ? noteText.text : '');

// Lixeira: faixa sob a página enquanto um bloco é arrastado no AR; vermelha quando soltar ali exclui.
// Filha da folha (unidades de página): acompanha pilha, mural e cascata sozinha.
const trash = new THREE.Group();
const trashMat = new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, depthWrite: false });
trash.add(new THREE.Mesh(roundedRect(6.4, 3, 0.3), trashMat));
const trashText = label('LIXEIRA · solte para excluir', 0.4);
trash.add(trashText);
trash.position.set(0, -6.1, 0);
trash.visible = false;
export function setTrash(pv: PageView | null, hot = false) {
  trash.visible = !!pv;
  if (!pv) return;
  if (trash.parent !== pv.mesh) pv.mesh.add(trash);
  trash.position.y = 4 - pv.h - 2.1; // abaixo do fim da folha (a alongada é mais alta)
  trashMat.opacity = hot ? 0.45 : 0.12;
  trashText.color = hot ? 0xffffff : 0xfca5a5;
}

// Teclado do sistema: textarea fora da tela, mas focável (display:none não recebe foco).
const input = document.createElement('textarea');
input.setAttribute('aria-label', 'Editar bloco');
Object.assign(input.style, { position: 'fixed', left: '-9999px', top: '0', width: '1px', height: '1px', opacity: '0' });
document.body.appendChild(input);
let editing = false;
let creating = false; // true: o texto vira um bloco novo (botão Novo)
let original = '';
// Dica sob o bloco no palco (unidades de página: o bloco vive em `content`, escala 0,08).
const hint = label('A = Confirmar · B = Cancelar', 0.22);
hint.color = 0xfde047;

/**
 * Edita o bloco selecionado com o teclado do sistema (botão Editar ou A/X no controle), ou
 * escreve um bloco novo (botão Novo). Teclado físico e o microfone do teclado do Quest caem no mesmo campo.
 */
export function startEdit(fresh = false) {
  const f = first();
  if ((!f || f.collapsed) && !fresh) return; // recolhido: o texto está nas peças (Expandir antes)
  creating = fresh;
  original = input.value = fresh ? '' : f!.text;
  editing = true;
  input.focus();
  if (!fresh) { // o bloco voa para o palco, à frente dos olhos
    openStage(f!.id);
    const b = blocks.get(f!.id);
    if (b) { b.obj.add(hint); hint.position.set(0, -b.card.size.h / 2 - 0.35, 0.01); }
  }
  show();
}
export const isEditing = () => editing;
/** Grava se mudou. Chamado direto (Enter/A) e no blur: sem foco na janela o blur nem dispara. */
export function commitEdit() {
  if (!editing) return;
  editing = false;
  input.blur();
  hint.removeFromParent();
  if (input.value.trim() && input.value !== original) (creating ? actions.addBlock : actions.edit)(input.value);
  if (!creating) closeStage(); // volta voando para o lugar (com o texto novo, ou o de antes)
  show();
}
export function cancelEdit() {
  input.value = original; // commit vê "sem mudança" e não grava
  commitEdit();
}
input.addEventListener('input', () => { refresh(); if (!creating) stageText(`${input.value}|`); });
input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commitEdit(); }
  else if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); }
});
input.addEventListener('blur', commitEdit);
