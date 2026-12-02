# src/app

Composition root: monta a infra (SQLite, Clock, IdGen, Outbox) e injeta nos casos de uso e nas telas.

Única camada que pode importar tudo; é aqui que `infra` encontra `features`.
