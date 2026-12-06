import { describe, expect, it } from 'vitest';
import { snapSize } from './layers';

describe('snapSize (ímã das 3 camadas)', () => {
  it('gruda na camada mais próxima dentro da faixa', () => {
    expect(snapSize(1.18)).toBe(1.2);
    expect(snapSize(1.05)).toBe(1);
    expect(snapSize(0.87)).toBe(0.85);
  });
  it('fora da faixa fica livre', () => {
    expect(snapSize(1.1)).toBe(1.1);
    expect(snapSize(0.5)).toBe(0.5);
  });
  it('Alt = livre', () => expect(snapSize(1.18, true)).toBe(1.18));
});
