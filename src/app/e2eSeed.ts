// Seed do build de E2E (passo 1.13, D-35): `vite build --mode e2e` abre o banco em memória já com o
// catálogo fictício de data/seed-exemplo.json. Nunca lê data/privado/ (a planilha do dono não entra
// num build, nem no de teste). Só é carregado por `import()` atrás de `import.meta.env.MODE === 'e2e'`
// em bootstrap.ts: no build de produção (e no APK) este arquivo e o JSON não existem.
import type { ImportSeedResult } from '@/application/catalog/importSeed';
import exampleSeed from '../../data/seed-exemplo.json';

export async function importE2eSeed(
  importSeed: (input: unknown) => Promise<ImportSeedResult>,
): Promise<ImportSeedResult> {
  const result = await importSeed(exampleSeed);
  if (!result.ok) {
    // O roteiro do E2E falha na primeira tela (sem produtos); o motivo fica no console.
    console.error('[e2e] seed de exemplo não importado:', result);
  }
  return result;
}
