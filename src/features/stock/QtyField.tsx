// Quantidade com − e + (56 px) e o número no meio, que também aceita teclado numérico.
import { parseQtyInput } from './stockText';

export interface QtyFieldProps {
  readonly label: string;
  readonly value: number | null;
  readonly min: number;
  readonly max?: number;
  readonly onChange: (value: number | null) => void;
}

const STEP =
  'toque pressiona foco-chunky border-chunky rounded-chunky shadow-chunky-sm min-h-toque min-w-toque ' +
  'bg-papel font-display text-3xl font-bold text-tinta disabled:bg-cinza disabled:text-tinta-suave disabled:shadow-none';

export function QtyField({ label, value, min, max, onChange }: QtyFieldProps) {
  const current = value ?? min;
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        aria-label={`Menos 1 em ${label}`}
        disabled={current <= min}
        onClick={() => {
          onChange(current - 1);
        }}
        className={STEP}
      >
        −
      </button>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        aria-label={label}
        value={value === null ? '' : String(value)}
        onChange={(event) => {
          onChange(parseQtyInput(event.target.value));
        }}
        className="foco-chunky border-chunky rounded-chunky min-h-toque-lg w-full min-w-0 flex-1 bg-papel text-center font-display text-4xl font-bold text-tinta tabular-nums"
      />
      <button
        type="button"
        aria-label={`Mais 1 em ${label}`}
        disabled={max !== undefined && current >= max}
        onClick={() => {
          onChange(current + 1);
        }}
        className={STEP}
      >
        +
      </button>
    </div>
  );
}
