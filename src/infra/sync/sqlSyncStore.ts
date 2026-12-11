// `SyncStore` sobre o SQLite do celular (passo 2.3, D-39). Tabela e colunas nunca são parâmetro `?`:
// a tabela só entra se estiver na lista do sync e as colunas só se o próprio SQLite disser que a
// tabela local as tem (`pragma_table_info`), com nome simples. Valores sempre por parâmetro.
import type { Db, SqlValue } from '@/application/ports/Db';
import type { OutboxOperation } from '@/application/ports/Outbox';
import type {
  DeferredVersion,
  DeviceRecord,
  PendingOp,
  RemoteRow,
  RemoteValue,
  SyncProblem,
  SyncStore,
} from '@/application/ports/SyncStore';
import { DEVICES_TABLE, isEventTable, isRecordTable } from '@/application/sync/tables';

const IDENTIFIER = /^[a-z_][a-z0-9_]*$/;
const PENDING = 'sent_at IS NULL AND rejected_at IS NULL';

function checkTable(table: string, kind: 'record' | 'event'): void {
  const ok =
    kind === 'event' ? isEventTable(table) : isRecordTable(table) || table === DEVICES_TABLE;
  if (!ok || !IDENTIFIER.test(table)) {
    throw new RangeError(`Tabela fora do sync: ${table}`);
  }
}

/** Valor do servidor → valor do SQLite (booleano vira 0/1; lista ou objeto vira JSON). */
function toSql(value: RemoteValue): SqlValue {
  if (value === null || typeof value === 'string' || typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  return JSON.stringify(value);
}

interface ProblemRow {
  readonly id: string;
  readonly entity: string;
  readonly entity_id: string;
  readonly op: OutboxOperation;
  readonly reason: string | null;
  readonly attempts: number;
  readonly rejected_at: string | null;
  readonly created_at: string;
}

interface DeferredRow {
  readonly row_json: string | null;
  readonly deleted_at: string | null;
  readonly server_updated_at: string | null;
}

export function createSqlSyncStore(): SyncStore {
  const columnsCache = new Map<string, readonly string[]>();

  async function columnsOf(db: Db, table: string): Promise<readonly string[]> {
    const cached = columnsCache.get(table);
    if (cached !== undefined) return cached;
    const rows = await db.query<{ name: string }>('SELECT name FROM pragma_table_info(?)', [table]);
    const names = rows.map((r) => r.name).filter((name) => IDENTIFIER.test(name));
    columnsCache.set(table, names);
    return names;
  }

  /** Colunas da linha que a tabela local tem, com os valores já convertidos. */
  async function localRow(
    db: Db,
    table: string,
    row: RemoteRow,
  ): Promise<{ readonly columns: string[]; readonly values: SqlValue[] }> {
    const known = await columnsOf(db, table);
    const columns = known.filter((name) => Object.hasOwn(row, name));
    const values = columns.map((name) => toSql(row[name] ?? null));
    if (!columns.includes('id')) throw new RangeError(`Linha sem id em ${table}`);
    return { columns, values };
  }

  return {
    listPending(db, afterId, limit) {
      return db.query<PendingOp>(
        'SELECT id, entity, entity_id, op, payload, created_at, base_server_updated_at, attempts ' +
          `FROM outbox WHERE ${PENDING} AND id > ? ORDER BY id LIMIT ?`,
        [afterId ?? '', limit],
      );
    },
    async countPending(db) {
      const rows = await db.query<{ n: number }>(
        `SELECT count(*) AS n FROM outbox WHERE ${PENDING}`,
      );
      return rows[0]?.n ?? 0;
    },
    async markSent(db, opId, sentAt) {
      await db.execute('UPDATE outbox SET sent_at = ? WHERE id = ?', [sentAt, opId]);
    },
    async markRetry(db, opId, reason) {
      await db.execute('UPDATE outbox SET attempts = attempts + 1, last_error = ? WHERE id = ?', [
        reason,
        opId,
      ]);
    },
    async markRejected(db, opId, reason, at) {
      await db.execute(
        'UPDATE outbox SET attempts = attempts + 1, last_error = ?, rejected_at = ?, ' +
          'rejected_reason = ? WHERE id = ?',
        [reason, at, reason, opId],
      );
    },
    async hasPending(db, entity, entityId) {
      const rows = await db.query(
        `SELECT 1 FROM outbox WHERE entity = ? AND entity_id = ? AND ${PENDING} LIMIT 1`,
        [entity, entityId],
      );
      return rows.length > 0;
    },
    async listProblems(db, moreThanAttempts): Promise<SyncProblem[]> {
      const rows = await db.query<ProblemRow>(
        'SELECT id, entity, entity_id, op, coalesce(rejected_reason, last_error) AS reason, ' +
          'attempts, rejected_at, created_at FROM outbox ' +
          'WHERE rejected_at IS NOT NULL OR (sent_at IS NULL AND attempts > ?) ORDER BY id',
        [moreThanAttempts],
      );
      return rows.map((r) => ({
        opId: r.id,
        entity: r.entity,
        entityId: r.entity_id,
        op: r.op,
        reason: r.reason ?? 'unknown',
        attempts: r.attempts,
        final: r.rejected_at !== null,
        createdAt: r.created_at,
      }));
    },

    async saveDeferred(db, entity, entityId, version) {
      await db.execute(
        'INSERT INTO sync_deferred (entity, entity_id, row_json, deleted_at, server_updated_at) ' +
          'VALUES (?, ?, ?, ?, ?) ON CONFLICT (entity, entity_id) DO UPDATE SET ' +
          'row_json = excluded.row_json, deleted_at = excluded.deleted_at, ' +
          'server_updated_at = excluded.server_updated_at',
        [
          entity,
          entityId,
          version.row === null ? null : JSON.stringify(version.row),
          version.deletedAt,
          version.serverUpdatedAt,
        ],
      );
    },
    async takeDeferred(db, entity, entityId): Promise<DeferredVersion | null> {
      const rows = await db.query<DeferredRow>(
        'SELECT row_json, deleted_at, server_updated_at FROM sync_deferred ' +
          'WHERE entity = ? AND entity_id = ?',
        [entity, entityId],
      );
      const row = rows[0];
      if (row === undefined) return null;
      await db.execute('DELETE FROM sync_deferred WHERE entity = ? AND entity_id = ?', [
        entity,
        entityId,
      ]);
      return {
        row: row.row_json === null ? null : (JSON.parse(row.row_json) as RemoteRow),
        deletedAt: row.deleted_at,
        serverUpdatedAt: row.server_updated_at,
      };
    },

    async upsertRecord(db, table, row) {
      checkTable(table, 'record');
      const { columns, values } = await localRow(db, table, row);
      const updates = columns
        .filter((name) => name !== 'id')
        .map((name) =>
          // O número da última venda nunca volta para trás (o maior vence, como no servidor).
          table === DEVICES_TABLE && name === 'last_sale_seq'
            ? 'last_sale_seq = max(last_sale_seq, excluded.last_sale_seq)'
            : `${name} = excluded.${name}`,
        );
      const conflict = updates.length > 0 ? `DO UPDATE SET ${updates.join(', ')}` : 'DO NOTHING';
      await db.execute(
        `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')}) ` +
          `ON CONFLICT (id) ${conflict}`,
        values,
      );
    },
    async insertEvent(db, table, row) {
      checkTable(table, 'event');
      const { columns, values } = await localRow(db, table, row);
      await db.execute(
        `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')}) ` +
          'ON CONFLICT DO NOTHING',
        values,
      );
    },
    async markDeleted(db, table, id, deletedAt) {
      checkTable(table, 'record');
      await db.execute(`UPDATE ${table} SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL`, [
        deletedAt,
        id,
      ]);
    },
    async setVersion(db, entity, entityId, serverUpdatedAt) {
      await db.execute(
        'INSERT INTO sync_versions (entity, entity_id, server_updated_at) VALUES (?, ?, ?) ' +
          'ON CONFLICT (entity, entity_id) DO UPDATE SET server_updated_at = excluded.server_updated_at',
        [entity, entityId, serverUpdatedAt],
      );
    },

    async getCheckpoint(db) {
      const rows = await db.query<{ checkpoint: string | null }>(
        'SELECT checkpoint FROM sync_state WHERE id = 1',
      );
      return rows[0]?.checkpoint ?? null;
    },
    async saveCheckpoint(db, checkpoint, serverTimeOffsetMs) {
      await db.execute(
        'UPDATE sync_state SET checkpoint = ?, server_time_offset_ms = ? WHERE id = 1',
        [checkpoint, serverTimeOffsetMs],
      );
    },
    async deferForeignKeys(tx) {
      await tx.execute('PRAGMA defer_foreign_keys = ON');
    },

    async deviceRecord(db, id): Promise<DeviceRecord | null> {
      const rows = await db.query<DeviceRecord>(
        'SELECT id, name, letter, role, last_sale_seq, created_at, updated_at FROM devices ' +
          'WHERE id = ?',
        [id],
      );
      return rows[0] ?? null;
    },
    async raiseSaleSeqToLetter(db, id) {
      await db.execute(
        'UPDATE devices SET last_sale_seq = (SELECT max(d.last_sale_seq) FROM devices d ' +
          'WHERE d.letter = devices.letter) WHERE id = ?',
        [id],
      );
    },
    async lastPendingAt(db) {
      const rows = await db.query<{ at: string | null }>(
        `SELECT max(created_at) AS at FROM outbox WHERE ${PENDING}`,
      );
      return rows[0]?.at ?? null;
    },
    async lastBackupAt(db) {
      const rows = await db.query<{ last_backup_at: string | null }>(
        'SELECT last_backup_at FROM sync_state WHERE id = 1',
      );
      return rows[0]?.last_backup_at ?? null;
    },
  };
}
