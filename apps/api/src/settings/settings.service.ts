import { Injectable } from '@nestjs/common';
import { DatabaseService, isoNow } from '../database/database.service';

/** Trousseau clé/valeur de paramètres globaux (ex. mode 404). */
@Injectable()
export class SettingsService {
  constructor(private readonly db: DatabaseService) {}

  get(key: string): string | null {
    return this.db.one<{ value: string }>('SELECT value FROM Settings WHERE key = ?', key)?.value ?? null;
  }

  set(key: string, value: string): void {
    const existing = this.get(key);
    if (existing === null) {
      this.db.run('INSERT INTO Settings (key, value, updated_at) VALUES (?, ?, ?)', [key, value, isoNow()]);
    } else {
      this.db.run('UPDATE Settings SET value = ?, updated_at = ? WHERE key = ?', [value, isoNow(), key]);
    }
  }

  /** Mode 404 global activé : tous les accès API sont renvoyés en 404. */
  isMaintenance404(): boolean {
    return this.get('maintenance_404') === '1';
  }

  setMaintenance404(active: boolean): void {
    this.set('maintenance_404', active ? '1' : '0');
  }
}
