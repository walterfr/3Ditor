import { describe, expect, it } from 'vitest';
import { garbled, pageText } from './pdf-text';

const item = (str: string, x: number, y: number, width: number) => ({ str, transform: [1, 0, 0, 1, x, y], width, height: 12, hasEOL: false, dir: 'ltr', fontName: 'f' });

describe('pageText', () => {
  it('recuo de primeira linha e linha anterior curta abrem parágrafo; linhas cheias continuam', () => {
    const t = pageText([
      item('Primeiro parágrafo começa recuado', 120, 700, 380),
      item('e continua na margem até o fim', 85, 686, 415),
      item('e termina curto.', 85, 672, 150),
      item('Segundo parágrafo sem recuo,', 85, 658, 415),
      item('depois de linha curta.', 85, 644, 415),
      item('Terceiro com recuo.', 120, 630, 380),
    ] as never);
    expect(t.split('\n\n')).toEqual([
      'Primeiro parágrafo começa recuado\ne continua na margem até o fim\ne termina curto.',
      'Segundo parágrafo sem recuo,\ndepois de linha curta.',
      'Terceiro com recuo.',
    ]);
  });
  it('salto vertical grande abre parágrafo', () => {
    expect(pageText([item('Título', 85, 700, 415), item('Corpo', 85, 650, 415)] as never)).toBe('Título\n\nCorpo');
  });
});

describe('garbled', () => {
  it('fonte com mapa quebrado (U+0000) vai para o OCR', () => {
    expect(garbled('o\0omem \0ist\0ria')).toBe(true);
    expect(garbled('o homem e a história')).toBe(false);
  });
});
