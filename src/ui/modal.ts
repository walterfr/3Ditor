// Modal: novo bloco / nova página / editar texto. E edição rápida no próprio bloco (Enter/F2).
import * as THREE from 'three';
import { actions, store, toast } from '../app';
import { camera } from '../scene/setup';
import { blocks } from '../scene/view';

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
 * Edição rápida: um campo de texto sobre o bloco selecionado, no tamanho que ele aparece na tela.
 * Enter ou clicar fora confirma (um commit, um Undo); Esc cancela; Shift+Enter quebra linha.
 */
// ponytail: overlay HTML só existe na tela 2D; em WebXR imersivo precisará de teclado/ditado na cena.
export function editInline() {
  const [id] = store.view.selection;
  const b = id && blocks.get(id);
  if (!b || store.view.selection.length !== 1) return;
  if (store.doc.nodes[id].collapsed) return toast('Família recolhida: ▸ Expandir para editar as peças, ou Reagrupar (fixar).');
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
  field.className = 'fixed z-40 rounded-xl p-3 text-sm bg-slate-900/95 text-slate-50 border-2 border-sky-400 shadow-2xl resize-none focus:outline-none';
  Object.assign(field.style, {
    left: `${Math.min(x0, x1)}px`,
    top: `${Math.min(y0, y1)}px`,
    width: `${Math.max(180, Math.abs(x1 - x0))}px`,
    height: `${Math.max(56, Math.abs(y1 - y0))}px`,
  });
  let done = false;
  const finish = (save: boolean) => {
    if (done) return;
    done = true;
    field.remove();
    if (save && field.value.trim() !== store.doc.nodes[id]?.text.trim()) actions.edit(field.value);
  };
  field.addEventListener('keydown', (e) => {
    e.stopPropagation(); // atalhos globais (Espaço, Delete, W/S…) não valem enquanto digita
    if (e.key === 'Escape') finish(false);
    else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish(true); }
  });
  field.addEventListener('blur', () => finish(true));
  document.body.append(field);
  field.focus();
  field.select();
}
