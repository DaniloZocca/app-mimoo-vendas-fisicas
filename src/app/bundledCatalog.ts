// Catálogo embutido no APK (pedido do Zocca para a feira de 18/12/2026): quando a máquina que faz o
// build tem data/privado/apk/seed.json (fora do git, tem custo), o catálogo e as fotos
// data/privado/apk/fotos/<código>.jpg entram no APK e são importados na primeira abertura com o
// banco sem produtos. Sem esses arquivos (o build normal), os globs voltam vazios e nada muda.
// Mesmo caminho do "Importar catálogo" (D-23) e do "Escolher foto" (D-42): casos de uso, sem atalho.
import type { AppServices } from './services';

const bundledSeed = import.meta.glob<unknown>('/data/privado/apk/seed.json', { import: 'default' });
// `?inline` (data URL) e sem `eager`: cada foto é um pedaço separado, carregado só na importação.
const bundledPhotos = import.meta.glob<string>('/data/privado/apk/fotos/*.jpg', {
  query: '?inline',
  import: 'default',
});

/** data URL (base64) → Blob, sem rede: o caso de uso da foto recebe o mesmo que o input de arquivo. */
function dataUrlToBlob(dataUrl: string): Blob {
  const [head = '', body = ''] = dataUrl.split(',', 2);
  const type = /^data:([^;]+)/.exec(head)?.[1] ?? 'image/jpeg';
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type });
}

function productCode(path: string): string {
  const name = path.split('/').pop() ?? '';
  return name.replace(/\.jpg$/, '');
}

export async function importBundledCatalog(
  services: Pick<AppServices, 'db' | 'catalog' | 'importSeed' | 'loadPricing' | 'setProductPhoto'>,
): Promise<boolean> {
  const [loader] = Object.values(bundledSeed);
  if (loader === undefined) return false;
  // Só lê o catálogo embutido com o banco vazio (primeira abertura ou depois de apagar os dados).
  if ((await services.catalog.countProducts(services.db)) > 0) return false;
  const result = await services.importSeed(await loader());
  // Banco já com produtos (segunda abertura em diante): não mexe em nada.
  if (!result.ok) return false;
  const pricing = await services.loadPricing();
  const ids = new Map(pricing.products.map((p) => [p.code, p.id]));
  for (const [path, load] of Object.entries(bundledPhotos)) {
    const id = ids.get(productCode(path));
    if (id === undefined) continue;
    try {
      await services.setProductPhoto(id, dataUrlToBlob(await load()));
    } catch {
      // Foto que falhar fica com a vaquinha; o dono escolhe em Preços e custos.
    }
  }
  return true;
}
