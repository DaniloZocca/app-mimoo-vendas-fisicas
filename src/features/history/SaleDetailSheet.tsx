// Detalhe da venda no histórico (passo 1.7): itens com o preço da hora, pagamentos e o estorno.
// Estornar: escolher o motivo (prontos ou "Outro" com texto) e tocar em Estornar; o próprio botão é
// a confirmação (sem "tem certeza?"). No modo Banca (1.10) o estorno vai pedir o PIN do dono.
import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import type { SaleDetail } from '@/application/sales/salesHistory';
import type { VoidSaleCommand, VoidSaleResult } from '@/application/sales/voidSale';
import { formatBRL } from '@/domain/money';
import { checkVoidReason, VOID_REASON_MAX } from '@/domain/saleVoid';
import { BottomSheet } from '@/ui/BottomSheet.tsx';
import { Button } from '@/ui/Button.tsx';
import { Badge } from './Badge.tsx';
import { itemLabel, paymentLabel, VOID_REASON_CHOICES } from './historyText';
import { SALES_HISTORY_KEY } from './keys';

export interface SaleDetailSheetProps {
  readonly saleId: string;
  readonly loadSaleDetail: (saleId: string) => Promise<SaleDetail | null>;
  readonly voidSale: (cmd: VoidSaleCommand) => Promise<VoidSaleResult>;
  /** Estornou (ou já estava estornada): fecha e avisa. */
  readonly onVoided: (shortCode: string) => void;
  readonly onClose: () => void;
}

const OTHER = 'Outro';

export function SaleDetailSheet({
  saleId,
  loadSaleDetail,
  voidSale,
  onVoided,
  onClose,
}: SaleDetailSheetProps) {
  const detail = useQuery({
    queryKey: [...SALES_HISTORY_KEY, 'detail', saleId],
    queryFn: () => loadSaleDetail(saleId),
  });
  const [choice, setChoice] = useState<string | null>(null);
  const [otherText, setOtherText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Trava síncrona: dois toques no Estornar antes do React redesenhar gravam um estorno só.
  const lock = useRef(false);

  const sale = detail.data ?? null;
  const reason = checkVoidReason(choice === OTHER ? otherText : (choice ?? ''));
  const canVoid = sale !== null && sale.voided === null && reason.ok && !busy;

  async function onVoid(): Promise<void> {
    if (sale === null || !reason.ok || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await voidSale({ saleId: sale.id, reason: reason.reason });
      if (result.ok || result.error === 'sale_already_voided') {
        onVoided(sale.shortCode);
        return;
      }
      setError(
        result.error === 'sale_not_found'
          ? 'Venda não encontrada.'
          : `Escreva o motivo (até ${String(VOID_REASON_MAX)} letras).`,
      );
    } catch {
      setError('Não deu para estornar. Nada foi alterado; tente de novo.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const title = sale ? `${sale.shortCode} · ${sale.time}` : 'Venda';
  const footer =
    sale !== null && sale.voided === null ? (
      <Button
        variant="danger"
        size="lg"
        fullWidth
        disabled={!canVoid}
        onClick={() => void onVoid()}
      >
        {busy ? 'Estornando…' : `Estornar ${formatBRL(sale.totalCents)}`}
      </Button>
    ) : undefined;

  return (
    <BottomSheet title={title} onClose={onClose} footer={footer}>
      {detail.isPending && (
        <p role="status" className="text-lg font-semibold">
          Carregando…
        </p>
      )}
      {(detail.isError || (detail.isSuccess && sale === null)) && (
        <p className="text-lg font-semibold">Não deu para ler esta venda.</p>
      )}
      {sale && (
        <>
          {sale.voided && (
            <div className="border-chunky rounded-chunky bg-erro p-3 text-tinta">
              <p className="font-display text-lg font-semibold">Estornada às {sale.voided.time}</p>
              <p className="font-bold">{sale.voided.reason}</p>
            </div>
          )}

          <section className="flex flex-col gap-2" aria-label="Itens">
            {sale.items.map((item, index) => (
              <div
                key={`${item.variantId}-${String(index)}`}
                className="flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-lg leading-tight font-bold">
                    {item.qty}× {item.productName}
                  </p>
                  <p className="text-texto-suave text-sm font-bold">
                    {itemLabel(item)}
                    {item.inKit ? ' · kit' : ''}
                  </p>
                </div>
                <div className="shrink-0 text-right font-display font-semibold tabular-nums">
                  <p>{formatBRL(item.unitPriceCents)}</p>
                  {!item.inKit && item.discountCents > 0 && (
                    <p className="text-texto-suave text-sm">− {formatBRL(item.discountCents)}</p>
                  )}
                </div>
              </div>
            ))}
          </section>

          <section className="border-chunky rounded-chunky flex flex-col gap-1 bg-papel p-3 text-tinta">
            {sale.discountCents > 0 && (
              <>
                <Line label="Subtotal" value={formatBRL(sale.subtotalCents)} />
                <Line
                  label={sale.discountReason ? `Desconto (${sale.discountReason})` : 'Desconto'}
                  value={`− ${formatBRL(sale.discountCents)}`}
                />
              </>
            )}
            <Line label="Total" value={formatBRL(sale.totalCents)} strong />
          </section>

          <section className="flex flex-col gap-2" aria-label="Pagamentos">
            {sale.payments.length === 0 && <p className="font-bold">Sem pagamento (total zero).</p>}
            {sale.payments.map((p, index) => (
              <div
                key={String(index)}
                className="border-chunky rounded-chunky flex flex-col gap-1 bg-papel p-3 text-tinta"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-lg font-semibold">
                    {paymentLabel(p)}
                    {p.toCheck && (
                      <>
                        {' '}
                        <Badge tone="alerta">a conferir</Badge>
                      </>
                    )}
                  </span>
                  <span className="font-display text-lg font-semibold tabular-nums">
                    {formatBRL(p.amountCents)}
                  </span>
                </div>
                {p.receivedCents !== null && p.changeCents !== null && p.changeCents > 0 && (
                  <p className="text-sm font-bold">
                    Recebido {formatBRL(p.receivedCents)} · troco {formatBRL(p.changeCents)}
                  </p>
                )}
                {p.bankAccount && <p className="text-sm font-bold">Conta: {p.bankAccount}</p>}
                {p.externalRef && <p className="text-sm font-bold">NSU: {p.externalRef}</p>}
              </div>
            ))}
          </section>

          {sale.voided === null && (
            <section className="flex flex-col gap-2" aria-label="Estornar">
              <h3 className="text-xl font-semibold">Motivo do estorno</h3>
              <div className="grid grid-cols-2 gap-2">
                {[...VOID_REASON_CHOICES, OTHER].map((option) => {
                  const selected = choice === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setChoice(option);
                        setError(null);
                      }}
                      className={[
                        'toque pressiona foco-chunky border-chunky rounded-chunky shadow-chunky-sm',
                        'min-h-toque px-3 font-display text-base font-semibold leading-tight',
                        selected ? 'bg-roxo text-papel' : 'bg-papel text-tinta',
                      ].join(' ')}
                    >
                      {option}
                    </button>
                  );
                })}
              </div>
              {choice === OTHER && (
                <input
                  type="text"
                  value={otherText}
                  maxLength={VOID_REASON_MAX}
                  placeholder="Escreva o motivo"
                  aria-label="Motivo do estorno"
                  autoFocus
                  onChange={(event) => {
                    setOtherText(event.target.value);
                  }}
                  className="foco-chunky border-chunky rounded-chunky-sm min-h-toque w-full bg-papel px-3 text-lg text-tinta"
                />
              )}
              <p className="text-texto-suave text-sm font-bold">
                O estoque volta para o mesmo local. A venda continua no histórico, marcada como
                estornada.
              </p>
              {error && (
                <p
                  role="alert"
                  className="border-chunky rounded-chunky bg-erro p-3 font-bold text-tinta"
                >
                  {error}
                </p>
              )}
            </section>
          )}
        </>
      )}
    </BottomSheet>
  );
}

function Line({
  label,
  value,
  strong = false,
}: {
  readonly label: string;
  readonly value: string;
  readonly strong?: boolean;
}) {
  return (
    <div
      className={[
        'flex items-center justify-between gap-3 tabular-nums',
        strong ? 'font-display text-xl font-semibold' : 'font-bold',
      ].join(' ')}
    >
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}
