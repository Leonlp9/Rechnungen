import { invoke } from '@tauri-apps/api/core';
import { save, open } from '@tauri-apps/plugin-dialog';
import { BaseDirectory, exists, remove } from '@tauri-apps/plugin-fs';
import { closeDb, getDb, schreibeAllesInDieDatei } from '@/lib/db';

/**
 * Reste des Schreibprotokolls der Datenbank. Bleiben sie beim Einspielen einer
 * Sicherung liegen, wendet SQLite sie auf die frisch eingespielte Datei an –
 * die ist danach leer, veraltet oder unlesbar.
 */
async function entferneJournalreste(): Promise<void> {
  for (const name of ['rechnungen.db-wal', 'rechnungen.db-shm']) {
    try {
      if (await exists(name, { baseDir: BaseDirectory.AppData })) {
        await remove(name, { baseDir: BaseDirectory.AppData });
      }
    } catch { /* Rust räumt dieselben Dateien noch einmal weg. */ }
  }
}

/**
 * Anmeldungen bei Google (Mail, Kalender) bleiben auf dem Gerät. Vorher lagen
 * ihre Zugangstokens im Klartext in jeder Sicherung – wer die Datei bekam,
 * konnte damit die Postfächer lesen. Nach dem Einspielen auf einem anderen
 * Gerät meldet man sich dort einmal neu an.
 */
const NICHT_SICHERN = new Set(['gmail-auth-v2', 'calendar-accounts-v1']);

function getLocalStorageData(): string {
  const data: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && !NICHT_SICHERN.has(key)) {
      data[key] = localStorage.getItem(key) ?? '';
    }
  }
  return JSON.stringify(data);
}

function restoreLocalStorageData(json: string): void {
  try {
    const data: Record<string, string> = JSON.parse(json);
    for (const [key, value] of Object.entries(data)) {
      localStorage.setItem(key, value);
    }
  } catch {
    // ignore parse errors
  }
}

export async function exportBackup(): Promise<{ success: boolean; path?: string; error?: string }> {
  try {
    const destPath = await save({
      title: 'Backup speichern',
      defaultPath: `Klevr-backup-${new Date().toISOString().slice(0, 10)}.rmbackup`,
      filters: [
        { name: 'Klevr Backup', extensions: ['rmbackup'] },
      ],
    });

    if (!destPath) return { success: false };

    // Erst alles in die Datenbankdatei schreiben – gesichert wird nur sie,
    // nicht das Schreibprotokoll daneben.
    await schreibeAllesInDieDatei();

    const localStorageJson = getLocalStorageData();
    await invoke('create_backup', {
      destPath,
      localStorageJson,
    });

    return { success: true, path: destPath };
  } catch (e) {
    return { success: false, error: String(e) };
  }
}

export async function importBackup(
  filePath?: string,
): Promise<{ success: boolean; localStorageJson?: string; error?: string }> {
  try {
    let srcPath = filePath;
    if (!srcPath) {
      const selected = await open({
        title: 'Backup laden',
        multiple: false,
        filters: [
          { name: 'Klevr Backup', extensions: ['rmbackup'] },
        ],
      });
      if (!selected) return { success: false };
      srcPath = selected as string;
    }

    // Die Kennung dieses Geräts für den Abgleich merken. Sie steht in der
    // Datenbank und käme sonst aus der Sicherung: Spielt man die Sicherung
    // eines anderen Geräts ein, hätten danach beide dieselbe Kennung und der
    // Abgleich hielte ihre Änderungen für die eigenen.
    let eigeneKennung: string | null = null;
    try {
      const { getMeta } = await import('./sync/tracking');
      eigeneKennung = await getMeta(await getDb(), 'device_id');
    } catch { /* kein Abgleich eingerichtet oder Datenbank nicht lesbar */ }

    // Die Datenbank muss zu sein, bevor ihre Datei ersetzt wird.
    await closeDb();
    await entferneJournalreste();

    const localStorageJson = await invoke<string>('restore_backup', { srcPath });
    await entferneJournalreste();
    restoreLocalStorageData(localStorageJson);

    try {
      const { getMeta, setMeta } = await import('./sync/tracking');
      const db = await getDb();
      const ausSicherung = await getMeta(db, 'device_id');
      // Nur wenn die Sicherung überhaupt eine Kennung mitbringt: dann die
      // bisherige dieses Geräts zurücksetzen – oder, auf einem frischen
      // Gerät, eine neue vergeben.
      if (ausSicherung && ausSicherung !== eigeneKennung) {
        const neu = eigeneKennung ?? crypto.randomUUID().replace(/-/g, '').slice(0, 16);
        await setMeta(db, 'device_id', neu);
      }
    } catch { /* ohne Abgleich-Tabellen gibt es nichts zu tun */ }

    return { success: true, localStorageJson };
  } catch (e) {
    return { success: false, error: String(e) };
  }
}


