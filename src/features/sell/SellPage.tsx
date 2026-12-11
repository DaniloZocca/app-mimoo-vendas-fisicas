// Tela Vender (passo 1.5, CONTEXTO §9): abre direto aqui. Grade → (variação) → Cobrar → Dinheiro →
// Concluir: 4 toques para 1 item sem variação em dinheiro exato. Depois de concluir: carrinho limpo,
// toast e a grade na mesma rolagem (ela nunca desmonta; a leitura nova troca só os números).
// O toast tem "Desfazer" por 5 s (1.7): estorna com "Desfeita pelo operador".
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { SellGrid, SellProduct, SellVariant } from '@/application/sales/loadSellGrid';
import type {
  PaymentCommand,
  RegisterSaleCommand,
  RegisterSaleResult,
} from '@/application/sales/registerSale';
import type { SalesDay } from '@/application/sales/salesHistory';
import { SYNC_STATUS_KEY } from '@/features/sync/keys';
import type { VoidSaleCommand, VoidSaleResult } from '@/application/sales/voidSale';
import type { PaymentAccounts } from '@/application/payment/bankAccounts';
import type { AccountMethod } from '@/domain/bankAccount';
import { cents, formatBRL } from '@/domain/money';
import { UNDO_REASON } from '@/domain/saleVoid';
import { FAIR_KEY } from '@/features/fair/keys';
import { SALES_HISTORY_KEY, TODAY_SALES_KEY } from '@/features/history/keys';
import { ChargeSheet, type ChargeSheetProps } from '@/features/payment/ChargeSheet.tsx';
import { Button } from '@/ui/Button.tsx';
import { CategoryChips } from '@/ui/CategoryChips.tsx';
import { THEME_LABEL, THEMES, type Theme } from '@/ui/theme';
import { TabBar, type Tab } from '@/ui/TabBar.tsx';
import { Toast } from '@/ui/Toast.tsx';
import { locationChipLabel } from '@/features/fair/fairText';
import { cartCount, cartTotals, checkAdd, qtyOf, toSaleCommand, type Cart } from './cart';
import { CartBar } from './CartBar.tsx';
import { CartSheet } from './CartSheet.tsx';
import { useCartStore } from './cartStore';
import { NoStockSheet } from './NoStockSheet.tsx';
import { SellTile } from './SellTile.tsx';
import { categoriesOf, filterProducts, tapAction } from './tap';
import { undoOutcome } from './undo';
import { VariantSheet } from './VariantSheet.tsx';

/** Chave da leitura da grade: quem muda catálogo ou estoque invalida. */
export const SELL_GRID_KEY = ['sell-grid'] as const;

/** Chave das contas do pagamento: Ajustes e a venda (última conta usada) invalidam. */
export const PAYMENT_ACCOUNTS_KEY = ['payment-accounts'] as const;

const NO_ACCOUNTS: PaymentAccounts = { accounts: [], last: {} };

export interface UsedAccount {
  readonly method: AccountMethod;
  readonly accountId: string;
}

/** Busca só com catálogo grande (CONTEXTO §9). */
export const SEARCH_THRESHOLD = 40;

const TOAST_MS = 5000;

export interface SellPageProps {
  readonly loadGrid: () => Promise<SellGrid>;
  readonly registerSale: (cmd: RegisterSaleCommand) => Promise<RegisterSaleResult>;
  /** Estorno (1.7): o "Desfazer" do toast. */
  readonly voidSale: (cmd: VoidSaleCommand) => Promise<VoidSaleResult>;
  /** Id da venda, gerado quando a folha Cobrar abre (toque duplo no Concluir não duplica). */
  readonly newSaleId: () => string;
  readonly loadPaymentAccounts: () => Promise<PaymentAccounts>;
  readonly rememberLastAccounts: (used: readonly UsedAccount[]) => Promise<void>;
  readonly deviceLetter: string;
  readonly theme: Theme;
  readonly onThemeChange: (theme: Theme) => void;
  readonly onOpenSettings: () => void;
  /** Histórico de vendas do dia (1.7). */
  readonly onOpenSales: () => void;
  /** Tela da feira (1.8): o chip do local abre. */
  readonly onOpenFair: () => void;
  /** Vendas de hoje (contador do cabeçalho; mesma leitura do histórico). */
  readonly loadTodaySales: () => Promise<SalesDay>;
  /** Barra de abas (1.9), mostrada com o carrinho vazio. */
  readonly onNavigate: (tab: Tab) => void;
  /** Modo Banca (1.10, D-32): aparece no contador do cabeçalho. */
  readonly banca: boolean;
  /** Vibração curta (1.12, D-34) ao somar item e ao concluir; quem passa decide se está ligada. */
  readonly onTapFeedback: () => void;
  /** Indicador do sync (2.3, RF19) no cabeçalho; recebe se há feira aberta (backup velho = vermelho). */
  readonly syncChip?: (fairOpen: boolean) => ReactNode;
}

function salesCountLabel(count: number | undefined): string {
  if (count === undefined) return 'Vendas';
  return count === 1 ? '1 venda' : `${String(count)} vendas`;
}

/** Venda que o toast ainda pode desfazer: o carrinho como estava, para devolver. */
interface Undoable {
  readonly saleId: string;
  readonly shortCode: string;
  readonly cart: Cart;
}

interface ToastState {
  /** Novo a cada aviso: reinicia o prazo e a animação. */
  readonly id: number;
  readonly text: string;
  readonly tone: 'ok' | 'erro';
  readonly undo: Undoable | null;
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
  | { readonly kind: 'charge'; readonly saleId: string };

function nextTheme(theme: Theme): Theme {
  return THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length] ?? 'padrao';
}

export default function SellPage({
  loadGrid,
  registerSale,
  voidSale,
  newSaleId,
  loadPaymentAccounts,
  rememberLastAccounts,
  deviceLetter,
  theme,
  onThemeChange,
  onOpenSettings,
  onOpenSales,
  onOpenFair,
  onNavigate,
  loadTodaySales,
  banca,
  onTapFeedback,
  syncChip,
}: SellPageProps) {
  const queryClient = useQueryClient();
  const grid = useQuery({ queryKey: SELL_GRID_KEY, queryFn: loadGrid });
  const todaySales = useQuery({ queryKey: TODAY_SALES_KEY, queryFn: loadTodaySales });
  const paymentAccounts = useQuery({
    queryKey: PAYMENT_ACCOUNTS_KEY,
    queryFn: loadPaymentAccounts,
  });
  const addToCart = useCartStore((s) => s.add);
  /** Todo +1 vem de um toque do operador: soma e vibra (§8). */
  function add(...args: Parameters<typeof addToCart>): void {
    addToCart(...args);
    onTapFeedback();
  }
  const [category, setCategory] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [undoing, setUndoing] = useState(false);
  // Trava síncrona: o segundo toque no Desfazer chega antes do React redesenhar.
  const undoLock = useRef(false);

  function showToast(next: Omit<ToastState, 'id'>): void {
    setToast((prev) => ({ ...next, id: (prev?.id ?? 0) + 1 }));
  }

  useEffect(() => {
    // Enquanto o Desfazer grava, o aviso fica na tela.
    if (toast === null || undoing) return;
    const id = window.setTimeout(() => {
      setToast(null);
    }, TOAST_MS);
    return () => {
      window.clearTimeout(id);
    };
  }, [toast, undoing]);

  async function undo(target: Undoable): Promise<void> {
    if (undoLock.current) return;
    undoLock.current = true;
    setUndoing(true);
    let result: VoidSaleResult | null;
    try {
      result = await voidSale({ saleId: target.saleId, reason: UNDO_REASON });
    } catch {
      result = null;
    }
    const outcome = undoOutcome(
      target.shortCode,
      result,
      cartCount(useCartStore.getState().cart) === 0,
    );
    if (outcome.restore) useCartStore.getState().restore(target.cart);
    showToast({ text: outcome.text, tone: outcome.tone, undo: null });
    undoLock.current = false;
    setUndoing(false);
    void queryClient.invalidateQueries({ queryKey: SELL_GRID_KEY });
    void queryClient.invalidateQueries({ queryKey: SALES_HISTORY_KEY });
    void queryClient.invalidateQueries({ queryKey: FAIR_KEY });
  }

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
    saleId: string,
    payments: readonly PaymentCommand[],
    sellAnyway: boolean,
    used: readonly UsedAccount[],
  ): Promise<RegisterSaleResult> {
    const cart = useCartStore.getState().cart;
    // Com feira aberta a venda baixa do local dela (1.8); fechada no meio, o caso de uso recusa.
    const command = {
      ...toSaleCommand(cart, payments),
      saleId,
      eventId: grid.data?.eventId ?? null,
    };
    const result = await registerSale(sellAnyway ? { ...command, sellAnyway: true } : command);
    // Id repetido = a venda já foi gravada (segundo envio): fecha como se tivesse concluído agora.
    const done = result.ok
      ? {
          shortCode: result.sale.shortCode,
          total: result.sale.totalCents,
          change: result.sale.changeCents,
        }
      : result.error === 'sale_already_registered'
        ? { shortCode: result.shortCode, total: null, change: cents(0) }
        : null;
    if (done !== null) {
      onTapFeedback();
      useCartStore.getState().clear();
      const undoable = { saleId, shortCode: done.shortCode, cart };
      setSheet(null);
      const text = [
        done.shortCode,
        ...(done.total === null ? [] : [formatBRL(done.total)]),
        ...(done.change > 0 ? [`troco ${formatBRL(done.change)}`] : []),
      ].join(' · ');
      // id novo a cada venda: o toast reinicia o prazo e a animação mesmo se já estiver na tela.
      showToast({ text, tone: 'ok', undo: undoable });
      void queryClient.invalidateQueries({ queryKey: SELL_GRID_KEY });
      void queryClient.invalidateQueries({ queryKey: SALES_HISTORY_KEY });
      void queryClient.invalidateQueries({ queryKey: FAIR_KEY });
      void queryClient.invalidateQueries({ queryKey: SYNC_STATUS_KEY });
      // Fora do caminho da venda: lembrar a conta não pode atrasar nem desfazer a venda.
      if (used.length > 0) {
        rememberLastAccounts(used)
          .then(() => queryClient.invalidateQueries({ queryKey: PAYMENT_ACCOUNTS_KEY }))
          .catch(() => undefined);
      }
    }
    return result;
  }

  function openCharge(): void {
    if (cartCount(useCartStore.getState().cart) > 0) {
      setSheet({ kind: 'charge', saleId: newSaleId() });
    }
  }

  const eventId = grid.data?.eventId ?? null;
  // Onde a venda baixa o estoque, com cara de botão (pedido do dono): abre a tela da feira.
  const locationChip = (
    <button
      type="button"
      onClick={onOpenFair}
      aria-label={
        eventId === null
          ? 'Vendendo do Ateliê, sem feira aberta. Abrir a tela da feira'
          : `Feira aberta: ${grid.data?.locationName ?? ''}. Abrir o painel da feira`
      }
      className={[
        'toque pressiona foco-chunky border-chunky rounded-chunky shadow-chunky-sm min-h-toque min-w-0 px-3',
        'truncate font-display text-lg font-semibold whitespace-nowrap text-tinta',
        eventId === null ? 'bg-papel' : 'bg-rosa',
      ].join(' ')}
    >
      {grid.data ? locationChipLabel(grid.data.locationName, eventId) : '…'}
    </button>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <header
        className={[
          'sticky top-0 z-20 -mt-[var(--safe-top)] bg-fundo px-4 pt-[calc(0.5rem+var(--safe-top))]',
          'border-b-[length:var(--espessura-borda)] border-borda',
        ].join(' ')}
      >
        <div className="flex items-center gap-2 pb-2">
          <h1 className="sr-only">Vender</h1>
          {/* Contador do dia (CONTEXTO §9 "Feira: … · 12 vendas") que abre o histórico (1.7). */}
          <button
            type="button"
            onClick={onOpenSales}
            aria-label={`${salesCountLabel(todaySales.data?.validCount)} hoje. Abrir o histórico de vendas`}
            className={[
              'toque pressiona foco-chunky border-chunky rounded-chunky shadow-chunky',
              'flex min-h-toque min-w-0 flex-1 flex-col justify-center bg-papel px-3 text-left text-tinta',
            ].join(' ')}
          >
            <span className="truncate font-display text-lg leading-tight font-semibold tabular-nums">
              {salesCountLabel(todaySales.data?.validCount)} ›
            </span>
            <span className="truncate text-xs font-bold">
              hoje · {deviceLetter}
              {banca ? ' · modo Banca' : ''}
            </span>
          </button>
          {syncChip?.(eventId !== null)}
          <Button
            size="compact"
            aria-label={`Tema: ${THEME_LABEL[theme]}. Tocar troca para ${THEME_LABEL[nextTheme(theme)]}`}
            onClick={() => {
              onThemeChange(nextTheme(theme));
            }}
          >
            Tema: {THEME_LABEL[theme]}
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
        {categories.length > 1 ? (
          <CategoryChips
            categories={categories}
            selected={category}
            onSelect={setCategory}
            leading={locationChip}
          />
        ) : (
          <div className="flex pt-1 pb-2">{locationChip}</div>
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
          <Toast
            key={toast.id}
            tone={toast.tone}
            action={
              toast.undo === null
                ? undefined
                : {
                    label: undoing ? 'Desfazendo…' : 'Desfazer',
                    disabled: undoing,
                    onClick: () => {
                      if (toast.undo !== null) void undo(toast.undo);
                    },
                  }
            }
          >
            {toast.text}
          </Toast>
        </div>
      )}

      <CartBar
        onOpenCart={() => {
          setSheet({ kind: 'cart' });
        }}
        onCharge={openCharge}
        whenEmpty={<TabBar active="vender" onSelect={onNavigate} />}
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
          accounts={paymentAccounts.data ?? NO_ACCOUNTS}
          onClose={() => {
            setSheet(null);
          }}
          onConclude={(payments, sellAnyway, used) =>
            conclude(sheet.saleId, payments, sellAnyway, used)
          }
        />
      )}
    </div>
  );
}

/** A cobrança lê o total do carrinho na hora de abrir. */
function ChargeTotal({
  accounts,
  onClose,
  onConclude,
}: {
  readonly accounts: PaymentAccounts;
  readonly onClose: () => void;
  readonly onConclude: ChargeSheetProps['onConclude'];
}) {
  const cart = useCartStore((s) => s.cart);
  const totals = cartTotals(cart);
  if (!totals.ok) return null;
  return (
    <ChargeSheet
      totalCents={totals.totals.total}
      itemCount={cartCount(cart)}
      accounts={accounts.accounts}
      lastAccounts={accounts.last}
      onClose={onClose}
      onConclude={onConclude}
    />
  );
}
