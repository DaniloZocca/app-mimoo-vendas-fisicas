// Exportar CSV e backup (passo 1.11, CONTEXTO §7.7; D-33). O CSV de vendas segue a aba "📈 Vendas"
// da planilha (formato no domínio exportCsv) e vai junto com o CSV por item; vendas estornadas ficam
// de fora dos dois (a planilha mostra o dinheiro que entrou; o backup guarda tudo). O backup copia
// todas as tabelas + a versão do banco, sem `owner_pin_hash` (pedido do dono), e só depois de
// gravado o arquivo marca `sync_state.last_backup_at`. Datas no fuso do aparelho (D-29).
import {
  exportStamp,
  itemsCsvRows,
  salesCsvRows,
  toCsv,
  type ExportItem,
  type ExportPayment,
  type ExportSale,
} from '@/domain/exportCsv';
import { localDayRange, localParts, type LocalParts } from '@/domain/localTime';
import { cents, micro } from '@/domain/money';
import { isPixToCheck } from '@/domain/saleVoid';
import type { Clock } from '../ports/Clock';
import type { Db, SqlRow } from '../ports/Db';
import type { ExportRepo, ExportScope } from '../ports/ExportRepo';
import type { FileExport, SaveOutcome } from '../ports/FileExport';

export interface ExportDeps {
  readonly db: Db;
  readonly clock: Clock;
  readonly exports: ExportRepo;
  readonly files: FileExport;
  /** Letra deste aparelho (vai no nome dos arquivos). */
  readonly deviceLetter: string;
}

/** Origem das vendas sem feira (Cliente/Origem do CSV). */
export const ATELIE_ORIGIN = 'Ateliê';
export const CSV_MIME = 'text/csv';
export const BACKUP_MIME = 'application/json';
/** Versão do formato do arquivo de backup (muda se a estrutura do JSON mudar). */
export const BACKUP_FORMAT = 1;
/** Configurações que não saem do aparelho no backup (o token do sync também não, D-39). */
const PRIVATE_SETTINGS: readonly string[] = ['owner_pin_hash', 'sync_token'];

export type ExportCsvResult =
  | {
      readonly ok: true;
      readonly saleCount: number;
      readonly fileNames: readonly string[];
      readonly outcome: SaveOutcome;
    }
  | { readonly ok: false; readonly error: 'no_sales' };

export interface BackupResult {
  readonly fileName: string;
  readonly outcome: SaveOutcome;
}

export interface BackupStatus {
  /** Último backup no fuso do aparelho, ou `null` = nunca. */
  readonly last: (LocalParts & { readonly today: boolean }) | null;
}

function local(deps: ExportDeps, iso: string): LocalParts {
  return localParts(iso, deps.clock.offsetMinutesAt(iso));
}

function nowStamp(deps: ExportDeps): string {
  return exportStamp(deps.deviceLetter, local(deps, deps.clock.nowIso()));
}

/** CSV de vendas + CSV por item de uma feira (`scope` = id) ou de todas (`null`). */
export async function exportSalesCsv(
  deps: ExportDeps,
  cmd: { readonly scope: ExportScope; readonly share: boolean },
): Promise<ExportCsvResult> {
  // Uma transação só para ler: os três SELECTs veem o mesmo banco.
  const { sales, items, payments } = await deps.db.transaction(async (tx) => ({
    sales: await deps.exports.listSales(tx, cmd.scope),
    items: await deps.exports.listItems(tx, cmd.scope),
    payments: await deps.exports.listPayments(tx, cmd.scope),
  }));
  if (sales.length === 0) return { ok: false, error: 'no_sales' };

  const paymentsBySale = new Map<string, ExportPayment[]>();
  for (const p of payments) {
    const list = paymentsBySale.get(p.sale_id) ?? [];
    list.push({
      method: p.method,
      cardType: p.card_type,
      amountCents: cents(p.amount_cents),
      bankAccount: p.bank_account,
      installments: p.installments,
      toCheck: isPixToCheck(
        { method: p.method, status: p.status, confirmed: p.confirmed !== 0 },
        false,
      ),
    });
    paymentsBySale.set(p.sale_id, list);
  }
  const itemsBySale = new Map<string, typeof items>();
  for (const item of items) {
    itemsBySale.set(item.sale_id, [...(itemsBySale.get(item.sale_id) ?? []), item]);
  }

  const exportSales: ExportSale[] = [];
  const exportItems: ExportItem[] = [];
  for (const sale of sales) {
    const when = local(deps, sale.created_at);
    const origin = sale.event_name ?? ATELIE_ORIGIN;
    const saleItems = itemsBySale.get(sale.id) ?? [];
    exportSales.push({
      shortCode: sale.short_code,
      date: when.date,
      origin,
      products: saleItems.map((i) => i.product_name),
      units: saleItems.reduce((sum, i) => sum + i.qty, 0),
      totalCents: cents(sale.total_cents),
      payments: paymentsBySale.get(sale.id) ?? [],
    });
    for (const item of saleItems) {
      exportItems.push({
        shortCode: sale.short_code,
        date: when.date,
        time: when.time,
        origin,
        productCode: item.product_code,
        productName: item.product_name,
        sku: item.sku,
        color: item.color_label,
        size: item.size,
        qty: item.qty,
        unitPriceCents: cents(item.unit_price_cents_snapshot),
        discountCents: cents(item.discount_cents),
        unitCostMicro: micro(item.unit_cost_micro_snapshot),
        kit: item.bundle_id !== null,
      });
    }
  }

  const stamp = nowStamp(deps);
  const files = [
    {
      name: `mimoo-vendas-${stamp}.csv`,
      mimeType: CSV_MIME,
      content: toCsv(salesCsvRows(exportSales)),
    },
    {
      name: `mimoo-itens-${stamp}.csv`,
      mimeType: CSV_MIME,
      content: toCsv(itemsCsvRows(exportItems)),
    },
  ];
  const outcome = await deps.files.save(files, { share: cmd.share });
  return { ok: true, saleCount: sales.length, fileNames: files.map((f) => f.name), outcome };
}

/** Conteúdo do backup: todas as tabelas (menos as configurações privadas) + a versão do banco. */
export async function buildBackup(deps: ExportDeps): Promise<string> {
  const exportedAt = deps.clock.nowIso();
  const { schemaVersion, tables } = await deps.db.transaction(async (tx) => {
    const dump: Record<string, SqlRow[]> = {};
    for (const table of await deps.exports.listTables(tx)) {
      const rows = await deps.exports.dumpTable(tx, table);
      dump[table] =
        table === 'settings'
          ? rows.filter((row) => !PRIVATE_SETTINGS.includes(String(row.key)))
          : rows;
    }
    return { schemaVersion: await deps.exports.schemaVersion(tx), tables: dump };
  });
  return JSON.stringify({
    app: 'Mimoo PDV',
    format: BACKUP_FORMAT,
    schemaVersion,
    exportedAt,
    deviceLetter: deps.deviceLetter,
    tables,
  });
}

/**
 * Backup JSON: grava o arquivo (e compartilha, se pedido) e só então marca o último backup. Ao
 * fechar a feira roda com `share: false` (pedido do dono), também no modo Banca.
 */
export async function backupNow(
  deps: ExportDeps,
  cmd: { readonly share: boolean },
): Promise<BackupResult> {
  const content = await buildBackup(deps);
  const fileName = `mimoo-backup-${nowStamp(deps)}.json`;
  const outcome = await deps.files.save([{ name: fileName, mimeType: BACKUP_MIME, content }], {
    share: cmd.share,
  });
  await deps.exports.setLastBackupAt(deps.db, deps.clock.nowIso());
  return { fileName, outcome };
}

export async function loadBackupStatus(deps: ExportDeps): Promise<BackupStatus> {
  const at = await deps.exports.lastBackupAt(deps.db);
  if (at === null) return { last: null };
  const now = deps.clock.nowIso();
  const today = localDayRange(now, deps.clock.offsetMinutesAt(now)).date;
  const when = local(deps, at);
  return { last: { ...when, today: when.date === today } };
}
