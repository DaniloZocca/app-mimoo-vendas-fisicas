// Chip do sync e textos (passo 2.3, RF19).
import { describe, expect, it } from 'vitest';
import type { SyncStatus } from '@/application/sync/syncStatus';
import { backupOverdue, syncChipState } from './chipState';
import { authErrorText, outcomeText, pairErrorText, problemText } from './syncText';

const NOW = '2026-12-12T18:00:00.000Z';
const status = (extra: Partial<SyncStatus> = {}): SyncStatus => ({
  paired: true,
  authError: null,
  pending: 0,
  problems: [],
  lastOkAt: null,
  lastBackupAt: '2026-12-12T08:00:00.000Z',
  ...extra,
});
const ctx = { fairOpen: false, nowIso: NOW, running: false };

describe('syncChipState', () => {
  it('não aparece sem conectar ao site', () => {
    expect(syncChipState(status({ paired: false }), ctx)).toBeNull();
  });

  it('ok, pendentes e sincronizando', () => {
    expect(syncChipState(status(), ctx)).toMatchObject({ tone: 'ok', text: '☁ ok' });
    expect(syncChipState(status({ pending: 12 }), ctx)).toEqual({
      tone: 'pending',
      text: '☁ 12',
      label: 'Sync com o site: 12 alterações a enviar. Abrir o sync',
    });
    expect(syncChipState(status({ pending: 1 }), { ...ctx, running: true })).toEqual({
      tone: 'pending',
      text: '☁ …',
      label: 'Sync com o site: 1 alteração a enviar. Sincronizando. Abrir o sync',
    });
  });

  it('vermelho com recusa, aparelho bloqueado ou backup velho durante a feira', () => {
    const problem = {
      opId: 'x',
      entity: 'sales',
      entityId: 'y',
      op: 'insert' as const,
      reason: 'invalid_payload',
      attempts: 1,
      final: true,
      createdAt: NOW,
    };
    expect(syncChipState(status({ problems: [problem] }), ctx)).toMatchObject({
      tone: 'alert',
      text: '☁ !',
      label: 'Sync com o site: 1 recusa; tudo enviado. Abrir o sync',
    });
    expect(syncChipState(status({ problems: [problem, problem] }), ctx)?.label).toContain(
      '2 recusas',
    );
    expect(syncChipState(status({ authError: 'device_revoked' }), ctx)?.tone).toBe('alert');
    const oldBackup = status({ lastBackupAt: '2026-12-11T17:59:59.000Z' });
    expect(syncChipState(oldBackup, ctx)?.tone).toBe('ok');
    expect(syncChipState(oldBackup, { ...ctx, fairOpen: true })).toMatchObject({
      tone: 'alert',
      label: 'Sync com o site: backup com mais de 24 horas; tudo enviado. Abrir o sync',
    });
    expect(syncChipState(oldBackup, { ...ctx, fairOpen: true, running: true })?.text).toBe('☁ …');
  });
});

describe('backupOverdue', () => {
  it('nunca feito ou com mais de 24 h', () => {
    expect(backupOverdue(null, NOW)).toBe(true);
    expect(backupOverdue('2026-12-11T18:00:00.000Z', NOW)).toBe(false);
    expect(backupOverdue('2026-12-11T17:59:59.999Z', NOW)).toBe(true);
  });
});

describe('textos', () => {
  it('recusa definitiva e retentável', () => {
    const base = { opId: 'x', entityId: 'y', op: 'update' as const, attempts: 11, createdAt: NOW };
    expect(problemText({ ...base, entity: 'filaments', reason: 'conflict', final: true })).toEqual({
      title: 'Filamento',
      detail: 'Recusado pelo site: alterado no site depois; vale a versão do site.',
    });
    expect(
      problemText({ ...base, entity: 'sales', reason: 'missing_reference', final: false }),
    ).toEqual({
      title: 'Venda',
      detail: 'Ainda não aceito (11 tentativas): falta um registro ligado a este; tento de novo.',
    });
    expect(problemText({ ...base, entity: 'nova', reason: 'novo', final: true }).title).toBe(
      'nova',
    );
  });

  it('resultado do sync', () => {
    expect(outcomeText({ ok: true, kind: 'full', sent: 1, rejected: 0, pulled: 3 })).toEqual({
      tone: 'ok',
      text: 'Sincronizado: 1 enviado, 3 recebidos.',
    });
    expect(outcomeText({ ok: true, kind: 'push', sent: 2, rejected: 1, pulled: 0 })).toEqual({
      tone: 'alerta',
      text: 'Sincronizado: 2 enviados, 1 recusa.',
    });
    expect(outcomeText({ ok: true, kind: 'full', sent: 0, rejected: 0, pulled: 1 }).text).toBe(
      'Sincronizado: 0 enviados, 1 recebido.',
    );
    expect(
      outcomeText({ ok: false, kind: 'full', error: 'network', transient: true, code: null }),
    ).toMatchObject({ tone: 'erro' });
    expect(
      outcomeText({
        ok: false,
        kind: 'full',
        error: 'unauthorized',
        transient: false,
        code: 'device_revoked',
      }).text,
    ).toBe('O site bloqueou este aparelho. Conecte de novo com um código novo.');
  });

  it('erros do pareamento e do acesso', () => {
    expect(pairErrorText('code_invalid')).toContain('15 minutos');
    expect(authErrorText('qualquer')).toContain('Conecte de novo');
  });
});
