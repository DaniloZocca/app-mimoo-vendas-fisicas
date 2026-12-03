// `CatalogRepo` sobre as tabelas de catálogo e custos (passo 1.3). Só INSERT com parâmetros `?`;
// nomes de tabela e coluna são constantes deste arquivo, nunca vêm de fora.
import type {
  BundleForSale,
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
  VariantForSale,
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
    async findVariantForSale(
      db: Db,
      variantId: string,
      at: string,
    ): Promise<VariantForSale | null> {
      const rows = await db.query<Omit<VariantForSale, 'components' | 'sale_price_cents'>>(
        'SELECT v.id, v.sku, v.weight_mg, v.print_seconds, v.assembly_minutes, ' +
          'f.price_per_kg_cents AS filament_price_per_kg_cents ' +
          'FROM variants v JOIN products p ON p.id = v.product_id ' +
          'LEFT JOIN filaments f ON f.id = v.filament_id ' +
          'WHERE v.id = ? AND v.active = 1 AND v.deleted_at IS NULL AND p.deleted_at IS NULL',
        [variantId],
      );
      const variant = rows[0];
      if (variant === undefined) return null;
      const prices = await db.query<{ sale_price_cents: number }>(
        'SELECT sale_price_cents FROM price_list WHERE variant_id = ? AND deleted_at IS NULL ' +
          'AND valid_from <= ? AND (valid_to IS NULL OR valid_to > ?) ' +
          'ORDER BY valid_from DESC, id DESC LIMIT 1',
        [variantId, at, at],
      );
      const components = await db.query<{ qty: number; unit_cost_micro: number }>(
        'SELECT vc.qty, c.unit_cost_micro FROM variant_components vc ' +
          'JOIN components c ON c.id = vc.component_id ' +
          'WHERE vc.variant_id = ? AND vc.deleted_at IS NULL AND c.deleted_at IS NULL ' +
          'ORDER BY vc.created_at, vc.id',
        [variantId],
      );
      return { ...variant, sale_price_cents: prices[0]?.sale_price_cents ?? null, components };
    },
    async findBundleForSale(db: Db, bundleId: string): Promise<BundleForSale | null> {
      const rows = await db.query<{ id: string; price_cents: number }>(
        'SELECT id, price_cents FROM bundles WHERE id = ? AND deleted_at IS NULL',
        [bundleId],
      );
      const bundle = rows[0];
      if (bundle === undefined) return null;
      const items = await db.query<{ variant_id: string; qty: number }>(
        'SELECT variant_id, qty FROM bundle_items WHERE bundle_id = ? AND deleted_at IS NULL ' +
          'ORDER BY created_at, id',
        [bundleId],
      );
      return { ...bundle, items };
    },
    async findCostSettings(db: Db, at: string): Promise<CostSettingsRow | null> {
      const rows = await db.query<CostSettingsRow>(
        'SELECT id, kwh_price_micro, printer_kwh_per_hour_milli, labor_per_hour_cents, ' +
          'default_margin_bp, valid_from FROM cost_settings ' +
          'WHERE deleted_at IS NULL AND valid_from <= ? ORDER BY valid_from DESC, id DESC LIMIT 1',
        [at],
      );
      return rows[0] ?? null;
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
