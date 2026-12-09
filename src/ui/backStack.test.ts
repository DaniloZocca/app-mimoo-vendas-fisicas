// Ordem do Voltar do Android: folha antes de subtela, a mais recente antes da antiga, e nada
// registrado devolve false (o App decide).
import { describe, expect, it } from 'vitest';
import { createBackStack } from './backStack';

describe('backStack', () => {
  it('sem tratador, ninguém trata', () => {
    expect(createBackStack().handle()).toBe(false);
  });

  it('folha ganha da subtela mesmo registrada antes', () => {
    const stack = createBackStack();
    const calls: string[] = [];
    stack.push('sheet', () => calls.push('folha'));
    stack.push('screen', () => calls.push('tela'));
    expect(stack.handle()).toBe(true);
    expect(calls).toEqual(['folha']);
  });

  it('na mesma camada, a mais recente', () => {
    const stack = createBackStack();
    const calls: string[] = [];
    stack.push('screen', () => calls.push('a'));
    stack.push('screen', () => calls.push('b'));
    stack.handle();
    expect(calls).toEqual(['b']);
  });

  it('tirar o tratador devolve a vez ao anterior', () => {
    const stack = createBackStack();
    const calls: string[] = [];
    stack.push('screen', () => calls.push('tela'));
    const remove = stack.push('sheet', () => calls.push('folha'));
    remove();
    remove();
    stack.handle();
    expect(calls).toEqual(['tela']);
  });
});
