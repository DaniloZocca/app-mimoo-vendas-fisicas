// `CatalogRepo` sobre as tabelas de catálogo e custos (passo 1.3). INSERT com parâmetros `?`; nomes
// de tabela e coluna são constantes deste arquivo, nunca vêm de fora. Os únicos UPDATE (1.10) são
// em cadastro (variante e filamento), nunca em tabela de evento.
import type {
  BundleForSale,
  CatalogRepo,
  ComponentRow,
  CostSettingsRow,
  FilamentListRow,
  FilamentRow,
  MaterialRow,
  PriceRow,
  PricingVariantRow,
  ProductRow,
  SellableVariantRow,
  Stamped,
  Stored,
  VariantComponentCostRow,
  VariantComponentRow,
  VariantCostUpdate,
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

/** `swatch` é JSON validado pelo CHECK do banco; aqui só ficam os textos (cores CSS). */
function parseSwatch(json: string): string[] {
  const value: unknown = JSON.parse(json);
  return Array.isArray(value) ? value.filter((c): c is string => typeof c === 'string') : [];
}

const FILAMENT_SELECT =
  'SELECT f.id, m.name AS material_name, f.brand, f.color, f.price_per_kg_cents, f.active ' +
  'FROM filaments f JOIN materials m ON m.id = f.material_id';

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
    async listSellableVariants(db: Db, at: string): Promise<SellableVariantRow[]> {
      const rows = await db.query<Omit<SellableVariantRow, 'swatch'> & { swatch: string }>(
        'SELECT p.id AS product_id, p.code, p.name, p.short_name, p.category, p.sort_order, ' +
          'p.photo_path, v.id AS variant_id, v.sku, v.size, v.color_label, v.swatch, ' +
          '(SELECT pl.sale_price_cents FROM price_list pl WHERE pl.variant_id = v.id ' +
          'AND pl.deleted_at IS NULL AND pl.valid_from <= ? ' +
          'AND (pl.valid_to IS NULL OR pl.valid_to > ?) ' +
          'ORDER BY pl.valid_from DESC, pl.id DESC LIMIT 1) AS sale_price_cents ' +
          'FROM variants v JOIN products p ON p.id = v.product_id ' +
          "WHERE p.status = 'active' AND p.deleted_at IS NULL " +
          'AND v.active = 1 AND v.deleted_at IS NULL ' +
          'ORDER BY p.sort_order, p.name, p.id, v.sku',
        [at, at],
      );
      return rows.map((r) => ({ ...r, swatch: parseSwatch(r.swatch) }));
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
    async listPricingVariants(db: Db, at: string): Promise<PricingVariantRow[]> {
      const rows = await db.query<Omit<PricingVariantRow, 'swatch'> & { swatch: string }>(
        'SELECT p.id AS product_id, p.code, p.name, p.category, p.sort_order, ' +
          'v.id AS variant_id, v.sku, v.size, v.color_label, v.swatch, v.filament_id, ' +
          'f.price_per_kg_cents AS filament_price_per_kg_cents, ' +
          'v.weight_mg, v.print_seconds, v.assembly_minutes, ' +
          '(SELECT pl.sale_price_cents FROM price_list pl WHERE pl.variant_id = v.id ' +
          'AND pl.deleted_at IS NULL AND pl.valid_from <= ? ' +
          'AND (pl.valid_to IS NULL OR pl.valid_to > ?) ' +
          'ORDER BY pl.valid_from DESC, pl.id DESC LIMIT 1) AS sale_price_cents ' +
          'FROM variants v JOIN products p ON p.id = v.product_id ' +
          'LEFT JOIN filaments f ON f.id = v.filament_id ' +
          "WHERE p.status = 'active' AND p.deleted_at IS NULL " +
          'AND v.active = 1 AND v.deleted_at IS NULL ' +
          'ORDER BY p.sort_order, p.name, p.id, v.sku',
        [at, at],
      );
      return rows.map((r) => ({ ...r, swatch: parseSwatch(r.swatch) }));
    },
    listVariantComponentCosts: (db: Db) =>
      db.query<VariantComponentCostRow>(
        'SELECT vc.variant_id, vc.qty, c.unit_cost_micro FROM variant_components vc ' +
          'JOIN components c ON c.id = vc.component_id ' +
          'WHERE vc.deleted_at IS NULL AND c.deleted_at IS NULL ' +
          'ORDER BY vc.variant_id, vc.created_at, vc.id',
      ),
    async listFilaments(db: Db): Promise<FilamentListRow[]> {
      const rows = await db.query<Omit<FilamentListRow, 'active'> & { active: number }>(
        `${FILAMENT_SELECT} WHERE f.deleted_at IS NULL ORDER BY m.name, f.brand, f.color, f.id`,
      );
      return rows.map((r) => ({ ...r, active: r.active === 1 }));
    },
    async findFilament(db: Db, filamentId: string): Promise<FilamentListRow | null> {
      const rows = await db.query<Omit<FilamentListRow, 'active'> & { active: number }>(
        `${FILAMENT_SELECT} WHERE f.id = ? AND f.deleted_at IS NULL`,
        [filamentId],
      );
      const row = rows[0];
      return row === undefined ? null : { ...row, active: row.active === 1 };
    },
    async updateVariantCost(db: Db, variantId: string, fields: VariantCostUpdate) {
      const updatedAt = clock.nowIso();
      const result = await db.execute(
        'UPDATE variants SET weight_mg = ?, print_seconds = ?, assembly_minutes = ?, ' +
          'filament_id = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL',
        [
          fields.weight_mg,
          fields.print_seconds,
          fields.assembly_minutes,
          fields.filament_id,
          updatedAt,
          variantId,
        ],
      );
      if (result.changes !== 1) throw new Error(`Variante ${variantId} não encontrada`);
      return { updated_at: updatedAt };
    },
    async updateFilamentPrice(db: Db, filamentId: string, pricePerKgCents: number) {
      const updatedAt = clock.nowIso();
      const result = await db.execute(
        'UPDATE filaments SET price_per_kg_cents = ?, updated_at = ? ' +
          'WHERE id = ? AND deleted_at IS NULL',
        [pricePerKgCents, updatedAt, filamentId],
      );
      if (result.changes !== 1) throw new Error(`Filamento ${filamentId} não encontrado`);
      return { updated_at: updatedAt };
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
