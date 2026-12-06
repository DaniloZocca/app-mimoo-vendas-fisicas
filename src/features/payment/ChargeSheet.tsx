// Folha Cobrar (passo 1.6, CONTEXTO §9 "Cobrança"; D-24: o app só registra o pagamento).
// Dinheiro (exato já marcado: 4 toques), Pix (conta pré-marcada, nasce "a conferir"), Cartão
// (débito/crédito, parcelas só no crédito, NSU opcional), Outro e Dividir. O Concluir trava no
// primeiro toque (ref síncrona) e o id da venda vem de quem abriu a folha: um segundo envio com o
// mesmo id é recusado pelo registerSale sem criar outra venda.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type {
  PaymentCommand,
  RegisterSaleError,
  RegisterSaleResult,
} from '@/application/sales/registerSale';
import {
  accountsFor,
  type AccountMethod,
  type BankAccount,
  type LastAccounts,
} from '@/domain/bankAccount';
import { cents, formatBRL, type Cents } from '@/domain/money';
import type { PaymentMethod } from '@/domain/sale';
import { BottomSheet } from '@/ui/BottomSheet.tsx';
import { Button } from '@/ui/Button.tsx';
import { MoneyKeypad } from '@/ui/MoneyKeypad.tsx';
import {
  cashShortcuts,
  changeOf,
  MAX_INSTALLMENTS,
  newPart,
  partProblem,
  pressKey,
  remainingCents,
  toPaymentCommand,
  usedAccounts,
  type PartDraft,
  type PartProblem,
} from './paymentDraft';
import { saleErrorMessage } from './saleError';

export interface ChargeSheetProps {
  readonly totalCents: Cents;
  readonly itemCount: number;
  /** Contas cadastradas (ativas e inativas) e a última usada em cada forma. */
  readonly accounts: readonly BankAccount[];
  readonly lastAccounts: LastAccounts;
  readonly onClose: () => void;
  /**
   * Grava a venda; `sellAnyway` só vem do "Sim" depois de um erro de saldo. `used` são as contas
   * escolhidas, para continuarem pré-marcadas.
   */
  readonly onConclude: (
    payments: readonly PaymentCommand[],
    sellAnyway: boolean,
    used: readonly { readonly method: AccountMethod; readonly accountId: string }[],
  ) => Promise<RegisterSaleResult>;
}

const METHODS: readonly { readonly method: PaymentMethod; readonly label: string }[] = [
  { method: 'cash', label: 'Dinheiro' },
  { method: 'pix_static', label: 'Pix' },
  { method: 'card_machine', label: 'Cartão' },
  { method: 'other', label: 'Outro' },
];

const METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: 'Dinheiro',
  pix_static: 'Pix',
  card_machine: 'Cartão',
  other: 'Outro',
};

const PROBLEM_TEXT: Record<PartProblem, string> = {
  zero_amount: 'Digite o valor.',
  received_short: 'O recebido é menor que o valor.',
  choose_card_type: 'Escolha débito ou crédito.',
  choose_account: 'Escolha a conta que recebe.',
};

type KeypadTarget = 'amount' | 'received' | null;

function partLabel(part: PartDraft): string {
  if (part.method !== 'card_machine') return METHOD_LABEL[part.method];
  if (part.cardType === 'debit') return 'Débito';
  return part.installments > 1 ? `Crédito ${String(part.installments)}x` : 'Crédito';
}

/** Botão de escolha (forma, nota, conta): roxo quando marcado. */
function Choice({
  selected,
  onClick,
  children,
  label,
}: {
  readonly selected: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
  readonly label?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={label}
      onClick={onClick}
      className={[
        'toque pressiona foco-chunky border-chunky rounded-chunky-sm shadow-chunky-sm min-h-toque min-w-toque px-3',
        'font-display text-lg font-semibold tabular-nums',
        selected ? 'bg-roxo text-papel' : 'bg-papel text-tinta',
      ].join(' ')}
    >
      {children}
    </button>
  );
}

export function ChargeSheet({
  totalCents,
  itemCount,
  accounts,
  lastAccounts,
  onClose,
  onConclude,
}: ChargeSheetProps) {
  const free = totalCents === 0;
  const [split, setSplit] = useState(false);
  /** Pagamento único, ou a parte sendo montada no Dividir. */
  const [current, setCurrent] = useState<PartDraft | null>(null);
  const [parts, setParts] = useState<readonly PartDraft[]>([]);
  const [keypad, setKeypad] = useState<KeypadTarget>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<RegisterSaleError | null>(null);
  // Trava síncrona: dois toques no mesmo quadro veem o estado antigo, a ref não.
  const locked = useRef(false);

  const remaining = remainingCents(totalCents, parts);
  const problem = current === null ? null : partProblem(current, accounts);
  const finalParts: readonly PartDraft[] = split ? parts : current === null ? [] : [current];
  const ready =
    free || (split ? parts.length > 0 && remaining === 0 : current !== null && problem === null);

  function choose(method: PaymentMethod): void {
    setError(null);
    if (split) {
      setCurrent(newPart(method, remaining, accounts, lastAccounts));
      setKeypad('amount');
    } else {
      setCurrent(newPart(method, totalCents, accounts, lastAccounts));
      setKeypad(null);
    }
  }

  function toggleSplit(): void {
    setError(null);
    setSplit(!split);
    setParts([]);
    setCurrent(null);
    setKeypad(null);
  }

  function addPart(): void {
    if (current === null || problem !== null || current.amount > remaining) return;
    setParts([...parts, current]);
    setCurrent(null);
    setKeypad(null);
  }

  async function conclude(sellAnyway: boolean): Promise<void> {
    if (locked.current || !ready) return;
    locked.current = true;
    setBusy(true);
    setError(null);
    try {
      // Total zero não tem pagamento (§7.3).
      const chosen = free ? [] : finalParts;
      const result = await onConclude(
        chosen.map((p) => toPaymentCommand(p, accounts)),
        sellAnyway,
        usedAccounts(chosen, accounts),
      );
      if (!result.ok) {
        setError(result);
        locked.current = false;
      }
    } catch (cause) {
      locked.current = false;
      throw cause;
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
          {split && current !== null && (
            <Button
              variant="secondary"
              fullWidth
              disabled={problem !== null || current.amount > remaining}
              onClick={addPart}
            >
              Adicionar {formatBRL(current.amount)}
            </Button>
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
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-texto-suave text-lg font-semibold">
            {itemCount === 1 ? '1 item' : `${String(itemCount)} itens`}
          </p>
          <p className="font-display text-5xl font-semibold tabular-nums">
            {formatBRL(totalCents)}
          </p>
        </div>
        {!free && (
          <Button
            size="compact"
            variant={split ? 'secondary' : 'neutral'}
            aria-pressed={split}
            onClick={toggleSplit}
          >
            {split ? 'Não dividir' : 'Dividir'}
          </Button>
        )}
      </div>

      {free && <p className="text-lg">Venda sem valor: não há pagamento a registrar.</p>}

      {split && (
        <SplitSummary
          parts={parts}
          remaining={remaining}
          onRemove={(index) => {
            setParts(parts.filter((_, i) => i !== index));
          }}
        />
      )}

      {!free && (!split || remaining > 0) && (
        <div role="group" aria-label="Forma de pagamento" className="grid grid-cols-2 gap-3 pt-2">
          {METHODS.map(({ method, label }) => (
            <Button
              key={method}
              variant={current?.method === method ? 'primary' : 'neutral'}
              aria-pressed={current?.method === method}
              onClick={() => {
                choose(method);
              }}
            >
              {label}
            </Button>
          ))}
        </div>
      )}

      {current !== null && (
        <PartEditor
          part={current}
          split={split}
          remaining={remaining}
          accounts={accounts}
          keypad={keypad}
          onKeypad={setKeypad}
          onChange={setCurrent}
        />
      )}

      {/* A linha do aviso fica reservada: quando o aviso some (ex.: escolheu débito), nada sobe de
          lugar e o próximo toque não cai em outro botão (achado na conferência do 1.8). */}
      {current !== null && (
        <p
          aria-hidden={problem === null}
          className={['text-lg font-bold', problem === null ? 'invisible' : ''].join(' ')}
        >
          {problem === null ? ' ' : PROBLEM_TEXT[problem]}
        </p>
      )}
    </BottomSheet>
  );
}

function SplitSummary({
  parts,
  remaining,
  onRemove,
}: {
  readonly parts: readonly PartDraft[];
  readonly remaining: Cents;
  readonly onRemove: (index: number) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      {parts.length > 0 && (
        <ul aria-label="Partes do pagamento" className="flex flex-col gap-2">
          {parts.map((part, index) => (
            <li
              key={index}
              className="border-chunky rounded-chunky-sm flex items-center gap-2 bg-papel py-1 pr-1 pl-3 text-tinta"
            >
              <span className="flex-1 text-lg font-bold">
                {partLabel(part)}
                {part.method === 'pix_static' && ' (a conferir)'}
              </span>
              <span className="font-display text-xl font-semibold tabular-nums">
                {formatBRL(part.amount)}
              </span>
              <button
                type="button"
                aria-label={`Remover ${partLabel(part)} de ${formatBRL(part.amount)}`}
                onClick={() => {
                  onRemove(index);
                }}
                className="toque pressiona foco-chunky border-chunky rounded-chunky-sm min-h-toque min-w-toque bg-rosa-claro font-display text-xl font-semibold text-tinta"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      <p
        className={[
          'border-chunky rounded-chunky-sm px-3 py-2 font-display text-2xl font-semibold tabular-nums text-tinta',
          remaining === 0 ? 'bg-ok' : 'bg-alerta',
        ].join(' ')}
      >
        {remaining === 0 ? 'Total fechado' : `Falta ${formatBRL(remaining)}`}
      </p>
    </div>
  );
}

function PartEditor({
  part,
  split,
  remaining,
  accounts,
  keypad,
  onKeypad,
  onChange,
}: {
  readonly part: PartDraft;
  readonly split: boolean;
  readonly remaining: Cents;
  readonly accounts: readonly BankAccount[];
  readonly keypad: KeypadTarget;
  readonly onKeypad: (target: KeypadTarget) => void;
  readonly onChange: (part: PartDraft) => void;
}) {
  // Ao escolher a forma, traz os campos dela para a vista (a folha rola; o Concluir fica fixo).
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.scrollIntoView({ block: 'nearest' });
  }, [part.method]);
  return (
    <div ref={box} className="flex flex-col gap-3">
      {split && (
        <button
          type="button"
          aria-pressed={keypad === 'amount'}
          onClick={() => {
            onKeypad('amount');
          }}
          className={[
            'toque foco-chunky border-chunky rounded-chunky-sm flex min-h-toque items-center justify-between px-3 text-tinta',
            keypad === 'amount' ? 'bg-roxo-claro' : 'bg-papel',
          ].join(' ')}
        >
          <span className="text-lg font-bold">Valor desta parte</span>
          <span
            className={[
              'font-display text-2xl font-semibold tabular-nums',
              part.amount > remaining ? 'text-erro' : '',
            ].join(' ')}
          >
            {formatBRL(part.amount)}
          </span>
        </button>
      )}
      {split && part.amount > remaining && (
        <p className="text-lg font-bold">Passou do que falta ({formatBRL(remaining)}).</p>
      )}

      {part.method === 'cash' && (
        <CashFields part={part} keypad={keypad} onKeypad={onKeypad} onChange={onChange} />
      )}
      {part.method === 'pix_static' && (
        <p className="text-lg">
          Fica <strong>a conferir</strong> até o fechamento: confira no app do banco.
        </p>
      )}
      {part.method === 'card_machine' && <CardTypeFields part={part} onChange={onChange} />}
      {part.method !== 'cash' && (
        <AccountPicker method={part.method} part={part} accounts={accounts} onChange={onChange} />
      )}
      {part.method === 'card_machine' && <CardExtraFields part={part} onChange={onChange} />}

      {keypad !== null && (
        <MoneyKeypad
          label={keypad === 'amount' ? 'valor desta parte' : 'valor recebido'}
          onKey={(key) => {
            if (keypad === 'amount') onChange({ ...part, amount: pressKey(part.amount, key) });
            else onChange({ ...part, received: pressKey(part.received ?? cents(0), key) });
          }}
        />
      )}
    </div>
  );
}

function CashFields({
  part,
  keypad,
  onKeypad,
  onChange,
}: {
  readonly part: PartDraft;
  readonly keypad: KeypadTarget;
  readonly onKeypad: (target: KeypadTarget) => void;
  readonly onChange: (part: PartDraft) => void;
}) {
  const typing = keypad === 'received';
  const change = changeOf(part);
  return (
    <>
      <div role="group" aria-label="Recebido" className="flex flex-wrap gap-2">
        <Choice
          selected={part.received === null && !typing}
          onClick={() => {
            onChange({ ...part, received: null });
            onKeypad(null);
          }}
        >
          Exato
        </Choice>
        {cashShortcuts(part.amount).map((note) => (
          <Choice
            key={note}
            selected={part.received === note && !typing}
            onClick={() => {
              onChange({ ...part, received: note });
              onKeypad(null);
            }}
          >
            {formatBRL(note).replace(',00', '')}
          </Choice>
        ))}
        <Choice
          selected={typing}
          onClick={() => {
            onChange({ ...part, received: cents(0) });
            onKeypad('received');
          }}
        >
          Outro valor
        </Choice>
      </div>
      {typing && (
        <p className="flex items-baseline justify-between text-lg font-bold">
          Recebido
          <span className="font-display text-3xl font-semibold tabular-nums">
            {formatBRL(part.received ?? part.amount)}
          </span>
        </p>
      )}
      <div
        aria-live="polite"
        className="border-chunky rounded-chunky flex items-baseline justify-between gap-3 bg-papel px-4 py-2 text-tinta"
      >
        <span className="text-xl font-bold">Troco</span>
        <span className="font-display text-[3.5rem] leading-tight font-semibold tabular-nums">
          {formatBRL(change)}
        </span>
      </div>
    </>
  );
}

function CardTypeFields({
  part,
  onChange,
}: {
  readonly part: PartDraft;
  readonly onChange: (part: PartDraft) => void;
}) {
  return (
    <>
      <div role="group" aria-label="Tipo do cartão" className="grid grid-cols-2 gap-3">
        <Choice
          selected={part.cardType === 'debit'}
          onClick={() => {
            onChange({ ...part, cardType: 'debit' });
          }}
        >
          Débito
        </Choice>
        <Choice
          selected={part.cardType === 'credit'}
          onClick={() => {
            onChange({ ...part, cardType: 'credit' });
          }}
        >
          Crédito
        </Choice>
      </div>
    </>
  );
}

function CardExtraFields({
  part,
  onChange,
}: {
  readonly part: PartDraft;
  readonly onChange: (part: PartDraft) => void;
}) {
  return (
    <>
      {part.cardType === 'credit' && (
        <div className="flex items-center gap-2">
          <span className="flex-1 text-lg font-bold">Parcelas</span>
          <Choice
            selected={false}
            label="Menos uma parcela"
            onClick={() => {
              onChange({ ...part, installments: Math.max(1, part.installments - 1) });
            }}
          >
            −
          </Choice>
          <span
            aria-live="polite"
            className="w-24 text-center font-display text-2xl font-semibold whitespace-nowrap tabular-nums"
          >
            {part.installments === 1 ? 'à vista' : `${String(part.installments)}x`}
          </span>
          <Choice
            selected={false}
            label="Mais uma parcela"
            onClick={() => {
              onChange({
                ...part,
                installments: Math.min(MAX_INSTALLMENTS, part.installments + 1),
              });
            }}
          >
            +
          </Choice>
        </div>
      )}
      <label className="flex items-center gap-3 text-lg font-bold">
        <span className="flex-1">NSU (opcional)</span>
        <input
          inputMode="numeric"
          autoComplete="off"
          maxLength={20}
          value={part.nsu}
          onChange={(event) => {
            onChange({ ...part, nsu: event.target.value });
          }}
          className="foco-chunky border-chunky rounded-chunky-sm min-h-toque w-40 bg-papel px-3 font-display text-lg tabular-nums text-tinta"
        />
      </label>
    </>
  );
}

function AccountPicker({
  method,
  part,
  accounts,
  onChange,
}: {
  readonly method: PaymentMethod;
  readonly part: PartDraft;
  readonly accounts: readonly BankAccount[];
  readonly onChange: (part: PartDraft) => void;
}) {
  const options = accountsFor(accounts, method);
  if (options.length === 0) {
    return (
      <p className="text-texto-suave text-base font-semibold">
        Nenhuma conta para {METHOD_LABEL[method]}: cadastre em Mais → Contas bancárias.
      </p>
    );
  }
  return (
    <div role="group" aria-label="Conta que recebe" className="flex flex-col gap-2">
      <span className="text-lg font-bold">Conta que recebe</span>
      <div className="flex flex-wrap gap-2">
        {options.map((account) => (
          <Choice
            key={account.id}
            selected={part.accountId === account.id}
            onClick={() => {
              onChange({ ...part, accountId: account.id });
            }}
          >
            {account.name}
          </Choice>
        ))}
      </div>
    </div>
  );
}
