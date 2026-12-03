export interface ColorChipProps {
  /**
   * 1 a 3 cores do filamento, em CSS (ex.: '#ff0000'). São dados do catálogo, não tokens: por isso entram por
   * `style`. Cores além da terceira são ignoradas. Vazio (variante sem cor cadastrada): só o nome, sem círculo.
   */
  colors: readonly string[];
  /** Nome da cor/material, sempre escrito: a cor sozinha não basta (daltonismo, sol forte). */
  label: string;
}

const MAX_STRIPES = 3;

/** Faixas verticais com bordas duras (sem degradê suave). */
export function stripesBackground(colors: readonly string[]): string {
  const stripes = colors.slice(0, MAX_STRIPES);
  if (stripes.length === 0) return 'transparent';
  const step = 100 / stripes.length;
  const stops = stripes.map(
    (color, i) => `${color} ${String(i * step)}% ${String((i + 1) * step)}%`,
  );
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

export function ColorChip({ colors, label }: ColorChipProps) {
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 text-sm font-bold text-tinta">
      {colors.length > 0 && (
        <span
          aria-hidden="true"
          className="border-chunky-fino size-5 shrink-0 rounded-full"
          style={{ background: stripesBackground(colors) }}
        />
      )}
      <span className="truncate">{label}</span>
    </span>
  );
}
