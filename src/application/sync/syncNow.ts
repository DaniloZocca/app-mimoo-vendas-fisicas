// Uma rodada de sync (CONTEXTO §11, passo 2.3, D-39): push do outbox em lotes e, se pedido e se o
// push foi até o fim, pull de todas as páginas aplicado numa transação só. Nada aqui está no caminho
// da venda: a rede roda fora de transação e cada marcação do outbox é uma transação curta, então uma
// venda feita durante o sync grava na hora e vai no próximo envio.
import type { Clock } from '../ports/Clock';
import type { Db } from '../ports/Db';
import type { JsonValue } from '../ports/Outbox';
import type { SettingsRepo } from '../ports/SettingsRepo';
import type { PendingOp, RemoteRow, SyncStore } from '../ports/SyncStore';
import { SyncNetworkError, type SyncResponse, type SyncTransport } from '../ports/SyncTransport';
import {
  errorCode,
  jsonBytes,
  MAX_BATCH_BYTES,
  MAX_BATCH_OPS,
  pullResponseSchema,
  pushResponseSchema,
  splitBatches,
  type PullResponse,
} from './protocol';
import { DEVICES_TABLE, isEventTable, isRecordTable, PULL_ORDER } from './tables';

export interface SyncDeps {
  readonly db: Db;
  readonly clock: Clock;
  readonly settings: SettingsRepo;
  readonly store: SyncStore;
  readonly transport: SyncTransport;
  readonly deviceId: string;
  readonly appVersion: string;
  readonly schemaVersion: number;
}

/** `full` = push e pull; `push` = só o push (voltar ao app com feira aberta, pedido do dono). */
export type SyncKind = 'full' | 'push';

export type SyncError =
  /** Sem token: o aparelho ainda não foi conectado ao site. */
  | 'not_paired'
  /** 401/403: token inválido, aparelho bloqueado ou de outro aparelho. Conectar de novo. */
  | 'unauthorized'
  /** Sem conexão ou tempo esgotado. */
  | 'network'
  /** 429: muitas chamadas. */
  | 'rate_limited'
  /** 5xx ou resposta fora do contrato. */
  | 'server'
  /** O site recusou o lote ou o pedido inteiro (4xx): erro do app, não adianta repetir já. */
  | 'request_refused'
  /** O pull não coube no banco local (ex.: restrição): nada foi aplicado. */
  | 'apply_failed';

export type SyncOutcome =
  | {
      readonly ok: true;
      readonly kind: SyncKind;
      /** Operações marcadas como enviadas (aceitas ou repetidas). */
      readonly sent: number;
      /** Recusas definitivas nesta rodada. */
      readonly rejected: number;
      /** Linhas recebidas no pull (0 se só push). */
      readonly pulled: number;
    }
  | {
      readonly ok: false;
      readonly kind: SyncKind;
      readonly error: SyncError;
      /** Vale tentar de novo sozinho (backoff)? */
      readonly transient: boolean;
      /** Código do site, se houver (`device_revoked`…). Nunca traz o token. */
      readonly code: string | null;
    };

/** Teto de páginas por pull (defesa contra um servidor que nunca diz `has_more: false`). */
const MAX_PULL_PAGES = 200;
const PULL_LIMIT = '500';

class SyncStop extends Error {
  readonly error: SyncError;
  readonly transient: boolean;
  readonly code: string | null;

  constructor(error: SyncError, transient: boolean, code: string | null) {
    super(error);
    this.name = 'SyncStop';
    this.error = error;
    this.transient = transient;
    this.code = code;
  }
}

type WireOp = Readonly<Record<string, JsonValue>>;

function authHeaders(deps: SyncDeps, token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    'X-Device-Id': deps.deviceId,
    'X-App-Version': deps.appVersion,
    'X-Schema-Version': String(deps.schemaVersion),
  };
}

/** Transforma a resposta HTTP sem sucesso em parada da rodada. */
async function failOn(deps: SyncDeps, res: SyncResponse): Promise<never> {
  const code = errorCode(res.data);
  if (res.status === 401 || res.status === 403) {
    // Para o sync automático até conectar de novo (o código, nunca o token).
    await deps.settings.set(deps.db, 'sync_auth_error', code ?? String(res.status));
    throw new SyncStop('unauthorized', false, code);
  }
  if (res.status === 429) throw new SyncStop('rate_limited', true, code);
  if (res.status >= 500) throw new SyncStop('server', true, code);
  throw new SyncStop('request_refused', false, code ?? String(res.status));
}

async function send(
  deps: SyncDeps,
  req: Parameters<SyncTransport['request']>[0],
): Promise<SyncResponse> {
  try {
    return await deps.transport.request(req);
  } catch (error) {
    if (error instanceof SyncNetworkError) throw new SyncStop('network', true, null);
    throw error;
  }
}

function toWire(op: PendingOp): WireOp {
  const wire: Record<string, JsonValue> = {
    op_id: op.id,
    entity: op.entity,
    entity_id: op.entity_id,
    op: op.op,
    created_at: op.created_at,
    payload: JSON.parse(op.payload) as JsonValue,
  };
  if (op.op !== 'insert' && isRecordTable(op.entity)) {
    wire.base_server_updated_at = op.base_server_updated_at;
  }
  return wire;
}

/** Aplica a versão do servidor que estava adiada, ou descarta (o push do aparelho foi aceito). */
async function resolveDeferred(
  deps: SyncDeps,
  tx: Db,
  op: PendingOp,
  accepted: boolean,
): Promise<void> {
  if (!isRecordTable(op.entity) && op.entity !== DEVICES_TABLE) return;
  if (await deps.store.hasPending(tx, op.entity, op.entity_id)) return;
  const deferred = await deps.store.takeDeferred(tx, op.entity, op.entity_id);
  // Aceito: o próximo pull traz a versão do servidor já com a edição do aparelho.
  if (deferred === null || accepted) return;
  // Recusado (ex.: conflict): vale a versão do servidor.
  if (deferred.row !== null) {
    await deps.store.upsertRecord(tx, op.entity, deferred.row);
  } else if (deferred.deletedAt !== null) {
    await deps.store.markDeleted(tx, op.entity, op.entity_id, deferred.deletedAt);
  }
  if (deferred.serverUpdatedAt !== null) {
    await deps.store.setVersion(tx, op.entity, op.entity_id, deferred.serverUpdatedAt);
  }
}

interface PushTally {
  sent: number;
  rejected: number;
}

async function pushBatch(
  deps: SyncDeps,
  token: string,
  ops: readonly PendingOp[],
  tally: PushTally,
): Promise<void> {
  const res = await send(deps, {
    method: 'POST',
    path: '/sync/push',
    headers: authHeaders(deps, token),
    body: { device_id: deps.deviceId, ops: ops.map(toWire) },
  });
  if (res.status === 413) {
    if (ops.length > 1) {
      const half = Math.ceil(ops.length / 2);
      await pushBatch(deps, token, ops.slice(0, half), tally);
      await pushBatch(deps, token, ops.slice(half), tally);
      return;
    }
    const [only] = ops;
    if (only !== undefined) {
      await deps.db.transaction(async (tx) => {
        await deps.store.markRejected(tx, only.id, 'payload_too_large', deps.clock.nowIso());
        await resolveDeferred(deps, tx, only, false);
      });
      tally.rejected += 1;
    }
    return;
  }
  if (res.status !== 200) await failOn(deps, res);
  const parsed = pushResponseSchema.safeParse(res.data);
  if (!parsed.success) throw new SyncStop('server', true, 'invalid_response');
  const body = parsed.data;
  const done = new Set([...body.accepted, ...body.duplicates]);
  const rejected = new Map(body.rejected.map((r) => [r.op_id, r]));
  const now = deps.clock.nowIso();
  await deps.db.transaction(async (tx) => {
    for (const op of ops) {
      const refusal = rejected.get(op.id);
      if (done.has(op.id)) {
        await deps.store.markSent(tx, op.id, now);
        await resolveDeferred(deps, tx, op, true);
        tally.sent += 1;
      } else if (refusal === undefined) {
        // O site não respondeu sobre esta operação: tenta de novo na próxima.
        await deps.store.markRetry(tx, op.id, 'no_answer');
      } else if (refusal.retryable) {
        await deps.store.markRetry(tx, op.id, refusal.reason);
      } else {
        await deps.store.markRejected(tx, op.id, refusal.reason, now);
        await resolveDeferred(deps, tx, op, false);
        tally.rejected += 1;
      }
    }
  });
}

async function push(deps: SyncDeps, token: string): Promise<PushTally> {
  const tally: PushTally = { sent: 0, rejected: 0 };
  const envelope = jsonBytes({ device_id: deps.deviceId, ops: [] });
  let afterId: string | null = null;
  for (;;) {
    const pending = await deps.store.listPending(deps.db, afterId, MAX_BATCH_OPS);
    const last = pending.at(-1);
    if (last === undefined) return tally;
    afterId = last.id;
    const sized = pending.map((op) => ({ op, bytes: jsonBytes(toWire(op)) }));
    const batches = splitBatches(sized, (s) => s.bytes, envelope, MAX_BATCH_OPS, MAX_BATCH_BYTES);
    for (const batch of batches) {
      await pushBatch(
        deps,
        token,
        batch.map((s) => s.op),
        tally,
      );
    }
  }
}

function idOf(row: RemoteRow): string {
  // O Zod já garantiu que o id é um ULID em texto.
  return typeof row.id === 'string' ? row.id : '';
}

function withoutServerFields(row: RemoteRow): RemoteRow {
  return Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'server_updated_at'));
}

/** Aplica uma página; cadastro com operação pendente fica adiado (pedido do dono). */
async function applyPage(
  deps: SyncDeps,
  tx: Db,
  page: PullResponse,
  ownLetter: string | null,
): Promise<number> {
  let rows = 0;
  for (const table of PULL_ORDER) {
    const change = page.changes[table];
    if (change === undefined) continue;
    const record = isRecordTable(table) || table === DEVICES_TABLE;
    for (const raw of change.upserted) {
      rows += 1;
      const id = idOf(raw);
      const serverUpdatedAt =
        typeof raw.server_updated_at === 'string' ? raw.server_updated_at : null;
      let row = withoutServerFields(raw);
      if (
        table === DEVICES_TABLE &&
        id !== deps.deviceId &&
        row.letter === ownLetter &&
        (row.deleted_at === undefined || row.deleted_at === null)
      ) {
        // Celular trocado (2.5): o antigo, com a mesma letra, foi bloqueado no painel (o site só manda
        // `revoked_at` para ele, não `deleted_at`). Aqui ele entra inativo: a letra é deste aparelho.
        row = { ...row, deleted_at: page.server_time };
      }
      if (isEventTable(table)) {
        await deps.store.insertEvent(tx, table, row);
        continue;
      }
      if (!record) continue;
      if (await deps.store.hasPending(tx, table, id)) {
        await deps.store.saveDeferred(tx, table, id, { row, deletedAt: null, serverUpdatedAt });
        continue;
      }
      await deps.store.upsertRecord(tx, table, row);
      if (serverUpdatedAt !== null) await deps.store.setVersion(tx, table, id, serverUpdatedAt);
    }
    if (!record) continue;
    for (const id of change.deleted) {
      rows += 1;
      if (await deps.store.hasPending(tx, table, id)) {
        await deps.store.saveDeferred(tx, table, id, {
          row: null,
          deletedAt: page.server_time,
          serverUpdatedAt: null,
        });
        continue;
      }
      await deps.store.markDeleted(tx, table, id, page.server_time);
    }
  }
  return rows;
}

async function pull(deps: SyncDeps, token: string): Promise<number> {
  let checkpoint = await deps.store.getCheckpoint(deps.db);
  const pages: PullResponse[] = [];
  let restarted = false;
  for (;;) {
    if (pages.length >= MAX_PULL_PAGES) throw new SyncStop('server', false, 'too_many_pages');
    const res = await send(deps, {
      method: 'GET',
      path: '/sync/pull',
      query: checkpoint === null ? { limit: PULL_LIMIT } : { checkpoint, limit: PULL_LIMIT },
      headers: authHeaders(deps, token),
    });
    if (res.status === 422 && errorCode(res.data) === 'invalid_checkpoint' && !restarted) {
      // Checkpoint que o site não reconhece: começa do zero (upsert é idempotente).
      restarted = true;
      checkpoint = null;
      pages.length = 0;
      continue;
    }
    if (res.status !== 200) await failOn(deps, res);
    const parsed = pullResponseSchema.safeParse(res.data);
    if (!parsed.success) throw new SyncStop('server', true, 'invalid_response');
    pages.push(parsed.data);
    checkpoint = parsed.data.checkpoint;
    if (!parsed.data.has_more) break;
  }
  const lastPage = pages.at(-1);
  if (lastPage === undefined) return 0;
  const offsetMs = Date.parse(lastPage.server_time) - Date.parse(deps.clock.nowIso());
  try {
    return await deps.db.transaction(async (tx) => {
      await deps.store.deferForeignKeys(tx);
      const own = await deps.store.deviceRecord(tx, deps.deviceId);
      let rows = 0;
      for (const page of pages) rows += await applyPage(deps, tx, page, own?.letter ?? null);
      // Celular que substitui outro com a mesma letra continua a sequência dele (2.5).
      await deps.store.raiseSaleSeqToLetter(tx, deps.deviceId);
      await deps.store.saveCheckpoint(tx, checkpoint, offsetMs);
      // Primeiro pull aplicado: o celular recém-conectado já pode vender (2.5, pedido do dono).
      await deps.settings.set(tx, 'sync_pulled_at', deps.clock.nowIso());
      return rows;
    });
  } catch (error) {
    if (error instanceof SyncStop) throw error;
    throw new SyncStop('apply_failed', false, error instanceof Error ? error.message : null);
  }
}

/** Uma rodada: push e (se `full` e o push foi até o fim) pull. Nunca lança por erro de rede. */
export async function syncNow(deps: SyncDeps, kind: SyncKind): Promise<SyncOutcome> {
  const token = await deps.settings.get(deps.db, 'sync_token');
  if (token === null || token === '') {
    return { ok: false, kind, error: 'not_paired', transient: false, code: null };
  }
  const authError = await deps.settings.get(deps.db, 'sync_auth_error');
  if (authError !== null && authError !== '') {
    return { ok: false, kind, error: 'unauthorized', transient: false, code: authError };
  }
  try {
    const tally = await push(deps, token);
    // Push que parou por rede ou erro lança antes daqui: o pull não roda (pedido do dono).
    const pulled = kind === 'full' ? await pull(deps, token) : 0;
    await deps.settings.set(deps.db, 'sync_last_ok_at', deps.clock.nowIso());
    return { ok: true, kind, sent: tally.sent, rejected: tally.rejected, pulled };
  } catch (error) {
    if (error instanceof SyncStop) {
      return {
        ok: false,
        kind,
        error: error.error,
        transient: error.transient,
        code: error.code,
      };
    }
    throw error;
  }
}
