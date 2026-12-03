// Migration v1: o modelo de dados do CONTEXTO §6. IMUTÁVEL depois do merge: qualquer mudança vira
// uma migration nova (o hash congelado em migrate.test.ts quebra se este texto mudar).
//
// Convenções: tabelas STRICT (D-21: dependem do SQLite moderno embutido no plugin, SQLCipher 4.17);
// id = ULID (TEXT 26) gerado no aparelho; datas ISO-8601 UTC com ms vindas do Clock; dinheiro em
// INTEGER com sufixo _cents/_micro; JSON em TEXT; device_id = aparelho que criou o registro.
// Tabelas de evento são append-only: gatilhos bloqueiam UPDATE e DELETE (no outbox, só
// sent_at/attempts/last_error mudam).
import type { Migration } from './types';

const sql = `
-- Catálogo e custos ------------------------------------------------------------------------------

CREATE TABLE materials (
  id          TEXT PRIMARY KEY CHECK (length(id) = 26),
  device_id   TEXT NOT NULL,
  name        TEXT NOT NULL CHECK (length(trim(name)) > 0),
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  deleted_at  TEXT
) STRICT;
CREATE UNIQUE INDEX materials_name_uq ON materials (name) WHERE deleted_at IS NULL;

CREATE TABLE filaments (
  id                  TEXT PRIMARY KEY CHECK (length(id) = 26),
  device_id           TEXT NOT NULL,
  material_id         TEXT NOT NULL REFERENCES materials (id),
  brand               TEXT NOT NULL,
  color               TEXT NOT NULL,
  price_per_kg_cents  INTEGER NOT NULL CHECK (price_per_kg_cents >= 0),
  active              INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL,
  deleted_at          TEXT
) STRICT;
CREATE INDEX filaments_material_idx ON filaments (material_id);

CREATE TABLE components (
  id               TEXT PRIMARY KEY CHECK (length(id) = 26),
  device_id        TEXT NOT NULL,
  name             TEXT NOT NULL CHECK (length(trim(name)) > 0),
  kind             TEXT NOT NULL CHECK (kind IN ('part', 'packaging')),
  unit_cost_micro  INTEGER NOT NULL CHECK (unit_cost_micro >= 0),
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL,
  deleted_at       TEXT
) STRICT;

CREATE TABLE products (
  id          TEXT PRIMARY KEY CHECK (length(id) = 26),
  device_id   TEXT NOT NULL,
  code        TEXT NOT NULL CHECK (length(trim(code)) > 0),
  name        TEXT NOT NULL CHECK (length(trim(name)) > 0),
  short_name  TEXT NOT NULL CHECK (length(trim(short_name)) > 0 AND length(short_name) <= 22),
  category    TEXT NOT NULL,
  tags        TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tags) AND json_type(tags) = 'array'),
  photo_path  TEXT,
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'archived')),
  sort_order  INTEGER NOT NULL DEFAULT 0,
  note        TEXT,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  deleted_at  TEXT
) STRICT;
CREATE UNIQUE INDEX products_code_uq ON products (code) WHERE deleted_at IS NULL;

CREATE TABLE variants (
  id                TEXT PRIMARY KEY CHECK (length(id) = 26),
  device_id         TEXT NOT NULL,
  product_id        TEXT NOT NULL REFERENCES products (id),
  sku               TEXT NOT NULL CHECK (length(trim(sku)) > 0),
  size              TEXT CHECK (size IN ('P', 'M', 'G')),
  color_label       TEXT,
  swatch            TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(swatch) AND json_type(swatch) = 'array'),
  filament_id       TEXT REFERENCES filaments (id),
  weight_mg         INTEGER NOT NULL DEFAULT 0 CHECK (weight_mg >= 0),
  print_seconds     INTEGER NOT NULL DEFAULT 0 CHECK (print_seconds >= 0),
  assembly_minutes  INTEGER NOT NULL DEFAULT 0 CHECK (assembly_minutes >= 0),
  packaging_id      TEXT REFERENCES components (id),
  barcode           TEXT,
  active            INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  deleted_at        TEXT
) STRICT;
CREATE UNIQUE INDEX variants_sku_uq ON variants (sku) WHERE deleted_at IS NULL;
CREATE INDEX variants_product_idx ON variants (product_id);

CREATE TABLE variant_components (
  id            TEXT PRIMARY KEY CHECK (length(id) = 26),
  device_id     TEXT NOT NULL,
  variant_id    TEXT NOT NULL REFERENCES variants (id),
  component_id  TEXT NOT NULL REFERENCES components (id),
  qty           INTEGER NOT NULL CHECK (qty > 0),
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  deleted_at    TEXT
) STRICT;
CREATE UNIQUE INDEX variant_components_uq
  ON variant_components (variant_id, component_id) WHERE deleted_at IS NULL;

CREATE TABLE cost_settings (
  id                          TEXT PRIMARY KEY CHECK (length(id) = 26),
  device_id                   TEXT NOT NULL,
  kwh_price_micro             INTEGER NOT NULL CHECK (kwh_price_micro >= 0),
  printer_kwh_per_hour_milli  INTEGER NOT NULL CHECK (printer_kwh_per_hour_milli >= 0),
  labor_per_hour_cents        INTEGER NOT NULL CHECK (labor_per_hour_cents >= 0),
  default_margin_bp           INTEGER NOT NULL CHECK (default_margin_bp >= 0),
  valid_from                  TEXT NOT NULL,
  created_at                  TEXT NOT NULL,
  updated_at                  TEXT NOT NULL,
  deleted_at                  TEXT
) STRICT;
CREATE INDEX cost_settings_valid_from_idx ON cost_settings (valid_from);

CREATE TABLE price_list (
  id                TEXT PRIMARY KEY CHECK (length(id) = 26),
  device_id         TEXT NOT NULL,
  variant_id        TEXT NOT NULL REFERENCES variants (id),
  sale_price_cents  INTEGER NOT NULL CHECK (sale_price_cents >= 0),
  valid_from        TEXT NOT NULL,
  valid_to          TEXT CHECK (valid_to IS NULL OR valid_to > valid_from),
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  deleted_at        TEXT
) STRICT;
CREATE INDEX price_list_variant_idx ON price_list (variant_id, valid_from);

-- Feiras, aparelhos e locais de estoque ----------------------------------------------------------

CREATE TABLE events (
  id                 TEXT PRIMARY KEY CHECK (length(id) = 26),
  device_id          TEXT NOT NULL,
  name               TEXT NOT NULL CHECK (length(trim(name)) > 0),
  venue              TEXT,
  city               TEXT,
  starts_on          TEXT NOT NULL,
  ends_on            TEXT NOT NULL CHECK (ends_on >= starts_on),
  booth_cost_cents   INTEGER NOT NULL DEFAULT 0 CHECK (booth_cost_cents >= 0),
  travel_cost_cents  INTEGER NOT NULL DEFAULT 0 CHECK (travel_cost_cents >= 0),
  status             TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'open', 'closed')),
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  deleted_at         TEXT
) STRICT;

CREATE TABLE devices (
  id             TEXT PRIMARY KEY CHECK (length(id) = 26),
  device_id      TEXT NOT NULL,
  name           TEXT NOT NULL CHECK (length(trim(name)) > 0),
  letter         TEXT NOT NULL CHECK (length(letter) = 1 AND letter BETWEEN 'A' AND 'Z'),
  role           TEXT NOT NULL CHECK (role IN ('owner', 'helper')),
  last_sale_seq  INTEGER NOT NULL DEFAULT 0 CHECK (last_sale_seq >= 0),
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  deleted_at     TEXT
) STRICT;
CREATE UNIQUE INDEX devices_letter_uq ON devices (letter) WHERE deleted_at IS NULL;

-- holder_device_id: o aparelho que guarda o estoque de um local do tipo 'device' (Fase 3).
CREATE TABLE stock_locations (
  id                TEXT PRIMARY KEY CHECK (length(id) = 26),
  device_id         TEXT NOT NULL,
  type              TEXT NOT NULL CHECK (type IN ('warehouse', 'event', 'device')),
  name              TEXT NOT NULL CHECK (length(trim(name)) > 0),
  event_id          TEXT REFERENCES events (id),
  holder_device_id  TEXT REFERENCES devices (id),
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  deleted_at        TEXT,
  CHECK ((type = 'event') = (event_id IS NOT NULL)),
  CHECK ((type = 'device') = (holder_device_id IS NOT NULL))
) STRICT;

-- Kits -------------------------------------------------------------------------------------------

CREATE TABLE bundles (
  id           TEXT PRIMARY KEY CHECK (length(id) = 26),
  device_id    TEXT NOT NULL,
  name         TEXT NOT NULL CHECK (length(trim(name)) > 0),
  price_cents  INTEGER NOT NULL CHECK (price_cents >= 0),
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  deleted_at   TEXT
) STRICT;

CREATE TABLE bundle_items (
  id          TEXT PRIMARY KEY CHECK (length(id) = 26),
  device_id   TEXT NOT NULL,
  bundle_id   TEXT NOT NULL REFERENCES bundles (id),
  variant_id  TEXT NOT NULL REFERENCES variants (id),
  qty         INTEGER NOT NULL CHECK (qty > 0),
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  deleted_at  TEXT
) STRICT;
CREATE UNIQUE INDEX bundle_items_uq ON bundle_items (bundle_id, variant_id) WHERE deleted_at IS NULL;

-- Vendas (eventos, append-only) ------------------------------------------------------------------

CREATE TABLE sales (
  id               TEXT PRIMARY KEY CHECK (length(id) = 26),
  device_id        TEXT NOT NULL,
  short_code       TEXT NOT NULL UNIQUE CHECK (short_code GLOB 'V-[A-Z]-[0-9][0-9][0-9][0-9]*'),
  event_id         TEXT REFERENCES events (id),
  customer_origin  TEXT,
  subtotal_cents   INTEGER NOT NULL CHECK (subtotal_cents >= 0),
  discount_cents   INTEGER NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  total_cents      INTEGER NOT NULL CHECK (total_cents >= 0),
  discount_reason  TEXT,
  created_at       TEXT NOT NULL,
  CHECK (total_cents = subtotal_cents - discount_cents)
) STRICT;
CREATE INDEX sales_event_idx ON sales (event_id, created_at);
CREATE INDEX sales_created_idx ON sales (created_at);

CREATE TABLE sale_items (
  id                         TEXT PRIMARY KEY CHECK (length(id) = 26),
  device_id                  TEXT NOT NULL,
  sale_id                    TEXT NOT NULL REFERENCES sales (id),
  variant_id                 TEXT NOT NULL REFERENCES variants (id),
  bundle_id                  TEXT REFERENCES bundles (id),
  qty                        INTEGER NOT NULL CHECK (qty > 0),
  unit_price_cents_snapshot  INTEGER NOT NULL CHECK (unit_price_cents_snapshot >= 0),
  unit_cost_micro_snapshot   INTEGER NOT NULL CHECK (unit_cost_micro_snapshot >= 0),
  discount_cents             INTEGER NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  created_at                 TEXT NOT NULL
) STRICT;
CREATE INDEX sale_items_sale_idx ON sale_items (sale_id);
CREATE INDEX sale_items_variant_idx ON sale_items (variant_id);

CREATE TABLE payments (
  id              TEXT PRIMARY KEY CHECK (length(id) = 26),
  device_id       TEXT NOT NULL,
  sale_id         TEXT NOT NULL REFERENCES sales (id),
  method          TEXT NOT NULL CHECK (method IN ('cash', 'pix_static', 'card_machine', 'other')),
  amount_cents    INTEGER NOT NULL CHECK (amount_cents > 0),
  received_cents  INTEGER,
  change_cents    INTEGER,
  bank_account    TEXT,
  card_brand      TEXT,
  installments    INTEGER CHECK (installments IS NULL OR installments >= 1),
  external_ref    TEXT,
  status          TEXT NOT NULL CHECK (status IN ('confirmed', 'pending_confirmation')),
  created_at      TEXT NOT NULL,
  CHECK (
    (method = 'cash' AND received_cents IS NOT NULL AND change_cents IS NOT NULL
      AND received_cents >= amount_cents AND change_cents = received_cents - amount_cents)
    OR (method <> 'cash' AND received_cents IS NULL AND change_cents IS NULL)
  )
) STRICT;
CREATE INDEX payments_sale_idx ON payments (sale_id);

CREATE TABLE payment_confirmations (
  id          TEXT PRIMARY KEY CHECK (length(id) = 26),
  device_id   TEXT NOT NULL,
  payment_id  TEXT NOT NULL UNIQUE REFERENCES payments (id),
  note        TEXT,
  created_at  TEXT NOT NULL
) STRICT;

CREATE TABLE sale_voids (
  id          TEXT PRIMARY KEY CHECK (length(id) = 26),
  device_id   TEXT NOT NULL,
  sale_id     TEXT NOT NULL UNIQUE REFERENCES sales (id),
  reason      TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  created_at  TEXT NOT NULL
) STRICT;

CREATE TABLE cash_entries (
  id            TEXT PRIMARY KEY CHECK (length(id) = 26),
  device_id     TEXT NOT NULL,
  type          TEXT NOT NULL CHECK (length(trim(type)) > 0),
  amount_cents  INTEGER NOT NULL,
  bank_account  TEXT,
  note          TEXT,
  created_at    TEXT NOT NULL
) STRICT;

-- Estoque (livro-razão append-only) --------------------------------------------------------------

CREATE TABLE stock_movements (
  id           TEXT PRIMARY KEY CHECK (length(id) = 26),
  device_id    TEXT NOT NULL,
  variant_id   TEXT NOT NULL REFERENCES variants (id),
  location_id  TEXT NOT NULL REFERENCES stock_locations (id),
  qty          INTEGER NOT NULL CHECK (qty <> 0),
  type         TEXT NOT NULL CHECK (type IN (
                 'production_in', 'allocate_out', 'allocate_in', 'sale', 'sale_void',
                 'adjust', 'return_out', 'return_in', 'loss')),
  ref_type     TEXT,
  ref_id       TEXT,
  reason       TEXT,
  created_at   TEXT NOT NULL,
  CHECK (type NOT IN ('adjust', 'loss') OR length(trim(coalesce(reason, ''))) > 0)
) STRICT;
CREATE INDEX stock_movements_balance_idx ON stock_movements (variant_id, location_id);
CREATE INDEX stock_movements_location_idx ON stock_movements (location_id);
CREATE INDEX stock_movements_ref_idx ON stock_movements (ref_type, ref_id);

-- Configuração e sync ----------------------------------------------------------------------------

CREATE TABLE settings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,
  updated_at  TEXT NOT NULL
) STRICT;

CREATE TABLE outbox (
  id          TEXT PRIMARY KEY CHECK (length(id) = 26),
  device_id   TEXT NOT NULL,
  entity      TEXT NOT NULL,
  entity_id   TEXT NOT NULL,
  op          TEXT NOT NULL CHECK (op IN ('insert', 'update', 'delete')),
  payload     TEXT NOT NULL CHECK (json_valid(payload)),
  attempts    INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_error  TEXT,
  sent_at     TEXT,
  created_at  TEXT NOT NULL
) STRICT;
CREATE INDEX outbox_pending_idx ON outbox (id) WHERE sent_at IS NULL;

CREATE TABLE sync_state (
  id                     INTEGER PRIMARY KEY CHECK (id = 1),
  checkpoint             TEXT,
  server_time_offset_ms  INTEGER,
  last_backup_at         TEXT
) STRICT;
INSERT INTO sync_state (id) VALUES (1);

-- Append-only: estorno e ajuste são registros novos (CLAUDE.md, regra 3) -------------------------

CREATE TRIGGER sales_no_update BEFORE UPDATE ON sales
BEGIN SELECT RAISE(ABORT, 'append-only: sales não aceita UPDATE'); END;
CREATE TRIGGER sales_no_delete BEFORE DELETE ON sales
BEGIN SELECT RAISE(ABORT, 'append-only: sales não aceita DELETE'); END;

CREATE TRIGGER sale_items_no_update BEFORE UPDATE ON sale_items
BEGIN SELECT RAISE(ABORT, 'append-only: sale_items não aceita UPDATE'); END;
CREATE TRIGGER sale_items_no_delete BEFORE DELETE ON sale_items
BEGIN SELECT RAISE(ABORT, 'append-only: sale_items não aceita DELETE'); END;

CREATE TRIGGER payments_no_update BEFORE UPDATE ON payments
BEGIN SELECT RAISE(ABORT, 'append-only: payments não aceita UPDATE'); END;
CREATE TRIGGER payments_no_delete BEFORE DELETE ON payments
BEGIN SELECT RAISE(ABORT, 'append-only: payments não aceita DELETE'); END;

CREATE TRIGGER payment_confirmations_no_update BEFORE UPDATE ON payment_confirmations
BEGIN SELECT RAISE(ABORT, 'append-only: payment_confirmations não aceita UPDATE'); END;
CREATE TRIGGER payment_confirmations_no_delete BEFORE DELETE ON payment_confirmations
BEGIN SELECT RAISE(ABORT, 'append-only: payment_confirmations não aceita DELETE'); END;

CREATE TRIGGER sale_voids_no_update BEFORE UPDATE ON sale_voids
BEGIN SELECT RAISE(ABORT, 'append-only: sale_voids não aceita UPDATE'); END;
CREATE TRIGGER sale_voids_no_delete BEFORE DELETE ON sale_voids
BEGIN SELECT RAISE(ABORT, 'append-only: sale_voids não aceita DELETE'); END;

CREATE TRIGGER cash_entries_no_update BEFORE UPDATE ON cash_entries
BEGIN SELECT RAISE(ABORT, 'append-only: cash_entries não aceita UPDATE'); END;
CREATE TRIGGER cash_entries_no_delete BEFORE DELETE ON cash_entries
BEGIN SELECT RAISE(ABORT, 'append-only: cash_entries não aceita DELETE'); END;

CREATE TRIGGER stock_movements_no_update BEFORE UPDATE ON stock_movements
BEGIN SELECT RAISE(ABORT, 'append-only: stock_movements não aceita UPDATE'); END;
CREATE TRIGGER stock_movements_no_delete BEFORE DELETE ON stock_movements
BEGIN SELECT RAISE(ABORT, 'append-only: stock_movements não aceita DELETE'); END;

CREATE TRIGGER outbox_no_update
BEFORE UPDATE OF id, device_id, entity, entity_id, op, payload, created_at ON outbox
BEGIN SELECT RAISE(ABORT, 'append-only: no outbox só sent_at, attempts e last_error mudam'); END;
CREATE TRIGGER outbox_no_delete BEFORE DELETE ON outbox
BEGIN SELECT RAISE(ABORT, 'append-only: outbox não aceita DELETE'); END;
`;

export const migration0001: Migration = { version: 1, name: 'initial', sql };
