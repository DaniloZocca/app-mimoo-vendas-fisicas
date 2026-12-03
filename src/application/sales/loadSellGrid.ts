// Leitura da tela Vender (passo 1.5, CONTEXTO §9): produtos ativos com as variantes, preço vigente
// e saldo no local da venda. Duas consultas (variantes + saldos num GROUP BY), nada por produto,
// para a grade abrir em < 2 s. Sem feira (1.8), o local é o Ateliê, o mesmo do registerSale.
import { cents, type Cents } from '@/domain/money';
import type { CatalogRepo } from '../ports/CatalogRepo';
import type { Clock } from '../ports/Clock';
import type { Db } from '../ports/Db';
import { WAREHOUSE_NAME, type StockRepo } from '../ports/StockRepo';

export interface LoadSellGridDeps {
  readonly db: Db;
  readonly clock: Clock;
  readonly catalog: CatalogRepo;
  readonly stock: StockRepo;
}

export interface SellVariant {
  readonly id: string;
  readonly sku: string;
  readonly size: 'P' | 'M' | 'G' | null;
  readonly colorLabel: string | null;
  readonly swatch: readonly string[];
  /** `null` = sem preço vigente: não vende até o dono definir (1.10, D-23). */
  readonly priceCents: Cents | null;
  /** Saldo no local da venda (pode ser negativo depois de "vender mesmo assim"). */
  readonly stock: number;
}

export interface SellProduct {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly shortName: string;
  readonly category: string;
  readonly photoPath: string | null;
  readonly variants: readonly SellVariant[];
}

export interface SellGrid {
  /** Onde a venda baixa o estoque: o Ateliê enquanto não houver feira aberta (1.8). */
  readonly locationName: string;
  /** Em `sort_order` (mais vendidos primeiro), depois nome. */
  readonly products: readonly SellProduct[];
}

export async function loadSellGrid(deps: LoadSellGridDeps): Promise<SellGrid> {
  const { db, catalog, stock } = deps;
  const rows = await catalog.listSellableVariants(db, deps.clock.nowIso());
  const warehouseId = await stock.findWarehouseId(db);
  const balances =
    warehouseId === null ? new Map<string, number>() : await stock.balancesAt(db, warehouseId);

  const products = new Map<
    string,
    { product: Omit<SellProduct, 'variants'>; variants: SellVariant[] }
  >();
  for (const row of rows) {
    let entry = products.get(row.product_id);
    if (entry === undefined) {
      entry = {
        product: {
          id: row.product_id,
          code: row.code,
          name: row.name,
          shortName: row.short_name,
          category: row.category,
          photoPath: row.photo_path,
        },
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
      priceCents: row.sale_price_cents === null ? null : cents(row.sale_price_cents),
      stock: balances.get(row.variant_id) ?? 0,
    });
  }

  return {
    locationName: WAREHOUSE_NAME,
    products: [...products.values()].map(({ product, variants }) => ({ ...product, variants })),
  };
}
