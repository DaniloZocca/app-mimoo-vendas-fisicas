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
      },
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
