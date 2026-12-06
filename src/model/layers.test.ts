import { describe, expect, it } from 'vitest';
import { snapSize } from './layers';

describe('snapSize (ímã das 3 camadas)', () => {
  it('gruda na camada mais próxima dentro da faixa', () => {
    expect(snapSize(1.38)).toBe(1.4);
    expect(snapSize(1.05)).toBe(1);
    expect(snapSize(0.72)).toBe(0.7);
  });
  it('fora da faixa fica livre', () => {
    expect(snapSize(1.2)).toBe(1.2);
    expect(snapSize(0.5)).toBe(0.5);
  });
  it('Alt = livre', () => expect(snapSize(1.38, true)).toBe(1.38));
});
