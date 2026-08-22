import { DatabaseSync } from 'node:sqlite';
import { localDayString } from './shared/dates';
import type { OutcomeCounts, PassSummary, SessionOutcome } from './shared/types';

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
      CREATE TABLE IF NOT EXISTS daily_counters (
        day TEXT NOT NULL,
        key TEXT NOT NULL,
        value INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (day, key)
      );
      CREATE TABLE IF NOT EXISTS pass_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ts INTEGER NOT NULL,
        kind TEXT NOT NULL,
        domain TEXT,
        cost INTEGER NOT NULL DEFAULT 1
      );
    `);
    try {
      this.db.exec(
        "ALTER TABLE focus_sessions ADD COLUMN outcome TEXT NOT NULL DEFAULT 'completed';",
      );
    } catch {
      // column already exists on upgraded installs
    }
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

  insertSession(
    minutes: number,
    day: string,
    outcome: SessionOutcome = 'completed',
  ): number {
    const result = this.db
      .prepare(
        'INSERT INTO focus_sessions (completed_at, day, minutes, outcome) VALUES (?, ?, ?, ?)',
      )
      .run(Date.now(), day, minutes, outcome);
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
      .prepare(
        "SELECT COUNT(*) AS n FROM focus_sessions WHERE day = ? AND outcome = 'completed'",
      )
      .get(day) as { n: number };
    return row.n;
  }

  distinctDays(limit: number): string[] {
    const rows = this.db
      .prepare(
        "SELECT DISTINCT day FROM focus_sessions WHERE outcome = 'completed' ORDER BY day DESC LIMIT ?",
      )
      .all(limit) as { day: string }[];
    return rows.map((r) => r.day);
  }

  dailyTotals(days: number): DailyTotal[] {
    return this.db
      .prepare(
        `SELECT day, COUNT(*) AS sessions, SUM(xp) AS xp, SUM(minutes) AS minutes
         FROM focus_sessions WHERE outcome = 'completed'
         GROUP BY day ORDER BY day DESC LIMIT ?`,
      )
      .all(days) as unknown as DailyTotal[];
  }

  lifetimeTotals(): LifetimeTotals {
    const row = this.db
      .prepare(
        "SELECT COUNT(*) AS sessions, COALESCE(SUM(minutes), 0) AS minutes FROM focus_sessions WHERE outcome = 'completed'",
      )
      .get() as { sessions: number; minutes: number };
    return row;
  }

  outcomeCounts(days: number): OutcomeCounts {
    const since = Date.now() - days * 86_400_000;
    const rows = this.db
      .prepare(
        `SELECT outcome, COUNT(*) AS n FROM focus_sessions
         WHERE completed_at >= ? GROUP BY outcome`,
      )
      .all(since) as { outcome: SessionOutcome; n: number }[];
    const counts: OutcomeCounts = { completed: 0, skipped: 0, abandoned: 0 };
    for (const r of rows) {
      if (r.outcome in counts) counts[r.outcome] = r.n;
    }
    return counts;
  }

  hourHistogram(days: number): number[] {
    const since = Date.now() - days * 86_400_000;
    const rows = this.db
      .prepare(
        "SELECT completed_at FROM focus_sessions WHERE outcome = 'completed' AND completed_at >= ?",
      )
      .all(since) as { completed_at: number }[];
    const buckets = new Array(24).fill(0);
    for (const r of rows) {
      buckets[new Date(r.completed_at).getHours()] += 1;
    }
    return buckets;
  }

  bumpDailyCounter(day: string, key: string, delta: number): void {
    this.db
      .prepare(
        `INSERT INTO daily_counters (day, key, value) VALUES (?, ?, ?)
         ON CONFLICT(day, key) DO UPDATE SET value = value + excluded.value`,
      )
      .run(day, key, delta);
  }

  getDailyCounter(day: string, key: string): number {
    const row = this.db
      .prepare('SELECT value FROM daily_counters WHERE day = ? AND key = ?')
      .get(day, key) as { value: number } | undefined;
    return row?.value ?? 0;
  }

  dailySeries(key: string, days: number): { day: string; value: number }[] {
    const sinceDay = localDayString(new Date(Date.now() - (days - 1) * 86_400_000));
    return this.db
      .prepare(
        'SELECT day, value FROM daily_counters WHERE key = ? AND day >= ? ORDER BY day ASC',
      )
      .all(key, sinceDay) as { day: string; value: number }[];
  }

  topSites(days: number, limit: number): { domain: string; count: number }[] {
    const sinceDay = localDayString(new Date(Date.now() - (days - 1) * 86_400_000));
    const rows = this.db
      .prepare(
        `SELECT SUBSTR(key, 7) AS domain, SUM(value) AS count
         FROM daily_counters WHERE key LIKE 'site:%' AND day >= ?
         GROUP BY key ORDER BY count DESC LIMIT ?`,
      )
      .all(sinceDay, limit) as { domain: string; count: number }[];
    return rows;
  }

  logPass(kind: 'domain' | 'pause', domain: string | null, cost: number): void {
    this.db
      .prepare('INSERT INTO pass_events (ts, kind, domain, cost) VALUES (?, ?, ?, ?)')
      .run(Date.now(), kind, domain, cost);
  }

  passSummary(): PassSummary {
    const coinsRow = this.db
      .prepare('SELECT COALESCE(SUM(cost), 0) AS total FROM pass_events')
      .get() as { total: number };
    const domains = this.db
      .prepare(
        `SELECT domain, COUNT(*) AS count FROM pass_events
         WHERE kind = 'domain' AND domain IS NOT NULL
         GROUP BY domain ORDER BY count DESC LIMIT 5`,
      )
      .all() as { domain: string; count: number }[];
    return { coinsSpent: coinsRow.total, topDomains: domains };
  }

  exportRows(): {
    ts: number;
    day: string;
    minutes: number;
    xp: number;
    coins: number;
    outcome: string;
  }[] {
    return this.db
      .prepare(
        `SELECT completed_at AS ts, day, minutes, xp, coins, outcome
         FROM focus_sessions WHERE outcome = 'completed'
         UNION ALL
         SELECT completed_at AS ts, day, minutes, 0 AS xp, 0 AS coins, outcome
         FROM focus_sessions WHERE outcome != 'completed'
         ORDER BY ts ASC`,
      )
      .all() as {
      ts: number;
      day: string;
      minutes: number;
      xp: number;
      coins: number;
      outcome: string;
    }[];
  }

  close(): void {
    this.db.close();
  }
}
