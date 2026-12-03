// Caso de uso do passo 1.3: grava o seed do catálogo (gerado pelo importador da planilha, ou o de
// exemplo no dev web) num banco ainda sem produtos. Tudo numa transação: materiais, filamentos,
// componentes, custos vigentes, produtos, variantes, preços e o saldo inicial no Ateliê
// (production_in). Cada registro também entra no outbox. Ids ULID do IdGen; as chaves naturais do
// seed (código, SKU, chave) só servem para ligar os registros aqui dentro.
import { productionInMovement } from '@/domain/stock';
import type { CatalogRepo } from '../ports/CatalogRepo';
import type { Clock } from '../ports/Clock';
import type { Db } from '../ports/Db';
import type { IdGen } from '../ports/IdGen';
import type { Outbox } from '../ports/Outbox';
import { WAREHOUSE_NAME, type StockRepo } from '../ports/StockRepo';
import { seedSchema, type Seed } from './seedSchema';

export interface ImportSeedDeps {
  readonly db: Db;
  readonly clock: Clock;
  readonly idGen: IdGen;
  readonly outbox: Outbox;
  readonly catalog: CatalogRepo;
  readonly stock: StockRepo;
}

export interface ImportSeedSummary {
  readonly materials: number;
  readonly filaments: number;
  readonly components: number;
  /** Componentes sem custo na planilha: não entram (nenhuma variante os usa). */
  readonly skippedComponents: readonly string[];
  readonly products: number;
  readonly variants: number;
  readonly variantComponents: number;
  readonly prices: number;
  /** SKUs sem preço de venda: o dono define em Preços e custos (1.10). */
  readonly variantsWithoutPrice: readonly string[];
  readonly stockLines: number;
  readonly stockUnits: number;
}

export type ImportSeedResult =
  | { readonly ok: true; readonly summary: ImportSeedSummary }
  | { readonly ok: false; readonly error: 'invalid_seed'; readonly issues: readonly string[] }
  | { readonly ok: false; readonly error: 'catalog_not_empty'; readonly products: number };

/** ref_type das movimentações de saldo inicial. */
export const SEED_REF_TYPE = 'seed_import';
export const SEED_REASON = 'Importação do catálogo';

function lookup(map: ReadonlyMap<string, string>, key: string): string {
  const id = map.get(key);
  if (id === undefined) {
    // O schema já garante as ligações; chegar aqui é bug.
    throw new Error(`Chave do seed sem registro: ${key}`);
  }
  return id;
}

export async function importSeed(deps: ImportSeedDeps, input: unknown): Promise<ImportSeedResult> {
  const parsed = seedSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: 'invalid_seed',
      issues: parsed.error.issues.map((issue) =>
        issue.path.length === 0 ? issue.message : `${issue.path.join('.')}: ${issue.message}`,
      ),
    };
  }
  const seed: Seed = parsed.data;

  return deps.db.transaction(async (tx) => {
    const existing = await deps.catalog.countProducts(tx);
    if (existing > 0) {
      return { ok: false, error: 'catalog_not_empty', products: existing } as const;
    }
    const now = deps.clock.nowIso();
    const { catalog, idGen } = deps;
    // Os registros dos repositórios são planos (texto, inteiros, null, listas de texto): cabem
    // em JSON sem perda.
    const enqueue = (entity: string, record: { readonly id: string }): Promise<void> =>
      deps.outbox.enqueue({ entity, entityId: record.id, op: 'insert', payload: record }, tx);

    const materialIds = new Map<string, string>();
    for (const m of seed.materials) {
      const stored = await catalog.insertMaterial(tx, { id: idGen.newId(), name: m.name });
      materialIds.set(m.key, stored.id);
      await enqueue('materials', stored);
    }

    const filamentIds = new Map<string, string>();
    for (const f of seed.filaments) {
      const stored = await catalog.insertFilament(tx, {
        id: idGen.newId(),
        material_id: lookup(materialIds, f.material_key),
        brand: f.brand,
        color: f.color,
        price_per_kg_cents: f.price_per_kg_cents,
      });
      filamentIds.set(f.key, stored.id);
      await enqueue('filaments', stored);
    }

    const componentIds = new Map<string, string>();
    const skippedComponents: string[] = [];
    for (const c of seed.components) {
      if (c.unit_cost_micro === null) {
        skippedComponents.push(c.name);
        continue;
      }
      const stored = await catalog.insertComponent(tx, {
        id: idGen.newId(),
        name: c.name,
        kind: c.kind,
        unit_cost_micro: c.unit_cost_micro,
      });
      componentIds.set(c.key, stored.id);
      await enqueue('components', stored);
    }

    await enqueue(
      'cost_settings',
      await catalog.insertCostSettings(tx, {
        id: idGen.newId(),
        ...seed.cost_settings,
        valid_from: now,
      }),
    );

    const productIds = new Map<string, string>();
    for (const p of seed.products) {
      const stored = await catalog.insertProduct(tx, {
        id: idGen.newId(),
        code: p.code,
        name: p.name,
        short_name: p.short_name,
        category: p.category,
        tags: p.tags,
        status: p.status,
        sort_order: p.sort_order,
        note: p.note === '' ? null : p.note,
      });
      productIds.set(p.code, stored.id);
      await enqueue('products', stored);
    }

    const variantIds = new Map<string, string>();
    const variantsWithoutPrice: string[] = [];
    let variantComponents = 0;
    let prices = 0;
    for (const v of seed.variants) {
      const variant = await catalog.insertVariant(tx, {
        id: idGen.newId(),
        product_id: lookup(productIds, v.product_code),
        sku: v.sku,
        size: v.size,
        color_label: v.color_label,
        swatch: [],
        filament_id: v.filament_key === null ? null : lookup(filamentIds, v.filament_key),
        weight_mg: v.weight_mg ?? 0,
        print_seconds: v.print_seconds ?? 0,
        assembly_minutes: v.assembly_minutes ?? 0,
      });
      variantIds.set(v.sku, variant.id);
      await enqueue('variants', variant);

      for (const use of v.components) {
        await enqueue(
          'variant_components',
          await catalog.insertVariantComponent(tx, {
            id: idGen.newId(),
            variant_id: variant.id,
            component_id: lookup(componentIds, use.component_key),
            qty: use.qty,
          }),
        );
        variantComponents += 1;
      }

      if (v.sale_price_cents === null) {
        variantsWithoutPrice.push(v.sku);
      } else {
        await enqueue(
          'price_list',
          await catalog.insertPrice(tx, {
            id: idGen.newId(),
            variant_id: variant.id,
            sale_price_cents: v.sale_price_cents,
            valid_from: now,
          }),
        );
        prices += 1;
      }
    }

    let warehouseId = await deps.stock.findWarehouseId(tx);
    if (warehouseId === null) {
      const warehouse = await deps.stock.insertWarehouse(tx, {
        id: idGen.newId(),
        type: 'warehouse',
        name: WAREHOUSE_NAME,
      });
      warehouseId = warehouse.id;
      await enqueue('stock_locations', warehouse);
    }

    const importId = idGen.newId();
    let stockUnits = 0;
    for (const line of seed.stock) {
      const draft = productionInMovement({
        variantId: lookup(variantIds, line.sku),
        locationId: warehouseId,
        qty: line.qty,
      });
      await enqueue(
        'stock_movements',
        await deps.stock.insertMovement(tx, {
          id: idGen.newId(),
          variant_id: draft.variantId,
          location_id: draft.locationId,
          qty: draft.qty,
          type: draft.type,
          ref_type: SEED_REF_TYPE,
          ref_id: importId,
          reason: SEED_REASON,
        }),
      );
      stockUnits += line.qty;
    }

    return {
      ok: true,
      summary: {
        materials: materialIds.size,
        filaments: filamentIds.size,
        components: componentIds.size,
        skippedComponents,
        products: productIds.size,
        variants: variantIds.size,
        variantComponents,
        prices,
        variantsWithoutPrice,
        stockLines: seed.stock.length,
        stockUnits,
      },
    } as const;
  });
}
