// Selo pequeno do histórico (1.7): "estornada" e "a conferir". Texto tinta sobre erro/alerta.
export function Badge({
  tone,
  children,
}: {
  readonly tone: 'erro' | 'alerta';
  readonly children: string;
}) {
  return (
    <span
      className={[
        'rounded-full border-2 border-tinta px-2 text-xs font-bold text-tinta',
        tone === 'erro' ? 'bg-erro' : 'bg-alerta',
      ].join(' ')}
    >
      {children}
    </span>
  );
}
