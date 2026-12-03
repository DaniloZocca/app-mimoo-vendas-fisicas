// Leitor mínimo de .xlsx (passo 0.10, D-18): abre o zip com node:zlib e lê o XML das abas.
// Números ficam como o TEXTO gravado no arquivo ("97.12"), para virarem inteiros sem conta em
// float. Só o necessário para a planilha da MimooLab: sem zip64, sem estilos, sem fórmulas.
import { inflateRawSync } from 'node:zlib';

export type CellKind = 'string' | 'number' | 'boolean' | 'error';

export interface Cell {
  readonly kind: CellKind;
  /** Texto da célula; para números, o valor como gravado no XML (ex.: "0.88"). */
  readonly text: string;
}

/** Aba: referência ("A1") → célula. Células vazias não aparecem. */
export type Sheet = ReadonlyMap<string, Cell>;

export interface Workbook {
  /** Nome da aba (como no Excel/Sheets, com emoji) → células. Na ordem do arquivo. */
  readonly sheets: ReadonlyMap<string, Sheet>;
}

export class XlsxError extends Error {
  override name = 'XlsxError';
}

// ---------------------------------------------------------------------------------------------
// Zip

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const METHOD_STORE = 0;
const METHOD_DEFLATE = 8;

function readZip(data: Buffer): Map<string, Buffer> {
  // O registro final (EOCD) tem 22 bytes + comentário de até 65.535 bytes.
  const minStart = Math.max(0, data.length - 22 - 0xffff);
  let eocd = -1;
  for (let i = data.length - 22; i >= minStart; i--) {
    if (data.readUInt32LE(i) === EOCD_SIGNATURE) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new XlsxError('Arquivo não é um .xlsx (zip) válido.');

  const count = data.readUInt16LE(eocd + 10);
  let offset = data.readUInt32LE(eocd + 16);
  const files = new Map<string, Buffer>();
  for (let n = 0; n < count; n++) {
    if (offset + 46 > data.length || data.readUInt32LE(offset) !== CENTRAL_SIGNATURE) {
      throw new XlsxError('Diretório do zip corrompido.');
    }
    const method = data.readUInt16LE(offset + 10);
    const compressedSize = data.readUInt32LE(offset + 20);
    const nameLength = data.readUInt16LE(offset + 28);
    const extraLength = data.readUInt16LE(offset + 30);
    const commentLength = data.readUInt16LE(offset + 32);
    const localOffset = data.readUInt32LE(offset + 42);
    const name = data.toString('utf8', offset + 46, offset + 46 + nameLength);
    offset += 46 + nameLength + extraLength + commentLength;

    if (data.readUInt32LE(localOffset) !== LOCAL_SIGNATURE) {
      throw new XlsxError(`Entrada do zip corrompida: ${name}`);
    }
    const start =
      localOffset + 30 + data.readUInt16LE(localOffset + 26) + data.readUInt16LE(localOffset + 28);
    const raw = data.subarray(start, start + compressedSize);
    if (method === METHOD_STORE) files.set(name, raw);
    else if (method === METHOD_DEFLATE) files.set(name, inflateRawSync(raw));
    else throw new XlsxError(`Compressão ${String(method)} não suportada em ${name}.`);
  }
  return files;
}

// ---------------------------------------------------------------------------------------------
// XML (o formato do .xlsx é fixo e simples: expressões regulares bastam)

const ENTITY = /&(?:#x([0-9a-fA-F]+)|#(\d+)|(amp|lt|gt|quot|apos));/g;
const NAMED: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

export function unescapeXml(text: string): string {
  return text.replace(ENTITY, (_match, hex?: string, dec?: string, named?: string) => {
    if (hex !== undefined) return String.fromCodePoint(Number.parseInt(hex, 16));
    if (dec !== undefined) return String.fromCodePoint(Number(dec));
    return NAMED[named ?? 'amp'] ?? '';
  });
}

function attributes(tag: string): Map<string, string> {
  const result = new Map<string, string>();
  for (const match of tag.matchAll(/([\w:]+)="([^"]*)"/g)) {
    result.set(match[1] ?? '', unescapeXml(match[2] ?? ''));
  }
  return result;
}

/** Junta os <t> de um <si> ou <is> (texto rico vira texto simples; fonética <rPh> é ignorada). */
function richText(xml: string): string {
  const withoutPhonetic = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
  let text = '';
  for (const match of withoutPhonetic.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) {
    text += unescapeXml(match[1] ?? '');
  }
  return text;
}

function sharedStrings(xml: string | undefined): string[] {
  if (xml === undefined) return [];
  return [...xml.matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map((m) => richText(m[1] ?? ''));
}

function value(body: string): string | undefined {
  const match = /<v>([\s\S]*?)<\/v>/.exec(body);
  return match ? unescapeXml(match[1] ?? '') : undefined;
}

function parseSheet(xml: string, strings: readonly string[]): Sheet {
  const cells = new Map<string, Cell>();
  for (const match of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const attrs = attributes(match[1] ?? '');
    const body = match[2] ?? '';
    const ref = attrs.get('r');
    if (ref === undefined) throw new XlsxError('Célula sem referência (r=).');
    const type = attrs.get('t') ?? 'n';
    let cell: Cell | undefined;
    if (type === 'inlineStr') {
      cell = { kind: 'string', text: richText(body) };
    } else {
      const raw = value(body);
      if (raw === undefined) continue;
      if (type === 's') {
        const text = strings[Number(raw)];
        if (text === undefined) throw new XlsxError(`Texto compartilhado ${raw} não existe.`);
        cell = { kind: 'string', text };
      } else if (type === 'str') cell = { kind: 'string', text: raw };
      else if (type === 'b') cell = { kind: 'boolean', text: raw === '1' ? 'TRUE' : 'FALSE' };
      else if (type === 'e') cell = { kind: 'error', text: raw };
      else cell = { kind: 'number', text: raw };
    }
    cells.set(ref, cell);
  }
  return cells;
}

function resolveTarget(target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  return `xl/${target}`;
}

export function readWorkbook(data: Buffer): Workbook {
  const files = readZip(data);
  const text = (name: string): string | undefined => files.get(name)?.toString('utf8');
  const workbookXml = text('xl/workbook.xml');
  const relsXml = text('xl/_rels/workbook.xml.rels');
  if (workbookXml === undefined || relsXml === undefined) {
    throw new XlsxError('Arquivo não tem xl/workbook.xml: não parece uma planilha do Excel.');
  }
  const targets = new Map<string, string>();
  for (const match of relsXml.matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
    const attrs = attributes(match[1] ?? '');
    const id = attrs.get('Id');
    const target = attrs.get('Target');
    if (id !== undefined && target !== undefined) targets.set(id, resolveTarget(target));
  }
  const strings = sharedStrings(text('xl/sharedStrings.xml'));
  const sheets = new Map<string, Sheet>();
  for (const match of workbookXml.matchAll(/<sheet\b([^>]*?)\/?>/g)) {
    const attrs = attributes(match[1] ?? '');
    const name = attrs.get('name');
    const path = targets.get(attrs.get('r:id') ?? '');
    const xml = path === undefined ? undefined : text(path);
    if (name === undefined || xml === undefined) {
      throw new XlsxError(`Aba sem conteúdo: ${name ?? '(sem nome)'}`);
    }
    sheets.set(name, parseSheet(xml, strings));
  }
  return { sheets };
}

// ---------------------------------------------------------------------------------------------
// Referências

/** "A" → 0, "Z" → 25, "AA" → 26. */
export function columnIndex(letters: string): number {
  let index = 0;
  for (const char of letters) index = index * 26 + (char.charCodeAt(0) - 64);
  return index - 1;
}

/** 0 → "A", 26 → "AA". */
export function columnLetters(index: number): string {
  let n = index + 1;
  let letters = '';
  while (n > 0) {
    const rest = (n - 1) % 26;
    letters = String.fromCharCode(65 + rest) + letters;
    n = (n - 1 - rest) / 26;
  }
  return letters;
}

export function cellRef(column: number, row: number): string {
  return `${columnLetters(column)}${String(row)}`;
}

/** Maior linha com conteúdo. */
export function lastRow(sheet: Sheet): number {
  let max = 0;
  for (const ref of sheet.keys()) {
    const row = Number(/\d+$/.exec(ref)?.[0] ?? '0');
    if (row > max) max = row;
  }
  return max;
}
