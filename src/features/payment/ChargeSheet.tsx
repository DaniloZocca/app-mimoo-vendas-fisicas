// Cobrança (passo 1.5, primeira peça da tela de pagamento): Dinheiro → valor exato → Concluir.
// O 1.6 completa com troco, Pix, cartão, outro e dividir (D-24: o app só registra o pagamento).
import { useState } from 'react';
import type {
  PaymentCommand,
  RegisterSaleError,
  RegisterSaleResult,
} from '@/application/sales/registerSale';
import { formatBRL, type Cents } from '@/domain/money';
import { BottomSheet } from '@/ui/BottomSheet.tsx';
import { Button } from '@/ui/Button.tsx';
import { saleErrorMessage } from './saleError';

export interface ChargeSheetProps {
  readonly totalCents: Cents;
  readonly itemCount: number;
  readonly onClose: () => void;
  /** Grava a venda; `sellAnyway` só vem do "Sim" depois de um erro de saldo. */
  readonly onConclude: (
    payments: readonly PaymentCommand[],
    sellAnyway: boolean,
  ) => Promise<RegisterSaleResult>;
}

type Method = 'cash';

export function ChargeSheet({ totalCents, itemCount, onClose, onConclude }: ChargeSheetProps) {
  const free = totalCents === 0;
  const [method, setMethod] = useState<Method | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<RegisterSaleError | null>(null);
  const ready = free || method !== null;

  async function conclude(sellAnyway: boolean): Promise<void> {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      // Total zero não tem pagamento (§7.3). Dinheiro sem "recebido" = valor exato (sem troco).
      const payments: PaymentCommand[] = free ? [] : [{ method: 'cash', amountCents: totalCents }];
      const result = await onConclude(payments, sellAnyway);
      if (!result.ok) setError(result);
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet
      title="Cobrar"
      onClose={onClose}
      footer={
        <>
          {error && (
            <p
              role="alert"
              className="border-chunky rounded-chunky bg-erro p-3 font-bold text-tinta"
            >
              {saleErrorMessage(error)}
            </p>
          )}
          {error?.error === 'insufficient_stock' && (
            <Button
              variant="secondary"
              fullWidth
              disabled={busy}
              onClick={() => void conclude(true)}
            >
              Vender mesmo assim
            </Button>
          )}
          <Button
            variant="primary"
            size="lg"
            fullWidth
            disabled={!ready || busy}
            onClick={() => void conclude(false)}
          >
            {busy ? 'Gravando…' : 'Concluir'}
          </Button>
        </>
      }
    >
      <p className="text-texto-suave text-lg font-semibold">
        {itemCount === 1 ? '1 item' : `${String(itemCount)} itens`}
      </p>
      <p className="font-display text-5xl font-semibold tabular-nums">{formatBRL(totalCents)}</p>
      {free ? (
        <p className="text-lg">Venda sem valor: não há pagamento a registrar.</p>
      ) : (
        <div role="group" aria-label="Forma de pagamento" className="grid grid-cols-2 gap-3 pt-2">
          <Button
            variant={method === 'cash' ? 'primary' : 'neutral'}
            aria-pressed={method === 'cash'}
            onClick={() => {
              setMethod('cash');
            }}
          >
            Dinheiro
          </Button>
        </div>
      )}
      {method === 'cash' && (
        <p className="text-lg font-semibold">
          Recebido: <span className="font-display tabular-nums">valor exato</span>, sem troco.
        </p>
      )}
    </BottomSheet>
  );
}
