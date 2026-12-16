// Foto do produto (passo 2.6, D-42) de ponta a ponta: services, repositório e banco de verdade nos
// três adaptadores; o canvas é o FakePhotoEncoder. Catálogo = data/seed-exemplo.json (fictício).
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  FakePhotoEncoder,
  ManualClock,
  MemoryFileExport,
  SequentialIdGen,
} from '@/application/testing/fakes';
import { PHOTO_MAX_BYTES, PHOTO_QUALITIES, PHOTO_TARGET_BYTES } from '@/domain/photo';
import { adapters } from '@/infra/db/testing/adapters';
import { createServices, type AppServices } from './services';

const T0 = '2026-12-16T12:00:00.000Z';
const EXAMPLE: unknown = JSON.parse(
  readFileSync(new URL('../../data/seed-exemplo.json', import.meta.url), 'utf8'),
);

const image = (width: number, height: number) => new Blob([`${String(width)}x${String(height)}`]);

describe.each(adapters)('foto do produto: $name', ({ open }) => {
  let services: AppServices;
  let encoder: FakePhotoEncoder;
  let bytesAt: (quality: number) => number;
  let files: MemoryFileExport;

  beforeEach(async () => {
    bytesAt = () => 30_000;
    encoder = new FakePhotoEncoder((q) => bytesAt(q));
    files = new MemoryFileExport();
    services = await createServices(await open(), {
      files,
      clock: new ManualClock(T0),
      idGen: new SequentialIdGen(),
      photoEncoder: encoder,
    });
    expect(await services.importSeed(EXAMPLE)).toMatchObject({ ok: true });
  });

  afterEach(async () => {
    await services.close();
  });

  async function productId(code: string): Promise<string> {
    const grid = await services.loadSellGrid();
    const id = grid.products.find((p) => p.code === code)?.id;
    if (id === undefined) throw new Error(`${code} fora da grade`);
    return id;
  }

  async function photoOf(code: string) {
    const grid = await services.loadSellGrid();
    return grid.products.find((p) => p.code === code)?.photoPath;
  }

  async function count(table: string): Promise<number> {
    const rows = await services.db.query<{ n: number }>(`SELECT count(*) AS n FROM ${table}`);
    return rows[0]?.n ?? -1;
  }

  it('sem foto, a grade e os preços mostram a vaquinha (null)', async () => {
    expect((await services.loadSellGrid()).products.every((p) => p.photoPath === null)).toBe(true);
    expect((await services.loadPricing()).products.every((p) => p.photo === null)).toBe(true);
  });

  it('foto em pé vira quadrado central 400×400 e aparece na grade e nos preços', async () => {
    const id = await productId('BR002');
    const outbox = await count('outbox');
    expect(await services.setProductPhoto(id, image(3000, 4000))).toEqual({
      ok: true,
      bytes: 30_000,
    });
    expect(encoder.encodes).toEqual([
      { crop: { sx: 0, sy: 500, side: 3000 }, size: 400, quality: PHOTO_QUALITIES[0] },
    ]);
    expect(encoder.released).toBe(1);
    expect(await photoOf('BR002')).toMatch(/^data:image\/webp;base64,A+$/);
    expect(await photoOf('BR001')).toBeNull();
    const pricing = await services.loadPricing();
    expect(pricing.products.find((p) => p.id === id)?.photo).toBe(await photoOf('BR002'));
    // Só deste aparelho: nada vai para o outbox (o site ainda não guarda foto).
    expect(await count('outbox')).toBe(outbox);
  });

  it('acima de 40 KB baixa a qualidade até caber', async () => {
    bytesAt = (q) => (q > 0.6 ? PHOTO_TARGET_BYTES + 5000 : PHOTO_TARGET_BYTES - 1);
    const result = await services.setProductPhoto(await productId('BR001'), image(1080, 1920));
    expect(result).toEqual({ ok: true, bytes: PHOTO_TARGET_BYTES - 1 });
    expect(encoder.encodes.map((e) => e.quality)).toEqual(PHOTO_QUALITIES.slice(0, 4));
  });

  it('trocar a foto substitui a anterior (uma por produto)', async () => {
    const id = await productId('BR001');
    await services.setProductPhoto(id, image(400, 400));
    bytesAt = () => 12_345;
    expect(await services.setProductPhoto(id, image(800, 600))).toEqual({
      ok: true,
      bytes: 12_345,
    });
    expect(await services.db.query('SELECT product_id, bytes FROM product_photos')).toEqual([
      { product_id: id, bytes: 12_345 },
    ]);
  });

  it('tirar a foto volta a vaquinha; tirar de novo avisa que não tinha', async () => {
    const id = await productId('CH001');
    await services.setProductPhoto(id, image(400, 400));
    expect(await services.removeProductPhoto(id)).toEqual({ ok: true, bytes: 0 });
    expect(await photoOf('CH001')).toBeNull();
    expect(await services.removeProductPhoto(id)).toEqual({ ok: false, error: 'no_photo' });
  });

  it('arquivo que não é imagem, imagem vazia e foto grande demais não gravam nada', async () => {
    const id = await productId('BR001');
    expect(await services.setProductPhoto(id, new Blob(['não é foto']))).toEqual({
      ok: false,
      error: 'not_an_image',
    });
    expect(await services.setProductPhoto(id, image(0, 400))).toEqual({
      ok: false,
      error: 'not_an_image',
    });
    expect(encoder.released).toBe(1);
    bytesAt = () => PHOTO_MAX_BYTES + 1;
    expect(await services.setProductPhoto(id, image(400, 400))).toEqual({
      ok: false,
      error: 'too_big',
    });
    expect(encoder.encodes).toHaveLength(PHOTO_QUALITIES.length);
    expect(await count('product_photos')).toBe(0);
  });

  it('produto que não existe é recusado sem abrir a imagem', async () => {
    expect(await services.setProductPhoto('01JE0000000000000000000000', image(400, 400))).toEqual({
      ok: false,
      error: 'product_not_found',
    });
    expect(encoder.encodes).toEqual([]);
  });

  it('entra no backup JSON', async () => {
    const id = await productId('BR001');
    await services.setProductPhoto(id, image(400, 400));
    await services.backupNow(false);
    const content = files.saved[0]?.files[0]?.content ?? '{}';
    const backup = JSON.parse(content) as { tables: Record<string, unknown[]> };
    expect(backup.tables.product_photos).toEqual([
      expect.objectContaining({ product_id: id, bytes: 30_000 }),
    ]);
  });
});

describe('foto do produto sem codificador (navegador sem canvas)', () => {
  it('falha como "não é imagem"', async () => {
    const [adapter] = adapters;
    if (adapter === undefined) throw new Error('sem adaptador');
    const services = await createServices(await adapter.open(), {
      clock: new ManualClock(T0),
      idGen: new SequentialIdGen(),
    });
    expect(await services.importSeed(EXAMPLE)).toMatchObject({ ok: true });
    const grid = await services.loadSellGrid();
    const id = grid.products[0]?.id ?? '';
    expect(await services.setProductPhoto(id, image(400, 400))).toEqual({
      ok: false,
      error: 'not_an_image',
    });
    await services.close();
  });
});
