// Versão do app (a do package.json, posta pelo Vite no build): vai no cabeçalho `X-App-Version` do
// sync (2.3) e no "Sobre este aparelho".
declare const __APP_VERSION__: string;

export const APP_VERSION: string = __APP_VERSION__;
