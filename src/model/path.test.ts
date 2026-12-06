import { describe, expect, it } from 'vitest';
import { createDoc, split, vec } from './doc';
import { leavesOf, ownerOf, pathOf } from './path';

describe('breadcrumb', () => {
  it('caminho, ancestral comum e folhas de um ancestral', () => {
    const doc = createDoc();
    const para = doc.pages[1].children[1];
    split(doc, para, vec());
    const sent = doc.nodes[para].children![1];
    split(doc, sent, vec());
    const word = doc.nodes[sent].children![2];

    expect(pathOf(doc, word).map((c) => c.label)).toEqual(['Documento', 'Pág 2', 'Parágrafo 2', 'Período 2', 'Palavra 3']);
    expect(pathOf(doc, null).map((c) => c.id)).toEqual([null]);

    const words = doc.nodes[sent].children!;
    expect(ownerOf(doc, [word])).toBe(word);
    expect(ownerOf(doc, words.slice(0, 2))).toBe(sent);
    expect(ownerOf(doc, [word, doc.nodes[para].children![0]])).toBe(para);
    expect(ownerOf(doc, [word, doc.pages[1].children[0]])).toBe(doc.pages[1].id);
    expect(ownerOf(doc, [word, doc.pages[0].children[0]])).toBe(null);

    // Ancestral = suas folhas visíveis, na ordem de leitura.
    expect(leavesOf(doc, para)).toEqual([doc.nodes[para].children![0], ...words]);
    expect(leavesOf(doc, doc.pages[1].id)).toEqual([doc.pages[1].children[0], ...leavesOf(doc, para)]);
  });
});
