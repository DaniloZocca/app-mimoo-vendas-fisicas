// Testes do domínio cost (CONTEXTO §7.2). Os vetores Flor e Cobrinha aparecem literalmente aqui.
import { describe, expect, it } from 'vitest';
import {
  assemblyCost,
  componentsCost,
  energyCost,
  filamentCost,
  realMarginBp,
  suggestedPrice,
  unitCost,
  type CostSettings,
  type VariantCostInput,
} from './cost';
import { basisPoints, cents, micro } from './money';

/** Configuração da planilha: kWh R$ 0,88; 0,2 kWh/h; hora R$ 30; margem 200%. */
const SHEET_SETTINGS: CostSettings = {
  kwhPriceMicro: micro(880_000),
  printerKwhPerHourMilli: 200,
  laborPerHourCents: cents(3000),
  defaultMarginBp: basisPoints(20_000),
};

/** Flor Passador de Linha — 6,87 g sem filamento, 1,36 h (4896 s), 2 min, sem embalagem. */
const FLOR: VariantCostInput = {
  weightMg: 6870,
  filamentPricePerKgCents: null,
  printSeconds: 4896,
  assemblyMinutes: 2,
  components: [],
};

/** Cobrinha Articulada (Mr. Snek) — 16,82 g de PLA Matte Rainbow Lolipop a R$ 160,50/kg, 1,6 h. */
const COBRINHA: VariantCostInput = {
  weightMg: 16_820,
  filamentPricePerKgCents: cents(16_050),
  printSeconds: 5760,
  assemblyMinutes: 2,
  components: [],
};

describe('vetores conferidos com a planilha (§7.2)', () => {
  it('Flor Passador de Linha: energia 239.360 + mão de obra 1.000.000 = 1.239.360 micro', () => {
    expect(unitCost(FLOR, SHEET_SETTINGS)).toEqual({
      filament: 0,
      energy: 239_360,
      assembly: 1_000_000,
      components: 0,
      total: 1_239_360,
    });
  });

  it('Cobrinha Articulada: 2.699.610 + 281.600 + 1.000.000 = 3.981.210 micro', () => {
    expect(unitCost(COBRINHA, SHEET_SETTINGS)).toEqual({
      filament: 2_699_610,
      energy: 281_600,
      assembly: 1_000_000,
      components: 0,
      total: 3_981_210,
    });
  });

  it('preço sugerido com margem 200%: custo × 3 arredondado half-up uma vez só', () => {
    // 3.981.210 × 3 = 11.943.630 micro → R$ 11,94363 → 1194 centavos.
    expect(suggestedPrice(micro(3_981_210), SHEET_SETTINGS.defaultMarginBp)).toBe(1194);
    // 1.239.360 × 3 = 3.718.080 micro → R$ 3,71808 → 372 centavos.
    expect(suggestedPrice(micro(1_239_360), SHEET_SETTINGS.defaultMarginBp)).toBe(372);
  });
});

describe('filamentCost: round(weight_mg × price_per_kg_cents / 100)', () => {
  it('sem filamento custa zero', () => {
    expect(filamentCost(6870, null)).toBe(0);
  });

  it('1 kg a R$ 100,00 custa R$ 100,00 (100.000.000 micro)', () => {
    expect(filamentCost(1_000_000, cents(10_000))).toBe(100_000_000);
  });

  it('arredonda half-up: 0,5 micro sobe, 0,49 micro desce', () => {
    // 1 mg × 50 centavos/kg / 100 = 0,5 → 1
    expect(filamentCost(1, cents(50))).toBe(1);
    // 1 mg × 49 centavos/kg / 100 = 0,49 → 0
    expect(filamentCost(1, cents(49))).toBe(0);
    // 3 mg × 50 / 100 = 1,5 → 2
    expect(filamentCost(3, cents(50))).toBe(2);
  });

  it('peso zero custa zero', () => {
    expect(filamentCost(0, cents(16_050))).toBe(0);
  });
});

describe('energyCost: round(print_seconds × kwh_per_hour_milli × kwh_price_micro / 3.600.000)', () => {
  it('1 h a 1 kWh/h e R$ 1,00/kWh custa R$ 1,00', () => {
    expect(energyCost(3600, 1000, micro(1_000_000))).toBe(1_000_000);
  });

  it('arredonda half-up', () => {
    // 1 × 1 × 1.800.000 / 3.600.000 = 0,5 → 1
    expect(energyCost(1, 1, micro(1_800_000))).toBe(1);
    // 1 × 1 × 1.799.999 / 3.600.000 < 0,5 → 0
    expect(energyCost(1, 1, micro(1_799_999))).toBe(0);
  });
});

describe('assemblyCost: round(assembly_minutes × labor_per_hour_cents × 10.000 / 60)', () => {
  it('sem montagem custa zero', () => {
    expect(assemblyCost(0, cents(3000))).toBe(0);
  });

  it('1 min a R$ 1,00/h = 16.666,67 micro → 16.667', () => {
    expect(assemblyCost(1, cents(100))).toBe(16_667);
  });

  it('1 min a R$ 0,01/h = 166,67 micro → 167; 3 min = 500 exato', () => {
    expect(assemblyCost(1, cents(1))).toBe(167);
    expect(assemblyCost(3, cents(1))).toBe(500);
  });

  it('1 min a R$ 0,02/h = 333,33 micro → 333 (desce)', () => {
    expect(assemblyCost(1, cents(2))).toBe(333);
  });
});

describe('componentsCost: Σ qty × unit_cost_micro (inclui a embalagem padrão)', () => {
  it('lista vazia custa zero', () => {
    expect(componentsCost([])).toBe(0);
  });

  it('soma peças e embalagem', () => {
    expect(
      componentsCost([
        { qty: 2, unitCostMicro: micro(150_000) }, // 2 argolas de R$ 0,15
        { qty: 1, unitCostMicro: micro(397_700) }, // saquinho de R$ 0,3977
      ]),
    ).toBe(697_700);
  });

  it('embalagem entra no custo total', () => {
    const withPackaging: VariantCostInput = {
      ...COBRINHA,
      components: [{ qty: 1, unitCostMicro: micro(397_700) }],
    };
    expect(unitCost(withPackaging, SHEET_SETTINGS)).toEqual({
      filament: 2_699_610,
      energy: 281_600,
      assembly: 1_000_000,
      components: 397_700,
      total: 4_378_910,
    });
  });
});

describe('suggestedPrice: roundHalfUp(custo × (10.000 + margem_bp) / 10.000 / 10.000)', () => {
  it('margem zero devolve o custo em centavos', () => {
    expect(suggestedPrice(micro(1_000_000), basisPoints(0))).toBe(100);
  });

  it('arredonda half-up uma vez só (sem arredondar o micro antes)', () => {
    // 5.000 micro × 1,0 = 0,5 centavo → 1
    expect(suggestedPrice(micro(5000), basisPoints(0))).toBe(1);
    // 4.999 micro → 0
    expect(suggestedPrice(micro(4999), basisPoints(0))).toBe(0);
    // 3.333 micro × 1,5 = 4.999,5 micro = 0,49995 centavo → 0 (arredondar o micro antes daria 1)
    expect(suggestedPrice(micro(3333), basisPoints(5000))).toBe(0);
  });

  it('margem de 100% dobra', () => {
    expect(suggestedPrice(micro(2_500_000), basisPoints(10_000))).toBe(500);
  });

  it('custo zero sugere zero', () => {
    expect(suggestedPrice(micro(0), basisPoints(20_000))).toBe(0);
  });

  it('rejeita margem abaixo de −100%', () => {
    expect(() => suggestedPrice(micro(1_000_000), basisPoints(-10_001))).toThrow(RangeError);
    expect(suggestedPrice(micro(1_000_000), basisPoints(-10_000))).toBe(0);
  });
});

describe('realMarginBp: (preço − custo) / custo em pontos-base, half-up simétrico', () => {
  it('Cobrinha a R$ 12,00: margem real ≈ 201,42% (20.141,59 bp → 20.142)', () => {
    // (12.000.000 − 3.981.210) / 3.981.210 × 10.000 = 20.141,59... → 20.142 bp
    expect(realMarginBp(cents(1200), micro(3_981_210))).toBe(20_142);
  });

  it('preço igual ao custo dá zero', () => {
    expect(realMarginBp(cents(100), micro(1_000_000))).toBe(0);
  });

  it('preço abaixo do custo dá margem negativa', () => {
    // (500.000 − 1.000.000) / 1.000.000 = −50%
    expect(realMarginBp(cents(50), micro(1_000_000))).toBe(-5000);
    // preço zero: −100%
    expect(realMarginBp(cents(0), micro(2))).toBe(-10_000);
    // (10.000 − 19.999) / 19.999 × 10.000 = −4.999,75 → −5.000
    expect(realMarginBp(cents(1), micro(19_999))).toBe(-5000);
  });

  it('half-up simétrico no meio exato, nos dois sinais', () => {
    // (30.000 − 20.000) / 20.000 × 10.000 = 5.000 exato
    expect(realMarginBp(cents(3), micro(20_000))).toBe(5000);
    // (10.000 − 80.000) / 80.000 × 10.000 = −8.750 exato
    expect(realMarginBp(cents(1), micro(80_000))).toBe(-8750);
    // (10.000 − 320.000) / 320.000 × 10.000 = −9.687,5 → −9.688
    expect(realMarginBp(cents(1), micro(320_000))).toBe(-9688);
    // (50.000 − 320.000) / 320.000 × 10.000 = −8.437,5 → −8.438
    expect(realMarginBp(cents(5), micro(320_000))).toBe(-8438);
    // (630.000 − 320.000) / 320.000 × 10.000 = 9.687,5 → 9.688
    expect(realMarginBp(cents(63), micro(320_000))).toBe(9688);
  });

  it('custo zero não tem margem definida', () => {
    expect(realMarginBp(cents(1000), micro(0))).toBeNull();
  });
});

describe('validação das entradas', () => {
  it('rejeita quantidades negativas ou fracionárias', () => {
    expect(() => filamentCost(-1, cents(16_050))).toThrow(RangeError);
    expect(() => filamentCost(1.5, cents(16_050))).toThrow(RangeError);
    expect(() => energyCost(-1, 200, micro(880_000))).toThrow(RangeError);
    expect(() => energyCost(4896, 0.2, micro(880_000))).toThrow(RangeError);
    expect(() => assemblyCost(-2, cents(3000))).toThrow(RangeError);
    expect(() => componentsCost([{ qty: -1, unitCostMicro: micro(1) }])).toThrow(RangeError);
    expect(() => componentsCost([{ qty: 0.5, unitCostMicro: micro(1) }])).toThrow(RangeError);
  });

  it('rejeita preços e custos negativos', () => {
    expect(() => filamentCost(1000, cents(-1))).toThrow(RangeError);
    expect(() => energyCost(3600, 200, micro(-1))).toThrow(RangeError);
    expect(() => assemblyCost(2, cents(-3000))).toThrow(RangeError);
    expect(() => componentsCost([{ qty: 1, unitCostMicro: micro(-1) }])).toThrow(RangeError);
    expect(() => suggestedPrice(micro(-1), basisPoints(0))).toThrow(RangeError);
    expect(() => realMarginBp(cents(-1), micro(1))).toThrow(RangeError);
    expect(() => realMarginBp(cents(1), micro(-1))).toThrow(RangeError);
  });

  it('estouro de inteiro seguro vira erro, não perda silenciosa', () => {
    expect(() => energyCost(Number.MAX_SAFE_INTEGER, 1000, micro(1_000_000))).toThrow(RangeError);
    expect(() => suggestedPrice(micro(Number.MAX_SAFE_INTEGER), basisPoints(20_000))).toThrow(
      RangeError,
    );
  });
});
