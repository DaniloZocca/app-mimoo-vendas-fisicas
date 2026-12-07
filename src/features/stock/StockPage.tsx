// Tela Estoque (passo 1.9, CONTEXTO §9), carregada sob demanda em #/estoque: produto → variações com
// o saldo no Ateliê e, com feira aberta, na feira. Um toque na variação abre a folha do SKU (saldo,
// Entrada de produção, Ajuste, Perda e histórico). Mesmos chips de categoria de Vender; busca só com
// catálogo grande.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { StockOverview, StockProduct } from '@/application/stock/stockView';
import { PageHeader } from '@/features/fair/parts.tsx';
import { Button } from '@/ui/Button.tsx';
import { CategoryChips } from '@/ui/CategoryChips.tsx';
import { ColorChip } from '@/ui/ColorChip.tsx';
import { TabBar, type Tab } from '@/ui/TabBar.tsx';
import { STOCK_KEY } from './keys';
import { SkuSheet, type SkuSheetActions } from './SkuSheet.tsx';
import { variantDetail } from './stockText';

/** Busca só com catálogo grande (mesmo limite de Vender, CONTEXTO §9). */
const SEARCH_THRESHOLD = 40;

export interface StockPageProps extends SkuSheetActions {
  readonly loadStock: () => Promise<StockOverview>;
  readonly onNavigate: (tab: Tab) => void;
  /** Modo Banca (1.10, D-32): a folha do SKU fica só para consulta. */
  readonly banca: boolean;
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

function filter(products: readonly StockProduct[], category: string | null, search: string) {
  const term = normalize(search);
  return products.filter(
    (p) =>
      (category === null || p.category === category) &&
      (term === '' ||
        normalize(`${p.name} ${p.code} ${p.variants.map((v) => v.sku).join(' ')}`).includes(term)),
  );
}

function Count({ label, value }: { readonly label: string; readonly value: number }) {
  return (
    <span className="flex w-16 shrink-0 flex-col items-end">
      <span className="text-xs font-bold text-tinta-suave">{label}</span>
      <span
        className={[
          'font-display text-2xl leading-tight font-semibold tabular-nums',
          value < 0 ? 'rounded-chunky-sm bg-erro px-1 text-tinta' : '',
        ].join(' ')}
      >
        {value}
      </span>
    </span>
  );
}

export default function StockPage(props: StockPageProps) {
  const queryClient = useQueryClient();
  const [category, setCategory] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [openVariantId, setOpenVariantId] = useState<string | null>(null);

  // A venda e a feira mexem no saldo sem invalidar esta tela: relê toda vez que ela abre.
  const stock = useQuery({
    queryKey: STOCK_KEY,
    queryFn: props.loadStock,
    refetchOnMount: 'always',
  });

  const data = stock.data;
  const products = data?.products ?? [];
  const categories = [...new Set(products.map((p) => p.category))];
  const visible = filter(
    products,
    category !== null && categories.includes(category) ? category : null,
    search,
  );
  const fairName = data?.fair?.name ?? null;

  const open = (() => {
    if (openVariantId === null) return null;
    for (const product of products) {
      const variant = product.variants.find((v) => v.id === openVariantId);
      if (variant !== undefined) return { product, variant };
    }
    return null;
  })();

  // Vender e Feira são relidas por quem monta a tela (App), que embrulha as ações.
  async function onSaved(): Promise<void> {
    await queryClient.invalidateQueries({ queryKey: STOCK_KEY, exact: true });
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <PageHeader
        title="Estoque"
        subtitle={fairName === null ? 'Saldo no Ateliê' : `Saldo no Ateliê e na feira ${fairName}`}
      />
      <main className="flex flex-1 flex-col gap-3 px-4 pt-3 pb-[calc(6.5rem+var(--safe-bottom))]">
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
        {stock.isPending && (
          <p role="status" className="py-10 text-center text-lg font-semibold">
            Carregando o estoque…
          </p>
        )}
        {stock.isError && (
          <div className="flex flex-col items-center gap-4 py-10 text-center">
            <p className="text-lg font-semibold">Não deu para ler o estoque.</p>
            <Button variant="primary" onClick={() => void stock.refetch()}>
              Tentar de novo
            </Button>
          </div>
        )}
        {stock.isSuccess && products.length === 0 && (
          <div className="flex flex-col items-center gap-4 py-10 text-center">
            <p className="text-lg font-semibold">Nenhum produto neste aparelho ainda.</p>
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
        {stock.isSuccess && products.length > 0 && visible.length === 0 && (
          <p className="py-10 text-center text-lg font-semibold">Nada encontrado.</p>
        )}
        {visible.map((product) => (
          <section key={product.id} className="flex flex-col gap-2">
            <h2 className="font-display text-lg font-semibold">{product.name}</h2>
            <ul className="flex flex-col gap-2">
              {product.variants.map((variant) => (
                <li key={variant.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenVariantId(variant.id);
                    }}
                    aria-label={[
                      `${product.name}, ${variantDetail(variant)}`,
                      `Ateliê ${String(variant.warehouse)}`,
                      ...(variant.fair === null ? [] : [`feira ${String(variant.fair)}`]),
                    ].join('. ')}
                    className={[
                      'toque pressiona foco-chunky border-chunky rounded-chunky shadow-chunky-sm',
                      'flex min-h-toque w-full items-center gap-3 bg-papel px-3 py-1 text-left text-tinta',
                    ].join(' ')}
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <ColorChip colors={variant.swatch} label={variantDetail(variant)} />
                      <span className="truncate text-xs font-semibold">{variant.sku}</span>
                    </span>
                    <Count label="Ateliê" value={variant.warehouse} />
                    {variant.fair !== null && <Count label="Feira" value={variant.fair} />}
                    <span aria-hidden="true" className="font-display text-xl font-semibold">
                      ›
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>
      <TabBar active="estoque" onSelect={props.onNavigate} />
      {open !== null && data?.warehouse != null && (
        <SkuSheet
          key={open.variant.id}
          productName={open.product.name}
          variant={open.variant}
          warehouse={data.warehouse}
          fair={data.fair}
          banca={props.banca}
          loadSkuHistory={props.loadSkuHistory}
          recordProduction={props.recordProduction}
          adjustStock={props.adjustStock}
          registerLoss={props.registerLoss}
          onSaved={onSaved}
          onClose={() => {
            setOpenVariantId(null);
          }}
        />
      )}
    </div>
  );
}
