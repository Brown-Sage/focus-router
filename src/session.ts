import type { SessionSettings, SessionSnapshot, Phase } from './shared/types';

const TICK_MS = 250;

function minutes(ms: number): number {
  return ms * 60_000;
}

export class SessionManager {
  private phase: Phase = 'idle';
  private running = false;
  private endsAt: number | null = null;
  private pausedRemainingMs = 0;
  private completedFocusSessions = 0;
  private settings: SessionSettings = { focusMin: 25, breakMin: 5 };
  private ticker: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly onChange: (snapshot: SessionSnapshot) => void,
    private readonly onFocusComplete?: (minutes: number) => void,
  ) {}

  getSnapshot(): SessionSnapshot {
    return {
      phase: this.phase,
      running: this.running,
      endsAt: this.endsAt,
      remainingMs: this.currentRemaining(),
      completedFocusSessions: this.completedFocusSessions,
      settings: { ...this.settings },
    };
  }

  start(): void {
    if (this.running) return;
    if (this.phase === 'idle') {
      this.enterPhase('focus');
    } else {
      this.resume();
    }
  }

  pause(): void {
    if (!this.running) return;
    this.pausedRemainingMs = this.currentRemaining();
    this.running = false;
    this.endsAt = null;
    this.stopTicker();
    this.emit();
  }

  resume(): void {
    if (this.running || this.phase === 'idle') return;
    this.enterPhase(this.phase, this.pausedRemainingMs);
  }

  reset(): void {
    this.stopTicker();
    this.phase = 'idle';
    this.running = false;
    this.endsAt = null;
    this.pausedRemainingMs = 0;
    this.emit();
  }

  skip(): void {
    if (this.phase === 'idle') return;
    if (this.phase === 'focus') {
      this.enterPhase('break');
    } else {
      this.reset();
    }
  }

  setSettings(settings: SessionSettings): void {
    const focusMin = clampMinutes(settings.focusMin);
    const breakMin = clampMinutes(settings.breakMin);
    this.settings = { focusMin, breakMin };
    this.emit();
  }

  dispose(): void {
    this.stopTicker();
  }

  private enterPhase(phase: Exclude<Phase, 'idle'>, durationMs?: number): void {
    const total =
      durationMs ?? minutes(phase === 'focus' ? this.settings.focusMin : this.settings.breakMin);
    this.phase = phase;
    this.running = true;
    this.pausedRemainingMs = 0;
    this.endsAt = Date.now() + total;
    this.startTicker();
    this.emit();
  }

  private completePhase(): void {
    if (this.phase === 'focus') {
      this.completedFocusSessions += 1;
      this.onFocusComplete?.(this.settings.focusMin);
      this.enterPhase('break');
    } else {
      this.reset();
    }
  }

  private currentRemaining(): number {
    if (this.phase === 'idle') return 0;
    if (!this.running || this.endsAt === null) return this.pausedRemainingMs;
    return Math.max(0, this.endsAt - Date.now());
  }

  private tick = (): void => {
    if (this.running && this.endsAt !== null && Date.now() >= this.endsAt) {
      this.completePhase();
      return;
    }
    this.emit();
  };

  private startTicker(): void {
    this.stopTicker();
    this.ticker = setInterval(this.tick, TICK_MS);
  }

  private stopTicker(): void {
    if (this.ticker !== null) {
      clearInterval(this.ticker);
      this.ticker = null;
    }
  }

  private emit(): void {
    this.onChange(this.getSnapshot());
  }
}

function clampMinutes(value: number): number {
  if (!Number.isFinite(value)) return 25;
  return Math.min(180, Math.max(1, Math.round(value)));
}
