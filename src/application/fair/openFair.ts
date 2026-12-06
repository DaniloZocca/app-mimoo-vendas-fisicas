// Casos de uso do passo 1.8 (CONTEXTO §7.5; D-30): abrir a feira e levar estoque do Ateliê para ela.
// Abrir = uma transação: a feira (já `open`), o local de estoque dela, o fundo de troco (opcional) e
// a alocação do que foi levado. "Levar mais" no meio da feira usa a mesma alocação. Só INSERT no
// livro-razão; tudo vai para o outbox. Erro de regra volta como `{ ok: false }` sem gravar nada.
import { localDayRange } from '@/domain/localTime';
import { checkFairInput, type FairInput, type FairInputError } from '@/domain/fair';
import { transferMovements, type StockMovementDraft } from '@/domain/stock';
import type { Clock } from '../ports/Clock';
import type { Db } from '../ports/Db';
import type { FairRepo } from '../ports/FairRepo';
import type { IdGen } from '../ports/IdGen';
import type { Outbox } from '../ports/Outbox';
import type { StockRepo } from '../ports/StockRepo';

export interface FairDeps {
  readonly db: Db;
  readonly clock: Clock;
  readonly idGen: IdGen;
  readonly outbox: Outbox;
  readonly fairs: FairRepo;
  readonly stock: StockRepo;
}

export interface TakeLine {
  readonly variantId: string;
  readonly qty: number;
}

export type TakeError =
  | { readonly ok: false; readonly error: 'invalid_qty'; readonly variantId: string }
  | { readonly ok: false; readonly error: 'insufficient_stock'; readonly variantIds: string[] };

export type OpenFairCommand = Omit<FairInput, 'startsOn' | 'endsOn'> & {
  /** Ausente = hoje (dia local do aparelho). */
  readonly startsOn?: string;
  readonly endsOn?: string;
  readonly take: readonly TakeLine[];
};

export type OpenFairResult =
  | { readonly ok: true; readonly eventId: string; readonly takenQty: number }
  | { readonly ok: false; readonly error: FairInputError }
  | { readonly ok: false; readonly error: 'fair_already_open'; readonly name: string }
  | { readonly ok: false; readonly error: 'no_warehouse' }
  | TakeError;

export type TakeStockResult =
  | { readonly ok: true; readonly takenQty: number }
  | { readonly ok: false; readonly error: 'fair_not_open' | 'no_warehouse' }
  | TakeError;

/** Registro novo no outbox (`insert` com a linha gravada), na transação de quem chama. */
export function enqueueInsert(
  deps: Pick<FairDeps, 'outbox'>,
  tx: Db,
  entity: string,
  record: { readonly id: string },
): Promise<void> {
  return deps.outbox.enqueue({ entity, entityId: record.id, op: 'insert', payload: record }, tx);
}

interface AllocationPlan {
  readonly ok: true;
  readonly refId: string;
  readonly movements: readonly StockMovementDraft[];
  readonly takenQty: number;
}

/** Confere as linhas contra o saldo do Ateliê antes de gravar qualquer coisa. */
async function planAllocation(
  deps: FairDeps,
  tx: Db,
  warehouseId: string,
  fairLocationId: string,
  take: readonly TakeLine[],
): Promise<AllocationPlan | TakeError> {
  // Mesma variante duas vezes no comando: soma (a conferência de saldo é do total).
  const lines = new Map<string, number>();
  for (const line of take) {
    if (!Number.isSafeInteger(line.qty) || line.qty <= 0) {
      return { ok: false, error: 'invalid_qty', variantId: line.variantId };
    }
    lines.set(line.variantId, (lines.get(line.variantId) ?? 0) + line.qty);
  }

  const refId = deps.idGen.newId();
  const movements: StockMovementDraft[] = [];
  const short: string[] = [];
  let takenQty = 0;
  for (const [variantId, qty] of lines) {
    const transfer = transferMovements({
      variantId,
      fromLocationId: warehouseId,
      toLocationId: fairLocationId,
      qty,
      sourceBalance: await deps.stock.balance(tx, variantId, warehouseId),
      refId,
      kind: 'allocate',
    });
    if (transfer.ok) {
      movements.push(...transfer.movements);
      takenQty += qty;
    } else short.push(variantId);
  }
  if (short.length > 0) return { ok: false, error: 'insufficient_stock', variantIds: short };
  return { ok: true, refId, movements, takenQty };
}

async function writeAllocation(deps: FairDeps, tx: Db, plan: AllocationPlan): Promise<void> {
  for (const draft of plan.movements) {
    await enqueueInsert(
      deps,
      tx,
      'stock_movements',
      await deps.stock.insertMovement(tx, {
        id: deps.idGen.newId(),
        variant_id: draft.variantId,
        location_id: draft.locationId,
        qty: draft.qty,
        type: draft.type,
        ref_type: 'allocation',
        ref_id: plan.refId,
        reason: null,
      }),
    );
  }
}

export async function openFair(deps: FairDeps, cmd: OpenFairCommand): Promise<OpenFairResult> {
  const now = deps.clock.nowIso();
  const today = localDayRange(now, deps.clock.offsetMinutesAt(now)).date;
  const checked = checkFairInput({
    ...cmd,
    startsOn: cmd.startsOn ?? today,
    endsOn: cmd.endsOn ?? cmd.startsOn ?? today,
  });
  if (!checked.ok) return checked;
  const fair = checked.fair;

  return deps.db.transaction(async (tx): Promise<OpenFairResult> => {
    const open = await deps.fairs.findOpen(tx);
    if (open !== null) return { ok: false, error: 'fair_already_open', name: open.name };
    const warehouseId = await deps.stock.findWarehouseId(tx);
    if (warehouseId === null) return { ok: false, error: 'no_warehouse' };

    const eventId = deps.idGen.newId();
    const locationId = deps.idGen.newId();
    const plan = await planAllocation(deps, tx, warehouseId, locationId, cmd.take);
    if (!plan.ok) return plan;

    const event = await deps.fairs.insert(tx, {
      id: eventId,
      name: fair.name,
      venue: fair.venue,
      city: fair.city,
      starts_on: fair.startsOn,
      ends_on: fair.endsOn,
      booth_cost_cents: fair.boothCostCents,
      travel_cost_cents: fair.travelCostCents,
      status: 'open',
    });
    await enqueueInsert(deps, tx, 'events', event);

    const location = await deps.stock.insertEventLocation(tx, {
      id: locationId,
      type: 'event',
      name: `Feira: ${fair.name}`,
      event_id: event.id,
    });
    await enqueueInsert(deps, tx, 'stock_locations', location);

    if (fair.cashFundCents > 0) {
      await enqueueInsert(
        deps,
        tx,
        'cash_entries',
        await deps.fairs.insertCashEntry(tx, {
          id: deps.idGen.newId(),
          type: 'change_fund',
          amount_cents: fair.cashFundCents,
          bank_account: null,
          note: null,
          event_id: event.id,
        }),
      );
    }

    await writeAllocation(deps, tx, plan);
    return { ok: true, eventId: event.id, takenQty: plan.takenQty };
  });
}

/** "Levar mais" durante a feira aberta. */
export async function takeStock(
  deps: FairDeps,
  cmd: { readonly eventId: string; readonly take: readonly TakeLine[] },
): Promise<TakeStockResult> {
  return deps.db.transaction(async (tx): Promise<TakeStockResult> => {
    const fair = await deps.fairs.findById(tx, cmd.eventId);
    if (fair?.status !== 'open' || fair.location_id === null) {
      return { ok: false, error: 'fair_not_open' };
    }
    const warehouseId = await deps.stock.findWarehouseId(tx);
    if (warehouseId === null) return { ok: false, error: 'no_warehouse' };
    const plan = await planAllocation(deps, tx, warehouseId, fair.location_id, cmd.take);
    if (!plan.ok) return plan;
    await writeAllocation(deps, tx, plan);
    return { ok: true, takenQty: plan.takenQty };
  });
}
