// `Outbox` que só grava (passo 1.2): uma linha em `outbox` dentro do `tx` do caso de uso. O envio
// (push/pull) fica em application/sync (2.3). Update/delete de cadastro guardam a versão do servidor
// que o aparelho conhecia na hora da edição (`sync_versions`, D-39): é a base do conflito no site.
import type { Clock } from '@/application/ports/Clock';
import type { Db } from '@/application/ports/Db';
import type { IdGen } from '@/application/ports/IdGen';
import type { Outbox, OutboxOp } from '@/application/ports/Outbox';
import { isRecordTable } from '@/application/sync/tables';

export interface SqlOutboxDeps {
  readonly clock: Clock;
  readonly idGen: IdGen;
  /** Aparelho que gerou a operação (`settings.device_id`). */
  readonly deviceId: string;
}

export function createSqlOutbox(deps: SqlOutboxDeps): Outbox {
  return {
    async enqueue(op: OutboxOp, tx: Db): Promise<void> {
      let base: string | null = null;
      if (op.op !== 'insert' && isRecordTable(op.entity)) {
        const rows = await tx.query<{ server_updated_at: string }>(
          'SELECT server_updated_at FROM sync_versions WHERE entity = ? AND entity_id = ?',
          [op.entity, op.entityId],
        );
        base = rows[0]?.server_updated_at ?? null;
      }
      await tx.execute(
        'INSERT INTO outbox (id, device_id, entity, entity_id, op, payload, created_at, ' +
          'base_server_updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [
          deps.idGen.newId(),
          deps.deviceId,
          op.entity,
          op.entityId,
          op.op,
          JSON.stringify(op.payload),
          deps.clock.nowIso(),
          base,
        ],
      );
    },
  };
}
