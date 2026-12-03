// Contas bancárias do pagamento (passo 1.6, D-28): id estável, ativa/inativa, nunca apagadas.
import { describe, expect, it } from 'vitest';
import {
  accountsFor,
  addBankAccount,
  defaultAccountId,
  parseBankAccounts,
  parseLastAccounts,
  rememberLastAccount,
  serializeBankAccounts,
  updateBankAccount,
  type BankAccount,
} from './bankAccount';

const NUBANK: BankAccount = {
  id: 'A1',
  name: 'Nubank PJ',
  methods: ['pix_static', 'card_machine'],
  active: true,
};
const ITAU: BankAccount = { id: 'A2', name: 'Itaú PF', methods: ['pix_static'], active: true };
const ANTIGA: BankAccount = { id: 'A3', name: 'Inter', methods: ['pix_static'], active: false };

describe('parseBankAccounts', () => {
  it('sem valor salvo: lista vazia', () => {
    expect(parseBankAccounts(null)).toEqual([]);
  });

  it('volta o que serializeBankAccounts gravou', () => {
    expect(parseBankAccounts(serializeBankAccounts([NUBANK, ANTIGA]))).toEqual([NUBANK, ANTIGA]);
  });

  it('JSON quebrado ou que não é lista: vazia (vender nunca trava por configuração)', () => {
    expect(parseBankAccounts('{')).toEqual([]);
    expect(parseBankAccounts('{"a":1}')).toEqual([]);
  });

  it('descarta entradas inválidas e formas desconhecidas', () => {
    const raw = JSON.stringify([
      null,
      'x',
      { id: 'B1', name: 'Sem formas', methods: 'pix_static', active: true },
      { id: 1, name: 'Id número', methods: [], active: true },
      { id: 'B2', name: 7, methods: [], active: true },
      { id: 'B3', name: 'Ativa texto', methods: [], active: 'sim' },
      {
        id: 'B4',
        name: 'Boa',
        methods: ['pix_static', 'cash', 'card_machine', 'pix_static'],
        active: true,
      },
    ]);
    expect(parseBankAccounts(raw)).toEqual([
      { id: 'B4', name: 'Boa', methods: ['pix_static', 'card_machine'], active: true },
    ]);
  });
});

describe('addBankAccount', () => {
  it('acrescenta ativa, com o nome sem espaços nas pontas e formas sem repetição', () => {
    expect(
      addBankAccount([NUBANK], {
        id: 'A9',
        name: '  Caixa  ',
        methods: ['other', 'pix_static', 'other'],
      }),
    ).toEqual({
      ok: true,
      accounts: [
        NUBANK,
        { id: 'A9', name: 'Caixa', methods: ['pix_static', 'other'], active: true },
      ],
    });
  });

  it('recusa nome vazio, comprido, repetido (sem diferenciar maiúsculas) e sem forma', () => {
    const base = { id: 'A9', methods: ['pix_static'] as const };
    expect(addBankAccount([], { ...base, name: '   ' })).toEqual({
      ok: false,
      error: 'empty_name',
    });
    expect(addBankAccount([], { ...base, name: 'x'.repeat(41) })).toEqual({
      ok: false,
      error: 'name_too_long',
    });
    expect(addBankAccount([], { ...base, name: 'x'.repeat(40) })).toMatchObject({ ok: true });
    expect(addBankAccount([ANTIGA], { ...base, name: ' INTER ' })).toEqual({
      ok: false,
      error: 'duplicate_name',
    });
    expect(addBankAccount([], { id: 'A9', name: 'Caixa', methods: [] })).toEqual({
      ok: false,
      error: 'no_methods',
    });
  });

  it('id repetido é erro de programação', () => {
    expect(() => addBankAccount([NUBANK], { id: 'A1', name: 'Outra', methods: ['other'] })).toThrow(
      RangeError,
    );
  });
});

describe('updateBankAccount', () => {
  it('troca nome, formas e ativa sem mudar o id nem a ordem', () => {
    expect(
      updateBankAccount([NUBANK, ITAU], 'A1', {
        name: 'Nubank',
        methods: ['card_machine'],
        active: false,
      }),
    ).toEqual({
      ok: true,
      accounts: [{ id: 'A1', name: 'Nubank', methods: ['card_machine'], active: false }, ITAU],
    });
  });

  it('pode manter o próprio nome; recusa o nome de outra conta', () => {
    expect(updateBankAccount([NUBANK, ITAU], 'A1', { ...NUBANK, name: 'nubank pj' })).toMatchObject(
      { ok: true },
    );
    expect(updateBankAccount([NUBANK, ITAU], 'A1', { ...NUBANK, name: 'Itaú PF' })).toEqual({
      ok: false,
      error: 'duplicate_name',
    });
  });

  it('conta que não existe', () => {
    expect(updateBankAccount([NUBANK], 'ZZ', NUBANK)).toEqual({ ok: false, error: 'not_found' });
  });

  it('as mesmas validações do cadastro', () => {
    expect(updateBankAccount([NUBANK], 'A1', { ...NUBANK, name: '' })).toEqual({
      ok: false,
      error: 'empty_name',
    });
    expect(updateBankAccount([NUBANK], 'A1', { ...NUBANK, methods: [] })).toEqual({
      ok: false,
      error: 'no_methods',
    });
  });
});

describe('accountsFor e defaultAccountId', () => {
  const list = [NUBANK, ITAU, ANTIGA];

  it('só as ativas que valem para a forma', () => {
    expect(accountsFor(list, 'pix_static')).toEqual([NUBANK, ITAU]);
    expect(accountsFor(list, 'card_machine')).toEqual([NUBANK]);
    expect(accountsFor(list, 'other')).toEqual([]);
    expect(accountsFor(list, 'cash')).toEqual([]);
  });

  it('pré-marca a última usada, se ainda vale para a forma', () => {
    expect(defaultAccountId(list, 'pix_static', 'A2')).toBe('A2');
  });

  it('última desativada ou de outra forma: a única ativa, senão nenhuma', () => {
    expect(defaultAccountId(list, 'card_machine', 'A3')).toBe('A1');
    expect(defaultAccountId(list, 'card_machine', null)).toBe('A1');
    expect(defaultAccountId(list, 'pix_static', 'A3')).toBeNull();
    expect(defaultAccountId(list, 'other', null)).toBeNull();
  });
});

describe('última conta por forma', () => {
  it('lê o mapa salvo e ignora lixo', () => {
    expect(parseLastAccounts(null)).toEqual({});
    expect(parseLastAccounts('[')).toEqual({});
    expect(parseLastAccounts('[1]')).toEqual({});
    expect(parseLastAccounts('"x"')).toEqual({});
    expect(
      parseLastAccounts(
        JSON.stringify({ pix_static: 'A2', card_machine: 3, cash: 'A1', other: 'A9' }),
      ),
    ).toEqual({ pix_static: 'A2', other: 'A9' });
  });

  it('rememberLastAccount troca só a forma usada', () => {
    expect(rememberLastAccount({ pix_static: 'A2' }, 'card_machine', 'A1')).toEqual({
      pix_static: 'A2',
      card_machine: 'A1',
    });
    expect(rememberLastAccount({ pix_static: 'A2' }, 'pix_static', 'A1')).toEqual({
      pix_static: 'A1',
    });
  });
});
