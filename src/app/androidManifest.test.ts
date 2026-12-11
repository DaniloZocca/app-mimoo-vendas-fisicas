// Manifest do Android (passo 2.5, D-41, pedido do dono): sem backup automático (o Google e o Smart
// Switch não clonam banco, device_id, token e sequência no celular novo) e o "Limpar armazenamento"
// virando "Gerenciar espaço", que abre a tela de trocar de celular.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MANAGE_SPACE_URL } from '@/infra/device/dataGuard';

const MAIN = new URL('../../android/app/src/main/', import.meta.url);

function read(path: string): string {
  return readFileSync(new URL(path, MAIN), 'utf8');
}

/** Atributos da tag `<application ...>`. */
function applicationTag(manifest: string): string {
  const match = /<application\b[^>]*>/.exec(manifest);
  if (match === null) throw new Error('manifest sem <application>');
  return match[0];
}

const DOMAINS = ['root', 'file', 'database', 'sharedpref', 'external'];

function excluded(xml: string): string[] {
  return [...xml.matchAll(/<exclude domain="([a-z_]+)" path="\." \/>/g)].map((m) => m[1] ?? '');
}

describe('AndroidManifest.xml (2.5)', () => {
  const manifest = read('AndroidManifest.xml');
  const app = applicationTag(manifest);

  it('backup automático desligado, com as regras do Android 12+ e anteriores', () => {
    expect(app).toContain('android:allowBackup="false"');
    expect(app).toContain('android:fullBackupContent="@xml/backup_rules"');
    expect(app).toContain('android:dataExtractionRules="@xml/data_extraction_rules"');
  });

  it('as regras excluem tudo, na nuvem e de celular para celular', () => {
    expect(excluded(read('res/xml/backup_rules.xml'))).toEqual(DOMAINS);
    const rules = read('res/xml/data_extraction_rules.xml');
    const cloud = /<cloud-backup>([\s\S]*?)<\/cloud-backup>/.exec(rules)?.[1] ?? '';
    const transfer = /<device-transfer>([\s\S]*?)<\/device-transfer>/.exec(rules)?.[1] ?? '';
    expect(excluded(cloud)).toEqual(DOMAINS);
    expect(excluded(transfer)).toEqual(DOMAINS);
    expect(rules).not.toContain('<include');
  });

  it('"Gerenciar espaço" abre a ManageSpaceActivity, que manda para a tela certa', () => {
    expect(app).toContain('android:manageSpaceActivity=".ManageSpaceActivity"');
    expect(manifest).toMatch(
      /<activity\s+android:name="\.ManageSpaceActivity"\s+android:exported="true"/,
    );
    const activity = read('java/br/com/mimoolab/pdv/ManageSpaceActivity.java');
    expect(activity).toContain(`"${MANAGE_SPACE_URL}"`);
    expect(activity).toContain('MainActivity.class');
  });

  it('o plugin de apagar está registrado', () => {
    expect(read('java/br/com/mimoolab/pdv/MainActivity.java')).toContain(
      'registerPlugin(DataGuardPlugin.class)',
    );
    expect(read('java/br/com/mimoolab/pdv/DataGuardPlugin.java')).toContain(
      'clearApplicationUserData()',
    );
  });
});
