export type Phase = 'idle' | 'focus' | 'break';

export interface SessionSettings {
  focusMin: number;
  breakMin: number;
}

export interface SessionSnapshot {
  phase: Phase;
  running: boolean;
  endsAt: number | null;
  remainingMs: number;
  completedFocusSessions: number;
  settings: SessionSettings;
  strict?: boolean;
}

export interface BlocklistState {
  mode: 'block' | 'allow';
  presets: Record<string, boolean>;
  custom: string[];
}

export interface ActivePass {
  domain: string;
  expiresAt: number;
}

export interface HelperStateLite {
  pauseUntil: number;
  passes: ActivePass[];
}

export interface PurchaseResult {
  ok: boolean;
  error?: string;
}

export interface GamifySnapshot {
  xp: number;
  coins: number;
  level: number;
  levelProgress: number;
  streakDays: number;
  sessionsToday: number;
  dailyGoal: number;
}

export interface DailyTotal {
  day: string;
  sessions: number;
  xp: number;
  minutes: number;
}

export interface StatsSnapshot {
  rangeDays: number;
  series: { day: string; minutes: number; blocked: number }[];
  grid: { day: string; minutes: number }[];
  totals: {
    sessions: number;
    minutes: number;
    blocked: number;
  };
  minutesDeltaPct: number | null;
  records: {
    longestStreakDays: number;
    bestDayMinutes: number;
    avgMinutesPerDay: number;
  };
  hours: number[];
  completion: { completed: number; skipped: number; abandoned: number };
  passes: { coinsSpent: number; topDomains: { domain: string; count: number }[] };
  topSites: { domain: string; count: number }[];
  hasData: boolean;
}

export type SessionOutcome = 'completed' | 'skipped' | 'abandoned';

export interface OutcomeCounts {
  completed: number;
  skipped: number;
  abandoned: number;
}

export interface PassSummary {
  coinsSpent: number;
  topDomains: { domain: string; count: number }[];
}

export interface SessionApi {
  getSnapshot(): Promise<SessionSnapshot>;
  start(): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  reset(): Promise<void>;
  skip(): Promise<void>;
  setSettings(settings: SessionSettings): Promise<void>;
  getGamify(): Promise<GamifySnapshot>;
  getStats(rangeDays?: number): Promise<StatsSnapshot>;
  getBlocklist(): Promise<BlocklistState>;
  setPresetEnabled(domain: string, enabled: boolean): Promise<void>;
  addCustomDomain(domain: string): Promise<PurchaseResult>;
  removeCustomDomain(domain: string): Promise<void>;
  buyDomainPass(domain: string): Promise<PurchaseResult>;
  buyBreakPass(): Promise<PurchaseResult>;
  setStrict(strict: boolean): Promise<void>;
  getPrefs(): Promise<{
    autostart: boolean;
    notifications: boolean;
    sounds: boolean;
    theme: string;
  }>;
  setAutostart(enabled: boolean): Promise<void>;
  setNotifications(enabled: boolean): Promise<void>;
  setSounds(enabled: boolean): Promise<void>;
  setTheme(id: string): Promise<void>;
  setSessionMode(mode: 'block' | 'allow'): Promise<void>;
  setDailyGoal(sessions: number): Promise<void>;
  exportCsv(): Promise<{ ok: boolean; path?: string }>;
  onUpdate(cb: (snapshot: SessionSnapshot) => void): () => void;
  onGamify(cb: (snapshot: GamifySnapshot) => void): () => void;
  onHelper(cb: (state: HelperStateLite) => void): () => void;
}
