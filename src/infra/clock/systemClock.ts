// Relógio de verdade (passo 1.2). Único lugar do app que lê a hora e o fuso do sistema.
import type { Clock } from '@/application/ports/Clock';

export const systemClock: Clock = {
  nowIso: () => new Date().toISOString(),
  // getTimezoneOffset é positivo a oeste (São Paulo = 180); a porta usa a convenção ISO (−180).
  offsetMinutesAt: (iso) => 0 - new Date(iso).getTimezoneOffset(),
};
