# Roteiro do ensaio de feira no celular da banca

Aparelho: **Poco M8 Pro** (o celular do dono, o mais fraco da banca; P6). Critério da Fase 1: tudo abaixo passa em
**modo avião do início ao fim**. Marque cada item e anote o que travou: vira tarefa.

## Antes (com o PC)

1. No celular: Configurações › Sobre o telefone › tocar 7 vezes na versão do sistema (HyperOS) para liberar as opções do
   desenvolvedor; em Configurações adicionais › Opções do desenvolvedor, ligar **Depuração USB** e **Instalar via
   USB** (o HyperOS pede uma conta Xiaomi para essa segunda opção).
2. Ligar no USB do PC e aceitar a chave RSA no celular. No PC, na pasta `C:\dev\app-mimoo-vendas-fisicas`:
   `npm run android:sync`, depois `cd android` e `.\gradlew.bat assembleDebug`, depois
   `adb install -r app\build\outputs\apk\debug\app-debug.apk`.
3. Conferir a versão do **Android System WebView** (Play Store › Android System WebView): precisa estar atualizada
   (111 ou mais). Com WebView antigo o app abre em branco.
4. Importar o catálogo real (Mais › Importar catálogo, arquivo `seed.json`) e registrar o estoque levado.
5. Bateria em 100 %, brilho no que será usado na feira. Ligar o **modo avião** e não desligar até o fim.

## Durante (celular em modo avião)

- [ ] Abrir uma feira de teste e levar o estoque.
- [ ] 100 vendas variadas: 1 item, vários itens, com variação, kit, desconto, dinheiro com troco, Pix, cartão,
      pagamento dividido.
- [ ] Cronometrar 10 dessas vendas: do primeiro toque na grade até aparecer o aviso verde. Meta: **menos de 5 s**.
      Anotar os 10 tempos.
- [ ] Sentir a vibração no +1 e no Concluir; desligar "Vibrar ao tocar" em Mais e conferir que para.
- [ ] Deixar o celular parado em Vender por 3 minutos: a tela **não** pode apagar. Em Feira, Estoque e Mais ela apaga
      normalmente.
- [ ] 3 vezes "Desfazer" no aviso verde e 2 estornos pelo histórico.
- [ ] Concluir uma venda e logo em seguida forçar a parada do app (Configurações › Apps › Mimoo PDV › Forçar parada).
      Reabrir: a venda está lá.
- [ ] Reiniciar o celular. Tudo continua lá.
- [ ] Vender até zerar um SKU: o card mostra "esgotado".
- [ ] Trocar os temas Sol e Noite (botão no topo de Vender). Tudo legível.
- [ ] Modo Banca: ligar em Mais; custos, lucro, preços e lançamentos de estoque somem. Fechar e reabrir o app: continua
      ligado. Desligar.
- [ ] Fechar a feira: o resumo confere com o que foi vendido; o aviso diz "Backup salvo".
- [ ] Exportar CSV e fazer backup (Mais › Exportar e backup). Os arquivos ficam em Documentos › MimooPDV.
- [ ] Anotar a bateria no começo e depois de 1 h de uso.

- [ ] Configurações › Apps › Mimoo PDV › Armazenamento: o botão de apagar aparece como **"Gerenciar espaço"** (não
      "Limpar armazenamento"). Com o app fechado, tocar nele abre a tela **Trocar de celular**; com a feira aberta
      ou o modo Banca ligado, ela mostra o bloqueio e não deixa apagar. Repetir no S24 Ultra (One UI) e no Poco
      (HyperOS). "Limpar cache" pode: não apaga as vendas.

## Depois (pode desligar o modo avião)

- [ ] Backup do Android desligado (2.5): Configurações › Google › Backup não lista o Mimoo PDV, e uma cópia de
      celular para celular (Smart Switch) não leva as vendas para o outro aparelho. Lembrete: **desinstalar o app
      apaga tudo sem conferência**; para trocar de celular use Mais › Sincronizar › Trocar de celular.
- [ ] Mandar o CSV para o PC e abrir no Excel: acentos e valores certos.
- [ ] Mandar para o Claude: os 10 tempos, a bateria, o que travou ou ficou lento, e prints do que pareceu errado.
