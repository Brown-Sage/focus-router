import { useEffect, useState } from 'react';
import { localDayString, weekdayInitial } from '../shared/dates';
import type { StatsSnapshot } from '../shared/types';

function formatHours(minutes: number): string {
  const hours = minutes / 60;
  return hours >= 10 ? String(Math.round(hours)) : hours.toFixed(1);
}

export default function StatsView() {
  const [stats, setStats] = useState<StatsSnapshot | null>(null);

  useEffect(() => {
    window.api.getStats().then(setStats);
  }, []);

  if (stats === null) {
    return <div className="loading">Loading…</div>;
  }

  const byDay = new Map(stats.dailyTotals.map((d) => [d.day, d]));
  const week = [];
  for (let i = 6; i >= 0; i--) {
    const day = localDayString(new Date(Date.now() - i * 86_400_000));
    week.push({ day, minutes: byDay.get(day)?.minutes ?? 0 });
  }
  const maxMinutes = Math.max(...week.map((w) => w.minutes), 1);
  const today = localDayString(new Date());

  return (
    <section className="stats-view">
      <div className="chart">
        <h2>Last 7 days (minutes)</h2>
        <div className="chart-bars">
          {week.map(({ day, minutes }) => (
            <div key={day} className="chart-col">
              <span className="chart-value">{minutes > 0 ? minutes : ''}</span>
              <div
                className={`chart-bar ${day === today ? 'today' : ''}`}
                style={{ height: `${Math.max(2, (minutes / maxMinutes) * 100)}%` }}
              />
              <span className="chart-label">{weekdayInitial(day)}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="big-numbers">
        <div className="big-number">
          <span className="big-value">{stats.totalSessions}</span>
          <span className="big-label">sessions</span>
        </div>
        <div className="big-number">
          <span className="big-value">{formatHours(stats.totalFocusMinutes)}</span>
          <span className="big-label">hours focused</span>
        </div>
      </div>

      <div className="blocked-line">
        <span className="big-value">{stats.blockedAttempts}</span>
        <span className="big-label">distractions blocked</span>
      </div>
    </section>
  );
}
