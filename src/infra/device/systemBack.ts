// Botão Voltar do Android pelo `@capacitor/app` oficial: ouvir o `backButton` tira do Android a ação
// padrão (fechar o app). Sair a partir de Vender só minimiza, como o botão Início. No navegador do dev
// não faz nada (o Voltar do navegador já anda no histórico do hash).
import { App as AppPlugin } from '@capacitor/app';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import type { SystemBack } from '@/application/ports/DeviceFeedback';

export interface BackButtonPlugin {
  addListener(event: 'backButton', listener: () => void): Promise<PluginListenerHandle>;
  minimizeApp(): Promise<void>;
}

export function createSystemBack(
  plugin: BackButtonPlugin = AppPlugin,
  native: boolean = Capacitor.isNativePlatform(),
): SystemBack {
  if (!native) return { listen: () => () => undefined, leaveApp: () => undefined };
  return {
    listen(onBack) {
      let stopped = false;
      let handle: PluginListenerHandle | null = null;
      void plugin
        .addListener('backButton', () => {
          onBack();
        })
        .then((h) => {
          if (stopped) void h.remove();
          else handle = h;
        });
      return () => {
        stopped = true;
        if (handle !== null) void handle.remove();
      };
    },
    leaveApp() {
      void plugin.minimizeApp().catch(() => undefined);
    },
  };
}
