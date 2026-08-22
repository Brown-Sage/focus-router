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
    theme: string;
  }>;
  setAutostart(enabled: boolean): Promise<void>;
  setNotifications(enabled: boolean): Promise<void>;
  setTheme(id: string): Promise<void>;
  onUpdate(cb: (snapshot: SessionSnapshot) => void): () => void;
  onGamify(cb: (snapshot: GamifySnapshot) => void): () => void;
  onHelper(cb: (state: HelperStateLite) => void): () => void;
}
