// Tela Preços e custos (passo 1.10, CONTEXTO §9; só o dono, some no modo Banca), carregada sob
// demanda em #/precos a partir de Mais: parâmetros de custo, filamentos e produto → variações com
// custo, preço e margem real. Produtos com variação sem preço vêm primeiro. Um toque na variação
// abre a folha com o preço novo, o sugerido e o custo aberto.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type {
  PricingOverview,
  PricingProduct,
  PricingResult,
  SetFilamentPriceCommand,
} from '@/application/pricing/pricing';
import type { CostSettings } from '@/domain/cost';
import { formatBRL } from '@/domain/money';
import { formatDecimal, formatMarginPercent } from '@/domain/pricing';
import { PageHeader } from '@/features/fair/parts.tsx';
import { variantDetail } from '@/features/stock/stockText';
import { Button } from '@/ui/Button.tsx';
import { CategoryChips } from '@/ui/CategoryChips.tsx';
import { ColorChip } from '@/ui/ColorChip.tsx';
import { TabBar, type Tab } from '@/ui/TabBar.tsx';
import { CostSettingsSheet, FilamentsSheet } from './CostSheets.tsx';
import { PRICING_KEY } from './keys';
import { marginTone, microBRL } from './pricingText';
import { ProductPhoto, type ProductPhotoActions } from './ProductPhoto.tsx';
import { VariantPriceSheet, type VariantPriceActions } from './VariantPriceSheet.tsx';

/** Busca só com catálogo grande (mesmo limite de Vender, CONTEXTO §9). */
const SEARCH_THRESHOLD = 40;

export interface PricingPageProps extends VariantPriceActions, ProductPhotoActions {
  readonly loadPricing: () => Promise<PricingOverview>;
  readonly setFilamentPrice: (cmd: SetFilamentPriceCommand) => Promise<PricingResult>;
  readonly saveCostSettings: (settings: CostSettings) => Promise<PricingResult>;
  readonly onBack: () => void;
  readonly onNavigate: (tab: Tab) => void;
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

function filter(products: readonly PricingProduct[], category: string | null, search: string) {
  const term = normalize(search);
  return products.filter(
    (p) =>
      (category === null || p.category === category) &&
      (term === '' ||
        normalize(`${p.name} ${p.code} ${p.variants.map((v) => v.sku).join(' ')}`).includes(term)),
  );
}

type Sheet =
  | { readonly kind: 'variant'; readonly id: string }
  | { readonly kind: 'settings' }
  | {
      readonly kind: 'filaments';
    };

export default function PricingPage(props: PricingPageProps) {
  const queryClient = useQueryClient();
  const [category, setCategory] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [sheet, setSheet] = useState<Sheet | null>(null);

  const pricing = useQuery({
    queryKey: PRICING_KEY,
    queryFn: props.loadPricing,
    refetchOnMount: 'always',
  });

  const data = pricing.data;
  const products = data?.products ?? [];
  const settings = data?.settings ?? null;
  const categories = [...new Set(products.map((p) => p.category))];
  const visible = filter(
    products,
    category !== null && categories.includes(category) ? category : null,
    search,
  );
  const missing = products.reduce(
    (n, p) => n + p.variants.filter((v) => v.priceCents === null).length,
    0,
  );

  const open = (() => {
    if (sheet?.kind !== 'variant') return null;
    for (const product of products) {
      const variant = product.variants.find((v) => v.id === sheet.id);
      if (variant !== undefined) return { product, variant };
    }
    return null;
  })();

  // A grade de Vender é relida por quem monta a tela (App), que embrulha as ações.
  async function onSaved(): Promise<void> {
    await queryClient.invalidateQueries({ queryKey: PRICING_KEY, exact: true });
  }

  function close(): void {
    setSheet(null);
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <PageHeader
        title="Preços e custos"
        subtitle={missing > 0 ? `${String(missing)} sem preço` : 'Custo, preço e margem'}
        onBack={props.onBack}
      />
      <main className="flex flex-1 flex-col gap-3 px-4 pt-3 pb-[calc(6.5rem+var(--safe-bottom))]">
        {pricing.isPending && (
          <p role="status" className="py-10 text-center text-lg font-semibold">
            Carregando preços e custos…
          </p>
        )}
        {pricing.isError && (
          <div className="flex flex-col items-center gap-4 py-10 text-center">
            <p className="text-lg font-semibold">Não deu para ler os preços.</p>
            <Button variant="primary" onClick={() => void pricing.refetch()}>
              Tentar de novo
            </Button>
          </div>
        )}
        {pricing.isSuccess && settings === null && (
          <div className="flex flex-col items-center gap-4 py-10 text-center">
            <p className="text-lg font-semibold">Nenhum catálogo neste aparelho ainda.</p>
            <Button
              variant="primary"
              onClick={() => {
                props.onNavigate('mais');
              }}
            >
              Importar catálogo em Ajustes
            </Button>
          </div>
        )}
        {settings !== null && (
          <>
            <p className="text-texto-suave text-sm font-bold">
              kWh R$ {formatDecimal(settings.kwhPriceMicro, 6)} ·{' '}
              {formatDecimal(settings.printerKwhPerHourMilli, 3)} kWh/h · hora{' '}
              {formatBRL(settings.laborPerHourCents)} · margem padrão{' '}
              {formatDecimal(settings.defaultMarginBp, 2)}%
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Button
                onClick={() => {
                  setSheet({ kind: 'settings' });
                }}
              >
                Parâmetros
              </Button>
              <Button
                onClick={() => {
                  setSheet({ kind: 'filaments' });
                }}
              >
                Filamentos
              </Button>
            </div>
          </>
        )}
        {products.length > SEARCH_THRESHOLD && (
          <input
            type="search"
            value={search}
            placeholder="Buscar produto ou SKU"
            aria-label="Buscar produto ou SKU"
            onChange={(event) => {
              setSearch(event.target.value);
            }}
            className="foco-chunky border-chunky rounded-chunky-sm min-h-toque w-full bg-papel px-3 text-lg text-tinta"
          />
        )}
        {categories.length > 1 && (
          <CategoryChips categories={categories} selected={category} onSelect={setCategory} />
        )}
        {pricing.isSuccess && products.length > 0 && visible.length === 0 && (
          <p className="py-10 text-center text-lg font-semibold">Nada encontrado.</p>
        )}
        {visible.map((product) => (
          <section key={product.id} className="flex flex-col gap-2">
            <ProductPhoto
              productId={product.id}
              productName={product.name}
              photo={product.photo}
              setProductPhoto={props.setProductPhoto}
              removeProductPhoto={props.removeProductPhoto}
              onSaved={onSaved}
            />
            <ul className="flex flex-col gap-2">
              {product.variants.map((variant) => {
                const margin = variant.sheet?.marginBp ?? null;
                const tone = marginTone(margin);
                const cost = variant.sheet === null ? null : microBRL(variant.sheet.cost.total);
                return (
                  <li key={variant.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSheet({ kind: 'variant', id: variant.id });
                      }}
                      aria-label={[
                        `${product.name}, ${variantDetail(variant)}`,
                        variant.priceCents === null
                          ? 'sem preço'
                          : `preço ${formatBRL(variant.priceCents)}`,
                        ...(cost === null ? [] : [`custo ${cost}`]),
                        ...(margin === null ? [] : [`margem ${formatMarginPercent(margin)}`]),
                      ].join('. ')}
                      className={[
                        'toque pressiona foco-chunky border-chunky rounded-chunky shadow-chunky-sm',
                        'flex min-h-toque w-full items-center gap-3 px-3 py-1 text-left text-tinta',
                        variant.priceCents === null ? 'bg-alerta' : 'bg-papel',
                      ].join(' ')}
                    >
                      <span className="flex min-w-0 flex-1 flex-col">
                        <ColorChip colors={variant.swatch} label={variantDetail(variant)} />
                        <span className="truncate text-xs font-semibold">
                          {cost === null ? variant.sku : `custo ${cost}`}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end">
                        <span className="font-display text-xl leading-tight font-semibold tabular-nums">
                          {variant.priceCents === null
                            ? 'sem preço'
                            : formatBRL(variant.priceCents)}
                        </span>
                        {margin !== null && (
                          <span
                            className={[
                              'rounded-chunky-sm px-1 text-xs font-bold tabular-nums',
                              tone === 'below' ? 'bg-erro text-tinta' : '',
                            ].join(' ')}
                          >
                            {tone === 'below'
                              ? 'abaixo do custo'
                              : `margem ${formatMarginPercent(margin)}`}
                          </span>
                        )}
                      </span>
                      <span aria-hidden="true" className="font-display text-xl font-semibold">
                        ›
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </main>
      <TabBar active="mais" onSelect={props.onNavigate} />
      {open !== null && (
        <VariantPriceSheet
          key={open.variant.id}
          productName={open.product.name}
          variant={open.variant}
          settings={settings}
          filaments={data?.filaments ?? []}
          setPrice={props.setPrice}
          updateVariantCost={props.updateVariantCost}
          onSaved={onSaved}
          onClose={close}
        />
      )}
      {sheet?.kind === 'settings' && settings !== null && (
        <CostSettingsSheet
          settings={settings}
          saveCostSettings={props.saveCostSettings}
          onSaved={onSaved}
          onClose={close}
        />
      )}
      {sheet?.kind === 'filaments' && (
        <FilamentsSheet
          filaments={data?.filaments ?? []}
          setFilamentPrice={props.setFilamentPrice}
          onSaved={onSaved}
          onClose={close}
        />
      )}
    </div>
  );
}
