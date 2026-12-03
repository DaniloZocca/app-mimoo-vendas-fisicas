// Tela Vender (passo 1.5, CONTEXTO §9): abre direto aqui. Grade → (variação) → Cobrar → Dinheiro →
// Concluir: 4 toques para 1 item sem variação em dinheiro exato. Depois de concluir: carrinho limpo,
// toast e a grade na mesma rolagem (ela nunca desmonta; a leitura nova troca só os números).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { SellGrid, SellProduct, SellVariant } from '@/application/sales/loadSellGrid';
import type {
  PaymentCommand,
  RegisterSaleCommand,
  RegisterSaleResult,
} from '@/application/sales/registerSale';
import { formatBRL } from '@/domain/money';
import { ChargeSheet } from '@/features/payment/ChargeSheet.tsx';
import { Button } from '@/ui/Button.tsx';
import { CategoryChips } from '@/ui/CategoryChips.tsx';
import { THEME_LABEL, THEMES, type Theme } from '@/ui/theme';
import { Toast } from '@/ui/Toast.tsx';
import { cartCount, cartTotals, checkAdd, qtyOf, toSaleCommand } from './cart';
import { CartBar } from './CartBar.tsx';
import { CartSheet } from './CartSheet.tsx';
import { useCartStore } from './cartStore';
import { NoStockSheet } from './NoStockSheet.tsx';
import { SellTile } from './SellTile.tsx';
import { categoriesOf, filterProducts, tapAction } from './tap';
import { VariantSheet } from './VariantSheet.tsx';

/** Chave da leitura da grade: quem muda catálogo ou estoque invalida. */
export const SELL_GRID_KEY = ['sell-grid'] as const;

/** Busca só com catálogo grande (CONTEXTO §9). */
export const SEARCH_THRESHOLD = 40;

const TOAST_MS = 5000;

export interface SellPageProps {
  readonly loadGrid: () => Promise<SellGrid>;
  readonly registerSale: (cmd: RegisterSaleCommand) => Promise<RegisterSaleResult>;
  readonly deviceLetter: string;
  readonly theme: Theme;
  readonly onThemeChange: (theme: Theme) => void;
  readonly onOpenSettings: () => void;
}

type Sheet =
  | { readonly kind: 'variants'; readonly product: SellProduct; readonly mode: 'pick' | 'qty' }
  | {
      readonly kind: 'no_stock';
      readonly product: SellProduct;
      readonly variant: SellVariant;
      /** Folha para onde voltar depois do Sim/Não (o − e + do toque longo). */
      readonly back: Sheet | null;
    }
  | { readonly kind: 'cart' }
  | { readonly kind: 'charge' };

function nextTheme(theme: Theme): Theme {
  return THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length] ?? 'padrao';
}

export default function SellPage({
  loadGrid,
  registerSale,
  deviceLetter,
  theme,
  onThemeChange,
  onOpenSettings,
}: SellPageProps) {
  const queryClient = useQueryClient();
  const grid = useQuery({ queryKey: SELL_GRID_KEY, queryFn: loadGrid });
  const add = useCartStore((s) => s.add);
  const [category, setCategory] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);

  useEffect(() => {
    if (toast === null) return;
    const id = window.setTimeout(() => {
      setToast(null);
    }, TOAST_MS);
    return () => {
      window.clearTimeout(id);
    };
  }, [toast]);

  const products = grid.data?.products ?? [];
  const categories = categoriesOf(products);
  const visible = filterProducts(
    products,
    category !== null && categories.includes(category) ? category : null,
    search,
  );

  /** +1 com o carrinho atual (lido na hora, sem assinar a grade inteira no carrinho). */
  function tryAdd(product: SellProduct, variant: SellVariant, back: Sheet | null): void {
    const inCart = qtyOf(useCartStore.getState().cart, variant.id);
    const check = checkAdd(variant, inCart);
    if (check === 'ok') {
      add(product, variant, 1, false);
      setSheet(back);
    } else if (check === 'no_stock') {
      setSheet({ kind: 'no_stock', product, variant, back });
    }
  }

  function onTap(product: SellProduct): void {
    const cart = useCartStore.getState().cart;
    const action = tapAction(product, (id) => qtyOf(cart, id));
    switch (action.kind) {
      case 'add':
        add(product, action.variant, 1, false);
        return;
      case 'confirm_no_stock':
        setSheet({ kind: 'no_stock', product, variant: action.variant, back: null });
        return;
      case 'choose':
        setSheet({ kind: 'variants', product, mode: 'pick' });
        return;
      case 'no_price':
        return;
    }
  }

  function onLongPress(product: SellProduct): void {
    if (product.variants.every((v) => v.priceCents === null)) return;
    setSheet({ kind: 'variants', product, mode: 'qty' });
  }

  function findVariant(variantId: string): { product: SellProduct; variant: SellVariant } | null {
    for (const product of products) {
      const variant = product.variants.find((v) => v.id === variantId);
      if (variant !== undefined) return { product, variant };
    }
    return null;
  }

  async function conclude(
    payments: readonly PaymentCommand[],
    sellAnyway: boolean,
  ): Promise<RegisterSaleResult> {
    const cart = useCartStore.getState().cart;
    const command = toSaleCommand(cart, payments);
    const result = await registerSale(sellAnyway ? { ...command, sellAnyway: true } : command);
    if (result.ok) {
      useCartStore.getState().clear();
      setSheet(null);
      const text = `${result.sale.shortCode} · ${formatBRL(result.sale.totalCents)}`;
      // id novo a cada venda: o toast reinicia o prazo e a animação mesmo se já estiver na tela.
      setToast((prev) => ({ id: (prev?.id ?? 0) + 1, text }));
      void queryClient.invalidateQueries({ queryKey: SELL_GRID_KEY });
    }
    return result;
  }

  function openCharge(): void {
    if (cartCount(useCartStore.getState().cart) > 0) setSheet({ kind: 'charge' });
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header
        className={[
          'sticky top-0 z-20 -mt-[var(--safe-top)] bg-fundo px-4 pt-[calc(0.5rem+var(--safe-top))]',
          'border-b-[length:var(--espessura-borda)] border-borda',
        ].join(' ')}
      >
        <div className="flex items-center gap-2 pb-2">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-2xl leading-tight font-bold">Vender</h1>
            <p className="text-texto-suave truncate text-sm font-bold">
              {grid.data?.locationName ?? '…'} · Aparelho {deviceLetter}
            </p>
          </div>
          <Button
            size="compact"
            aria-label={`Tema: ${THEME_LABEL[theme]}. Tocar troca para ${THEME_LABEL[nextTheme(theme)]}`}
            onClick={() => {
              onThemeChange(nextTheme(theme));
            }}
          >
            Tema: {THEME_LABEL[theme]}
          </Button>
          <Button size="compact" onClick={onOpenSettings}>
            Mais
          </Button>
        </div>
        {products.length > SEARCH_THRESHOLD && (
          <input
            type="search"
            value={search}
            placeholder="Buscar produto"
            aria-label="Buscar produto"
            onChange={(event) => {
              setSearch(event.target.value);
            }}
            className="foco-chunky border-chunky rounded-chunky-sm mb-2 min-h-toque w-full bg-papel px-3 text-lg text-tinta"
          />
        )}
        {categories.length > 1 && (
          <CategoryChips categories={categories} selected={category} onSelect={setCategory} />
        )}
      </header>

      <main className="flex-1 px-4 pt-3 pb-[calc(6.5rem+var(--safe-bottom))]">
        {grid.isPending && (
          <p role="status" className="py-10 text-center text-lg font-semibold">
            Carregando produtos…
          </p>
        )}
        {grid.isError && (
          <div className="flex flex-col items-center gap-4 py-10 text-center">
            <p className="text-lg font-semibold">Não deu para ler os produtos.</p>
            <Button variant="primary" onClick={() => void grid.refetch()}>
              Tentar de novo
            </Button>
          </div>
        )}
        {grid.isSuccess && products.length === 0 && (
          <div className="flex flex-col items-center gap-4 py-10 text-center">
            <p className="text-lg font-semibold">Nenhum produto neste aparelho ainda.</p>
            <Button variant="primary" onClick={onOpenSettings}>
              Importar catálogo em Ajustes
            </Button>
          </div>
        )}
        {grid.isSuccess && products.length > 0 && visible.length === 0 && (
          <p className="py-10 text-center text-lg font-semibold">Nada encontrado.</p>
        )}
        <div className="grid grid-cols-2 gap-3 min-[430px]:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {visible.map((product) => (
            <SellTile key={product.id} product={product} onTap={onTap} onLongPress={onLongPress} />
          ))}
        </div>
      </main>

      {toast && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(6rem+var(--safe-bottom))] z-30 flex justify-center px-4">
          <Toast key={toast.id}>{toast.text}</Toast>
        </div>
      )}

      <CartBar
        onOpenCart={() => {
          setSheet({ kind: 'cart' });
        }}
        onCharge={openCharge}
      />

      {sheet?.kind === 'variants' && (
        <VariantSheet
          product={sheet.product}
          mode={sheet.mode}
          onPick={(variant) => {
            tryAdd(sheet.product, variant, null);
          }}
          onIncrement={(variant) => {
            tryAdd(sheet.product, variant, sheet);
          }}
          onClose={() => {
            setSheet(null);
          }}
        />
      )}
      {sheet?.kind === 'no_stock' && (
        <NoStockSheet
          product={sheet.product}
          variant={sheet.variant}
          inCart={qtyOf(useCartStore.getState().cart, sheet.variant.id)}
          onYes={() => {
            add(sheet.product, sheet.variant, 1, true);
            setSheet(sheet.back);
          }}
          onNo={() => {
            setSheet(sheet.back);
          }}
        />
      )}
      {sheet?.kind === 'cart' && (
        <CartSheet
          onIncrement={(variantId) => {
            const found = findVariant(variantId);
            if (found !== null) tryAdd(found.product, found.variant, { kind: 'cart' });
          }}
          onCharge={openCharge}
          onClose={() => {
            setSheet(null);
          }}
        />
      )}
      {sheet?.kind === 'charge' && (
        <ChargeTotal
          onClose={() => {
            setSheet(null);
          }}
          onConclude={conclude}
        />
      )}
    </div>
  );
}

/** A cobrança lê o total do carrinho na hora de abrir. */
function ChargeTotal({
  onClose,
  onConclude,
}: {
  readonly onClose: () => void;
  readonly onConclude: (
    payments: readonly PaymentCommand[],
    sellAnyway: boolean,
  ) => Promise<RegisterSaleResult>;
}) {
  const cart = useCartStore((s) => s.cart);
  const totals = cartTotals(cart);
  if (!totals.ok) return null;
  return (
    <ChargeSheet
      totalCents={totals.totals.total}
      itemCount={cartCount(cart)}
      onClose={onClose}
      onConclude={onConclude}
    />
  );
}
