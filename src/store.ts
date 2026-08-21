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
    `);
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
