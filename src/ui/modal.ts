// Modal: novo bloco / nova página / editar texto. E edição rápida no próprio bloco (Enter/F2).
import * as THREE from 'three';
import { actions, store, toast } from '../app';
import { camera } from '../scene/setup';
import { blocks, closeStage, openStage, stage } from '../scene/view';

const $ = (id: string) => document.getElementById(id)!;
const backdrop = $('modal-backdrop');
const textarea = $('modal-textarea') as HTMLTextAreaElement;
let mode: 'new' | 'edit' = 'new';

function open(m: 'new' | 'edit') {
  mode = m;
  const [id] = store.view.selection;
  $('modal-title').textContent = m === 'new' ? 'Novo Bloco / Colar Texto' : 'Editar Texto do Bloco';
  $('modal-new-options').style.display = m === 'new' ? 'flex' : 'none';
  textarea.value = m === 'edit' && id ? store.doc.nodes[id].text.trim() : '';
  backdrop.classList.replace('hidden', 'flex');
  setTimeout(() => textarea.focus(), 50);
}

const close = () => backdrop.classList.replace('flex', 'hidden');

export function initModal() {
  $('btn-new-block').addEventListener('click', () => open('new'));
  $('btn-edit-block').addEventListener('click', () => { if (store.view.selection.length === 1) open('edit'); });
  $('btn-modal-close').addEventListener('click', close);
  $('btn-modal-cancel').addEventListener('click', close);
  $('btn-modal-confirm').addEventListener('click', () => {
    const text = textarea.value;
    const asPage = (document.querySelector('input[name="new-mode"]:checked') as HTMLInputElement).value === 'page';
    const r = mode === 'edit' ? actions.edit(text) : asPage ? actions.addPage(text) : actions.addBlock(text);
    if (!('error' in r)) close();
  });
}

/**
 * Edição rápida no palco: o bloco voa (0,3 s) para o centro da tela, à frente da câmera; o campo de texto
 * aparece sobre ele, no tamanho que ele tem lá. Enter, Ctrl+Enter ou clicar fora confirma (um commit, um
 * Undo); Esc cancela; Shift+Enter quebra linha. Ao fechar, o bloco volta voando para o lugar.
 */
// ponytail: overlay HTML só existe na tela 2D; em WebXR imersivo precisará de teclado/ditado na cena.
export function editInline() {
  const [id] = store.view.selection;
  const b = id && blocks.get(id);
  if (!b || store.view.selection.length !== 1 || stage.id) return;
  if (store.doc.nodes[id].collapsed) return toast('Família recolhida: ▸ Expandir para editar as peças, ou Reagrupar (fixar).');
  openStage(id);
  setTimeout(() => fieldOn(id, b), 320); // depois do voo: o campo cobre o bloco já no palco
}

function fieldOn(id: string, b: NonNullable<ReturnType<typeof blocks.get>>) {
  if (!store.doc.nodes[id] || blocks.get(id) !== b) return closeStage(); // bloco quebrado/excluído durante o voo
  const { w, h } = b.card.size;
  const k = b.obj.scale.x;
  const corner = (dx: number, dy: number) => {
    const p = new THREE.Vector3(dx * w * k, dy * h * k, 0).applyQuaternion(b.obj.quaternion).add(b.obj.position).project(camera);
    return [((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight];
  };
  const [x0, y0] = corner(-0.5, 0.5);
  const [x1, y1] = corner(0.5, -0.5);

  const field = document.createElement('textarea');
  field.value = store.doc.nodes[id].text.trim();
  field.setAttribute('aria-label', 'Editar texto do bloco');
  field.className = 'fixed z-40 rounded-xl p-3 text-xl leading-relaxed bg-slate-900 text-slate-50 border-2 border-amber-400 shadow-2xl resize-none focus:outline-none';
  Object.assign(field.style, {
    left: `${Math.min(x0, x1)}px`,
    top: `${Math.min(y0, y1)}px`,
    width: `${Math.max(180, Math.abs(x1 - x0))}px`,
    height: `${Math.max(56, Math.abs(y1 - y0))}px`,
  });
  // Botões sob o campo (mousedown não tira o foco: o blur confirmaria antes do Cancelar).
  const bar = document.createElement('div');
  bar.className = 'fixed z-40 flex gap-2 text-xs font-semibold';
  Object.assign(bar.style, { left: field.style.left, top: `${Math.max(y0, y1) + 8}px` });
  bar.innerHTML = '<button class="rounded-lg px-2.5 py-1 bg-emerald-500 text-slate-900">Confirmar · Ctrl+Enter</button><button class="rounded-lg px-2.5 py-1 bg-slate-700 text-slate-100">Cancelar · Esc</button>';
  const [ok, no] = bar.querySelectorAll('button');
  bar.addEventListener('mousedown', (e) => e.preventDefault());
  ok.addEventListener('click', () => finish(true));
  no.addEventListener('click', () => finish(false));
  let done = false;
  const finish = (save: boolean) => {
    if (done) return;
    done = true;
    field.remove();
    bar.remove();
    if (save && field.value.trim() !== store.doc.nodes[id]?.text.trim()) actions.edit(field.value);
    closeStage(); // volta voando para o lugar guardado
  };
  field.addEventListener('keydown', (e) => {
    e.stopPropagation(); // atalhos globais (Espaço, Delete, W/S…) não valem enquanto digita
    if (e.key === 'Escape') finish(false);
    else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish(true); }
  });
  field.addEventListener('blur', () => finish(true));
  document.body.append(field, bar);
  field.focus();
  field.select();
}
