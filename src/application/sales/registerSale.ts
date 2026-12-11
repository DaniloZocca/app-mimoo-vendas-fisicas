// Caso de uso do passo 1.4 (CONTEXTO §5 "Fluxo de uma venda", §7.3, §7.4; D-24 e D-25).
// Uma venda = uma transação: lê preço vigente, custo e saldo, confere tudo no domínio e só então
// sobe a sequência do aparelho e grava venda, itens (snapshot de preço e custo), pagamentos,
// movimentações `sale` e o outbox. Erro de regra volta como `{ ok: false }` sem gravar nada.
import { unitCost } from '@/domain/cost';
import { basisPoints, cents, micro, type Cents } from '@/domain/money';
import {
  aggregateStockLines,
  checkPayments,
  formatShortCode,
  kitSaleLines,
  saleTotals,
  SOLD_WITHOUT_STOCK_REASON,
  type CardType,
  type PaymentError,
  type PaymentMethod,
  type SaleLine,
  type SaleTotalsError,
} from '@/domain/sale';
import { checkSaleStock, saleMovements } from '@/domain/stock';
import type { CatalogRepo, CostSettingsRow, VariantForSale } from '../ports/CatalogRepo';
import type { Clock } from '../ports/Clock';
import type { Db } from '../ports/Db';
import type { DeviceRepo } from '../ports/DeviceRepo';
import type { IdGen } from '../ports/IdGen';
import type { Outbox } from '../ports/Outbox';
import type { SalesRepo } from '../ports/SalesRepo';
import type { SettingsRepo } from '../ports/SettingsRepo';
import type { StockRepo } from '../ports/StockRepo';

export interface RegisterSaleDeps {
  readonly db: Db;
  readonly clock: Clock;
  readonly idGen: IdGen;
  readonly outbox: Outbox;
  readonly catalog: CatalogRepo;
  readonly stock: StockRepo;
  readonly sales: SalesRepo;
  readonly devices: DeviceRepo;
  readonly settings: SettingsRepo;
  /** Este aparelho (`settings.device_id`): letra do short_code. */
  readonly deviceId: string;
}

/** Item do carrinho. Kit não aceita desconto manual: use o desconto da venda (D-25). */
export type CartItem =
  | {
      readonly kind: 'variant';
      readonly variantId: string;
      readonly qty: number;
      readonly discountCents?: number;
    }
  | { readonly kind: 'bundle'; readonly bundleId: string; readonly qty: number };

/** O app só registra o pagamento (D-24): forma, valor e conta. */
export interface PaymentCommand {
  readonly method: PaymentMethod;
  readonly amountCents: number;
  /** Só dinheiro; ausente = valor exato. */
  readonly receivedCents?: number | null;
  /** Obrigatório e só em cartão. */
  readonly cardType?: CardType | null;
  /** Só no crédito. */
  readonly installments?: number | null;
  readonly bankAccount?: string | null;
  readonly cardBrand?: string | null;
  /** NSU da maquininha. */
  readonly externalRef?: string | null;
}

export interface RegisterSaleCommand {
  /**
   * Id da venda gerado quando a folha Cobrar abre: o mesmo id de novo (toque duplo, nova
   * tentativa) é recusado sem criar outra venda. Ausente = gerado aqui.
   */
  readonly saleId?: string;
  readonly items: readonly CartItem[];
  readonly payments: readonly PaymentCommand[];
  readonly discountCents?: number;
  readonly discountReason?: string | null;
  /** Feira aberta onde a venda acontece; sem feira, a baixa sai do Ateliê. */
  readonly eventId?: string | null;
  readonly customerOrigin?: string | null;
  /** "Vender mesmo assim": o operador respondeu "sim" ao aviso de falta de saldo (D-26). */
  readonly sellAnyway?: boolean;
}

export interface RegisteredSale {
  readonly saleId: string;
  readonly shortCode: string;
  readonly totalCents: Cents;
  readonly changeCents: Cents;
  /** Variantes vendidas sem saldo ("vender mesmo assim"): divergência no fechamento. */
  readonly divergentVariantIds: readonly string[];
}

export type RegisterSaleError =
  | { readonly ok: false; readonly error: SaleTotalsError }
  | { readonly ok: false; readonly error: 'kit_price_above_items'; readonly bundleId: string }
  | { readonly ok: false; readonly error: 'variant_unavailable'; readonly variantId: string }
  | { readonly ok: false; readonly error: 'bundle_unavailable'; readonly bundleId: string }
  | { readonly ok: false; readonly error: 'no_price'; readonly variantId: string }
  | { readonly ok: false; readonly error: 'insufficient_stock'; readonly variantIds: string[] }
  | { readonly ok: false; readonly error: 'event_not_open' }
  /** Recém-conectado ao site: espera o primeiro pull (vendas e sequência dos outros aparelhos). */
  | { readonly ok: false; readonly error: 'awaiting_first_sync' }
  | { readonly ok: false; readonly error: 'no_warehouse' }
  | { readonly ok: false; readonly error: 'no_cost_settings' }
  | { readonly ok: false; readonly error: PaymentError; readonly index: number }
  | { readonly ok: false; readonly error: 'payments_mismatch' }
  | {
      readonly ok: false;
      readonly error: 'sale_already_registered';
      readonly saleId: string;
      readonly shortCode: string;
    };

export type RegisterSaleResult =
  { readonly ok: true; readonly sale: RegisteredSale } | RegisterSaleError;

/** Item pronto para gravar: linha do domínio + variante + custo unitário. */
interface PricedLine extends SaleLine {
  readonly variantId: string;
  readonly unitCostMicro: number;
}

function present(value: string | null): boolean {
  return value !== null && value !== '';
}

function optionalText(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}

function costOf(variant: VariantForSale, settings: CostSettingsRow): number {
  return unitCost(
    {
      weightMg: variant.weight_mg,
      filamentPricePerKgCents:
        variant.filament_price_per_kg_cents === null
          ? null
          : cents(variant.filament_price_per_kg_cents),
      printSeconds: variant.print_seconds,
      assemblyMinutes: variant.assembly_minutes,
      components: variant.components.map((c) => ({
        qty: c.qty,
        unitCostMicro: micro(c.unit_cost_micro),
      })),
    },
    {
      kwhPriceMicro: micro(settings.kwh_price_micro),
      printerKwhPerHourMilli: settings.printer_kwh_per_hour_milli,
      laborPerHourCents: cents(settings.labor_per_hour_cents),
      defaultMarginBp: basisPoints(settings.default_margin_bp),
    },
  ).total;
}

export async function registerSale(
  deps: RegisterSaleDeps,
  cmd: RegisterSaleCommand,
): Promise<RegisterSaleResult> {
  const { catalog, stock, idGen } = deps;

  return deps.db.transaction(async (tx): Promise<RegisterSaleResult> => {
    const now = deps.clock.nowIso();

    // 0. Venda já gravada com este id (toque duplo no Concluir): recusa sem gravar nada.
    const saleId = cmd.saleId ?? idGen.newId();
    const existing = await deps.sales.findShortCode(tx, saleId);
    if (existing !== null) {
      return { ok: false, error: 'sale_already_registered', saleId, shortCode: existing };
    }

    // 0b. Recém-conectado ao site (2.5, pedido do dono): só vende depois que o primeiro pull trouxe as
    // vendas do celular que este substitui, senão o short_code se repetiria.
    if (
      present(await deps.settings.get(tx, 'sync_token')) &&
      !present(await deps.settings.get(tx, 'sync_pulled_at'))
    ) {
      return { ok: false, error: 'awaiting_first_sync' };
    }

    // 1. Quem vende e de onde sai o estoque.
    const device = await deps.devices.findById(tx, deps.deviceId);
    if (device === null) throw new Error(`Aparelho ${deps.deviceId} não está em devices`);
    const sellAnyway = cmd.sellAnyway === true;
    const eventId = cmd.eventId ?? null;
    let locationId: string | null;
    if (eventId === null) {
      locationId = await stock.findWarehouseId(tx);
      if (locationId === null) return { ok: false, error: 'no_warehouse' };
    } else {
      locationId = await stock.findOpenEventLocationId(tx, eventId);
      if (locationId === null) return { ok: false, error: 'event_not_open' };
    }

    // 2. Preço vigente e custo de cada variante (do banco, não do carrinho).
    const settings = await catalog.findCostSettings(tx, now);
    if (settings === null) return { ok: false, error: 'no_cost_settings' };
    const variants = new Map<string, { variant: VariantForSale; price: Cents; cost: number }>();
    const priced = async (
      variantId: string,
    ): Promise<
      | { variant: VariantForSale; price: Cents; cost: number }
      | Extract<RegisterSaleError, { variantId: string }>
    > => {
      const cached = variants.get(variantId);
      if (cached !== undefined) return cached;
      const variant = await catalog.findVariantForSale(tx, variantId, now);
      if (variant === null) return { ok: false, error: 'variant_unavailable', variantId };
      if (variant.sale_price_cents === null) return { ok: false, error: 'no_price', variantId };
      const entry = {
        variant,
        price: cents(variant.sale_price_cents),
        cost: costOf(variant, settings),
      };
      variants.set(variantId, entry);
      return entry;
    };

    const lines: PricedLine[] = [];
    for (const item of cmd.items) {
      if (item.kind === 'variant') {
        const entry = await priced(item.variantId);
        if ('error' in entry) return entry;
        lines.push({
          variantId: item.variantId,
          qty: item.qty,
          unitPrice: entry.price,
          unitCostMicro: entry.cost,
          discount: cents(item.discountCents ?? 0),
          bundleId: null,
        });
        continue;
      }
      const bundle = await catalog.findBundleForSale(tx, item.bundleId);
      if (bundle === null || bundle.items.length === 0) {
        return { ok: false, error: 'bundle_unavailable', bundleId: item.bundleId };
      }
      const components: {
        variantId: string;
        unitPrice: Cents;
        qty: number;
        unitCostMicro: number;
      }[] = [];
      for (const component of bundle.items) {
        const entry = await priced(component.variant_id);
        if ('error' in entry) return entry;
        components.push({
          variantId: component.variant_id,
          unitPrice: entry.price,
          qty: component.qty,
          unitCostMicro: entry.cost,
        });
      }
      const kit = kitSaleLines({
        bundleId: bundle.id,
        kitPrice: cents(bundle.price_cents),
        kitQty: item.qty,
        items: components,
      });
      if (!kit.ok) {
        return kit.error === 'invalid_qty'
          ? { ok: false, error: 'invalid_qty' }
          : { ok: false, error: kit.error, bundleId: bundle.id };
      }
      lines.push(...kit.lines);
    }

    // 3. Totais e pagamentos (domínio, sem I/O).
    const totals = saleTotals(lines, cents(cmd.discountCents ?? 0));
    if (!totals.ok) return totals;
    const payments = checkPayments(
      totals.totals.total,
      cmd.payments.map((p) => ({
        method: p.method,
        amount: cents(p.amountCents),
        received:
          p.receivedCents === undefined || p.receivedCents === null ? null : cents(p.receivedCents),
        cardType: p.cardType ?? null,
        installments: p.installments ?? null,
      })),
    );
    if (!payments.ok) return payments;

    // 4. Saldo no local (somado por variante: item solto + kits).
    const needs = aggregateStockLines(lines);
    const short: string[] = [];
    const divergent = new Set<string>();
    for (const need of needs) {
      const check = checkSaleStock({
        balance: await stock.balance(tx, need.variantId, locationId),
        qty: need.qty,
        sellAnyway,
      });
      if (!check.ok) short.push(need.variantId);
      else if (check.divergence) divergent.add(need.variantId);
    }
    if (short.length > 0) return { ok: false, error: 'insufficient_stock', variantIds: short };

    // 5. Tudo conferido: grava (ou tudo entra, ou nada).
    const enqueue = (entity: string, record: { readonly id: string }): Promise<void> =>
      deps.outbox.enqueue({ entity, entityId: record.id, op: 'insert', payload: record }, tx);

    // Continua a sequência da letra (celular trocado) e pula código que já veio no pull (2.5).
    const seq = await deps.devices.nextSaleSeq(tx, device.id, (n) =>
      deps.sales.shortCodeTaken(tx, formatShortCode(device.letter, n)),
    );
    await deps.outbox.enqueue(
      {
        entity: 'devices',
        entityId: device.id,
        op: 'update',
        payload: { id: device.id, last_sale_seq: seq.lastSaleSeq, updated_at: seq.updatedAt },
      },
      tx,
    );

    const sale = await deps.sales.insertSale(tx, {
      id: saleId,
      short_code: formatShortCode(device.letter, seq.lastSaleSeq),
      event_id: eventId,
      customer_origin: optionalText(cmd.customerOrigin),
      subtotal_cents: totals.totals.subtotal,
      discount_cents: totals.totals.discount,
      total_cents: totals.totals.total,
      discount_reason: optionalText(cmd.discountReason),
    });
    await enqueue('sales', sale);

    for (const line of lines) {
      await enqueue(
        'sale_items',
        await deps.sales.insertItem(tx, {
          id: idGen.newId(),
          sale_id: sale.id,
          variant_id: line.variantId,
          bundle_id: line.bundleId,
          qty: line.qty,
          unit_price_cents_snapshot: line.unitPrice,
          unit_cost_micro_snapshot: line.unitCostMicro,
          discount_cents: line.discount,
        }),
      );
    }

    for (const [index, p] of payments.payments.entries()) {
      const input = cmd.payments[index];
      await enqueue(
        'payments',
        await deps.sales.insertPayment(tx, {
          id: idGen.newId(),
          sale_id: sale.id,
          method: p.method,
          amount_cents: p.amount,
          received_cents: p.received,
          change_cents: p.change,
          bank_account: optionalText(input?.bankAccount),
          card_type: p.cardType,
          card_brand: optionalText(input?.cardBrand),
          installments: p.installments,
          external_ref: optionalText(input?.externalRef),
          status: p.status,
        }),
      );
    }

    for (const draft of saleMovements({ locationId, refId: sale.id, lines: needs })) {
      await enqueue(
        'stock_movements',
        await stock.insertMovement(tx, {
          id: idGen.newId(),
          variant_id: draft.variantId,
          location_id: draft.locationId,
          qty: draft.qty,
          type: draft.type,
          ref_type: 'sale',
          ref_id: sale.id,
          reason: divergent.has(draft.variantId) ? SOLD_WITHOUT_STOCK_REASON : draft.reason,
        }),
      );
    }

    return {
      ok: true,
      sale: {
        saleId: sale.id,
        shortCode: sale.short_code,
        totalCents: totals.totals.total,
        changeCents: payments.change,
        divergentVariantIds: [...divergent],
      },
    };
  });
}
