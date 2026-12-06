// Gaveta "Texto Montado": mostra e exporta o texto na ordem lógica.
import { fullText, toMarkdown } from '../model/doc';
import { download, store, toast } from '../app';

const $ = (id: string) => document.getElementById(id)!;
let isOpen = false;

function render() {
  const container = $('assembled-text-container');
  container.replaceChildren(...store.doc.pages.map((page) => {
    const section = document.createElement('div');
    section.className = 'space-y-2 pb-3 border-b border-slate-400/20';
    const h = document.createElement('h3');
    h.className = 'text-xs font-bold uppercase tracking-wider text-sky-400';
    h.textContent = page.title;
    section.append(h);
    const texts = page.children.map((id) => fullText(store.doc, id).trim()).filter(Boolean);
    if (!texts.length) texts.push('');
    for (const t of texts) {
      const p = document.createElement('p');
      p.className = t ? 'text-xs leading-relaxed opacity-90' : 'text-xs opacity-50 italic';
      p.textContent = t || '(Sem blocos nesta página)';
      section.append(p);
    }
    return section;
  }));
}

function setOpen(v: boolean) {
  isOpen = v;
  if (v) render();
  $('drawer-overlay').classList.toggle('hidden', !v);
  $('text-drawer').classList.toggle('translate-x-full', !v);
}

export function initDrawer() {
  $('btn-open-drawer').addEventListener('click', () => setOpen(true));
  $('btn-close-drawer').addEventListener('click', () => setOpen(false));
  $('drawer-overlay').addEventListener('click', () => setOpen(false));
  store.subscribe(() => { if (isOpen) render(); });

  $('btn-copy-md').addEventListener('click', () =>
    navigator.clipboard.writeText(toMarkdown(store.doc)).then(
      () => toast('Texto copiado para a área de transferência!'),
      () => toast('Não foi possível copiar (permissão do navegador).', true),
    ));
  $('btn-download-md').addEventListener('click', () => {
    download('texto-espacial-ar.md', toMarkdown(store.doc), 'text/markdown');
    toast('Download do arquivo .md iniciado.');
  });
}
