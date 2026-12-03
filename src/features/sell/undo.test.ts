// "Desfazer" do toast (passo 1.7): o carrinho só volta se o atual estiver vazio (pedido do dono).
import { describe, expect, it } from 'vitest';
import { undoOutcome } from './undo';

describe('undoOutcome', () => {
  it('estornou com o carrinho vazio: restaura e avisa', () => {
    expect(undoOutcome('V-A-0042', { ok: true, voidId: 'x', shortCode: 'V-A-0042' }, true)).toEqual(
      { restore: true, tone: 'ok', text: 'V-A-0042 desfeita' },
    );
  });

  it('estornou com itens do próximo cliente no carrinho: não restaura e avisa', () => {
    expect(
      undoOutcome('V-A-0042', { ok: true, voidId: 'x', shortCode: 'V-A-0042' }, false),
    ).toEqual({ restore: false, tone: 'ok', text: 'V-A-0042 desfeita (carrinho atual mantido)' });
  });

  it('já estava estornada: não restaura de novo', () => {
    expect(
      undoOutcome(
        'V-A-0042',
        { ok: false, error: 'sale_already_voided', shortCode: 'V-A-0042' },
        true,
      ),
    ).toEqual({ restore: false, tone: 'ok', text: 'V-A-0042 já estava desfeita' });
  });

  it('qualquer outro erro: manda para o histórico', () => {
    const text = 'Não deu para desfazer V-A-0042. Estorne em Vendas.';
    expect(undoOutcome('V-A-0042', { ok: false, error: 'sale_not_found' }, true)).toEqual({
      restore: false,
      tone: 'erro',
      text,
    });
    expect(undoOutcome('V-A-0042', null, true)).toEqual({ restore: false, tone: 'erro', text });
  });
});
