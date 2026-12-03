import { describe, expect, it } from 'vitest';
import {
  anchor, applySpatialOrder, createDoc, fullText, merge, regroup, remove, split, toMarkdown, vec, visibleIds,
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
});
