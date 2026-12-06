// Gaveta "Texto Montado": mostra e exporta o texto na ordem lógica.
// Cada bloco visível vira um <span data-id>: seleção no 3D destaca o trecho; clique no trecho seleciona e voa até ele.
import { fullText, toMarkdown } from '../model/doc';
import { leavesOf } from '../model/path';
import { actions, download, store, toast } from '../app';
import { focusBlock } from './hud';

const $ = (id: string) => document.getElementById(id)!;
let isOpen = false;

function render(container = $('assembled-text-container')) {
  const d = container.ownerDocument;
  const sel = new Set(store.view.selection);
  container.replaceChildren(...store.doc.pages.map((page) => {
    const section = d.createElement('div');
    section.className = 'space-y-2 pb-3 border-b border-slate-400/20';
    const h = d.createElement('h3');
    h.className = 'text-xs font-bold uppercase tracking-wider text-sky-400';
    h.textContent = page.title;
    section.append(h);
    const roots = page.children.filter((id) => fullText(store.doc, id).trim());
    for (const root of roots) {
      const p = d.createElement('p');
      p.className = 'text-xs leading-relaxed opacity-90';
      // Mesmo texto de antes (fullText aparado): espaço final de cada bloco fica fora do <span>.
      const leaves = leavesOf(store.doc, root);
      leaves.forEach((id, i) => {
        let t = store.doc.nodes[id].text;
        if (i === 0) t = t.trimStart();
        if (i === leaves.length - 1) t = t.trimEnd();
        const span = d.createElement('span');
        span.className = sel.has(id) ? 'tm-block tm-sel' : 'tm-block';
        span.dataset.id = id;
        span.title = 'Clique para ir até este bloco';
        span.textContent = t.trimEnd();
        span.addEventListener('click', () => { actions.select([id]); focusBlock(id); });
        p.append(span, t.slice(t.trimEnd().length));
      });
      section.append(p);
    }
    if (!roots.length) {
      const p = d.createElement('p');
      p.className = 'text-xs opacity-50 italic';
      p.textContent = '(Sem blocos nesta página)';
      section.append(p);
    }
    return section;
  }));
  // Seleção nova: rola até o trecho (só quando muda, para não brigar com a rolagem do usuário).
  const key = store.view.selection.join();
  if (container.dataset.sel !== key) {
    container.dataset.sel = key;
    const el = container.querySelector('.tm-sel');
    const r = el?.getBoundingClientRect();
    const c = container.getBoundingClientRect();
    // Rola só o contêiner (scrollIntoView rolaria também a página, que é fixa).
    if (r && (r.top < c.top || r.bottom > c.bottom)) container.scrollTop += r.top - c.top - c.height / 3;
  }
}

function setOpen(v: boolean) {
  isOpen = v;
  if (v) { delete $('assembled-text-container').dataset.sel; render(); }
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
      () => toast('Não foi possível copiar (permissão do navegador).'),
    ));
  $('btn-download-md').addEventListener('click', () => {
    download('texto-espacial-ar.md', toMarkdown(store.doc), 'text/markdown');
    toast('Download do arquivo .md iniciado.');
  });
}
