// Seed automático do dev web (passo 1.3, pedido do Zocca): o sql.js em memória perde tudo ao
// recarregar a página, então o `npm run dev` importa o catálogo sozinho a cada abertura. Usa o
// data/privado/seed.json da máquina se existir (gerado por `npm run importar:planilha`, fora do git);
// senão, o data/seed-exemplo.json fictício. Só é carregado por `import()` atrás de
// `import.meta.env.DEV` em bootstrap.ts: no build de produção (e no APK) este arquivo e os JSON não
// existem.
import type { ImportSeedResult } from '@/application/catalog/importSeed';

export type DevSeedSource = 'privado' | 'exemplo';

export interface DevSeedOutcome {
  readonly source: DevSeedSource;
  readonly result: ImportSeedResult;
}

// O glob não falha quando o arquivo privado não existe: volta um objeto vazio.
const privateSeed = import.meta.glob<unknown>('/data/privado/seed.json', { import: 'default' });
const exampleSeed = import.meta.glob<unknown>('/data/seed-exemplo.json', { import: 'default' });

export async function importDevSeed(
  importSeed: (input: unknown) => Promise<ImportSeedResult>,
): Promise<DevSeedOutcome> {
  const [privateLoader] = Object.values(privateSeed);
  const [exampleLoader] = Object.values(exampleSeed);
  const source: DevSeedSource = privateLoader === undefined ? 'exemplo' : 'privado';
  const loader = privateLoader ?? exampleLoader;
  if (loader === undefined) {
    throw new Error('data/seed-exemplo.json não encontrado');
  }
  const result = await importSeed(await loader());
  if (!result.ok) {
    // Aparece no console do navegador; o app abre mesmo assim (catálogo vazio).
    console.warn(`[dev] seed ${source} não importado:`, result);
  }
  return { source, result };
}
