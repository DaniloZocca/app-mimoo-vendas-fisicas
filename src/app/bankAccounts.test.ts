// Contas bancárias do pagamento (1.6, D-28) de ponta a ponta sobre settings, nos três adaptadores:
// cadastrar, renomear, desativar (nunca apagar) e lembrar a última conta usada em cada forma.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ManualClock, SequentialIdGen } from '@/application/testing/fakes';
import { adapters } from '@/infra/db/testing/adapters';
import { createServices, type AppServices } from './services';

describe.each(adapters)('contas bancárias: $name', ({ open }) => {
  let services: AppServices;

  beforeEach(async () => {
    services = await createServices(await open(), {
      clock: new ManualClock(),
      idGen: new SequentialIdGen(),
    });
  });

  afterEach(async () => {
    await services.close();
  });

  it('sem nada cadastrado: listas vazias', async () => {
    expect(await services.loadPaymentAccounts()).toEqual({ accounts: [], last: {} });
  });

  it('cadastra com id do IdGen, altera e desativa sem apagar', async () => {
    const added = await services.saveBankAccount({
      name: ' Nubank PJ ',
      methods: ['pix_static', 'card_machine'],
    });
    expect(added).toMatchObject({ ok: true });
    const { accounts } = await services.loadPaymentAccounts();
    expect(accounts).toEqual([
      {
        id: expect.stringMatching(/^01JE/) as string,
        name: 'Nubank PJ',
        methods: ['pix_static', 'card_machine'],
        active: true,
      },
    ]);
    const id = accounts[0]?.id ?? '';

    expect(
      await services.saveBankAccount({
        id,
        name: 'Nubank',
        methods: ['pix_static'],
        active: false,
      }),
    ).toMatchObject({ ok: true });
    expect((await services.loadPaymentAccounts()).accounts).toEqual([
      { id, name: 'Nubank', methods: ['pix_static'], active: false },
    ]);
  });

  it('recusa sem gravar (nome repetido)', async () => {
    await services.saveBankAccount({ name: 'Itaú PF', methods: ['pix_static'] });
    expect(await services.saveBankAccount({ name: 'itaú pf', methods: ['other'] })).toEqual({
      ok: false,
      error: 'duplicate_name',
    });
    expect((await services.loadPaymentAccounts()).accounts).toHaveLength(1);
  });

  it('última conta por forma fica salva e é mesclada', async () => {
    await services.rememberLastAccounts([]);
    expect((await services.loadPaymentAccounts()).last).toEqual({});
    await services.rememberLastAccounts([{ method: 'pix_static', accountId: 'A1' }]);
    await services.rememberLastAccounts([
      { method: 'card_machine', accountId: 'A2' },
      { method: 'pix_static', accountId: 'A3' },
    ]);
    expect((await services.loadPaymentAccounts()).last).toEqual({
      pix_static: 'A3',
      card_machine: 'A2',
    });
  });
});
