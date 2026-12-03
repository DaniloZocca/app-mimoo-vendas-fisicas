// Carrinho (CONTEXTO §3 RF03): quantidade, remover, desconto por item ou na venda (motivo opcional).
import { formatBRL, multiplyCents, subtractCents } from '@/domain/money';
import { BottomSheet } from '@/ui/BottomSheet.tsx';
import { Button } from '@/ui/Button.tsx';
import { cartTotals, type CartLine } from './cart';
import { useCartStore } from './cartStore';
import { DiscountField } from './DiscountField';

export interface CartSheetProps {
  readonly onIncrement: (variantId: string) => void;
  readonly onCharge: () => void;
  readonly onClose: () => void;
}

function Line({
  line,
  onIncrement,
}: {
  readonly line: CartLine;
  readonly onIncrement: (variantId: string) => void;
}) {
  const setQty = useCartStore((s) => s.setQty);
  const setLineDiscount = useCartStore((s) => s.setLineDiscount);
  const gross = multiplyCents(line.unitPriceCents, line.qty);
  const net = gross >= line.discountCents ? subtractCents(gross, line.discountCents) : null;
  return (
    <li className="border-chunky rounded-chunky flex flex-col gap-2 bg-papel p-3 text-tinta">
      <div className="flex items-center gap-2">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-lg font-extrabold">{line.name}</span>
          <span className="truncate text-sm font-bold">
            {line.variantLabel} · {formatBRL(line.unitPriceCents)}
          </span>
        </span>
        <Button
          aria-label={`Tirar 1 ${line.name}`}
          onClick={() => {
            setQty(line.variantId, line.qty - 1);
          }}
        >
          <span aria-hidden="true" className="text-3xl leading-none">
            −
          </span>
        </Button>
        <span className="w-8 text-center font-display text-2xl font-semibold tabular-nums">
          {line.qty}
        </span>
        <Button
          variant="primary"
          aria-label={`Pôr 1 ${line.name}`}
          onClick={() => {
            onIncrement(line.variantId);
          }}
        >
          <span aria-hidden="true" className="text-3xl leading-none">
            +
          </span>
        </Button>
      </div>
      <DiscountField
        label="Desconto no item"
        value={line.discountCents}
        onChange={(value) => {
          setLineDiscount(line.variantId, value);
        }}
      />
      <p className="text-right font-display text-xl font-semibold tabular-nums">
        {net === null ? 'Desconto maior que o item' : formatBRL(net)}
      </p>
    </li>
  );
}

export function CartSheet({ onIncrement, onCharge, onClose }: CartSheetProps) {
  const cart = useCartStore((s) => s.cart);
  const setSaleDiscount = useCartStore((s) => s.setSaleDiscount);
  const totals = cartTotals(cart);
  return (
    <BottomSheet
      title="Carrinho"
      onClose={onClose}
      footer={
        <Button variant="primary" size="lg" fullWidth disabled={!totals.ok} onClick={onCharge}>
          {totals.ok ? `Cobrar ${formatBRL(totals.totals.total)}` : 'Confira o desconto'}
        </Button>
      }
    >
      {cart.lines.length === 0 ? (
        <p className="text-lg">O carrinho está vazio. Toque nos produtos para vender.</p>
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {cart.lines.map((line) => (
              <Line key={line.variantId} line={line} onIncrement={onIncrement} />
            ))}
          </ul>
          <section className="border-chunky rounded-chunky flex flex-col gap-2 bg-papel p-3 text-tinta">
            <DiscountField
              label="Desconto na venda"
              value={cart.discountCents}
              onChange={(value) => {
                setSaleDiscount(value, cart.discountReason);
              }}
            />
            <label className="flex flex-col gap-1 text-base font-bold">
              Motivo (opcional)
              <input
                value={cart.discountReason}
                maxLength={80}
                onChange={(event) => {
                  setSaleDiscount(cart.discountCents, event.target.value);
                }}
                className="foco-chunky border-chunky rounded-chunky-sm min-h-toque bg-papel px-3 text-lg text-tinta"
              />
            </label>
          </section>
        </>
      )}
    </BottomSheet>
  );
}
