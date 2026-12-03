// `Outbox` que só grava (passo 1.2): uma linha em `outbox` dentro do `tx` do caso de uso. O envio
// (push/pull) é da Fase 2, em src/infra/sync/.
import type { Clock } from '@/application/ports/Clock';
import type { Db } from '@/application/ports/Db';
import type { IdGen } from '@/application/ports/IdGen';
import type { Outbox, OutboxOp } from '@/application/ports/Outbox';

export interface SqlOutboxDeps {
  readonly clock: Clock;
  readonly idGen: IdGen;
  /** Aparelho que gerou a operação (`settings.device_id`). */
  readonly deviceId: string;
}

export function createSqlOutbox(deps: SqlOutboxDeps): Outbox {
  return {
    async enqueue(op: OutboxOp, tx: Db): Promise<void> {
      await tx.execute(
        'INSERT INTO outbox (id, device_id, entity, entity_id, op, payload, created_at) ' +
          'VALUES (?, ?, ?, ?, ?, ?, ?)',
        [
          deps.idGen.newId(),
          deps.deviceId,
          op.entity,
          op.entityId,
          op.op,
          JSON.stringify(op.payload),
          deps.clock.nowIso(),
        ],
      );
    },
  };
}
