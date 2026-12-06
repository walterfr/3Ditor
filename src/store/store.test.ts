import { describe, expect, it } from 'vitest';
import { createStore, DEFAULT_VIEW } from './store';
import { parseSave, serialize } from './persistence';
import { createDoc, split, toMarkdown, vec } from '../model/doc';

describe('store: undo/redo', () => {
  it('commit → undo → redo', () => {
    const store = createStore(createDoc());
    const original = toMarkdown(store.doc);
    const p = store.doc.pages[0].children[0];

    const r = store.commit((d) => split(d, p, vec()));
    expect('error' in r).toBe(false);
    expect(store.doc.nodes[p].children).not.toBeNull();
    expect(store.view.selection).toHaveLength(1);

    expect(store.undo()).toBe(true);
    expect(store.doc.nodes[p].children).toBeNull();
    expect(store.view.selection).toEqual([]); // seleção some com os nós desfeitos
    expect(store.redo()).toBe(true);
    expect(store.doc.nodes[p].children).not.toBeNull();
    expect(toMarkdown(store.doc)).toBe(original);
    expect(store.redo()).toBe(false);
  });

  it('operação com erro não entra no histórico', () => {
    const store = createStore(createDoc([{ title: 'T', paragraphs: ['a'] }]));
    const r = store.commit((d) => split(d, d.pages[0].children[0], vec()));
    expect('error' in r).toBe(true);
    expect(store.canUndo).toBe(false);
  });

  it('nova ação apaga o redo', () => {
    const store = createStore(createDoc());
    const [a, b] = store.doc.pages[0].children;
    store.commit((d) => split(d, a, vec()));
    store.undo();
    store.commit((d) => split(d, b, vec()));
    expect(store.canRedo).toBe(false);
  });
});

describe('persistência', () => {
  it('serialize → parseSave preserva documento e preferências', () => {
    const doc = createDoc();
    split(doc, doc.pages[1].children[0], vec());
    doc.pages[0].pose = { shelf: 1 };
    doc.pages[2].pose = { pos: vec(4, 1, -2) };
    const back = parseSave(serialize(doc, { ...DEFAULT_VIEW, layout: 'side', dark: false, frame: 'halo', labels: false }));
    expect(back.doc).toEqual(doc);
    expect(back.prefs).toEqual({ layout: 'side', dark: false, frame: 'halo', labels: false });
    // tema desconhecido ou ausente (arquivo antigo) → padrão
    const old = JSON.parse(serialize(doc, DEFAULT_VIEW));
    old.prefs = { layout: 'stack', dark: true, frame: 'xyz' };
    expect(parseSave(JSON.stringify(old)).prefs.frame).toBe('lines');
  });

  it('rejeita arquivos inválidos com motivo', () => {
    expect(() => parseSave('{')).toThrow(/não é JSON/);
    expect(() => parseSave('{"version":2}')).toThrow(/versão 2/);
    const doc = createDoc();
    const [id] = doc.pages[0].children;
    doc.pages[1].children.push(id); // mesmo nó em duas páginas
    expect(() => parseSave(serialize(doc, DEFAULT_VIEW))).toThrow(/duas vezes|malformado/);
    const doc2 = createDoc();
    doc2.nodes[doc2.pages[0].children[0]].offset = { x: 0, y: NaN, z: 0 };
    expect(() => parseSave(JSON.stringify({ version: 1, doc: doc2 }))).toThrow(/malformado/);
    const doc3 = createDoc();
    (doc3.pages[0] as { pose?: unknown }).pose = { pos: { x: 1 } };
    expect(() => parseSave(serialize(doc3, DEFAULT_VIEW))).toThrow(/posição de página/);
  });
});

describe('store: swap (tutorial)', () => {
  it('troca documento e histórico e devolve tudo intacto', () => {
    const store = createStore(createDoc());
    const p = store.doc.pages[0].children[0];
    store.commit((d) => split(d, p, vec(0, 0, 0)));
    const mine = JSON.stringify(store.doc);
    const saved = store.swap({ doc: createDoc([{ title: 'Ex', paragraphs: ['Oi.'] }]), past: [], future: [] });
    expect(store.canUndo).toBe(false);
    store.swap(saved);
    expect(JSON.stringify(store.doc)).toBe(mine);
    expect(store.undo()).toBe(true); // histórico do usuário voltou junto
  });
});
