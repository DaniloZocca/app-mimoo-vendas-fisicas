// Outbox que só grava (passo 1.2): entra e sai junto com a transação do caso de uso.
import { beforeEach, describe, expect, it } from 'vitest';
import { ManualClock, SequentialIdGen } from '@/application/testing/fakes';
import { openBetterSqliteDb } from '../db/betterSqliteDb';
import { migrate } from '../db/migrate';
import type { SqlConnection } from '../db/serialDb';
import { createSqlOutbox } from './sqlOutbox';

const DEVICE_ID = '01JE9999999999999999999999';

let db: SqlConnection;

beforeEach(async () => {
  db = openBetterSqliteDb();
  await migrate(db);
});

function outbox() {
  return createSqlOutbox({
    clock: new ManualClock('2026-12-03T12:00:00.000Z'),
    idGen: new SequentialIdGen(),
    deviceId: DEVICE_ID,
  });
}

describe('SqlOutbox', () => {
  it('grava a operação pendente com id, aparelho, data e payload em JSON', async () => {
    const box = outbox();
    await db.transaction((tx) =>
      box.enqueue(
        {
          entity: 'sales',
          entityId: '01JE0000000000000000000042',
          op: 'insert',
          payload: { short_code: 'V-A-0042', total_cents: 4500, items: [{ qty: 1 }] },
        },
        tx,
      ),
    );
    expect(await db.query('SELECT * FROM outbox')).toEqual([
      {
        id: '01JE0000000000000000000001',
        device_id: DEVICE_ID,
        entity: 'sales',
        entity_id: '01JE0000000000000000000042',
        op: 'insert',
        payload: '{"short_code":"V-A-0042","total_cents":4500,"items":[{"qty":1}]}',
        attempts: 0,
        last_error: null,
        sent_at: null,
        created_at: '2026-12-03T12:00:00.000Z',
        base_server_updated_at: null,
        rejected_at: null,
        rejected_reason: null,
      },
    ]);
  });

  it('update/delete de cadastro gravam a versão do servidor da hora da edição (v4, D-39)', async () => {
    const box = outbox();
    const filament = '01JE0000000000000000000077';
    await db.execute(
      'INSERT INTO sync_versions (entity, entity_id, server_updated_at) VALUES (?, ?, ?)',
      ['filaments', filament, '2026-12-10T12:00:00.000Z'],
    );
    await db.transaction(async (tx) => {
      await box.enqueue(
        { entity: 'filaments', entityId: filament, op: 'update', payload: { id: filament } },
        tx,
      );
      // Sem versão conhecida (nunca veio no pull): base nula.
      await box.enqueue(
        { entity: 'variants', entityId: filament, op: 'update', payload: { id: filament } },
        tx,
      );
      // Insert e evento não levam base.
      await box.enqueue(
        { entity: 'filaments', entityId: filament, op: 'insert', payload: { id: filament } },
        tx,
      );
      await box.enqueue(
        { entity: 'devices', entityId: filament, op: 'update', payload: { id: filament } },
        tx,
      );
    });
    // Mudar a versão depois não muda a base gravada.
    await db.execute('UPDATE sync_versions SET server_updated_at = ?', [
      '2026-12-11T00:00:00.000Z',
    ]);
    expect(
      await db.query('SELECT entity, op, base_server_updated_at FROM outbox ORDER BY id'),
    ).toEqual([
      { entity: 'filaments', op: 'update', base_server_updated_at: '2026-12-10T12:00:00.000Z' },
      { entity: 'variants', op: 'update', base_server_updated_at: null },
      { entity: 'filaments', op: 'insert', base_server_updated_at: null },
      { entity: 'devices', op: 'update', base_server_updated_at: null },
    ]);
  });

  it('se a transação falha, a operação some junto', async () => {
    const box = outbox();
    await expect(
      db.transaction(async (tx) => {
        await box.enqueue(
          { entity: 'sales', entityId: '01JE0000000000000000000042', op: 'insert', payload: {} },
          tx,
        );
        throw new Error('falhou depois do enqueue');
      }),
    ).rejects.toThrow('falhou depois do enqueue');
    expect(await db.query('SELECT id FROM outbox')).toEqual([]);
  });
});
