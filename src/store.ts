import { DatabaseSync } from 'node:sqlite';
import { localDayString } from './shared/dates';

export { localDayString };

export interface DailyTotal {
  day: string;
  sessions: number;
  xp: number;
  minutes: number;
}

export interface LifetimeTotals {
  sessions: number;
  minutes: number;
}

export class Store {
  private db: DatabaseSync;

  constructor(dbPath: string) {
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS focus_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        completed_at INTEGER NOT NULL,
        day TEXT NOT NULL,
        minutes INTEGER NOT NULL,
        xp INTEGER NOT NULL DEFAULT 0,
        coins INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_focus_sessions_day ON focus_sessions(day);
      CREATE TABLE IF NOT EXISTS counters (
        key TEXT PRIMARY KEY,
        value INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS custom_domains (
        domain TEXT PRIMARY KEY
      );
      CREATE TABLE IF NOT EXISTS disabled_presets (
        domain TEXT PRIMARY KEY
      );
    `);
  }

  getCustomDomains(): string[] {
    const rows = this.db
      .prepare('SELECT domain FROM custom_domains ORDER BY domain')
      .all() as { domain: string }[];
    return rows.map((r) => r.domain);
  }

  addCustomDomain(domain: string): void {
    this.db
      .prepare('INSERT OR IGNORE INTO custom_domains (domain) VALUES (?)')
      .run(domain);
  }

  removeCustomDomain(domain: string): void {
    this.db.prepare('DELETE FROM custom_domains WHERE domain = ?').run(domain);
  }

  getDisabledPresets(): string[] {
    const rows = this.db
      .prepare('SELECT domain FROM disabled_presets')
      .all() as { domain: string }[];
    return rows.map((r) => r.domain);
  }

  setPresetDisabled(domain: string, disabled: boolean): void {
    if (disabled) {
      this.db
        .prepare('INSERT OR IGNORE INTO disabled_presets (domain) VALUES (?)')
        .run(domain);
    } else {
      this.db.prepare('DELETE FROM disabled_presets WHERE domain = ?').run(domain);
    }
  }

  insertSession(minutes: number, day: string): number {
    const result = this.db
      .prepare(
        'INSERT INTO focus_sessions (completed_at, day, minutes) VALUES (?, ?, ?)',
      )
      .run(Date.now(), day, minutes);
    return Number(result.lastInsertRowid);
  }

  updateSessionReward(id: number, xp: number, coins: number): void {
    this.db
      .prepare('UPDATE focus_sessions SET xp = ?, coins = ? WHERE id = ?')
      .run(xp, coins, id);
  }

  getCounter(key: string): number {
    const row = this.db
      .prepare('SELECT value FROM counters WHERE key = ?')
      .get(key) as { value: number } | undefined;
    return row?.value ?? 0;
  }

  addCounter(key: string, delta: number): void {
    this.db
      .prepare(
        `INSERT INTO counters (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = value + excluded.value`,
      )
      .run(key, delta);
  }

  getSettingNumber(key: string): number | null {
    const row = this.db
      .prepare('SELECT value FROM counters WHERE key = ?')
      .get(`settings.${key}`) as { value: number } | undefined;
    return row === undefined ? null : row.value;
  }

  setSettingNumber(key: string, value: number): void {
    this.db
      .prepare(
        `INSERT INTO counters (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      )
      .run(`settings.${key}`, value);
  }

  getSettingString(key: string): string | null {
    const row = this.db
      .prepare('SELECT value FROM counters WHERE key = ?')
      .get(`settings.str.${key}`) as { value: string } | undefined;
    return row === undefined || typeof row.value !== 'string'
      ? null
      : row.value;
  }

  setSettingString(key: string, value: string): void {
    this.db
      .prepare(
        `INSERT INTO counters (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      )
      .run(`settings.str.${key}`, value);
  }

  sessionsOnDay(day: string): number {
    const row = this.db
      .prepare('SELECT COUNT(*) AS n FROM focus_sessions WHERE day = ?')
      .get(day) as { n: number };
    return row.n;
  }

  distinctDays(limit: number): string[] {
    const rows = this.db
      .prepare(
        'SELECT DISTINCT day FROM focus_sessions ORDER BY day DESC LIMIT ?',
      )
      .all(limit) as { day: string }[];
    return rows.map((r) => r.day);
  }

  dailyTotals(days: number): DailyTotal[] {
    return this.db
      .prepare(
        `SELECT day, COUNT(*) AS sessions, SUM(xp) AS xp, SUM(minutes) AS minutes
         FROM focus_sessions GROUP BY day ORDER BY day DESC LIMIT ?`,
      )
      .all(days) as unknown as DailyTotal[];
  }

  lifetimeTotals(): LifetimeTotals {
    const row = this.db
      .prepare('SELECT COUNT(*) AS sessions, COALESCE(SUM(minutes), 0) AS minutes FROM focus_sessions')
      .get() as { sessions: number; minutes: number };
    return row;
  }

  close(): void {
    this.db.close();
  }
}
