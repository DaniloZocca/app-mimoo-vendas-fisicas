// Preços e custos (passo 1.10, CONTEXTO §7.2 e §9, RF10–RF12): leitura da tela e as quatro escritas
// do dono. Cada escrita é uma transação com outbox:
//  - preço novo = linha nova em `price_list` valendo a partir de agora (nunca UPDATE: o histórico de
//    preços fica e as vendas antigas têm o snapshot delas);
//  - parâmetros novos = linha nova em `cost_settings` (a vigente nunca muda);
//  - peso/tempo/montagem/filamento da variante e o preço por kg do filamento são cadastro (UPDATE +
//    outbox `update` com as colunas trocadas); o custo de cada venda já está no snapshot dela.
// Erro de quem digita volta como `{ ok: false }` sem gravar nada.
import { componentsCost, type CostSettings } from '@/domain/cost';
import { basisPoints, cents, micro, type Cents, type Micro } from '@/domain/money';
import {
  isValidCostSettings,
  isValidPrice,
  isValidPricePerKg,
  isValidVariantCost,
  planPriceChange,
  priceSheet,
  sameCostSettings,
  type PriceSheet,
  type VariantCostFields,
} from '@/domain/pricing';
import { enqueueInsert } from '../fair/openFair';
import type { CatalogRepo, CostSettingsRow, PricingVariantRow } from '../ports/CatalogRepo';
import type { Clock } from '../ports/Clock';
import type { Db } from '../ports/Db';
import type { IdGen } from '../ports/IdGen';
import type { Outbox } from '../ports/Outbox';
import type { PhotoRepo } from '../ports/PhotoRepo';

export interface PricingDeps {
  readonly db: Db;
  readonly clock: Clock;
  readonly idGen: IdGen;
  readonly outbox: Outbox;
  readonly catalog: CatalogRepo;
}

export interface PricingFilament {
  readonly id: string;
  /** "PLA Matte · Multifila · Rainbow". */
  readonly label: string;
  readonly pricePerKgCents: Cents;
  readonly active: boolean;
}

export interface PricingVariant {
  readonly id: string;
  readonly sku: string;
  readonly size: 'P' | 'M' | 'G' | null;
  readonly colorLabel: string | null;
  readonly swatch: readonly string[];
  readonly filamentId: string | null;
  readonly cost: VariantCostFields;
  /** Componentes (peças extras) somados, em micro. */
  readonly componentsMicro: Micro;
  /** `null` = sem preço vigente (não aparece para vender). */
  readonly priceCents: Cents | null;
  /** `null` num banco sem parâmetros de custo (catálogo não importado). */
  readonly sheet: PriceSheet | null;
}

export interface PricingProduct {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly category: string;
  /** Foto do produto (2.6, D-42): data URL WebP; `null` = vaquinha. */
  readonly photo: string | null;
  readonly variants: readonly PricingVariant[];
}

export interface PricingOverview {
  /** Parâmetros vigentes; `null` sem catálogo importado. */
  readonly settings: CostSettings | null;
  readonly filaments: readonly PricingFilament[];
  /** Produtos com alguma variante sem preço primeiro; depois a ordem da grade de Vender. */
  readonly products: readonly PricingProduct[];
}

export function toCostSettings(row: CostSettingsRow): CostSettings {
  return {
    kwhPriceMicro: micro(row.kwh_price_micro),
    printerKwhPerHourMilli: row.printer_kwh_per_hour_milli,
    laborPerHourCents: cents(row.labor_per_hour_cents),
    defaultMarginBp: basisPoints(row.default_margin_bp),
  };
}

function toVariant(
  row: PricingVariantRow,
  components: readonly { readonly qty: number; readonly unitCostMicro: Micro }[],
  settings: CostSettings | null,
): PricingVariant {
  const priceCents = row.sale_price_cents === null ? null : cents(row.sale_price_cents);
  const input = {
    weightMg: row.weight_mg,
    filamentPricePerKgCents:
      row.filament_price_per_kg_cents === null ? null : cents(row.filament_price_per_kg_cents),
    printSeconds: row.print_seconds,
    assemblyMinutes: row.assembly_minutes,
    components,
  };
  const sheet = settings === null ? null : priceSheet(input, settings, priceCents);
  return {
    id: row.variant_id,
    sku: row.sku,
    size: row.size,
    colorLabel: row.color_label,
    swatch: row.swatch,
    filamentId: row.filament_id,
    cost: {
      weightMg: row.weight_mg,
      printSeconds: row.print_seconds,
      assemblyMinutes: row.assembly_minutes,
    },
    componentsMicro: componentsCost(components),
    priceCents,
    sheet,
  };
}

/** Tudo da tela em quatro consultas fixas (variantes, componentes, filamentos, parâmetros). */
export async function loadPricing(
  deps: Pick<PricingDeps, 'db' | 'clock' | 'catalog'> & { readonly photos: PhotoRepo },
): Promise<PricingOverview> {
  const { db, catalog } = deps;
  const now = deps.clock.nowIso();
  const rows = await catalog.listPricingVariants(db, now);
  const componentRows = await catalog.listVariantComponentCosts(db);
  const filamentRows = await catalog.listFilaments(db);
  const settingsRow = await catalog.findCostSettings(db, now);
  const settings = settingsRow === null ? null : toCostSettings(settingsRow);
  const photos = new Map(
    (await deps.photos.listAll(db)).map((photo) => [photo.product_id, photo.data_url]),
  );

  const componentsByVariant = new Map<string, { qty: number; unitCostMicro: Micro }[]>();
  for (const c of componentRows) {
    const list = componentsByVariant.get(c.variant_id) ?? [];
    list.push({ qty: c.qty, unitCostMicro: micro(c.unit_cost_micro) });
    componentsByVariant.set(c.variant_id, list);
  }

  const products = new Map<
    string,
    { product: Omit<PricingProduct, 'variants'>; variants: PricingVariant[] }
  >();
  for (const row of rows) {
    let entry = products.get(row.product_id);
    if (entry === undefined) {
      entry = {
        product: {
          id: row.product_id,
          code: row.code,
          name: row.name,
          category: row.category,
          photo: photos.get(row.product_id) ?? null,
        },
        variants: [],
      };
      products.set(row.product_id, entry);
    }
    entry.variants.push(toVariant(row, componentsByVariant.get(row.variant_id) ?? [], settings));
  }

  const list = [...products.values()].map(({ product, variants }) => ({ ...product, variants }));
  const missingPrice = (p: PricingProduct) => p.variants.some((v) => v.priceCents === null);
  return {
    settings,
    filaments: filamentRows.map((f) => ({
      id: f.id,
      label: [f.material_name, f.brand, f.color].filter((part) => part.trim() !== '').join(' · '),
      pricePerKgCents: cents(f.price_per_kg_cents),
      active: f.active,
    })),
    products: [...list.filter(missingPrice), ...list.filter((p) => !missingPrice(p))],
  };
}

export type PricingResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly error:
        | 'unchanged'
        | 'invalid_value'
        | 'variant_not_found'
        | 'filament_not_found'
        | 'no_cost_settings';
    };

export interface SetPriceCommand {
  readonly variantId: string;
  readonly priceCents: number;
}

/** Preço novo da variante, valendo a partir de agora (linha nova em `price_list`). */
export function setPrice(deps: PricingDeps, cmd: SetPriceCommand): Promise<PricingResult> {
  return deps.db.transaction(async (tx): Promise<PricingResult> => {
    if (!isValidPrice(cmd.priceCents)) return { ok: false, error: 'invalid_value' };
    const now = deps.clock.nowIso();
    const variant = await deps.catalog.findVariantForSale(tx, cmd.variantId, now);
    if (variant === null) return { ok: false, error: 'variant_not_found' };
    const current = variant.sale_price_cents === null ? null : cents(variant.sale_price_cents);
    const plan = planPriceChange(current, cents(cmd.priceCents));
    if (!plan.ok) return plan;
    const stored = await deps.catalog.insertPrice(tx, {
      id: deps.idGen.newId(),
      variant_id: cmd.variantId,
      sale_price_cents: plan.priceCents,
      valid_from: now,
    });
    await enqueueInsert(deps, tx, 'price_list', stored);
    return { ok: true };
  });
}

export interface UpdateVariantCostCommand extends VariantCostFields {
  readonly variantId: string;
  /** `null` = sem filamento (o custo do filamento não entra, como a Flor). */
  readonly filamentId: string | null;
}

/** Peso, tempo de impressão, montagem e filamento da variante (cadastro). */
export function updateVariantCost(
  deps: PricingDeps,
  cmd: UpdateVariantCostCommand,
): Promise<PricingResult> {
  return deps.db.transaction(async (tx): Promise<PricingResult> => {
    if (!isValidVariantCost(cmd)) return { ok: false, error: 'invalid_value' };
    const variant = await deps.catalog.findVariantForSale(tx, cmd.variantId, deps.clock.nowIso());
    if (variant === null) return { ok: false, error: 'variant_not_found' };
    if (cmd.filamentId !== null && (await deps.catalog.findFilament(tx, cmd.filamentId)) === null) {
      return { ok: false, error: 'filament_not_found' };
    }
    const fields = {
      weight_mg: cmd.weightMg,
      print_seconds: cmd.printSeconds,
      assembly_minutes: cmd.assemblyMinutes,
      filament_id: cmd.filamentId,
    };
    const { updated_at } = await deps.catalog.updateVariantCost(tx, cmd.variantId, fields);
    await deps.outbox.enqueue(
      {
        entity: 'variants',
        entityId: cmd.variantId,
        op: 'update',
        payload: { id: cmd.variantId, ...fields, updated_at },
      },
      tx,
    );
    return { ok: true };
  });
}

export interface SetFilamentPriceCommand {
  readonly filamentId: string;
  readonly pricePerKgCents: number;
}

/** Preço por kg do filamento (cadastro). */
export function setFilamentPrice(
  deps: PricingDeps,
  cmd: SetFilamentPriceCommand,
): Promise<PricingResult> {
  return deps.db.transaction(async (tx): Promise<PricingResult> => {
    if (!isValidPricePerKg(cmd.pricePerKgCents)) return { ok: false, error: 'invalid_value' };
    const filament = await deps.catalog.findFilament(tx, cmd.filamentId);
    if (filament === null) return { ok: false, error: 'filament_not_found' };
    if (filament.price_per_kg_cents === cmd.pricePerKgCents) {
      return { ok: false, error: 'unchanged' };
    }
    const { updated_at } = await deps.catalog.updateFilamentPrice(
      tx,
      cmd.filamentId,
      cmd.pricePerKgCents,
    );
    await deps.outbox.enqueue(
      {
        entity: 'filaments',
        entityId: cmd.filamentId,
        op: 'update',
        payload: { id: cmd.filamentId, price_per_kg_cents: cmd.pricePerKgCents, updated_at },
      },
      tx,
    );
    return { ok: true };
  });
}

/** Parâmetros novos valendo a partir de agora (versão nova em `cost_settings`). */
export function saveCostSettings(
  deps: PricingDeps,
  settings: CostSettings,
): Promise<PricingResult> {
  return deps.db.transaction(async (tx): Promise<PricingResult> => {
    if (!isValidCostSettings(settings)) return { ok: false, error: 'invalid_value' };
    const now = deps.clock.nowIso();
    const current = await deps.catalog.findCostSettings(tx, now);
    if (current === null) return { ok: false, error: 'no_cost_settings' };
    if (sameCostSettings(toCostSettings(current), settings)) {
      return { ok: false, error: 'unchanged' };
    }
    const stored = await deps.catalog.insertCostSettings(tx, {
      id: deps.idGen.newId(),
      kwh_price_micro: settings.kwhPriceMicro,
      printer_kwh_per_hour_milli: settings.printerKwhPerHourMilli,
      labor_per_hour_cents: settings.laborPerHourCents,
      default_margin_bp: settings.defaultMarginBp,
      valid_from: now,
    });
    await enqueueInsert(deps, tx, 'cost_settings', stored);
    return { ok: true };
  });
}
