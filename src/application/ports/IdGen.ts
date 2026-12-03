// Porta do gerador de ids (CONTEXTO §5 e §6): ULID de 26 caracteres gerado no aparelho, monotônico.
// A ordem dos ids não é regra de negócio: para ordenar use `created_at` ou a sequência (D-22).

export interface IdGen {
  newId(): string;
}
