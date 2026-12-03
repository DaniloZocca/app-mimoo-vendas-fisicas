// Estorno de venda (passo 1.7, CONTEXTO §7.3; D-3). A venda nunca muda: o estorno é um registro
// novo em `sale_voids` com motivo, mais movimentações `sale_void` que devolvem o estoque ao mesmo
// local (`voidSaleMovements` em stock.ts). O "Desfazer" do toast é um estorno com motivo fixo.
import type { PaymentMethod, PaymentStatus } from './sale';

export const UNDO_REASON = 'Desfeita pelo operador';
export const VOID_REASON_MAX = 120;

export type VoidReasonResult =
  | { readonly ok: true; readonly reason: string }
  | { readonly ok: false; readonly error: 'reason_required' | 'reason_too_long' };

export function checkVoidReason(text: string): VoidReasonResult {
  const reason = text.trim();
  if (reason === '') return { ok: false, error: 'reason_required' };
  if (reason.length > VOID_REASON_MAX) return { ok: false, error: 'reason_too_long' };
  return { ok: true, reason };
}

export interface PixCheckInput {
  readonly method: PaymentMethod;
  readonly status: PaymentStatus;
  /** Já tem registro em `payment_confirmations`. */
  readonly confirmed: boolean;
}

/**
 * Pix "a conferir" no histórico e no fechamento (1.8): pendente, sem confirmação e de venda não
 * estornada. O Pix de venda estornada aparece como "estornada", não como a conferir.
 */
export function isPixToCheck(payment: PixCheckInput, saleVoided: boolean): boolean {
  return (
    payment.method === 'pix_static' &&
    payment.status === 'pending_confirmation' &&
    !payment.confirmed &&
    !saleVoided
  );
}
