// IdGen com ULID monotônico (passo 1.2, D-22): tempo do `Clock` injetado e 80 bits do
// `crypto.getRandomValues` (existe no WebView do Android 7+ e no Node 24).
import type { Clock } from '@/application/ports/Clock';
import type { IdGen } from '@/application/ports/IdGen';
import { createMonotonicUlid } from '@/domain/ulid';

export type RandomBytes = () => Uint8Array;

export const cryptoRandomBytes: RandomBytes = () => crypto.getRandomValues(new Uint8Array(10));

export function createUlidIdGen(clock: Clock, randomBytes: RandomBytes = cryptoRandomBytes): IdGen {
  const next = createMonotonicUlid();
  return {
    newId: () => next(Date.parse(clock.nowIso()), randomBytes),
  };
}
