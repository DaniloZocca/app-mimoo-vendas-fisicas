// Mutex, fila de no máximo 1 e backoff do sync (passo 2.3, pedido do dono).
import { describe, expect, it } from 'vitest';
import { ManualTimer } from '../testing/fakes';
import type { SyncKind, SyncOutcome } from './syncNow';
import { BACKOFF_MS, createSyncRunner } from './syncRunner';

const ok = (kind: SyncKind): SyncOutcome => ({ ok: true, kind, sent: 0, rejected: 0, pulled: 0 });
const offline = (kind: SyncKind): SyncOutcome => ({
  ok: false,
  kind,
  error: 'network',
  transient: true,
  code: null,
});

/** Rodada controlada pelo teste: cada chamada fica esperando `finish`. */
function controlled() {
  const calls: { kind: SyncKind; finish: (o: SyncOutcome) => void }[] = [];
  const run = (kind: SyncKind) =>
    new Promise<SyncOutcome>((resolve) => {
      calls.push({ kind, finish: resolve });
    });
  return { calls, run };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('createSyncRunner', () => {
  it('um sync por vez; pedidos durante o sync viram 1 na fila e reaproveitam o mesmo', async () => {
    const { calls, run } = controlled();
    const runner = createSyncRunner(run, new ManualTimer());
    const first = runner.request('push');
    expect(runner.getState().running).toBe(true);
    const second = runner.request('push');
    const third = runner.request('full');
    const fourth = runner.request('push');
    expect(calls.map((c) => c.kind)).toEqual(['push']);
    calls[0]?.finish(ok('push'));
    expect(await first).toEqual(ok('push'));
    await tick();
    // Só mais uma rodada, e `full` venceu `push`.
    expect(calls.map((c) => c.kind)).toEqual(['push', 'full']);
    calls[1]?.finish(ok('full'));
    expect(await second).toEqual(ok('full'));
    expect(await third).toBe(await fourth);
    await tick();
    expect(calls).toHaveLength(2);
    expect(runner.getState()).toEqual({ running: false, last: ok('full'), retryScheduled: false });
  });

  it('falha passageira: tenta em 5 s, 30 s, 2 min e 10 min e para', async () => {
    const timer = new ManualTimer();
    const kinds: SyncKind[] = [];
    const runner = createSyncRunner((kind) => {
      kinds.push(kind);
      return Promise.resolve(offline(kind));
    }, timer);
    await runner.request('full');
    const seen: number[] = [];
    for (const expected of BACKOFF_MS) {
      expect(timer.delays()).toEqual([expected]);
      seen.push(expected);
      timer.fire();
      await tick();
    }
    expect(seen).toEqual([5_000, 30_000, 120_000, 600_000]);
    expect(timer.delays()).toEqual([]);
    expect(runner.getState().retryScheduled).toBe(false);
    expect(kinds).toEqual(['full', 'full', 'full', 'full', 'full']);
  });

  it('pedido novo cancela a espera e recomeça o backoff; sucesso zera', async () => {
    const timer = new ManualTimer();
    let online = false;
    const runner = createSyncRunner(
      (kind) => Promise.resolve(online ? ok(kind) : offline(kind)),
      timer,
    );
    await runner.request('push');
    timer.fire();
    await tick();
    expect(timer.delays()).toEqual([30_000]);
    await runner.request('push');
    expect(timer.delays()).toEqual([5_000]);
    online = true;
    timer.fire();
    await tick();
    expect(timer.delays()).toEqual([]);
    expect(runner.getState().last).toEqual(ok('push'));
  });

  it('erro que não é passageiro não agenda nada; exceção vira erro passageiro', async () => {
    const timer = new ManualTimer();
    const runner = createSyncRunner(
      (kind) =>
        Promise.resolve({ ok: false, kind, error: 'unauthorized', transient: false, code: null }),
      timer,
    );
    await runner.request('full');
    expect(timer.delays()).toEqual([]);

    const broken = createSyncRunner(() => Promise.reject(new Error('banco')), timer);
    expect(await broken.request('push')).toEqual({
      ok: false,
      kind: 'push',
      error: 'server',
      transient: true,
      code: 'unexpected',
    });
    expect(timer.delays()).toEqual([5_000]);
  });

  it('avisa quem assina a cada mudança e para de avisar', async () => {
    const runner = createSyncRunner((kind) => Promise.resolve(ok(kind)), new ManualTimer());
    let calls = 0;
    const stop = runner.subscribe(() => {
      calls += 1;
    });
    await runner.request('push');
    expect(calls).toBeGreaterThanOrEqual(2);
    stop();
    const before = calls;
    await runner.request('push');
    expect(calls).toBe(before);
  });
});
