// Lotes do push por contagem e por bytes, e leitura do texto do QR (passo 2.3, D-39).
import { describe, expect, it } from 'vitest';
import type { JsonValue } from '../ports/Outbox';
import { jsonBytes, MAX_BATCH_BYTES, parsePairingText, splitBatches } from './protocol';

const op = (n: number, size = 10): JsonValue => ({ n, pad: 'x'.repeat(size) });

describe('splitBatches', () => {
  it('lista vazia não gera lote', () => {
    expect(splitBatches([], jsonBytes, 10)).toEqual([]);
  });

  it('corta pela contagem', () => {
    const ops = Array.from({ length: 5 }, (_, i) => op(i));
    expect(splitBatches(ops, jsonBytes, 10, 2).map((b) => b.length)).toEqual([2, 2, 1]);
  });

  it('corta pelo tamanho do corpo inteiro (envelope + operações + vírgulas)', () => {
    const one = jsonBytes(op(0, 100));
    const ops = Array.from({ length: 5 }, (_, i) => op(i, 100));
    // Cabem exatamente 2 por lote: envelope 20 + 2 operações + 1 vírgula.
    const limit = 20 + one * 2 + 1;
    const batches = splitBatches(ops, jsonBytes, 20, 200, limit);
    expect(batches.map((b) => b.length)).toEqual([2, 2, 1]);
    for (const batch of batches) {
      expect(jsonBytes({ device_id: 'x'.repeat(4), ops: batch })).toBeLessThanOrEqual(limit + 20);
    }
    // Um byte a menos e só cabe 1.
    expect(splitBatches(ops, jsonBytes, 20, 200, limit - 1).map((b) => b.length)).toEqual([
      1, 1, 1, 1, 1,
    ]);
  });

  it('operação maior que o limite vai sozinha (quem chama recusa)', () => {
    const big = op(1, MAX_BATCH_BYTES);
    expect(splitBatches([op(0), big, op(2)], jsonBytes, 10).map((b) => b.length)).toEqual([
      1, 1, 1,
    ]);
  });

  it('conta bytes em UTF-8, não caracteres', () => {
    expect(jsonBytes('ç')).toBe(4);
  });
});

describe('parsePairingText', () => {
  const code = 'hT3k0bq9M1x2Yw7ZpQe4Rg';

  it('aceita o código puro e o texto do QR', () => {
    expect(parsePairingText(`  ${code}\n`)).toBe(code);
    expect(
      parsePairingText(JSON.stringify({ v: 1, api: 'https://api.mimoolab.com.br/api/pos', code })),
    ).toBe(code);
  });

  it('ignora o "api" do texto, mesmo de outro domínio', () => {
    expect(parsePairingText(JSON.stringify({ v: 1, api: 'https://golpe.example', code }))).toBe(
      code,
    );
  });

  it('recusa versão, código ou JSON inválidos', () => {
    expect(parsePairingText('')).toBeNull();
    expect(parsePairingText('curto')).toBeNull();
    expect(parsePairingText('{')).toBeNull();
    expect(parsePairingText(JSON.stringify({ v: 2, code }))).toBeNull();
    expect(parsePairingText(JSON.stringify({ v: 1, code: 'com espaço no meio aqui' }))).toBeNull();
  });
});
