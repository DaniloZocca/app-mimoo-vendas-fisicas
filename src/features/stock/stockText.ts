// Textos da tela Estoque (1.9): nomes das movimentações, quantidade com sinal, motivos prontos e
// mensagens de erro em frase humana.
import type { StockEntryResult } from '@/application/stock/stockEntries';
import type { StockVariant } from '@/application/stock/stockView';
import type { StockMovementType } from '@/domain/stock';

export const MOVEMENT_LABEL: Record<StockMovementType, string> = {
  production_in: 'Produção',
  sale: 'Venda',
  sale_void: 'Estorno',
  allocate_out: 'Levado à feira',
  allocate_in: 'Chegou do Ateliê',
  return_out: 'Devolvido ao Ateliê',
  return_in: 'Volta da feira',
  adjust: 'Ajuste',
  loss: 'Perda',
};

/** Motivos prontos (proposta aprovada no plano do 1.9); "Outro" abre o texto livre. */
export const ADJUST_REASONS = ['Contagem', 'Erro de lançamento'] as const;
export const LOSS_REASONS = ['Quebrou', 'Defeito', 'Sumiu'] as const;
export const OTHER_REASON = 'Outro';

/** +3, −2 (sinal de menos de verdade, não hífen). */
export function signedQty(qty: number): string {
  if (qty > 0) return `+${String(qty)}`;
  if (qty < 0) return `−${String(-qty)}`;
  return '0';
}

/** "Rosa · P" ou o SKU quando a variação não tem cor nem tamanho. */
export function variantDetail(variant: Pick<StockVariant, 'colorLabel' | 'size' | 'sku'>): string {
  const parts = [variant.colorLabel, variant.size].filter((p): p is string => p !== null);
  return parts.length > 0 ? parts.join(' · ') : variant.sku;
}

/** `aaaa-mm-dd` → `dd/mm`. */
export function shortDate(date: string): string {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
}

/** Só dígitos, até 5 (o teclado numérico do Android ainda deixa colar texto). */
export function parseQtyInput(text: string): number | null {
  const digits = text.replace(/\D/g, '').slice(0, 5);
  return digits === '' ? null : Number(digits);
}

export function piecesText(qty: number): string {
  return qty === 1 || qty === -1 ? `${String(qty)} peça` : `${String(qty)} peças`;
}

/** Diferença que o ajuste vai gravar, para mostrar antes de confirmar. */
export function adjustPreview(balance: number, counted: number): string {
  if (counted === balance) return 'Igual ao saldo: nada a ajustar';
  return `Grava ${signedQty(counted - balance)}`;
}

type StockError = Extract<StockEntryResult, { ok: false }>['error'];

export function stockErrorMessage(error: StockError): string {
  switch (error) {
    case 'invalid_qty':
      return 'Quantidade inválida. Use um número inteiro maior que zero.';
    case 'no_change':
      return 'A contagem é igual ao saldo: nada a ajustar.';
    case 'insufficient_stock':
      return 'A perda é maior que o saldo deste local. Use o Ajuste para corrigir a contagem.';
    case 'reason_required':
      return 'Escolha ou escreva o motivo.';
    case 'reason_too_long':
      return 'Motivo muito longo (até 120 letras).';
    case 'variant_not_found':
      return 'Esta variação não existe mais. Volte e abra de novo.';
    case 'no_warehouse':
      return 'O Ateliê ainda não existe. Importe o catálogo em Ajustes.';
    case 'location_unavailable':
      return 'A feira deste local já fechou. Volte e abra de novo.';
  }
}
