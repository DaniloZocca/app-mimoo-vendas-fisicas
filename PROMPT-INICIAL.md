# PROMPT INICIAL — como começar o Mimoo PDV no Claude (Windows)

## 1. Preparar o Windows (uma vez)

1. **Git for Windows**: https://git-scm.com/download/win (opções padrão). Depois, no PowerShell:
   ```powershell
   git config --global core.autocrlf false
   git config --global core.longpaths true
   ```
2. **Node.js 24 LTS**: https://nodejs.org (instalador LTS). Confira com `node -v` (precisa ser v24.x).
3. **Android Studio** (versão estável mais recente): https://developer.android.com/studio. Na primeira abertura,
   deixe instalar o SDK; em *SDK Manager* marque **Android SDK Platform 36** e **Android SDK Platform-Tools**.
   Variáveis de ambiente do usuário (Configurações → Sistema → Sobre → Configurações avançadas → Variáveis de ambiente):
   - `JAVA_HOME` = `C:\Program Files\Android\Android Studio\jbr` (JDK 21 que vem junto)
   - `ANDROID_HOME` = `%LOCALAPPDATA%\Android\Sdk`
   - no `Path`, adicionar `%ANDROID_HOME%\platform-tools`
4. **Celular Android**: ativar *Opções do desenvolvedor* (tocar 7× em "Número da versão") → **Depuração USB**.
5. **Claude Desktop**: https://claude.ai/download → instalar → entrar na conta. A aba **Code** exige plano pago
   (Pro ou superior). O app já traz o Claude Code; não precisa instalar o CLI.

## 2. Montar o repositório

1. Crie o repositório vazio no GitHub (ex.: `mimoolab-pdv`, privado) e clone numa pasta **fora do OneDrive** e sem
   espaços no caminho:
   ```powershell
   mkdir C:\dev; cd C:\dev
   git clone https://github.com/SEU-USUARIO/mimoolab-pdv.git
   ```
2. Coloque na raiz: `CLAUDE.md`, `CONTEXTO.md`, `COORDENACAO.md` e este `PROMPT-INICIAL.md`.
3. Crie `assets\brand\` e salve os três logos com estes nomes:
   - `logo-completo.png` (vaquinha + MIMOO LAB)
   - `logo-texto.png` (só MIMOO LAB)
   - `icone-piscando.png` (só a vaquinha piscando)
4. **Ainda não** coloque a planilha no repositório: ela tem dados financeiros. O Claude cria o `.gitignore` no passo
   0.1 e pede a planilha (em `data\privado\`) no passo 0.10.
5. Primeiro commit:
   ```powershell
   git add CLAUDE.md CONTEXTO.md COORDENACAO.md PROMPT-INICIAL.md assets
   git commit -m "docs: contexto, coordenação e identidade visual do PDV"
   git push
   ```

## 3. Abrir o projeto no Claude Desktop

1. Abra o Claude → aba **Code** (topo da barra lateral).
2. Na linha abaixo da caixa de prompt: seletor de ambiente → **Local**; ao lado, pasta do projeto →
   **Open folder…** → `C:\dev\mimoolab-pdv`.
3. Escolha o modelo no seletor de modelos (o mais capaz disponível para planejar).
4. Modo de permissão: **Plan** para a primeira mensagem.
5. Cole o prompt da seção 4.

Modos de permissão no dia a dia:
- **Plan**: o Claude só lê e propõe. Use no início de cada passo.
- **Accept edits**: depois de aprovar o plano; ele edita sozinho e você revisa pelo indicador `+12 -1` (diff).
- **Manual**: aprova cada edição e comando (use quando quiser ir devagar).
- Revisão: abra o diff, comente linhas, ou peça `/code-review` antes do commit.
- O painel **Browser** mostra o app rodando (`npm run dev`); peça para o Claude conferir a tela em 360×800.

## 4. Prompt inicial (colar na primeira sessão, em modo Plan)

```text
Você vai desenvolver o Mimoo PDV, o app de vendas em feiras da MimooLab. O repositório tem só
CLAUDE.md, CONTEXTO.md, COORDENACAO.md, PROMPT-INICIAL.md e os logos em assets/brand/.

Nesta primeira sessão:
1. Leia CLAUDE.md, CONTEXTO.md e COORDENACAO.md por inteiro e veja os três logos.
2. Resuma em até 15 linhas o que entendeu: objetivo do app, stack, as 5 regras mais importantes,
   como deve ser a identidade visual e o que significa "pronto" na Fase 0.
3. Liste dúvidas, lacunas ou contradições que encontrou nos documentos, antes de qualquer código.
4. Confira o ambiente com `node -v`, `npm -v`, `git --version` e `java -version` e diga se falta
   algo para a Fase 0 (Android Studio/SDK só serão exigidos no passo 0.9).
5. Proponha o plano detalhado APENAS do passo 0.1 (Scaffold): comandos, arquivos que vai criar,
   versões exatas que pretende fixar (consulte `npm view <pacote> version`, respeitando as
   decisões D-1 e D-9 do COORDENACAO.md) e como vai verificar que tudo funciona no Windows.

Não edite nenhum arquivo até eu aprovar o plano. Depois da aprovação: execute o 0.1, rode
`npm run check`, faça um commit pequeno, atualize o COORDENACAO.md (estado, checklist, diário)
e pare, mostrando um resumo do que foi feito e qual é o próximo passo.
```

## 5. Prompt para as próximas sessões (uma sessão por passo)

```text
Continue o Mimoo PDV. Leia o COORDENACAO.md, diga qual é o próximo passo e se há pergunta em
aberto que o bloqueia. Leia as seções do CONTEXTO.md ligadas a esse passo e proponha o plano
só dele (arquivos, testes primeiro, riscos). Não edite até eu aprovar. Ao terminar: npm run
check, commit, atualizar o COORDENACAO.md e parar com um resumo.
```

## 6. Prompt do passo 0.4 (identidade visual)

```text
Passo 0.4 do COORDENACAO.md: design system Kawaii Chunky. Use o CONTEXTO.md §8 e §9 e os logos
em @assets/brand/logo-completo.png, @assets/brand/logo-texto.png e @assets/brand/icone-piscando.png.
Antes de codar, me mostre o plano: tokens, fontes locais, os 3 temas, e os componentes Button,
ColorChip e ProductTile. Depois de pronto, abra a tela /design no Browser em 360×800, mostre os
três temas e me diga o contraste de cada combinação de texto/fundo usada. Prioridade: fofo e
fiel ao site, mas rápido e legível com fila na banca.
```

Dica: se quiser o app idêntico ao site, copie o arquivo de tema do `site-mimo` (configuração do Tailwind/CSS com
cores e fontes) para `docs\referencia-site\` antes do passo 0.4 e diga isso no prompt (pergunta P5).
