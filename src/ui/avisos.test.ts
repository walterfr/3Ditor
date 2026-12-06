import { describe, expect, it } from 'vitest';
import { forXR, noteMs } from './avisos';

describe('avisos 3D', () => {
  it('duração: 2 s + 40 ms por letra, máx. 6 s', () => {
    expect(noteMs('')).toBe(2000);
    expect(noteMs('Desfeito')).toBe(2320);
    expect(noteMs('x'.repeat(500))).toBe(6000);
  });
  it('Ctrl+Z vira B no Quest', () => {
    expect(forXR('Projeto "a.json" aberto. Ctrl+Z desfaz.')).toBe('Projeto "a.json" aberto. B desfaz.');
    expect(forXR('Nada para desfazer.')).toBe('Nada para desfazer.');
  });
});
