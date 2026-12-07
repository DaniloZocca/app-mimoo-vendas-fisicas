// Leituras da tela Estoque (passo 1.9, CONTEXTO §9): produto → variações com o saldo no Ateliê e,
// com feira aberta, no local dela; e o histórico de um SKU (quem, quando, por quê — RF09). Mesmas
// variantes da grade de Vender (ativas, com ou sem preço), em três consultas fixas.
import { localParts } from '@/domain/localTime';
import type { StockMovementType } from '@/domain/stock';
import type { CatalogRepo } from '../ports/CatalogRepo';
import type { Clock } from '../ports/Clock';
import type { Db } from '../ports/Db';
import type { FairRepo } from '../ports/FairRepo';
import { WAREHOUSE_NAME, type StockRepo } from '../ports/StockRepo';

export interface StockViewDeps {
  readonly db: Db;
  readonly clock: Clock;
  readonly catalog: CatalogRepo;
  readonly stock: StockRepo;
  readonly fairs: FairRepo;
}

export interface StockLocation {
  readonly id: string;
  readonly name: string;
}

export interface StockVariant {
  readonly id: string;
  readonly sku: string;
  readonly size: 'P' | 'M' | 'G' | null;
  readonly colorLabel: string | null;
  readonly swatch: readonly string[];
  /** Saldo no Ateliê (pode ser negativo depois de "vender mesmo assim"). */
  readonly warehouse: number;
  /** Saldo na feira aberta, ou `null` sem feira. */
  readonly fair: number | null;
}

export interface StockProduct {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly category: string;
  readonly variants: readonly StockVariant[];
}

export interface StockOverview {
  /** `null` num banco sem catálogo importado. */
  readonly warehouse: StockLocation | null;
  readonly fair: StockLocation | null;
  readonly products: readonly StockProduct[];
}

export async function loadStock(deps: StockViewDeps): Promise<StockOverview> {
  const { db, stock } = deps;
  const rows = await deps.catalog.listSellableVariants(db, deps.clock.nowIso());
  const warehouseId = await stock.findWarehouseId(db);
  const open = await deps.fairs.findOpen(db);
  const fairLocationId = open?.location_id ?? null;
  const atWarehouse =
    warehouseId === null ? new Map<string, number>() : await stock.balancesAt(db, warehouseId);
  const atFair = fairLocationId === null ? null : await stock.balancesAt(db, fairLocationId);

  const products = new Map<
    string,
    { product: Omit<StockProduct, 'variants'>; variants: StockVariant[] }
  >();
  for (const row of rows) {
    let entry = products.get(row.product_id);
    if (entry === undefined) {
      entry = {
        product: { id: row.product_id, code: row.code, name: row.name, category: row.category },
        variants: [],
      };
      products.set(row.product_id, entry);
    }
    entry.variants.push({
      id: row.variant_id,
      sku: row.sku,
      size: row.size,
      colorLabel: row.color_label,
      swatch: row.swatch,
      warehouse: atWarehouse.get(row.variant_id) ?? 0,
      fair: atFair === null ? null : (atFair.get(row.variant_id) ?? 0),
    });
  }

  return {
    warehouse: warehouseId === null ? null : { id: warehouseId, name: WAREHOUSE_NAME },
    fair: open === null || fairLocationId === null ? null : { id: fairLocationId, name: open.name },
    products: [...products.values()].map(({ product, variants }) => ({ ...product, variants })),
  };
}

export interface StockHistoryEntry {
  readonly id: string;
  readonly type: StockMovementType;
  /** Com sinal: entrada positiva, saída negativa. */
  readonly qty: number;
  readonly locationName: string;
  readonly reason: string | null;
  /** `V-A-0042` em venda e estorno. */
  readonly saleCode: string | null;
  /** Dia (`aaaa-mm-dd`) e hora (`hh:mm`) no fuso do aparelho. */
  readonly date: string;
  readonly time: string;
  readonly deviceLetter: string | null;
}

/** Histórico do SKU em todos os locais, do mais novo para o mais antigo. */
export async function loadSkuHistory(
  deps: Pick<StockViewDeps, 'db' | 'clock' | 'stock'>,
  variantId: string,
): Promise<StockHistoryEntry[]> {
  const rows = await deps.stock.listVariantHistory(deps.db, variantId);
  return rows.map((row) => {
    const when = localParts(row.created_at, deps.clock.offsetMinutesAt(row.created_at));
    return {
      id: row.id,
      type: row.type,
      qty: row.qty,
      locationName: row.location_name,
      reason: row.reason,
      saleCode: row.sale_code,
      date: when.date,
      time: when.time,
      deviceLetter: row.device_letter,
    };
  });
}
