// Histórico de vendas (passo 1.7, CONTEXTO §9): vendas do dia no fuso do aparelho, mais recentes
// primeiro. Tocar abre o detalhe numa folha, de onde sai o estorno com motivo. Carregada sob demanda
// (React.lazy) em #/vendas; na Fase 1.8 o mesmo histórico entra na aba Feira.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { SaleDetail, SalesDay } from '@/application/sales/salesHistory';
import type { VoidSaleCommand, VoidSaleResult } from '@/application/sales/voidSale';
import { formatBRL } from '@/domain/money';
import { Button } from '@/ui/Button.tsx';
import { useBackHandler } from '@/ui/useBackHandler';
import { Toast } from '@/ui/Toast.tsx';
import { Badge } from './Badge.tsx';
import { dayLabel, paymentsSummary, piecesLabel } from './historyText';
import { SALES_HISTORY_KEY } from './keys';
import { SaleDetailSheet } from './SaleDetailSheet.tsx';

export interface HistoryPageProps {
  readonly loadSalesDay: (daysBack: number) => Promise<SalesDay>;
  readonly loadSaleDetail: (saleId: string) => Promise<SaleDetail | null>;
  readonly voidSale: (cmd: VoidSaleCommand) => Promise<VoidSaleResult>;
  readonly onBack: () => void;
}

const TOAST_MS = 5000;

export default function HistoryPage({
  loadSalesDay,
  loadSaleDetail,
  voidSale,
  onBack,
}: HistoryPageProps) {
  const queryClient = useQueryClient();
  useBackHandler('screen', onBack);
  const [daysBack, setDaysBack] = useState(0);
  const [openSaleId, setOpenSaleId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const day = useQuery({
    queryKey: [...SALES_HISTORY_KEY, 'day', daysBack],
    queryFn: () => loadSalesDay(daysBack),
  });

  useEffect(() => {
    if (toast === null) return;
    const id = window.setTimeout(() => {
      setToast(null);
    }, TOAST_MS);
    return () => {
      window.clearTimeout(id);
    };
  }, [toast]);

  const data = day.data;

  return (
    <div className="flex min-h-dvh flex-col">
      <header
        className={[
          'sticky top-0 z-20 -mt-[var(--safe-top)] bg-fundo px-4 pt-[calc(0.5rem+var(--safe-top))]',
          'border-b-[length:var(--espessura-borda)] border-borda',
        ].join(' ')}
      >
        <div className="flex items-center gap-2 pb-2">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-2xl leading-tight font-bold">Vendas</h1>
            <p className="text-texto-suave truncate text-sm font-bold">
              {data ? dayLabel(data.date, data.daysBack) : '…'}
            </p>
          </div>
          <Button size="compact" onClick={onBack}>
            Voltar
          </Button>
        </div>
        <div className="flex gap-2 pb-2">
          <Button
            size="compact"
            fullWidth
            onClick={() => {
              setDaysBack((d) => d - 1);
            }}
          >
            ‹ Dia anterior
          </Button>
          <Button
            size="compact"
            fullWidth
            disabled={daysBack === 0}
            onClick={() => {
              setDaysBack((d) => Math.min(0, d + 1));
            }}
          >
            Próximo dia ›
          </Button>
        </div>
      </header>

      <main className="flex flex-1 flex-col gap-3 px-4 pt-3 pb-[calc(1.5rem+var(--safe-bottom))]">
        {day.isPending && (
          <p role="status" className="py-10 text-center text-lg font-semibold">
            Carregando vendas…
          </p>
        )}
        {day.isError && (
          <div className="flex flex-col items-center gap-4 py-10 text-center">
            <p className="text-lg font-semibold">Não deu para ler as vendas.</p>
            <Button variant="primary" onClick={() => void day.refetch()}>
              Tentar de novo
            </Button>
          </div>
        )}
        {data && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Stat label={data.validCount === 1 ? 'venda' : 'vendas'} value={data.validCount} />
              <Stat label="total" value={formatBRL(data.totalCents)} />
              {data.pixToCheckCount > 0 && (
                <Stat
                  label={`Pix a conferir (${String(data.pixToCheckCount)})`}
                  value={formatBRL(data.pixToCheckCents)}
                  tone="alerta"
                />
              )}
              {data.voidedCount > 0 && (
                <Stat
                  label={data.voidedCount === 1 ? 'estornada' : 'estornadas'}
                  value={data.voidedCount}
                />
              )}
            </div>
            {data.sales.length === 0 && (
              <p className="py-10 text-center text-lg font-semibold">Nenhuma venda neste dia.</p>
            )}
            <ul className="flex flex-col gap-3">
              {data.sales.map((sale) => {
                const voided = sale.voidReason !== null;
                const toCheck = sale.payments.some((p) => p.toCheck);
                return (
                  <li key={sale.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenSaleId(sale.id);
                      }}
                      className={[
                        'toque pressiona foco-chunky border-chunky rounded-chunky shadow-chunky',
                        'flex min-h-toque w-full items-center gap-3 px-4 py-2 text-left text-tinta',
                        voided ? 'bg-cinza' : 'bg-papel',
                      ].join(' ')}
                    >
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="font-display text-lg font-semibold tabular-nums">
                          {sale.shortCode} · {sale.time}
                        </span>
                        <span className="truncate text-sm font-bold">
                          {piecesLabel(sale.itemQty)} · {paymentsSummary(sale.payments)}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        <span
                          className={[
                            'font-display text-lg font-semibold tabular-nums',
                            voided ? 'line-through' : '',
                          ].join(' ')}
                        >
                          {formatBRL(sale.totalCents)}
                        </span>
                        {voided && <Badge tone="erro">estornada</Badge>}
                        {toCheck && <Badge tone="alerta">a conferir</Badge>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </main>

      {toast && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(1.5rem+var(--safe-bottom))] z-30 flex justify-center px-4">
          <Toast key={toast.id}>{toast.text}</Toast>
        </div>
      )}

      {openSaleId !== null && (
        <SaleDetailSheet
          saleId={openSaleId}
          loadSaleDetail={loadSaleDetail}
          voidSale={voidSale}
          onVoided={(shortCode) => {
            setOpenSaleId(null);
            setToast((prev) => ({ id: (prev?.id ?? 0) + 1, text: `${shortCode} estornada` }));
            void queryClient.invalidateQueries({ queryKey: SALES_HISTORY_KEY });
          }}
          onClose={() => {
            setOpenSaleId(null);
          }}
        />
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  readonly label: string;
  readonly value: string | number;
  readonly tone?: 'alerta';
}) {
  return (
    <div
      className={[
        'border-chunky rounded-chunky shadow-chunky-sm flex flex-col px-3 py-2 text-tinta',
        tone === 'alerta' ? 'bg-alerta' : 'bg-papel',
      ].join(' ')}
    >
      <span className="font-display text-2xl font-semibold tabular-nums">{value}</span>
      <span className="text-sm font-bold">{label}</span>
    </div>
  );
}
