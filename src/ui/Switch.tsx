// Interruptor de liga/desliga (passo 1.12): a linha inteira é o alvo (≥ 56 px), com o estado escrito
// ("Ligado"/"Desligado") e não só pela cor. Cartão branco com texto preto nos três temas.
export interface SwitchProps {
  readonly label: string;
  /** Uma linha curta embaixo do rótulo. */
  readonly hint?: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}

export function Switch({ label, hint, checked, onChange }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => {
        onChange(!checked);
      }}
      className={[
        'toque pressiona foco-chunky border-chunky rounded-chunky shadow-chunky',
        'bg-papel text-tinta min-h-toque flex w-full items-center justify-between gap-3 px-4 py-3',
        'text-left',
      ].join(' ')}
    >
      <span className="flex flex-col">
        <span className="font-display text-lg font-semibold">{label}</span>
        {hint !== undefined && <span className="text-tinta-suave text-sm">{hint}</span>}
      </span>
      <span
        aria-hidden="true"
        className={[
          'border-chunky rounded-chunky-sm font-display shrink-0 px-3 py-1 text-base font-semibold',
          checked ? 'bg-roxo text-papel' : 'bg-cinza text-tinta',
        ].join(' ')}
      >
        {checked ? 'Ligado' : 'Desligado'}
      </span>
    </button>
  );
}
