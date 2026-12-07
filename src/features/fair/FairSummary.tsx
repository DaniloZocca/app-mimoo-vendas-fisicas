// Resumo da feira (CONTEXTO §7.5, RF16): resultado (faturamento, CMV, lucro bruto e líquido), caixa
// (dinheiro esperado e as outras formas) e o estoque por SKU (levado × vendido × sobra) com as
// divergências. Usado na revisão antes de fechar (com a contagem) e na feira já fechada. No modo
// Banca (1.10, D-32) o lucro e o CMV somem; caixa e divergências continuam.
import type { FairReport, FairStockReportLine } from '@/application/fair/fairReport';
import { formatBRL } from '@/domain/money';
import { Badge } from '@/features/history/Badge.tsx';
import { ListCard, StatCard } from './parts.tsx';

export interface FairSummaryProps {
  readonly report: FairReport;
  /** Revisão antes de fechar: o contado por SKU (padrão = sobra esperada). */
  readonly counted?: ReadonlyMap<string, number>;
  /** Modo Banca: sem lucro nem CMV (RF13). */
  readonly hideProfit?: boolean;
}

function stockText(line: FairStockReportLine, counted: number | undefined): string {
  const parts = [`levou ${String(line.taken)}`, `vendeu ${String(line.sold)}`];
  if (line.voided > 0) parts.push(`estornou ${String(line.voided)}`);
  if (line.adjusted !== 0)
    parts.push(`ajuste ${line.adjusted > 0 ? '+' : ''}${String(line.adjusted)}`);
  if (counted !== undefined) {
    parts.push(
      counted === Math.max(line.expectedLeft, 0)
        ? `sobra ${String(counted)}`
        : `contou ${String(counted)} (esperado ${String(line.expectedLeft)})`,
    );
  } else if (line.returned > 0 || line.countDiff !== 0) {
    parts.push(
      line.countDiff === 0
        ? `voltou ${String(line.returned)}`
        : `voltou ${String(line.returned)} (esperado ${String(line.expectedLeft)})`,
    );
  } else {
    parts.push(`sobra ${String(line.expectedLeft)}`);
  }
  return parts.join(' · ');
}

export function FairSummary({ report, counted, hideProfit = false }: FairSummaryProps) {
  const { result, payments } = report;
  const divergent = report.stock.filter((line) => {
    if (line.soldWithoutStock || line.expectedLeft < 0 || line.countDiff !== 0) return true;
    const c = counted?.get(line.variantId);
    return c !== undefined && c !== Math.max(line.expectedLeft, 0);
  });

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <StatCard
          label="Faturamento"
          value={formatBRL(result.revenueCents)}
          detail={`${String(result.salesCount)} ${result.salesCount === 1 ? 'venda' : 'vendas'}`}
        />
        {!hideProfit && (
          <StatCard
            label="Lucro líquido"
            value={formatBRL(result.netProfitCents)}
            tone={result.netProfitCents < 0 ? 'erro' : 'rosa'}
          />
        )}
        <StatCard label="Dinheiro esperado" value={formatBRL(report.expectedCashCents)} />
        <StatCard
          label="Divergências"
          value={divergent.length}
          tone={divergent.length > 0 ? 'alerta' : 'papel'}
        />
      </div>

      {!hideProfit && (
        <ListCard
          title="Resultado"
          rows={[
            { label: 'Faturamento', value: formatBRL(result.revenueCents) },
            { label: 'Custo das peças (CMV)', value: `− ${formatBRL(result.cmvCents)}` },
            { label: 'Lucro bruto', value: formatBRL(result.grossProfitCents), strong: true },
            { label: 'Banca', value: `− ${formatBRL(result.boothCostCents)}` },
            { label: 'Deslocamento', value: `− ${formatBRL(result.travelCostCents)}` },
            { label: 'Lucro líquido', value: formatBRL(result.netProfitCents), strong: true },
          ]}
          footnote="As taxas da maquininha ainda não entram nesta conta."
        />
      )}

      <ListCard
        title="Caixa"
        rows={[
          { label: 'Dinheiro das vendas', value: formatBRL(payments.cash) },
          { label: 'Fundo de troco', value: formatBRL(report.cashFundCents) },
          { label: 'Dinheiro esperado', value: formatBRL(report.expectedCashCents), strong: true },
          { label: 'Pix', value: formatBRL(payments.pix) },
          { label: 'Débito', value: formatBRL(payments.debit) },
          { label: 'Crédito', value: formatBRL(payments.credit) },
          ...(payments.other > 0 ? [{ label: 'Outro', value: formatBRL(payments.other) }] : []),
        ]}
        footnote={
          result.voidedCount > 0
            ? `${String(result.voidedCount)} ${result.voidedCount === 1 ? 'venda estornada fica' : 'vendas estornadas ficam'} fora das contas.`
            : undefined
        }
      />

      <section className="flex flex-col gap-2">
        <h2 className="font-display text-lg font-semibold">Estoque da feira</h2>
        {report.stock.length === 0 && (
          <p className="font-semibold">Nenhuma peça foi levada para esta feira.</p>
        )}
        <ul className="flex flex-col gap-2">
          {report.stock.map((line) => {
            const isDivergent = divergent.includes(line);
            return (
              <li
                key={line.variantId}
                className={[
                  'border-chunky rounded-chunky shadow-chunky-sm flex flex-col px-3 py-2 text-tinta',
                  isDivergent ? 'bg-alerta' : 'bg-papel',
                ].join(' ')}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="min-w-0 font-bold">
                    {line.label.productName}
                    {line.label.detail === null ? '' : ` · ${line.label.detail}`}
                  </span>
                  {line.soldWithoutStock && <Badge tone="erro">vendeu sem saldo</Badge>}
                </span>
                {/* Espaço entre as linhas para o leitor de tela não juntar as palavras. */}{' '}
                <span className="text-sm font-semibold tabular-nums">
                  {stockText(
                    line,
                    counted?.get(line.variantId) ??
                      (counted ? Math.max(line.expectedLeft, 0) : undefined),
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
