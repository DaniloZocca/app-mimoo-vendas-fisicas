// Textos do histórico de vendas (passo 1.7): formas de pagamento, dia e itens.
import type { CardType, PaymentMethod } from '@/domain/sale';

const METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: 'Dinheiro',
  pix_static: 'Pix',
  card_machine: 'Cartão',
  other: 'Outro',
};

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const;

/** Motivos prontos do estorno; "Outro" abre um campo de texto. */
export const VOID_REASON_CHOICES = ['Cliente desistiu', 'Registrei errado', 'Peça com defeito'];

export function paymentLabel(p: {
  readonly method: PaymentMethod;
  readonly cardType: CardType | null;
  readonly installments?: number | null;
}): string {
  if (p.method !== 'card_machine') return METHOD_LABEL[p.method];
  if (p.cardType === 'debit') return 'Débito';
  const n = p.installments ?? 1;
  return n > 1 ? `Crédito ${String(n)}x` : 'Crédito';
}

/** "Dinheiro + Pix" (formas sem repetir, na ordem). */
export function paymentsSummary(
  payments: readonly { readonly method: PaymentMethod; readonly cardType: CardType | null }[],
): string {
  const labels = [...new Set(payments.map((p) => paymentLabel(p)))];
  return labels.length === 0 ? 'Sem pagamento' : labels.join(' + ');
}

export function piecesLabel(qty: number): string {
  return qty === 1 ? '1 peça' : `${String(qty)} peças`;
}

/** `aaaa-mm-dd` (dia local) → "Hoje · qui 03/12", "Ontem · qua 02/12" ou "dom 29/11/2026". */
export function dayLabel(date: string, daysBack: number): string {
  const [y = 0, m = 1, d = 1] = date.split('-').map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] ?? '';
  const dd = String(d).padStart(2, '0');
  const mm = String(m).padStart(2, '0');
  if (daysBack === 0) return `Hoje · ${weekday} ${dd}/${mm}`;
  if (daysBack === -1) return `Ontem · ${weekday} ${dd}/${mm}`;
  return `${weekday} ${dd}/${mm}/${String(y)}`;
}

export function itemLabel(item: {
  readonly size: string | null;
  readonly colorLabel: string | null;
  readonly sku: string;
}): string {
  const parts = [item.size, item.colorLabel].filter((p): p is string => p !== null && p !== '');
  return parts.length === 0 ? item.sku : parts.join(' · ');
}
