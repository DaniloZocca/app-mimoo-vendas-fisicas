// Extrai as 4 abas usadas pelo app (CONTEXTO §12) e valida cada linha com Zod.
// Só estas abas são lidas: 📈 Vendas, 💰 Financeiro (onde estão as retiradas pessoais/PF e a
// alimentação), Orçamento e Dashboard ficam de fora por construção.
import { z } from 'zod';
import { normalize, splitList, tidy } from './text.ts';
import { cellRef, columnIndex, lastRow, type Cell, type Sheet, type Workbook } from './xlsx.ts';

export const USED_SHEETS = {
  catalog: 'catalogo',
  stock: 'estoque',
  settings: 'configuracoes',
  pricing: 'precificacao',
} as const;

export type SheetKey = keyof typeof USED_SHEETS;

export class SheetError extends Error {
  override name = 'SheetError';
}

/** Número como gravado no arquivo → number (só para converter depois com o domínio money). */
const sheetNumber = z
  .string()
  .regex(/^-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?$/, 'número inválido')
  .transform(Number)
  .pipe(z.number());

function text(cell: Cell | undefined): string {
  return cell === undefined || cell.kind === 'error' ? '' : tidy(cell.text);
}

function num(cell: Cell | undefined): number | null {
  if (cell?.kind !== 'number') return null;
  return sheetNumber.parse(cell.text);
}

function at(sheet: Sheet, column: number, row: number): Cell | undefined {
  return sheet.get(cellRef(column, row));
}

function findSheet(workbook: Workbook, key: SheetKey): Sheet {
  for (const [name, sheet] of workbook.sheets) {
    if (normalize(name) === USED_SHEETS[key]) return sheet;
  }
  throw new SheetError(`Aba "${USED_SHEETS[key]}" não encontrada na planilha.`);
}

/** Abas que existem na planilha e não são lidas (para o relatório). */
export function ignoredSheets(workbook: Workbook): string[] {
  const used = new Set<string>(Object.values(USED_SHEETS));
  return [...workbook.sheets.keys()].filter((name) => !used.has(normalize(name)));
}

interface Header {
  readonly row: number;
  readonly columns: ReadonlyMap<string, number>;
}

/** Acha a linha de cabeçalho que tem todos os títulos pedidos (comparação normalizada). */
function findHeader(sheet: Sheet, required: readonly string[], what: string): Header {
  const rows = new Map<number, Map<string, number>>();
  for (const [ref, cell] of sheet) {
    const match = /^([A-Z]+)(\d+)$/.exec(ref);
    if (!match || cell.kind !== 'string') continue;
    const row = Number(match[2]);
    const columns = rows.get(row) ?? new Map<string, number>();
    const title = normalize(cell.text);
    if (!columns.has(title)) columns.set(title, columnIndex(match[1] ?? 'A'));
    rows.set(row, columns);
  }
  const candidates = [...rows.entries()].sort(([a], [b]) => a - b);
  for (const [row, columns] of candidates) {
    if (required.every((title) => columns.has(title))) return { row, columns };
  }
  throw new SheetError(`${what}: cabeçalho com ${required.join(', ')} não encontrado.`);
}

function column(header: Header, title: string): number {
  const index = header.columns.get(title);
  if (index === undefined) throw new SheetError(`Coluna "${title}" não encontrada.`);
  return index;
}

/** Procura a primeira célula de texto igual a `label` (normalizado) e devolve sua posição. */
function findLabel(sheet: Sheet, label: string): { column: number; row: number } | null {
  let best: { column: number; row: number } | null = null;
  for (const [ref, cell] of sheet) {
    if (cell.kind !== 'string' || normalize(cell.text) !== label) continue;
    const match = /^([A-Z]+)(\d+)$/.exec(ref);
    const position = { column: columnIndex(match?.[1] ?? 'A'), row: Number(match?.[2] ?? '0') };
    if (best === null || position.row < best.row) best = position;
  }
  return best;
}

function requireLabel(sheet: Sheet, label: string): { column: number; row: number } {
  const found = findLabel(sheet, label);
  if (found === null) throw new SheetError(`Configurações: "${label}" não encontrado.`);
  return found;
}

// ---------------------------------------------------------------------------------------------
// 📦 Catálogo

const catalogRow = z.object({
  row: z.number().int(),
  code: z.string().regex(/^[A-Z]{2}\d{3}$/, 'código no formato XX000'),
  name: z.string().min(1),
  category: z.string().min(1),
  tags: z.array(z.string()),
  materials: z.array(z.string()),
  status: z.string(),
  rating: z.number().int().min(0).max(5),
});
export type CatalogRow = z.infer<typeof catalogRow>;

function readCatalog(sheet: Sheet): CatalogRow[] {
  const header = findHeader(sheet, ['id', 'produto', 'categoria'], 'Catálogo');
  const ratingColumn = [...header.columns.entries()].find(([title]) => title.includes('nota'));
  const rows: CatalogRow[] = [];
  for (let row = header.row + 1; row <= lastRow(sheet); row++) {
    const code = text(at(sheet, column(header, 'id'), row));
    if (code === '') continue;
    const optional = (title: string): string => {
      const index = header.columns.get(title);
      return index === undefined ? '' : (at(sheet, index, row)?.text ?? '');
    };
    const rating = ratingColumn ? text(at(sheet, ratingColumn[1], row)) : '';
    rows.push(
      catalogRow.parse({
        row,
        code,
        name: text(at(sheet, column(header, 'produto'), row)),
        category: text(at(sheet, column(header, 'categoria'), row)),
        tags: splitList(optional('colecao')),
        materials: splitList(optional('material')),
        status: tidy(optional('status')),
        rating: rating.split('⭐').length - 1,
      }),
    );
  }
  return rows;
}

// ---------------------------------------------------------------------------------------------
// 💲 Precificação

const pricingRow = z.object({
  row: z.number().int(),
  name: z.string().min(1),
  marginPercent: z.number().nonnegative().nullable(),
  material: z.string(),
  weightGrams: z.number().nonnegative().nullable(),
  printHours: z.number().nonnegative().nullable(),
  assemblyMinutes: z.number().nonnegative().nullable(),
  componentsReais: z.number().nonnegative().nullable(),
});
export type PricingRow = z.infer<typeof pricingRow>;

export interface PricingSheet {
  readonly rows: PricingRow[];
  /** Linhas com dados mas sem nome do produto (ex.: "#N/A"): ficam de fora e viram pendência. */
  readonly unnamedRows: number[];
}

function readPricing(sheet: Sheet): PricingSheet {
  const header = findHeader(
    sheet,
    ['produto', 'margem', 'material', 'peso g', 'impressao h', 'montagem min'],
    'Precificação',
  );
  const componentsColumn = header.columns.get('c componentes r');
  const rows: PricingRow[] = [];
  const unnamedRows: number[] = [];
  for (let row = header.row + 1; row <= lastRow(sheet); row++) {
    const name = text(at(sheet, column(header, 'produto'), row));
    const weight = num(at(sheet, column(header, 'peso g'), row));
    const hours = num(at(sheet, column(header, 'impressao h'), row));
    if (name === '' || name === '0') {
      if ((weight ?? 0) > 0 || (hours ?? 0) > 0) unnamedRows.push(row);
      continue;
    }
    rows.push(
      pricingRow.parse({
        row,
        name,
        marginPercent: num(at(sheet, column(header, 'margem'), row)),
        material: text(at(sheet, column(header, 'material'), row)),
        weightGrams: weight,
        printHours: hours,
        assemblyMinutes: num(at(sheet, column(header, 'montagem min'), row)),
        componentsReais:
          componentsColumn === undefined ? null : num(at(sheet, componentsColumn, row)),
      }),
    );
  }
  return { rows, unnamedRows };
}

// ---------------------------------------------------------------------------------------------
// Estoque

const stockRow = z.object({
  row: z.number().int(),
  name: z.string().min(1),
  qty: z.number().int().nonnegative(),
  group: z.string().nullable(),
});
export type StockRow = z.infer<typeof stockRow>;

function readStock(sheet: Sheet): StockRow[] {
  const header = findHeader(sheet, ['produto', 'qnt'], 'Estoque');
  const rows: StockRow[] = [];
  let group: string | null = null;
  for (let row = header.row + 1; row <= lastRow(sheet); row++) {
    const name = text(at(sheet, column(header, 'produto'), row));
    if (name === '') continue;
    const qty = num(at(sheet, column(header, 'qnt'), row));
    if (qty === null) {
      group = name; // linha só com nome é título de grupo ("Natal")
      continue;
    }
    rows.push(stockRow.parse({ row, name, qty, group }));
  }
  return rows;
}

// ---------------------------------------------------------------------------------------------
// ⚙️ Configurações

const priced = z.object({
  row: z.number().int(),
  name: z.string().min(1),
  reais: z.number().nonnegative().nullable(),
});
export type PricedRow = z.infer<typeof priced>;

const filamentRow = z.object({
  row: z.number().int(),
  name: z.string().min(1),
  brand: z.string().min(1),
  pricePerKgReais: z.number().positive(),
});
export type FilamentRow = z.infer<typeof filamentRow>;

const packagingRow = z.object({
  row: z.number().int(),
  name: z.string().min(1),
  units: z.number().int().positive(),
  packReais: z.number().nonnegative(),
});
export type PackagingRow = z.infer<typeof packagingRow>;

const settingsSchema = z.object({
  kwhPriceReais: z.number().nonnegative(),
  printerKwhPerHour: z.number().nonnegative(),
  laborPerHourReais: z.number().nonnegative(),
});

export interface SettingsSheet {
  readonly kwhPriceReais: number;
  readonly printerKwhPerHour: number;
  readonly laborPerHourReais: number;
  readonly components: PricedRow[];
  readonly packaging: PackagingRow[];
  readonly filaments: FilamentRow[];
}

function valueRightOf(sheet: Sheet, label: string): number | null {
  const position = requireLabel(sheet, label);
  return num(at(sheet, position.column + 1, position.row));
}

function readSettings(sheet: Sheet): SettingsSheet {
  const consumption = [...sheet.entries()].find(
    ([, cell]) => cell.kind === 'string' && normalize(cell.text).startsWith('consumo'),
  );
  if (consumption === undefined) throw new SheetError('Configurações: "Consumo" não encontrado.');
  const consumptionRef = /^([A-Z]+)(\d+)$/.exec(consumption[0]);
  const base = settingsSchema.parse({
    kwhPriceReais: valueRightOf(sheet, 'kwh'),
    printerKwhPerHour: num(
      at(sheet, columnIndex(consumptionRef?.[1] ?? 'A') + 1, Number(consumptionRef?.[2] ?? '0')),
    ),
    laborPerHourReais: valueRightOf(sheet, '1h'),
  });

  // Componentes: lista abaixo do título até "Hora de Trabalho".
  const componentsTitle = requireLabel(sheet, 'componentes');
  const laborTitle = requireLabel(sheet, 'hora de trabalho');
  const components: PricedRow[] = [];
  for (let row = componentsTitle.row + 1; row < laborTitle.row; row++) {
    const name = text(at(sheet, componentsTitle.column, row));
    if (name === '') continue;
    components.push(
      priced.parse({ row, name, reais: num(at(sheet, componentsTitle.column + 1, row)) }),
    );
  }

  // Embalagens: nome | unidades | preço do pacote.
  const packagingTitle = requireLabel(sheet, 'embalagens');
  const packageHeader = findHeader(sheet, ['embalagens', 'unidades', 'pacote'], 'Embalagens');
  const packaging: PackagingRow[] = [];
  for (let row = packagingTitle.row + 1; row <= lastRow(sheet); row++) {
    const name = text(at(sheet, packagingTitle.column, row));
    if (name === '') continue;
    packaging.push(
      packagingRow.parse({
        row,
        name,
        units: num(at(sheet, column(packageHeader, 'unidades'), row)),
        packReais: num(at(sheet, column(packageHeader, 'pacote'), row)),
      }),
    );
  }

  // Filamentos: nome | R$/kg | marca, a partir do cabeçalho "Filamento".
  const filamentTitle = requireLabel(sheet, 'filamento');
  const filaments: FilamentRow[] = [];
  for (let row = filamentTitle.row + 1; row <= lastRow(sheet); row++) {
    const name = text(at(sheet, filamentTitle.column, row));
    if (name === '') continue; // a lista tem linhas em branco no meio
    filaments.push(
      filamentRow.parse({
        row,
        name,
        pricePerKgReais: num(at(sheet, filamentTitle.column + 1, row)),
        brand: text(at(sheet, filamentTitle.column + 2, row)),
      }),
    );
  }

  return { ...base, components, packaging, filaments };
}

// ---------------------------------------------------------------------------------------------

export interface SheetData {
  readonly catalog: CatalogRow[];
  readonly pricing: PricingSheet;
  readonly stock: StockRow[];
  readonly settings: SettingsSheet;
  readonly ignoredSheets: string[];
}

/** Lê as 4 abas. Erros de formato viram SheetError/ZodError com a linha da planilha. */
export function readSheets(workbook: Workbook): SheetData {
  return {
    catalog: readCatalog(findSheet(workbook, 'catalog')),
    pricing: readPricing(findSheet(workbook, 'pricing')),
    stock: readStock(findSheet(workbook, 'stock')),
    settings: readSettings(findSheet(workbook, 'settings')),
    ignoredSheets: ignoredSheets(workbook),
  };
}
