// Importador de ponta a ponta com a planilha sintética (fixture.ts). Flor e Cobrinha são os
// vetores do CONTEXTO §7.2 e precisam sair iguais aos da planilha.
import { describe, expect, it } from 'vitest';
import {
  buildSeed,
  BuildError,
  gramsToMg,
  hoursToSeconds,
  proposeMaterialMap,
  renderPending,
} from './build.ts';
import { FIXTURE_SHEETS, makeXlsx } from './fixture.ts';
import type { MaterialMap, ProductMap } from './maps.ts';
import { seedSchema } from './seed.ts';
import { readSheets } from './sheets.ts';
import { readWorkbook } from './xlsx.ts';

const data = readSheets(readWorkbook(makeXlsx(FIXTURE_SHEETS)));

const productMap: ProductMap = {
  aprovado: false,
  novos: [
    {
      codigo: 'CS001',
      nome: 'Flor Passador de Linha',
      categoria: 'Costura',
      status: 'paused',
      tags: [],
      nota: '',
    },
    {
      codigo: 'CH001',
      nome: 'Chaveiro Teste',
      categoria: 'Chaveiros',
      status: 'active',
      tags: [],
      nota: '',
    },
    {
      codigo: 'DC009',
      nome: 'Enfeite Teste',
      categoria: 'Decoração',
      status: 'active',
      tags: ['Natal'],
      nota: '',
    },
  ],
  linhas: [
    {
      aba: 'precificacao',
      nome: 'Flor Passador de Linha',
      produto: 'CS001',
      tamanho: null,
      nota: '',
    },
    {
      aba: 'precificacao',
      nome: 'Cobrinha Articulada (Mr. Snek)',
      produto: 'BR001',
      tamanho: null,
      nota: '',
    },
    { aba: 'precificacao', nome: 'Estrela Teste (G)', produto: 'BR002', tamanho: 'G', nota: '' },
    { aba: 'precificacao', nome: 'Estrela Teste (M)', produto: 'BR002', tamanho: 'M', nota: '' },
    { aba: 'precificacao', nome: 'Chaveiro Teste', produto: 'CH001', tamanho: null, nota: '' },
    { aba: 'precificacao', nome: 'Placa Teste', produto: null, tamanho: null, nota: '' },
    { aba: 'estoque', nome: 'Estrela Teste', produto: 'BR002', tamanho: null, nota: '' },
    { aba: 'estoque', nome: 'Enfeite Teste', produto: 'DC009', tamanho: null, nota: '' },
    { aba: 'estoque', nome: 'Cobra Teste', produto: 'BR001', tamanho: null, nota: '' },
    { aba: 'estoque', nome: 'Placa Teste', produto: null, tamanho: null, nota: '' },
  ],
};

const materialMap = proposeMaterialMap(data, null);
const { seed, pending } = buildSeed(data, materialMap, productMap, 'teste.xlsx');

function variant(sku: string) {
  const found = seed.variants.find((v) => v.sku === sku);
  if (found === undefined) throw new Error(`variante ${sku} não gerada`);
  return found;
}

function pendingItems(title: string): string[] {
  return pending.find((p) => p.title.startsWith(title))?.items ?? [];
}

describe('conversões sem float', () => {
  it('horas → segundos: 1,36 h → 4896 s; 1,6 h → 5760 s', () => {
    expect(hoursToSeconds(1.36)).toBe(4896);
    expect(hoursToSeconds(1.6)).toBe(5760);
    expect(hoursToSeconds(0.17)).toBe(612);
    expect(hoursToSeconds(0.0001)).toBe(0);
    expect(hoursToSeconds(0.00014)).toBe(1);
  });

  it('gramas → miligramas: 16,82 g → 16820; 6,87 g → 6870', () => {
    expect(gramsToMg(16.82)).toBe(16820);
    expect(gramsToMg(6.87)).toBe(6870);
  });
});

describe('vetores do CONTEXTO §7.2', () => {
  it('Flor Passador de Linha — sem filamento → 1.239.360 micro', () => {
    const flor = variant('CS001');
    expect(flor.filament_key).toBeNull();
    expect(flor.weight_mg).toBe(6870);
    expect(flor.print_seconds).toBe(4896);
    expect(flor.cost).toEqual({
      filament_micro: 0,
      energy_micro: 239_360,
      assembly_micro: 1_000_000,
      components_micro: 0,
      total_micro: 1_239_360,
    });
  });

  it('Cobrinha Articulada (Mr. Snek) → 2.699.610 + 281.600 + 1.000.000 = 3.981.210 micro', () => {
    const cobrinha = variant('BR001-RAINBOWLOL');
    expect(cobrinha.filament_key).toBe('pla-matte-rainbow-lolipop-multifila');
    expect(cobrinha.color_label).toBe('Rainbow Lolipop');
    expect(cobrinha.cost).toEqual({
      filament_micro: 2_699_610,
      energy_micro: 281_600,
      assembly_micro: 1_000_000,
      components_micro: 0,
      total_micro: 3_981_210,
    });
    // 3.981.210 × 3 = 11.943.630 micro → R$ 11,94 (a planilha mostra 11,94363).
    expect(cobrinha.margin_bp).toBe(20_000);
    expect(cobrinha.suggested_price_cents).toBe(1194);
  });

  it('parâmetros de custo: kWh R$ 0,88; 0,2 kWh/h; hora R$ 30; margem 200%', () => {
    expect(seed.cost_settings).toEqual({
      kwh_price_micro: 880_000,
      printer_kwh_per_hour_milli: 200,
      labor_per_hour_cents: 3000,
      default_margin_bp: 20_000,
    });
  });
});

describe('seed', () => {
  it('passa no schema Zod', () => {
    expect(() => seedSchema.parse(seed)).not.toThrow();
  });

  it('não leva nada das abas Financeiro, Vendas e Orçamento (PF, alimentação, Pix)', () => {
    const json = JSON.stringify(seed);
    for (const text of ['Retirada Pessoal', 'Alimentação', 'S0001', 'V0001', 'teste@example.com']) {
      expect(json).not.toContain(text);
    }
    expect(data.ignoredSheets).toEqual(['🏡 Dashboard', '📈 Vendas', '💰 Financeiro', 'Orçamento']);
    expect(renderPending(pending, data.ignoredSheets)).toContain('💰 Financeiro');
  });

  it('filamento repetido com preços diferentes fica com o maior e vira pendência', () => {
    const azul = seed.filaments.filter((f) => f.key === 'pla-basic-azul-marcax');
    expect(azul).toEqual([
      {
        key: 'pla-basic-azul-marcax',
        material_key: 'pla-basic',
        brand: 'MarcaX',
        color: 'Azul',
        price_per_kg_cents: 9000,
      },
    ]);
    expect(pendingItems('Filamentos repetidos')).toHaveLength(1);
  });

  it('montagem em branco conta 0 min e vira pendência; margem 100% da linha', () => {
    const grande = variant('BR002-G-AZUL');
    expect(grande.assembly_minutes).toBeNull();
    expect(grande.cost?.total_micro).toBe(900_000 + 176_000);
    expect(grande.suggested_price_cents).toBe(215);
    expect(pendingItems('Custo incompleto')).toContain(
      'BR002 Estrela Teste (G): montagem em branco (contei 0 min).',
    );
  });

  it('componente digitado em R$ vira o componente de mesmo custo', () => {
    const media = variant('BR002-M-AZUL');
    expect(media.components).toEqual([{ component_key: 'argola', qty: 1 }]);
    expect(media.cost?.components_micro).toBe(1_500_000);
    expect(media.cost?.total_micro).toBe(450_000 + 88_000 + 500_000 + 1_500_000);
  });

  it('componentes e embalagens com custo unitário em micro', () => {
    expect(seed.components).toEqual([
      { key: 'argola', name: 'Argola', kind: 'part', unit_cost_micro: 1_500_000 },
      { key: 'corrente', name: 'Corrente', kind: 'part', unit_cost_micro: null },
      {
        key: 'saquinho-teste',
        name: 'Saquinho Teste',
        kind: 'packaging',
        unit_cost_micro: 397_700,
      },
    ]);
  });

  it('material sem filamento correspondente deixa o custo em aberto', () => {
    const chaveiro = variant('CH001');
    expect(chaveiro.cost).toBeNull();
    expect(chaveiro.suggested_price_cents).toBeNull();
    expect(pendingItems('Custo incompleto')).toContain(
      'CH001 Chaveiro Teste: custo sem filamento definido.',
    );
    expect(pendingItems('Componentes')).toContain(
      'Chaveiro Teste: componentes de R$ 9.99 não batem com nenhum componente.',
    );
  });

  it('produtos do Catálogo e novos, com nome curto, tags, nota e status', () => {
    expect(seed.products.map((p) => [p.code, p.status, p.sort_order])).toEqual([
      ['BR001', 'active', 0],
      ['BR002', 'paused', 1],
      ['DC001', 'active', 2],
      ['CS001', 'paused', 3],
      ['CH001', 'active', 4],
      ['DC009', 'active', 5],
    ]);
    const cobra = seed.products[0];
    expect(cobra?.tags).toEqual(['Fidget', 'Articulado']);
    expect(cobra?.note).toBe('Nota Mimoo 3/5 · Materiais: Multiplos');
    expect(cobra?.short_name).toBe('Cobra Articulada');
    expect(seed.products[2]?.short_name).toBe('Castelo Teste Grande');
  });

  it('produto sem Precificação ganha uma variante padrão sem custo', () => {
    expect(variant('DC001').cost).toBeNull();
    expect(pendingItems('Custo incompleto')).toContain(
      'DC001 Castelo Teste Grande Demais Para o Card: sem linha na Precificação (sem custo).',
    );
  });

  it('nenhum preço de venda inventado', () => {
    expect(seed.variants.every((v) => v.sale_price_cents === null)).toBe(true);
  });

  it('estoque: entra quando há uma variante só; ambíguo e sem mapa viram pendência', () => {
    expect(seed.stock).toEqual([
      { sku: 'DC009', qty: 4 },
      { sku: 'BR001-RAINBOWLOL', qty: 3 },
    ]);
    expect(pendingItems('Estoque')).toEqual([
      'Estrela Teste (10 un.): BR002 tem 2 variantes; diga em qual entra o estoque.',
    ]);
    expect(pendingItems('Mapa de produtos')).toEqual([
      '`data/mapa-produtos.json` ainda não foi aprovado.',
      'Precificação linha 9 "Linha Sem Mapa": não está no mapa-produtos.json (ficou de fora).',
      'Estoque linha 6 "Sem Mapa": não está no mapa-produtos.json (ficou de fora).',
      'Precificação linha 6: tem peso/tempo mas não tem nome (ficou de fora).',
    ]);
  });

  it('é determinístico (mesma entrada → mesmo seed)', () => {
    const again = buildSeed(data, materialMap, productMap, 'teste.xlsx');
    expect(again.seed).toEqual(seed);
  });
});

describe('erros do mapa', () => {
  it('produto inexistente no mapa', () => {
    const broken: ProductMap = {
      ...productMap,
      linhas: [
        { aba: 'precificacao', nome: 'Chaveiro Teste', produto: 'ZZ999', tamanho: null, nota: '' },
      ],
    };
    expect(() => buildSeed(data, materialMap, broken, 'x.xlsx')).toThrow(BuildError);
  });

  it('código repetido entre Catálogo e novos', () => {
    const broken: ProductMap = {
      ...productMap,
      novos: [{ ...productMap.novos[0], codigo: 'BR001' } as ProductMap['novos'][number]],
    };
    expect(() => buildSeed(data, materialMap, broken, 'x.xlsx')).toThrow(/repetido/);
  });

  it('filamento inexistente no mapa de materiais', () => {
    const broken: MaterialMap = {
      ...materialMap,
      materiais: materialMap.materiais.map((m) => ({ ...m, filamento: 'nao-existe' })),
    };
    expect(() => buildSeed(data, broken, productMap, 'x.xlsx')).toThrow(/nao-existe/);
  });
});

describe('proposeMaterialMap()', () => {
  it('propõe um item por texto de material, com confiança', () => {
    expect(materialMap.aprovado).toBe(false);
    expect(materialMap.materiais.map((m) => [m.texto, m.filamento, m.confianca])).toEqual([
      ['', null, 'sem_filamento'],
      ['PLA Matte Rainbow Lolipop', 'pla-matte-rainbow-lolipop-multifila', 'exata'],
      ['PLA Basic Azul - MarcaX', 'pla-basic-azul-marcax', 'exata'],
      ['PLA Inexistente', null, 'sem_correspondencia'],
    ]);
    expect(materialMap.filamentos).toHaveLength(2);
  });

  it('mantém o que o dono revisou e só acrescenta textos novos', () => {
    const reviewed: MaterialMap = {
      ...materialMap,
      aprovado: true,
      materiais: materialMap.materiais
        .filter((m) => m.texto !== 'PLA Inexistente')
        .map((m) => (m.texto === '' ? { ...m, nota: 'revisado' } : m)),
    };
    const again = proposeMaterialMap(data, reviewed);
    expect(again.materiais.find((m) => m.texto === '')?.nota).toBe('revisado');
    expect(again.materiais).toHaveLength(4);
    expect(again.aprovado).toBe(false); // texto novo exige nova aprovação
    expect(proposeMaterialMap(data, { ...materialMap, aprovado: true }).aprovado).toBe(true);
  });
});
