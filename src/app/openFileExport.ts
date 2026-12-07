// Escolhe onde o CSV e o backup são gravados (passo 1.11, D-33): no APK, Documents/MimooPDV e o menu
// de compartilhar; no navegador, download. Os dois por import(): os plugins não entram no JS inicial.
import { Capacitor } from '@capacitor/core';
import type { FileExport } from '@/application/ports/FileExport';

export async function openFileExport(): Promise<FileExport> {
  if (Capacitor.isNativePlatform()) {
    const { openCapacitorFileExport } = await import('@/infra/files/openCapacitorFileExport');
    return openCapacitorFileExport();
  }
  const { browserDownload, createWebFileExport } = await import('@/infra/files/webFileExport');
  return createWebFileExport(browserDownload);
}
