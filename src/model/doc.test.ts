import { describe, expect, it } from 'vitest';
import {
  anchor, applySpatialOrder, collapse, createDoc, editText, expand, fitScale, fullText, importSections, importText, joinLines, parseText, merge, moveTo, paginate, pieceCount, place, regroup, remove, movePage, repaginate, resetPage, restorePage, snapTo, spatialMismatch, split, swapShelf, toMarkdown, vec, visibleIds,
  type Doc, type Result,
} from './doc';
import { parseSave, serialize } from '../store/persistence';
import { DEFAULT_VIEW } from '../store/store';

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
    expect(spatialMismatch(doc, w1, posFrom(doc))).toEqual([]);
    doc.nodes[words[2]].pos = vec(-10, 0, 0); // "três." para a esquerda
    expect(spatialMismatch(doc, w1, posFrom(doc))).toEqual(words); // as 3 mudam de lugar
    ok(applySpatialOrder(doc, w1, posFrom(doc)));
    expect(fullText(doc, p)).toBe('três. um dois');
    expect(spatialMismatch(doc, w1, posFrom(doc))).toEqual([]); // aplicada: nada pendente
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

  it('fora do Microscópio, Quebrar para no período', () => {
    const doc = createDoc([{ title: 'T', paragraphs: ['Um dois. Três.', 'Só um período aqui.'] }]);
    const [p, q] = doc.pages[0].children;
    const [s] = ok(split(doc, p, origin, 'sentence'));
    expect(doc.nodes[s].level).toBe('sentence');
    expect('error' in split(doc, s, origin, 'sentence')).toBe(true);
    expect('error' in split(doc, q, origin, 'sentence')).toBe(true); // um período só: iria direto a palavras
    expect(doc.nodes[q].children).toBeNull();
    ok(split(doc, s, origin)); // no Microscópio desce a palavras
    expect(doc.nodes[doc.nodes[s].children![0]].level).toBe('word');
  });

  it('paginar distribui parágrafos sem estourar a página', () => {
    const long = 'x'.repeat(300); // ~9 linhas estimadas
    expect(paginate([long, long, long, 'curto']).map((p) => p.length)).toEqual([2, 2]);
    expect(paginate(['a'])).toEqual([['a']]);
  });
});

describe('recolher / expandir família', () => {
  /** Parágrafo → períodos; 1º período → palavras (família aninhada), uma peça movida e outra editada. */
  function family() {
    const doc = createDoc();
    const [p] = doc.pages[0].children;
    split(doc, p, origin);
    const [s1] = doc.nodes[p].children!;
    split(doc, s1, origin);
    const [w0, w1] = doc.nodes[s1].children!;
    doc.nodes[w0].pos = vec(9, 8, 7);
    ok(editText(doc, w1, 'sempre,'));
    return { doc, p, s1 };
  }

  it('recolher → expandir devolve as mesmas peças nos mesmos lugares; o texto não muda', () => {
    const { doc, p, s1 } = family();
    const ids = visibleIds(doc);
    const pos = ids.map((id) => ({ ...doc.nodes[id].pos }));
    const md = toMarkdown(doc);

    expect(ok(collapse(doc, p))).toEqual([p]);
    expect(pieceCount(doc, p)).toBe(ids.length - 5); // fora: os outros 5 parágrafos do documento
    expect(visibleIds(doc)).toContain(p);
    expect(visibleIds(doc)).not.toContain(s1);
    expect(toMarkdown(doc)).toBe(md);
    expect(fullText(doc, p)).toContain('sempre,');
    expect('error' in collapse(doc, p)).toBe(true);

    ok(expand(doc, p));
    expect(visibleIds(doc)).toEqual(ids);
    expect(ids.map((id) => doc.nodes[id].pos)).toEqual(pos);
    expect(toMarkdown(doc)).toBe(md);
    expect('error' in expand(doc, p)).toBe(true);
  });

  it('mover o bloco recolhido leva as peças junto; quebrar expande; editar recusa; reagrupar fixa', () => {
    const { doc, p, s1 } = family();
    ok(collapse(doc, s1));
    const w0 = doc.nodes[s1].children![0];
    const old = { ...doc.nodes[s1].pos }; // s1 é solto: o deslocamento sai de pos
    ok(moveTo(doc, [s1], () => vec(old.x + 1, old.y + 2, old.z + 3)));
    expect(doc.nodes[w0].pos).toEqual(vec(10, 10, 10));
    ok(collapse(doc, p)); // p está ancorado: a posição antiga vem de `from`
    ok(moveTo(doc, [p], () => vec(5, 5, 5), () => vec(4, 4, 4)));
    expect(doc.nodes[w0].pos).toEqual(vec(11, 11, 11));
    ok(expand(doc, p));

    expect('error' in editText(doc, s1, 'x')).toBe(true);
    ok(split(doc, s1, origin)); // quebrar um recolhido = expandir
    expect(doc.nodes[s1].collapsed).toBeUndefined();
    ok(collapse(doc, p));
    const md = toMarkdown(doc);
    ok(regroup(doc, p)); // fixar: apaga as peças
    expect(doc.nodes[p]).toMatchObject({ children: null, text: fullText(doc, p) });
    expect(doc.nodes[p].collapsed).toBeUndefined();
    expect(doc.nodes[s1]).toBeUndefined();
    expect(toMarkdown(doc)).toBe(md);
  });

  it('salvar e abrir mantém a família recolhida; arquivo antigo (sem o campo) abre', () => {
    const { doc, p } = family();
    ok(collapse(doc, p));
    const back = parseSave(serialize(doc, DEFAULT_VIEW)).doc;
    expect(back).toEqual(doc);
    expect(visibleIds(back)).toEqual(visibleIds(doc));
    ok(expand(back, p));
    expect(parseSave(serialize(back, DEFAULT_VIEW)).doc.nodes[p].collapsed).toBeUndefined();
    const leaf = doc.pages[0].children[1];
    doc.nodes[leaf].collapsed = true; // folha recolhida = arquivo inválido
    expect(() => parseSave(serialize(doc, DEFAULT_VIEW))).toThrow();
  });
});

describe('importar texto', () => {
  it('títulos abrem página; linha em branco separa parágrafos; quebra simples vira espaço', () => {
    const md = '# Capítulo 1 — A partida\r\n\r\nO trem saiu cedo. Ninguém\r\nna plataforma acenou.\r\n\r\nLá fora, o campo **corria**.\r\n\r\n---\r\n\r\n## O vagão\r\n\r\nHavia um banco vazio.\r\n';
    expect(parseText(md)).toEqual([
      { title: 'Capítulo 1 — A partida', paras: ['O trem saiu cedo. Ninguém na plataforma acenou.', 'Lá fora, o campo corria.'] },
      { title: 'O vagão', paras: ['Havia um banco vazio.'] },
    ]);
  });

  it('limpa Markdown sem estragar o texto', () => {
    expect(parseText('> - Veja [o site](http://x.y) e *isto*, `código` e __forte__.\nmeu_nome_de_arquivo fica')[0].paras)
      .toEqual(['Veja o site e isto, código e forte. meu_nome_de_arquivo fica']);
  });

  it('--- e quebra de página sem título viram "arquivo — parte N"; página cheia continua com (2)', () => {
    const doc: Doc = { pages: [], nodes: {} };
    const longo = Array.from({ length: 12 }, (_, i) => `Parágrafo ${i} ${'palavra '.repeat(20)}`).join('\n\n');
    const r = importText(doc, `Início.\n---\nMeio.\f\nFim.\n\n# Longo\n\n${longo}`, 'notas.txt');
    expect('error' in r).toBe(false);
    expect(doc.pages.map((p) => p.title)).toEqual(['notas — parte 1', 'notas — parte 2', 'notas — parte 3', 'Longo', 'Longo (2)', 'Longo (3)', 'Longo (4)']); // ~6 linhas por parágrafo → 3 por página
    expect(doc.pages.at(-1)!.children.every((id) => doc.nodes[id].anchored && doc.nodes[id].level === 'paragraph')).toBe(true);
  });

  it('texto vazio é erro e não cria nada', () => {
    const doc = createDoc();
    const n = doc.pages.length;
    expect(importText(doc, '  \n# \n---\n', 'vazio.md')).toEqual({ error: '"vazio.md" não tem texto para importar.' });
    expect(doc.pages.length).toBe(n);
  });

  it('texto de PDF/OCR: junta hífen de fim de linha; linhas do bloco viram um parágrafo', () => {
    expect(joinLines('Capítulo 1\n\nO trem saiu ce-\ndo. Ninguém na pla- \n  taforma acenou.\r\n \r\nAção — Brasil-\nÁfrica e anos 1990-\n2000.\n\n\n'))
      .toEqual(['Capítulo 1', 'O trem saiu cedo. Ninguém na plataforma acenou.', 'Ação — Brasil-África e anos 1990-2000.']);
  });
});

describe('página cheia → repaginar', () => {
  const titles = (doc: Doc) => doc.pages.map((p) => p.title);
  it('sobra vai para "Título (2)" logo depois, em ordem; de novo empurra para dentro da (2); (2) cheia → (3)', () => {
    const doc = createDoc();
    const [p0] = doc.pages;
    const before = toMarkdown(doc).replace(/\n\n---\n\n/g, '\n\n').replace(/^# .*\n\n/gm, '');
    const ids = [...p0.children];
    ok(repaginate(doc, p0.id, 1));
    expect(titles(doc).slice(0, 2)).toEqual([p0.title, `${p0.title} (2)`]);
    const cont = doc.pages[1];
    expect(p0.children).toEqual(ids.slice(0, 1));
    expect(cont.children).toEqual(ids.slice(1));
    expect(cont.children.every((id) => doc.nodes[id].pageId === cont.id)).toBe(true);
    // Texto inteiro na mesma ordem (só os títulos mudam).
    expect(toMarkdown(doc).replace(/\n\n---\n\n/g, '\n\n').replace(/^# .*\n\n/gm, '')).toBe(before);
    // (2) já existe: a sobra entra no começo dela; nenhuma página nova.
    const n = doc.pages.length;
    p0.children.push(...cont.children.splice(0, 1));
    doc.nodes[p0.children[1]].pageId = p0.id;
    ok(repaginate(doc, p0.id, 1));
    expect(doc.pages.length).toBe(n);
    expect(cont.children).toEqual(ids.slice(1));
    // Cascata: a (2) cheia continua na (3).
    cont.title = 'Notas (2)';
    cont.children.unshift(...p0.children.splice(0));
    cont.children.forEach((id) => (doc.nodes[id].pageId = cont.id));
    ok(repaginate(doc, cont.id, 1));
    expect(titles(doc)[2]).toBe('Notas (3)');
    expect(doc.pages[2].children).toEqual(ids.slice(1));
  });

  it('página que cabe (ou bloco único) não repagina', () => {
    const doc = createDoc();
    const p = doc.pages[0];
    expect('error' in repaginate(doc, p.id, p.children.length)).toBe(true);
    expect('error' in repaginate(doc, p.id, 0)).toBe(true);
  });
});

describe('PDF: 1 página do PDF = 1 página do app', () => {
  const long = 'x'.repeat(300); // 9 linhas: 2 por folha
  const sec = [{ title: 'pág. 1', paras: [long, long, long] }, { title: 'pág. 2', paras: ['curta'] }];
  const run = (mode: Parameters<typeof importSections>[3]) => {
    const doc: Doc = { pages: [], nodes: {} };
    expect('error' in importSections(doc, sec, 'a.pdf', mode)).toBe(false);
    return doc.pages;
  };
  it('folhas grampeadas: as folhas da mesma página dividem um maço; página que cabe fica sozinha', () => {
    const ps = run('folhas');
    expect(ps.map((p) => p.title)).toEqual(['pág. 1 · folha 1/2', 'pág. 1 · folha 2/2', 'pág. 2']);
    expect(ps[0].stack).toBeTruthy();
    expect(ps[1].stack).toBe(ps[0].stack);
    expect(ps[2].stack).toBeUndefined();
  });
  it('folha alongada e letra menor: 1 folha por página; só a que não cabe muda', () => {
    const tall = run('alongada');
    expect(tall.map((p) => [p.title, p.children.length, p.tall])).toEqual([['pág. 1', 3, true], ['pág. 2', 1, undefined]]);
    const small = run('menor');
    expect(small[0].k).toBe(fitScale([long, long, long]));
    expect(small[0].k).toBeLessThan(1);
    expect(small[1].k).toBeUndefined();
  });
  it('fitScale: cabe = 1; não cabe encolhe até caber, mínimo 0,4', () => {
    expect(fitScale(['curta'])).toBe(1);
    const k = fitScale([long, long, long]);
    expect([long, long, long].reduce((s, p) => s + Math.ceil((p.length * k) / 46) + 2, 0) * k).toBeLessThanOrEqual(20);
    expect(fitScale(Array(50).fill(long))).toBe(0.4);
  });
  it('sem modo (.txt/.md): continua em "Título (2)" como antes; arquivo salvo guarda o formato', () => {
    expect(run(undefined).map((p) => p.title)).toEqual(['pág. 1', 'pág. 1 (2)', 'pág. 2']);
    const doc: Doc = { pages: [], nodes: {} };
    importSections(doc, sec, 'a.pdf', 'folhas');
    importSections(doc, sec, 'a.pdf', 'menor');
    const back = parseSave(serialize(doc, DEFAULT_VIEW)).doc;
    expect(back.pages.map((p) => [!!p.stack, p.k ?? 1])).toEqual(doc.pages.map((p) => [!!p.stack, p.k ?? 1]));
  });
});

describe('prateleira viva: trocar', () => {
  it('a da prateleira volta ao layout e a da frente fica no lugar dela; sem prateleira ou frente fora do lugar = erro', () => {
    const doc = createDoc();
    const [a, b, c] = doc.pages;
    movePage(doc, b.id, 'shelf', true, () => vec());
    movePage(doc, c.id, 'shelf', true, () => vec());
    const slot = (c.pose as { shelf: number }).shelf;
    expect('error' in swapShelf(doc, c.id, a.id)).toBe(false);
    expect(c.pose).toBeUndefined();
    expect(a.pose).toEqual({ shelf: slot });
    expect('error' in swapShelf(doc, c.id, b.id)).toBe(true); // c já não está na prateleira
    expect('error' in swapShelf(doc, b.id, a.id)).toBe(true); // a frente (a) está fora do lugar
  });
});
