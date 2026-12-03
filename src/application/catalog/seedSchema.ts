// Formato do seed do catálogo (passo 0.10 gera, passo 1.3 grava no banco). É entrada externa
// (arquivo escolhido em Ajustes, ou data/*.json no dev web): sempre passa por este schema (regra 9).
// As ligações usam chaves naturais (código, SKU, chave); o caso de uso importSeed gera os ULIDs.
// Dinheiro só em inteiros: *_cents e *_micro (CONTEXTO §6). Importado também pelo script do
// importador (Node puro), por isso só depende do zod.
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

const seedShape = z.object({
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
      /** null = a planilha não tem o valor; o componente não entra no banco (1.3). */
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

type SeedShape = z.infer<typeof seedShape>;

function duplicates(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) repeated.add(value);
    seen.add(value);
  }
  return [...repeated];
}

/** Chaves únicas e toda ligação apontando para algo que existe no próprio seed. */
function checkReferences(seed: SeedShape, ctx: z.RefinementCtx): void {
  const problem = (message: string): void => {
    ctx.addIssue({ code: 'custom', message });
  };
  const unique: [string, readonly string[]][] = [
    ['material', seed.materials.map((m) => m.key)],
    ['filamento', seed.filaments.map((f) => f.key)],
    ['componente', seed.components.map((c) => c.key)],
    ['produto', seed.products.map((p) => p.code)],
    ['SKU', seed.variants.map((v) => v.sku)],
    ['SKU no estoque', seed.stock.map((s) => s.sku)],
  ];
  for (const [label, values] of unique) {
    for (const value of duplicates(values)) problem(`${label} repetido: ${value}`);
  }

  const materials = new Set(seed.materials.map((m) => m.key));
  const filaments = new Set(seed.filaments.map((f) => f.key));
  const products = new Set(seed.products.map((p) => p.code));
  const skus = new Set(seed.variants.map((v) => v.sku));
  const components = new Map(seed.components.map((c) => [c.key, c]));

  for (const f of seed.filaments) {
    if (!materials.has(f.material_key)) {
      problem(`filamento ${f.key}: material ${f.material_key} não existe`);
    }
  }
  for (const v of seed.variants) {
    if (!products.has(v.product_code)) problem(`${v.sku}: produto ${v.product_code} não existe`);
    if (v.filament_key !== null && !filaments.has(v.filament_key)) {
      problem(`${v.sku}: filamento ${v.filament_key} não existe`);
    }
    for (const use of v.components) {
      const component = components.get(use.component_key);
      if (component === undefined) {
        problem(`${v.sku}: componente ${use.component_key} não existe`);
      } else if (component.unit_cost_micro === null) {
        problem(`${v.sku}: componente ${use.component_key} não tem custo`);
      }
    }
  }
  for (const s of seed.stock) {
    if (!skus.has(s.sku)) problem(`estoque: SKU ${s.sku} não existe`);
  }
}

export const seedSchema = seedShape.superRefine(checkReferences);

export type Seed = z.infer<typeof seedSchema>;
export type SeedVariant = Seed['variants'][number];
export type SeedProduct = Seed['products'][number];
