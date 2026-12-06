// Contagem no fechamento (pedido do dono): a lista já vem preenchida com a sobra esperada; só se
// ajusta com − e + onde difere. Sem mudança, o botão é "Tudo confere"; com mudança, segue com as
// diferenças (viram ajuste "Contagem no fechamento").
import { useState } from 'react';
import type { FairReport } from '@/application/fair/fairReport';
import { Button } from '@/ui/Button.tsx';
import { changedCounts } from './fairText';
import { BottomBar, PageHeader, QtyRow } from './parts.tsx';

export interface CountViewProps {
  readonly report: FairReport;
  /** Contagem já feita (voltando do resumo); vazio = tudo como o esperado. */
  readonly counted: ReadonlyMap<string, number>;
  readonly onBack: () => void;
  /** Contado de todas as linhas. */
  readonly onNext: (counted: ReadonlyMap<string, number>) => void;
}

/** Folga do + acima do esperado (achou peça a mais). */
const EXTRA = 999;

export function CountView({ report, counted: initial, onBack, onNext }: CountViewProps) {
  const lines = report.stock.filter((l) => l.expectedLeft !== 0 || l.taken > 0);
  const [counted, setCounted] = useState<ReadonlyMap<string, number>>(initial);
  const qtyOf = (variantId: string, expectedLeft: number): number =>
    counted.get(variantId) ?? Math.max(expectedLeft, 0);
  const diffs = changedCounts(lines, counted).length;
  const byProduct = new Map<string, typeof lines>();
  for (const l of lines) {
    byProduct.set(l.label.productName, [...(byProduct.get(l.label.productName) ?? []), l]);
  }
  const groups = [...byProduct];

  function next(all: boolean): void {
    onNext(
      new Map(
        lines.map((l) => [
          l.variantId,
          all ? Math.max(l.expectedLeft, 0) : qtyOf(l.variantId, l.expectedLeft),
        ]),
      ),
    );
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <PageHeader
        title="Contar a sobra"
        subtitle={`${report.fair.name} · ajuste só o que difere`}
        onBack={onBack}
      />
      <main className="flex flex-1 flex-col gap-2 px-4 pt-3 pb-[calc(10rem+var(--safe-bottom))]">
        {lines.length === 0 && (
          <p className="py-10 text-center text-lg font-semibold">
            Nenhuma peça na feira para contar.
          </p>
        )}
        {groups.map(([productName, group]) => (
          <section key={productName} className="flex flex-col gap-2">
            <h2 className="font-display text-lg font-semibold">{productName}</h2>
            <ul className="flex flex-col gap-2">
              {group.map((l) => {
                const expected = Math.max(l.expectedLeft, 0);
                const qty = qtyOf(l.variantId, l.expectedLeft);
                const diff = qty - expected;
                return (
                  <QtyRow
                    key={l.variantId}
                    title={l.label.detail ?? productName}
                    detail={
                      diff === 0
                        ? `esperado ${String(l.expectedLeft)}`
                        : `esperado ${String(l.expectedLeft)} · ${diff > 0 ? '+' : '−'}${String(Math.abs(diff))}`
                    }
                    qty={qty}
                    max={expected + EXTRA}
                    highlight={diff !== 0}
                    onChange={(value) => {
                      setCounted((prev) => new Map(prev).set(l.variantId, Math.max(value, 0)));
                    }}
                  />
                );
              })}
            </ul>
          </section>
        ))}
      </main>
      <BottomBar>
        {diffs > 0 && (
          <Button
            fullWidth
            onClick={() => {
              setCounted(new Map());
            }}
          >
            Voltar ao esperado
          </Button>
        )}
        <Button
          variant="primary"
          size="lg"
          fullWidth
          onClick={() => {
            next(diffs === 0);
          }}
        >
          {diffs === 0
            ? 'Tudo confere ›'
            : `Seguir com ${String(diffs)} ${diffs === 1 ? 'diferença' : 'diferenças'} ›`}
        </Button>
      </BottomBar>
    </div>
  );
}
