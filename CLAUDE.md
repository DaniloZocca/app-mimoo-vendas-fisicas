# Mimoo PDV — instruções para o Claude Code

PDV (ponto de venda) **offline-first** da MimooLab para vender peças impressas em 3D **já produzidas** em feiras e
convenções, num celular Android **sem internet**. Não é o site (o site vende por encomenda, em outro repositório).

Responda e escreva documentação em **português do Brasil**. Código e identificadores em inglês; textos da interface
em pt-BR.

## Antes de qualquer tarefa

1. Leia `COORDENACAO.md`: fase atual, próximo passo, perguntas em aberto e decisões. **Siga o ciclo de trabalho
   descrito lá** e atualize o arquivo ao terminar cada passo.
2. Leia as seções do `CONTEXTO.md` ligadas à tarefa (requisitos, arquitetura, modelo de dados, regras de negócio,
   identidade visual, UX). Ele é a especificação.
3. Se o pedido contradiz o `CONTEXTO.md` ou uma decisão registrada, **pare e pergunte**.

## Stack (decidida — ver CONTEXTO §4)

Capacitor **8.x** (APK Android, API 24+) · React 19 · Vite · TypeScript **6.0.x strict** · Tailwind CSS v4 ·
SQLite nativo (`@capacitor-community/sqlite`) atrás da interface `Db` · `better-sqlite3` nos testes · TanStack Query ·
Zustand (só UI efêmera) · Zod · Vitest · Playwright · ESLint + Prettier · Node **24 LTS** · npm.

Versões **exatas** no `package.json` e lockfile versionado. Não suba para Capacitor 9 ou TypeScript 7 sem decisão
registrada no `COORDENACAO.md`. Antes de adicionar qualquer dependência, justifique e registre.

## Comandos

```bash
npm run dev          # Vite em http://localhost:5173 (server.host: true para abrir no celular na mesma rede)
npm run build        # typecheck + build de produção em dist/
npm run check        # typecheck + lint + format:check + testes com cobertura  ← obrigatório antes de todo commit
npm run lint         # ESLint (typescript-eslint strict + react-hooks + fronteiras de camada)
npm test             # Vitest
npm run test:coverage # Vitest + cobertura (100% dos ramos de src/domain/, D-17)
npm run format       # Prettier em tudo
npm run e2e          # Playwright: build do modo e2e em dist-e2e/ + roteiros de e2e/ (fora do check; D-35)
npx playwright install chromium  # uma vez por máquina, antes do primeiro e2e
npm run importar:planilha # lê data/privado/*.xlsx → data/privado/seed.json + pendencias.md (-- --propor-mapa)
npm run android:sync # build + cap sync android (copia dist/ para android/)
npm run android:run  # build + cap run android (instala e abre no celular por USB)
cd android; .\gradlew.bat assembleDebug  # só o APK debug, em android/app/build/outputs/apk/debug/
```
Mantenha esta seção atualizada. Scripts encadeados com `&&` (funciona no `cmd.exe` e no `sh`; ver D-11).

## Regras inegociáveis

1. **Dinheiro em inteiros**: `Cents` (centavos) e `Micro` (milionésimos de real). Nunca float, `toFixed` ou
   `parseFloat` em dinheiro. Arredondamento half-up só na conversão `Micro → Cents`.
2. **Nada de rede no caminho da venda.** Tudo funciona em modo avião. `fetch` só em `src/infra/sync/` (Fase 2+).
3. **Estoque é livro-razão append-only.** Nunca `UPDATE`/`DELETE` em vendas, itens, pagamentos ou movimentações:
   estorno e ajuste são novos registros.
4. **Uma venda = uma transação SQLite** (venda + itens com snapshot de preço/custo + pagamentos + movimentações +
   outbox). Toda escrita de negócio passa por um caso de uso em `src/application/`.
5. **IDs ULID gerados no aparelho.** `Clock` e `IdGen` injetados: nunca `Date.now()`, `new Date()` ou `Math.random()`
   em `src/domain/` nem nos testes.
6. **Camadas** (ESLint bloqueia): `domain` (TS puro) ← `application` (casos de uso + portas) ← `infra`
   (adaptadores). `features`/`ui` não importam `infra`. Só `src/app/` monta tudo.
7. **Migrations numeradas e imutáveis**, com teste subindo v1→vN. SQL sempre parametrizado (`?`).
8. **Testes primeiro nas regras de negócio.** Os vetores do `CONTEXTO.md §7` entram literalmente nos testes. Bug
   corrigido = teste que o reproduz. Nunca mude um teste só para passar.
9. **Zod** em toda entrada externa (planilha, CSV, QR, API).
10. Sem dados de negócio em `localStorage`/`IndexedDB`; sem libs de UI pesadas; sem CDN; sem analytics.

## Identidade visual e velocidade (detalhes: CONTEXTO §8 e §9)

- **Kawaii Chunky** igual ao site: contorno preto 3 px, cantos bem arredondados, sombra **dura sem blur**
  (`4px 4px 0`), roxo `#7C3AED`, rosa `#FF85B2`, tinta `#18181B` e branco (tokens do site, D-16). Tokens em
  `src/styles/tokens.css`; logos originais em `assets/brand/`, WebP em `src/assets/brand/`.
- Use **só tokens** (`bg-roxo`, `rounded-chunky`, `shadow-chunky`…), nunca hex solto. Sobre roxo, texto branco; no
  resto, texto preto.
- Fredoka (títulos e números, `tabular-nums`) + Nunito (texto), fontes locais.
- **Venda em poucos toques**: grade → (variação) → Cobrar → forma de pagamento → Concluir. Meta: 4 toques para 1 item
  em dinheiro exato. Sem telas de confirmação desnecessárias; "Desfazer" no toast em vez de "tem certeza?".
- Alvos ≥ 56 px (ação principal 64 px, largura total, embaixo — uso com uma mão).
- Orçamentos: feedback de toque < 100 ms (CSS `:active`), concluir venda < 300 ms, abrir até a grade < 2 s, JS
  inicial < 250 KB gzip. Animar só `transform`/`opacity` (80–150 ms). Nada de `backdrop-filter`, blur ou animação
  contínua. Telas fora de Vender com `React.lazy`.
- Temas Padrão, **Sol** e **Noite** com contraste AA. Safe areas sempre (Android 15+ é edge-to-edge): use
  `var(--safe-top|right|bottom|left)` e `pb-safe` na barra fixa de baixo (`src/styles/index.css`), nunca `env()` direto.
  Trocar tema só por `applyTheme`, que também acerta a cor dos ícones das barras do sistema.
- Toda tela nova: conferir no Browser pane em 360×800 nos três temas e contar os toques do fluxo.

## Segurança e git

- Nunca leia, crie ou commite `.env`, keystore (`*.jks`, `*.keystore`), `keystore.properties`, senhas ou a planilha
  de `data/privado/` (dados financeiros, fica no `.gitignore`). A chave Pix fica na tabela `settings`, não no código.
- Nunca `git push --force`, `git reset --hard`, reescrita de histórico ou comandos destrutivos fora do projeto.
- Commits pequenos em Conventional Commits, em pt-BR. Peça confirmação antes de `git push`.

## Ambiente

Windows 11 + Claude Desktop (aba Code) + Git for Windows + Node 24 + Android Studio + **JDK 21 Temurin** separado
(o JBR do Android Studio atual é o 25, que o Gradle 8.14.3 do Capacitor 8 não roda). `JAVA_HOME` = JDK 21 e
`ANDROID_HOME` = `%LOCALAPPDATA%\Android\Sdk` (com a plataforma API 36). Clone em `C:\dev\app-mimoo-vendas-fisicas`. Caminhos com
espaço sempre entre aspas. Scripts do `package.json` precisam funcionar no Windows (nada de `rm -rf`, `cp`,
`export VAR=`; use pacotes cross-platform ou scripts Node). Finais de linha LF.
