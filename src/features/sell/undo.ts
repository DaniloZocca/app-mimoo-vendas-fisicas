// "Desfazer" do toast da venda (passo 1.7, CONTEXTO §7.3): estorna com "Desfeita pelo operador" e
// devolve o carrinho como estava, mas só se o carrinho atual estiver vazio. Se o próximo cliente já
// começou, o carrinho dele fica e o toast avisa (pedido do dono).
import type { VoidSaleResult } from '@/application/sales/voidSale';

export interface UndoOutcome {
  /** Devolver ao carrinho os itens da venda desfeita. */
  readonly restore: boolean;
  readonly tone: 'ok' | 'erro';
  readonly text: string;
}

/** `result` null = o estorno lançou erro (banco). */
export function undoOutcome(
  shortCode: string,
  result: VoidSaleResult | null,
  cartEmpty: boolean,
): UndoOutcome {
  if (result?.ok === true) {
    return cartEmpty
      ? { restore: true, tone: 'ok', text: `${shortCode} desfeita` }
      : { restore: false, tone: 'ok', text: `${shortCode} desfeita (carrinho atual mantido)` };
  }
  if (result?.error === 'sale_already_voided') {
    return { restore: false, tone: 'ok', text: `${shortCode} já estava desfeita` };
  }
  return {
    restore: false,
    tone: 'erro',
    text: `Não deu para desfazer ${shortCode}. Estorne em Vendas.`,
  };
}
