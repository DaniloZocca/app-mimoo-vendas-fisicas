// Apagar os dados e "Gerenciar espaço" (passo 2.5, D-41). O plugin próprio `DataGuard`
// (android/.../DataGuardPlugin.java) chama `ActivityManager.clearApplicationUserData()`; o
// `android:manageSpaceActivity` do manifest (ManageSpaceActivity.java) abre o app com o endereço
// `mimoopdv://apagar-dados`, que chega pelo `@capacitor/app` (`getLaunchUrl` com o app fechado,
// `appUrlOpen` com ele aberto). No navegador do dev nada disso existe.
import { App as AppPlugin } from '@capacitor/app';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { DataWiper } from '@/application/ports/DataWiper';
import type { ManageSpaceRequests } from '@/application/ports/DeviceFeedback';

/** Endereço que a ManageSpaceActivity manda para a MainActivity. */
export const MANAGE_SPACE_URL = 'mimoopdv://apagar-dados';

export interface DataGuardPlugin {
  clearAppData(): Promise<void>;
}

const DataGuard = registerPlugin<DataGuardPlugin>('DataGuard');

export function createDataWiper(
  plugin: DataGuardPlugin = DataGuard,
  native: boolean = Capacitor.isNativePlatform(),
): DataWiper {
  if (!native) {
    return {
      available: false,
      wipe: () => Promise.reject(new Error('Apagar os dados só funciona no celular')),
    };
  }
  return { available: true, wipe: () => plugin.clearAppData() };
}

export interface LaunchUrlPlugin {
  getLaunchUrl(): Promise<{ url: string } | undefined>;
  addListener(
    event: 'appUrlOpen',
    listener: (event: { url: string }) => void,
  ): Promise<PluginListenerHandle>;
}

export function createManageSpaceRequests(
  plugin: LaunchUrlPlugin = AppPlugin,
  native: boolean = Capacitor.isNativePlatform(),
): ManageSpaceRequests {
  if (!native) return { listen: () => () => undefined };
  // O endereço de abertura vale o processo inteiro: só a primeira escuta o usa (StrictMode, remontar).
  let launchChecked = false;
  return {
    listen(onRequest) {
      let stopped = false;
      let handle: PluginListenerHandle | null = null;
      if (!launchChecked) {
        launchChecked = true;
        // App fechado: aberto direto pelo botão do Android.
        void plugin
          .getLaunchUrl()
          .then((launch) => {
            if (!stopped && launch?.url === MANAGE_SPACE_URL) onRequest();
          })
          .catch(() => undefined);
      }
      void plugin
        .addListener('appUrlOpen', ({ url }) => {
          if (url === MANAGE_SPACE_URL) onRequest();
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
  };
}
