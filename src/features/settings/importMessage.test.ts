import { describe, expect, it } from 'vitest';
import { importMessage, notJsonMessage } from './importMessage';

const SUMMARY = {
  materials: 3,
  filaments: 4,
  components: 2,
  skippedComponents: [],
  products: 6,
  variants: 8,
  variantComponents: 1,
  prices: 8,
  variantsWithoutPrice: [],
  stockLines: 7,
  stockUnits: 49,
};

describe('importMessage', () => {
  it('sucesso: produtos, variações e unidades', () => {
    expect(importMessage({ ok: true, summary: SUMMARY })).toEqual({
      tone: 'ok',
      title: 'Catálogo importado',
      lines: ['6 produtos e 8 variações.', '49 unidades no Ateliê.'],
    });
  });

  it('sucesso com pendências: sem preço e componentes de fora (singular)', () => {
    const summary = {
      ...SUMMARY,
      products: 1,
      variants: 1,
      stockUnits: 1,
      variantsWithoutPrice: ['DC001'],
      skippedComponents: ['Ímã', 'Mola'],
    };
    expect(importMessage({ ok: true, summary }).lines).toEqual([
      '1 produto e 1 variação.',
      '1 unidade no Ateliê.',
      '1 variação está sem preço de venda.',
      'Sem custo, ficaram de fora: Ímã, Mola.',
    ]);
    expect(
      importMessage({ ok: true, summary: { ...summary, variantsWithoutPrice: ['A', 'B'] } })
        .lines[2],
    ).toBe('2 variações estão sem preço de venda.');
  });

  it('catálogo já existe', () => {
    expect(importMessage({ ok: false, error: 'catalog_not_empty', products: 1 })).toEqual({
      tone: 'erro',
      title: 'Este aparelho já tem catálogo',
      lines: ['Já existe 1 produto. Importar de novo duplicaria o estoque.', 'Nada foi alterado.'],
    });
  });

  it('catálogo já existe (plural)', () => {
    expect(importMessage({ ok: false, error: 'catalog_not_empty', products: 6 }).lines[0]).toBe(
      'Já existem 6 produtos. Importar de novo duplicaria o estoque.',
    );
  });

  it('seed inválido: mostra até 5 problemas e conta o resto', () => {
    const issues = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    expect(importMessage({ ok: false, error: 'invalid_seed', issues }).lines).toEqual([
      'a',
      'b',
      'c',
      'd',
      'e',
      'e mais 2',
      'Nada foi alterado. Corrija a planilha ou os mapas e gere o seed de novo.',
    ]);
    expect(importMessage({ ok: false, error: 'invalid_seed', issues: ['a'] }).lines).toHaveLength(
      2,
    );
  });

  it('arquivo que não é JSON', () => {
    expect(notJsonMessage().tone).toBe('erro');
  });
});
