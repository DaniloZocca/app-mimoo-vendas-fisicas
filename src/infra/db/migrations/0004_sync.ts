// Migration v4 (passo 2.3, D-39): cliente de sync. IMUTÁVEL depois do merge (hash congelado em
// migrate.test.ts).
//
// - `sync_versions`: o `server_updated_at` de cada cadastro, como veio do último pull. É a base
//   (`base_server_updated_at`) do próximo update/delete desse registro.
// - `sync_deferred`: versão do servidor que o pull não aplicou porque o registro tinha operação
//   pendente no outbox (pedido do dono). Aplicada se o push for recusado (ex.: `conflict`) e
//   descartada se for aceito.
// - `outbox`: a base gravada na hora da edição e a recusa que não dá para repetir. O gatilho
//   append-only é recriado: além de sent_at, attempts e last_error, só rejected_at e
//   rejected_reason mudam (a base também fica travada).
// - O índice de pendentes deixa de fora as recusadas.
import type { Migration } from './types';

const sql = `
CREATE TABLE sync_versions (
  entity             TEXT NOT NULL,
  entity_id          TEXT NOT NULL,
  server_updated_at  TEXT NOT NULL,
  PRIMARY KEY (entity, entity_id)
) STRICT;

CREATE TABLE sync_deferred (
  entity             TEXT NOT NULL,
  entity_id          TEXT NOT NULL,
  row_json           TEXT CHECK (row_json IS NULL OR json_valid(row_json)),
  deleted_at         TEXT,
  server_updated_at  TEXT,
  PRIMARY KEY (entity, entity_id)
) STRICT;

ALTER TABLE outbox ADD COLUMN base_server_updated_at TEXT;

ALTER TABLE outbox ADD COLUMN rejected_at TEXT;

ALTER TABLE outbox ADD COLUMN rejected_reason TEXT;

DROP TRIGGER outbox_no_update;

CREATE TRIGGER outbox_no_update
BEFORE UPDATE OF id, device_id, entity, entity_id, op, payload, created_at, base_server_updated_at ON outbox
BEGIN SELECT RAISE(ABORT, 'append-only: no outbox só sent_at, attempts, last_error, rejected_at e rejected_reason mudam'); END;

DROP INDEX outbox_pending_idx;

CREATE INDEX outbox_pending_idx ON outbox (id) WHERE sent_at IS NULL AND rejected_at IS NULL;

CREATE INDEX outbox_entity_pending_idx ON outbox (entity, entity_id) WHERE sent_at IS NULL AND rejected_at IS NULL;
`;

export const migration0004: Migration = { version: 4, name: 'sync', sql };
