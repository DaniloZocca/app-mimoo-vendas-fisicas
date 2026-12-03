/** Uma migration numerada. Depois do merge, `sql` nunca muda: mudança = migration nova. */
export interface Migration {
  /** 1, 2, 3… sem buracos. */
  readonly version: number;
  /** Nome curto em snake_case, gravado em `schema_version`. */
  readonly name: string;
  /**
   * Script com vários comandos. Para o plugin do Android (que divide o script em `;` + quebra de
   * linha e corta `--` até o fim da linha): termine cada comando com `;` e quebra de linha, escreva
   * gatilhos como `BEGIN ...; END;` e nunca use `--` nem `;` seguido de quebra dentro de texto.
   */
  readonly sql: string;
}
