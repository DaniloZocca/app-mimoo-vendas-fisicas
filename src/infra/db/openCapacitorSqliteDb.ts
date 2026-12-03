// Abre o banco do app no SQLite nativo (Android). Usado pelo composition root (passo 1.2); fica
// separado de capacitorSqliteDb.ts para os testes não carregarem o plugin.
import { CapacitorSQLite, SQLiteConnection } from '@capacitor-community/sqlite';
import type { SqlConnection } from './serialDb';
import { createCapacitorSqliteDb, type CapacitorSqliteOptions } from './capacitorSqliteDb';

/** Nome do arquivo do banco no armazenamento do app. */
export const DATABASE_NAME = 'mimoo-pdv';

export async function openCapacitorSqliteDb(
  options: Omit<CapacitorSqliteOptions, 'close'> = {},
): Promise<SqlConnection> {
  const sqlite = new SQLiteConnection(CapacitorSQLite);
  const readonly = false;
  // Depois de um reload do WebView a conexão nativa pode continuar aberta: reaproveita.
  const consistent = (await sqlite.checkConnectionsConsistency()).result === true;
  const exists = (await sqlite.isConnection(DATABASE_NAME, readonly)).result === true;
  const connection =
    consistent && exists
      ? await sqlite.retrieveConnection(DATABASE_NAME, readonly)
      : // Versão 1 fixa: as migrations são nossas (migrate.ts), não as do plugin.
        await sqlite.createConnection(DATABASE_NAME, false, 'no-encryption', 1, readonly);
  await connection.open();
  return createCapacitorSqliteDb(connection, {
    ...options,
    close: async () => {
      await connection.close();
      await sqlite.closeConnection(DATABASE_NAME, readonly);
    },
  });
}
