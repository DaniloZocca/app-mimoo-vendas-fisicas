// Migration v3 (passo 1.8, D-30): feira. IMUTÁVEL depois do merge (hash congelado em migrate.test.ts).
//
// - Uma feira aberta por vez: índice único parcial sobre `status` só nas feiras abertas e não
//   apagadas. É **regra local do aparelho**: revisar na Fase 2/3, quando as feiras vierem do servidor,
//   para o índice não quebrar o sync (pedido do dono).
// - Fundo de troco da feira: `cash_entries.event_id` (opcional; a tabela continua append-only).
import type { Migration } from './types';

const sql = `
CREATE UNIQUE INDEX events_one_open_idx ON events (status) WHERE status = 'open' AND deleted_at IS NULL;

ALTER TABLE cash_entries ADD COLUMN event_id TEXT REFERENCES events (id);

CREATE INDEX cash_entries_event_idx ON cash_entries (event_id);
`;

export const migration0003: Migration = { version: 3, name: 'fair', sql };
