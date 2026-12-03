// Leitura das 4 abas: cabeçalhos achados pelo texto, linhas validadas com Zod.
import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import { FIXTURE_SHEETS, makeXlsx, type FixtureSheet } from './fixture.ts';
import { readSheets, SheetError } from './sheets.ts';
import { readWorkbook } from './xlsx.ts';

function read(overrides: Readonly<Record<string, FixtureSheet | undefined>>) {
  const sheets: Record<string, FixtureSheet> = {};
  for (const [name, sheet] of Object.entries({ ...FIXTURE_SHEETS, ...overrides })) {
    if (sheet !== undefined) sheets[name] = sheet;
  }
  return readSheets(readWorkbook(makeXlsx(sheets)));
}

const CONFIG = FIXTURE_SHEETS['⚙️Configurações'] ?? {};

describe('readSheets()', () => {
  const data = read({});

  it('Catálogo: código, tags, materiais, status e nota em estrelas', () => {
    expect(data.catalog).toHaveLength(3);
    expect(data.catalog[0]).toEqual({
      row: 2,
      code: 'BR001',
      name: 'Cobra Articulada (Mr. Snek)',
      category: 'Brinquedos',
      tags: ['Fidget', 'Articulado'],
      materials: ['Multiplos'],
      status: '',
      rating: 3,
    });
  });

  it('Precificação: linhas sem nome com dados viram pendência; "0" é ignorado', () => {
    expect(data.pricing.rows.map((r) => r.name)).toEqual([
      'Flor Passador de Linha',
      'Cobrinha Articulada (Mr. Snek)',
      'Estrela Teste (G)',
      'Estrela Teste (M)',
      'Chaveiro Teste',
      'Linha Sem Mapa',
      'Placa Teste',
    ]);
    expect(data.pricing.unnamedRows).toEqual([6]);
    expect(data.pricing.rows[0]).toEqual({
      row: 2,
      name: 'Flor Passador de Linha',
      marginPercent: 200,
      material: '',
      weightGrams: 6.87,
      printHours: 1.36,
      assemblyMinutes: 2,
      componentsReais: null,
    });
  });

  it('Estoque: título de grupo sem quantidade vira grupo das linhas seguintes', () => {
    expect(data.stock.map((s) => [s.name, s.qty, s.group])).toEqual([
      ['Estrela Teste', 10, null],
      ['Enfeite Teste', 4, 'Natal'],
      ['Cobra Teste', 3, 'Natal'],
      ['Sem Mapa', 1, 'Natal'],
      ['Placa Teste', 0, 'Natal'],
    ]);
  });

  it('Configurações: energia, hora, componentes, embalagens e filamentos (pula linha vazia)', () => {
    expect(data.settings.kwhPriceReais).toBe(0.88);
    expect(data.settings.printerKwhPerHour).toBe(0.2);
    expect(data.settings.laborPerHourReais).toBe(30);
    expect(data.settings.components.map((c) => [c.name, c.reais])).toEqual([
      ['Argola', 1.5],
      ['Corrente', null],
    ]);
    expect(data.settings.packaging).toEqual([
      { row: 2, name: 'Saquinho Teste', units: 100, packReais: 39.77 },
    ]);
    expect(data.settings.filaments.map((f) => f.row)).toEqual([10, 11, 13]);
  });

  it('Precificação sem a coluna de componentes', () => {
    const pricing = { ...FIXTURE_SHEETS['💲Precificação'], M1: null };
    expect(read({ '💲Precificação': pricing }).pricing.rows[3]?.componentsReais).toBeNull();
  });

  it('Catálogo sem colunas opcionais', () => {
    const catalog = { A1: 'ID', B1: 'Produto', C1: 'Categoria', A2: 'BR001', B2: 'X', C2: 'Y' };
    expect(read({ '📦 Catálogo': catalog }).catalog[0]).toMatchObject({
      tags: [],
      materials: [],
      rating: 0,
    });
  });

  it.each([
    ['aba faltando', { Estoque: undefined }, /Estoque|estoque/],
    ['cabeçalho faltando', { Estoque: { A1: 'Produto' } }, /cabeçalho/],
    ['sem "Consumo"', { '⚙️Configurações': { ...CONFIG, D3: null } }, /Consumo/],
    [
      'sem "Hora de Trabalho"',
      { '⚙️Configurações': { ...CONFIG, G4: null } },
      /Hora de Trabalho|hora de trabalho/,
    ],
  ])('erro claro: %s', (_what, overrides, message) => {
    expect(() => read(overrides)).toThrow(message);
    expect(() => read(overrides)).toThrow(SheetError);
  });

  it('linha inválida vira erro do Zod (código fora do formato)', () => {
    const catalog = { ...FIXTURE_SHEETS['📦 Catálogo'], A3: 'B-02' };
    expect(() => read({ '📦 Catálogo': catalog })).toThrow(ZodError);
  });

  it('quantidade fracionária no estoque é rejeitada', () => {
    const stock = { ...FIXTURE_SHEETS.Estoque, B2: 1.5 };
    expect(() => read({ Estoque: stock })).toThrow(ZodError);
  });
});
