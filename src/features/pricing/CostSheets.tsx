// Folhas de Parâmetros e Filamentos em Preços e custos (1.10, CONTEXTO §6 e §9). Parâmetros novos
// viram uma versão nova valendo a partir de agora (a vigente nunca muda); o preço por kg do
// filamento muda o custo das próximas vendas (as antigas guardam o custo no snapshot).
import { useRef, useState } from 'react';
import type {
  PricingFilament,
  PricingResult,
  SetFilamentPriceCommand,
} from '@/application/pricing/pricing';
import type { CostSettings } from '@/domain/cost';
import { formatBRL } from '@/domain/money';
import {
  checkCostSettings,
  costSettingsText,
  parsePricePerKg,
  type CostSettingsField,
  type CostSettingsText,
} from '@/domain/pricing';
import { discountText as moneyText } from '@/features/sell/discount';
import { BottomSheet } from '@/ui/BottomSheet.tsx';
import { Button } from '@/ui/Button.tsx';
import { invalidFieldMessage, pricingErrorMessage, SETTINGS_FIELD_LABEL } from './pricingText';
import { ErrorNote, Field, INPUT, SavedNote } from './VariantPriceSheet.tsx';

/** Grava com trava síncrona (toque duplo não grava duas vezes) e devolve a mensagem de erro. */
function useWrite(onSaved: () => Promise<void>) {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(write: () => Promise<PricingResult>): Promise<boolean> {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await write();
      if (!result.ok) {
        setError(pricingErrorMessage(result.error));
        return false;
      }
      await onSaved();
      return true;
    } catch {
      setError('Não deu para gravar. Nada foi alterado; tente de novo.');
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return { busy, error, setError, run };
}

const SETTINGS_FIELDS: readonly CostSettingsField[] = [
  'kwhPrice',
  'printerKwhPerHour',
  'laborPerHour',
  'marginPercent',
];

export function CostSettingsSheet({
  settings,
  saveCostSettings,
  onSaved,
  onClose,
}: {
  readonly settings: CostSettings;
  readonly saveCostSettings: (settings: CostSettings) => Promise<PricingResult>;
  readonly onSaved: () => Promise<void>;
  readonly onClose: () => void;
}) {
  const [text, setText] = useState<CostSettingsText>(costSettingsText(settings));
  const write = useWrite(onSaved);

  function save(): void {
    const checked = checkCostSettings(text);
    if (!checked.ok) {
      write.setError(invalidFieldMessage(SETTINGS_FIELD_LABEL[checked.field]));
      return;
    }
    void write
      .run(() => saveCostSettings(checked.settings))
      .then((ok) => {
        if (ok) onClose();
      });
  }

  return (
    <BottomSheet
      title="Parâmetros de custo"
      onClose={onClose}
      footer={
        <>
          <ErrorNote text={write.error} />
          <Button variant="primary" size="lg" fullWidth disabled={write.busy} onClick={save}>
            {write.busy ? 'Gravando…' : 'Salvar parâmetros'}
          </Button>
        </>
      }
    >
      <p className="font-semibold">
        Valem a partir de agora para o custo e o sugerido. As vendas antigas não mudam.
      </p>
      {SETTINGS_FIELDS.map((field) => (
        <Field key={field} label={SETTINGS_FIELD_LABEL[field]}>
          {(id) => (
            <input
              id={id}
              inputMode="decimal"
              autoComplete="off"
              value={text[field]}
              onChange={(event) => {
                setText({ ...text, [field]: event.target.value });
                write.setError(null);
              }}
              className={`${INPUT} text-right font-display tabular-nums`}
            />
          )}
        </Field>
      ))}
    </BottomSheet>
  );
}

export function FilamentsSheet({
  filaments,
  setFilamentPrice,
  onSaved,
  onClose,
}: {
  readonly filaments: readonly PricingFilament[];
  readonly setFilamentPrice: (cmd: SetFilamentPriceCommand) => Promise<PricingResult>;
  readonly onSaved: () => Promise<void>;
  readonly onClose: () => void;
}) {
  const [editing, setEditing] = useState<PricingFilament | null>(null);
  const [priceText, setPriceText] = useState('');
  const [saved, setSaved] = useState<string | null>(null);
  const write = useWrite(onSaved);

  if (editing !== null) {
    const price = parsePricePerKg(priceText);
    return (
      <BottomSheet
        title="Preço do filamento"
        onClose={() => {
          setEditing(null);
          write.setError(null);
        }}
        footer={
          <>
            <ErrorNote text={write.error} />
            <Button
              variant="primary"
              size="lg"
              fullWidth
              disabled={write.busy || price === null}
              onClick={() => {
                if (price === null) return;
                void write
                  .run(() => setFilamentPrice({ filamentId: editing.id, pricePerKgCents: price }))
                  .then((ok) => {
                    if (!ok) return;
                    setSaved(`${editing.label}: ${formatBRL(price)}/kg.`);
                    setEditing(null);
                  });
              }}
            >
              {write.busy ? 'Gravando…' : 'Salvar preço'}
            </Button>
          </>
        }
      >
        <p className="font-bold">{editing.label}</p>
        <Field label="Preço por kg (R$)">
          {(id) => (
            <input
              id={id}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0,00"
              value={priceText}
              aria-invalid={price === null}
              onChange={(event) => {
                setPriceText(event.target.value);
                write.setError(null);
              }}
              className={`${INPUT} text-right font-display text-2xl tabular-nums`}
            />
          )}
        </Field>
        <p className="font-semibold">
          Muda o custo das próximas vendas de quem usa este filamento.
        </p>
      </BottomSheet>
    );
  }

  return (
    <BottomSheet title="Filamentos" onClose={onClose}>
      <SavedNote text={saved} />
      {filaments.length === 0 && <p className="font-semibold">Nenhum filamento cadastrado.</p>}
      <ul className="flex flex-col gap-2">
        {filaments.map((f) => (
          <li key={f.id}>
            <button
              type="button"
              onClick={() => {
                setEditing(f);
                setPriceText(f.pricePerKgCents === 0 ? '0' : moneyText(f.pricePerKgCents));
                setSaved(null);
              }}
              className={[
                'toque pressiona foco-chunky border-chunky rounded-chunky shadow-chunky-sm',
                'flex min-h-toque w-full items-center gap-3 px-3 py-1 text-left text-tinta',
                f.active ? 'bg-papel' : 'bg-cinza',
              ].join(' ')}
            >
              <span className="min-w-0 flex-1 font-semibold">
                {f.label}
                {!f.active && ' (desativado)'}
              </span>
              <span className="font-display text-lg font-semibold tabular-nums">
                {formatBRL(f.pricePerKgCents)}/kg
              </span>
              <span aria-hidden="true" className="font-display text-xl font-semibold">
                ›
              </span>
            </button>
          </li>
        ))}
      </ul>
    </BottomSheet>
  );
}
