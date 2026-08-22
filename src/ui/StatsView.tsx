import { useEffect, useState } from 'react';
import { localDayString, weekdayInitial } from '../shared/dates';
import type { StatsSnapshot } from '../shared/types';

type GridCell = StatsSnapshot['grid'][number];

function formatMinutes(minutes: number): string {
  if (minutes <= 0) return '0m';
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

const RANGES = [7, 30, 90];

export default function StatsView() {
  const [range, setRange] = useState<number>(7);
  const [stats, setStats] = useState<StatsSnapshot | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const [csvPath, setCsvPath] = useState<string | null>(null);

  useEffect(() => {
    window.api.getStats(range).then(setStats);
  }, [range]);

  const exportCsv = async (): Promise<void> => {
    const result = await window.api.exportCsv();
    if (result.ok && result.path) {
      setCsvPath(result.path);
    }
  };

  if (stats === null) {
    return <div className="loading">◎</div>;
  }

  if (!stats.hasData) {
    return (
      <section className="stats-view">
        <div className="card empty-stats">
          <div className="empty-mark">◎</div>
          <p>
            Finish your first focus session and this page fills up — streaks,
            prime hours, blocked distractions.
          </p>
        </div>
      </section>
    );
  }

  const maxMinutes = Math.max(...stats.series.map((s) => s.minutes), 1);
  const maxBlocked = Math.max(...stats.series.map((s) => s.blocked), 1);
  const today = localDayString(new Date());
  const n = stats.series.length;

  const linePts = stats.series
    .map(
      (s, i) =>
        `${((i + 0.5) / n) * 100},${100 - Math.min(94, (s.blocked / maxBlocked) * 90)}`,
    )
    .join(' ');

  const firstDow = (new Date(stats.grid[0].day + 'T12:00:00').getDay() + 6) % 7;
  const cols: (GridCell | null)[][] = [];
  let current: (GridCell | null)[] = new Array(firstDow).fill(null);
  for (const cell of stats.grid) {
    current.push(cell);
    if (current.length === 7) {
      cols.push(current);
      current = [];
    }
  }
  if (current.length > 0) cols.push(current);

  const gridMax = Math.max(...stats.grid.map((g) => g.minutes), 1);
  const levelFor = (m: number): number =>
    m === 0
      ? 0
      : m <= gridMax * 0.25
        ? 1
        : m <= gridMax * 0.5
          ? 2
          : m <= gridMax * 0.75
            ? 3
            : 4;

  const hourMax = Math.max(...stats.hours, 1);
  const peakIdx = stats.hours.indexOf(Math.max(...stats.hours));
  const peakLabel =
    stats.hours[peakIdx] > 0
      ? `${peakIdx}:00–${(peakIdx + 1) % 24}:00`
      : null;

  const totalOutcomes =
    stats.completion.completed + stats.completion.skipped + stats.completion.abandoned;
  const pctDone = totalOutcomes > 0 ? stats.completion.completed / totalOutcomes : 0;
  const CIRC = 2 * Math.PI * 34;

  const hoveredDay = hovered !== null ? stats.series[hovered] : null;

  return (
    <section className="stats-view">
      <div className="stats-top">
        <div className="view-switcher">
          {RANGES.map((r) => (
            <button
              key={r}
              className={range === r ? 'active' : ''}
              onClick={() => setRange(r)}
            >
              {r}d
            </button>
          ))}
        </div>
      </div>

      <div className="records">
        <div className="record-tile">
          <span className="record-value">{stats.records.longestStreakDays}</span>
          <span className="record-label">longest streak · days</span>
        </div>
        <div className="record-tile">
          <span className="record-value">{formatMinutes(stats.records.bestDayMinutes)}</span>
          <span className="record-label">best day</span>
        </div>
        <div className="record-tile">
          <span className="record-value">{formatMinutes(stats.records.avgMinutesPerDay)}</span>
          <span className="record-label">avg per day</span>
        </div>
        <div className="record-tile">
          <span className="record-value">{stats.totals.blocked}</span>
          <span className="record-label">blocked all-time</span>
        </div>
      </div>

      <div className="chart">
        <div className="chart-head">
          <h2>Focus vs distractions</h2>
          {stats.minutesDeltaPct !== null && (
            <span className={`delta ${stats.minutesDeltaPct >= 0 ? 'up' : 'down'}`}>
              {stats.minutesDeltaPct >= 0 ? '▲' : '▼'}{' '}
              {Math.abs(stats.minutesDeltaPct)}% vs prev
            </span>
          )}
        </div>
        <div className="chart-plot" onMouseLeave={() => setHovered(null)}>
          {hoveredDay && hovered !== null && (
            <div
              className="chart-tip"
              style={{ left: `${((hovered + 0.5) / n) * 100}%` }}
            >
              <b>{formatMinutes(hoveredDay.minutes)} focused</b>
              {hoveredDay.blocked > 0 && <span>{hoveredDay.blocked} blocked</span>}
              <i>
                {new Date(hoveredDay.day + 'T12:00:00').toLocaleDateString([], {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                })}
              </i>
            </div>
          )}
          <svg
            className="chart-svg"
            viewBox={`0 0 ${n * 10} 100`}
            preserveAspectRatio="none"
          >
            {stats.series.map((s, i) => (
              <rect
                key={s.day}
                x={i * 10 + 1.5}
                y={100 - (s.minutes / maxMinutes) * 92}
                width={7}
                height={(s.minutes / maxMinutes) * 92}
                rx={1.5}
                className={`bar ${s.day === today ? 'today' : ''}`}
              />
            ))}
          </svg>
          <svg
            className="blocked-svg"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            <polyline points={linePts} />
          </svg>
          <div className="hit-row">
            {stats.series.map((s, i) => (
              <div
                key={s.day}
                className="hit-cell"
                onMouseEnter={() => setHovered(i)}
              />
            ))}
          </div>
        </div>
        <div className="x-labels">
          {stats.series.map((s, i) => (
            <span key={s.day} className={showLabel(i, n) ? '' : 'ghost'}>
              {n <= 10
                ? weekdayInitial(s.day)
                : new Date(s.day + 'T12:00:00').getDate()}
            </span>
          ))}
        </div>
      </div>

      <div className="chart">
        <h2>Consistency · last 17 weeks</h2>
        <div className="contrib">
          {cols.map((week, wi) => (
            <div key={wi} className="contrib-col">
              {week.map((cell, di) =>
                cell ? (
                  <div
                    key={di}
                    className={`contrib-cell q${levelFor(cell.minutes)}`}
                    title={`${cell.day} · ${formatMinutes(cell.minutes)}`}
                  />
                ) : (
                  <div key={di} className="contrib-cell blank" />
                ),
              )}
            </div>
          ))}
        </div>
        <div className="contrib-scale">
          <span>less</span>
          {[1, 2, 3, 4].map((q) => (
            <div key={q} className={`contrib-cell q${q}`} />
          ))}
          <span>more</span>
        </div>
      </div>

      <div className="duo">
        <div className="half-card">
          <h2>Prime hours</h2>
          {peakLabel && <p className="peak-note">Peak window · {peakLabel}</p>}
          <div className="hours-strip">
            {stats.hours.map((c, h) => (
              <div key={h} className="hours-col" title={`${h}:00 — ${c} sessions`}>
                <div
                  className="hours-bar"
                  style={{
                    height: `${Math.max(c > 0 ? 9 : 2, (c / hourMax) * 100)}%`,
                    opacity: c > 0 ? 1 : 0.25,
                  }}
                />
              </div>
            ))}
          </div>
          <div className="hours-labels">
            <span>0h</span>
            <span>6h</span>
            <span>12h</span>
            <span>18h</span>
            <span>23h</span>
          </div>
        </div>

        <div className="half-card">
          <h2>Completion</h2>
          <div className="donut-row">
            <svg viewBox="0 0 80 80" className="donut">
              <circle cx="40" cy="40" r="34" className="donut-track" />
              <circle
                cx="40"
                cy="40"
                r="34"
                className="donut-fill"
                strokeDasharray={`${CIRC * pctDone} ${CIRC}`}
                transform="rotate(-90 40 40)"
              />
              <text x="40" y="45" textAnchor="middle" className="donut-pct">
                {totalOutcomes > 0 ? `${Math.round(pctDone * 100)}%` : '—'}
              </text>
            </svg>
            <div className="donut-legend">
              <span>
                <i className="ldot accent" />
                {stats.completion.completed} done
              </span>
              <span>
                <i className="ldot neutral" />
                {stats.completion.skipped} skipped
              </span>
              <span>
                <i className="ldot bad" />
                {stats.completion.abandoned} abandoned
              </span>
            </div>
          </div>
        </div>
      </div>

      {stats.topSites.length > 0 && (
        <div className="chart">
          <h2>Temptation ranking</h2>
          <div className="site-rank">
            {stats.topSites.map((s) => {
              const max = stats.topSites[0]?.count || 1;
              return (
                <div key={s.domain} className="site-rank-row">
                  <span className="site-name">{s.domain}</span>
                  <div className="site-bar">
                    <div
                      className="site-fill"
                      style={{ width: `${Math.max(4, (s.count / max) * 100)}%` }}
                    />
                  </div>
                  <span className="site-count">{s.count}</span>
                </div>
              );
            })}
          </div>
          <p className="hint">Blocked attempts per site in the selected range.</p>
        </div>
      )}

      <div className="chart">
        <h2>Coin ledger</h2>
        <div className="ledger-row">
          <span className="big-value">{stats.passes.coinsSpent}</span>
          <span className="big-label">coins spent on unblock passes</span>
        </div>
        {stats.passes.topDomains.length > 0 && (
          <div className="pass-chips">
            {stats.passes.topDomains.map((d) => (
              <span key={d.domain} className="pass-chip">
                {d.domain} ×{d.count}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="export-row">
        <button className="btn secondary small" onClick={() => void exportCsv()}>
          Export CSV
        </button>
        {csvPath && <span className="hint">Saved to {csvPath}</span>}
      </div>
    </section>
  );
}

function showLabel(i: number, n: number): boolean {
  if (n <= 10) return true;
  const step = Math.ceil(n / 8);
  return i % step === 0 || i === n - 1;
}
