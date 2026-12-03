// Campo de desconto em reais. Valor inválido fica marcado e não muda o carrinho.
import { useId, useState } from 'react';
import type { Cents } from '@/domain/money';
import { discountText, parseDiscount } from './discount';

export interface DiscountFieldProps {
  readonly label: string;
  readonly value: Cents;
  readonly onChange: (value: Cents) => void;
}

export function DiscountField({ label, value, onChange }: DiscountFieldProps) {
  const id = useId();
  const [text, setText] = useState(() => discountText(value));
  const invalid = parseDiscount(text) === null;
  return (
    <label htmlFor={id} className="flex items-center gap-2 text-base font-bold">
      <span className="flex-1">{label}</span>
      <span className="font-display text-lg">R$</span>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        placeholder="0,00"
        value={text}
        aria-invalid={invalid}
        onChange={(event) => {
          setText(event.target.value);
          const parsed = parseDiscount(event.target.value);
          if (parsed !== null) onChange(parsed);
        }}
        className={[
          'foco-chunky border-chunky rounded-chunky-sm min-h-toque w-28 px-3 text-right',
          'font-display text-lg tabular-nums text-tinta',
          invalid ? 'bg-erro' : 'bg-papel',
        ].join(' ')}
      />
    </label>
  );
}
