// Relógio de verdade (passo 1.2). Único lugar do app que lê a hora do sistema.
import type { Clock } from '@/application/ports/Clock';

export const systemClock: Clock = {
  nowIso: () => new Date().toISOString(),
};
