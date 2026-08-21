import { useEffect, useState } from 'react';
import type {
  GamifySnapshot,
  HelperStateLite,
  SessionSnapshot,
} from '../shared/types';
import BlocklistView from './BlocklistView';
import StatsView from './StatsView';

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

export default function App() {
  const [snap, setSnap] = useState<SessionSnapshot | null>(null);
  const [gamify, setGamify] = useState<GamifySnapshot | null>(null);
  const [helperState, setHelperState] = useState<HelperStateLite>({
    pauseUntil: 0,
    passes: [],
  });
  const [now, setNow] = useState(() => Date.now());
  const [view, setView] = useState<'timer' | 'stats' | 'sites'>('timer');

  useEffect(() => {
    window.api.getSnapshot().then(setSnap);
    window.api.getGamify().then(setGamify);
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

  if (!snap) {
    return <div className="loading">Loading…</div>;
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

  return (
    <main className="app">
      <header className="header">
        <span className={`phase-chip ${phaseClass}`}>{PHASE_LABEL[snap.phase]}</span>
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
            <div className={`time ${snap.running ? '' : 'paused'} ${phaseClass}`}>
              {idle ? formatMs(phaseTotalMs) : formatMs(remaining)}
            </div>
            <div className="progress-track">
              <div
                className="progress-fill"
                style={{ width: `${Math.min(100, progress * 100)}%` }}
              />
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
            <div className="stat-row secondary">
              <span>{gamify?.coins ?? 0} coins</span>
              <span>{gamify?.streakDays ?? 0}-day streak</span>
              <span>{gamify?.sessionsToday ?? 0} today</span>
            </div>
          </section>

          <section className="settings">
            <h2>Durations</h2>
            <div className="settings-row">
              <label>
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
              <label>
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
            </div>
            {!idle && <p className="hint">Settings apply to the next phase.</p>}
            <label className="toggle strict-toggle">
              <input
                type="checkbox"
                checked={snap.strict ?? false}
                onChange={(e) => window.api.setStrict(e.target.checked)}
              />
              <span>Strict mode (no skipping focus)</span>
            </label>
          </section>
        </>
      )}
    </main>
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
