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
}

export interface GamifySnapshot {
  xp: number;
  coins: number;
  level: number;
  levelProgress: number;
  streakDays: number;
  sessionsToday: number;
}

export interface DailyTotal {
  day: string;
  sessions: number;
  xp: number;
  minutes: number;
}

export interface StatsSnapshot {
  dailyTotals: DailyTotal[];
  totalSessions: number;
  totalFocusMinutes: number;
  blockedAttempts: number;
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
  getStats(): Promise<StatsSnapshot>;
  onUpdate(cb: (snapshot: SessionSnapshot) => void): () => void;
  onGamify(cb: (snapshot: GamifySnapshot) => void): () => void;
}
