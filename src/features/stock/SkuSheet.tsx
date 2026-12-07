// Folha do SKU na tela Estoque (1.9, CONTEXTO §9 e RF08/RF09): saldo por local, as três ações
// (Entrada de produção, Ajuste, Perda) e o histórico do SKU. Cada ação é um formulário na própria
// folha; ao gravar, volta para o saldo e o histórico já relidos, com a confirmação no topo.
import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import type {
  CountAdjustCommand,
  LossCommand,
  ProductionCommand,
  StockEntryResult,
} from '@/application/stock/stockEntries';
import type { StockHistoryEntry, StockLocation, StockVariant } from '@/application/stock/stockView';
import { BottomSheet } from '@/ui/BottomSheet.tsx';
import { Button } from '@/ui/Button.tsx';
import { ColorChip } from '@/ui/ColorChip.tsx';
import { STOCK_KEY } from './keys';
import { QtyField } from './QtyField.tsx';
import {
  ADJUST_REASONS,
  adjustPreview,
  LOSS_REASONS,
  MOVEMENT_LABEL,
  OTHER_REASON,
  piecesText,
  shortDate,
  signedQty,
  stockErrorMessage,
  variantDetail,
} from './stockText';

export interface SkuSheetActions {
  readonly loadSkuHistory: (variantId: string) => Promise<StockHistoryEntry[]>;
  readonly recordProduction: (cmd: ProductionCommand) => Promise<StockEntryResult>;
  readonly adjustStock: (cmd: CountAdjustCommand) => Promise<StockEntryResult>;
  readonly registerLoss: (cmd: LossCommand) => Promise<StockEntryResult>;
}

export interface SkuSheetProps extends SkuSheetActions {
  readonly productName: string;
  readonly variant: StockVariant;
  readonly warehouse: StockLocation;
  readonly fair: StockLocation | null;
  /** Modo Banca (1.10, D-32): só consulta (saldo e histórico), sem Entrada, Ajuste e Perda. */
  readonly banca: boolean;
  /** Depois de gravar: a tela relê os saldos (e Vender/Feira). */
  readonly onSaved: () => Promise<void>;
  readonly onClose: () => void;
}

type Mode = 'view' | 'production' | 'adjust' | 'loss';

const MODE_TITLE: Record<Exclude<Mode, 'view'>, string> = {
  production: 'Entrada de produção',
  adjust: 'Ajuste',
  loss: 'Perda',
};

function balanceAt(variant: StockVariant, locationId: string, warehouse: StockLocation): number {
  return locationId === warehouse.id ? variant.warehouse : (variant.fair ?? 0);
}

function savedText(mode: Exclude<Mode, 'view'>, qty: number, where: string): string {
  if (mode === 'production') return `Entrada de ${piecesText(qty)} no ${where}`;
  if (mode === 'adjust') return `Ajuste de ${signedQty(qty)} em ${where}`;
  return `Perda de ${piecesText(-qty)} em ${where}`;
}

export function SkuSheet(props: SkuSheetProps) {
  const { variant, warehouse, fair } = props;
  const [mode, setMode] = useState<Mode>('view');
  // Com feira aberta, ajuste e perda começam na feira (onde a banca está); a produção é no Ateliê.
  const [locationId, setLocationId] = useState(fair?.id ?? warehouse.id);
  const [qty, setQty] = useState<number | null>(1);
  const [reason, setReason] = useState<string | null>(null);
  const [otherText, setOtherText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Trava síncrona: toque duplo em "Gravar" não grava duas vezes.
  const lock = useRef(false);

  const history = useQuery({
    queryKey: [...STOCK_KEY, 'history', variant.id],
    queryFn: () => props.loadSkuHistory(variant.id),
    // Vendas e feira gravam sem invalidar esta leitura: relê sempre que a folha abre.
    refetchOnMount: 'always',
  });

  const locations = fair === null ? [warehouse] : [warehouse, fair];
  const balance = balanceAt(variant, locationId, warehouse);
  const locationName = (id: string) => (id === warehouse.id ? warehouse.name : (fair?.name ?? ''));

  function start(next: Exclude<Mode, 'view'>): void {
    const where = next === 'production' ? warehouse.id : (fair?.id ?? warehouse.id);
    setMode(next);
    setLocationId(where);
    setQty(next === 'adjust' ? Math.max(0, balanceAt(variant, where, warehouse)) : 1);
    setReason(null);
    setOtherText('');
    setError(null);
    setSaved(null);
  }

  function pickLocation(id: string): void {
    setLocationId(id);
    if (mode === 'adjust') setQty(Math.max(0, balanceAt(variant, id, warehouse)));
    setError(null);
  }

  const chosenReason = reason === OTHER_REASON ? otherText : (reason ?? '');

  async function save(): Promise<void> {
    if (lock.current || mode === 'view') return;
    if (qty === null) {
      setError(stockErrorMessage('invalid_qty'));
      return;
    }
    lock.current = true;
    setBusy(true);
    setError(null);
    const current = mode;
    try {
      const result =
        current === 'production'
          ? await props.recordProduction({ variantId: variant.id, qty })
          : current === 'adjust'
            ? await props.adjustStock({
                variantId: variant.id,
                locationId,
                counted: qty,
                reason: chosenReason,
              })
            : await props.registerLoss({
                variantId: variant.id,
                locationId,
                qty,
                reason: chosenReason,
              });
      if (result.ok) {
        await props.onSaved();
        await history.refetch();
        setSaved(
          `${savedText(current, result.qty, locationName(current === 'production' ? warehouse.id : locationId))} · saldo ${String(result.balance)}`,
        );
        setMode('view');
      } else {
        setError(stockErrorMessage(result.error));
      }
    } catch {
      setError('Não deu para gravar. Nada foi alterado; tente de novo.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const title = `${props.productName} · ${variantDetail(variant)}`;

  if (mode === 'view') {
    return (
      <BottomSheet title={props.productName} onClose={props.onClose}>
        {/* O chip escreve em tinta: num fundo de papel para ler também no tema Noite. */}
        <span className="border-chunky-fino rounded-chunky-sm self-start bg-papel px-2 py-1">
          <ColorChip colors={variant.swatch} label={variantDetail(variant)} />
        </span>
        {saved !== null && (
          <p
            role="status"
            className="border-chunky rounded-chunky bg-ok px-3 py-2 font-bold text-tinta"
          >
            {saved}
          </p>
        )}
        <div className={fair === null ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-2 gap-3'}>
          {locations.map((loc) => {
            const n = balanceAt(variant, loc.id, warehouse);
            return (
              <div
                key={loc.id}
                className={[
                  'border-chunky rounded-chunky shadow-chunky-sm flex min-w-0 flex-col px-3 py-2 text-tinta',
                  n < 0 ? 'bg-erro' : n === 0 ? 'bg-cinza' : 'bg-papel',
                ].join(' ')}
              >
                <span className="truncate text-sm font-bold">{loc.name}</span>
                <span className="font-display text-3xl font-semibold tabular-nums">{n}</span>
              </div>
            );
          })}
        </div>
        {!props.banca && (
          <div className="flex flex-col gap-3">
            <Button
              variant="primary"
              fullWidth
              onClick={() => {
                start('production');
              }}
            >
              Entrada de produção
            </Button>
            <div className="grid grid-cols-2 gap-3">
              <Button
                onClick={() => {
                  start('adjust');
                }}
              >
                Ajuste
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  start('loss');
                }}
              >
                Perda
              </Button>
            </div>
          </div>
        )}
        <section className="flex flex-col gap-2 pt-2">
          <h3 className="font-display text-lg font-semibold">Histórico</h3>
          {history.isPending && <p role="status">Carregando…</p>}
          {history.isError && <p>Não deu para ler o histórico.</p>}
          {history.data?.length === 0 && <p className="font-semibold">Nenhuma movimentação.</p>}
          <ul className="flex flex-col">
            {history.data?.map((entry) => (
              <li
                key={entry.id}
                className="flex items-start gap-3 border-b-2 border-cinza py-2 last:border-b-0"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-bold">
                    {MOVEMENT_LABEL[entry.type]}
                    {entry.saleCode === null ? '' : ` · ${entry.saleCode}`}
                  </span>
                  <span className="text-texto-suave text-sm font-semibold">
                    {shortDate(entry.date)} {entry.time} · {entry.locationName}
                    {entry.deviceLetter === null ? '' : ` · aparelho ${entry.deviceLetter}`}
                  </span>
                  {entry.reason !== null && (
                    <span className="text-sm font-semibold">{entry.reason}</span>
                  )}
                </span>
                <span className="font-display text-xl font-semibold tabular-nums">
                  {signedQty(entry.qty)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </BottomSheet>
    );
  }

  const reasons = mode === 'adjust' ? ADJUST_REASONS : mode === 'loss' ? LOSS_REASONS : null;
  const canSave =
    !busy &&
    qty !== null &&
    (mode !== 'adjust' || qty !== balance) &&
    (mode !== 'loss' || (qty >= 1 && qty <= balance)) &&
    (reasons === null || chosenReason.trim() !== '');

  return (
    <BottomSheet
      title={MODE_TITLE[mode]}
      onClose={() => {
        setMode('view');
        setError(null);
      }}
      footer={
        <>
          {error !== null && (
            <p
              role="alert"
              className="border-chunky rounded-chunky bg-erro px-3 py-2 font-bold text-tinta"
            >
              {error}
            </p>
          )}
          <Button
            variant="primary"
            size="lg"
            fullWidth
            disabled={!canSave}
            onClick={() => void save()}
          >
            {busy
              ? 'Gravando…'
              : mode === 'production'
                ? `Entrar ${piecesText(qty ?? 0)} no ${warehouse.name}`
                : mode === 'adjust'
                  ? 'Gravar ajuste'
                  : `Registrar perda de ${piecesText(qty ?? 0)}`}
          </Button>
        </>
      }
    >
      <p className="font-bold">{title}</p>
      {mode !== 'production' && locations.length > 1 && (
        <div role="radiogroup" aria-label="Local" className="grid grid-cols-2 gap-3">
          {locations.map((loc) => {
            const active = loc.id === locationId;
            return (
              <button
                key={loc.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  pickLocation(loc.id);
                }}
                className={[
                  'toque pressiona foco-chunky border-chunky rounded-chunky shadow-chunky-sm min-h-toque min-w-0 px-2',
                  'truncate font-display text-lg font-semibold',
                  active ? 'bg-roxo text-papel' : 'bg-papel text-tinta',
                ].join(' ')}
              >
                {loc.name} · {balanceAt(variant, loc.id, warehouse)}
              </button>
            );
          })}
        </div>
      )}
      {mode === 'production' && (
        <p className="font-semibold">
          Hoje no {warehouse.name}: {variant.warehouse}. A produção entra sempre no {warehouse.name}
          .
        </p>
      )}
      {mode === 'adjust' && (
        <p className="font-semibold">
          Saldo em {locationName(locationId)}: {balance}. Quantas peças você contou?
        </p>
      )}
      {mode === 'loss' && (
        <p className="font-semibold">
          Saldo em {locationName(locationId)}: {balance}. Quantas peças se perderam?
        </p>
      )}
      <QtyField
        label={mode === 'adjust' ? 'Saldo contado' : 'Quantidade'}
        value={qty}
        min={mode === 'adjust' ? 0 : 1}
        max={mode === 'loss' ? Math.max(1, balance) : undefined}
        onChange={(next) => {
          setQty(next);
          setError(null);
        }}
      />
      {mode === 'adjust' && qty !== null && (
        <p className="text-center font-display text-xl font-semibold" aria-live="polite">
          {adjustPreview(balance, qty)}
        </p>
      )}
      {mode === 'loss' && balance <= 0 && (
        <p className="font-semibold">
          Sem saldo neste local: use o Ajuste para corrigir a contagem.
        </p>
      )}
      {reasons !== null && (
        <fieldset className="flex flex-col gap-2">
          <legend className="pb-2 font-bold">Motivo</legend>
          <div className="flex flex-wrap gap-2">
            {[...reasons, OTHER_REASON].map((option) => {
              const active = option === reason;
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setReason(option);
                    setError(null);
                  }}
                  className={[
                    'toque pressiona foco-chunky border-chunky rounded-chunky shadow-chunky-sm min-h-toque px-4',
                    'font-display text-lg font-semibold',
                    active ? 'bg-roxo text-papel' : 'bg-papel text-tinta',
                  ].join(' ')}
                >
                  {option}
                </button>
              );
            })}
          </div>
          {reason === OTHER_REASON && (
            <input
              type="text"
              aria-label="Outro motivo"
              placeholder="Escreva o motivo"
              maxLength={120}
              value={otherText}
              onChange={(event) => {
                setOtherText(event.target.value);
              }}
              className="foco-chunky border-chunky rounded-chunky-sm min-h-toque w-full bg-papel px-3 text-lg text-tinta"
            />
          )}
        </fieldset>
      )}
    </BottomSheet>
  );
}
