import { describe, expect, it } from 'vitest';
import { checkWipe, isWipeWord, WIPE_WORD, type WipeFacts } from './dataWipe';

const CLEAN: WipeFacts = {
  banca: false,
  fairOpen: false,
  canSync: true,
  pendingOps: 0,
  lastPendingAt: null,
  lastBackupAt: null,
  finalRejections: 0,
};

describe('checkWipe (2.5)', () => {
  it('conectado e tudo enviado: libera sem confirmar backup', () => {
    expect(checkWipe(CLEAN)).toEqual({
      blockers: [],
      needsOutsideBackup: false,
      finalRejections: 0,
    });
  });

  it('conectado com operação pendente: bloqueia até sincronizar (mesmo com backup novo)', () => {
    const check = checkWipe({
      ...CLEAN,
      pendingOps: 3,
      lastPendingAt: '2026-12-11T10:00:00.000Z',
      lastBackupAt: '2026-12-11T11:00:00.000Z',
    });
    expect(check.blockers).toEqual(['pending_sync']);
    expect(check.needsOutsideBackup).toBe(false);
  });

  it('feira aberta e modo Banca bloqueiam', () => {
    expect(checkWipe({ ...CLEAN, banca: true, fairOpen: true }).blockers).toEqual([
      'banca',
      'fair_open',
    ]);
  });

  it('recusa definitiva não bloqueia, só avisa', () => {
    expect(checkWipe({ ...CLEAN, finalRejections: 2 })).toEqual({
      blockers: [],
      needsOutsideBackup: false,
      finalRejections: 2,
    });
  });

  describe('sem conexão com o site (nunca conectado ou bloqueado)', () => {
    const offline = { ...CLEAN, canSync: false, pendingOps: 5 };

    it('sem nenhuma operação: libera', () => {
      expect(checkWipe({ ...CLEAN, canSync: false }).blockers).toEqual([]);
    });

    it('sem backup: bloqueia', () => {
      expect(checkWipe({ ...offline, lastPendingAt: '2026-12-11T10:00:00.000Z' }).blockers).toEqual(
        ['backup_missing'],
      );
    });

    it('backup anterior à última operação: bloqueia', () => {
      expect(
        checkWipe({
          ...offline,
          lastPendingAt: '2026-12-11T10:00:00.001Z',
          lastBackupAt: '2026-12-11T10:00:00.000Z',
        }).blockers,
      ).toEqual(['backup_outdated']);
    });

    it('backup depois da última operação: libera pedindo a confirmação de backup fora', () => {
      for (const lastBackupAt of ['2026-12-11T10:00:00.000Z', '2026-12-11T12:00:00.000Z']) {
        expect(
          checkWipe({ ...offline, lastPendingAt: '2026-12-11T10:00:00.000Z', lastBackupAt }),
        ).toEqual({ blockers: [], needsOutsideBackup: true, finalRejections: 0 });
      }
    });

    it('pendente sem data conhecida mas com backup: pede a confirmação', () => {
      expect(
        checkWipe({ ...offline, lastBackupAt: '2026-12-11T10:00:00.000Z' }).needsOutsideBackup,
      ).toBe(true);
    });
  });
});

describe('isWipeWord', () => {
  it('só aceita APAGAR em maiúsculas', () => {
    expect(WIPE_WORD).toBe('APAGAR');
    expect(isWipeWord('APAGAR')).toBe(true);
    expect(isWipeWord('  APAGAR ')).toBe(true);
    expect(isWipeWord('apagar')).toBe(false);
    expect(isWipeWord('SIM')).toBe(false);
    expect(isWipeWord('')).toBe(false);
  });
});
