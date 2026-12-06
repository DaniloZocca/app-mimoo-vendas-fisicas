// Abrir feira, passo 1 de 2 (CONTEXTO §9, RF14): nome, local, cidade, datas (hoje por padrão), custo
// da banca e do deslocamento e o fundo de troco (opcional, entra no caixa esperado). O passo 2 é
// "Levar estoque".
import { useId, useState, type ReactNode } from 'react';
import { checkFairInput, FAIR_NAME_MAX, type CheckedFair } from '@/domain/fair';
import { Button } from '@/ui/Button.tsx';
import {
  discountText as moneyText,
  parseDiscount as parseMoneyField,
} from '@/features/sell/discount';
import { fairErrorMessage } from './fairText';
import { BottomBar, PageHeader } from './parts.tsx';

export interface OpenFairFormProps {
  /** `aaaa-mm-dd` de hoje no fuso do aparelho. */
  readonly today: string;
  readonly initial: CheckedFair | null;
  readonly onBack: () => void;
  readonly onNext: (fair: CheckedFair) => void;
}

const INPUT =
  'foco-chunky border-chunky rounded-chunky-sm min-h-toque w-full bg-papel px-3 text-lg text-tinta';

function Field({
  label,
  children,
}: {
  readonly label: string;
  readonly children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-bold">
        {label}
      </label>
      {children(id)}
    </div>
  );
}

export function OpenFairForm({ today, initial, onBack, onNext }: OpenFairFormProps) {
  const [name, setName] = useState(initial?.name ?? '');
  const [venue, setVenue] = useState(initial?.venue ?? '');
  const [city, setCity] = useState(initial?.city ?? '');
  const [startsOn, setStartsOn] = useState(initial?.startsOn ?? today);
  const [endsOn, setEndsOn] = useState(initial?.endsOn ?? today);
  const [booth, setBooth] = useState(initial === null ? '' : moneyText(initial.boothCostCents));
  const [travel, setTravel] = useState(initial === null ? '' : moneyText(initial.travelCostCents));
  const [fund, setFund] = useState(initial === null ? '' : moneyText(initial.cashFundCents));
  const [error, setError] = useState<string | null>(null);

  function next(): void {
    const boothCents = parseMoneyField(booth);
    const travelCents = parseMoneyField(travel);
    const fundCents = parseMoneyField(fund);
    if (boothCents === null || travelCents === null || fundCents === null) {
      setError('Confira os valores em reais.');
      return;
    }
    const checked = checkFairInput({
      name,
      venue,
      city,
      startsOn,
      endsOn,
      boothCostCents: boothCents,
      travelCostCents: travelCents,
      cashFundCents: fundCents,
    });
    if (!checked.ok) {
      setError(fairErrorMessage(checked));
      return;
    }
    onNext(checked.fair);
  }

  const money = (label: string, value: string, set: (v: string) => void) => (
    <Field label={label}>
      {(id) => (
        <div className="flex items-center gap-2">
          <span className="font-display text-lg">R$</span>
          <input
            id={id}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0,00"
            value={value}
            aria-invalid={parseMoneyField(value) === null}
            onChange={(event) => {
              set(event.target.value);
            }}
            className={`${INPUT} text-right font-display tabular-nums`}
          />
        </div>
      )}
    </Field>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <PageHeader title="Abrir feira" subtitle="1 de 2 · dados da feira" onBack={onBack} />
      <main className="flex flex-1 flex-col gap-4 px-4 pt-3 pb-[calc(9rem+var(--safe-bottom))]">
        <Field label="Nome da feira">
          {(id) => (
            <input
              id={id}
              value={name}
              maxLength={FAIR_NAME_MAX}
              autoComplete="off"
              placeholder="Ex.: AnimeCon"
              onChange={(event) => {
                setName(event.target.value);
              }}
              className={INPUT}
            />
          )}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Local">
            {(id) => (
              <input
                id={id}
                value={venue}
                autoComplete="off"
                onChange={(event) => {
                  setVenue(event.target.value);
                }}
                className={INPUT}
              />
            )}
          </Field>
          <Field label="Cidade">
            {(id) => (
              <input
                id={id}
                value={city}
                autoComplete="off"
                onChange={(event) => {
                  setCity(event.target.value);
                }}
                className={INPUT}
              />
            )}
          </Field>
          <Field label="Primeiro dia">
            {(id) => (
              <input
                id={id}
                type="date"
                value={startsOn}
                onChange={(event) => {
                  setStartsOn(event.target.value);
                  if (endsOn < event.target.value) setEndsOn(event.target.value);
                }}
                className={INPUT}
              />
            )}
          </Field>
          <Field label="Último dia">
            {(id) => (
              <input
                id={id}
                type="date"
                value={endsOn}
                min={startsOn}
                onChange={(event) => {
                  setEndsOn(event.target.value);
                }}
                className={INPUT}
              />
            )}
          </Field>
        </div>
        {money('Custo da banca', booth, setBooth)}
        {money('Deslocamento', travel, setTravel)}
        {money('Fundo de troco (opcional)', fund, setFund)}
        <p className="text-texto-suave text-sm font-bold">
          O fundo de troco entra no dinheiro esperado em caixa no fechamento.
        </p>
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
        <Button variant="primary" size="lg" fullWidth onClick={next}>
          Escolher o estoque ›
        </Button>
      </BottomBar>
    </div>
  );
}
