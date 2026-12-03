// Contas bancárias do pagamento (passo 1.6, D-28): cadastro mínimo em Ajustes. Cada conta tem id
// estável e fica ativa ou inativa; não existe apagar (vendas antigas guardam o nome da hora).
import { useEffect, useId, useState } from 'react';
import type { BankAccountInput, PaymentAccounts } from '@/application/payment/bankAccounts';
import {
  ACCOUNT_METHODS,
  ACCOUNT_NAME_MAX,
  type AccountMethod,
  type BankAccount,
  type BankAccountsResult,
} from '@/domain/bankAccount';
import { Button } from '@/ui/Button.tsx';
import { bankAccountErrorMessage, methodsLabel, METHOD_NAME } from './bankAccountText';

export interface BankAccountsSectionProps {
  readonly loadPaymentAccounts: () => Promise<PaymentAccounts>;
  readonly saveBankAccount: (input: BankAccountInput) => Promise<BankAccountsResult>;
}

interface Draft {
  readonly id?: string;
  readonly name: string;
  readonly methods: readonly AccountMethod[];
  readonly active: boolean;
}

const NEW_DRAFT: Draft = { name: '', methods: ['pix_static'], active: true };

export function BankAccountsSection({
  loadPaymentAccounts,
  saveBankAccount,
}: BankAccountsSectionProps) {
  const [accounts, setAccounts] = useState<readonly BankAccount[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void loadPaymentAccounts().then((loaded) => {
      if (alive) setAccounts(loaded.accounts);
    });
    return () => {
      alive = false;
    };
  }, [loadPaymentAccounts]);

  async function save(): Promise<void> {
    if (draft === null || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await saveBankAccount(draft);
      if (result.ok) {
        setAccounts(result.accounts);
        setDraft(null);
      } else {
        setError(bankAccountErrorMessage(result.error));
      }
    } finally {
      setBusy(false);
    }
  }

  function edit(next: Draft): void {
    setError(null);
    setDraft(next);
  }

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-2xl font-semibold">Contas bancárias</h2>
      <p className="text-texto-suave">
        A conta que recebe aparece no Pix, no cartão e em Outro. Conta usada não se apaga: desative.
      </p>
      {accounts === null ? (
        <p className="text-lg">Carregando contas…</p>
      ) : accounts.length === 0 ? (
        <p className="text-lg">Nenhuma conta cadastrada.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {accounts.map((account) => (
            <li
              key={account.id}
              className={[
                'border-chunky rounded-chunky-sm flex items-center gap-3 py-1 pr-1 pl-3 text-tinta',
                account.active ? 'bg-papel' : 'bg-cinza',
              ].join(' ')}
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-lg font-bold">{account.name}</p>
                <p className="text-sm font-semibold">
                  {account.active ? methodsLabel(account.methods) : 'Desativada'}
                </p>
              </div>
              <Button
                size="compact"
                aria-label={`Editar ${account.name}`}
                onClick={() => {
                  edit({ ...account });
                }}
              >
                Editar
              </Button>
            </li>
          ))}
        </ul>
      )}
      {draft === null ? (
        <Button
          fullWidth
          disabled={accounts === null}
          onClick={() => {
            edit(NEW_DRAFT);
          }}
        >
          Nova conta
        </Button>
      ) : (
        <AccountForm
          draft={draft}
          error={error}
          busy={busy}
          onChange={setDraft}
          onSave={() => void save()}
          onCancel={() => {
            setDraft(null);
            setError(null);
          }}
        />
      )}
    </section>
  );
}

function AccountForm({
  draft,
  error,
  busy,
  onChange,
  onSave,
  onCancel,
}: {
  readonly draft: Draft;
  readonly error: string | null;
  readonly busy: boolean;
  readonly onChange: (draft: Draft) => void;
  readonly onSave: () => void;
  readonly onCancel: () => void;
}) {
  const nameId = useId();
  const editing = draft.id !== undefined;
  return (
    <div className="border-chunky rounded-chunky shadow-chunky flex flex-col gap-3 bg-papel p-4 text-tinta">
      <p className="font-display text-xl font-semibold">
        {editing ? 'Editar conta' : 'Nova conta'}
      </p>
      <label htmlFor={nameId} className="text-lg font-bold">
        Nome (ex.: Nubank PJ)
      </label>
      <input
        id={nameId}
        autoComplete="off"
        maxLength={ACCOUNT_NAME_MAX}
        value={draft.name}
        onChange={(event) => {
          onChange({ ...draft, name: event.target.value });
        }}
        className="foco-chunky border-chunky rounded-chunky-sm min-h-toque bg-papel px-3 text-lg text-tinta"
      />
      <div role="group" aria-label="Vale para" className="flex flex-col gap-2">
        <span className="text-lg font-bold">Vale para</span>
        <div className="flex flex-wrap gap-2">
          {ACCOUNT_METHODS.map((method) => {
            const on = draft.methods.includes(method);
            return (
              <button
                key={method}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  onChange({
                    ...draft,
                    methods: on
                      ? draft.methods.filter((m) => m !== method)
                      : [...draft.methods, method],
                  });
                }}
                className={[
                  'toque pressiona foco-chunky border-chunky rounded-chunky-sm shadow-chunky-sm min-h-toque px-4',
                  'font-display text-lg font-semibold',
                  on ? 'bg-roxo text-papel' : 'bg-papel text-tinta',
                ].join(' ')}
              >
                {METHOD_NAME[method]}
              </button>
            );
          })}
        </div>
      </div>
      {editing && (
        <Button
          fullWidth
          variant={draft.active ? 'neutral' : 'secondary'}
          aria-pressed={!draft.active}
          onClick={() => {
            onChange({ ...draft, active: !draft.active });
          }}
        >
          {draft.active ? 'Desativar conta' : 'Reativar conta'}
        </Button>
      )}
      {error && (
        <p
          role="alert"
          className="border-chunky rounded-chunky-sm bg-erro p-3 font-bold text-tinta"
        >
          {error}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Button onClick={onCancel}>Cancelar</Button>
        <Button variant="primary" disabled={busy} onClick={onSave}>
          {busy ? 'Salvando…' : 'Salvar'}
        </Button>
      </div>
    </div>
  );
}
