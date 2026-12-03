// Leitor mínimo de .xlsx: zip (store e deflate), textos compartilhados, tipos de célula.
import { describe, expect, it } from 'vitest';
import { makeXlsx, zip } from './fixture.ts';
import {
  cellRef,
  columnIndex,
  columnLetters,
  lastRow,
  readWorkbook,
  unescapeXml,
  XlsxError,
} from './xlsx.ts';

function file(name: string, xml: string, deflate = false) {
  return { name, data: Buffer.from(xml, 'utf8'), deflate };
}

const WORKBOOK =
  '<workbook><sheets><sheet name="Aba &amp; 1" sheetId="1" r:id="rId1"/></sheets></workbook>';
const RELS =
  '<Relationships><Relationship Id="rId1" Target="/xl/worksheets/s.xml"/></Relationships>';

describe('readWorkbook()', () => {
  it('lê abas na ordem, com números como texto e tipos de célula', () => {
    const book = readWorkbook(
      makeXlsx({
        Primeira: {
          A1: 'Olá <mundo> & "você"',
          B1: 97.12,
          C1: true,
          D1: false,
          E1: { error: '#N/A' },
          F1: null,
        },
        Segunda: { A3: 0.30000000000000004 },
      }),
    );
    expect([...book.sheets.keys()]).toEqual(['Primeira', 'Segunda']);
    const first = book.sheets.get('Primeira');
    expect(first?.get('A1')).toEqual({ kind: 'string', text: 'Olá <mundo> & "você"' });
    expect(first?.get('B1')).toEqual({ kind: 'number', text: '97.12' });
    expect(first?.get('C1')).toEqual({ kind: 'boolean', text: 'TRUE' });
    expect(first?.get('D1')).toEqual({ kind: 'boolean', text: 'FALSE' });
    expect(first?.get('E1')).toEqual({ kind: 'error', text: '#N/A' });
    expect(first?.has('F1')).toBe(false); // célula só com estilo
    expect(book.sheets.get('Segunda')?.get('A3')?.text).toBe('0.30000000000000004');
  });

  it('texto rico, fonética, inlineStr, fórmula de texto e caminho absoluto', () => {
    const sst =
      '<sst><si><r><t>⭐</t></r><r><t xml:space="preserve"> Nota </t></r><rPh><t>x</t></rPh></si><si/></sst>';
    const sheet =
      '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>em linha &#233; &#x41;</t></is></c>' +
      '<c r="C1" t="str"><f>A1</f><v>calc</v></c><c r="D1" t="s"><v>1</v></c><c r="E1" t="n"/></row></sheetData></worksheet>';
    const book = readWorkbook(
      zip([
        file('xl/workbook.xml', WORKBOOK),
        file('xl/_rels/workbook.xml.rels', RELS),
        file('xl/sharedStrings.xml', sst, true),
        file('xl/worksheets/s.xml', sheet),
      ]),
    );
    const cells = book.sheets.get('Aba & 1');
    expect(cells?.get('A1')?.text).toBe('⭐ Nota ');
    expect(cells?.get('B1')).toEqual({ kind: 'string', text: 'em linha é A' });
    expect(cells?.get('C1')).toEqual({ kind: 'string', text: 'calc' });
    expect(cells?.get('D1')?.text).toBe('');
    expect(cells && lastRow(cells)).toBe(1);
  });

  it('planilha sem textos compartilhados', () => {
    const book = readWorkbook(
      zip([
        file('xl/workbook.xml', WORKBOOK),
        file('xl/_rels/workbook.xml.rels', RELS),
        file('xl/worksheets/s.xml', '<worksheet><c r="A2"><v>1</v></c></worksheet>'),
      ]),
    );
    expect(book.sheets.get('Aba & 1')?.get('A2')?.text).toBe('1');
  });

  it.each([
    ['não é zip', Buffer.from('isto não é um zip de verdade, só texto qualquer')],
    ['zip sem workbook', zip([file('a.txt', 'oi')])],
    [
      'aba sem arquivo',
      zip([
        file('xl/workbook.xml', WORKBOOK),
        file('xl/_rels/workbook.xml.rels', '<Relationships/>'),
      ]),
    ],
    [
      'texto compartilhado inexistente',
      zip([
        file('xl/workbook.xml', WORKBOOK),
        file('xl/_rels/workbook.xml.rels', RELS),
        file('xl/worksheets/s.xml', '<worksheet><c r="A1" t="s"><v>7</v></c></worksheet>'),
      ]),
    ],
    [
      'célula sem referência',
      zip([
        file('xl/workbook.xml', WORKBOOK),
        file('xl/_rels/workbook.xml.rels', RELS),
        file('xl/worksheets/s.xml', '<worksheet><c><v>7</v></c></worksheet>'),
      ]),
    ],
  ])('rejeita %s', (_what, data) => {
    expect(() => readWorkbook(data)).toThrow(XlsxError);
  });

  it('rejeita compressão desconhecida e zip corrompido', () => {
    const data = zip([file('xl/workbook.xml', WORKBOOK)]);
    const unknown = Buffer.from(data);
    unknown.writeUInt16LE(12, unknown.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 10);
    expect(() => readWorkbook(unknown)).toThrow(/Compressão 12/);
    const corrupt = Buffer.from(data);
    corrupt.writeUInt32LE(0, 0); // assinatura local
    expect(() => readWorkbook(corrupt)).toThrow(/corrompida/);
    const badCentral = Buffer.from(data);
    badCentral.writeUInt32LE(0, badCentral.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])));
    expect(() => readWorkbook(badCentral)).toThrow(/corrompido/);
  });
});

describe('referências', () => {
  it.each([
    ['A', 0],
    ['Z', 25],
    ['AA', 26],
    ['AZ', 51],
    ['BA', 52],
  ])('%s ↔ %i', (letters, index) => {
    expect(columnIndex(letters)).toBe(index);
    expect(columnLetters(index)).toBe(letters);
  });

  it('cellRef', () => {
    expect(cellRef(27, 10)).toBe('AB10');
  });

  it('unescapeXml', () => {
    expect(unescapeXml('&lt;a&gt; &amp;amp; &apos;b&apos; &quot;c&quot; &#9733;')).toBe(
      '<a> &amp; \'b\' "c" ★',
    );
  });
});
