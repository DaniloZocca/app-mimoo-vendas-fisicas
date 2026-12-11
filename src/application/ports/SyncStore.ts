// Porta das tabelas do sync no celular (passo 2.3, D-39): leitura e marcação do outbox, versões do
// servidor (`sync_versions`), versões adiadas (`sync_deferred`), checkpoint (`sync_state`) e a
// aplicação das linhas que vêm do pull. Os métodos recebem o `Db` (ou o `tx`) de quem chama.
import type { Db } from './Db';
import type { OutboxOperation } from './Outbox';

export interface PendingOp {
  readonly id: string;
  readonly entity: string;
  readonly entity_id: string;
  readonly op: OutboxOperation;
  /** JSON como foi gravado. */
  readonly payload: string;
  readonly created_at: string;
  readonly base_server_updated_at: string | null;
  readonly attempts: number;
}

/** Linha que veio do servidor (já validada com Zod): valores JSON simples. */
export type RemoteValue = string | number | boolean | null | readonly unknown[] | object;
export type RemoteRow = Readonly<Record<string, RemoteValue>>;

export interface DeferredVersion {
  /** `null` = o servidor apagou o registro (`deleted_at`). */
  readonly row: RemoteRow | null;
  readonly deletedAt: string | null;
  readonly serverUpdatedAt: string | null;
}

/** Operação que o site recusou de vez, ou que já passou de 10 tentativas (aparece no app). */
export interface SyncProblem {
  readonly opId: string;
  readonly entity: string;
  readonly entityId: string;
  readonly op: OutboxOperation;
  readonly reason: string;
  readonly attempts: number;
  /** `true` = recusa definitiva (não é mais enviada); `false` = continua sendo tentada. */
  readonly final: boolean;
  readonly createdAt: string;
}

export interface DeviceRecord {
  readonly id: string;
  readonly name: string;
  readonly letter: string;
  readonly role: string;
  readonly last_sale_seq: number;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface SyncStore {
  /** Pendentes (nem enviadas, nem recusadas) em ordem de criação, depois de `afterId`. */
  listPending(db: Db, afterId: string | null, limit: number): Promise<PendingOp[]>;
  countPending(db: Db): Promise<number>;
  markSent(db: Db, opId: string, sentAt: string): Promise<void>;
  /** Mais uma tentativa que não deu certo (volta no próximo envio). */
  markRetry(db: Db, opId: string, reason: string): Promise<void>;
  /** Recusa definitiva: para de ser enviada. */
  markRejected(db: Db, opId: string, reason: string, at: string): Promise<void>;
  /** O registro tem operação ainda pendente no outbox? */
  hasPending(db: Db, entity: string, entityId: string): Promise<boolean>;
  /** Recusadas de vez e pendentes com mais de `moreThanAttempts` tentativas. */
  listProblems(db: Db, moreThanAttempts: number): Promise<SyncProblem[]>;

  saveDeferred(db: Db, entity: string, entityId: string, version: DeferredVersion): Promise<void>;
  /** Lê e apaga a versão adiada do registro (ou `null`). */
  takeDeferred(db: Db, entity: string, entityId: string): Promise<DeferredVersion | null>;

  /** Insere ou atualiza o cadastro (só as colunas que a tabela local tem). */
  upsertRecord(db: Db, table: string, row: RemoteRow): Promise<void>;
  /** Insere o evento; se o id já existe, não faz nada (append-only). */
  insertEvent(db: Db, table: string, row: RemoteRow): Promise<void>;
  markDeleted(db: Db, table: string, id: string, deletedAt: string): Promise<void>;
  setVersion(db: Db, entity: string, entityId: string, serverUpdatedAt: string): Promise<void>;

  getCheckpoint(db: Db): Promise<string | null>;
  saveCheckpoint(db: Db, checkpoint: string | null, serverTimeOffsetMs: number): Promise<void>;
  /** Liga `defer_foreign_keys` na transação: o filho pode chegar antes do pai alterado. */
  deferForeignKeys(tx: Db): Promise<void>;

  deviceRecord(db: Db, id: string): Promise<DeviceRecord | null>;
  /**
   * Sobe o `last_sale_seq` deste aparelho até o maior entre os aparelhos com a mesma letra (celular
   * novo que substitui o antigo, 2.5). Nunca desce.
   */
  raiseSaleSeqToLetter(db: Db, id: string): Promise<void>;
  /** `created_at` da operação pendente mais recente (nem enviada, nem recusada), ou `null`. */
  lastPendingAt(db: Db): Promise<string | null>;
  /** `sync_state.last_backup_at` (RF19: o indicador mostra a data do último backup). */
  lastBackupAt(db: Db): Promise<string | null>;
}
