# assets/brand

Originais da marca (PNG 2048×2048 com fundo transparente), enviados pelo dono. Nunca distorcer nem recolorir.

| Arquivo              | Original                          | Uso                                            |
| -------------------- | --------------------------------- | ---------------------------------------------- |
| `logo-completo.png`  | "Logo - Final V2 Transparente"    | splash, "Sobre", cabeçalho do recibo           |
| `logo-texto.png`     | "Logo Texto - MIMOO LAB"          | cabeçalho de fechamento e relatórios           |
| `icone-piscando.png` | "Icone - Transparente - Piscando" | ícone do app, estados vazios, produto sem foto |

O app usa as versões WebP de `src/assets/brand/`: margem transparente cortada, lado maior 512 px, qualidade 85
(cada uma com menos de 40 KB). Foram geradas uma vez com Python + Pillow (sem dependência nova no projeto):

```python
from PIL import Image
for name in ['logo-completo', 'logo-texto', 'icone-piscando']:
    im = Image.open(f'assets/brand/{name}.png').convert('RGBA')
    im = im.crop(im.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox())
    im.thumbnail((512, 512), Image.LANCZOS)
    im.save(f'src/assets/brand/{name}.webp', 'WEBP', quality=85, method=6)
```

## Ícone e splash do Android (passo 0.9)

Gerados uma vez em `android/app/src/main/res/` (só os PNGs vão para o repo). Entradas montadas com Pillow a partir
destes originais e passadas para `npx @capacitor/assets@4.0.0` (ferramenta de uso único, fora do `package.json`):

| Entrada                                | Como                                                                              |
| -------------------------------------- | --------------------------------------------------------------------------------- |
| `icon-only.png` 1024²                  | `icone-piscando` com 80% da largura sobre roxo `#7C3AED` (ícone antigo, API < 26) |
| `icon-foreground.png` 1024²            | `icone-piscando` com 82% da largura, fundo transparente (ícone adaptativo)        |
| `icon-background.png` 1024²            | roxo `#7C3AED` liso                                                               |
| `splash.png` / `splash-dark.png` 2732² | `logo-completo` com 30% da largura sobre `#FAFAFE` / `#121019`                    |

```powershell
npx @capacitor/assets@4.0.0 generate --android --assetPath <pasta-relativa-com-as-entradas> --iconBackgroundColor '#7C3AED' --iconBackgroundColorDark '#7C3AED' --splashBackgroundColor '#FAFAFE' --splashBackgroundColorDark '#121019'
```

No Android 12+ a abertura usa o próprio ícone (regra do sistema); a splash com o logo aparece do Android 7 ao 11.
