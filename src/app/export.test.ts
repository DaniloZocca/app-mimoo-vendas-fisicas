// Exportar CSV e backup (passo 1.11, D-33) de ponta a ponta: composition root, repositório e banco
// de verdade nos três adaptadores do Db; arquivos num dublê em memória. Catálogo =
// data/seed-exemplo.json (fictício). Relógio em São Paulo (−180): data e hora do CSV são locais.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RegisterSaleCommand } from '@/application/sales/registerSale';
import { ManualClock, MemoryFileExport, SequentialIdGen } from '@/application/testing/fakes';
import { migrations } from '@/infra/db/migrations';
import { adapters } from '@/infra/db/testing/adapters';
import { createServices, type AppServices } from './services';

const SP = -180;
/** 05/12 às 09:00 em São Paulo. */
const T0 = '2026-12-05T12:00:00.000Z';
const HOUR = 3_600_000;
const EXAMPLE: unknown = JSON.parse(
  readFileSync(new URL('../../data/seed-exemplo.json', import.meta.url), 'utf8'),
);

const SALES_HEADER =
  'ID;Data;Entrada;Tipo;Cliente/Origem;Produto;Unidades;Forma de Pgmt.;Banco;Obs.\r\n';

describe.each(adapters)('exportar: $name', ({ open }) => {
  let services: AppServices;
  let clock: ManualClock;
  let files: MemoryFileExport;
  let ids: Record<string, string>;

  function sku(name: string): string {
    const id = ids[name];
    if (id === undefined) throw new Error(`SKU ${name} não está no seed`);
    return id;
  }

  async function sell(cmd: RegisterSaleCommand) {
    const result = await services.registerSale(cmd);
    if (!result.ok) throw new Error(`venda recusada: ${result.error}`);
    return result.sale;
  }

  function savedText(index: number, file: number): string {
    const content = files.saved[index]?.files[file]?.content;
    if (content === undefined) throw new Error('arquivo não gravado');
    return content;
  }

  beforeEach(async () => {
    clock = new ManualClock(T0, SP);
    files = new MemoryFileExport();
    services = await createServices(await open(), { clock, idGen: new SequentialIdGen(), files });
    expect(await services.importSeed(EXAMPLE)).toMatchObject({ ok: true });
    clock.advance(60_000);
    const rows = await services.db.query<{ sku: string; id: string }>(
      'SELECT sku, id FROM variants',
    );
    ids = Object.fromEntries(rows.map((r) => [r.sku, r.id]));
  });

  afterEach(async () => {
    await services.close();
  });

  it('sem vendas: avisa e não grava arquivo', async () => {
    expect(await services.exportSalesCsv(null, true)).toEqual({ ok: false, error: 'no_sales' });
    expect(files.saved).toEqual([]);
  });

  it('CSV de vendas no formato da planilha e CSV por item; estornada fica de fora', async () => {
    // V-A-0001 no Ateliê às 09:01, dinheiro com troco (Entrada = valor da venda, não o recebido).
    await sell({
      items: [
        { kind: 'variant', variantId: sku('BR001-P-SILKTRI'), qty: 2 },
        { kind: 'variant', variantId: sku('CH001'), qty: 1 },
      ],
      discountCents: 500,
      payments: [{ method: 'cash', amountCents: 6000, receivedCents: 10000 }],
    });
    // V-A-0002 estornada: não entra.
    clock.advance(60_000);
    const voided = await sell({
      items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }],
      payments: [{ method: 'cash', amountCents: 500 }],
    });
    expect(await services.voidSale({ saleId: voided.saleId, reason: 'Cliente desistiu' })).toEqual(
      expect.objectContaining({ ok: true }),
    );
    // Feira aberta; V-A-0003 às 22:30 de 05/12 (01:30 UTC do dia 06) dividida em 3 formas.
    const fair = await services.openFair({
      name: 'Food Truck Paineiras',
      venue: '',
      city: '',
      startsOn: '2026-12-05',
      endsOn: '2026-12-06',
      boothCostCents: 0,
      travelCostCents: 0,
      cashFundCents: 0,
      take: [
        { variantId: sku('BR001-G-SILKTRI'), qty: 2 },
        { variantId: sku('BR002-ROSA'), qty: 2 },
      ],
    });
    if (!fair.ok) throw new Error('feira recusada');
    clock.advance(13 * HOUR + 28 * 60_000);
    await sell({
      eventId: fair.eventId,
      items: [
        { kind: 'variant', variantId: sku('BR001-G-SILKTRI'), qty: 1 },
        { kind: 'variant', variantId: sku('BR002-ROSA'), qty: 2 },
      ],
      payments: [
        { method: 'cash', amountCents: 2000 },
        { method: 'pix_static', amountCents: 3000, bankAccount: 'Nubank PJ' },
        {
          method: 'card_machine',
          cardType: 'credit',
          installments: 3,
          amountCents: 3500,
          bankAccount: 'Itaú PF',
        },
      ],
    });
    clock.advance(2 * 60_000);

    const result = await services.exportSalesCsv(null, true);
    expect(result).toEqual({
      ok: true,
      saleCount: 2,
      fileNames: ['mimoo-vendas-A-2026-12-05-2232.csv', 'mimoo-itens-A-2026-12-05-2232.csv'],
      outcome: { where: 'documents', shared: true },
    });
    expect(files.saved[0]?.share).toBe(true);
    expect(files.saved[0]?.files.map((f) => f.mimeType)).toEqual(['text/csv', 'text/csv']);
    expect(savedText(0, 0)).toBe(
      '﻿' +
        SALES_HEADER +
        'V-A-0001;05/12/2026;60,00;Venda;Ateliê;Polvo Articulado (exemplo) + Chaveiro Vaquinha (exemplo);3;Dinheiro;;\r\n' +
        'V-A-0003/1;05/12/2026;20,00;Venda;Food Truck Paineiras;Polvo Articulado (exemplo) + Cobrinha Articulada (exemplo);3;Dinheiro;;\r\n' +
        'V-A-0003/2;05/12/2026;30,00;Venda;Food Truck Paineiras;-;-;PIX;Nubank PJ;Pix a conferir\r\n' +
        'V-A-0003/3;05/12/2026;35,00;Venda;Food Truck Paineiras;-;-;Crédito;Itaú PF;3x\r\n',
    );
    const items = savedText(0, 1).split('\r\n');
    expect(items[0]).toBe(
      '﻿Venda;Data;Hora;Cliente/Origem;Código;Produto;SKU;Cor;Tamanho;Unidades;' +
        'Preço unit.;Desconto;Total;Custo unit.;Custo total;Kit',
    );
    // Custo do snapshot: 6.364.000 micro = R$ 6,364 → 6,36; × 2 = 12.728.000 → 12,73.
    expect(items[1]).toBe(
      'V-A-0001;05/12/2026;09:01;Ateliê;BR001;Polvo Articulado (exemplo);BR001-P-SILKTRI;' +
        'Silk Tricolor;P;2;25,00;0,00;50,00;6,36;12,73;',
    );
    expect(items[2]).toMatch(/^V-A-0001;05\/12\/2026;09:01;Ateliê;CH001;.*;CH001;Branco;;1;15,00;/);
    expect(items[3]).toMatch(/^V-A-0003;05\/12\/2026;22:30;Food Truck Paineiras;BR001;/);
    expect(items[4]).toMatch(/^V-A-0003;.*;BR002-ROSA;Rosa;;2;20,00;0,00;40,00;/);
    expect(items).toHaveLength(6);
    expect(items[5]).toBe('');
  });

  it('escopo da feira: só as vendas dela; Pix conferido sai sem aviso', async () => {
    await sell({
      items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }],
      payments: [{ method: 'cash', amountCents: 500 }],
    });
    const fair = await services.openFair({
      name: 'AnimeCon',
      venue: '',
      city: '',
      startsOn: '2026-12-05',
      endsOn: '2026-12-05',
      boothCostCents: 0,
      travelCostCents: 0,
      cashFundCents: 0,
      take: [{ variantId: sku('BR002-ROSA'), qty: 1 }],
    });
    if (!fair.ok) throw new Error('feira recusada');
    const sale = await sell({
      eventId: fair.eventId,
      items: [{ kind: 'variant', variantId: sku('BR002-ROSA'), qty: 1 }],
      payments: [{ method: 'pix_static', amountCents: 2000, bankAccount: 'Nubank PJ' }],
    });
    const pix = await services.db.query<{ id: string }>(
      'SELECT id FROM payments WHERE sale_id = ?',
      [sale.saleId],
    );
    expect(await services.confirmPix(pix[0]?.id ?? '')).toMatchObject({ ok: true });

    expect(await services.exportSalesCsv(fair.eventId, false)).toMatchObject({
      ok: true,
      saleCount: 1,
      outcome: { shared: false },
    });
    expect(savedText(0, 0)).toBe(
      '﻿' +
        SALES_HEADER +
        'V-A-0002;05/12/2026;20,00;Venda;AnimeCon;Cobrinha Articulada (exemplo);1;PIX;Nubank PJ;\r\n',
    );
  });

  it('backup: todas as tabelas + versão, sem owner_pin_hash; marca o último backup', async () => {
    await sell({
      items: [{ kind: 'variant', variantId: sku('MS001'), qty: 1 }],
      payments: [{ method: 'cash', amountCents: 500 }],
    });
    await services.settings.set(services.db, 'owner_pin_hash', 'segredo');
    expect(await services.loadBackupStatus()).toEqual({ last: null });

    clock.advance(HOUR);
    const result = await services.backupNow(true);
    expect(result).toEqual({
      fileName: 'mimoo-backup-A-2026-12-05-1001.json',
      outcome: { where: 'documents', shared: true },
    });
    expect(files.saved[0]?.files[0]?.mimeType).toBe('application/json');
    const backup = JSON.parse(savedText(0, 0)) as {
      app: string;
      format: number;
      schemaVersion: number;
      exportedAt: string;
      deviceLetter: string;
      tables: Record<string, Record<string, unknown>[]>;
    };
    expect(backup).toMatchObject({
      app: 'Mimoo PDV',
      format: 1,
      schemaVersion: migrations.length,
      exportedAt: '2026-12-05T13:01:00.000Z',
      deviceLetter: 'A',
    });
    const tableNames = (
      await services.db.query<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' ORDER BY name",
      )
    ).map((r) => r.name);
    expect(Object.keys(backup.tables)).toEqual(tableNames);
    expect(tableNames).toEqual(expect.arrayContaining(['sales', 'outbox', 'schema_version']));
    expect(backup.tables.sales).toEqual(await services.db.query('SELECT * FROM sales'));
    expect(backup.tables.settings?.map((r) => r.key)).not.toContain('owner_pin_hash');
    expect(backup.tables.settings?.map((r) => r.key)).toContain('device_id');

    expect(await services.db.query('SELECT last_backup_at FROM sync_state WHERE id = 1')).toEqual([
      { last_backup_at: '2026-12-05T13:01:00.000Z' },
    ]);
    expect(await services.loadBackupStatus()).toEqual({
      last: { date: '2026-12-05', time: '10:01', today: true },
    });
    clock.advance(24 * HOUR);
    expect(await services.loadBackupStatus()).toEqual({
      last: { date: '2026-12-05', time: '10:01', today: false },
    });
  });

  it('backup ao fechar a feira grava sem compartilhar', async () => {
    expect(await services.backupNow(false)).toMatchObject({ outcome: { shared: false } });
    expect(files.saved[0]?.share).toBe(false);
  });

  it('se o arquivo não for gravado, o último backup não muda', async () => {
    files.failWith = new Error('disco cheio');
    await expect(services.backupNow(true)).rejects.toThrow('disco cheio');
    expect(await services.loadBackupStatus()).toEqual({ last: null });
  });
});
