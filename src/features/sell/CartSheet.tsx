// Carrinho (CONTEXTO §3 RF03): cada item mostra só nome, − qtd + e subtotal; o desconto do item e o da
// venda (com motivo opcional) ficam recolhidos atrás de um botão "Desconto" até o operador tocar.
import { useState } from 'react';
import { formatBRL, multiplyCents, subtractCents, type Cents } from '@/domain/money';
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

const STEP_CLASS = 'text-3xl leading-none';

/** Botão que abre/fecha um bloco de desconto; mostra o valor quando há desconto. */
function DiscountToggle({
  label,
  value,
  open,
  onToggle,
}: {
  readonly label: string;
  readonly value: Cents;
  readonly open: boolean;
  readonly onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className="toque pressiona foco-chunky border-chunky-fino rounded-chunky-sm min-h-toque bg-papel px-3 text-base font-bold text-tinta"
    >
      {value > 0 ? `${label}: −${formatBRL(value)}` : label}
    </button>
  );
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
  const [open, setOpen] = useState(false);
  const gross = multiplyCents(line.unitPriceCents, line.qty);
  const net = gross >= line.discountCents ? subtractCents(gross, line.discountCents) : null;
  return (
    <li className="border-chunky rounded-chunky flex flex-col gap-2 bg-papel p-3 text-tinta">
      <div className="flex items-center gap-2">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-lg leading-tight font-extrabold">{line.name}</span>
          <span className="truncate text-sm font-bold">{line.variantLabel}</span>
        </span>
        <Button
          aria-label={`Tirar 1 ${line.name}`}
          onClick={() => {
            setQty(line.variantId, line.qty - 1);
          }}
        >
          <span aria-hidden="true" className={STEP_CLASS}>
            −
          </span>
        </Button>
        <span className="w-7 text-center font-display text-2xl font-semibold tabular-nums">
          {line.qty}
        </span>
        <Button
          variant="primary"
          aria-label={`Pôr 1 ${line.name}`}
          onClick={() => {
            onIncrement(line.variantId);
          }}
        >
          <span aria-hidden="true" className={STEP_CLASS}>
            +
          </span>
        </Button>
      </div>
      <div className="flex items-center justify-between gap-2">
        <DiscountToggle
          label="Desconto"
          value={line.discountCents}
          open={open}
          onToggle={() => {
            setOpen(!open);
          }}
        />
        <span className="font-display text-xl font-semibold tabular-nums">
          {net === null ? 'Desconto maior que o item' : formatBRL(net)}
        </span>
      </div>
      {open && (
        <DiscountField
          label="Desconto no item"
          value={line.discountCents}
          onChange={(value) => {
            setLineDiscount(line.variantId, value);
          }}
        />
      )}
    </li>
  );
}

export function CartSheet({ onIncrement, onCharge, onClose }: CartSheetProps) {
  const cart = useCartStore((s) => s.cart);
  const setSaleDiscount = useCartStore((s) => s.setSaleDiscount);
  const [saleOpen, setSaleOpen] = useState(false);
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
          <DiscountToggle
            label="Desconto na venda"
            value={cart.discountCents}
            open={saleOpen}
            onToggle={() => {
              setSaleOpen(!saleOpen);
            }}
          />
          {saleOpen && (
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
          )}
        </>
      )}
    </BottomSheet>
  );
}
