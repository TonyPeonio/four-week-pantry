import type { AppData } from '../domain/types.ts';
import { backupText } from '../domain/validate.ts';

export function saveFile(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function saveBackupFile(data: AppData) {
  const now = new Date().toISOString();
  saveFile(`four-week-pantry-${now.slice(0, 10)}.json`, backupText(data, now));
}
