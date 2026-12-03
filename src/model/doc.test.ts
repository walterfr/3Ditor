import { describe, expect, it } from 'vitest';
import {
  anchor, applySpatialOrder, createDoc, fullText, merge, paginate, place, regroup, remove, movePage, resetPage, restorePage, snapTo, split, toMarkdown, vec, visibleIds,
  type Doc, type Result,
} from './doc';

const ok = (r: Result) => { if ('error' in r) throw new Error(r.error); return r.select; };
const origin = vec();
const posFrom = (doc: Doc) => (id: string) => doc.nodes[id].pos;

/** Expande tudo até o nível de letra. */
function explode(doc: Doc) {
  for (const level of ['paragraph', 'sentence', 'word', 'syllable'] as const) {
    for (const id of visibleIds(doc)) if (doc.nodes[id].level === level) split(doc, id, origin);
  }
}

describe('árvore sem perdas', () => {
  it('explodir até letras e reagrupar tudo devolve o texto original', () => {
    const doc = createDoc();
    const before = toMarkdown(doc);
    explode(doc);
    explode(doc); // segunda passada: nada mais divisível
    expect(visibleIds(doc).every((id) => 'error' in split(doc, id, origin))).toBe(true);
    expect(toMarkdown(doc)).toBe(before); // markdown sai da ordem lógica, mesmo explodido

    for (let i = 0; i < 4; i++) for (const id of visibleIds(doc)) if (doc.nodes[id]?.parent) regroup(doc, id);
    expect(visibleIds(doc).every((id) => doc.nodes[id].level === 'paragraph')).toBe(true);
    expect(toMarkdown(doc)).toBe(before);
  });

  it('restaurar página da demonstração desfaz quebras e só mexe nela', () => {
    const doc = createDoc();
    const fresh = toMarkdown(doc);
    explode(doc);
    const page2 = JSON.stringify(doc.pages[1]);
    ok(resetPage(doc, 0));
    expect(doc.pages[0].children.every((id) => doc.nodes[id].level === 'paragraph' && !doc.nodes[id].children)).toBe(true);
    expect(JSON.stringify(doc.pages[1])).toBe(page2);
    for (const i of [1, 2]) ok(resetPage(doc, i));
    expect(toMarkdown(doc)).toBe(fresh);
    expect(Object.keys(doc.nodes)).toHaveLength(6); // nós antigos removidos
    doc.pages[0].title = 'Minha página';
    expect('error' in resetPage(doc, 0)).toBe(true);
  });

  it('reencaixe por colisão reagrupa a família na ordem do encaixe', () => {
    const doc = createDoc([{ title: 'T', paragraphs: ['um dois três.'] }]);
    const [p] = doc.pages[0].children;
    split(doc, p, origin);
    const [um, dois] = doc.nodes[p].children!;
    ok(snapTo(doc, [dois], um, 'after')); // mesma ordem: texto idêntico
    expect(fullText(doc, p)).toBe('um dois três.');
    expect(doc.nodes[p].children).toBeNull();

    split(doc, p, origin);
    const [a, , c] = doc.nodes[p].children!;
    ok(snapTo(doc, [c], a, 'before')); // separadores ficam na posição
    expect(fullText(doc, p)).toBe('três. um dois');

    const doc2 = createDoc([{ title: 'T', paragraphs: ['um dois.', 'três quatro.'] }]);
    const [p1, p2] = doc2.pages[0].children;
    split(doc2, p1, origin); split(doc2, p2, origin);
    expect('error' in snapTo(doc2, [doc2.nodes[p1].children![0]], doc2.nodes[p2].children![0], 'after')).toBe(true);
  });

  it('mover página leva o texto ou o deixa no ar, sem mudar a ordem', () => {
    const doc = createDoc();
    const before = toMarkdown(doc);
    const [p1, p2] = doc.pages;
    const at = vec(1, 2, 3);
    ok(movePage(doc, p1.id, { pos: at }, true, () => origin));
    expect(p1.pose).toEqual({ pos: at });
    expect(p1.children.every((id) => doc.nodes[id].anchored)).toBe(true);

    split(doc, p2.children[0], origin); // filhos soltos + parágrafo ancorado
    ok(movePage(doc, p2.id, 'shelf', false, (id) => vec(id.length, 7, 0)));
    expect(p2.pose).toEqual({ shelf: 1 });
    const anchoredLeft = Object.values(doc.nodes).filter((n) => n.pageId === p2.id && n.anchored);
    expect(anchoredLeft).toHaveLength(0);
    expect(doc.nodes[p2.children[1]].pos).toEqual(vec(36, 7, 0)); // posição atual (posOf)
    expect(toMarkdown(doc)).toBe(before);

    ok(movePage(doc, p1.id, 'shelf', true, () => origin));
    expect(p1.pose).toEqual({ shelf: 2 }); // ordem de chegada
    ok(restorePage(doc, p1.id));
    expect(p1.pose).toBeUndefined();
    expect('error' in restorePage(doc, p1.id)).toBe(true);
  });

  it('aplicar ordem espacial reordena e mantém separadores na posição', () => {
    const doc = createDoc([{ title: 'T', paragraphs: ['um dois três.'] }]);
    const [p] = doc.pages[0].children;
    const words = ok(split(doc, p, origin)) && doc.nodes[p].children!; // período único → direto em palavras
    expect(doc.nodes[words[0]].level).toBe('word');
    const w1 = words[0];
    doc.nodes[words[2]].pos = vec(-10, 0, 0); // "três." para a esquerda
    ok(applySpatialOrder(doc, w1, posFrom(doc)));
    expect(fullText(doc, p)).toBe('três. um dois');
  });

  it('unir usa a ordem espacial e entra no lugar do primeiro', () => {
    const doc = createDoc([{ title: 'T', paragraphs: ['ab'] }]);
    const [p] = doc.pages[0].children;
    const letters = ok(split(doc, p, origin)) && doc.nodes[p].children!; // 'ab' desce direto até letras
    expect(doc.nodes[letters[0]].level).toBe('letter');
    doc.nodes[letters[0]].pos = vec(5, 0, 0); // 'a' à direita de 'b'
    const [m] = ok(merge(doc, letters, posFrom(doc)));
    expect(doc.nodes[m].text).toBe('ba');
    expect(doc.nodes[p].children).toEqual([m]);
    expect(fullText(doc, p)).toBe('ba');
  });

  it('ancorar em outra página move o bloco para o texto dela', () => {
    const doc = createDoc();
    const [p] = doc.pages[0].children;
    const [s] = ok(split(doc, p, origin));
    ok(anchor(doc, s, doc.pages[2].id, vec()));
    expect(doc.pages[2].children.at(-1)).toBe(s);
    expect(toMarkdown(doc).split('---')[2]).toContain(fullText(doc, s).trim());
  });

  it('remover o último filho remove a família', () => {
    const doc = createDoc([{ title: 'T', paragraphs: ['Um. Dois.'] }]);
    const [p] = doc.pages[0].children;
    split(doc, p, origin);
    ok(remove(doc, [...doc.nodes[p].children!]));
    expect(doc.pages[0].children).toEqual([]);
    expect(Object.keys(doc.nodes)).toHaveLength(0);
  });

  it('encaixar no meio de outra família mantém texto e espaços', () => {
    const doc = createDoc([{ title: 'T', paragraphs: ['Um dois.', 'Três quatro.'] }]);
    const [p1, p2] = doc.pages[0].children;
    split(doc, p1, origin);
    split(doc, p2, origin);
    const [um, dois] = doc.nodes[p1].children!;
    const [tres] = doc.nodes[p2].children!;
    ok(place(doc, [dois], doc.pages[0].id, tres, 'before')); // "dois." (sem espaço final) vai antes de "Três"
    expect(fullText(doc, p1)).toBe('Um ');
    expect(fullText(doc, p2)).toBe('dois. Três quatro.');
    expect(doc.nodes[dois]).toMatchObject({ parent: p2, anchored: true });
    ok(place(doc, [um], doc.pages[0].id, null, 'after')); // família de p1 esvazia → some
    expect(doc.nodes[p1]).toBeUndefined();
    expect(doc.pages[0].children).toEqual([p2, um]);
    expect(() => ok(place(doc, [um], doc.pages[0].id, um, 'after'))).toThrow();
  });

  it('paginar distribui parágrafos sem estourar a página', () => {
    const long = 'x'.repeat(300); // ~9 linhas estimadas
    expect(paginate([long, long, long, 'curto']).map((p) => p.length)).toEqual([2, 2]);
    expect(paginate(['a'])).toEqual([['a']]);
  });
});
