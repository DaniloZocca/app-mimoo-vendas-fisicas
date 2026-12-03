// Caso de uso do passo 1.7 (CONTEXTO §7.3; D-3): estorno de venda, pelo "Desfazer" do toast ou pelo
// histórico. Uma transação, só INSERT: grava `sale_voids` com o motivo, devolve ao mesmo local o que
// a venda baixou (movimentações `sale_void` montadas a partir do próprio livro-razão da venda) e põe
// tudo no outbox. A venda e os pagamentos nunca mudam. Erro de regra volta como `{ ok: false }`.
import { checkVoidReason } from '@/domain/saleVoid';
import { voidSaleMovements } from '@/domain/stock';
import type { Clock } from '../ports/Clock';
import type { Db } from '../ports/Db';
import type { IdGen } from '../ports/IdGen';
import type { Outbox } from '../ports/Outbox';
import type { SalesRepo } from '../ports/SalesRepo';
import type { StockRepo } from '../ports/StockRepo';

export interface VoidSaleDeps {
  readonly db: Db;
  readonly clock: Clock;
  readonly idGen: IdGen;
  readonly outbox: Outbox;
  readonly sales: SalesRepo;
  readonly stock: StockRepo;
}

export interface VoidSaleCommand {
  readonly saleId: string;
  readonly reason: string;
}

export type VoidSaleResult =
  | { readonly ok: true; readonly voidId: string; readonly shortCode: string }
  | { readonly ok: false; readonly error: 'reason_required' | 'reason_too_long' }
  | { readonly ok: false; readonly error: 'sale_not_found' }
  /** Toque duplo ou outra tela estornou antes: nada é gravado de novo. */
  | { readonly ok: false; readonly error: 'sale_already_voided'; readonly shortCode: string };

export async function voidSale(deps: VoidSaleDeps, cmd: VoidSaleCommand): Promise<VoidSaleResult> {
  const reason = checkVoidReason(cmd.reason);
  if (!reason.ok) return reason;

  return deps.db.transaction(async (tx): Promise<VoidSaleResult> => {
    const shortCode = await deps.sales.findShortCode(tx, cmd.saleId);
    if (shortCode === null) return { ok: false, error: 'sale_not_found' };
    if ((await deps.sales.findVoid(tx, cmd.saleId)) !== null) {
      return { ok: false, error: 'sale_already_voided', shortCode };
    }

    const enqueue = (entity: string, record: { readonly id: string }): Promise<void> =>
      deps.outbox.enqueue({ entity, entityId: record.id, op: 'insert', payload: record }, tx);

    const saleVoid = await deps.sales.insertVoid(tx, {
      id: deps.idGen.newId(),
      sale_id: cmd.saleId,
      reason: reason.reason,
    });
    await enqueue('sale_voids', saleVoid);

    const sold = await deps.stock.listMovementsByRef(tx, 'sale', cmd.saleId);
    const drafts = voidSaleMovements(
      sold.map((m) => ({
        variantId: m.variant_id,
        locationId: m.location_id,
        qty: m.qty,
        type: m.type,
        refId: m.ref_id,
        reason: m.reason,
      })),
      saleVoid.id,
    );
    for (const draft of drafts) {
      await enqueue(
        'stock_movements',
        await deps.stock.insertMovement(tx, {
          id: deps.idGen.newId(),
          variant_id: draft.variantId,
          location_id: draft.locationId,
          qty: draft.qty,
          type: draft.type,
          ref_type: 'sale_void',
          ref_id: saleVoid.id,
          reason: reason.reason,
        }),
      );
    }

    return { ok: true, voidId: saleVoid.id, shortCode };
  });
}
