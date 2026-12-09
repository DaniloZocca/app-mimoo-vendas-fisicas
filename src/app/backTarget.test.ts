// Voltar do Android sem folha nem subtela tratando (ensaio de 2026-12-09): abas voltam para Vender e
// só Vender sai do app.
import { describe, expect, it } from 'vitest';
import { backTarget } from './App.tsx';

describe('backTarget', () => {
  it('em Vender sai do app', () => {
    expect(backTarget('', false)).toBe('leave');
    expect(backTarget('#/', false)).toBe('leave');
  });

  it('nas outras telas volta para Vender', () => {
    for (const hash of ['#/feira', '#/feira/01J0', '#/estoque', '#/ajustes', '#/vendas']) {
      expect(backTarget(hash, false)).toEqual({ go: '' });
    }
  });
});
