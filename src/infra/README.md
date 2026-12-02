# src/infra

Adaptadores das portas: SQLite (`Db`), repositórios, outbox, sync (Fase 2) e impressora (Fase 4).

Importa `domain/` e `application/`; nunca `features`, `ui` ou `app`. `fetch` só em `src/infra/sync/`.
