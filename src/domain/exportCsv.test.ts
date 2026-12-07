// Exportação CSV (passo 1.11, CONTEXTO §7.7): formato da aba "📈 Vendas" da planilha, com os
// ajustes do dono (uma linha por pagamento na venda dividida, "PIX" maiúsculo, coluna "Obs.").
import { describe, expect, it } from 'vitest';
import {
  CSV_BOM,
  ITEMS_CSV_HEADER,
  SALES_CSV_HEADER,
  csvCents,
  csvDate,
  csvText,
  exportStamp,
  itemsCsvRows,
  paymentLabel,
  productList,
  salesCsvRows,
  toCsv,
  type ExportItem,
  type ExportSale,
} from './exportCsv';
import { cents, micro } from './money';

const cash = {
  method: 'cash',
  cardType: null,
  amountCents: cents(1500),
  bankAccount: null,
  installments: null,
  toCheck: false,
} as const;

function sale(over: Partial<ExportSale> = {}): ExportSale {
  return {
    shortCode: 'V-A-0042',
    date: '2026-12-07',
    origin: 'AnimeCon',
    products: ['Flor'],
    units: 1,
    totalCents: cents(1500),
    payments: [cash],
    ...over,
  };
}

describe('csvText', () => {
  it('texto comum passa igual', () => {
    expect(csvText('Flor Silk')).toBe('Flor Silk');
    expect(csvText('')).toBe('');
  });

  it('põe entre aspas o que tem ; aspas ou quebra de linha, dobrando as aspas', () => {
    expect(csvText('Flor; grande')).toBe('"Flor; grande"');
    expect(csvText('Polvo "Mimoo"')).toBe('"Polvo ""Mimoo"""');
    expect(csvText('linha 1\nlinha 2')).toBe('"linha 1\nlinha 2"');
    expect(csvText('a\rb')).toBe('"a\rb"');
  });

  it('neutraliza texto que o Excel leria como fórmula', () => {
    expect(csvText('=1+1')).toBe("'=1+1");
    expect(csvText('+55 11')).toBe("'+55 11");
    expect(csvText('-desconto')).toBe("'-desconto");
    expect(csvText('@soma')).toBe("'@soma");
    expect(csvText('\tx')).toBe("'\tx");
    expect(csvText('\rx')).toBe('"\'\rx"');
    expect(csvText('=A1;B1')).toBe('"\'=A1;B1"');
  });
});

describe('csvCents', () => {
  it('vírgula decimal, sem "R$" e sem separador de milhar', () => {
    expect(csvCents(cents(1500))).toBe('15,00');
    expect(csvCents(cents(5))).toBe('0,05');
    expect(csvCents(cents(0))).toBe('0,00');
    expect(csvCents(cents(123456789))).toBe('1234567,89');
    expect(csvCents(cents(-250))).toBe('-2,50');
  });
});

describe('csvDate', () => {
  it('aaaa-mm-dd vira dd/mm/aaaa', () => {
    expect(csvDate('2026-12-07')).toBe('07/12/2026');
  });

  it('recusa data fora do formato', () => {
    expect(() => csvDate('07/12/2026')).toThrow(RangeError);
  });
});

describe('toCsv', () => {
  it('UTF-8 com BOM, ; entre campos e CRLF no fim de cada linha (Excel pt-BR)', () => {
    expect(CSV_BOM).toBe('﻿');
    expect(
      toCsv([
        ['a', 'b'],
        ['c', 'd'],
      ]),
    ).toBe('﻿a;b\r\nc;d\r\n');
  });
});

describe('productList', () => {
  it('junta com " + " sem repetir o mesmo produto', () => {
    expect(productList(['Flor', 'Cobrinha', 'Flor'])).toBe('Flor + Cobrinha');
    expect(productList([])).toBe('');
  });
});

describe('paymentLabel', () => {
  it('nomes da planilha: PIX maiúsculo, cartão por tipo, sem parcelas', () => {
    expect(paymentLabel('cash', null)).toBe('Dinheiro');
    expect(paymentLabel('pix_static', null)).toBe('PIX');
    expect(paymentLabel('card_machine', 'debit')).toBe('Débito');
    expect(paymentLabel('card_machine', 'credit')).toBe('Crédito');
    expect(paymentLabel('other', null)).toBe('Outro');
  });

  it('cartão sem tipo é erro (a v2 exige card_type)', () => {
    expect(() => paymentLabel('card_machine', null)).toThrow(RangeError);
  });
});

describe('salesCsvRows', () => {
  it('cabeçalho da aba "📈 Vendas" + Obs. no fim', () => {
    expect(SALES_CSV_HEADER).toEqual([
      'ID',
      'Data',
      'Entrada',
      'Tipo',
      'Cliente/Origem',
      'Produto',
      'Unidades',
      'Forma de Pgmt.',
      'Banco',
      'Obs.',
    ]);
    expect(salesCsvRows([])).toEqual([SALES_CSV_HEADER]);
  });

  it('venda com um pagamento: uma linha com o código da venda', () => {
    expect(salesCsvRows([sale({ origin: 'Food Truck Paineiras' })])[1]).toEqual([
      'V-A-0042',
      '07/12/2026',
      '15,00',
      'Venda',
      'Food Truck Paineiras',
      'Flor',
      '1',
      'Dinheiro',
      '',
      '',
    ]);
  });

  it('venda dividida: uma linha por pagamento (/1, /2), produto e unidades só na /1', () => {
    const rows = salesCsvRows([
      sale({
        origin: 'Ateliê',
        products: ['Flor', 'Cobrinha'],
        units: 3,
        totalCents: cents(9500),
        payments: [
          { ...cash, amountCents: cents(2000) },
          {
            method: 'pix_static',
            cardType: null,
            amountCents: cents(3000),
            bankAccount: 'Nubank PJ',
            installments: null,
            toCheck: true,
          },
          {
            method: 'card_machine',
            cardType: 'credit',
            amountCents: cents(4500),
            bankAccount: 'Itaú PF',
            installments: 3,
            toCheck: false,
          },
        ],
      }),
    ]);
    expect(rows.slice(1)).toEqual([
      [
        'V-A-0042/1',
        '07/12/2026',
        '20,00',
        'Venda',
        'Ateliê',
        'Flor + Cobrinha',
        '3',
        'Dinheiro',
        '',
        '',
      ],
      [
        'V-A-0042/2',
        '07/12/2026',
        '30,00',
        'Venda',
        'Ateliê',
        '-',
        '-',
        'PIX',
        'Nubank PJ',
        'Pix a conferir',
      ],
      [
        'V-A-0042/3',
        '07/12/2026',
        '45,00',
        'Venda',
        'Ateliê',
        '-',
        '-',
        'Crédito',
        'Itaú PF',
        '3x',
      ],
    ]);
  });

  it('crédito à vista não leva parcelas na Obs.; Pix conferido não leva aviso', () => {
    const rows = salesCsvRows([
      sale({
        payments: [
          {
            method: 'card_machine',
            cardType: 'credit',
            amountCents: cents(1500),
            bankAccount: 'Itaú PF',
            installments: 1,
            toCheck: false,
          },
        ],
      }),
      sale({
        shortCode: 'V-A-0043',
        payments: [
          {
            method: 'pix_static',
            cardType: null,
            amountCents: cents(1500),
            bankAccount: 'Nubank PJ',
            installments: null,
            toCheck: false,
          },
        ],
      }),
    ]);
    expect(rows[1]?.[9]).toBe('');
    expect(rows[2]?.[7]).toBe('PIX');
    expect(rows[2]?.[9]).toBe('');
  });

  it('venda de total zero (sem pagamento) sai numa linha com Entrada 0,00 e forma vazia', () => {
    expect(salesCsvRows([sale({ totalCents: cents(0), payments: [] })])[1]).toEqual([
      'V-A-0042',
      '07/12/2026',
      '0,00',
      'Venda',
      'AnimeCon',
      'Flor',
      '1',
      '',
      '',
      '',
    ]);
  });

  it('neutraliza fórmula nas colunas de texto (feira, produto, banco)', () => {
    const row = salesCsvRows([
      sale({
        origin: '=HYPERLINK("x")',
        products: ['+Flor'],
        payments: [{ ...cash, bankAccount: '@conta' }],
      }),
    ])[1];
    expect(row?.[4]).toBe('"\'=HYPERLINK(""x"")"');
    expect(row?.[5]).toBe("'+Flor");
    expect(row?.[8]).toBe("'@conta");
  });
});

describe('itemsCsvRows', () => {
  const item: ExportItem = {
    shortCode: 'V-A-0042',
    date: '2026-12-07',
    time: '22:30',
    origin: 'AnimeCon',
    productCode: 'BR001',
    productName: 'Flor',
    sku: 'BR001-SILK',
    color: 'Silk Tricolor',
    size: 'G',
    qty: 2,
    unitPriceCents: cents(1500),
    discountCents: cents(300),
    unitCostMicro: micro(1239360),
    kit: false,
  };

  it('uma linha por item com preço, desconto, total e custo', () => {
    expect(ITEMS_CSV_HEADER).toEqual([
      'Venda',
      'Data',
      'Hora',
      'Cliente/Origem',
      'Código',
      'Produto',
      'SKU',
      'Cor',
      'Tamanho',
      'Unidades',
      'Preço unit.',
      'Desconto',
      'Total',
      'Custo unit.',
      'Custo total',
      'Kit',
    ]);
    expect(itemsCsvRows([item])).toEqual([
      ITEMS_CSV_HEADER,
      [
        'V-A-0042',
        '07/12/2026',
        '22:30',
        'AnimeCon',
        'BR001',
        'Flor',
        'BR001-SILK',
        'Silk Tricolor',
        'G',
        '2',
        '15,00',
        '3,00',
        '27,00',
        // Flor: 1.239.360 micro → R$ 1,24 (half-up); 2 × 1.239.360 = 2.478.720 → R$ 2,48.
        '1,24',
        '2,48',
        '',
      ],
    ]);
  });

  it('item de kit marcado, sem cor e sem tamanho', () => {
    const row = itemsCsvRows([{ ...item, color: null, size: null, kit: true }])[1];
    expect(row?.[7]).toBe('');
    expect(row?.[8]).toBe('');
    expect(row?.[15]).toBe('Sim');
  });
});

describe('exportStamp', () => {
  it('letra do aparelho + data e hora locais, sem caractere proibido em nome de arquivo', () => {
    expect(exportStamp('A', { date: '2026-12-07', time: '14:32' })).toBe('A-2026-12-07-1432');
  });
});
