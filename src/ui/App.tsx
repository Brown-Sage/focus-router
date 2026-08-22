import { useEffect, useRef, useState } from 'react';
import type {
  GamifySnapshot,
  HelperStateLite,
  SessionSnapshot,
} from '../shared/types';
import BlocklistView from './BlocklistView';
import StatsView from './StatsView';
import { playChime } from './sound';
import { DEFAULT_THEME, THEMES } from './themes';

function formatMs(ms: number): string {
  const totalSeconds = Math.ceil(ms / 1000);
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const PHASE_LABEL: Record<SessionSnapshot['phase'], string> = {
  idle: 'Ready',
  focus: 'Focus',
  break: 'Break',
};

const RING_RADIUS = 96;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function RingGradient({ id, from, to }: { id: string; from: string; to: string }) {
  return (
    <linearGradient id={id} x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style={{ stopColor: `var(${from})` }} />
      <stop offset="100%" style={{ stopColor: `var(${to})` }} />
    </linearGradient>
  );
}

function CoinIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M14.5 9.2c-.5-.8-1.4-1.2-2.5-1.2-1.7 0-3 .9-3 2s1.1 1.6 3 2 3 .9 3 2-1.3 2-3 2c-1.1 0-2-.4-2.5-1.2M12 6.5V8m0 8v1.5" />
    </svg>
  );
}

function StreakIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
      <polyline points="22 4 12 14.01 9 11.01" />
    </svg>
  );
}

export default function App() {
  const [snap, setSnap] = useState<SessionSnapshot | null>(null);
  const [gamify, setGamify] = useState<GamifySnapshot | null>(null);
  const [helperState, setHelperState] = useState<HelperStateLite>({
    pauseUntil: 0,
    passes: [],
  });
  const [now, setNow] = useState(() => Date.now());
  const [view, setView] = useState<'timer' | 'stats' | 'sites'>('timer');
  const [prefs, setPrefs] = useState<{
    autostart: boolean;
    notifications: boolean;
    sounds: boolean;
    theme: string;
  }>({ autostart: false, notifications: true, sounds: true, theme: DEFAULT_THEME });

  useEffect(() => {
    window.api.getSnapshot().then(setSnap);
    window.api.getGamify().then(setGamify);
    window.api.getPrefs().then(setPrefs);
    const unsubGamify = window.api.onGamify(setGamify);
    const unsubSession = window.api.onUpdate(setSnap);
    const unsubHelper = window.api.onHelper(setHelperState);
    return () => {
      unsubGamify();
      unsubSession();
      unsubHelper();
    };
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    for (const t of THEMES) document.body.classList.remove(`theme-${t.id}`);
    document.body.classList.add(`theme-${prefs.theme}`);
  }, [prefs.theme]);

  const prevPhaseRef = useRef<SessionSnapshot['phase'] | null>(null);
  const soundsRef = useRef(prefs.sounds);
  soundsRef.current = prefs.sounds;
  useEffect(() => {
    if (!snap) return;
    const prev = prevPhaseRef.current;
    if (prev !== null && prev !== snap.phase && soundsRef.current) {
      if (prev === 'focus' && snap.phase === 'break') playChime('focusEnd');
      else if (prev === 'break') playChime('breakEnd');
    }
    prevPhaseRef.current = snap.phase;
  }, [snap?.phase, prefs.sounds]);

  if (!snap) {
    return <div className="loading">◎</div>;
  }

  const remaining =
    snap.running && snap.endsAt !== null
      ? Math.max(0, snap.endsAt - now)
      : snap.remainingMs;

  const phaseTotalMs =
    (snap.phase === 'break' ? snap.settings.breakMin : snap.settings.focusMin) * 60_000;
  const progress = snap.phase === 'idle' ? 0 : 1 - remaining / phaseTotalMs;
  const idle = snap.phase === 'idle';

  const primaryAction = () => {
    if (idle) window.api.start();
    else if (snap.running) window.api.pause();
    else window.api.resume();
  };

  const primaryLabel = idle ? 'Start focus' : snap.running ? 'Pause' : 'Resume';
  const phaseClass = snap.phase === 'focus' ? 'focus' : snap.phase === 'break' ? 'break' : '';
  const strictFocus = snap.strict === true && snap.phase === 'focus';
  const paused =
    helperState.pauseUntil > now ||
    helperState.passes.some((p) => p.expiresAt > now);

  const ringProgress = idle ? 0 : Math.min(1, Math.max(0, progress));
  const knobAngle = -90 + ringProgress * 360;
  const knobRad = (knobAngle * Math.PI) / 180;
  const knobX = 110 + RING_RADIUS * Math.cos(knobRad);
  const knobY = 110 + RING_RADIUS * Math.sin(knobRad);
  const showKnob = !idle && ringProgress > 0.002 && ringProgress < 0.998;

  return (
    <main className="app">
      <header className="header">
        <div className="brand">
          <span className="brand-mark">◎</span>
          Focus&nbsp;<span>Router</span>
        </div>
        <div className="header-right">
          <ThemePicker
            current={prefs.theme}
            onPick={(id) => {
              setPrefs((p) => ({ ...p, theme: id }));
              void window.api.setTheme(id);
            }}
          />
          <nav className="view-switcher">
            {(['timer', 'stats', 'sites'] as const).map((v) => (
              <button
                key={v}
                className={view === v ? 'active' : ''}
                onClick={() => setView(v)}
              >
                {v[0].toUpperCase() + v.slice(1)}
              </button>
            ))}
          </nav>
        </div>
      </header>

      {view === 'stats' ? (
        <StatsView />
      ) : view === 'sites' ? (
        <BlocklistView />
      ) : (
        <>
          {paused && (
            <div className="unblocked-banner">
              Temporarily unblocked
              {helperState.pauseUntil > now &&
                ` (all sites until ${new Date(helperState.pauseUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`}
            </div>
          )}
          {helperState.passes.some((p) => p.expiresAt > now) && (
            <div className="pass-chips">
              {helperState.passes
                .filter((p) => p.expiresAt > now)
                .map((p) => (
                  <span key={p.domain} className="pass-chip">
                    {p.domain} ·{' '}
                    {new Date(p.expiresAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                ))}
            </div>
          )}

          <section className="timer">
            <div
              className={`ring-wrap ${phaseClass} ${snap.running ? 'running' : 'paused'}`}
            >
              <svg viewBox="0 0 220 220" className="ring" aria-hidden>
                <defs>
                  <RingGradient id="ring-gradient-focus" from="--ring-a" to="--ring-b" />
                  <RingGradient id="ring-gradient-break" from="--ring-break-a" to="--ring-break-b" />
                </defs>
                <circle className="ring-track" cx="110" cy="110" r={RING_RADIUS} />
                <circle
                  className="ring-fill"
                  cx="110"
                  cy="110"
                  r={RING_RADIUS}
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={RING_CIRCUMFERENCE * (1 - ringProgress)}
                />
              </svg>
              {showKnob && (
                <svg viewBox="0 0 220 220" className="ring ring-knob-layer" aria-hidden>
                  <circle className="ring-knob" cx={knobX} cy={knobY} r="5.5" />
                </svg>
              )}
              <div className="ring-center">
                <div className={`time ${snap.running ? '' : 'paused'} ${phaseClass}`}>
                  {idle ? formatMs(phaseTotalMs) : formatMs(remaining)}
                </div>
                <div className="time-sub">
                  {idle
                    ? PHASE_LABEL.idle
                    : snap.phase === 'break'
                      ? PHASE_LABEL.break
                      : snap.strict
                        ? 'Focus · strict'
                        : PHASE_LABEL.focus}
                </div>
                {!idle && (
                  <div className="time-sub">
                    {gamify?.sessionsToday ?? snap.completedFocusSessions} sessions
                    today
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className="controls">
            <button className="btn primary" onClick={primaryAction}>
              {primaryLabel}
            </button>
            {!idle && (
              <>
                <button
                  className="btn"
                  disabled={strictFocus}
                  title={strictFocus ? 'Strict mode: no skipping focus' : undefined}
                  onClick={() => window.api.skip()}
                >
                  Skip
                </button>
                <button className="btn danger" onClick={() => window.api.reset()}>
                  Reset
                </button>
              </>
            )}
          </section>

          {(gamify?.dailyGoal ?? 0) > 0 && (
            <div className="goal-row">
              <span className="goal-label">daily goal</span>
              <div className="goal-track">
                <div
                  className="goal-fill"
                  style={{
                    width: `${Math.min(
                      100,
                      ((gamify?.sessionsToday ?? 0) / (gamify?.dailyGoal || 1)) * 100,
                    )}%`,
                  }}
                />
              </div>
              <span
                className={`goal-count ${
                  (gamify?.sessionsToday ?? 0) >= (gamify?.dailyGoal ?? 1)
                    ? 'done'
                    : ''
                }`}
              >
                {Math.min(gamify?.sessionsToday ?? 0, gamify?.dailyGoal ?? 0)}/
                {gamify?.dailyGoal}
              </span>
            </div>
          )}

          {snap.phase === 'focus' && (
            <PassPanel coins={gamify?.coins ?? 0} />
          )}

          <section className="stats">
            <div className="stat-row">
              <span className="level-badge">Lv {gamify?.level ?? 1}</span>
              <div className="xp-track">
                <div
                  className="xp-fill"
                  style={{ width: `${(gamify?.levelProgress ?? 0) * 100}%` }}
                />
              </div>
              <span className="xp-label">{gamify?.xp ?? 0} XP</span>
            </div>
            <div className="stat-chips">
              <div className="chip coins">
                <CoinIcon />
                {gamify?.coins ?? 0}
                <span>coins</span>
              </div>
              <div className="chip streak">
                <StreakIcon />
                {gamify?.streakDays ?? 0}
                <span>streak</span>
              </div>
              <div className="chip today">
                <CheckIcon />
                {gamify?.sessionsToday ?? 0}
                <span>today</span>
              </div>
            </div>
          </section>

          <section className="settings">
            <h2>Durations</h2>
            <div className="settings-row">
            <label className="duration">
              Focus
              <input
                type="number"
                min={1}
                max={180}
                disabled={!idle}
                value={snap.settings.focusMin}
                onChange={(e) =>
                  window.api.setSettings({
                    ...snap.settings,
                    focusMin: Number(e.target.value),
                  })
                }
              />
              min
            </label>
            <label className="duration">
              Break
              <input
                type="number"
                min={1}
                max={60}
                disabled={!idle}
                value={snap.settings.breakMin}
                onChange={(e) =>
                  window.api.setSettings({
                    ...snap.settings,
                    breakMin: Number(e.target.value),
                  })
                }
              />
              min
            </label>
            <label className="duration">
              Goal
              <input
                type="number"
                min={0}
                max={12}
                title="Daily pomodoro goal (0 = off)"
                value={gamify?.dailyGoal ?? 0}
                onChange={(e) =>
                  void window.api.setDailyGoal(Number(e.target.value) || 0)
                }
              />
            </label>
          </div>
            {!idle && <p className="hint">Settings apply to the next phase.</p>}
            <div className="toggles">
              <Toggle
                checked={snap.strict ?? false}
                label="Strict mode — focus can't be skipped"
                onChange={(v) => window.api.setStrict(v)}
              />
              <Toggle
                checked={prefs.notifications}
                label="Notify me when a phase ends"
                onChange={(v) => {
                  setPrefs((p) => ({ ...p, notifications: v }));
                  void window.api.setNotifications(v);
                }}
              />
              <Toggle
                checked={prefs.sounds}
                label="Sounds when a phase ends"
                onChange={(v) => {
                  setPrefs((p) => ({ ...p, sounds: v }));
                  void window.api.setSounds(v);
                }}
              />
              <Toggle
                checked={prefs.autostart}
                label="Launch at login (starts in tray)"
                onChange={(v) => {
                  setPrefs((p) => ({ ...p, autostart: v }));
                  void window.api.setAutostart(v);
                }}
              />
            </div>
            <p className="hint hotkey-hint">Tip: Ctrl+Alt+F toggles focus from anywhere.</p>
          </section>
        </>
      )}
    </main>
  );
}

function ThemePicker({
  current,
  onPick,
}: {
  current: string;
  onPick: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);

  return (
    <div className="theme-picker" ref={ref}>
      <button
        className={`icon-btn ${open ? 'active' : ''}`}
        title="Themes"
        onClick={() => setOpen((o) => !o)}
      >
        <PaletteIcon />
      </button>
      {open && (
        <div className="theme-panel">
          <h2>Theme</h2>
          <div className="theme-grid">
            {THEMES.map((t) => (
              <button
                key={t.id}
                className={`theme-swatch ${t.id === current ? 'active' : ''}`}
                onClick={() => {
                  onPick(t.id);
                  setOpen(false);
                }}
              >
                <span
                  className="swatch-preview"
                  style={{
                    background: `linear-gradient(135deg, ${t.preview[0]} 15%, ${t.preview[1]} 60%, ${t.preview[2]} 100%)`,
                  }}
                />
                <span className="swatch-name">{t.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function PaletteIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
    </svg>
  );
}

function Toggle({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="strict-toggle">
      <span className="switch">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="slider" />
      </span>
      <span className="switch-label">{label}</span>
    </label>
  );
}

function PassPanel({ coins }: { coins: number }) {
  const [domain, setDomain] = useState('');
  const [message, setMessage] = useState('');
  const disabled = coins < 1;

  return (
    <section className="pass-panel">
      <h2>Spend a coin</h2>
      <div className="add-row">
        <input
          type="text"
          placeholder="allow one site, e.g. stackoverflow.com"
          value={domain}
          disabled={disabled}
          onChange={(e) => setDomain(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              void window.api.buyDomainPass(domain).then((r) => {
                setMessage(r.ok ? `Allowed ${domain.trim().toLowerCase()} for 10 min` : r.error ?? 'failed');
                if (r.ok) setDomain('');
              });
            }
          }}
        />
        <button
          className="btn small"
          disabled={disabled}
          onClick={() =>
            void window.api.buyDomainPass(domain).then((r) => {
              setMessage(
                r.ok
                  ? `Allowed ${domain.trim().toLowerCase()} for 10 min`
                  : r.error ?? 'failed',
              );
              if (r.ok) setDomain('');
            })
          }
        >
          +10 min pass
        </button>
      </div>
      <button
        className="btn secondary full-width"
        disabled={disabled}
        onClick={() =>
          void window.api.buyBreakPass().then((r) => {
            setMessage(r.ok ? 'All blocking paused for 5 min' : r.error ?? 'failed');
          })
        }
      >
        Pause all blocking · 5 min
      </button>
      {message !== '' && <p className="hint">{message}</p>}
    </section>
  );
}
