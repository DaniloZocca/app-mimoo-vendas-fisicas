// Bug do 1.5 (revisão do PR #17): soltar o dedo depois do toque longo que abriu a folha de variação
// gerava um click no fundo recém-montado e fechava a folha na hora.
import { describe, expect, it } from 'vitest';
import { createBackdropGuard } from './backdrop';

describe('createBackdropGuard', () => {
  it('click sem pointerdown no fundo (o de soltar o toque longo) não fecha', () => {
    const guard = createBackdropGuard();
    expect(guard.click()).toBe(false);
  });

  it('toque que começa e termina no fundo fecha; o seguinte precisa de novo pointerdown', () => {
    const guard = createBackdropGuard();
    guard.pointerDown();
    expect(guard.click()).toBe(true);
    expect(guard.click()).toBe(false);
  });
});
