// Exportação CSV (passo 1.11, CONTEXTO §7.7). Formato da aba "📈 Vendas" da planilha com os ajustes
// do dono: uma linha por pagamento na venda dividida (V-A-0042/1, /2…; produto e unidades só na /1),
// nomes das formas como na planilha ("PIX" maiúsculo, sem parcelas) e a coluna extra "Obs." no fim
// (parcelas e "Pix a conferir"). UTF-8 com BOM, `;`, vírgula decimal e dd/mm/aaaa: abre direto no
// Excel pt-BR. Texto que começa com = + - @ é neutralizado com ' (só nas colunas de texto).
import type { LocalParts } from './localTime';
import {
  microToCents,
  multiplyCents,
  multiplyMicro,
  subtractCents,
  type Cents,
  type Micro,
} from './money';
import type { CardType, PaymentMethod } from './sale';

export const CSV_BOM = '﻿';
const SEPARATOR = ';';
const LINE_END = '\r\n';
/** Produto e Unidades nas linhas /2, /3… da venda dividida (pedido do dono). */
const SPLIT_PLACEHOLDER = '-';
const SALE_TYPE = 'Venda';
const PIX_TO_CHECK = 'Pix a conferir';
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const FORMULA_START = /^[=+\-@\t\r]/;
const NEEDS_QUOTES = /[;"\r\n]/;

export const SALES_CSV_HEADER: readonly string[] = [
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
];

export const ITEMS_CSV_HEADER: readonly string[] = [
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
];

/** Campo de texto: neutraliza fórmula e põe entre aspas quando precisa. */
export function csvText(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return NEEDS_QUOTES.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** Centavos → "1234,56": sem "R$" e sem separador de milhar (somável na planilha). */
export function csvCents(value: Cents): string {
  const magnitude = Math.abs(value);
  const centsPart = magnitude % 100;
  const reais = (magnitude - centsPart) / 100;
  return `${value < 0 ? '-' : ''}${String(reais)},${String(centsPart).padStart(2, '0')}`;
}

/** `aaaa-mm-dd` (dia local) → `dd/mm/aaaa`. */
export function csvDate(isoDate: string): string {
  if (!ISO_DATE.test(isoDate)) throw new RangeError(`Data inválida para o CSV: ${isoDate}`);
  return `${isoDate.slice(8, 10)}/${isoDate.slice(5, 7)}/${isoDate.slice(0, 4)}`;
}

/** Linhas já codificadas → arquivo: BOM, `;` entre campos e CRLF no fim de cada linha. */
export function toCsv(rows: readonly (readonly string[])[]): string {
  return CSV_BOM + rows.map((row) => row.join(SEPARATOR) + LINE_END).join('');
}

/** Nomes dos produtos da venda, sem repetir, juntos com " + ". */
export function productList(names: readonly string[]): string {
  return [...new Set(names)].join(' + ');
}

/** Nome da forma como na planilha. */
export function paymentLabel(method: PaymentMethod, cardType: CardType | null): string {
  switch (method) {
    case 'cash':
      return 'Dinheiro';
    case 'pix_static':
      return 'PIX';
    case 'other':
      return 'Outro';
    case 'card_machine':
      if (cardType === null) throw new RangeError('Pagamento em cartão sem débito/crédito');
      return cardType === 'debit' ? 'Débito' : 'Crédito';
  }
}

export interface ExportPayment {
  readonly method: PaymentMethod;
  readonly cardType: CardType | null;
  readonly amountCents: Cents;
  readonly bankAccount: string | null;
  readonly installments: number | null;
  /** Pix pendente e sem confirmação. */
  readonly toCheck: boolean;
}

/** Venda não estornada, pronta para o CSV. */
export interface ExportSale {
  readonly shortCode: string;
  /** `aaaa-mm-dd` no fuso do aparelho. */
  readonly date: string;
  /** Nome da feira ou "Ateliê". */
  readonly origin: string;
  readonly products: readonly string[];
  readonly units: number;
  readonly totalCents: Cents;
  readonly payments: readonly ExportPayment[];
}

function paymentNote(payment: ExportPayment): string {
  const notes: string[] = [];
  if (payment.installments !== null && payment.installments > 1) {
    notes.push(`${String(payment.installments)}x`);
  }
  if (payment.toCheck) notes.push(PIX_TO_CHECK);
  return notes.join(', ');
}

/** CSV de vendas: cabeçalho + uma linha por venda (ou por pagamento, na venda dividida). */
export function salesCsvRows(sales: readonly ExportSale[]): string[][] {
  const rows: string[][] = [[...SALES_CSV_HEADER]];
  for (const sale of sales) {
    const date = csvDate(sale.date);
    const origin = csvText(sale.origin);
    const products = csvText(productList(sale.products));
    const units = String(sale.units);
    if (sale.payments.length === 0) {
      rows.push([
        sale.shortCode,
        date,
        csvCents(sale.totalCents),
        SALE_TYPE,
        origin,
        products,
        units,
        '',
        '',
        '',
      ]);
      continue;
    }
    const split = sale.payments.length > 1;
    sale.payments.forEach((payment, index) => {
      const first = index === 0;
      rows.push([
        split ? `${sale.shortCode}/${String(index + 1)}` : sale.shortCode,
        date,
        csvCents(payment.amountCents),
        SALE_TYPE,
        origin,
        first ? products : SPLIT_PLACEHOLDER,
        first ? units : SPLIT_PLACEHOLDER,
        paymentLabel(payment.method, payment.cardType),
        csvText(payment.bankAccount ?? ''),
        csvText(paymentNote(payment)),
      ]);
    });
  }
  return rows;
}

/** Item de venda não estornada, pronto para o CSV por item. */
export interface ExportItem {
  readonly shortCode: string;
  readonly date: string;
  /** `hh:mm` no fuso do aparelho. */
  readonly time: string;
  readonly origin: string;
  readonly productCode: string;
  readonly productName: string;
  readonly sku: string;
  readonly color: string | null;
  readonly size: string | null;
  readonly qty: number;
  readonly unitPriceCents: Cents;
  /** Desconto do item (em item de kit, o rateio do preço do kit, D-25). */
  readonly discountCents: Cents;
  readonly unitCostMicro: Micro;
  readonly kit: boolean;
}

/** CSV por item: preço, desconto, total e custo (só o dono vê: fora do modo Banca). */
export function itemsCsvRows(items: readonly ExportItem[]): string[][] {
  return [
    [...ITEMS_CSV_HEADER],
    ...items.map((item) => [
      item.shortCode,
      csvDate(item.date),
      item.time,
      csvText(item.origin),
      csvText(item.productCode),
      csvText(item.productName),
      csvText(item.sku),
      csvText(item.color ?? ''),
      csvText(item.size ?? ''),
      String(item.qty),
      csvCents(item.unitPriceCents),
      csvCents(item.discountCents),
      csvCents(subtractCents(multiplyCents(item.unitPriceCents, item.qty), item.discountCents)),
      csvCents(microToCents(item.unitCostMicro)),
      csvCents(microToCents(multiplyMicro(item.unitCostMicro, item.qty))),
      item.kit ? 'Sim' : '',
    ]),
  ];
}

/** Parte do nome do arquivo: letra do aparelho + data e hora locais (`A-2026-12-07-1432`). */
export function exportStamp(letter: string, local: LocalParts): string {
  return `${letter}-${local.date}-${local.time.replace(':', '')}`;
}
