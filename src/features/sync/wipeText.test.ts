import { describe, expect, it } from 'vitest';
import { blockerText, rejectionsText, wipeErrorText } from './wipeText';

describe('textos da tela Trocar de celular (2.5)', () => {
  it('cada bloqueio diz o que fazer e leva à ação', () => {
    expect(blockerText('pending_sync', 1)).toMatchObject({ action: 'sync' });
    expect(blockerText('pending_sync', 1).text).toContain('1 registro ainda não foi');
    expect(blockerText('pending_sync', 5).text).toContain('5 registros ainda não foram');
    expect(blockerText('fair_open', 0)).toMatchObject({ action: 'fair' });
    expect(blockerText('banca', 0)).toMatchObject({ action: 'settings' });
    expect(blockerText('backup_missing', 3)).toMatchObject({ action: 'backup' });
    expect(blockerText('backup_outdated', 3).text).toContain('depois do último backup');
  });

  it('recusas e erros em frase curta', () => {
    expect(rejectionsText(1)).toContain('1 registro foi recusado');
    expect(rejectionsText(2)).toContain('2 registros foram recusados');
    expect(wipeErrorText('word_mismatch')).toContain('APAGAR');
    expect(wipeErrorText('backup_not_outside')).toContain('fora deste celular');
    expect(wipeErrorText('blocked')).toContain('confira');
    expect(wipeErrorText('unavailable')).toContain('celular');
  });
});
