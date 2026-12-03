// Testes do domínio pix (CONTEXTO §7.6). Os vetores do CONTEXTO aparecem literalmente aqui.
// Os payloads esperados com valor foram conferidos com uma implementação independente do
// CRC16-CCITT-FALSE (fora do repositório) antes de o código existir.
import { describe, expect, it } from 'vitest';
import { cents } from './money';
import {
  PIX_TXID_FALLBACK,
  buildPixPayload,
  crc16,
  formatPixAmount,
  pixText,
  txidFromShortCode,
} from './pix';

const BCB_KEY = '123e4567-e12b-12d1-a456-426655440000';

describe('crc16 (CRC16-CCITT-FALSE)', () => {
  it('vetor de referência: crc16("123456789") = 29B1', () => {
    expect(crc16('123456789')).toBe('29B1');
  });

  it('exemplo do manual do BR Code do Banco Central → 1D3D', () => {
    expect(
      crc16(
        '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304',
      ),
    ).toBe('1D3D');
  });

  it('texto vazio devolve o valor inicial FFFF', () => {
    expect(crc16('')).toBe('FFFF');
  });

  it('sempre 4 dígitos hex maiúsculos, com zero à esquerda', () => {
    for (const text of ['A', 'mimoo', 'VA0042', 'pix']) {
      expect(crc16(text)).toMatch(/^[0-9A-F]{4}$/);
    }
  });

  it('calcula sobre os bytes UTF-8, não sobre as unidades UTF-16', () => {
    // "ção" tem 3 caracteres e 5 bytes em UTF-8.
    expect(crc16('ção')).toBe('DDFE');
  });
});

describe('formatPixAmount', () => {
  it('ponto decimal e 2 casas, sem separador de milhar', () => {
    expect(formatPixAmount(cents(3750))).toBe('37.50');
    expect(formatPixAmount(cents(5))).toBe('0.05');
    expect(formatPixAmount(cents(80))).toBe('0.80');
    expect(formatPixAmount(cents(100))).toBe('1.00');
    expect(formatPixAmount(cents(123456789))).toBe('1234567.89');
  });

  it('recusa zero e negativo', () => {
    expect(() => formatPixAmount(cents(0))).toThrow(RangeError);
    expect(() => formatPixAmount(cents(-100))).toThrow(RangeError);
  });

  it('recusa valor que não cabe nos 13 caracteres do campo 54', () => {
    expect(formatPixAmount(cents(999999999999))).toBe('9999999999.99');
    expect(() => formatPixAmount(cents(1000000000000))).toThrow(RangeError);
  });
});

describe('pixText (nome e cidade sem acento)', () => {
  it('tira acentos e cedilha', () => {
    expect(pixText('São Gonçalo', 15)).toBe('Sao Goncalo');
    expect(pixText('JOÃO DA CONCEIÇÃO', 25)).toBe('JOAO DA CONCEICAO');
  });

  it('remove o que não é ASCII imprimível e junta espaços', () => {
    expect(pixText('  Mimoo  Lab ✨\n', 25)).toBe('Mimoo Lab');
  });

  it('corta no limite sem deixar espaço sobrando no fim', () => {
    expect(pixText('Rio de Janeiro Capital', 15)).toBe('Rio de Janeiro');
    expect(pixText('MimooLab Impressoes 3D Ltda ME', 25)).toBe('MimooLab Impressoes 3D Lt');
  });
});

describe('txidFromShortCode', () => {
  it('usa o short_code sem hífen', () => {
    expect(txidFromShortCode('VA-0042')).toBe('VA0042');
    expect(txidFromShortCode('va-0042')).toBe('va0042');
  });

  it('recusa código vazio ou maior que 25 caracteres', () => {
    expect(() => txidFromShortCode('-')).toThrow(RangeError);
    expect(() => txidFromShortCode('A'.repeat(26))).toThrow(RangeError);
  });
});

describe('buildPixPayload', () => {
  it('com valor e txid: TLV na ordem do §7.6 e CRC no fim', () => {
    expect(
      buildPixPayload({
        key: BCB_KEY,
        merchantName: 'MIMOOLAB',
        merchantCity: 'SAO PAULO',
        amount: cents(3750),
        txid: 'VA0042',
      }),
    ).toBe(
      '00020101021126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-426655440000520400005303986540537.505802BR5908MIMOOLAB6009SAO PAULO62100506VA00426304212E',
    );
  });

  it('sem txid usa o fallback *** e limpa acentos de nome e cidade', () => {
    expect(PIX_TXID_FALLBACK).toBe('***');
    expect(
      buildPixPayload({
        key: BCB_KEY,
        merchantName: 'João da Conceição',
        merchantCity: 'São Gonçalo',
        amount: cents(5),
      }),
    ).toBe(
      '00020101021126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-42665544000052040000530398654040.055802BR5917Joao da Conceicao6011Sao Goncalo62070503***630453A1',
    );
  });

  it('sem valor (placa impressa, plano B) omite o campo 54', () => {
    const payload = buildPixPayload({
      key: BCB_KEY,
      merchantName: 'Fulano de Tal',
      merchantCity: 'BRASILIA',
    });
    // Mesmo conteúdo do exemplo do Banco Central, com o campo 01=11 (estático) do §7.6.
    const body =
      '000201010211' +
      '26580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-426655440000' +
      '5204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304';
    expect(payload).toBe(body + crc16(body));
    expect(payload).not.toContain('5404');
  });

  it('o CRC final confere com o resto do payload', () => {
    const payload = buildPixPayload({
      key: 'pix@exemplo.com.br',
      merchantName: 'Mimoo',
      merchantCity: 'Curitiba',
      amount: cents(12990),
      txid: txidFromShortCode('VB-0107'),
    });
    expect(payload.slice(-8, -4)).toBe('6304');
    expect(crc16(payload.slice(0, -4))).toBe(payload.slice(-4));
  });

  it('apara espaços da chave', () => {
    const payload = buildPixPayload({
      key: `  ${BCB_KEY} `,
      merchantName: 'Mimoo',
      merchantCity: 'Curitiba',
    });
    expect(payload).toContain(`0136${BCB_KEY}`);
  });

  it('recusa chave vazia, com espaço no meio, fora do ASCII ou maior que 77', () => {
    const base = { merchantName: 'Mimoo', merchantCity: 'Curitiba' };
    expect(() => buildPixPayload({ ...base, key: '   ' })).toThrow(RangeError);
    expect(() => buildPixPayload({ ...base, key: 'pix @exemplo.com' })).toThrow(RangeError);
    expect(() => buildPixPayload({ ...base, key: 'joão@exemplo.com' })).toThrow(RangeError);
    expect(() => buildPixPayload({ ...base, key: 'a'.repeat(78) })).toThrow(RangeError);
    expect(buildPixPayload({ ...base, key: 'a'.repeat(77) })).toContain(
      '26990014br.gov.bcb.pix0177',
    );
  });

  it('recusa nome ou cidade que fica vazio depois de limpar', () => {
    expect(() =>
      buildPixPayload({ key: BCB_KEY, merchantName: '✨✨', merchantCity: 'Curitiba' }),
    ).toThrow(RangeError);
    expect(() =>
      buildPixPayload({ key: BCB_KEY, merchantName: 'Mimoo', merchantCity: '   ' }),
    ).toThrow(RangeError);
  });

  it('recusa txid fora de [A-Za-z0-9]{1,25} (exceto ***)', () => {
    const base = { key: BCB_KEY, merchantName: 'Mimoo', merchantCity: 'Curitiba' };
    expect(() => buildPixPayload({ ...base, txid: 'VA-0042' })).toThrow(RangeError);
    expect(() => buildPixPayload({ ...base, txid: '' })).toThrow(RangeError);
    expect(() => buildPixPayload({ ...base, txid: 'A'.repeat(26) })).toThrow(RangeError);
    expect(buildPixPayload({ ...base, txid: 'A'.repeat(25) })).toContain(`0525${'A'.repeat(25)}`);
  });

  it('recusa valor zero', () => {
    expect(() =>
      buildPixPayload({
        key: BCB_KEY,
        merchantName: 'Mimoo',
        merchantCity: 'Curitiba',
        amount: cents(0),
      }),
    ).toThrow(RangeError);
  });
});
