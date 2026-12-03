// Monta o seed a partir das abas lidas + mapas do dono. Função pura: sem disco, sem relógio.
// Todas as contas de custo usam o domínio (`money` e `cost`), só com inteiros.
import { unitCost, suggestedPrice } from '../../src/domain/cost.ts';
import {
  basisPoints,
  cents,
  centsFromSheet,
  micro,
  microFromSheet,
  scaledFromSheet,
} from '../../src/domain/money.ts';
import { filamentKey, parseFilamentName, proposeFilament, type FilamentRef } from './filaments.ts';
import type { MaterialMap, ProductMap } from './maps.ts';
import type { SeedProduct, SeedVariant, Seed } from './seed.ts';
import type { SheetData } from './sheets.ts';
import { shortName, slug, tidy } from './text.ts';

/** Margem padrão do CONTEXTO §6 (200%). */
export const DEFAULT_MARGIN_BP = 20_000;

export class BuildError extends Error {
  override name = 'BuildError';
}

export interface Pending {
  readonly title: string;
  readonly items: string[];
}

export interface BuildResult {
  readonly seed: Seed;
  readonly pending: Pending[];
}

/** a / b com half-up, para inteiros não negativos e b > 0. */
function divideHalfUp(numerator: number, denominator: number): number {
  const remainder = numerator % denominator;
  const whole = (numerator - remainder) / denominator;
  return remainder * 2 >= denominator ? whole + 1 : whole;
}

/** Horas da planilha (1,36) → segundos inteiros (4896), sem conta em float. */
export function hoursToSeconds(hours: number): number {
  return divideHalfUp(scaledFromSheet(hours, 6) * 3600, 1_000_000);
}

/** Gramas da planilha (16,82) → miligramas (16820). */
export function gramsToMg(grams: number): number {
  return scaledFromSheet(grams, 3);
}

function abbreviation(text: string): string {
  return slug(text).replaceAll('-', '').toUpperCase().slice(0, 10);
}

interface FilamentEntry {
  readonly key: string;
  readonly name: string;
  readonly brand: string;
  readonly material: string;
  readonly color: string;
  priceCents: number;
}

function collectFilaments(data: SheetData, pending: string[]): Map<string, FilamentEntry> {
  const filaments = new Map<string, FilamentEntry>();
  for (const row of data.settings.filaments) {
    const key = filamentKey(row.name, row.brand);
    const priceCents = centsFromSheet(row.pricePerKgReais);
    const existing = filaments.get(key);
    if (existing === undefined) {
      const { material, color } = parseFilamentName(row.name);
      filaments.set(key, {
        key,
        name: tidy(row.name),
        brand: row.brand,
        material,
        color,
        priceCents,
      });
    } else if (existing.priceCents !== priceCents) {
      pending.push(
        `\`${key}\` aparece com preços diferentes (linha ${String(row.row)}); usei o maior, para não subestimar o custo.`,
      );
      existing.priceCents = Math.max(existing.priceCents, priceCents);
    }
  }
  return filaments;
}

export function filamentRefs(data: SheetData): FilamentRef[] {
  return [...collectFilaments(data, []).values()].map(({ key, name, brand }) => ({
    key,
    name,
    brand,
  }));
}

/** Proposta do mapa de materiais: mantém o que o dono já revisou e acrescenta textos novos. */
export function proposeMaterialMap(data: SheetData, existing: MaterialMap | null): MaterialMap {
  const refs = filamentRefs(data);
  const known = new Map((existing?.materiais ?? []).map((entry) => [entry.texto, entry]));
  const texts = [...new Set(data.pricing.rows.map((row) => tidy(row.material)))];
  let added = false;
  const materiais = texts.map((texto) => {
    const kept = known.get(texto);
    if (kept !== undefined) return kept;
    added = true;
    const proposal = proposeFilament(texto, refs);
    return {
      texto,
      filamento: proposal.filament,
      confianca: proposal.confidence,
      candidatos: [...proposal.candidates],
      nota: '',
    };
  });
  return {
    $comment:
      existing?.$comment ??
      'Proposta do importador (passo 0.10). Confira cada linha; troque "filamento" pela chave certa da lista "filamentos" e mude "aprovado" para true.',
    aprovado: (existing?.aprovado ?? false) && !added,
    materiais,
    filamentos: refs.map(({ key, name, brand }) => ({ chave: key, nome: name, marca: brand })),
  };
}

function productStatus(text: string): SeedProduct['status'] {
  const lower = slug(text);
  if (lower.startsWith('paus')) return 'paused';
  if (lower.startsWith('arquiv') || lower.startsWith('descontinu')) return 'archived';
  return 'active';
}

export function buildSeed(
  data: SheetData,
  materialMap: MaterialMap,
  productMap: ProductMap,
  fileName: string,
): BuildResult {
  const pendingFilaments: string[] = [];
  const pendingMaterials: string[] = [];
  const pendingComponents: string[] = [];
  const pendingCost: string[] = [];
  const pendingMap: string[] = [];
  const pendingStock: string[] = [];
  const pendingNames: string[] = [];

  // Parâmetros de custo.
  const costSettings = {
    kwhPriceMicro: microFromSheet(data.settings.kwhPriceReais),
    printerKwhPerHourMilli: scaledFromSheet(data.settings.printerKwhPerHour, 3),
    laborPerHourCents: centsFromSheet(data.settings.laborPerHourReais),
    defaultMarginBp: basisPoints(DEFAULT_MARGIN_BP),
  };

  // Filamentos e materiais.
  const filaments = collectFilaments(data, pendingFilaments);
  const materials = new Map<string, string>();
  for (const f of filaments.values()) materials.set(slug(f.material), f.material);

  // Componentes (peças) e embalagens.
  const components: Seed['components'] = [];
  for (const row of data.settings.components) {
    const unit = row.reais === null ? null : microFromSheet(row.reais);
    if (unit === null) pendingComponents.push(`${row.name}: sem custo na planilha.`);
    components.push({ key: slug(row.name), name: row.name, kind: 'part', unit_cost_micro: unit });
  }
  for (const row of data.settings.packaging) {
    const unit = divideHalfUp(centsFromSheet(row.packReais) * 10_000, row.units);
    components.push({
      key: slug(row.name),
      name: row.name,
      kind: 'packaging',
      unit_cost_micro: unit,
    });
  }
  const componentByCost = new Map<number, string>();
  for (const c of components) {
    if (c.kind === 'part' && c.unit_cost_micro !== null) {
      componentByCost.set(c.unit_cost_micro, c.key);
    }
  }

  // Produtos: Catálogo + novos do mapa.
  const products = new Map<string, SeedProduct>();
  const addProduct = (product: Omit<SeedProduct, 'short_name' | 'sort_order'>): void => {
    if (products.has(product.code)) {
      throw new BuildError(`Código de produto repetido: ${product.code}`);
    }
    const short = shortName(product.name);
    if (short !== tidy(product.name)) {
      pendingNames.push(`${product.code} "${product.name}" → "${short}"`);
    }
    products.set(product.code, { ...product, short_name: short, sort_order: products.size });
  };
  for (const row of data.catalog) {
    const notes = [
      row.rating > 0 ? `Nota Mimoo ${String(row.rating)}/5` : '',
      row.materials.length > 0 ? `Materiais: ${row.materials.join(', ')}` : '',
    ].filter((part) => part !== '');
    addProduct({
      code: row.code,
      name: row.name,
      category: row.category,
      tags: row.tags,
      status: productStatus(row.status),
      note: notes.join(' · '),
    });
  }
  for (const novo of productMap.novos) {
    addProduct({
      code: novo.codigo,
      name: novo.nome,
      category: novo.categoria,
      tags: novo.tags,
      status: novo.status,
      note: novo.nota,
    });
  }

  const lineFor = (aba: 'precificacao' | 'estoque', name: string) =>
    productMap.linhas.find((line) => line.aba === aba && tidy(line.nome) === tidy(name));
  const requireProduct = (code: string, where: string): SeedProduct => {
    const product = products.get(code);
    if (product === undefined) throw new BuildError(`${where}: produto ${code} não existe.`);
    return product;
  };

  // Variantes a partir da Precificação.
  const variants: SeedVariant[] = [];
  const skus = new Set<string>();
  const uniqueSku = (base: string): string => {
    let sku = base;
    for (let n = 2; skus.has(sku); n++) sku = `${base}-${String(n)}`;
    skus.add(sku);
    return sku;
  };
  const materialFor = (text: string) =>
    materialMap.materiais.find((entry) => entry.texto === tidy(text));

  for (const row of data.pricing.rows) {
    const line = lineFor('precificacao', row.name);
    if (line === undefined) {
      pendingMap.push(
        `Precificação linha ${String(row.row)} "${row.name}": não está no mapa-produtos.json (ficou de fora).`,
      );
      continue;
    }
    if (line.produto === null) continue;
    const product = requireProduct(line.produto, `mapa-produtos "${row.name}"`);

    // Filamento.
    const mapped = materialFor(row.material);
    let filament: FilamentEntry | null = null;
    let filamentKnown = false; // sabemos o custo do filamento (ou que não há filamento)
    if (mapped === undefined) {
      pendingMaterials.push(`"${row.material}" (${row.name}): não está no mapa-materiais.json.`);
    } else if (mapped.filamento === null) {
      filamentKnown = mapped.confianca === 'sem_filamento';
      if (!filamentKnown) {
        pendingMaterials.push(`"${row.material}" (${row.name}): sem filamento correspondente.`);
      }
    } else {
      filament = filaments.get(mapped.filamento) ?? null;
      if (filament === null) {
        throw new BuildError(`mapa-materiais: filamento "${mapped.filamento}" não existe.`);
      }
      filamentKnown = true;
    }

    // Componentes digitados à mão na coluna "C. Componentes (R$)".
    const variantComponents: SeedVariant['components'] = [];
    if (row.componentsReais !== null && row.componentsReais > 0) {
      const key = componentByCost.get(microFromSheet(row.componentsReais));
      if (key === undefined) {
        pendingComponents.push(
          `${row.name}: componentes de R$ ${String(row.componentsReais)} não batem com nenhum componente.`,
        );
      } else {
        variantComponents.push({ component_key: key, qty: 1 });
      }
    }

    const weightMg = row.weightGrams === null ? null : gramsToMg(row.weightGrams);
    const printSeconds = row.printHours === null ? null : hoursToSeconds(row.printHours);
    const assemblyMinutes =
      row.assemblyMinutes === null ? null : scaledFromSheet(row.assemblyMinutes, 0);
    const marginBp = row.marginPercent === null ? null : scaledFromSheet(row.marginPercent, 2);

    let cost: SeedVariant['cost'] = null;
    let suggested: number | null = null;
    if (weightMg === null || printSeconds === null || weightMg === 0 || printSeconds === 0) {
      pendingCost.push(`${product.code} ${row.name}: falta peso ou tempo de impressão.`);
    } else if (!filamentKnown) {
      pendingCost.push(`${product.code} ${row.name}: custo sem filamento definido.`);
    } else {
      const componentCosts = variantComponents.map((use) => {
        const unit = components.find((c) => c.key === use.component_key)?.unit_cost_micro ?? 0;
        return { qty: use.qty, unitCostMicro: micro(unit) };
      });
      const breakdown = unitCost(
        {
          weightMg,
          filamentPricePerKgCents: filament === null ? null : cents(filament.priceCents),
          printSeconds,
          assemblyMinutes: assemblyMinutes ?? 0,
          components: componentCosts,
        },
        costSettings,
      );
      cost = {
        filament_micro: breakdown.filament,
        energy_micro: breakdown.energy,
        assembly_micro: breakdown.assembly,
        components_micro: breakdown.components,
        total_micro: breakdown.total,
      };
      if (assemblyMinutes === null) {
        pendingCost.push(`${product.code} ${row.name}: montagem em branco (contei 0 min).`);
      }
      suggested = suggestedPrice(breakdown.total, basisPoints(marginBp ?? DEFAULT_MARGIN_BP));
    }

    const skuParts = [product.code, line.tamanho, filament ? abbreviation(filament.color) : null];
    variants.push({
      sku: uniqueSku(skuParts.filter((part) => part !== null && part !== '').join('-')),
      product_code: product.code,
      size: line.tamanho,
      color_label: filament?.color ?? null,
      filament_key: filament?.key ?? null,
      weight_mg: weightMg,
      print_seconds: printSeconds,
      assembly_minutes: assemblyMinutes,
      components: variantComponents,
      cost,
      margin_bp: marginBp,
      suggested_price_cents: suggested,
      sale_price_cents: null,
    });
  }

  // Todo produto precisa de pelo menos uma variante vendável.
  for (const product of products.values()) {
    if (variants.some((v) => v.product_code === product.code)) continue;
    pendingCost.push(`${product.code} ${product.name}: sem linha na Precificação (sem custo).`);
    variants.push({
      sku: uniqueSku(product.code),
      product_code: product.code,
      size: null,
      color_label: null,
      filament_key: null,
      weight_mg: null,
      print_seconds: null,
      assembly_minutes: null,
      components: [],
      cost: null,
      margin_bp: null,
      suggested_price_cents: null,
      sale_price_cents: null,
    });
  }

  // Estoque inicial (Ateliê).
  const stock: Seed['stock'] = [];
  for (const row of data.stock) {
    const line = lineFor('estoque', row.name);
    if (line === undefined) {
      pendingMap.push(
        `Estoque linha ${String(row.row)} "${row.name}": não está no mapa-produtos.json (ficou de fora).`,
      );
      continue;
    }
    if (line.produto === null || row.qty === 0) continue;
    const product = requireProduct(line.produto, `mapa-produtos "${row.name}"`);
    const options = variants.filter(
      (v) => v.product_code === product.code && (line.tamanho === null || v.size === line.tamanho),
    );
    const only = options[0];
    if (options.length !== 1 || only === undefined) {
      pendingStock.push(
        `${row.name} (${String(row.qty)} un.): ${product.code} tem ${String(options.length)} variantes; diga em qual entra o estoque.`,
      );
      continue;
    }
    const existing = stock.find((s) => s.sku === only.sku);
    if (existing) existing.qty += row.qty;
    else stock.push({ sku: only.sku, qty: row.qty });
  }

  const usedFilaments = new Set(variants.map((v) => v.filament_key));
  const seed: Seed = {
    format: 'mimoo-pdv-seed',
    version: 1,
    source: {
      file: fileName,
      sheets: ['📦 Catálogo', '💲Precificação', 'Estoque', '⚙️Configurações'],
    },
    cost_settings: {
      kwh_price_micro: costSettings.kwhPriceMicro,
      printer_kwh_per_hour_milli: costSettings.printerKwhPerHourMilli,
      labor_per_hour_cents: costSettings.laborPerHourCents,
      default_margin_bp: costSettings.defaultMarginBp,
    },
    materials: [...materials].map(([key, name]) => ({ key, name })),
    filaments: [...filaments.values()].map((f) => ({
      key: f.key,
      material_key: slug(f.material),
      brand: f.brand,
      color: f.color,
      price_per_kg_cents: f.priceCents,
    })),
    components,
    products: [...products.values()],
    variants,
    stock,
  };

  const pending: Pending[] = [
    {
      title: 'Mapa de materiais (P2)',
      items: [
        ...(materialMap.aprovado ? [] : ['`data/mapa-materiais.json` ainda não foi aprovado.']),
        ...materialMap.materiais
          .filter((m) => m.confianca !== 'exata' && m.confianca !== 'sem_filamento')
          .map((m) => `"${m.texto}" → ${m.filamento ?? 'nenhum'} (${m.confianca})`),
        ...pendingMaterials,
      ],
    },
    {
      title: 'Mapa de produtos',
      items: [
        ...(productMap.aprovado ? [] : ['`data/mapa-produtos.json` ainda não foi aprovado.']),
        ...pendingMap,
        ...data.pricing.unnamedRows.map(
          (row) =>
            `Precificação linha ${String(row)}: tem peso/tempo mas não tem nome (ficou de fora).`,
        ),
      ],
    },
    { title: 'Filamentos repetidos', items: pendingFilaments },
    {
      title: 'Componentes e embalagem (P1)',
      items: [
        'A planilha não soma embalagem; nenhuma variante tem embalagem até o dono responder a P1.',
        ...pendingComponents,
      ],
    },
    { title: 'Custo incompleto', items: pendingCost },
    {
      title: 'Preço de venda',
      items: [
        `Nenhuma das ${String(variants.length)} variantes tem preço de venda: a planilha só tem o sugerido (custo × margem). O preço é decisão do dono.`,
      ],
    },
    { title: 'Estoque', items: pendingStock },
    { title: 'Nomes curtos (≤ 22 caracteres no card)', items: pendingNames },
    {
      title: 'Filamentos sem uso',
      items: [
        `${String([...filaments.keys()].filter((k) => !usedFilaments.has(k)).length)} de ${String(filaments.size)} filamentos não são usados por nenhuma variante (ficam no cadastro).`,
      ],
    },
  ];
  return { seed, pending: pending.filter((p) => p.items.length > 0) };
}

export function renderPending(
  pending: readonly Pending[],
  ignoredSheets: readonly string[],
): string {
  const lines = [
    '# Pendências da importação da planilha',
    '',
    'Gerado por `npm run importar:planilha`. Arquivo privado (data/privado/): não vai para o git.',
    '',
    `Abas ignoradas de propósito (não entram no app): ${ignoredSheets.join(', ')}. ` +
      'Retiradas pessoais (PF), alimentação e o financeiro ficam só na planilha.',
  ];
  for (const section of pending) {
    lines.push('', `## ${section.title}`, '', ...section.items.map((item) => `- ${item}`));
  }
  return `${lines.join('\n')}\n`;
}
