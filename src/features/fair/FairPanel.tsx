// Painel da feira aberta (CONTEXTO §9, RF15): hoje e a feira toda lado a lado, por forma de
// pagamento, mais vendidos, Pix a conferir (1 toque em "Conferir") e as ações Levar mais, Vendas de
// hoje e Fechar feira. Com a barra de abas (1.9), "Fechar feira" fica no fim do painel, longe do polegar
// de quem só quer trocar de aba.
import type { ReactNode } from 'react';
import type { FairReport } from '@/application/fair/fairReport';
import { dayMonth } from '@/domain/fair';
import { formatBRL } from '@/domain/money';
import { Button } from '@/ui/Button.tsx';
import { fairDates } from './fairText';
import { ListCard, PageHeader, StatCard } from './parts.tsx';

export interface FairPanelProps {
  readonly report: FairReport;
  /** Pagamento sendo conferido agora (trava o botão). */
  readonly confirming: string | null;
  readonly onConfirmPix: (paymentId: string) => void;
  readonly onTakeMore: () => void;
  readonly onOpenSales: () => void;
  readonly onClose: () => void;
  /** Barra de abas no pé da tela. */
  readonly tabBar: ReactNode;
}

function salesText(count: number): string {
  return count === 1 ? '1 venda' : `${String(count)} vendas`;
}

export function FairPanel({
  report,
  confirming,
  onConfirmPix,
  onTakeMore,
  onOpenSales,
  onClose,
  tabBar,
}: FairPanelProps) {
  const { fair, result, payments } = report;
  const where = [fair.venue, fair.city].filter((x): x is string => x !== null).join(', ');
  return (
    <div className="flex min-h-dvh flex-col">
      <PageHeader
        title={fair.name}
        subtitle={[fairDates(fair.startsOn, fair.endsOn), ...(where === '' ? [] : [where])].join(
          ' · ',
        )}
      />
      <main className="flex flex-1 flex-col gap-3 px-4 pt-3 pb-[calc(6.5rem+var(--safe-bottom))]">
        <div className="grid grid-cols-2 gap-3">
          <StatCard
            label="Hoje"
            value={formatBRL(report.todayStats.revenueCents)}
            detail={salesText(report.todayStats.salesCount)}
          />
          <StatCard
            label="Feira toda"
            value={formatBRL(result.revenueCents)}
            detail={salesText(result.salesCount)}
          />
        </div>

        <section className="flex flex-col gap-2">
          <h2 className="font-display text-lg font-semibold">
            Pix a conferir
            {report.pixToCheck.length > 0 ? ` (${String(report.pixToCheck.length)})` : ''}
          </h2>
          {report.pixToCheck.length === 0 ? (
            <p className="font-semibold">Nenhum Pix a conferir.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {report.pixToCheck.map((pix) => (
                <li
                  key={pix.paymentId}
                  className="border-chunky rounded-chunky shadow-chunky-sm flex items-center gap-3 bg-alerta px-3 py-2 text-tinta"
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-display text-lg font-semibold tabular-nums">
                      {formatBRL(pix.amountCents)}
                    </span>
                    <span className="truncate text-sm font-bold">
                      {pix.shortCode} ·{' '}
                      {pix.date === report.today ? pix.time : `${dayMonth(pix.date)} ${pix.time}`}
                      {pix.bankAccount === null ? '' : ` · ${pix.bankAccount}`}
                    </span>
                  </span>
                  <Button
                    size="compact"
                    disabled={confirming !== null}
                    aria-label={`Conferir Pix ${pix.shortCode} de ${formatBRL(pix.amountCents)}`}
                    onClick={() => {
                      onConfirmPix(pix.paymentId);
                    }}
                  >
                    {confirming === pix.paymentId ? 'Gravando…' : 'Conferir'}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <ListCard
          title="Por forma de pagamento"
          rows={[
            { label: 'Dinheiro', value: formatBRL(payments.cash) },
            { label: 'Pix', value: formatBRL(payments.pix) },
            { label: 'Débito', value: formatBRL(payments.debit) },
            { label: 'Crédito', value: formatBRL(payments.credit) },
            ...(payments.other > 0 ? [{ label: 'Outro', value: formatBRL(payments.other) }] : []),
            {
              label: 'Dinheiro esperado em caixa',
              value: formatBRL(report.expectedCashCents),
              strong: true,
            },
          ]}
          footnote={
            report.cashFundCents > 0
              ? `Inclui o fundo de troco de ${formatBRL(report.cashFundCents)}.`
              : undefined
          }
        />

        <ListCard
          title="Mais vendidos"
          rows={
            report.top.length === 0
              ? [{ label: 'Nenhuma venda ainda', value: '' }]
              : report.top.map((t, i) => ({
                  label: `${String(i + 1)}. ${t.name}`,
                  value: `${String(t.qty)} un.`,
                }))
          }
        />

        <div className="grid grid-cols-2 gap-3">
          <Button onClick={onOpenSales}>Vendas ›</Button>
          <Button variant="secondary" onClick={onTakeMore}>
            Levar mais
          </Button>
        </div>
        <div className="pt-3">
          <Button variant="primary" size="lg" fullWidth onClick={onClose}>
            Fechar feira
          </Button>
        </div>
      </main>
      {tabBar}
    </div>
  );
}
