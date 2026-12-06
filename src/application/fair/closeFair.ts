// Casos de uso do passo 1.8 (CONTEXTO §7.5; D-30): fechar a feira e conferir um Pix.
// Fechar = uma transação: a contagem (vem preenchida com a sobra esperada; só muda onde difere) vira
// ajuste "Contagem no fechamento", a sobra contada volta ao Ateliê e a feira passa a `closed`. A
// confirmação de fechar antes do último dia é da tela. Só INSERT no livro-razão; tudo no outbox.
import { closingPlan, COUNT_ADJUST_REASON, fairStockSummary } from '@/domain/fair';
import { adjustMovement, transferMovements, type StockMovementDraft } from '@/domain/stock';
import type { Db } from '../ports/Db';
import type { SalesRepo } from '../ports/SalesRepo';
import { enqueueInsert, type FairDeps } from './openFair';

export interface CloseFairCommand {
  readonly eventId: string;
  /** Só as linhas que o operador mudou; `null` = "Tudo confere". */
  readonly counted: readonly { readonly variantId: string; readonly qty: number }[] | null;
}

export type CloseFairResult =
  | { readonly ok: true; readonly returnedQty: number; readonly countDiffs: number }
  | { readonly ok: false; readonly error: 'fair_not_open' | 'no_warehouse' }
  | {
      readonly ok: false;
      readonly error: 'invalid_count' | 'unknown_variant';
      readonly variantId: string;
    };

interface MovementToWrite {
  readonly draft: StockMovementDraft;
  readonly refType: string | null;
}

export async function closeFair(deps: FairDeps, cmd: CloseFairCommand): Promise<CloseFairResult> {
  return deps.db.transaction(async (tx): Promise<CloseFairResult> => {
    const fair = await deps.fairs.findById(tx, cmd.eventId);
    if (fair?.status !== 'open' || fair.location_id === null) {
      return { ok: false, error: 'fair_not_open' };
    }
    const warehouseId = await deps.stock.findWarehouseId(tx);
    if (warehouseId === null) return { ok: false, error: 'no_warehouse' };

    const ledger = await deps.stock.listMovementsAt(tx, fair.location_id);
    const summary = fairStockSummary(
      ledger.map((m) => ({ variantId: m.variant_id, type: m.type, qty: m.qty, reason: m.reason })),
    );
    const plan = closingPlan(summary, cmd.counted);
    if (!plan.ok) return plan;

    const returnRef = deps.idGen.newId();
    const toWrite: MovementToWrite[] = [];
    let returnedQty = 0;
    let countDiffs = 0;
    for (const line of plan.lines) {
      if (line.diff !== 0) {
        countDiffs += 1;
        toWrite.push({
          draft: adjustMovement({
            variantId: line.variantId,
            locationId: fair.location_id,
            qty: line.diff,
            reason: COUNT_ADJUST_REASON,
          }),
          refType: null,
        });
      }
      if (line.counted > 0) {
        const transfer = transferMovements({
          variantId: line.variantId,
          fromLocationId: fair.location_id,
          toLocationId: warehouseId,
          qty: line.counted,
          sourceBalance: line.counted,
          refId: returnRef,
          kind: 'return',
        });
        // counted > 0, locais diferentes e saldo = contado: a devolução sempre passa.
        if (!transfer.ok) throw new Error(`Devolução recusada: ${transfer.error}`);
        returnedQty += line.counted;
        toWrite.push(...transfer.movements.map((draft) => ({ draft, refType: 'return' })));
      }
    }

    for (const { draft, refType } of toWrite) {
      const movement = await deps.stock.insertMovement(tx, {
        id: deps.idGen.newId(),
        variant_id: draft.variantId,
        location_id: draft.locationId,
        qty: draft.qty,
        type: draft.type,
        ref_type: refType ?? 'event',
        ref_id: refType === null ? fair.id : draft.refId,
        reason: draft.reason,
      });
      await enqueueInsert(deps, tx, 'stock_movements', movement);
    }

    const { updated_at } = await deps.fairs.setStatus(tx, fair.id, 'closed');
    await deps.outbox.enqueue(
      {
        entity: 'events',
        entityId: fair.id,
        op: 'update',
        payload: { id: fair.id, status: 'closed', updated_at },
      },
      tx,
    );
    return { ok: true, returnedQty, countDiffs };
  });
}

export interface ConfirmPixDeps {
  readonly db: Db;
  readonly idGen: FairDeps['idGen'];
  readonly outbox: FairDeps['outbox'];
  readonly sales: SalesRepo;
}

export type ConfirmPixResult =
  | { readonly ok: true; readonly confirmationId: string }
  | {
      readonly ok: false;
      readonly error: 'payment_not_found' | 'not_pending_pix' | 'sale_voided' | 'already_confirmed';
    };

/** "Conferir" um Pix a conferir (1 toque): registro novo em `payment_confirmations`. */
export async function confirmPix(
  deps: ConfirmPixDeps,
  cmd: { readonly paymentId: string },
): Promise<ConfirmPixResult> {
  return deps.db.transaction(async (tx): Promise<ConfirmPixResult> => {
    const payment = await deps.sales.findPaymentToConfirm(tx, cmd.paymentId);
    if (payment === null) return { ok: false, error: 'payment_not_found' };
    if (payment.method !== 'pix_static' || payment.status !== 'pending_confirmation') {
      return { ok: false, error: 'not_pending_pix' };
    }
    if (payment.voided !== 0) return { ok: false, error: 'sale_voided' };
    if (payment.confirmed !== 0) return { ok: false, error: 'already_confirmed' };
    const confirmation = await deps.sales.insertPaymentConfirmation(tx, {
      id: deps.idGen.newId(),
      payment_id: payment.id,
      note: null,
    });
    await enqueueInsert(deps, tx, 'payment_confirmations', confirmation);
    return { ok: true, confirmationId: confirmation.id };
  });
}
