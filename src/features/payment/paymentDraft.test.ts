// Folha Cobrar (1.6): teclado em centavos, notas de atalho, rascunho de cada forma e o que vai
// para o registerSale (D-24: o app só registra; conta gravada pelo nome da hora, D-28).
import { describe, expect, it } from 'vitest';
import type { BankAccount } from '@/domain/bankAccount';
import { cents } from '@/domain/money';
import {
  cashShortcuts,
  changeOf,
  newPart,
  partProblem,
  pressKey,
  remainingCents,
  toPaymentCommand,
  usedAccounts,
  type PartDraft,
} from './paymentDraft';

const NUBANK: BankAccount = {
  id: 'A1',
  name: 'Nubank PJ',
  methods: ['pix_static', 'card_machine'],
  active: true,
};
const ITAU: BankAccount = { id: 'A2', name: 'Itaú PF', methods: ['pix_static'], active: true };
const ACCOUNTS = [NUBANK, ITAU];

describe('pressKey (teclado estilo maquininha)', () => {
  it('cada dígito entra à direita: 5, 0, 0, 0 → R$ 50,00', () => {
    let value = cents(0);
    for (const key of ['5', '0', '0', '0'] as const) value = pressKey(value, key);
    expect(value).toBe(5000);
  });

  it('⌫ tira o último dígito; Limpar zera', () => {
    expect(pressKey(cents(5432), 'back')).toBe(543);
    expect(pressKey(cents(7), 'back')).toBe(0);
    expect(pressKey(cents(5432), 'clear')).toBe(0);
  });

  it('zero à esquerda não conta e o valor para em R$ 99.999,99', () => {
    expect(pressKey(cents(0), '0')).toBe(0);
    expect(pressKey(cents(9_999_999), '9')).toBe(9_999_999);
    expect(pressKey(cents(999_999), '1')).toBe(9_999_991);
  });
});

describe('cashShortcuts', () => {
  it('só as notas acima do valor', () => {
    expect(cashShortcuts(cents(1500))).toEqual([2000, 5000, 10000, 20000]);
    expect(cashShortcuts(cents(1000))).toEqual([2000, 5000, 10000, 20000]);
    expect(cashShortcuts(cents(999))).toEqual([1000, 2000, 5000, 10000, 20000]);
    expect(cashShortcuts(cents(20000))).toEqual([]);
  });
});

describe('newPart', () => {
  it('dinheiro começa no valor exato, sem conta', () => {
    expect(newPart('cash', cents(1500), ACCOUNTS, {})).toEqual({
      method: 'cash',
      amount: 1500,
      received: null,
      cardType: null,
      installments: 1,
      nsu: '',
      accountId: null,
    });
  });

  it('Pix e cartão pré-marcam a conta (última usada ou a única)', () => {
    expect(newPart('pix_static', cents(1500), ACCOUNTS, { pix_static: 'A2' }).accountId).toBe('A2');
    expect(newPart('pix_static', cents(1500), ACCOUNTS, {}).accountId).toBeNull();
    expect(newPart('card_machine', cents(1500), ACCOUNTS, {}).accountId).toBe('A1');
    expect(newPart('other', cents(1500), ACCOUNTS, {}).accountId).toBeNull();
  });

  it('cartão começa sem débito/crédito escolhido', () => {
    expect(newPart('card_machine', cents(1500), ACCOUNTS, {}).cardType).toBeNull();
  });
});

function part(change: Partial<PartDraft>): PartDraft {
  return { ...newPart('cash', cents(1500), ACCOUNTS, {}), ...change };
}

describe('partProblem', () => {
  it('dinheiro exato ou com recebido ≥ valor está pronto', () => {
    expect(partProblem(part({}), ACCOUNTS)).toBeNull();
    expect(partProblem(part({ received: cents(2000) }), ACCOUNTS)).toBeNull();
    expect(partProblem(part({ received: cents(1000) }), ACCOUNTS)).toBe('received_short');
  });

  it('valor zero não é parte', () => {
    expect(partProblem(part({ amount: cents(0) }), ACCOUNTS)).toBe('zero_amount');
  });

  it('cartão exige débito ou crédito', () => {
    const card = part({ method: 'card_machine', accountId: 'A1' });
    expect(partProblem(card, ACCOUNTS)).toBe('choose_card_type');
    expect(partProblem({ ...card, cardType: 'debit' }, ACCOUNTS)).toBeNull();
  });

  it('conta obrigatória quando há conta cadastrada para a forma', () => {
    const pix = part({ method: 'pix_static' });
    expect(partProblem(pix, ACCOUNTS)).toBe('choose_account');
    expect(partProblem({ ...pix, accountId: 'A2' }, ACCOUNTS)).toBeNull();
    // Conta que não vale para a forma (ou foi desativada) não conta como escolhida.
    expect(partProblem({ ...pix, accountId: 'ZZ' }, ACCOUNTS)).toBe('choose_account');
    // Sem conta cadastrada para a forma: segue sem conta.
    expect(partProblem(part({ method: 'other' }), ACCOUNTS)).toBeNull();
    expect(partProblem(pix, [])).toBeNull();
  });
});

describe('changeOf e remainingCents', () => {
  it('troco = recebido − valor; exato = 0; fora do dinheiro = 0', () => {
    expect(changeOf(part({ received: cents(2000) }))).toBe(500);
    expect(changeOf(part({}))).toBe(0);
    expect(changeOf(part({ received: cents(1000) }))).toBe(0);
    expect(changeOf(part({ method: 'pix_static', received: cents(2000) }))).toBe(0);
  });

  it('falta = total − partes (nunca negativo)', () => {
    expect(remainingCents(cents(9000), [])).toBe(9000);
    expect(remainingCents(cents(9000), [part({ amount: cents(4000) })])).toBe(5000);
    expect(remainingCents(cents(9000), [part({ amount: cents(9500) })])).toBe(0);
  });
});

describe('toPaymentCommand', () => {
  it('dinheiro exato: sem recebido', () => {
    expect(toPaymentCommand(part({}), ACCOUNTS)).toEqual({ method: 'cash', amountCents: 1500 });
  });

  it('dinheiro com troco', () => {
    expect(toPaymentCommand(part({ received: cents(5000) }), ACCOUNTS)).toEqual({
      method: 'cash',
      amountCents: 1500,
      receivedCents: 5000,
    });
  });

  it('Pix grava o nome da conta como está agora', () => {
    expect(toPaymentCommand(part({ method: 'pix_static', accountId: 'A2' }), ACCOUNTS)).toEqual({
      method: 'pix_static',
      amountCents: 1500,
      bankAccount: 'Itaú PF',
    });
  });

  it('débito: sem parcelas; NSU só com algo escrito', () => {
    expect(
      toPaymentCommand(
        part({
          method: 'card_machine',
          accountId: 'A1',
          cardType: 'debit',
          installments: 3,
          nsu: '  ',
        }),
        ACCOUNTS,
      ),
    ).toEqual({
      method: 'card_machine',
      amountCents: 1500,
      cardType: 'debit',
      bankAccount: 'Nubank PJ',
    });
  });

  it('crédito: parcelas e NSU', () => {
    expect(
      toPaymentCommand(
        part({
          method: 'card_machine',
          accountId: 'A1',
          cardType: 'credit',
          installments: 3,
          nsu: ' 123456 ',
        }),
        ACCOUNTS,
      ),
    ).toEqual({
      method: 'card_machine',
      amountCents: 1500,
      cardType: 'credit',
      installments: 3,
      externalRef: '123456',
      bankAccount: 'Nubank PJ',
    });
  });

  it('outro sem conta', () => {
    expect(toPaymentCommand(part({ method: 'other' }), ACCOUNTS)).toEqual({
      method: 'other',
      amountCents: 1500,
    });
  });

  it('conta que não vale para a forma não é gravada', () => {
    expect(toPaymentCommand(part({ method: 'other', accountId: 'A2' }), ACCOUNTS)).toEqual({
      method: 'other',
      amountCents: 1500,
    });
  });
});

describe('usedAccounts', () => {
  it('as contas válidas usadas (para ficarem pré-marcadas)', () => {
    expect(
      usedAccounts(
        [
          part({}),
          part({ method: 'pix_static', accountId: 'A2' }),
          part({ method: 'card_machine', accountId: 'A1', cardType: 'debit' }),
          part({ method: 'other', accountId: 'A2' }),
          part({ method: 'pix_static', accountId: null }),
        ],
        ACCOUNTS,
      ),
    ).toEqual([
      { method: 'pix_static', accountId: 'A2' },
      { method: 'card_machine', accountId: 'A1' },
    ]);
  });
});
