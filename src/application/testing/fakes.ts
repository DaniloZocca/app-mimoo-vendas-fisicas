// Dublês das portas para os testes (nada de relógio nem aleatório de verdade, CLAUDE.md regra 5).
import type { Clock } from '../ports/Clock';
import type { ExportFile, FileExport, SaveOutcome } from '../ports/FileExport';
import type { IdGen } from '../ports/IdGen';

/** Relógio parado num instante; `advance` anda em ms. Fuso fixo (padrão UTC; São Paulo = −180). */
export class ManualClock implements Clock {
  private ms: number;
  private readonly offsetMinutes: number;

  constructor(iso = '2026-12-03T12:00:00.000Z', offsetMinutes = 0) {
    this.ms = Date.parse(iso);
    this.offsetMinutes = offsetMinutes;
  }

  offsetMinutesAt(): number {
    return this.offsetMinutes;
  }

  nowIso(): string {
    return new Date(this.ms).toISOString();
  }

  advance(ms: number): void {
    this.ms += ms;
  }
}

/** Ids previsíveis com 26 caracteres: `01JE0000000000000000000001`, `…02`… */
export class SequentialIdGen implements IdGen {
  private next = 1;

  newId(): string {
    const id = `01JE${String(this.next).padStart(22, '0')}`;
    this.next += 1;
    return id;
  }
}

/** Arquivos exportados guardados em memória (1.11); `failWith` faz a gravação falhar. */
export class MemoryFileExport implements FileExport {
  readonly saved: { readonly files: readonly ExportFile[]; readonly share: boolean }[] = [];
  failWith: Error | null = null;

  save(files: readonly ExportFile[], options: { readonly share: boolean }): Promise<SaveOutcome> {
    if (this.failWith !== null) return Promise.reject(this.failWith);
    this.saved.push({ files, share: options.share });
    return Promise.resolve({ where: 'documents', shared: options.share });
  }
}
