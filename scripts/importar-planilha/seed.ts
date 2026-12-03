// Formato do seed gerado pelo importador (data/privado/seed.json). O passo 1.3 grava isto no
// SQLite (gerando ULIDs com o IdGen); aqui as ligações usam chaves naturais (código, SKU, chave).
// Dinheiro só em inteiros: *_cents e *_micro (CONTEXTO §6).
import { z } from 'zod';

const int = z.number().int();
const nonNegative = int.nonnegative();
const key = z.string().min(1);

const costBreakdown = z.object({
  filament_micro: nonNegative,
  energy_micro: nonNegative,
  assembly_micro: nonNegative,
  components_micro: nonNegative,
  total_micro: nonNegative,
});

export const seedSchema = z.object({
  format: z.literal('mimoo-pdv-seed'),
  version: z.literal(1),
  source: z.object({ file: z.string(), sheets: z.array(z.string()) }),
  cost_settings: z.object({
    kwh_price_micro: nonNegative,
    printer_kwh_per_hour_milli: nonNegative,
    labor_per_hour_cents: nonNegative,
    default_margin_bp: nonNegative,
  }),
  materials: z.array(z.object({ key, name: z.string().min(1) })),
  filaments: z.array(
    z.object({
      key,
      material_key: key,
      brand: z.string().min(1),
      color: z.string().min(1),
      price_per_kg_cents: nonNegative,
    }),
  ),
  components: z.array(
    z.object({
      key,
      name: z.string().min(1),
      kind: z.enum(['part', 'packaging']),
      unit_cost_micro: nonNegative.nullable(),
    }),
  ),
  products: z.array(
    z.object({
      code: z.string().regex(/^[A-Z]{2}\d{3}$/),
      name: z.string().min(1),
      short_name: z.string().min(1).max(22),
      category: z.string().min(1),
      tags: z.array(z.string()),
      status: z.enum(['active', 'paused', 'archived']),
      sort_order: nonNegative,
      note: z.string(),
    }),
  ),
  variants: z.array(
    z.object({
      sku: z.string().regex(/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/),
      product_code: z.string(),
      size: z.enum(['P', 'M', 'G']).nullable(),
      color_label: z.string().nullable(),
      filament_key: key.nullable(),
      weight_mg: nonNegative.nullable(),
      print_seconds: nonNegative.nullable(),
      assembly_minutes: nonNegative.nullable(),
      components: z.array(z.object({ component_key: key, qty: int.positive() })),
      /** Custo calculado com o domínio `cost`; null quando faltam dados (ver pendências). */
      cost: costBreakdown.nullable(),
      /** Margem da linha da Precificação, em pontos-base. */
      margin_bp: nonNegative.nullable(),
      suggested_price_cents: nonNegative.nullable(),
      /** Preço de venda: decisão do dono; a planilha não tem (só o sugerido). */
      sale_price_cents: nonNegative.nullable(),
    }),
  ),
  /** Saldo inicial no Ateliê (vira movimentação production_in no 1.3). */
  stock: z.array(z.object({ sku: z.string(), qty: int.positive() })),
});

export type Seed = z.infer<typeof seedSchema>;
export type SeedVariant = Seed['variants'][number];
export type SeedProduct = Seed['products'][number];
