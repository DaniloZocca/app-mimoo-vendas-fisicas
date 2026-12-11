// Tabelas que o sync conhece (CONTEXTO §6 e §11, contrato docs/api/pos-sync.yaml). O pull só aplica
// o que está aqui: `settings`, `outbox` e `sync_*` nunca saem nem entram pelo sync.

/** Cadastro, na ordem das dependências (pai antes do filho). Update/delete levam a base. */
export const RECORD_TABLES = [
  'materials',
  'filaments',
  'components',
  'cost_settings',
  'products',
  'variants',
  'variant_components',
  'price_list',
  'bundles',
  'bundle_items',
  'events',
  'stock_locations',
] as const;

/** O próprio aparelho: o servidor cria no pareamento; o app só manda `last_sale_seq`. */
export const DEVICES_TABLE = 'devices';

/** Eventos (append-only): só insert, e só os de outros aparelhos voltam no pull. */
export const EVENT_TABLES = [
  'sales',
  'sale_items',
  'payments',
  'payment_confirmations',
  'sale_voids',
  'cash_entries',
  'stock_movements',
] as const;

/** Ordem em que uma página do pull é aplicada. */
export const PULL_ORDER: readonly string[] = [
  'materials',
  'filaments',
  'components',
  'cost_settings',
  'products',
  'variants',
  'variant_components',
  'price_list',
  'bundles',
  'bundle_items',
  'events',
  DEVICES_TABLE,
  'stock_locations',
  ...EVENT_TABLES,
];

export function isRecordTable(table: string): boolean {
  return (RECORD_TABLES as readonly string[]).includes(table);
}

export function isEventTable(table: string): boolean {
  return (EVENT_TABLES as readonly string[]).includes(table);
}
