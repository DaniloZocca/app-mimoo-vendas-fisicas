// Dublês das portas para os testes (nada de relógio nem aleatório de verdade, CLAUDE.md regra 5).
import type { Clock } from '../ports/Clock';
import type { ExportFile, FileExport, SaveOutcome } from '../ports/FileExport';
import type { IdGen } from '../ports/IdGen';
import type { DecodedPhoto, PhotoEncoder } from '../ports/PhotoEncoder';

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

/** Temporizador manual (2.3): `fire` roda o que está agendado, na ordem do prazo. */
export class ManualTimer {
  private next = 1;
  readonly pending = new Map<number, { readonly fn: () => void; readonly ms: number }>();

  schedule(fn: () => void, ms: number): unknown {
    const handle = this.next;
    this.next += 1;
    this.pending.set(handle, { fn, ms });
    return handle;
  }

  cancel(handle: unknown): void {
    this.pending.delete(handle as number);
  }

  /** Prazos agendados agora, em ms. */
  delays(): number[] {
    return [...this.pending.values()].map((p) => p.ms);
  }

  /** Dispara tudo que está agendado. */
  fire(): void {
    const due = [...this.pending.values()];
    this.pending.clear();
    for (const item of due) item.fn();
  }
}

/** Apagar dados (2.5) sem apagar nada: conta as chamadas. */
export class FakeDataWiper {
  wipes = 0;
  available = true;

  wipe(): Promise<void> {
    this.wipes += 1;
    return Promise.resolve();
  }
}

/**
 * Codificador de foto (2.6) sem canvas: a "imagem" é um Blob cujo texto é `largura×altura`; o
 * tamanho de cada qualidade vem de `bytesAt` (padrão: cabe na meta). Guarda as chamadas.
 */
export class FakePhotoEncoder implements PhotoEncoder {
  readonly encodes: {
    crop: { sx: number; sy: number; side: number };
    size: number;
    quality: number;
  }[] = [];
  released = 0;

  private readonly bytesAt: (quality: number) => number;

  constructor(bytesAt: (quality: number) => number = () => 1000) {
    this.bytesAt = bytesAt;
  }

  async decode(source: Blob): Promise<DecodedPhoto | null> {
    const match = /^(\d+)x(\d+)$/.exec(await source.text());
    if (match === null) return null;
    return {
      width: Number(match[1]),
      height: Number(match[2]),
      encode: (crop, size, quality) => {
        this.encodes.push({ crop: { ...crop }, size, quality });
        const bytes = this.bytesAt(quality);
        const body = 'A'.repeat(Math.ceil(bytes / 3) * 4);
        return Promise.resolve({ dataUrl: `data:image/webp;base64,${body}`, bytes });
      },
      release: () => {
        this.released += 1;
      },
    };
  }
}
