// Apagar os dados do app no aparelho (passo 2.5, D-41): no Android, o plugin próprio `DataGuard`
// chama `ActivityManager.clearApplicationUserData()` (o mesmo que "Limpar armazenamento", e o app
// fecha). No navegador do dev não existe.

export interface DataWiper {
  /** `false` = este ambiente não sabe apagar (navegador do dev, testes sem o fake). */
  readonly available: boolean;
  /** Apaga banco, preferências e arquivos do app. No Android o processo termina em seguida. */
  wipe(): Promise<void>;
}
