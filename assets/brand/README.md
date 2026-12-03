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
