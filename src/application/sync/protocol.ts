// Formato das mensagens do sync (contrato docs/api/pos-sync.yaml, D-38/D-39): schemas Zod das
// respostas do site (toda entrada externa passa por Zod, CLAUDE.md regra 9) e a montagem dos lotes
// do push por contagem e por tamanho em bytes.
import { z } from 'zod';
import type { JsonValue } from '../ports/Outbox';

export const ULID = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const COLUMN = /^[a-z_][a-z0-9_]*$/;

const ulid = z.string().regex(ULID);
const iso = z.string().regex(ISO);

/** Até 200 operações por lote (o servidor recusa mais). */
export const MAX_BATCH_OPS = 200;
/** O servidor aceita até 128 KB; deixamos folga para cabeçalhos e diferenças de serialização. */
export const MAX_BATCH_BYTES = 120 * 1024;

export const pushResponseSchema = z.object({
  accepted: z.array(ulid),
  duplicates: z.array(ulid),
  rejected: z.array(
    z.object({
      op_id: ulid,
      reason: z.string().min(1).max(64),
      retryable: z.boolean(),
      fields: z.array(z.string()).optional(),
    }),
  ),
  server_time: iso,
});
export type PushResponse = z.infer<typeof pushResponseSchema>;

const remoteValue = z.union([
  z.string(),
  z.number().int().refine(Number.isSafeInteger),
  z.boolean(),
  z.null(),
  z.array(z.unknown()),
  z.record(z.string(), z.unknown()),
]);

const remoteRow = z
  .record(z.string().regex(COLUMN), remoteValue)
  .refine((row) => typeof row.id === 'string' && ULID.test(row.id), { error: 'id inválido' })
  .refine(
    (row) =>
      row.server_updated_at === undefined ||
      row.server_updated_at === null ||
      (typeof row.server_updated_at === 'string' && ISO.test(row.server_updated_at)),
    { error: 'server_updated_at inválido' },
  );

export const pullResponseSchema = z.object({
  changes: z.record(
    z.string().regex(COLUMN),
    z.object({ upserted: z.array(remoteRow), deleted: z.array(ulid) }),
  ),
  checkpoint: z.string().max(2048).nullable(),
  has_more: z.boolean(),
  server_time: iso,
});
export type PullResponse = z.infer<typeof pullResponseSchema>;

export const pairResponseSchema = z.object({
  device_id: ulid,
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  server_time: iso,
});

export const errorSchema = z.object({ code: z.string(), message: z.string().optional() });

/** Código do erro do site (`device_revoked`…), ou `null` se o corpo não for o esperado. */
export function errorCode(data: unknown): string | null {
  const parsed = errorSchema.safeParse(data);
  return parsed.success ? parsed.data.code : null;
}

const encoder = new TextEncoder();

/** Tamanho em bytes (UTF-8) do valor serializado em JSON. */
export function jsonBytes(value: JsonValue): number {
  return encoder.encode(JSON.stringify(value)).length;
}

/**
 * Divide as operações em lotes de até `maxOps` operações **e** `maxBytes` bytes no corpo inteiro
 * (`envelopeBytes` = o corpo com a lista vazia; `sizeOf` = bytes da operação em JSON). Uma operação
 * que sozinha passa do limite vai num lote só dela (quem chama recusa).
 */
export function splitBatches<T>(
  ops: readonly T[],
  sizeOf: (op: T) => number,
  envelopeBytes: number,
  maxOps = MAX_BATCH_OPS,
  maxBytes = MAX_BATCH_BYTES,
): T[][] {
  const batches: T[][] = [];
  let current: T[] = [];
  let size = envelopeBytes;
  for (const op of ops) {
    const opSize = sizeOf(op);
    if (current.length > 0 && (current.length >= maxOps || size + 1 + opSize > maxBytes)) {
      batches.push(current);
      current = [];
      size = envelopeBytes;
    }
    // A vírgula entre as operações também conta.
    size += current.length > 0 ? opSize + 1 : opSize;
    current.push(op);
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

/**
 * O texto do QR (`{"v":1,"api":"…","code":"…"}`) ou só o código. O campo `api` é **ignorado**: o
 * app usa sempre o endereço fixo do build (pedido do dono). Devolve o código ou `null`.
 */
export function parsePairingText(text: string): string | null {
  const trimmed = text.trim();
  const code = /^[A-Za-z0-9_-]{16,64}$/;
  if (code.test(trimmed)) return trimmed;
  let json: unknown;
  try {
    json = JSON.parse(trimmed);
  } catch {
    return null;
  }
  const parsed = z.object({ v: z.literal(1), code: z.string().regex(code) }).safeParse(json);
  return parsed.success ? parsed.data.code : null;
}
