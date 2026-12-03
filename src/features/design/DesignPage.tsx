// Tela /design (CONTEXTO §8): mostra tokens, marca e componentes base nos três temas.
// Fica no build até o passo 0.9 (o APK debug abre esta tela); antes da Fase 1 vai para só dev ou atrás do PIN.
import { useState, type ReactNode } from 'react';
import iconePiscando from '@/assets/brand/icone-piscando.webp';
import logoCompleto from '@/assets/brand/logo-completo.webp';
import logoTexto from '@/assets/brand/logo-texto.webp';
import { Button } from '@/ui/Button.tsx';
import { ColorChip } from '@/ui/ColorChip.tsx';
import { ProductTile } from '@/ui/ProductTile.tsx';
import { applyTheme, THEME_LABEL, THEMES, type Theme } from '@/ui/theme.ts';
import { SAMPLE_PRODUCTS } from './sampleProducts.ts';

const SWATCHES = [
  { name: 'roxo', className: 'bg-roxo text-papel' },
  { name: 'roxo-escuro', className: 'bg-roxo-escuro text-papel' },
  { name: 'roxo-claro', className: 'bg-roxo-claro text-tinta' },
  { name: 'rosa', className: 'bg-rosa text-tinta' },
  { name: 'rosa-claro', className: 'bg-rosa-claro text-tinta' },
  { name: 'papel', className: 'bg-papel text-tinta' },
  { name: 'tinta', className: 'bg-tinta text-papel' },
  { name: 'cinza', className: 'bg-cinza text-tinta' },
  { name: 'ok', className: 'bg-ok text-tinta' },
  { name: 'alerta', className: 'bg-alerta text-tinta' },
  { name: 'erro', className: 'bg-erro text-tinta' },
] as const;

function currentTheme(): Theme {
  const value = document.documentElement.dataset.tema;
  return THEMES.find((theme) => theme === value) ?? 'padrao';
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-2xl font-semibold text-texto">{title}</h2>
      {children}
    </section>
  );
}

export default function DesignPage() {
  const [theme, setTheme] = useState<Theme>(currentTheme);
  const [cart, setCart] = useState<Record<string, number>>(() =>
    Object.fromEntries(SAMPLE_PRODUCTS.map((p) => [p.id, p.cartQty])),
  );

  function chooseTheme(next: Theme) {
    applyTheme(next);
    setTheme(next);
  }

  const cartCount = Object.values(cart).reduce((sum, qty) => sum + qty, 0);

  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col">
      <header className="flex flex-col gap-3 px-4 pt-4">
        <div className="border-chunky rounded-chunky shadow-chunky bg-papel p-3">
          <img
            src={logoTexto}
            alt="MimooLab"
            width={512}
            height={190}
            className="mx-auto h-14 w-auto"
          />
        </div>
        <div role="group" aria-label="Tema" className="grid grid-cols-3 gap-2">
          {THEMES.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={theme === option}
              onClick={() => {
                chooseTheme(option);
              }}
              className={[
                'toque pressiona foco-chunky border-chunky rounded-chunky-sm shadow-chunky-sm',
                'min-h-toque font-display text-lg font-semibold',
                theme === option ? 'bg-roxo text-papel' : 'bg-papel text-tinta',
              ].join(' ')}
            >
              {THEME_LABEL[option]}
            </button>
          ))}
        </div>
      </header>

      <main className="flex flex-1 flex-col gap-8 px-4 pt-6 pb-8">
        <Section title="Componentes de venda">
          <div className="grid grid-cols-2 gap-3">
            {SAMPLE_PRODUCTS.map((product) => (
              <ProductTile
                key={product.id}
                name={product.name}
                priceLabel={product.priceLabel}
                colors={product.colors}
                colorLabel={product.colorLabel}
                stock={product.stock}
                cartQty={cart[product.id] ?? 0}
                onAdd={() => {
                  setCart((prev) => ({ ...prev, [product.id]: (prev[product.id] ?? 0) + 1 }));
                }}
              />
            ))}
          </div>
        </Section>

        <Section title="Botões">
          <div className="grid grid-cols-2 gap-3">
            <Button variant="primary">Concluir</Button>
            <Button variant="secondary">Dividir</Button>
            <Button variant="neutral">Voltar</Button>
            <Button variant="danger">Estornar</Button>
          </div>
          <Button variant="neutral" disabled fullWidth>
            Desabilitado
          </Button>
        </Section>

        <Section title="Cores e materiais">
          <div className="border-chunky rounded-chunky shadow-chunky flex flex-col gap-3 bg-papel p-4">
            <ColorChip colors={['#ffffff']} label="PLA Branco" />
            <ColorChip colors={['#16a34a', '#facc15']} label="Silk Duo Verde/Amarelo" />
            <ColorChip colors={['#f59e0b', '#ec4899', '#8b5cf6']} label="Silk Tricolor" />
          </div>
        </Section>

        <Section title="Tipografia">
          <div className="border-chunky rounded-chunky shadow-chunky flex flex-col gap-2 bg-papel p-4 text-tinta">
            <p className="font-display text-sm font-semibold">Total</p>
            <p className="font-display text-5xl font-bold tabular-nums">R$ 1.295,00</p>
            <p className="font-display text-2xl font-semibold">Fredoka para títulos e números</p>
            <p className="text-lg font-semibold">Nunito 18 px para o texto das telas.</p>
            <p className="text-sm font-semibold text-tinta-suave">Nunito 14 px, o mínimo.</p>
          </div>
          <p className="text-base font-semibold text-texto-suave">
            Texto secundário sobre o fundo do tema.
          </p>
        </Section>

        <Section title="Paleta">
          <div className="grid grid-cols-3 gap-2">
            {SWATCHES.map((swatch) => (
              <div
                key={swatch.name}
                className={`border-chunky rounded-chunky-sm grid min-h-16 place-items-center p-1 text-center text-sm font-bold ${swatch.className}`}
              >
                {swatch.name}
              </div>
            ))}
          </div>
        </Section>

        <Section title="Marca">
          <div className="border-chunky rounded-chunky shadow-chunky grid grid-cols-2 items-center gap-4 bg-papel p-4">
            <img
              src={logoCompleto}
              alt="Logo MimooLab"
              width={486}
              height={512}
              className="w-full"
            />
            <img
              src={iconePiscando}
              alt="Vaquinha piscando"
              width={512}
              height={363}
              className="w-full"
            />
          </div>
        </Section>
      </main>

      <footer className="sticky bottom-0 bg-fundo px-4 pt-2 pb-safe">
        <Button variant="primary" size="lg" fullWidth>
          Cobrar · {cartCount} {cartCount === 1 ? 'item' : 'itens'}
        </Button>
      </footer>
    </div>
  );
}
