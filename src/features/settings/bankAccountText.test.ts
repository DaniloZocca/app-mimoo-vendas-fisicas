import { describe, expect, it } from 'vitest';
import { bankAccountErrorMessage, methodsLabel } from './bankAccountText';

describe('textos das contas', () => {
  it('formas na ordem recebida', () => {
    expect(methodsLabel(['pix_static', 'card_machine', 'other'])).toBe('Pix · Cartão · Outro');
  });

  it('todo erro tem frase', () => {
    for (const error of [
      'empty_name',
      'name_too_long',
      'duplicate_name',
      'no_methods',
      'not_found',
    ] as const) {
      expect(bankAccountErrorMessage(error)).toMatch(/\.$/);
    }
  });
});
