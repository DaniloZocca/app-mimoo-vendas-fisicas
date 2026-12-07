// Casos de uso da tela Estoque (passo 1.9, CONTEXTO §7.4 e §9): entrada de produção, ajuste por
// contagem e perda. Cada um é uma transação: lê o saldo, confere com o domínio e grava uma
// movimentação nova + outbox (só INSERT; o livro-razão nunca muda). Erro de quem digita volta como
// `{ ok: false }` sem gravar nada. Produção entra sempre no Ateliê; ajuste e perda valem no Ateliê
// ou no local da feira aberta.
import {
  planCountAdjust,
  planLoss,
  planProduction,
  type StockEntryError,
  type StockEntryPlan,
} from '@/domain/stock';
import { enqueueInsert } from '../fair/openFair';
import type { CatalogRepo } from '../ports/CatalogRepo';
import type { Clock } from '../ports/Clock';
import type { Db } from '../ports/Db';
import type { FairRepo } from '../ports/FairRepo';
import type { IdGen } from '../ports/IdGen';
import type { Outbox } from '../ports/Outbox';
import type { StockRepo } from '../ports/StockRepo';

export interface StockDeps {
  readonly db: Db;
  readonly clock: Clock;
  readonly idGen: IdGen;
  readonly outbox: Outbox;
  readonly catalog: CatalogRepo;
  readonly stock: StockRepo;
  readonly fairs: FairRepo;
}

/** `ref_type` das movimentações lançadas à mão na tela Estoque. */
export const STOCK_ENTRY_REF_TYPE = 'stock_entry';

export type StockEntryResult =
  | {
      readonly ok: true;
      readonly movementId: string;
      readonly qty: number;
      readonly balance: number;
    }
  | { readonly ok: false; readonly error: StockEntryError }
  | {
      readonly ok: false;
      readonly error: 'variant_not_found' | 'no_warehouse' | 'location_unavailable';
    };

export interface ProductionCommand {
  readonly variantId: string;
  readonly qty: number;
}

export interface CountAdjustCommand {
  readonly variantId: string;
  readonly locationId: string;
  /** Saldo contado (≥ 0); o app grava a diferença para o saldo do livro. */
  readonly counted: number;
  readonly reason: string;
}

export interface LossCommand {
  readonly variantId: string;
  readonly locationId: string;
  readonly qty: number;
  readonly reason: string;
}

type Located =
  | { readonly ok: true; readonly locationId: string }
  | { readonly ok: false; readonly error: 'no_warehouse' | 'location_unavailable' };

/** Ateliê ou o local da feira aberta: os únicos onde a tela lança (feira fechada não muda mais). */
async function checkLocation(deps: StockDeps, tx: Db, locationId: string): Promise<Located> {
  if (locationId === (await deps.stock.findWarehouseId(tx))) return { ok: true, locationId };
  const fair = await deps.fairs.findOpen(tx);
  if (fair?.location_id === locationId) return { ok: true, locationId };
  return { ok: false, error: 'location_unavailable' };
}

async function record(
  deps: StockDeps,
  variantId: string,
  locate: (tx: Db) => Promise<Located>,
  plan: (balance: number, locationId: string) => StockEntryPlan,
): Promise<StockEntryResult> {
  return deps.db.transaction(async (tx): Promise<StockEntryResult> => {
    const variant = await deps.catalog.findVariantForSale(tx, variantId, deps.clock.nowIso());
    if (variant === null) return { ok: false, error: 'variant_not_found' };
    const located = await locate(tx);
    if (!located.ok) return located;
    const balance = await deps.stock.balance(tx, variantId, located.locationId);
    const planned = plan(balance, located.locationId);
    if (!planned.ok) return planned;

    const { movement } = planned;
    const stored = await deps.stock.insertMovement(tx, {
      id: deps.idGen.newId(),
      variant_id: movement.variantId,
      location_id: movement.locationId,
      qty: movement.qty,
      type: movement.type,
      ref_type: STOCK_ENTRY_REF_TYPE,
      ref_id: null,
      reason: movement.reason,
    });
    await enqueueInsert(deps, tx, 'stock_movements', stored);
    return { ok: true, movementId: stored.id, qty: movement.qty, balance: balance + movement.qty };
  });
}

/** Entrada de produção: soma no Ateliê. */
export function recordProduction(
  deps: StockDeps,
  cmd: ProductionCommand,
): Promise<StockEntryResult> {
  return record(
    deps,
    cmd.variantId,
    async (tx) => {
      const warehouseId = await deps.stock.findWarehouseId(tx);
      return warehouseId === null
        ? { ok: false, error: 'no_warehouse' }
        : { ok: true, locationId: warehouseId };
    },
    (_balance, locationId) =>
      planProduction({ variantId: cmd.variantId, locationId, qty: cmd.qty }),
  );
}

/** Ajuste por contagem: grava `contado − saldo` com o motivo. */
export function adjustStock(deps: StockDeps, cmd: CountAdjustCommand): Promise<StockEntryResult> {
  return record(
    deps,
    cmd.variantId,
    (tx) => checkLocation(deps, tx, cmd.locationId),
    (balance, locationId) =>
      planCountAdjust({
        variantId: cmd.variantId,
        locationId,
        balance,
        counted: cmd.counted,
        reason: cmd.reason,
      }),
  );
}

/** Perda: baixa até o saldo do local, com o motivo. */
export function registerLoss(deps: StockDeps, cmd: LossCommand): Promise<StockEntryResult> {
  return record(
    deps,
    cmd.variantId,
    (tx) => checkLocation(deps, tx, cmd.locationId),
    (balance, locationId) =>
      planLoss({
        variantId: cmd.variantId,
        locationId,
        balance,
        qty: cmd.qty,
        reason: cmd.reason,
      }),
  );
}
