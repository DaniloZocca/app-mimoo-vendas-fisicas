// Teclado de valor da folha Cobrar (1.6): próprio, estilo maquininha (o dígito entra à direita dos
// centavos), para o teclado do Android não cobrir a folha. Teclas de 56 px, ⌫ e Limpar.
export type Digit = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
export type KeypadKey = Digit | 'back' | 'clear';

const ROWS: readonly (readonly KeypadKey[])[] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['clear', '0', 'back'],
];

const LABEL: Partial<Record<KeypadKey, string>> = { clear: 'Limpar', back: '⌫' };
const ARIA: Partial<Record<KeypadKey, string>> = { clear: 'Limpar', back: 'Apagar último dígito' };

export interface MoneyKeypadProps {
  /** Nome do valor que o teclado digita (leitor de tela). */
  readonly label: string;
  readonly onKey: (key: KeypadKey) => void;
}

export function MoneyKeypad({ label, onKey }: MoneyKeypadProps) {
  return (
    <div role="group" aria-label={`Teclado: ${label}`} className="grid grid-cols-3 gap-2">
      {ROWS.flat().map((key) => (
        <button
          key={key}
          type="button"
          aria-label={ARIA[key]}
          onClick={() => {
            onKey(key);
          }}
          className={[
            'toque pressiona foco-chunky border-chunky rounded-chunky-sm shadow-chunky-sm min-h-toque',
            'font-display font-semibold tabular-nums text-tinta',
            key === 'clear' || key === 'back' ? 'bg-rosa-claro text-lg' : 'bg-papel text-2xl',
          ].join(' ')}
        >
          {LABEL[key] ?? key}
        </button>
      ))}
    </div>
  );
}
