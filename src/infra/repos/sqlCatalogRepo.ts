// `CatalogRepo` sobre as tabelas de catálogo e custos (passo 1.3). Só INSERT com parâmetros `?`;
// nomes de tabela e coluna são constantes deste arquivo, nunca vêm de fora.
import type {
  CatalogRepo,
  ComponentRow,
  CostSettingsRow,
  FilamentRow,
  MaterialRow,
  PriceRow,
  ProductRow,
  Stamped,
  Stored,
  VariantComponentRow,
  VariantRow,
} from '@/application/ports/CatalogRepo';
import type { Clock } from '@/application/ports/Clock';
import type { Db } from '@/application/ports/Db';
import { insertRow, type SqlValue } from './insertRow';

export interface SqlCatalogRepoDeps {
  readonly clock: Clock;
  /** Aparelho que cria os registros (`settings.device_id`). */
  readonly deviceId: string;
}

export function createSqlCatalogRepo({ clock, deviceId }: SqlCatalogRepoDeps): CatalogRepo {
  const stamp = (): Stamped => {
    const now = clock.nowIso();
    return { device_id: deviceId, created_at: now, updated_at: now };
  };

  /** Grava a linha carimbada; `toSql` converte o que não é escalar (listas viram JSON). */
  async function insert<Row extends object>(
    db: Db,
    table: string,
    row: Row,
    toSql: (stored: Stored<Row>) => Record<string, SqlValue>,
  ): Promise<Stored<Row>> {
    const stored: Stored<Row> = { ...row, ...stamp() };
    await insertRow(db, table, toSql(stored));
    return stored;
  }

  return {
    async countProducts(db: Db): Promise<number> {
      const rows = await db.query<{ n: number }>(
        'SELECT count(*) AS n FROM products WHERE deleted_at IS NULL',
      );
      return rows[0]?.n ?? 0;
    },
    insertMaterial: (db, row: MaterialRow) => insert(db, 'materials', row, (s) => ({ ...s })),
    insertFilament: (db, row: FilamentRow) => insert(db, 'filaments', row, (s) => ({ ...s })),
    insertComponent: (db, row: ComponentRow) => insert(db, 'components', row, (s) => ({ ...s })),
    insertCostSettings: (db, row: CostSettingsRow) =>
      insert(db, 'cost_settings', row, (s) => ({ ...s })),
    insertProduct: (db, row: ProductRow) =>
      insert(db, 'products', row, (s) => ({ ...s, tags: JSON.stringify(s.tags) })),
    insertVariant: (db, row: VariantRow) =>
      insert(db, 'variants', row, (s) => ({ ...s, swatch: JSON.stringify(s.swatch) })),
    insertVariantComponent: (db, row: VariantComponentRow) =>
      insert(db, 'variant_components', row, (s) => ({ ...s })),
    insertPrice: (db, row: PriceRow) => insert(db, 'price_list', row, (s) => ({ ...s })),
  };
}
