// Modal: novo bloco / nova página / editar texto.
import { actions, store } from '../app';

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
