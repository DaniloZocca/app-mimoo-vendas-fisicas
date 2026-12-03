import type { CapacitorConfig } from '@capacitor/cli';

// APK Android do Mimoo PDV (CONTEXTO §4, passo 0.9). Nada de `server.url`: o app abre o build local de `dist/`,
// sem rede (modo avião).
const config: CapacitorConfig = {
  appId: 'br.com.mimoolab.pdv',
  appName: 'Mimoo PDV',
  webDir: 'dist',
  android: {
    // Sem conteúdo misto. A depuração do WebView fica no padrão do Capacitor: ligada no debug, desligada no release.
    allowMixedContent: false,
  },
  plugins: {
    SystemBars: {
      // Android 15+ é edge-to-edge. O Capacitor injeta --safe-area-inset-* com os valores certos (WebView < 140
      // erra o env()); o CSS usa var(--safe-area-inset-*, env(safe-area-inset-*)).
      insetsHandling: 'css',
      // O tema inicial (Padrão) é claro: ícones escuros desde a abertura. `applyTheme` troca no tema Noite.
      style: 'LIGHT',
    },
  },
};

export default config;
