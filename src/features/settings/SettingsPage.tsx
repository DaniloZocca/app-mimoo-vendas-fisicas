// Tela de Ajustes (passo 1.3: "Importar catálogo"; 1.5: "Sobre este aparelho"; 1.6: contas
// bancárias; 1.10: modo Banca e Preços e custos; 1.11: Exportar e backup; 1.12: tema, tela ligada e
// vibração; 2.3: Sincronizar com o site). No modo Banca (D-32) ficam o interruptor da Banca, "Tela e toque" e "Sobre": somem
// Preços e custos, Exportar e backup, Importar catálogo e as contas bancárias.
// Carregada sob demanda (React.lazy) em #/ajustes. O arquivo vem do seletor do sistema (no Android,
// o WebView do Capacitor abre o seletor de arquivos) e é validado com Zod no caso de uso.
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import type { ImportSeedResult } from '@/application/catalog/importSeed';
import type { DevicePreferenceKey, DevicePreferences } from '@/application/device/preferences';
import { Button } from '@/ui/Button.tsx';
import { Switch } from '@/ui/Switch.tsx';
import { THEME_LABEL, THEMES, type Theme } from '@/ui/theme';
import { TabBar, type Tab } from '@/ui/TabBar.tsx';
import { BankAccountsSection, type BankAccountsSectionProps } from './BankAccountsSection.tsx';
import { importMessage, notJsonMessage, type ImportMessage } from './importMessage';

export interface SettingsPageProps extends BankAccountsSectionProps {
  readonly countProducts: () => Promise<number>;
  readonly importSeed: (input: unknown) => Promise<ImportSeedResult>;
  /** Barra de abas (1.9): Ajustes é a aba "Mais". */
  readonly onNavigate: (tab: Tab) => void;
  /** Linhas de "Sobre este aparelho" (banco, aparelho). */
  readonly about: readonly string[];
  /** Só no `npm run dev`: abre a tela /design. */
  readonly onOpenDesign?: () => void;
  /** Modo Banca (1.10, D-32): liga e desliga com 1 toque, sem PIN (decisão do dono). */
  readonly banca: boolean;
  readonly onBancaChange: (on: boolean) => void;
  readonly onOpenPricing: () => void;
  /** Exportar CSV e backup (1.11; some na Banca). */
  readonly onOpenExport: () => void;
  /** Sincronizar com o site (2.3): fica também na Banca (conectar é que só o dono faz). */
  readonly onOpenSync: () => void;
  /** Tela e toque (1.12, D-34): tema, tela ligada em Vender e vibração. */
  readonly theme: Theme;
  readonly onThemeChange: (theme: Theme) => void;
  readonly preferences: DevicePreferences;
  readonly onPreferenceChange: (key: DevicePreferenceKey, on: boolean) => void;
}

const TONE_CLASS = {
  ok: 'bg-ok text-tinta',
  erro: 'bg-erro text-tinta',
} as const;

function parseJson(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}

export default function SettingsPage({
  countProducts,
  importSeed,
  onNavigate,
  about,
  onOpenDesign,
  loadPaymentAccounts,
  saveBankAccount,
  banca,
  onBancaChange,
  onOpenPricing,
  onOpenExport,
  onOpenSync,
  theme,
  onThemeChange,
  preferences,
  onPreferenceChange,
}: SettingsPageProps) {
  const input = useRef<HTMLInputElement>(null);
  const [products, setProducts] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<ImportMessage | null>(null);

  useEffect(() => {
    let alive = true;
    void countProducts().then((n) => {
      if (alive) setProducts(n);
    });
    return () => {
      alive = false;
    };
  }, [countProducts]);

  async function onFile(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file === undefined) return;
    setBusy(true);
    setMessage(null);
    try {
      const json = parseJson(await file.text());
      if (!json.ok) {
        setMessage(notJsonMessage());
        return;
      }
      setMessage(importMessage(await importSeed(json.value)));
      setProducts(await countProducts());
    } catch (error) {
      setMessage({
        tone: 'erro',
        title: 'Não deu para importar',
        lines: [error instanceof Error ? error.message : String(error), 'Nada foi alterado.'],
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col gap-6 px-4 pt-6 pb-[calc(6.5rem+var(--safe-bottom))]">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">Ajustes</h1>
      </header>

      <section className="flex flex-col gap-3">
        <h2 className="text-2xl font-semibold">Modo Banca</h2>
        <p className="text-lg">
          {banca
            ? 'Ligado: custos, lucro, preços e lançamentos de estoque estão escondidos.'
            : 'Para quem ajuda na banca: esconde custos, lucro, preços e lançamentos de estoque.'}
        </p>
        <Button
          variant={banca ? 'neutral' : 'secondary'}
          size="lg"
          fullWidth
          aria-pressed={banca}
          onClick={() => {
            onBancaChange(!banca);
          }}
        >
          {banca ? 'Sair do modo Banca' : 'Ligar modo Banca'}
        </Button>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-2xl font-semibold">Tela e toque</h2>
        <div role="group" aria-label="Tema" className="grid grid-cols-3 gap-3">
          {THEMES.map((option) => (
            <Button
              key={option}
              variant={option === theme ? 'primary' : 'neutral'}
              size="compact"
              aria-pressed={option === theme}
              onClick={() => {
                onThemeChange(option);
              }}
            >
              {THEME_LABEL[option]}
            </Button>
          ))}
        </div>
        <Switch
          label="Manter a tela ligada"
          hint="Só na tela Vender"
          checked={preferences.keepScreenOn}
          onChange={(on) => {
            onPreferenceChange('keep_screen_on', on);
          }}
        />
        <Switch
          label="Vibrar ao tocar"
          hint="Ao somar um item e ao concluir a venda"
          checked={preferences.vibration}
          onChange={(on) => {
            onPreferenceChange('vibration', on);
          }}
        />
      </section>

      {!banca && (
        <section className="flex flex-col gap-3">
          <h2 className="text-2xl font-semibold">Preços e custos</h2>
          <p className="text-texto-suave">
            Custo de cada peça, preço sugerido, preço de venda, filamentos e parâmetros.
          </p>
          <Button variant="primary" size="lg" fullWidth onClick={onOpenPricing}>
            Preços e custos ›
          </Button>
        </section>
      )}

      {!banca && (
        <section className="flex flex-col gap-3">
          <h2 className="text-2xl font-semibold">Exportar e backup</h2>
          <p className="text-texto-suave">
            CSV das vendas para a planilha e cópia de segurança de tudo, para compartilhar.
          </p>
          <Button variant="primary" size="lg" fullWidth onClick={onOpenExport}>
            Exportar e backup ›
          </Button>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-2xl font-semibold">Site</h2>
        <p className="text-texto-suave">
          Manda vendas e estoque para o painel do site e traz preços e catálogo. Precisa de
          internet.
        </p>
        <Button size="lg" fullWidth onClick={onOpenSync}>
          Sincronizar com o site ›
        </Button>
      </section>

      {!banca && (
        <section className="flex flex-col gap-3">
          <h2 className="text-2xl font-semibold">Catálogo</h2>
          <p className="text-lg">
            {products === null
              ? 'Contando produtos…'
              : products === 0
                ? 'Nenhum produto neste aparelho.'
                : `${String(products)} ${products === 1 ? 'produto' : 'produtos'} neste aparelho.`}
          </p>
          <p className="text-texto-suave">
            Escolha o arquivo seed.json gerado a partir da planilha. Só funciona com o catálogo
            vazio.
          </p>
          <input
            ref={input}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(event) => void onFile(event)}
          />
          <Button
            variant="primary"
            size="lg"
            fullWidth
            disabled={busy || products === null || products > 0}
            onClick={() => input.current?.click()}
          >
            {busy ? 'Importando…' : 'Importar catálogo'}
          </Button>
          {message && (
            <div
              role="status"
              className={`border-chunky rounded-chunky shadow-chunky flex flex-col gap-1 p-4 ${TONE_CLASS[message.tone]}`}
            >
              <p className="font-display text-xl font-semibold">{message.title}</p>
              {message.lines.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          )}
        </section>
      )}

      {!banca && (
        <BankAccountsSection
          loadPaymentAccounts={loadPaymentAccounts}
          saveBankAccount={saveBankAccount}
        />
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-2xl font-semibold">Sobre este aparelho</h2>
        {about.map((line) => (
          <p key={line} className="text-lg">
            {line}
          </p>
        ))}
        {onOpenDesign && <Button onClick={onOpenDesign}>Ver design system</Button>}
      </section>
      <TabBar active="mais" onSelect={onNavigate} />
    </main>
  );
}
