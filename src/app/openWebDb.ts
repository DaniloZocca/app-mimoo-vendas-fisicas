// Banco do navegador (dev e E2E): sql.js em memória, recarregar começa do zero (D-21). Só é
// carregado por `import()` no ramo web de openDatabase.ts, junto com o endereço do WASM.
import wasmUrl from 'sql.js/dist/sql-wasm-browser.wasm?url';
import type { SqlConnection } from '@/infra/db/serialDb';
import { openSqlJsDb } from '@/infra/db/sqlJsDb';

export function openWebDb(): Promise<SqlConnection> {
  return openSqlJsDb({ locateFile: () => wasmUrl });
}
