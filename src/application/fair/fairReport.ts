// Leituras da feira (passo 1.8, CONTEXTO §7.5 e §9): o painel do dia (hoje e feira toda, por forma
// de pagamento, top 5, Pix a conferir), o resumo do fechamento (levado × vendido × sobra, faturamento,
// CMV, lucros, caixa esperado, divergências) e a lista de "Levar estoque". "Hoje" é o dia local do
// aparelho (D-29). Taxas da maquininha = 0 enquanto a P8 estiver aberta (a tela avisa).
import {
  expectedCash,
  fairResult,
  fairStockSummary,
  paymentBreakdown,
  topByQty,
  type FairResult,
  type FairStockLine,
  type PaymentTotals,
} from '@/domain/fair';
import { localDayRange, localParts } from '@/domain/localTime';
import { cents, micro, type Cents } from '@/domain/money';
import { isPixToCheck } from '@/domain/saleVoid';
import type { CatalogRepo } from '../ports/CatalogRepo';
import type { Clock } from '../ports/Clock';
import type { Db } from '../ports/Db';
import type { FairRepo, FairRow, FairStatus, VariantLabelRow } from '../ports/FairRepo';
import type { StockRepo } from '../ports/StockRepo';

export interface FairReadDeps {
  readonly db: Db;
  readonly clock: Clock;
  readonly fairs: FairRepo;
  readonly stock: StockRepo;
}

export interface FairInfo {
  readonly id: string;
  readonly name: string;
  readonly venue: string | null;
  readonly city: string | null;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly status: FairStatus;
}

function toInfo(row: FairRow): FairInfo {
  return {
    id: row.id,
    name: row.name,
    venue: row.venue,
    city: row.city,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    status: row.status,
  };
}

/** A feira aberta (para o chip de Vender e o painel), ou `null`. */
export async function loadOpenFair(deps: Pick<FairReadDeps, 'db' | 'fairs'>) {
  const row = await deps.fairs.findOpen(deps.db);
  return row === null ? null : toInfo(row);
}

export async function listFairs(deps: Pick<FairReadDeps, 'db' | 'fairs'>): Promise<FairInfo[]> {
  return (await deps.fairs.list(deps.db)).map(toInfo);
}

export interface DayStats {
  readonly salesCount: number;
  readonly revenueCents: Cents;
}

export interface PixToCheck {
  readonly paymentId: string;
  readonly shortCode: string;
  /** `hh:mm` no fuso do aparelho. */
  readonly time: string;
  /** `aaaa-mm-dd` no fuso do aparelho. */
  readonly date: string;
  readonly amountCents: Cents;
  readonly bankAccount: string | null;
}

export interface TopProduct {
  readonly productId: string;
  readonly name: string;
  readonly qty: number;
}

export interface FairStockReportLine extends FairStockLine {
  readonly label: VariantLabel;
}

export interface VariantLabel {
  readonly productName: string;
  /** Cor e tamanho ("Silk Tricolor · G"), ou `null` sem variação. */
  readonly detail: string | null;
  readonly sku: string;
}

export interface FairReport {
  readonly fair: FairInfo;
  /** `aaaa-mm-dd` de hoje no fuso do aparelho. */
  readonly today: string;
  readonly todayStats: DayStats;
  readonly result: FairResult;
  readonly payments: PaymentTotals;
  readonly cashFundCents: Cents;
  readonly expectedCashCents: Cents;
  readonly pixToCheck: readonly PixToCheck[];
  readonly top: readonly TopProduct[];
  /** Ordem do catálogo. */
  readonly stock: readonly FairStockReportLine[];
  readonly divergentCount: number;
}

function labelOf(row: VariantLabelRow | undefined, variantId: string): VariantLabel {
  if (row === undefined) return { productName: variantId, detail: null, sku: variantId };
  const detail = [row.color_label, row.size].filter((x): x is string => x !== null).join(' · ');
  return { productName: row.product_name, detail: detail === '' ? null : detail, sku: row.sku };
}

export async function loadFairReport(
  deps: FairReadDeps,
  eventId: string,
): Promise<FairReport | null> {
  const { db, fairs } = deps;
  const row = await fairs.findById(db, eventId);
  if (row === null) return null;

  const now = deps.clock.nowIso();
  const offset = deps.clock.offsetMinutesAt(now);
  const today = localDayRange(now, offset);

  const [sales, items, payments, fund, labels, ledger] = await Promise.all([
    fairs.listSales(db, eventId),
    fairs.listItems(db, eventId),
    fairs.listPayments(db, eventId),
    fairs.cashFund(db, eventId),
    fairs.listVariantLabels(db),
    row.location_id === null
      ? Promise.resolve([])
      : deps.stock.listMovementsAt(db, row.location_id),
  ]);

  const result = fairResult({
    sales: sales.map((s) => ({ totalCents: cents(s.total_cents), voided: s.voided !== 0 })),
    items: items.map((i) => ({
      qty: i.qty,
      unitCostMicro: micro(i.unit_cost_micro_snapshot),
      voided: i.voided !== 0,
    })),
    boothCostCents: cents(row.booth_cost_cents),
    travelCostCents: cents(row.travel_cost_cents),
    cardFeesCents: cents(0),
  });

  const todaySales = sales.filter(
    (s) => s.voided === 0 && s.created_at >= today.fromIso && s.created_at < today.toIso,
  );
  const totals = paymentBreakdown(
    payments.map((p) => ({
      method: p.method,
      cardType: p.card_type,
      amountCents: cents(p.amount_cents),
      voided: p.voided !== 0,
    })),
  );
  const cashFundCents = cents(fund);

  const byVariant = new Map(labels.map((l) => [l.variant_id, l]));
  const productNames = new Map(labels.map((l) => [l.product_id, l.product_name]));
  const order = new Map(labels.map((l, index) => [l.variant_id, index]));
  const stock = fairStockSummary(
    ledger.map((m) => ({ variantId: m.variant_id, type: m.type, qty: m.qty, reason: m.reason })),
  )
    .map((line) => ({ ...line, label: labelOf(byVariant.get(line.variantId), line.variantId) }))
    .sort(
      (a, b) =>
        (order.get(a.variantId) ?? Number.MAX_SAFE_INTEGER) -
        (order.get(b.variantId) ?? Number.MAX_SAFE_INTEGER),
    );

  return {
    fair: toInfo(row),
    today: today.date,
    todayStats: {
      salesCount: todaySales.length,
      revenueCents: todaySales.reduce((sum, s) => cents(sum + s.total_cents), cents(0)),
    },
    result,
    payments: totals,
    cashFundCents,
    expectedCashCents: expectedCash(totals, cashFundCents),
    pixToCheck: payments
      .filter((p) =>
        isPixToCheck(
          { method: p.method, status: p.status, confirmed: p.confirmed !== 0 },
          p.voided !== 0,
        ),
      )
      .map((p) => {
        const local = localParts(p.created_at, deps.clock.offsetMinutesAt(p.created_at));
        return {
          paymentId: p.id,
          shortCode: p.short_code,
          time: local.time,
          date: local.date,
          amountCents: cents(p.amount_cents),
          bankAccount: p.bank_account,
        };
      }),
    top: topByQty(
      items.filter((i) => i.voided === 0).map((i) => ({ key: i.product_id, qty: i.qty })),
      5,
    ).map(({ key, qty }) => ({ productId: key, name: productNames.get(key) ?? key, qty })),
    stock,
    divergentCount: stock.filter((l) => l.divergent).length,
  };
}

// ---------------------------------------------------------------------------------------------
// Levar estoque

export interface TakeVariant {
  readonly id: string;
  readonly label: VariantLabel;
  /** Saldo no Ateliê (o máximo que dá para levar). */
  readonly atelier: number;
  /** Já na feira (0 ao abrir). */
  readonly atFair: number;
}

export interface TakeProduct {
  readonly id: string;
  readonly name: string;
  readonly variants: readonly TakeVariant[];
}

/** Variantes ativas com saldo no Ateliê ou já na feira, na ordem do catálogo. */
export async function loadTakeStock(
  deps: Pick<FairReadDeps, 'db' | 'clock' | 'fairs' | 'stock'> & {
    readonly catalog: CatalogRepo;
  },
  eventId: string | null,
): Promise<TakeProduct[]> {
  const { db, stock } = deps;
  const rows = await deps.catalog.listSellableVariants(db, deps.clock.nowIso());
  const warehouseId = await stock.findWarehouseId(db);
  const atelier =
    warehouseId === null ? new Map<string, number>() : await stock.balancesAt(db, warehouseId);
  const fair = eventId === null ? null : await deps.fairs.findById(db, eventId);
  const fairLocationId = fair?.location_id ?? null;
  const atFair =
    fairLocationId === null
      ? new Map<string, number>()
      : await stock.balancesAt(db, fairLocationId);

  const products = new Map<string, { name: string; variants: TakeVariant[] }>();
  for (const row of rows) {
    const inAtelier = atelier.get(row.variant_id) ?? 0;
    const inFair = atFair.get(row.variant_id) ?? 0;
    if (inAtelier <= 0 && inFair <= 0) continue;
    let product = products.get(row.product_id);
    if (product === undefined) {
      product = { name: row.name, variants: [] };
      products.set(row.product_id, product);
    }
    const detail = [row.color_label, row.size].filter((x): x is string => x !== null).join(' · ');
    product.variants.push({
      id: row.variant_id,
      label: { productName: row.name, detail: detail === '' ? null : detail, sku: row.sku },
      atelier: Math.max(inAtelier, 0),
      atFair: inFair,
    });
  }
  return [...products].map(([id, p]) => ({ id, name: p.name, variants: p.variants }));
}
