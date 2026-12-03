// Estorno de venda (passo 1.7, CONTEXTO §7.3): motivo obrigatório, Desfazer com motivo fixo e
// Pix de venda estornada fora do "a conferir".
import { describe, expect, it } from 'vitest';
import { checkVoidReason, isPixToCheck, UNDO_REASON, VOID_REASON_MAX } from './saleVoid';

describe('checkVoidReason', () => {
  it('aceita e apara o motivo', () => {
    expect(checkVoidReason('  Cliente desistiu ')).toEqual({
      ok: true,
      reason: 'Cliente desistiu',
    });
  });

  it('o motivo do Desfazer é "Desfeita pelo operador"', () => {
    expect(UNDO_REASON).toBe('Desfeita pelo operador');
    expect(checkVoidReason(UNDO_REASON)).toEqual({ ok: true, reason: UNDO_REASON });
  });

  it('recusa vazio ou só espaços', () => {
    expect(checkVoidReason('')).toEqual({ ok: false, error: 'reason_required' });
    expect(checkVoidReason('   ')).toEqual({ ok: false, error: 'reason_required' });
  });

  it(`aceita até ${String(VOID_REASON_MAX)} caracteres e recusa acima`, () => {
    expect(VOID_REASON_MAX).toBe(120);
    expect(checkVoidReason('a'.repeat(120))).toMatchObject({ ok: true });
    expect(checkVoidReason('a'.repeat(121))).toEqual({ ok: false, error: 'reason_too_long' });
  });
});

describe('isPixToCheck', () => {
  it('Pix pendente de venda válida está "a conferir"', () => {
    expect(
      isPixToCheck(
        { method: 'pix_static', status: 'pending_confirmation', confirmed: false },
        false,
      ),
    ).toBe(true);
  });

  it('Pix de venda estornada sai do "a conferir"', () => {
    expect(
      isPixToCheck(
        { method: 'pix_static', status: 'pending_confirmation', confirmed: false },
        true,
      ),
    ).toBe(false);
  });

  it('Pix já confirmado não está a conferir', () => {
    expect(
      isPixToCheck(
        { method: 'pix_static', status: 'pending_confirmation', confirmed: true },
        false,
      ),
    ).toBe(false);
  });

  it('dinheiro e cartão nunca estão a conferir', () => {
    expect(isPixToCheck({ method: 'cash', status: 'confirmed', confirmed: false }, false)).toBe(
      false,
    );
    expect(
      isPixToCheck({ method: 'card_machine', status: 'confirmed', confirmed: false }, false),
    ).toBe(false);
  });
});
