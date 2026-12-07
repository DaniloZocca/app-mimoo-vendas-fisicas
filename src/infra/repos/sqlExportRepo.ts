// `ExportRepo` (passo 1.11): leituras do CSV e do backup. Só SELECT, exceto a data do último backup
// em `sync_state` (linha única de controle, não é tabela de evento). O nome da tabela no backup não
// pode ser parâmetro `?`: só entra se veio do próprio `sqlite_master` e tem só letras, números e _.
import type { Db, SqlRow } from '@/application/ports/Db';
import type {
  ExportItemRow,
  ExportPaymentRow,
  ExportRepo,
  ExportSaleRow,
  ExportScope,
} from '@/application/ports/ExportRepo';

const SAFE_TABLE = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Vendas não estornadas do escopo (todas, ou só as da feira). */
function scopedSales(scope: ExportScope): { readonly where: string; readonly params: string[] } {
  const notVoided = 'NOT EXISTS (SELECT 1 FROM sale_voids sv WHERE sv.sale_id = s.id)';
  return scope === null
    ? { where: notVoided, params: [] }
    : { where: `${notVoided} AND s.event_id = ?`, params: [scope] };
}

export function createSqlExportRepo(): ExportRepo {
  async function listTables(db: Db): Promise<string[]> {
    const rows = await db.query<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' " +
        'ORDER BY name',
    );
    return rows.map((r) => r.name);
  }

  return {
    listSales: (db, scope) => {
      const { where, params } = scopedSales(scope);
      return db.query<ExportSaleRow>(
        'SELECT s.id, s.short_code, s.created_at, s.total_cents, e.name AS event_name ' +
          `FROM sales s LEFT JOIN events e ON e.id = s.event_id WHERE ${where} ` +
          'ORDER BY s.created_at, s.id',
        params,
      );
    },
    listItems: (db, scope) => {
      const { where, params } = scopedSales(scope);
      return db.query<ExportItemRow>(
        'SELECT i.sale_id, p.code AS product_code, p.name AS product_name, v.sku, v.color_label, ' +
          'v.size, i.qty, i.unit_price_cents_snapshot, i.discount_cents, ' +
          'i.unit_cost_micro_snapshot, i.bundle_id ' +
          'FROM sale_items i JOIN sales s ON s.id = i.sale_id ' +
          'JOIN variants v ON v.id = i.variant_id JOIN products p ON p.id = v.product_id ' +
          `WHERE ${where} ORDER BY i.created_at, i.id`,
        params,
      );
    },
    listPayments: (db, scope) => {
      const { where, params } = scopedSales(scope);
      return db.query<ExportPaymentRow>(
        'SELECT p.sale_id, p.method, p.card_type, p.amount_cents, p.bank_account, p.installments, ' +
          'p.status, (EXISTS (SELECT 1 FROM payment_confirmations c WHERE c.payment_id = p.id)) ' +
          'AS confirmed FROM payments p JOIN sales s ON s.id = p.sale_id ' +
          `WHERE ${where} ORDER BY p.created_at, p.id`,
        params,
      );
    },
    listTables,
    async dumpTable(db, table): Promise<SqlRow[]> {
      if (!SAFE_TABLE.test(table) || !(await listTables(db)).includes(table)) {
        throw new RangeError(`Tabela desconhecida: ${table}`);
      }
      return db.query(`SELECT * FROM "${table}" ORDER BY rowid`);
    },
    async schemaVersion(db) {
      const rows = await db.query<{ v: number | null }>(
        'SELECT max(version) AS v FROM schema_version',
      );
      return rows[0]?.v ?? 0;
    },
    async lastBackupAt(db) {
      const rows = await db.query<{ last_backup_at: string | null }>(
        'SELECT last_backup_at FROM sync_state WHERE id = 1',
      );
      return rows[0]?.last_backup_at ?? null;
    },
    async setLastBackupAt(db, iso) {
      await db.execute('UPDATE sync_state SET last_backup_at = ? WHERE id = 1', [iso]);
    },
  };
}
