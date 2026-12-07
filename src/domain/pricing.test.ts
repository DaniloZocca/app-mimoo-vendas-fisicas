// Testes do domínio pricing (passo 1.10): campos da tela Preços e custos ↔ inteiros do banco, e a
// ficha de preço com os vetores Flor e Cobrinha do CONTEXTO §7.2.
import { describe, expect, it } from 'vitest';
import type { CostSettings, VariantCostInput } from './cost';
import { basisPoints, cents, micro } from './money';
import {
  checkCostSettings,
  checkVariantCost,
  costSettingsText,
  formatDecimal,
  formatHours,
  formatMarginPercent,
  isValidCostSettings,
  isValidPrice,
  isValidPricePerKg,
  isValidVariantCost,
  parseDecimal,
  parseHours,
  parsePrice,
  parsePricePerKg,
  planPriceChange,
  priceSheet,
  PRICING_LIMITS,
  sameCostSettings,
  variantCostText,
} from './pricing';

const SHEET_SETTINGS: CostSettings = {
  kwhPriceMicro: micro(880_000),
  printerKwhPerHourMilli: 200,
  laborPerHourCents: cents(3000),
  defaultMarginBp: basisPoints(20_000),
};

const FLOR: VariantCostInput = {
  weightMg: 6870,
  filamentPricePerKgCents: null,
  printSeconds: 4896,
  assemblyMinutes: 2,
  components: [],
};

const COBRINHA: VariantCostInput = {
  weightMg: 16_820,
  filamentPricePerKgCents: cents(16_050),
  printSeconds: 5760,
  assemblyMinutes: 2,
  components: [],
};

describe('parseDecimal', () => {
  it.each([
    ['6,87', 3, 6870],
    ['6.87', 3, 6870],
    [' 12 ', 3, 12_000],
    ['0,2', 3, 200],
    ['0,88', 6, 880_000],
    ['200', 2, 20_000],
    ['2', 0, 2],
    ['0', 2, 0],
    ['007,5', 1, 75],
  ])('%s com %i casas → %i', (text, digits, expected) => {
    expect(parseDecimal(text, digits)).toBe(expected);
  });

  it.each([
    ['', 2],
    ['abc', 2],
    ['-1', 2],
    ['1.234,5', 2],
    ['1,2,3', 2],
    [',5', 2],
    ['5,', 2],
    ['1,234', 2],
    ['2,5', 0],
    ['99999999999999999', 2],
  ])('recusa %s com %i casas', (text, digits) => {
    expect(parseDecimal(text, digits)).toBeNull();
  });
});

describe('formatDecimal', () => {
  it.each([
    [6870, 3, '6,87'],
    [200, 3, '0,2'],
    [880_000, 6, '0,88'],
    [20_000, 2, '200'],
    [0, 2, '0'],
    [5, 3, '0,005'],
    [7, 0, '7'],
  ])('%i com %i casas → %s', (value, digits, expected) => {
    expect(formatDecimal(value, digits)).toBe(expected);
  });

  it('recusa negativo e fração', () => {
    expect(() => formatDecimal(-1, 2)).toThrow(RangeError);
    expect(() => formatDecimal(1.5, 2)).toThrow(RangeError);
  });
});

describe('horas ↔ segundos', () => {
  it('Flor: 1,36 h → 4896 s e volta', () => {
    expect(parseHours('1,36')).toBe(4896);
    expect(formatHours(4896)).toBe('1,36');
  });

  it('Cobrinha: 1,6 h → 5760 s e volta', () => {
    expect(parseHours('1,6')).toBe(5760);
    expect(formatHours(5760)).toBe('1,6');
  });

  it('arredonda o segundo half-up', () => {
    expect(parseHours('0,0001')).toBe(0); // 0,36 s
    expect(parseHours('0,0002')).toBe(1); // 0,72 s
    expect(parseHours('0,00015')).toBeNull(); // 5 casas
  });

  it('ida e volta não perde segundo', () => {
    for (const seconds of [0, 1, 59, 61, 4900, 3599, 3601, 86_399, 123_457]) {
      expect(parseHours(formatHours(seconds))).toBe(seconds);
    }
  });

  it('recusa segundos inválidos', () => {
    expect(() => formatHours(-1)).toThrow(RangeError);
    expect(() => formatHours(0.5)).toThrow(RangeError);
  });

  it('texto inválido → null', () => {
    expect(parseHours('uma hora')).toBeNull();
  });
});

describe('parsePrice e parsePricePerKg', () => {
  it('preço em reais', () => {
    expect(parsePrice('15')).toBe(1500);
    expect(parsePrice('R$ 1.234,56')).toBe(123_456);
  });

  it('recusa preço zero, negativo, ilegível e acima do limite', () => {
    expect(parsePrice('0')).toBeNull();
    expect(parsePrice('-3,10')).toBeNull();
    expect(parsePrice('abc')).toBeNull();
    expect(parsePrice('100.000,01')).toBeNull();
    expect(parsePrice('100.000,00')).toBe(PRICING_LIMITS.priceCents);
  });

  it('preço do filamento aceita zero', () => {
    expect(parsePricePerKg('160,50')).toBe(16_050);
    expect(parsePricePerKg('0')).toBe(0);
    expect(parsePricePerKg('-1')).toBeNull();
    expect(parsePricePerKg('')).toBeNull();
    expect(parsePricePerKg('100.000,01')).toBeNull();
  });
});

describe('checkVariantCost', () => {
  it('Flor digitada vira os inteiros do banco', () => {
    expect(checkVariantCost({ weight: '6,87', hours: '1,36', assemblyMinutes: '2' })).toEqual({
      ok: true,
      fields: { weightMg: 6870, printSeconds: 4896, assemblyMinutes: 2 },
    });
  });

  it('volta ao texto da tela', () => {
    expect(variantCostText({ weightMg: 16_820, printSeconds: 5760, assemblyMinutes: 2 })).toEqual({
      weight: '16,82',
      hours: '1,6',
      assemblyMinutes: '2',
    });
  });

  it.each([
    [{ weight: '', hours: '1', assemblyMinutes: '0' }, 'weight'],
    [{ weight: '10000,001', hours: '1', assemblyMinutes: '0' }, 'weight'],
    [{ weight: '1', hours: 'x', assemblyMinutes: '0' }, 'hours'],
    [{ weight: '1', hours: '999,01', assemblyMinutes: '0' }, 'hours'],
    [{ weight: '1', hours: '1', assemblyMinutes: '2,5' }, 'assemblyMinutes'],
    [{ weight: '1', hours: '1', assemblyMinutes: '6001' }, 'assemblyMinutes'],
  ] as const)('campo inválido %o → %s', (text, field) => {
    expect(checkVariantCost(text)).toEqual({ ok: false, error: 'invalid_field', field });
  });

  it('aceita os limites', () => {
    expect(checkVariantCost({ weight: '10000', hours: '999', assemblyMinutes: '6000' }).ok).toBe(
      true,
    );
  });
});

describe('checkCostSettings', () => {
  it('parâmetros da planilha', () => {
    expect(
      checkCostSettings({
        kwhPrice: '0,88',
        printerKwhPerHour: '0,2',
        laborPerHour: '30',
        marginPercent: '200',
      }),
    ).toEqual({ ok: true, settings: SHEET_SETTINGS });
  });

  it('volta ao texto da tela', () => {
    expect(costSettingsText(SHEET_SETTINGS)).toEqual({
      kwhPrice: '0,88',
      printerKwhPerHour: '0,2',
      laborPerHour: '30',
      marginPercent: '200',
    });
  });

  const base = { kwhPrice: '1', printerKwhPerHour: '1', laborPerHour: '1', marginPercent: '1' };
  it.each([
    [{ kwhPrice: '-1' }, 'kwhPrice'],
    [{ kwhPrice: '100,000001' }, 'kwhPrice'],
    [{ printerKwhPerHour: '0,0001' }, 'printerKwhPerHour'],
    [{ printerKwhPerHour: '100,001' }, 'printerKwhPerHour'],
    [{ laborPerHour: '-30' }, 'laborPerHour'],
    [{ laborPerHour: '10.000,01' }, 'laborPerHour'],
    [{ marginPercent: '' }, 'marginPercent'],
    [{ marginPercent: '10000,01' }, 'marginPercent'],
  ] as const)('campo inválido %o → %s', (patch, field) => {
    expect(checkCostSettings({ ...base, ...patch })).toEqual({
      ok: false,
      error: 'invalid_field',
      field,
    });
  });
});

describe('formatMarginPercent', () => {
  it.each([
    [27_500, '275%'],
    [20_000, '200%'],
    [1234, '12,3%'],
    [1235, '12,4%'],
    [-1250, '−12,5%'],
    [-4, '0%'],
    [0, '0%'],
  ])('%i bp → %s', (bp, text) => {
    expect(formatMarginPercent(basisPoints(bp))).toBe(text);
  });
});

describe('priceSheet', () => {
  it('Flor: custo 1.239.360 micro, sugerido R$ 3,72 com 200%, margem do preço R$ 15', () => {
    const sheet = priceSheet(FLOR, SHEET_SETTINGS, cents(1500));
    expect(sheet.cost.total).toBe(1_239_360);
    expect(sheet.suggestedCents).toBe(372);
    // (15.000.000 − 1.239.360) × 10.000 / 1.239.360 = 111.029,6 → 111.030 bp (1110,3%)
    expect(sheet.marginBp).toBe(111_030);
  });

  it('Cobrinha: custo 3.981.210 micro, sugerido R$ 11,94, sem preço = sem margem', () => {
    const sheet = priceSheet(COBRINHA, SHEET_SETTINGS, null);
    expect(sheet.cost).toEqual({
      filament: micro(2_699_610),
      energy: micro(281_600),
      assembly: micro(1_000_000),
      components: micro(0),
      total: micro(3_981_210),
    });
    expect(sheet.suggestedCents).toBe(1194);
    expect(sheet.marginBp).toBeNull();
  });
});

describe('planPriceChange', () => {
  it('preço igual ao vigente não grava', () => {
    expect(planPriceChange(cents(1500), cents(1500))).toEqual({ ok: false, error: 'unchanged' });
  });

  it('preço novo ou primeiro preço grava', () => {
    expect(planPriceChange(cents(1500), cents(1800))).toEqual({ ok: true, priceCents: 1800 });
    expect(planPriceChange(null, cents(1800))).toEqual({ ok: true, priceCents: 1800 });
  });
});

describe('validações em inteiros (o caso de uso confere de novo)', () => {
  it('preço', () => {
    expect(isValidPrice(1500)).toBe(true);
    expect(isValidPrice(PRICING_LIMITS.priceCents)).toBe(true);
    expect(isValidPrice(0)).toBe(false);
    expect(isValidPrice(-1)).toBe(false);
    expect(isValidPrice(1.5)).toBe(false);
    expect(isValidPrice(PRICING_LIMITS.priceCents + 1)).toBe(false);
  });

  it('preço por kg', () => {
    expect(isValidPricePerKg(0)).toBe(true);
    expect(isValidPricePerKg(16_050)).toBe(true);
    expect(isValidPricePerKg(-1)).toBe(false);
    expect(isValidPricePerKg(PRICING_LIMITS.pricePerKgCents + 1)).toBe(false);
  });

  it('entradas do custo', () => {
    expect(isValidVariantCost({ weightMg: 6870, printSeconds: 4896, assemblyMinutes: 2 })).toBe(
      true,
    );
    expect(isValidVariantCost({ weightMg: -1, printSeconds: 0, assemblyMinutes: 0 })).toBe(false);
    expect(
      isValidVariantCost({
        weightMg: 0,
        printSeconds: PRICING_LIMITS.printSeconds + 1,
        assemblyMinutes: 0,
      }),
    ).toBe(false);
    expect(isValidVariantCost({ weightMg: 0, printSeconds: 0, assemblyMinutes: 0.5 })).toBe(false);
  });

  it('parâmetros', () => {
    expect(isValidCostSettings(SHEET_SETTINGS)).toBe(true);
    const bad: CostSettings[] = [
      { ...SHEET_SETTINGS, kwhPriceMicro: micro(PRICING_LIMITS.kwhPriceMicro + 1) },
      { ...SHEET_SETTINGS, printerKwhPerHourMilli: -1 },
      { ...SHEET_SETTINGS, laborPerHourCents: cents(PRICING_LIMITS.laborPerHourCents + 1) },
      { ...SHEET_SETTINGS, defaultMarginBp: basisPoints(PRICING_LIMITS.marginBp + 1) },
    ];
    for (const settings of bad) expect(isValidCostSettings(settings)).toBe(false);
  });

  it('mesmos parâmetros', () => {
    expect(sameCostSettings(SHEET_SETTINGS, { ...SHEET_SETTINGS })).toBe(true);
    expect(sameCostSettings(SHEET_SETTINGS, { ...SHEET_SETTINGS, kwhPriceMicro: micro(1) })).toBe(
      false,
    );
    expect(sameCostSettings(SHEET_SETTINGS, { ...SHEET_SETTINGS, printerKwhPerHourMilli: 1 })).toBe(
      false,
    );
    expect(
      sameCostSettings(SHEET_SETTINGS, { ...SHEET_SETTINGS, laborPerHourCents: cents(1) }),
    ).toBe(false);
    expect(
      sameCostSettings(SHEET_SETTINGS, { ...SHEET_SETTINGS, defaultMarginBp: basisPoints(1) }),
    ).toBe(false);
  });
});
