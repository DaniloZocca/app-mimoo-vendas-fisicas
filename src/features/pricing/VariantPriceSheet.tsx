// Folha da variação em Preços e custos (1.10, CONTEXTO §9 e RF10–RF12): preço atual e margem real,
// preço novo (com "Usar sugerido" em 1 toque), o custo de uma peça aberto em parcelas e, em "Editar
// custo", peso, tempo de impressão, montagem e filamento. Preço novo vale a partir de agora; as
// vendas antigas guardam o preço e o custo da hora.
import { useId, useRef, useState, type ReactNode } from 'react';
import type {
  PricingFilament,
  PricingResult,
  PricingVariant,
  SetPriceCommand,
  UpdateVariantCostCommand,
} from '@/application/pricing/pricing';
import type { CostSettings } from '@/domain/cost';
import { formatBRL, type Cents } from '@/domain/money';
import {
  checkVariantCost,
  formatDecimal,
  formatHours,
  parsePrice,
  variantCostText,
  type VariantCostField,
  type VariantCostText,
} from '@/domain/pricing';
import { ListCard } from '@/features/fair/parts.tsx';
import { discountText as moneyText } from '@/features/sell/discount';
import { variantDetail } from '@/features/stock/stockText';
import { BottomSheet } from '@/ui/BottomSheet.tsx';
import { Button } from '@/ui/Button.tsx';
import { ColorChip } from '@/ui/ColorChip.tsx';
import {
  invalidFieldMessage,
  marginText,
  marginTone,
  microBRL,
  pricingErrorMessage,
  VARIANT_FIELD_LABEL,
} from './pricingText';

export interface VariantPriceActions {
  readonly setPrice: (cmd: SetPriceCommand) => Promise<PricingResult>;
  readonly updateVariantCost: (cmd: UpdateVariantCostCommand) => Promise<PricingResult>;
}

export interface VariantPriceSheetProps extends VariantPriceActions {
  readonly productName: string;
  readonly variant: PricingVariant;
  readonly settings: CostSettings | null;
  readonly filaments: readonly PricingFilament[];
  /** Depois de gravar: a tela relê a lista (e a grade de Vender). */
  readonly onSaved: () => Promise<void>;
  readonly onClose: () => void;
}

export const INPUT =
  'foco-chunky border-chunky rounded-chunky-sm min-h-toque w-full bg-papel px-3 text-lg text-tinta';

export function Field({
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

export function SavedNote({ text }: { readonly text: string | null }) {
  if (text === null) return null;
  return (
    <p role="status" className="border-chunky rounded-chunky bg-ok px-3 py-2 font-bold text-tinta">
      {text}
    </p>
  );
}

export function ErrorNote({ text }: { readonly text: string | null }) {
  if (text === null) return null;
  return (
    <p role="alert" className="border-chunky rounded-chunky bg-erro px-3 py-2 font-bold text-tinta">
      {text}
    </p>
  );
}

const FIELDS: readonly VariantCostField[] = ['weight', 'hours', 'assemblyMinutes'];

function priceField(value: Cents | null): string {
  return value === null ? '' : moneyText(value);
}

export function VariantPriceSheet(props: VariantPriceSheetProps) {
  const { variant, settings, filaments } = props;
  const sheet = variant.sheet;
  const [mode, setMode] = useState<'view' | 'cost'>('view');
  const [priceText, setPriceText] = useState(priceField(variant.priceCents));
  const [costText, setCostText] = useState<VariantCostText>(variantCostText(variant.cost));
  const [filamentId, setFilamentId] = useState<string | null>(variant.filamentId);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Trava síncrona: toque duplo em "Salvar" não grava duas vezes.
  const lock = useRef(false);

  const newPrice = parsePrice(priceText);
  const detail = variantDetail(variant);
  const filamentLabel =
    variant.filamentId === null
      ? 'sem filamento'
      : (filaments.find((f) => f.id === variant.filamentId)?.label ?? 'filamento apagado');

  async function run(
    write: () => Promise<PricingResult>,
    done: string,
    after?: () => void,
  ): Promise<void> {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    setSaved(null);
    try {
      const result = await write();
      if (result.ok) {
        await props.onSaved();
        setSaved(done);
        after?.();
      } else {
        setError(pricingErrorMessage(result.error));
      }
    } catch {
      setError('Não deu para gravar. Nada foi alterado; tente de novo.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function savePrice(): void {
    if (newPrice === null) {
      setError(invalidFieldMessage('Preço novo'));
      return;
    }
    void run(
      () => props.setPrice({ variantId: variant.id, priceCents: newPrice }),
      `Preço novo: ${formatBRL(newPrice)}, valendo a partir de agora.`,
    );
  }

  function saveCost(): void {
    const checked = checkVariantCost(costText);
    if (!checked.ok) {
      setError(invalidFieldMessage(VARIANT_FIELD_LABEL[checked.field]));
      return;
    }
    void run(
      () => props.updateVariantCost({ variantId: variant.id, ...checked.fields, filamentId }),
      'Custo atualizado.',
      () => {
        setMode('view');
      },
    );
  }

  if (mode === 'cost') {
    // Filamentos ativos, mais o atual mesmo se desativado (para não sumir da escolha).
    const options = filaments.filter((f) => f.active || f.id === variant.filamentId);
    return (
      <BottomSheet
        title="Editar custo"
        onClose={() => {
          setMode('view');
          setError(null);
        }}
        footer={
          <>
            <ErrorNote text={error} />
            <Button variant="primary" size="lg" fullWidth disabled={busy} onClick={saveCost}>
              {busy ? 'Gravando…' : 'Salvar custo'}
            </Button>
          </>
        }
      >
        <p className="font-bold">
          {props.productName} · {detail}
        </p>
        <div className="grid grid-cols-2 gap-3">
          {FIELDS.map((field) => (
            <Field key={field} label={VARIANT_FIELD_LABEL[field]}>
              {(id) => (
                <input
                  id={id}
                  inputMode={field === 'assemblyMinutes' ? 'numeric' : 'decimal'}
                  autoComplete="off"
                  value={costText[field]}
                  onChange={(event) => {
                    setCostText({ ...costText, [field]: event.target.value });
                    setError(null);
                  }}
                  className={`${INPUT} text-right font-display tabular-nums`}
                />
              )}
            </Field>
          ))}
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="pb-2 font-bold">Filamento</legend>
          {[{ id: null, label: 'Sem filamento (não entra no custo)' }, ...options].map((option) => {
            const active = option.id === filamentId;
            return (
              <button
                key={option.id ?? 'none'}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setFilamentId(option.id);
                }}
                className={[
                  'toque pressiona foco-chunky border-chunky rounded-chunky shadow-chunky-sm min-h-toque px-3 py-1',
                  'text-left font-semibold',
                  active ? 'bg-roxo text-papel' : 'bg-papel text-tinta',
                ].join(' ')}
              >
                {option.label}
                {'pricePerKgCents' in option && ` · ${formatBRL(option.pricePerKgCents)}/kg`}
              </button>
            );
          })}
        </fieldset>
      </BottomSheet>
    );
  }

  const tone = marginTone(sheet?.marginBp ?? null);
  return (
    <BottomSheet
      title={props.productName}
      onClose={props.onClose}
      footer={
        <>
          <ErrorNote text={error} />
          <Button
            variant="primary"
            size="lg"
            fullWidth
            disabled={busy || newPrice === null || newPrice === variant.priceCents}
            onClick={savePrice}
          >
            {busy ? 'Gravando…' : 'Salvar preço'}
          </Button>
        </>
      }
    >
      {/* O chip escreve em tinta: num fundo de papel para ler também no tema Noite. */}
      <span className="border-chunky-fino rounded-chunky-sm self-start bg-papel px-2 py-1">
        <ColorChip colors={variant.swatch} label={detail} />
      </span>
      <SavedNote text={saved} />
      <div
        className={[
          'border-chunky rounded-chunky shadow-chunky-sm flex flex-col px-3 py-2 text-tinta',
          variant.priceCents === null ? 'bg-alerta' : tone === 'below' ? 'bg-erro' : 'bg-papel',
        ].join(' ')}
      >
        <span className="text-sm font-bold">Preço atual</span>
        <span className="font-display text-3xl font-semibold tabular-nums">
          {variant.priceCents === null ? 'Sem preço' : formatBRL(variant.priceCents)}
        </span>
        <span className="text-sm font-bold">
          {variant.priceCents === null
            ? 'Não aparece em Vender até ter preço.'
            : marginText(sheet?.marginBp ?? null)}
        </span>
      </div>
      <Field label="Preço novo (R$)">
        {(id) => (
          <input
            id={id}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0,00"
            value={priceText}
            aria-invalid={priceText !== '' && newPrice === null}
            onChange={(event) => {
              setPriceText(event.target.value);
              setError(null);
            }}
            className={`${INPUT} text-right font-display text-2xl tabular-nums`}
          />
        )}
      </Field>
      {sheet !== null && settings !== null && (
        <Button
          variant="secondary"
          fullWidth
          onClick={() => {
            setPriceText(moneyText(sheet.suggestedCents));
            setError(null);
          }}
        >
          Usar sugerido {formatBRL(sheet.suggestedCents)}
        </Button>
      )}
      {sheet !== null && settings !== null && (
        <ListCard
          title="Custo de uma peça"
          rows={[
            { label: 'Filamento', value: microBRL(sheet.cost.filament) },
            { label: 'Energia', value: microBRL(sheet.cost.energy) },
            { label: 'Mão de obra', value: microBRL(sheet.cost.assembly) },
            { label: 'Componentes', value: microBRL(sheet.cost.components) },
            { label: 'Custo', value: microBRL(sheet.cost.total), strong: true },
            {
              label: `Sugerido (margem ${formatDecimal(settings.defaultMarginBp, 2)}%)`,
              value: formatBRL(sheet.suggestedCents),
            },
          ]}
          footnote={`${formatDecimal(variant.cost.weightMg, 3)} g · ${formatHours(variant.cost.printSeconds)} h · ${String(variant.cost.assemblyMinutes)} min de montagem · ${filamentLabel}`}
        />
      )}
      <Button
        fullWidth
        onClick={() => {
          setCostText(variantCostText(variant.cost));
          setFilamentId(variant.filamentId);
          setError(null);
          setSaved(null);
          setMode('cost');
        }}
      >
        Editar custo
      </Button>
    </BottomSheet>
  );
}
