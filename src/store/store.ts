import { visibleIds, type Doc, type Result } from '../model/doc';
import type { Level } from '../model/levels';

export type Layout = 'stack' | 'side' | 'cascade';
/** Tema da moldura dos blocos: A linhas, B halo escuro, C halo colorido, D caixa justa, E bloco antigo. */
export const FRAME_THEMES = ['lines', 'halo', 'glow', 'box', 'block'] as const;
export type FrameTheme = (typeof FRAME_THEMES)[number];
export const FRAME_LABEL: Record<FrameTheme, string> = { lines: 'A · Linhas', halo: 'B · Halo escuro', glow: 'C · Halo colorido', box: 'D · Caixa justa', block: 'E · Bloco (antigo)' };

/** Estado de visualização: fora do histórico de Undo. */
export interface View {
  layout: Layout;
  activePage: number;
  dark: boolean;
  frame: FrameTheme;
  /** Nome do nível (PARÁGRAFO, PERÍODO) no alto do cartão. */
  labels: boolean;
  depthFocus: boolean;
  selection: string[];
  /** Filtro por nível: níveis ocultos viram fantasmas (sem clique, sem fio). */
  hidden: Level[];
  /** "Só soltos": blocos ancorados nas páginas viram fantasmas. */
  looseOnly: boolean;
  /** Microscópio: bloco isolado (o resto esmaece, sem clique); só nele Quebrar desce abaixo do período. */
  microscope: string | null;
}

export const DEFAULT_VIEW: View = { layout: 'stack', activePage: 0, dark: true, frame: 'lines', labels: true, depthFocus: false, selection: [], hidden: [], looseOnly: false, microscope: null };
const HISTORY_LIMIT = 100;

export type Store = ReturnType<typeof createStore>;
export interface History { doc: Doc; past: Doc[]; future: Doc[] }

// ponytail: histórico por snapshot (structuredClone do doc inteiro a cada ação). Ok para documentos
// de poucas páginas; se ficar lento, trocar por patches (immer) mantendo a mesma API commit/undo/redo.
export function createStore(doc: Doc, view: View = DEFAULT_VIEW) {
  let past: Doc[] = [];
  let future: Doc[] = [];
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((fn) => fn());

  const store = {
    doc,
    view,
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },

    /** Aplica uma operação num rascunho. Erro = nada muda e nada entra no histórico. */
    commit(op: (draft: Doc) => Result): Result {
      const draft = structuredClone(store.doc);
      const r = op(draft);
      if (!('error' in r)) push(draft, r.select);
      return r;
    },

    /** Troca o documento inteiro (importar arquivo). Pode ser desfeito. */
    replace(next: Doc) { push(next, []); },

    /** Troca documento e histórico de uma vez; devolve os anteriores (tutorial guarda e restaura o trabalho). */
    swap(next: History): History {
      const prev = { doc: store.doc, past, future };
      ({ past, future } = next);
      setDoc(next.doc, []);
      return prev;
    },

    undo: () => step(past, future),
    redo: () => step(future, past),

    setView(patch: Partial<View>) {
      store.view = { ...store.view, ...patch };
      emit();
    },

    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };

  function push(next: Doc, selection: string[]) {
    past.push(store.doc);
    if (past.length > HISTORY_LIMIT) past.shift();
    future = [];
    setDoc(next, selection);
  }

  function step(from: Doc[], to: Doc[]): boolean {
    const target = from.pop();
    if (!target) return false;
    to.push(store.doc);
    const visible = new Set(visibleIds(target));
    setDoc(target, store.view.selection.filter((id) => visible.has(id)));
    return true;
  }

  function setDoc(next: Doc, selection: string[]) {
    store.doc = next;
    const activePage = Math.min(store.view.activePage, Math.max(0, next.pages.length - 1));
    store.view = { ...store.view, selection, activePage };
    emit();
  }

  return store;
}
