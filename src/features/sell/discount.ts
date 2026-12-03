// Campo de desconto em reais (carrinho): vazio = sem desconto; negativo ou ilegível = inválido.
import { cents, parseCents, type Cents } from '@/domain/money';

export function parseDiscount(text: string): Cents | null {
  if (text.trim() === '') return cents(0);
  const value = parseCents(text);
  return value === null || value < 0 ? null : value;
}

/** Cents → "5,00" para o campo (sem "R$"); zero = vazio. */
export function discountText(value: Cents): string {
  if (value === 0) return '';
  return `${String(Math.trunc(value / 100))},${String(value % 100).padStart(2, '0')}`;
}
