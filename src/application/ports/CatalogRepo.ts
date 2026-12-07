// Porta do catálogo e dos custos (CONTEXTO §6), nascida com o caso de uso importSeed (passo 1.3,
// D-22). As linhas usam os nomes das colunas: o que o caso de uso monta é o que o banco grava e o
// que o outbox leva ao servidor. O repositório completa device_id, created_at e updated_at e devolve
// o registro gravado. Os métodos recebem o `Db` (ou o `tx`) de quem chama.
import type { Db } from './Db';

export interface MaterialRow {
  readonly id: string;
  readonly name: string;
}

export interface FilamentRow {
  readonly id: string;
  readonly material_id: string;
  readonly brand: string;
  readonly color: string;
  readonly price_per_kg_cents: number;
}

export interface ComponentRow {
  readonly id: string;
  readonly name: string;
  readonly kind: 'part' | 'packaging';
  readonly unit_cost_micro: number;
}

export interface CostSettingsRow {
  readonly id: string;
  readonly kwh_price_micro: number;
  readonly printer_kwh_per_hour_milli: number;
  readonly labor_per_hour_cents: number;
  readonly default_margin_bp: number;
  readonly valid_from: string;
}

export interface ProductRow {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly short_name: string;
  readonly category: string;
  readonly tags: readonly string[];
  readonly status: 'active' | 'paused' | 'archived';
  readonly sort_order: number;
  readonly note: string | null;
}

export interface VariantRow {
  readonly id: string;
  readonly product_id: string;
  readonly sku: string;
  readonly size: 'P' | 'M' | 'G' | null;
  readonly color_label: string | null;
  /** 1–3 cores hex do chip; vazio até o dono escolher (1.10). */
  readonly swatch: readonly string[];
  readonly filament_id: string | null;
  readonly weight_mg: number;
  readonly print_seconds: number;
  readonly assembly_minutes: number;
}

export interface VariantComponentRow {
  readonly id: string;
  readonly variant_id: string;
  readonly component_id: string;
  readonly qty: number;
}

export interface PriceRow {
  readonly id: string;
  readonly variant_id: string;
  readonly sale_price_cents: number;
  readonly valid_from: string;
}

/** Colunas que o repositório completa em todo cadastro. */
export interface Stamped {
  readonly device_id: string;
  readonly created_at: string;
  readonly updated_at: string;
}

export type Stored<Row> = Row & Stamped;

/** O que a venda precisa de uma variante: preço vigente e as entradas do custo (§7.2). */
export interface VariantForSale {
  readonly id: string;
  readonly sku: string;
  /** Preço vigente no instante pedido; `null` = sem preço (não vende). */
  readonly sale_price_cents: number | null;
  readonly weight_mg: number;
  /** `null` = variante sem filamento ligado (o custo do filamento não entra). */
  readonly filament_price_per_kg_cents: number | null;
  readonly print_seconds: number;
  readonly assembly_minutes: number;
  readonly components: readonly { readonly qty: number; readonly unit_cost_micro: number }[];
}

export interface BundleForSale {
  readonly id: string;
  readonly price_cents: number;
  readonly items: readonly { readonly variant_id: string; readonly qty: number }[];
}

/** Linha da grade de Vender (1.5): variante ativa de produto ativo, com o preço vigente. */
export interface SellableVariantRow {
  readonly product_id: string;
  readonly code: string;
  readonly name: string;
  readonly short_name: string;
  readonly category: string;
  readonly sort_order: number;
  readonly photo_path: string | null;
  readonly variant_id: string;
  readonly sku: string;
  readonly size: 'P' | 'M' | 'G' | null;
  readonly color_label: string | null;
  /** 1–3 cores do chip; vazio até o dono escolher (1.10). */
  readonly swatch: readonly string[];
  /** `null` = sem preço vigente (não vende, D-23). */
  readonly sale_price_cents: number | null;
}

/** Linha da tela Preços e custos (1.10): variante da grade com as entradas do custo (§7.2). */
export interface PricingVariantRow {
  readonly product_id: string;
  readonly code: string;
  readonly name: string;
  readonly category: string;
  readonly sort_order: number;
  readonly variant_id: string;
  readonly sku: string;
  readonly size: 'P' | 'M' | 'G' | null;
  readonly color_label: string | null;
  readonly swatch: readonly string[];
  readonly filament_id: string | null;
  /** Preço do filamento ligado; `null` sem filamento (o custo do filamento não entra). */
  readonly filament_price_per_kg_cents: number | null;
  readonly weight_mg: number;
  readonly print_seconds: number;
  readonly assembly_minutes: number;
  /** `null` = sem preço vigente. */
  readonly sale_price_cents: number | null;
}

/** Componente usado por uma variante, com o custo unitário atual. */
export interface VariantComponentCostRow {
  readonly variant_id: string;
  readonly qty: number;
  readonly unit_cost_micro: number;
}

/** Filamento com o nome do material, para a lista de Preços e custos. */
export interface FilamentListRow {
  readonly id: string;
  readonly material_name: string;
  readonly brand: string;
  readonly color: string;
  readonly price_per_kg_cents: number;
  readonly active: boolean;
}

/** Entradas do custo de uma variante que o dono edita (1.10). */
export interface VariantCostUpdate {
  readonly weight_mg: number;
  readonly print_seconds: number;
  readonly assembly_minutes: number;
  readonly filament_id: string | null;
}

export interface CatalogRepo {
  /** Produtos não apagados. */
  countProducts(db: Db): Promise<number>;
  /**
   * Variantes ativas de produtos ativos (não apagados), com o preço vigente em `at`, em
   * `sort_order` do produto, depois nome e SKU. Uma consulta só (a grade abre em < 2 s).
   */
  listSellableVariants(db: Db, at: string): Promise<SellableVariantRow[]>;
  /** Variante ativa e não apagada (de produto não apagado), com o preço vigente em `at`. */
  findVariantForSale(db: Db, variantId: string, at: string): Promise<VariantForSale | null>;
  /** Kit não apagado, com os itens não apagados. */
  findBundleForSale(db: Db, bundleId: string): Promise<BundleForSale | null>;
  /** Custos vigentes em `at` (o registro mais recente com valid_from ≤ at). */
  findCostSettings(db: Db, at: string): Promise<CostSettingsRow | null>;
  /** Mesmas variantes de `listSellableVariants`, com peso, tempo, montagem e filamento. */
  listPricingVariants(db: Db, at: string): Promise<PricingVariantRow[]>;
  /** Componentes não apagados de todas as variantes (uma consulta). */
  listVariantComponentCosts(db: Db): Promise<VariantComponentCostRow[]>;
  /** Filamentos não apagados, por material, marca e cor. */
  listFilaments(db: Db): Promise<FilamentListRow[]>;
  findFilament(db: Db, filamentId: string): Promise<FilamentListRow | null>;
  /** Cadastro (não é evento): troca as entradas do custo e devolve o `updated_at` gravado. */
  updateVariantCost(
    db: Db,
    variantId: string,
    fields: VariantCostUpdate,
  ): Promise<{ readonly updated_at: string }>;
  /** Cadastro: troca o preço por kg (vendas antigas guardam o custo no snapshot). */
  updateFilamentPrice(
    db: Db,
    filamentId: string,
    pricePerKgCents: number,
  ): Promise<{ readonly updated_at: string }>;
  insertMaterial(db: Db, row: MaterialRow): Promise<Stored<MaterialRow>>;
  insertFilament(db: Db, row: FilamentRow): Promise<Stored<FilamentRow>>;
  insertComponent(db: Db, row: ComponentRow): Promise<Stored<ComponentRow>>;
  insertCostSettings(db: Db, row: CostSettingsRow): Promise<Stored<CostSettingsRow>>;
  insertProduct(db: Db, row: ProductRow): Promise<Stored<ProductRow>>;
  insertVariant(db: Db, row: VariantRow): Promise<Stored<VariantRow>>;
  insertVariantComponent(db: Db, row: VariantComponentRow): Promise<Stored<VariantComponentRow>>;
  insertPrice(db: Db, row: PriceRow): Promise<Stored<PriceRow>>;
}
