// Textos das contas bancárias em Ajustes (1.6, D-28).
import type { AccountMethod, BankAccountsResult } from '@/domain/bankAccount';

export const METHOD_NAME: Record<AccountMethod, string> = {
  pix_static: 'Pix',
  card_machine: 'Cartão',
  other: 'Outro',
};

export function methodsLabel(methods: readonly AccountMethod[]): string {
  return methods.map((m) => METHOD_NAME[m]).join(' · ');
}

export function bankAccountErrorMessage(
  error: Extract<BankAccountsResult, { ok: false }>['error'],
): string {
  switch (error) {
    case 'empty_name':
      return 'Escreva o nome da conta.';
    case 'name_too_long':
      return 'Nome comprido demais: use até 40 letras.';
    case 'duplicate_name':
      return 'Já existe uma conta com esse nome.';
    case 'no_methods':
      return 'Marque pelo menos uma forma: Pix, Cartão ou Outro.';
    case 'not_found':
      return 'Essa conta não existe mais. Volte e abra Ajustes de novo.';
  }
}
