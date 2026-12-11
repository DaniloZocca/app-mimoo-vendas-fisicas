// Sync com o site (passo 2.3, D-39) de ponta a ponta: composition root, migration v4, outbox de
// verdade e um servidor falso que segue o contrato (docs/api/pos-sync.yaml), nos três adaptadores do
// Db. Catálogo = data/seed-exemplo.json (fictício).
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SyncOutcome } from '@/application/sync/syncNow';
import {
  FAKE_PAIRING_CODE,
  FAKE_TOKEN,
  FakeSyncServer,
} from '@/application/testing/fakeSyncServer';
import {
  ManualClock,
  ManualTimer,
  MemoryFileExport,
  SequentialIdGen,
} from '@/application/testing/fakes';
import { adapters } from '@/infra/db/testing/adapters';
import { createServices, type AppServices } from './services';

const T0 = '2026-12-12T15:00:00.000Z';
const EXAMPLE: unknown = JSON.parse(
  readFileSync(new URL('../../data/seed-exemplo.json', import.meta.url), 'utf8'),
);

/** Promessa que o teste solta quando quiser (para segurar o servidor no meio do sync). */
function gate(): { readonly promise: Promise<void>; readonly open: () => void } {
  let open = (): void => undefined;
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open };
}

describe.each(adapters)('sync: $name', ({ open }) => {
  let services: AppServices;
  let server: FakeSyncServer;
  let clock: ManualClock;
  let timer: ManualTimer;
  let files: MemoryFileExport;

  async function count(sql: string, params: (string | number)[] = []): Promise<number> {
    const rows = await services.db.query<{ n: number }>(sql, params);
    return rows[0]?.n ?? 0;
  }

  const pending = () =>
    count('SELECT count(*) AS n FROM outbox WHERE sent_at IS NULL AND rejected_at IS NULL');

  async function variantId(sku: string): Promise<string> {
    const rows = await services.db.query<{ id: string }>('SELECT id FROM variants WHERE sku = ?', [
      sku,
    ]);
    const id = rows[0]?.id;
    if (id === undefined) throw new Error(`sem SKU ${sku}`);
    return id;
  }

  async function sell(): Promise<string> {
    const result = await services.registerSale({
      items: [{ kind: 'variant', variantId: await variantId('MS001'), qty: 1 }],
      payments: [{ method: 'cash', amountCents: 500 }],
    });
    if (!result.ok) throw new Error(`venda recusada: ${result.error}`);
    return result.sale.saleId;
  }

  async function filamentId(): Promise<string> {
    const rows = await services.db.query<{ id: string }>('SELECT id FROM filaments ORDER BY id');
    const id = rows[0]?.id;
    if (id === undefined) throw new Error('sem filamento');
    return id;
  }

  async function localPrice(id: string): Promise<number> {
    return count('SELECT price_per_kg_cents AS n FROM filaments WHERE id = ?', [id]);
  }

  async function pair(): Promise<void> {
    expect(await services.pairDevice(FAKE_PAIRING_CODE)).toEqual({ ok: true });
    // Conectar já dispara um sync completo: espera terminar antes de cada teste.
    await expect.poll(() => server.requests.some((r) => r.path === '/sync/pull')).toBe(true);
    await expect.poll(() => services.syncRunner.getState().running).toBe(false);
    server.requests.length = 0;
  }

  function expectOk(outcome: SyncOutcome): asserts outcome is Extract<SyncOutcome, { ok: true }> {
    expect(outcome).toMatchObject({ ok: true });
  }

  beforeEach(async () => {
    clock = new ManualClock(T0, -180);
    server = new FakeSyncServer();
    timer = new ManualTimer();
    files = new MemoryFileExport();
    services = await createServices(await open(), {
      clock,
      idGen: new SequentialIdGen(),
      transport: server,
      timer,
      appVersion: '0.2.0',
      files,
    });
    expect(await services.importSeed(EXAMPLE)).toMatchObject({ ok: true });
    clock.advance(60_000);
  });

  afterEach(async () => {
    await services.close();
  });

  describe('pareamento', () => {
    it('sem conectar, o sync não chama o site', async () => {
      expect(await services.syncNow('full')).toEqual({
        ok: false,
        kind: 'full',
        error: 'not_paired',
        transient: false,
        code: null,
      });
      expect(server.requests).toEqual([]);
      expect(timer.delays()).toEqual([]);
    });

    it('aceita o texto do QR, manda a linha do aparelho e guarda o token', async () => {
      const text = JSON.stringify({
        v: 1,
        api: 'https://api.mimoolab.com.br/api/pos',
        code: FAKE_PAIRING_CODE,
      });
      expect(await services.pairDevice(text)).toEqual({ ok: true });
      expect(server.requests[0]).toMatchObject({
        method: 'POST',
        path: '/devices/pair',
        body: {
          code: FAKE_PAIRING_CODE,
          device: { id: services.device.id, letter: 'A', role: 'owner', last_sale_seq: 0 },
        },
      });
      expect(await services.settings.get(services.db, 'sync_token')).toBe(FAKE_TOKEN);
      expect(await services.loadSyncStatus()).toMatchObject({ paired: true, authError: null });
    });

    it('ignora o campo "api" de outro domínio: o pedido vai só com o caminho (endereço do build)', async () => {
      const text = JSON.stringify({
        v: 1,
        api: 'https://golpe.example/api/pos',
        code: FAKE_PAIRING_CODE,
      });
      expect(await services.pairDevice(text)).toEqual({ ok: true });
      expect(server.requests.filter((r) => r.path === '/devices/pair')).toHaveLength(1);
      expect(JSON.stringify(server.requests)).not.toContain('golpe.example');
    });

    it('recusa texto que não é QR nem código, e código errado', async () => {
      expect(await services.pairDevice('oi')).toEqual({ ok: false, error: 'invalid_text' });
      expect(await services.pairDevice('{"v":2,"code":"hT3k0bq9M1x2Yw7ZpQe4Rg"}')).toEqual({
        ok: false,
        error: 'invalid_text',
      });
      expect(server.requests).toEqual([]);
      expect(await services.pairDevice('xxxxxxxxxxxxxxxxxxxxxx')).toEqual({
        ok: false,
        error: 'code_invalid',
      });
      server.offline = true;
      expect(await services.pairDevice(FAKE_PAIRING_CODE)).toEqual({ ok: false, error: 'network' });
      expect(await services.settings.get(services.db, 'sync_token')).toBeNull();
    });

    it('o token nunca vai para o backup JSON', async () => {
      await pair();
      await services.backupNow(false);
      const content = files.saved[0]?.files[0]?.content ?? '';
      expect(content).not.toContain(FAKE_TOKEN);
      expect(content).not.toContain('sync_token');
    });
  });

  describe('push', () => {
    beforeEach(pair);

    it('manda o outbox com os cabeçalhos, marca enviado e não manda de novo', async () => {
      await sell();
      const before = await pending();
      const processed = server.processed.size;
      expect(before).toBeGreaterThan(0);
      const outcome = await services.syncNow('push');
      expectOk(outcome);
      expect(outcome).toMatchObject({ kind: 'push', sent: before, rejected: 0, pulled: 0 });
      expect(await pending()).toBe(0);
      expect(server.processed.size).toBe(processed + before);
      const push = server.requests.find((r) => r.path === '/sync/push');
      expect(push?.headers).toEqual({
        Authorization: `Bearer ${FAKE_TOKEN}`,
        'X-Device-Id': services.device.id,
        'X-App-Version': '0.2.0',
        'X-Schema-Version': '4',
      });
      // Só push: nada de pull.
      expect(server.requests.some((r) => r.path === '/sync/pull')).toBe(false);

      server.requests.length = 0;
      expectOk(await services.syncNow('push'));
      expect(server.requests).toEqual([]);
    });

    it('push repetido não duplica: o site responde "duplicates" e o app marca enviado', async () => {
      await sell();
      await services.syncNow('push');
      const processed = server.processed.size;
      // Simula a resposta perdida: o app esquece que enviou.
      await services.db.execute('UPDATE outbox SET sent_at = NULL');
      const outcome = await services.syncNow('push');
      expectOk(outcome);
      expect(outcome.sent).toBe(processed);
      expect(server.processed.size).toBe(processed);
      expect(await pending()).toBe(0);
    });

    it('413 divide o lote ao meio e manda tudo', async () => {
      await sell();
      await sell();
      const before = await pending();
      server.forced.set('/sync/push', {
        status: 413,
        data: { code: 'payload_too_large', message: '' },
      });
      const outcome = await services.syncNow('push');
      expectOk(outcome);
      expect(outcome.sent).toBe(before);
      expect(server.requests.filter((r) => r.path === '/sync/push').length).toBeGreaterThanOrEqual(
        3,
      );
    });

    it('operação sozinha que passa do limite é recusada no app (payload_too_large)', async () => {
      await services.syncNow('push');
      await sell();
      // A venda gera várias operações; deixa só uma pendente.
      const ops = await services.db.query<{ id: string }>(
        'SELECT id FROM outbox WHERE sent_at IS NULL ORDER BY id',
      );
      for (const op of ops.slice(1)) {
        await services.db.execute('UPDATE outbox SET sent_at = ? WHERE id = ?', [T0, op.id]);
      }
      server.forced.set('/sync/push', {
        status: 413,
        data: { code: 'payload_too_large', message: '' },
      });
      const outcome = await services.syncNow('push');
      expectOk(outcome);
      expect(outcome.rejected).toBe(1);
      expect((await services.loadSyncStatus()).problems).toMatchObject([
        { reason: 'payload_too_large', final: true },
      ]);
    });

    it('recusa retentável continua pendente; com mais de 10 tentativas aparece nas recusas', async () => {
      await services.syncNow('push');
      const saleId = await sell();
      server.refuse = (op) =>
        op.entity_id === saleId ? { reason: 'missing_reference', retryable: true } : null;
      for (let i = 0; i < 10; i += 1) expectOk(await services.syncNow('push'));
      expect((await services.loadSyncStatus()).problems).toEqual([]);
      expectOk(await services.syncNow('push'));
      const status = await services.loadSyncStatus();
      expect(status.problems).toMatchObject([
        {
          entity: 'sales',
          entityId: saleId,
          reason: 'missing_reference',
          attempts: 11,
          final: false,
        },
      ]);
      expect(status.pending).toBe(1);
      // Continua sendo tentada: quando o site aceita, some da lista.
      server.refuse = () => null;
      expectOk(await services.syncNow('push'));
      expect(await services.loadSyncStatus()).toMatchObject({ pending: 0, problems: [] });
    });

    it('sem rede: erro passageiro, nada marcado e o pull não roda', async () => {
      await sell();
      server.offline = true;
      const before = await pending();
      expect(await services.syncNow('full')).toEqual({
        ok: false,
        kind: 'full',
        error: 'network',
        transient: true,
        code: null,
      });
      expect(await pending()).toBe(before);
      expect(server.requests.map((r) => r.path)).toEqual(['/sync/push']);
      // Backoff: próxima tentativa em 5 s.
      expect(timer.delays()).toEqual([5_000]);
      server.offline = false;
      timer.fire();
      await expect.poll(() => pending()).toBe(0);
    });

    it('aparelho bloqueado (401): para o sync automático até conectar de novo', async () => {
      await sell();
      server.revoked = true;
      expect(await services.syncNow('push')).toMatchObject({
        ok: false,
        error: 'unauthorized',
        transient: false,
        code: 'device_revoked',
      });
      expect(timer.delays()).toEqual([]);
      expect(await services.loadSyncStatus()).toMatchObject({ authError: 'device_revoked' });
      server.requests.length = 0;
      await services.autoSync('full');
      expect(server.requests).toEqual([]);
      // Conectar de novo desbloqueia.
      await pair();
      expectOk(await services.syncNow('full'));
      expect(await services.loadSyncStatus()).toMatchObject({ authError: null, pending: 0 });
    });
  });

  describe('pull', () => {
    beforeEach(pair);

    it('traz o preço alterado no painel e guarda a versão (base do próximo update)', async () => {
      expectOk(await services.syncNow('full'));
      const id = await filamentId();
      const at = server.panelWrite('filaments', { id, price_per_kg_cents: 20000 });
      const outcome = await services.syncNow('full');
      expectOk(outcome);
      expect(await localPrice(id)).toBe(20000);
      expect(
        await services.db.query(
          'SELECT server_updated_at FROM sync_versions WHERE entity = ? AND entity_id = ?',
          ['filaments', id],
        ),
      ).toEqual([{ server_updated_at: at }]);
      // A edição seguinte leva essa versão como base e é aceita.
      await services.setFilamentPrice({ filamentId: id, pricePerKgCents: 13000 });
      expect(
        await services.db.query(
          "SELECT base_server_updated_at FROM outbox WHERE entity = 'filaments' AND sent_at IS NULL",
        ),
      ).toEqual([{ base_server_updated_at: at }]);
      expectOk(await services.syncNow('full'));
      expect(server.rowOf('filaments', id)).toMatchObject({ price_per_kg_cents: 13000 });
      expect(await localPrice(id)).toBe(13000);
    });

    it('conflito: edição com base antiga é recusada de vez e vale a versão do servidor', async () => {
      expectOk(await services.syncNow('full'));
      const id = await filamentId();
      await services.setFilamentPrice({ filamentId: id, pricePerKgCents: 13000 });
      server.panelWrite('filaments', { id, price_per_kg_cents: 20000 });
      const outcome = await services.syncNow('full');
      expectOk(outcome);
      expect(outcome.rejected).toBe(1);
      expect(await localPrice(id)).toBe(20000);
      expect((await services.loadSyncStatus()).problems).toMatchObject([
        { entity: 'filaments', entityId: id, op: 'update', reason: 'conflict', final: true },
      ]);
      // Recusa definitiva não volta a ser enviada.
      server.requests.length = 0;
      expectOk(await services.syncNow('push'));
      expect(server.requests).toEqual([]);
    });

    it('não sobrescreve cadastro com operação pendente; o conflito no push aplica a versão adiada', async () => {
      expectOk(await services.syncNow('full'));
      const id = await filamentId();
      await services.setFilamentPrice({ filamentId: id, pricePerKgCents: 13000 });
      server.panelWrite('filaments', { id, price_per_kg_cents: 20000 });
      // O push desta edição falha (retentável) e o pull traz a versão do painel: fica adiada.
      server.refuse = (op) =>
        op.entity_id === id ? { reason: 'missing_reference', retryable: true } : null;
      expectOk(await services.syncNow('full'));
      expect(await localPrice(id)).toBe(13000);
      expect(await count('SELECT count(*) AS n FROM sync_deferred')).toBe(1);
      // Próximo push: conflict → vale a do servidor.
      server.refuse = () => null;
      expectOk(await services.syncNow('push'));
      expect(await localPrice(id)).toBe(20000);
      expect(await count('SELECT count(*) AS n FROM sync_deferred')).toBe(0);
    });

    it('não sobrescreve cadastro com operação pendente; push aceito descarta a versão adiada', async () => {
      expectOk(await services.syncNow('full'));
      const id = await filamentId();
      await services.setFilamentPrice({ filamentId: id, pricePerKgCents: 13000 });
      await services.setFilamentPrice({ filamentId: id, pricePerKgCents: 14000 });
      const [first, second] = await services.db.query<{ id: string }>(
        "SELECT id FROM outbox WHERE entity = 'filaments' AND sent_at IS NULL ORDER BY id",
      );
      // A primeira é aceita, a segunda falha: o pull traz a versão com a primeira (13000).
      server.refuse = (op) =>
        op.op_id === second?.id ? { reason: 'missing_reference', retryable: true } : null;
      expectOk(await services.syncNow('full'));
      expect(first).toBeDefined();
      expect(await localPrice(id)).toBe(14000);
      expect(await count('SELECT count(*) AS n FROM sync_deferred')).toBe(1);
      server.refuse = () => null;
      expectOk(await services.syncNow('full'));
      expect(await count('SELECT count(*) AS n FROM sync_deferred')).toBe(0);
      expect(await localPrice(id)).toBe(14000);
      expect(server.rowOf('filaments', id)).toMatchObject({ price_per_kg_cents: 14000 });
    });

    it('filho antes do pai, em várias páginas: aplica tudo numa transação e salva o checkpoint', async () => {
      expectOk(await services.syncNow('full'));
      const materialId = '01JEPDV0MA0000000000000001';
      const productId = '01JEPDV0PR0000000000000001';
      const variant = '01JEPDV0VA0000000000000001';
      const meta = {
        device_id: 'PAINEL',
        created_at: T0,
        updated_at: T0,
        deleted_at: null,
      };
      server.panelWrite('materials', { id: materialId, name: 'Resina', ...meta });
      server.panelWrite('products', {
        id: productId,
        code: 'PN001',
        name: 'Peça do painel',
        short_name: 'Painel',
        category: 'Outros',
        tags: ['novo'],
        status: 'active',
        ...meta,
      });
      server.panelWrite('variants', {
        id: variant,
        product_id: productId,
        sku: 'PN001',
        swatch: [],
        active: true,
        ...meta,
      });
      // O pai muda depois: no pull ele vem depois do filho.
      server.panelWrite('products', { id: productId, name: 'Peça do painel 2' });
      server.pageSize = 1;
      const outcome = await services.syncNow('full');
      expectOk(outcome);
      expect(outcome.pulled).toBe(3);
      expect(
        await services.db.query('SELECT name, tags FROM products WHERE id = ?', [productId]),
      ).toEqual([{ name: 'Peça do painel 2', tags: '["novo"]' }]);
      expect(
        await services.db.query('SELECT product_id, active FROM variants WHERE id = ?', [variant]),
      ).toEqual([{ product_id: productId, active: 1 }]);
      expect(await services.db.query('PRAGMA foreign_key_check')).toEqual([]);
      const checkpoint = await services.db.query<{ checkpoint: string }>(
        'SELECT checkpoint FROM sync_state',
      );
      expect(checkpoint[0]?.checkpoint).toBe(`cp-${String(server.feed.length)}`);
      // Nada novo: o pull seguinte não traz nada.
      server.pageSize = null;
      const again = await services.syncNow('full');
      expectOk(again);
      expect(again.pulled).toBe(0);
    });

    it('apagado no painel vira deleted_at; evento de outro aparelho entra uma vez só', async () => {
      expectOk(await services.syncNow('full'));
      const id = await filamentId();
      server.panelDelete('filaments', id);
      const other = '01JEPDV0DV0000000000000002';
      server.otherDeviceEvent(
        'cash_entries',
        {
          id: '01JEPDV0CE0000000000000001',
          device_id: other,
          type: 'withdrawal',
          amount_cents: -500,
          bank_account: null,
          note: null,
          created_at: T0,
        },
        other,
      );
      expectOk(await services.syncNow('full'));
      expect(
        await count('SELECT count(*) AS n FROM filaments WHERE id = ? AND deleted_at IS NOT NULL', [
          id,
        ]),
      ).toBe(1);
      expect(await count("SELECT count(*) AS n FROM cash_entries WHERE type = 'withdrawal'")).toBe(
        1,
      );
      // Checkpoint desconhecido: recomeça do zero sem duplicar nada.
      await services.db.execute("UPDATE sync_state SET checkpoint = 'lixo'");
      expectOk(await services.syncNow('full'));
      expect(await count("SELECT count(*) AS n FROM cash_entries WHERE type = 'withdrawal'")).toBe(
        1,
      );
    });

    it('last_sale_seq do aparelho nunca volta para trás no pull', async () => {
      await sell();
      await sell();
      expectOk(await services.syncNow('full'));
      server.panelWrite('devices', { id: services.device.id, last_sale_seq: 1 });
      expectOk(await services.syncNow('full'));
      expect(
        await count('SELECT last_sale_seq AS n FROM devices WHERE id = ?', [services.device.id]),
      ).toBe(2);
    });

    it('resposta fora do contrato: nada é aplicado', async () => {
      expectOk(await services.syncNow('full'));
      server.forced.set('/sync/pull', {
        status: 200,
        data: {
          changes: { filaments: { upserted: [{ id: 'x' }], deleted: [] } },
          checkpoint: 'cp-0',
          has_more: false,
          server_time: T0,
        },
      });
      expect(await services.syncNow('full')).toMatchObject({
        ok: false,
        error: 'server',
        code: 'invalid_response',
      });
    });
  });

  describe('venda durante o sync (pedido do dono)', () => {
    beforeEach(pair);

    it('venda no meio do push grava na hora e vai no mesmo sync', async () => {
      await sell();
      const hold = gate();
      server.gates.set('/sync/push', hold.promise);
      const running = services.syncNow('push');
      await expect.poll(() => server.requests.length).toBe(1);
      const saleId = await sell();
      hold.open();
      server.gates.delete('/sync/push');
      expectOk(await running);
      expect(server.events.has(`sales/${saleId}`)).toBe(true);
      expect(await pending()).toBe(0);
    });

    it('venda enquanto o pull baixa não espera o pull e não se perde', async () => {
      await services.syncNow('push');
      const hold = gate();
      server.gates.set('/sync/pull', hold.promise);
      const running = services.syncNow('full');
      await expect.poll(() => server.requests.some((r) => r.path === '/sync/pull')).toBe(true);
      const saleId = await sell();
      expect(await count('SELECT count(*) AS n FROM sales WHERE id = ?', [saleId])).toBe(1);
      hold.open();
      expectOk(await running);
      expect(await count('SELECT count(*) AS n FROM sales WHERE id = ?', [saleId])).toBe(1);
      // Pendente até o próximo push, que a manda.
      expectOk(await services.syncNow('push'));
      expect(server.events.has(`sales/${saleId}`)).toBe(true);
    });

    it('com feira aberta, voltar ao app faz só o push', async () => {
      await services.syncNow('full');
      const result = await services.openFair({
        name: 'AnimeCon',
        venue: 'Expo',
        city: 'São Paulo',
        startsOn: '2026-12-12',
        endsOn: '2026-12-13',
        boothCostCents: 0,
        travelCostCents: 0,
        cashFundCents: 0,
        take: [],
      });
      expect(result).toMatchObject({ ok: true });
      // Abrir a feira dispara push + pull sozinho.
      await expect
        .poll(() => server.requests.filter((r) => r.path === '/sync/pull').length)
        .toBeGreaterThan(1);
      await expect.poll(() => services.syncRunner.getState().running).toBe(false);
      server.requests.length = 0;
      await sell();
      await services.syncOnResume();
      expect(server.requests.map((r) => r.path)).toEqual(['/sync/push']);
    });
  });
  describe('trocar de celular (2.5)', () => {
    const OLD = '01JEPDV0DV0000000000000009';

    /** O celular antigo (letra A, 3 vendas) já mandou tudo e foi bloqueado no painel. */
    function oldPhone(codes: readonly string[], lastSaleSeq: number): void {
      server.panelWrite('devices', {
        id: OLD,
        device_id: OLD,
        name: 'Celular antigo',
        letter: 'A',
        role: 'owner',
        last_sale_seq: lastSaleSeq,
        created_at: '2026-12-01T12:00:00.000Z',
        updated_at: '2026-12-10T12:00:00.000Z',
      });
      codes.forEach((code, index) => {
        server.otherDeviceEvent(
          'sales',
          {
            id: `01JEPDV0SA00000000000000${String(index).padStart(2, '0')}`,
            device_id: OLD,
            short_code: code,
            event_id: null,
            customer_origin: null,
            subtotal_cents: 500,
            discount_cents: 0,
            total_cents: 500,
            discount_reason: null,
            created_at: '2026-12-10T12:00:00.000Z',
          },
          OLD,
        );
      });
    }

    async function shortCode(saleId: string): Promise<string | undefined> {
      const rows = await services.db.query<{ short_code: string }>(
        'SELECT short_code FROM sales WHERE id = ?',
        [saleId],
      );
      return rows[0]?.short_code;
    }

    it('recém-conectado só vende depois do primeiro pull (pedido do dono)', async () => {
      const hold = gate();
      server.gates.set('/sync/pull', hold.promise);
      expect(await services.pairDevice(FAKE_PAIRING_CODE)).toEqual({ ok: true });
      await expect.poll(() => server.requests.some((r) => r.path === '/sync/pull')).toBe(true);
      expect(
        await services.registerSale({
          items: [{ kind: 'variant', variantId: await variantId('MS001'), qty: 1 }],
          payments: [{ method: 'cash', amountCents: 500 }],
        }),
      ).toEqual({ ok: false, error: 'awaiting_first_sync' });
      expect(await count('SELECT count(*) AS n FROM sales')).toBe(0);
      hold.open();
      server.gates.delete('/sync/pull');
      await expect.poll(() => services.syncRunner.getState().running).toBe(false);
      expect(await services.settings.get(services.db, 'sync_pulled_at')).not.toBeNull();
      await sell();
    });

    it('pull que falha mantém a venda bloqueada até um pull dar certo', async () => {
      server.forced.set('/sync/pull', { status: 500, data: { code: 'boom', message: '' } });
      expect(await services.pairDevice(FAKE_PAIRING_CODE)).toEqual({ ok: true });
      await expect.poll(() => server.requests.some((r) => r.path === '/sync/pull')).toBe(true);
      await expect.poll(() => services.syncRunner.getState().running).toBe(false);
      await expect(sell()).rejects.toThrow('awaiting_first_sync');
      expectOk(await services.syncNow('full'));
      await sell();
    });

    it('nunca conectado vende normalmente (offline-first)', async () => {
      await sell();
    });

    it('o antigo (mesma letra) entra inativo e a próxima venda continua a sequência dele', async () => {
      oldPhone(['V-A-0001', 'V-A-0002', 'V-A-0003'], 3);
      await pair();
      expect(
        await count('SELECT last_sale_seq AS n FROM devices WHERE id = ?', [services.device.id]),
      ).toBe(3);
      expect(
        await count('SELECT count(*) AS n FROM devices WHERE id = ? AND deleted_at IS NOT NULL', [
          OLD,
        ]),
      ).toBe(1);
      expect(await shortCode(await sell())).toBe('V-A-0004');
      expectOk(await services.syncNow('push'));
      expect(await pending()).toBe(0);
    });

    it('pula o número que já tem venda, mesmo se a sequência do antigo ficou para trás', async () => {
      oldPhone(['V-A-0001', 'V-A-0002', 'V-A-0004'], 2);
      await pair();
      expect(await shortCode(await sell())).toBe('V-A-0003');
      expect(await shortCode(await sell())).toBe('V-A-0005');
      expect(
        await count('SELECT last_sale_seq AS n FROM devices WHERE id = ?', [services.device.id]),
      ).toBe(5);
    });
  });
});
