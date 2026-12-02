# src/application

Casos de uso (`registrarVenda`, `estornarVenda`...) e portas (`Db`, `Clock`, `IdGen`, `Outbox`, repositórios).

Importa só `domain/`; nada de React, Capacitor, `infra`, `features`, `ui` ou `app` (o ESLint bloqueia).
