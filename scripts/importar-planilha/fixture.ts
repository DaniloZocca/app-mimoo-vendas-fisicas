// Monta .xlsx sintéticos para os testes (nenhum dado real da planilha do dono).
import { crc32, deflateRawSync } from 'node:zlib';

export type FixtureValue = string | number | boolean | { readonly error: string } | null;
export type FixtureSheet = Readonly<Record<string, FixtureValue>>;

function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

interface ZipEntry {
  readonly name: string;
  readonly data: Buffer;
  readonly deflate: boolean;
}

/** Zip mínimo (store ou deflate), suficiente para o leitor. */
export function zip(entries: readonly ZipEntry[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    const body = entry.deflate ? deflateRawSync(entry.data) : entry.data;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(entry.deflate ? 8 : 0, 8);
    local.writeUInt32LE(crc32(entry.data), 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(entry.deflate ? 8 : 0, 10);
    central.writeUInt32LE(crc32(entry.data), 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(entry.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, body);
    centrals.push(central, name);
    offset += local.length + name.length + body.length;
  }
  const centralSize = centrals.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}

/** Planilha com as abas dadas. Textos vão para sharedStrings (com um texto rico de exemplo). */
export function makeXlsx(sheets: Readonly<Record<string, FixtureSheet>>): Buffer {
  const strings: string[] = [];
  const stringIndex = (text: string): number => {
    const found = strings.indexOf(text);
    if (found >= 0) return found;
    strings.push(text);
    return strings.length - 1;
  };
  const names = Object.keys(sheets);
  const entries: ZipEntry[] = [];
  names.forEach((sheetName, i) => {
    const byRow = new Map<number, string[]>();
    for (const [ref, value] of Object.entries(sheets[sheetName] ?? {})) {
      const row = Number(/\d+$/.exec(ref)?.[0] ?? '0');
      let xml: string;
      if (value === null) xml = `<c r="${ref}" s="1"/>`;
      else if (typeof value === 'string') {
        xml = `<c r="${ref}" t="s"><v>${String(stringIndex(value))}</v></c>`;
      } else if (typeof value === 'number') xml = `<c r="${ref}"><v>${String(value)}</v></c>`;
      else if (typeof value === 'boolean') {
        xml = `<c r="${ref}" t="b"><v>${value ? '1' : '0'}</v></c>`;
      } else xml = `<c r="${ref}" t="e"><f>XLOOKUP()</f><v>${escapeXml(value.error)}</v></c>`;
      byRow.set(row, [...(byRow.get(row) ?? []), xml]);
    }
    const rows = [...byRow.entries()]
      .sort(([a], [b]) => a - b)
      .map(([row, cells]) => `<row r="${String(row)}">${cells.join('')}</row>`)
      .join('');
    entries.push({
      name: `xl/worksheets/sheet${String(i + 1)}.xml`,
      data: Buffer.from(`<worksheet><sheetData>${rows}</sheetData></worksheet>`),
      deflate: i % 2 === 0,
    });
  });
  const workbook = names
    .map(
      (name, i) =>
        `<sheet name="${escapeXml(name)}" sheetId="${String(i + 1)}" r:id="rId${String(i + 10)}"/>`,
    )
    .join('');
  const rels = names
    .map(
      (_name, i) =>
        `<Relationship Id="rId${String(i + 10)}" Target="worksheets/sheet${String(i + 1)}.xml"/>`,
    )
    .join('');
  const sst = strings.map((text) => `<si><t xml:space="preserve">${escapeXml(text)}</t></si>`);
  return zip([
    {
      name: 'xl/workbook.xml',
      data: Buffer.from(`<workbook><sheets>${workbook}</sheets></workbook>`),
      deflate: true,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data: Buffer.from(`<Relationships>${rels}</Relationships>`),
      deflate: false,
    },
    {
      name: 'xl/sharedStrings.xml',
      data: Buffer.from(`<sst>${sst.join('')}</sst>`),
      deflate: true,
    },
    ...entries,
  ]);
}

// ---------------------------------------------------------------------------------------------
// Planilha sintética no formato da MimooLab. Flor e Cobrinha são os vetores públicos do
// CONTEXTO §7.2; os demais nomes e preços são inventados.

export const FIXTURE_SHEETS: Readonly<Record<string, FixtureSheet>> = {
  '🏡 Dashboard': {},
  '📈 Vendas': {
    A2: 'ID',
    B2: 'Entrada',
    C2: 'Tipo',
    A3: 'V0001',
    B3: 15,
    C3: 'Venda',
  },
  '💰 Financeiro': {
    A1: 'Saídas',
    D1: 'Objetivo',
    E1: 'Observação',
    A2: 'S0001',
    C2: 50,
    D2: 'Retirada Pessoal',
    E2: 'Alimentação',
  },
  '📦 Catálogo': {
    A1: 'ID',
    B1: 'Produto',
    C1: 'Categoria',
    D1: 'Coleção',
    E1: 'Material',
    J1: 'Status',
    K1: '⭐ Nota Mimoo ⭐',
    A2: 'BR001',
    B2: 'Cobra Articulada (Mr. Snek)',
    C2: 'Brinquedos',
    D2: 'Fidget;\nArticulado;',
    E2: 'Multiplos;',
    K2: '⭐⭐⭐',
    A3: 'BR002',
    B3: 'Estrela Teste',
    C3: 'Brinquedos',
    J3: 'Pausado',
    A4: 'DC001',
    B4: 'Castelo Teste Grande Demais Para o Card',
    C4: 'Decoração',
    A5: ' ',
  },
  Estoque: {
    A1: 'Produto',
    B1: 'Qnt.',
    A2: 'Estrela Teste',
    B2: 10,
    A3: 'Natal',
    A4: 'Enfeite Teste',
    B4: 4,
    A5: 'Cobra Teste',
    B5: 3,
    A6: 'Sem Mapa',
    B6: 1,
    A7: 'Placa Teste',
    B7: 0,
  },
  '⚙️Configurações': {
    D1: 'Energia',
    G1: 'Componentes',
    M1: 'Embalagens',
    N1: 'Unidades',
    O1: 'Pacote',
    D2: 'kWh',
    E2: 0.88,
    G2: 'Argola',
    H2: 1.5,
    M2: 'Saquinho Teste',
    N2: 100,
    O2: 39.77,
    D3: 'Consumo A1 (kWh/h)',
    E3: 0.2,
    G3: 'Corrente',
    G4: 'Hora de Trabalho',
    G5: '1h',
    H5: 30,
    A9: 'Filamento',
    B9: 'R$/kg',
    A10: 'PLA Matte Rainbow Lolipop',
    B10: 160.5,
    C10: 'Multifila',
    A11: 'PLA Basic - Azul',
    B11: 80,
    C11: 'MarcaX',
    A12: null,
    A13: 'PLA Basic Azul',
    B13: 90,
    C13: 'MarcaX',
  },
  '💲Precificação': {
    A1: 'Produto',
    B1: 'Custo (R$)',
    C1: 'Margem (%)',
    E1: 'Material',
    F1: 'Peso (g)',
    G1: 'Impressão (h)',
    H1: 'Montagem (min)',
    M1: 'C. Componentes (R$)',
    A2: 'Flor Passador de Linha',
    C2: 200,
    F2: 6.87,
    G2: 1.36,
    H2: 2,
    A3: 'Cobrinha Articulada (Mr. Snek)',
    B3: { error: '#N/A' },
    C3: 200,
    E3: 'PLA Matte Rainbow Lolipop',
    F3: 16.82,
    G3: 1.6,
    H3: 2,
    A4: 'Estrela Teste (G)',
    C4: 100,
    E4: 'PLA Basic Azul - MarcaX',
    F4: 10,
    G4: 1,
    A5: 'Estrela Teste (M)',
    C5: 100,
    E5: 'PLA Basic Azul - MarcaX',
    F5: 5,
    G5: 0.5,
    H5: 1,
    M5: 1.5,
    A6: { error: '#N/A' },
    F6: 12,
    G6: 1,
    A7: 0,
    C7: 200,
    A8: 'Chaveiro Teste',
    E8: 'PLA Inexistente',
    F8: 3,
    G8: 0.2,
    M8: 9.99,
    A9: 'Linha Sem Mapa',
    F9: 1,
    G9: 1,
    A10: 'Placa Teste',
    F10: 1,
    G10: 1,
  },
  Orçamento: { D17: 'PIX: teste@example.com' },
};
