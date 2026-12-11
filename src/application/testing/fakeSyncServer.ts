// Servidor de sync falso em memória (passo 2.3), seguindo o contrato docs/api/pos-sync.yaml: token
// por aparelho, push idempotente por `op_id`, 413 acima de 128 KB, `conflict` com base antiga,
// recusas configuráveis, pull em fila única com checkpoint opaco e sem eco dos eventos do próprio
// aparelho. Horário do servidor: um contador (nada de relógio de verdade, CLAUDE.md regra 5).
import type { JsonValue } from '../ports/Outbox';
import {
  SyncNetworkError,
  type SyncRequest,
  type SyncResponse,
  type SyncTransport,
} from '../ports/SyncTransport';

type Row = Record<string, JsonValue>;

interface FeedEntry {
  readonly table: string;
  readonly id: string;
  /** `null` = apagado. */
  readonly row: Row | null;
  /** Aparelho que gravou (eventos não voltam para ele). */
  readonly by: string | null;
  readonly event: boolean;
}

interface RecordState {
  row: Row;
  serverUpdatedAt: string;
  by: string | null;
}

const EVENT_TABLES = new Set([
  'sales',
  'sale_items',
  'payments',
  'payment_confirmations',
  'sale_voids',
  'cash_entries',
  'stock_movements',
]);

function text(value: JsonValue | undefined): string {
  return typeof value === 'string' ? value : JSON.stringify(value ?? null);
}

export const FAKE_TOKEN = 'T'.repeat(43);
export const FAKE_PAIRING_CODE = 'hT3k0bq9M1x2Yw7ZpQe4Rg';
const MAX_BODY_BYTES = 128 * 1024;

export interface Refusal {
  readonly reason: string;
  readonly retryable: boolean;
}

export class FakeSyncServer implements SyncTransport {
  readonly requests: SyncRequest[] = [];
  readonly processed = new Set<string>();
  readonly records = new Map<string, RecordState>();
  readonly events = new Map<string, Row>();
  readonly feed: FeedEntry[] = [];
  /** Aparelho pareado (`null` = nenhum). */
  deviceId: string | null = null;
  revoked = false;
  offline = false;
  /** Recusa forçada por operação (para testar retentável e definitiva). */
  refuse: (op: Readonly<Row>) => Refusal | null = () => null;
  /** Resposta forçada do próximo pedido a este caminho (uma vez). */
  readonly forced = new Map<string, SyncResponse>();
  /** Se definido, o pedido a este caminho espera a promessa antes de responder. */
  readonly gates = new Map<string, Promise<void>>();
  pageSize: number | null = null;
  private tick = 0;

  private now(): string {
    this.tick += 1;
    const ms = Date.UTC(2026, 11, 12, 18, 0, 0) + this.tick * 1000;
    return new Date(ms).toISOString();
  }

  private key(table: string, id: string): string {
    return `${table}/${id}`;
  }

  /** Grava um cadastro como se viesse do painel (outra origem). */
  panelWrite(table: string, row: Row): string {
    const id = text(row.id);
    const at = this.now();
    const current = this.records.get(this.key(table, id));
    const merged = { ...(current?.row ?? {}), ...row };
    this.records.set(this.key(table, id), { row: merged, serverUpdatedAt: at, by: null });
    this.feed.push({ table, id, row: merged, by: null, event: false });
    return at;
  }

  /** Apaga um cadastro pelo painel (o pull traz só o id em `deleted`). */
  panelDelete(table: string, id: string): void {
    const at = this.now();
    const current = this.records.get(this.key(table, id));
    if (current !== undefined) {
      this.records.set(this.key(table, id), { ...current, serverUpdatedAt: at, by: null });
    }
    this.feed.push({ table, id, row: null, by: null, event: false });
  }

  /** Evento de outro aparelho (Fase 3) que deve chegar no pull. */
  otherDeviceEvent(table: string, row: Row, by: string): void {
    this.events.set(this.key(table, text(row.id)), row);
    this.feed.push({ table, id: text(row.id), row, by, event: true });
  }

  versionOf(table: string, id: string): string | null {
    return this.records.get(this.key(table, id))?.serverUpdatedAt ?? null;
  }

  rowOf(table: string, id: string): Row | null {
    return this.records.get(this.key(table, id))?.row ?? null;
  }

  async request(req: SyncRequest): Promise<SyncResponse> {
    this.requests.push(req);
    const gate = this.gates.get(req.path);
    if (gate !== undefined) await gate;
    if (this.offline) throw new SyncNetworkError();
    const forced = this.forced.get(req.path);
    if (forced !== undefined) {
      this.forced.delete(req.path);
      return forced;
    }
    if (req.path === '/devices/pair') return this.pair(req);
    const auth = this.authorize(req);
    if (auth !== null) return auth;
    if (req.path === '/sync/push') return this.push(req);
    if (req.path === '/sync/pull') return this.pull(req);
    return { status: 404, data: { code: 'not_found', message: '' } };
  }

  private pair(req: SyncRequest): SyncResponse {
    const body = req.body as { code?: string; device?: { id?: string } } | undefined;
    if (body?.code !== FAKE_PAIRING_CODE) {
      return { status: 422, data: { code: 'pairing_code_invalid', message: '' } };
    }
    this.deviceId = String(body.device?.id);
    this.revoked = false;
    // O servidor cria a linha do aparelho no pareamento (cadastro, volta no pull).
    const row = { ...(body.device as Row), device_id: this.deviceId, deleted_at: null };
    const at = this.now();
    this.records.set(this.key('devices', this.deviceId), {
      row,
      serverUpdatedAt: at,
      by: this.deviceId,
    });
    this.feed.push({ table: 'devices', id: this.deviceId, row, by: this.deviceId, event: false });
    return {
      status: 201,
      data: { device_id: this.deviceId, token: FAKE_TOKEN, server_time: this.now() },
    };
  }

  private authorize(req: SyncRequest): SyncResponse | null {
    if (req.headers.Authorization !== `Bearer ${FAKE_TOKEN}` || this.deviceId === null) {
      return { status: 401, data: { code: 'device_token_invalid', message: '' } };
    }
    if (this.revoked) return { status: 401, data: { code: 'device_revoked', message: '' } };
    if (req.headers['X-Device-Id'] !== this.deviceId) {
      return { status: 403, data: { code: 'device_mismatch', message: '' } };
    }
    if (!req.headers['X-App-Version'] || !req.headers['X-Schema-Version']) {
      return { status: 400, data: { code: 'sync_headers_required', message: '' } };
    }
    return null;
  }

  private push(req: SyncRequest): SyncResponse {
    const size = new TextEncoder().encode(JSON.stringify(req.body)).length;
    if (size > MAX_BODY_BYTES) {
      return { status: 413, data: { code: 'payload_too_large', message: '' } };
    }
    const body = req.body as { ops: Row[] };
    const accepted: string[] = [];
    const duplicates: string[] = [];
    const rejected: { op_id: string; reason: string; retryable: boolean }[] = [];
    for (const op of body.ops) {
      const opId = text(op.op_id);
      if (this.processed.has(opId)) {
        duplicates.push(opId);
        continue;
      }
      const entity = text(op.entity);
      const entityId = text(op.entity_id);
      const refusal = this.refuse(op);
      if (refusal !== null) {
        rejected.push({ op_id: opId, reason: refusal.reason, retryable: refusal.retryable });
        continue;
      }
      const payload = op.payload as Row;
      if (EVENT_TABLES.has(entity)) {
        this.events.set(this.key(entity, entityId), payload);
        this.feed.push({
          table: entity,
          id: entityId,
          row: payload,
          by: this.deviceId,
          event: true,
        });
      } else {
        const current = this.records.get(this.key(entity, entityId));
        if (
          op.op !== 'insert' &&
          current !== undefined &&
          current.by !== this.deviceId &&
          op.base_server_updated_at !== current.serverUpdatedAt
        ) {
          rejected.push({ op_id: opId, reason: 'conflict', retryable: false });
          continue;
        }
        const merged = { ...(current?.row ?? {}), ...payload };
        const at = this.now();
        this.records.set(this.key(entity, entityId), {
          row: merged,
          serverUpdatedAt: at,
          by: this.deviceId,
        });
        this.feed.push({
          table: entity,
          id: entityId,
          row: merged,
          by: this.deviceId,
          event: false,
        });
      }
      this.processed.add(opId);
      accepted.push(opId);
    }
    return { status: 200, data: { accepted, duplicates, rejected, server_time: this.now() } };
  }

  private pull(req: SyncRequest): SyncResponse {
    const checkpoint = req.query?.checkpoint;
    if (checkpoint !== undefined && !/^cp-\d+$/.test(checkpoint)) {
      return { status: 422, data: { code: 'invalid_checkpoint', message: '' } };
    }
    const start = checkpoint === undefined ? 0 : Number(checkpoint.slice(3));
    const limit = this.pageSize ?? Number(req.query?.limit ?? '500');
    // Um cadastro aparece uma vez só, na posição da última gravação (como o servidor de verdade).
    const lastIndex = new Map<string, number>();
    this.feed.forEach((entry, index) => {
      if (!entry.event) lastIndex.set(this.key(entry.table, entry.id), index);
    });
    const changes: Record<string, { upserted: Row[]; deleted: string[] }> = {};
    let index = start;
    let taken = 0;
    for (; index < this.feed.length && taken < limit; index += 1) {
      const entry = this.feed[index];
      if (entry === undefined) break;
      if (entry.event && entry.by === this.deviceId) continue;
      if (!entry.event && lastIndex.get(this.key(entry.table, entry.id)) !== index) continue;
      taken += 1;
      const bucket = (changes[entry.table] ??= { upserted: [], deleted: [] });
      if (entry.row === null) {
        bucket.deleted.push(entry.id);
      } else if (entry.event) {
        bucket.upserted.push(entry.row);
      } else {
        const state = this.records.get(this.key(entry.table, entry.id));
        bucket.upserted.push({
          ...(state?.row ?? entry.row),
          server_updated_at: state?.serverUpdatedAt ?? null,
        });
      }
    }
    return {
      status: 200,
      data: {
        changes,
        checkpoint: `cp-${String(index)}`,
        has_more: index < this.feed.length,
        server_time: this.now(),
      },
    };
  }
}
