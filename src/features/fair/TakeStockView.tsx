// "Levar estoque" (CONTEXTO §9): − e + por variação, até o saldo do Ateliê, e "Levar tudo". Serve para
// abrir a feira e para "Levar mais" no meio dela.
import { useState } from 'react';
import type { TakeLine } from '@/application/fair/openFair';
import type { TakeProduct } from '@/application/fair/fairReport';
import { Button } from '@/ui/Button.tsx';
import { clampQty, piecesText, takeLines, totalQty } from './fairText';
import { BottomBar, PageHeader, QtyRow } from './parts.tsx';

export interface TakeStockViewProps {
  readonly title: string;
  readonly subtitle: string;
  readonly products: readonly TakeProduct[];
  /** Feira já aberta: mostra também o que já está nela. */
  readonly showAtFair: boolean;
  readonly confirmLabel: (qty: number) => string;
  /** Abrir a feira sem levar nada é permitido; "Levar mais" exige ao menos 1 peça. */
  readonly allowEmpty: boolean;
  readonly busy: boolean;
  readonly error: string | null;
  readonly onBack: () => void;
  readonly onConfirm: (lines: TakeLine[]) => void;
}

export function TakeStockView({
  title,
  subtitle,
  products,
  showAtFair,
  confirmLabel,
  allowEmpty,
  busy,
  error,
  onBack,
  onConfirm,
}: TakeStockViewProps) {
  const [qtys, setQtys] = useState<ReadonlyMap<string, number>>(new Map());
  const total = totalQty(qtys);
  const variants = products.flatMap((p) => p.variants);
  const all = variants.every((v) => (qtys.get(v.id) ?? 0) === v.atelier);

  return (
    <div className="flex min-h-dvh flex-col">
      <PageHeader title={title} subtitle={subtitle} onBack={onBack} />
      <main className="flex flex-1 flex-col gap-3 px-4 pt-3 pb-[calc(10rem+var(--safe-bottom))]">
        {variants.length === 0 ? (
          <p className="py-10 text-center text-lg font-semibold">
            O Ateliê está sem estoque. Dá para abrir a feira e levar depois.
          </p>
        ) : (
          <Button
            fullWidth
            variant="secondary"
            onClick={() => {
              setQtys(all ? new Map() : new Map(variants.map((v) => [v.id, v.atelier])));
            }}
          >
            {all ? 'Zerar a lista' : 'Levar tudo do Ateliê'}
          </Button>
        )}
        {products.map((product) => (
          <section key={product.id} className="flex flex-col gap-2">
            <h2 className="font-display text-lg font-semibold">{product.name}</h2>
            <ul className="flex flex-col gap-2">
              {product.variants.map((v) => (
                <QtyRow
                  key={v.id}
                  title={v.label.detail ?? product.name}
                  detail={[
                    `Ateliê ${String(v.atelier)}`,
                    ...(showAtFair ? [`na feira ${String(v.atFair)}`] : []),
                  ].join(' · ')}
                  qty={qtys.get(v.id) ?? 0}
                  max={v.atelier}
                  onChange={(qty) => {
                    setQtys((prev) => new Map(prev).set(v.id, clampQty(qty, v.atelier)));
                  }}
                />
              ))}
            </ul>
          </section>
        ))}
      </main>
      <BottomBar>
        {error !== null && (
          <p
            role="alert"
            className="border-chunky rounded-chunky bg-erro px-3 py-2 font-bold text-tinta"
          >
            {error}
          </p>
        )}
        <p className="text-center font-bold">{piecesText(total)} para levar</p>
        <Button
          variant="primary"
          size="lg"
          fullWidth
          disabled={busy || (!allowEmpty && total === 0)}
          onClick={() => {
            onConfirm(takeLines(qtys));
          }}
        >
          {busy ? 'Gravando…' : confirmLabel(total)}
        </Button>
      </BottomBar>
    </div>
  );
}
