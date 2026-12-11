import { describe, expect, it } from 'vitest';
import type { RegisterSaleError } from '@/application/sales/registerSale';
import { saleErrorMessage } from './saleError';

describe('saleErrorMessage', () => {
  const cases: [RegisterSaleError, string][] = [
    [{ ok: false, error: 'empty_cart' }, 'O carrinho está vazio.'],
    [{ ok: false, error: 'invalid_qty' }, 'quantidade inválida'],
    [{ ok: false, error: 'invalid_discount' }, 'desconto'],
    [{ ok: false, error: 'item_discount_exceeds_line' }, 'desconto'],
    [{ ok: false, error: 'discount_exceeds_subtotal' }, 'desconto'],
    [{ ok: false, error: 'kit_price_above_items', bundleId: 'k' }, 'kit'],
    [{ ok: false, error: 'bundle_unavailable', bundleId: 'k' }, 'kit'],
    [{ ok: false, error: 'variant_unavailable', variantId: 'v' }, 'saiu do catálogo'],
    [{ ok: false, error: 'no_price', variantId: 'v' }, 'sem preço'],
    [{ ok: false, error: 'insufficient_stock', variantIds: ['v'] }, 'saldo'],
    [{ ok: false, error: 'event_not_open' }, 'feira'],
    [{ ok: false, error: 'awaiting_first_sync' }, 'primeira sincronização'],
    [{ ok: false, error: 'no_warehouse' }, 'Ajustes'],
    [{ ok: false, error: 'no_cost_settings' }, 'Ajustes'],
    [{ ok: false, error: 'payments_mismatch' }, 'não fecha'],
    [
      { ok: false, error: 'sale_already_registered', saleId: 's', shortCode: 'V-A-0007' },
      'já foi registrada (V-A-0007)',
    ],
    [{ ok: false, error: 'cash_received_short', index: 0 }, 'não foi aceito'],
  ];

  it.each(cases)('%o', (result, text) => {
    expect(saleErrorMessage(result)).toContain(text);
  });
});
