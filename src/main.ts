import {
  app,
  BrowserWindow,
  Menu,
  Notification,
  Tray,
  dialog,
  globalShortcut,
  ipcMain,
  nativeImage,
  shell,
} from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import started from 'electron-squirrel-startup';
import iconUrl from './assets/icon.png';
import { levelForXp, abandonPenaltyDelta, longestStreakFrom, rewardForSession, streakFromDays } from './gamification';
import { SessionManager } from './session';
import { localDayString, Store } from './store';
import {
  DOH_DOMAINS,
  ALL_PRESET_DOMAINS,
  buildSessionPatterns,
  isValidDomainFormat,
  normalizeDomains,
} from './shared/blocklist';
import { HELPER_VERSION, isNewerVersion } from './shared/versions';
import { DEFAULT_THEME, isThemeId } from './ui/themes';

function sessionMode(): 'block' | 'allow' {
  return store?.getSettingString('sessionMode') === 'allow' ? 'allow' : 'block';
}

function currentSessionPatterns(): string[] {
  if (store === null) return [...ALL_PRESET_DOMAINS, ...DOH_DOMAINS];
  if (sessionMode() === 'allow') {
    // Deep focus: only custom domains resolve; helper force-blocks DoH itself.
    return normalizeDomains(store.getCustomDomains());
  }
  return buildSessionPatterns(store.getDisabledPresets(), store.getCustomDomains());
}
import type {
  GamifySnapshot,
  HelperStateLite,
  Phase,
  SessionSnapshot,
  StatsSnapshot,
} from './shared/types';

if (started) {
  app.quit();
}

const IS_WINDOWS = process.platform === 'win32';

// On Windows the privileged helper runs as a system service using this same
// executable; install.ps1 registers:
//   "Focus Router.exe" --focus-helper <ProgramData>\helper.js
// In that mode we load the helper bundle headlessly and never touch the GUI.
const HELPER_SERVICE_MODE =
  IS_WINDOWS && process.argv.includes('--focus-helper');

if (HELPER_SERVICE_MODE) {
  app.disableHardwareAcceleration();
  const bundlePath = process.argv[process.argv.indexOf('--focus-helper') + 1];
  if (!bundlePath) {
    console.error('[service] --focus-helper requires the helper bundle path');
    process.exit(1);
  }
  try {
    createRequire(__filename)(bundlePath);
  } catch (err) {
    console.error('[service] failed to start helper bundle:', err);
    process.exit(1);
  }
}

const HELPER_PORT = 5354;
const HELPER_STATUS_POLL_MS = 1000;
const HEARTBEAT_INTERVAL_MS = 5000;
const RELEASES_PAGE_URL = 'https://github.com/Brown-Sage/focus-router/releases/latest';
const LATEST_RELEASE_API =
  'https://api.github.com/repos/Brown-Sage/focus-router/releases/latest';
const UPDATE_CHECK_DELAY_MS = 5000;

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;
let helperReady = false;

class HelperClient {
  token = '';

  private async call(pathname: string, method: 'GET' | 'POST', body?: unknown): Promise<unknown> {
    const res = await fetch(`http://127.0.0.1:${HELPER_PORT}${pathname}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) throw new Error(`helper ${pathname} -> ${res.status}`);
    return res.json();
  }

  status(): Promise<unknown> {
    return this.call('/status', 'GET');
  }

  sessionStart(domains: string[], mode?: 'block' | 'allow'): Promise<unknown> {
    return this.call('/session/start', 'POST', { domains, mode });
  }

  sessionStop(): Promise<unknown> {
    return this.call('/session/stop', 'POST');
  }

  heartbeat(): Promise<unknown> {
    return this.call('/heartbeat', 'POST');
  }

  dnsApply(): Promise<unknown> {
    return this.call('/dns/apply', 'POST');
  }

  dnsRevert(): Promise<unknown> {
    return this.call('/dns/revert', 'POST');
  }

  rulesUpdate(domains: string[], mode?: 'block' | 'allow'): Promise<unknown> {
    return this.call('/rules/update', 'POST', { domains, mode });
  }

  domainPass(domain: string, minutes: number): Promise<unknown> {
    return this.call('/pass/domain', 'POST', { domain, minutes });
  }

  pausePass(minutes: number): Promise<unknown> {
    return this.call('/pass/pause', 'POST', { minutes });
  }
}

async function loadOrCreateToken(): Promise<string> {
  const tokenPath = path.join(app.getPath('userData'), 'helper-token');
  try {
    const existing = (await fs.readFile(tokenPath, 'utf8')).trim();
    if (existing.length >= 32) return existing;
  } catch {
    // first run
  }
  const token = crypto.randomBytes(32).toString('hex');
  await fs.writeFile(tokenPath, token, { mode: 0o600 });
  return token;
}

function resolveInstallScript(): string {
  const scriptName = IS_WINDOWS ? 'install.ps1' : 'install.sh';
  if (!app.isPackaged) {
    return path.join(app.getAppPath(), 'src', 'install', scriptName);
  }
  return path.join(process.resourcesPath, scriptName);
}

function runHelperInstallWindows(
  script: string,
  helperJs: string,
  token: string,
): Promise<boolean> {
  // Start-Process -Verb RunAs triggers the UAC prompt; -Wait -PassThru lets us
  // read the elevated process exit code. Exit 1223 = user declined UAC.
  const innerArgs = [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    script,
    '-ElectronExe',
    process.execPath,
    '-HelperJs',
    helperJs,
    '-Token',
    token,
  ]
    .map((a) => `'${a}'`)
    .join(',');
  const command =
    '$p = Start-Process powershell.exe -Verb RunAs -Wait -PassThru ' +
    `-ArgumentList ${innerArgs}; ` +
    'if ($p) { exit $p.ExitCode } else { exit 1223 };';
  return new Promise((resolve) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-Command', command], {
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr?.on('data', (chunk) => {
      stderr += String(chunk);
    });
    child.on('error', (err) => {
      console.error('[main] elevation launcher failed:', err);
      resolve(false);
    });
    child.on('close', (code) => {
      if (code !== 0 && code !== 1223) {
        console.error('[main] install.ps1 failed:', stderr || `exit ${code}`);
      }
      resolve(code === 0);
    });
  });
}

async function runHelperInstall(token: string): Promise<boolean> {
  const stagedHelper = path.join(os.tmpdir(), `focus-router-helper-${Date.now()}.js`);
  await fs.copyFile(path.join(__dirname, 'helper.js'), stagedHelper);

  const script = resolveInstallScript();
  if (IS_WINDOWS) {
    return runHelperInstallWindows(script, stagedHelper, token);
  }

  const args = [script, process.execPath, stagedHelper, token];

  return new Promise((resolve) => {
    const child = spawn('pkexec', args, {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    child.stderr?.on('data', (chunk) => {
      stderr += String(chunk);
    });
    child.on('error', (err) => {
      console.error('[main] pkexec failed:', err);
      resolve(false);
    });
    child.on('close', (code) => {
      if (code !== 0) console.error('[main] install script failed:', stderr);
      resolve(code === 0);
    });
  });
}

async function pollHelperStatus(attempts: number): Promise<boolean> {
  for (let i = 0; i < attempts; i++) {
    if ((await tryStatus()) !== null) return true;
    await new Promise((r) => setTimeout(r, HELPER_STATUS_POLL_MS));
  }
  return false;
}

interface HelperStatusResponse {
  version?: number;
  blockedQueries?: number;
  topBlocked?: { domain: string; count: number }[];
  pauseUntil?: number;
  passes?: { domain: string; expiresAt: number }[];
}

async function tryStatus(): Promise<HelperStatusResponse | null> {
  try {
    return (await helper.status()) as HelperStatusResponse;
  } catch {
    return null;
  }
}

async function ensureHelperReady(): Promise<boolean> {
  if (helperReady) return true;
  let status = await tryStatus();
  if (status !== null && status.version === HELPER_VERSION) {
    helperReady = true;
    return true;
  }
  if (status?.version !== undefined && status.version !== HELPER_VERSION) {
    console.warn(
      `[main] installed helper v${status.version} != app v${HELPER_VERSION}; reinstalling`,
    );
  }
  const installed = await runHelperInstall(await loadOrCreateToken());
  if (!installed) {
    dialog.showMessageBox({
      type: 'error',
      title: 'Focus Router',
      message: 'Could not install the privileged helper.',
      detail: IS_WINDOWS
        ? 'Windows needs your approval to install the Focus Router service. Approve the Administrator prompt (or retry from a focus session).'
        : 'Run manually:\n  sudo ' +
          `${resolveInstallScript()} ${process.execPath} ` +
          `${path.join(__dirname, 'helper.js')} <token-from-userData>`,
    });
    return false;
  }
  for (let i = 0; i < 5; i++) {
    status = await tryStatus();
    if (status !== null && status.version === HELPER_VERSION) break;
    await new Promise((r) => setTimeout(r, HELPER_STATUS_POLL_MS));
  }
  helperReady = status !== null && status.version === HELPER_VERSION;
  if (!helperReady && status !== null) {
    dialog.showMessageBox({
      type: 'warning',
      title: 'Focus Router',
      message: 'The privileged helper did not update.',
      detail: `Still reporting helper v${status.version ?? '?'} (expected v${HELPER_VERSION}). Restart Focus Router and approve the install prompt again.`,
    });
  }
  return helperReady;
}

// --- Session <-> blocking wiring ------------------------------------------

let store: Store | null = null;

const sessions = new SessionManager(
  (snapshot) => {
    broadcastSnapshot(snapshot);
    void handlePhaseTransition(snapshot);
  },
  (minutes) => awardSession(minutes),
);

function awardSession(minutes: number): void {
  if (store === null) return;
  const today = localDayString(new Date());
  const id = store.insertSession(minutes, today);
  const streakDays = streakFromDays(store.distinctDays(400), today);
  const reward = rewardForSession(streakDays);
  store.updateSessionReward(id, reward.xp, reward.coins);
  store.addCounter('xp', reward.xp);
  store.addCounter('coins', reward.coins);
  broadcastGamify();
}

function gamifySnapshot(): GamifySnapshot {
  if (store === null) {
    return {
      xp: 0,
      coins: 0,
      level: 1,
      levelProgress: 0,
      streakDays: 0,
      sessionsToday: 0,
      dailyGoal: 0,
    };
  }
  const xp = store.getCounter('xp');
  const coins = store.getCounter('coins');
  const today = localDayString(new Date());
  const { level, intoLevelXp, levelSpanXp } = levelForXp(xp);
  return {
    xp,
    coins,
    level,
    levelProgress: intoLevelXp / levelSpanXp,
    streakDays: streakFromDays(store.distinctDays(400), today),
    sessionsToday: store.sessionsOnDay(today),
    dailyGoal: store.getSettingNumber('dailyGoal') ?? 0,
  };
}

function broadcastGamify(): void {
  const snapshot = gamifySnapshot();
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('gamify:update', snapshot);
  }
}

let prevPhase: Phase = 'idle';
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

function startHeartbeat(): void {
  stopHeartbeat();
  heartbeatTimer = setInterval(() => {
    helper.heartbeat().catch(() => undefined);
    trackBlockedAttempts();
  }, HEARTBEAT_INTERVAL_MS);
}

let lastBlockedSeen = 0;
const lastTopSeen = new Map<string, number>();

async function trackBlockedAttempts(): Promise<void> {
  if (store === null) return;
  const status = await tryStatus();
  if (status === null) return;
  const current = status.blockedQueries ?? 0;
  const delta = current >= lastBlockedSeen ? current - lastBlockedSeen : current;
  lastBlockedSeen = current;
  if (delta > 0) {
    store.addCounter('blocked', delta);
    store.bumpDailyCounter(localDayString(new Date()), 'blocked', delta);
    const today = localDayString(new Date());
    for (const entry of status.topBlocked ?? []) {
      if (!entry.domain || !Number.isFinite(entry.count)) continue;
      const prev = lastTopSeen.get(entry.domain) ?? 0;
      const siteDelta = entry.count >= prev ? entry.count - prev : entry.count;
      lastTopSeen.set(entry.domain, entry.count);
      if (siteDelta > 0) {
        store.bumpDailyCounter(today, `site:${entry.domain}`, siteDelta);
      }
    }
  }
  broadcastHelper({
    pauseUntil: status.pauseUntil ?? 0,
    passes: status.passes ?? [],
  });
}

function broadcastHelper(state: HelperStateLite): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('helper:update', state);
  }
}

async function trackBlockedAttemptsBaseline(): Promise<void> {
  try {
    const status = (await helper.status()) as { blockedQueries?: number };
    lastBlockedSeen = status.blockedQueries ?? 0;
  } catch {
    lastBlockedSeen = 0;
  }
}

function statsSnapshot(rangeDays: number): StatsSnapshot {
  const zeroStats: StatsSnapshot = {
    rangeDays,
    series: [],
    grid: [],
    totals: { sessions: 0, minutes: 0, blocked: 0 },
    minutesDeltaPct: null,
    records: { longestStreakDays: 0, bestDayMinutes: 0, avgMinutesPerDay: 0 },
    hours: new Array(24).fill(0),
    completion: { completed: 0, skipped: 0, abandoned: 0 },
    passes: { coinsSpent: 0, topDomains: [] },
    topSites: [],
    hasData: false,
  };
  if (store === null) return zeroStats;

  const days = Math.min(Math.max(1, Math.round(rangeDays)), 365);
  const totalsByDay = new Map(
    store.dailyTotals(days * 2).map((d) => [d.day, d]),
  );
  const blockedByDay = new Map(
    store.dailySeries('blocked', days).map((r) => [r.day, r.value]),
  );

  const series: StatsSnapshot['series'] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = localDayString(new Date(Date.now() - i * 86_400_000));
    const totals = totalsByDay.get(day);
    series.push({
      day,
      minutes: totals?.minutes ?? 0,
      blocked: blockedByDay.get(day) ?? 0,
    });
  }

  let windowMinutes = 0;
  for (let i = 0; i < series.length; i++) {
    windowMinutes += series[i].minutes;
  }

  const GRID_DAYS = 119; // 17 weeks
  const gridAll = store.dailyTotals(GRID_DAYS);
  const gridMap = new Map(gridAll.map((d) => [d.day, d.minutes]));
  const grid: StatsSnapshot['grid'] = [];
  for (let i = GRID_DAYS - 1; i >= 0; i--) {
    const day = localDayString(new Date(Date.now() - i * 86_400_000));
    grid.push({ day, minutes: gridMap.get(day) ?? 0 });
  }

  let prevMinutes = 0;
  for (let i = days; i < days * 2; i++) {
    const day = localDayString(new Date(Date.now() - i * 86_400_000));
    prevMinutes += totalsByDay.get(day)?.minutes ?? 0;
  }
  const minutesDeltaPct =
    prevMinutes > 0
      ? Math.round(((windowMinutes - prevMinutes) / prevMinutes) * 100)
      : null;

  const rangeTotalsRows = series.map((s) => s.minutes);
  const bestDayMinutes = Math.max(0, ...rangeTotalsRows);

  return {
    rangeDays: days,
    series,
    grid,
    totals: {
      sessions: [...totalsByDay.values()]
        .filter((d) => d.day >= series[0]?.day)
        .reduce((a, d) => a + d.sessions, 0),
      minutes: windowMinutes,
      blocked: store.getCounter('blocked'),
    },
    minutesDeltaPct,
    records: {
      longestStreakDays: longestStreakFrom(store.distinctDays(4000)),
      bestDayMinutes,
      avgMinutesPerDay: Math.round(windowMinutes / days),
    },
    hours: store.hourHistogram(Math.min(days, 90)),
    completion: store.outcomeCounts(days),
    passes: store.passSummary(),
    topSites: store.topSites(days, 8),
    hasData:
      store.lifetimeTotals().sessions > 0 ||
      store.outcomeCounts(days).skipped + store.outcomeCounts(days).abandoned > 0,
  };
}

function stopHeartbeat(): void {
  if (heartbeatTimer !== null) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

async function handlePhaseTransition(snapshot: SessionSnapshot): Promise<void> {
  const nextPhase = snapshot.phase;
  if (prevPhase === nextPhase) return;
  const from = prevPhase;
  prevPhase = nextPhase;

  if (from === 'focus' && nextPhase === 'break') {
    notify('Focus session complete', `Take a ${snapshot.settings.breakMin} min break.`);
  } else if (from === 'break' && nextPhase === 'focus') {
    notify('Break over', 'Time to focus again.');
  } else if (from === 'break' && nextPhase === 'idle') {
    notify('Break finished', 'Ready for the next focus session.');
  }

  if (from !== 'focus' && nextPhase === 'focus') {
    const ready = await ensureHelperReady();
    if (!ready) {
      sessions.reset();
      prevPhase = 'idle';
      return;
    }
    try {
      await helper.sessionStart(currentSessionPatterns(), sessionMode());
      await helper.dnsApply();
      startHeartbeat();
      await trackBlockedAttemptsBaseline();
      console.log('[main] blocking enabled');
    } catch (err) {
      console.error('[main] failed to enable blocking:', err);
      sessions.reset();
      prevPhase = 'idle';
    }
  } else if (from === 'focus' && nextPhase !== 'focus') {
    stopHeartbeat();
    try {
      await helper.dnsRevert();
    } catch (err) {
      console.error('[main] dns revert failed:', err);
    }
    try {
      await helper.sessionStop();
    } catch (err) {
      console.error('[main] session stop failed:', err);
    }
    console.log('[main] blocking disabled');
  }
}

function broadcastSnapshot(raw: SessionSnapshot): void {
  const snapshot: SessionSnapshot = {
    ...raw,
    strict: store?.getSettingNumber('strict') === 1,
  };
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('session:update', snapshot);
  }
}

// --- Window & tray ----------------------------------------------------------

const helper = new HelperClient();

function showMainWindow(): void {
  if (mainWindow === null) {
    createWindow();
    return;
  }
  mainWindow.show();
  mainWindow.focus();
}

let lastTooltip = '';

function formatClock(ms: number): string {
  const totalSeconds = Math.ceil(ms / 1000);
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function updateTrayTooltip(): void {
  if (tray === null) return;
  const snap = sessions.getSnapshot();
  let text = 'Focus Router';
  if (snap.phase !== 'idle') {
    const remainingMs =
      snap.running && snap.endsAt !== null
        ? Math.max(0, snap.endsAt - Date.now())
        : snap.remainingMs;
    const label = snap.phase === 'focus' ? 'Focus' : 'Break';
    text = `Focus Router — ${label} ${formatClock(remainingMs)}${snap.running ? '' : ' (paused)'}`;
  }
  if (text !== lastTooltip) {
    lastTooltip = text;
    tray.setToolTip(text);
  }
}

function notify(title: string, body: string): void {
  if (!Notification.isSupported()) return;
  if (store?.getSettingNumber('notifications') === 0) return;
  const notification = new Notification({
    title,
    body,
    icon: nativeImage.createFromDataURL(iconUrl),
  });
  notification.on('click', showMainWindow);
  notification.show();
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 400,
    height: 640,
    minWidth: 360,
    minHeight: 520,
    autoHideMenuBar: true,
    backgroundColor: '#12101c',
    icon: nativeImage.createFromDataURL(iconUrl),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
    );
  }

  mainWindow.on('close', (event) => {
    if (!quitting) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function createTray(): void {
  const image = nativeImage.createFromDataURL(iconUrl).resize({ width: 24, height: 24 });
  tray = new Tray(image);
  tray.setToolTip('Focus Router');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Show Focus Router', click: showMainWindow },
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => {
          quitting = true;
          app.quit();
        },
      },
    ]),
  );
}

function scheduleUpdateCheck(): void {
  if (!app.isPackaged) return;
  setTimeout(() => void checkForAppUpdate(), UPDATE_CHECK_DELAY_MS);
}

async function checkForAppUpdate(): Promise<void> {
  try {
    const res = await fetch(LATEST_RELEASE_API, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return;
    const release = (await res.json()) as { tag_name?: string; html_url?: string };
    const latest = release.tag_name ?? '';
    if (!isNewerVersion(latest, app.getVersion())) return;
    const { response } = await dialog.showMessageBox({
      type: 'info',
      title: 'Focus Router',
      message: `Focus Router ${latest} is available`,
      detail: `You are running v${app.getVersion()}. Open the release page to download it.`,
      buttons: ['View release', 'Later'],
      defaultId: 0,
      cancelId: 1,
    });
    if (response === 0) {
      void shell.openExternal(release.html_url ?? RELEASES_PAGE_URL);
    }
  } catch (err) {
    console.error('[main] update check failed:', err);
  }
}

function penalizeStrictAbandonIfDue(): void {
  if (store === null) return;
  if (prevPhase !== 'focus') return;
  if (store.getSettingNumber('strict') !== 1) return;
  const delta = abandonPenaltyDelta(store.getCounter('coins'));
  if (delta < 0) {
    store.addCounter('coins', delta);
    notify('Strict mode abandoned', `${-delta} coins lost. Finish what you start.`);
  }
  broadcastGamify();
}

function recordFocusFailure(
  reason: 'skipped' | 'abandoned',
  snap: SessionSnapshot,
): void {
  if (store === null) return;
  const totalMs = snap.settings.focusMin * 60_000;
  const elapsedMin = Math.max(
    0,
    Math.min(snap.settings.focusMin, Math.round((totalMs - snap.remainingMs) / 60_000)),
  );
  store.insertSession(elapsedMin, localDayString(new Date()), reason);
}

function registerIpc(): void {
  ipcMain.handle('session:get', () => sessions.getSnapshot());
  ipcMain.handle('session:start', () => sessions.start());
  ipcMain.handle('session:pause', () => sessions.pause());
  ipcMain.handle('session:resume', () => sessions.resume());
  ipcMain.handle('session:reset', () => {
    const snap = sessions.getSnapshot();
    penalizeStrictAbandonIfDue();
    if (snap.phase === 'focus') recordFocusFailure('abandoned', snap);
    sessions.reset();
  });
  ipcMain.handle('session:skip', () => {
    const snap = sessions.getSnapshot();
    if (store?.getSettingNumber('strict') === 1 && snap.phase === 'focus') {
      return;
    }
    if (snap.phase === 'focus') recordFocusFailure('skipped', snap);
    sessions.skip();
  });
  ipcMain.handle('session:set-settings', (_event, settings) => {
    sessions.setSettings(settings);
    if (store !== null) {
      store.setSettingNumber('focusMin', settings.focusMin);
      store.setSettingNumber('breakMin', settings.breakMin);
    }
  });
  ipcMain.handle('gamify:get', () => gamifySnapshot());
  ipcMain.handle('stats:get', (_event, rangeDays: unknown) =>
    statsSnapshot(typeof rangeDays === 'number' ? rangeDays : 7),
  );

  ipcMain.handle('blocklist:get', () => {
    if (store === null) {
      return { mode: 'block' as const, presets: {}, custom: [] };
    }
    const disabled = new Set(store.getDisabledPresets());
    const presets: Record<string, boolean> = {};
    for (const domain of ALL_PRESET_DOMAINS) {
      presets[domain] = !disabled.has(domain);
    }
    return {
      mode: sessionMode(),
      presets,
      custom: store.getCustomDomains(),
    };
  });

  ipcMain.handle('sites:set-mode', (_event, mode: unknown) => {
    if (store === null || (mode !== 'block' && mode !== 'allow')) return;
    store.setSettingString('sessionMode', mode);
    void pushRulesIfBlocking();
  });

  ipcMain.handle('blocklist:set-preset', (_event, domain: string, enabled: boolean) => {
    if (store === null || typeof domain !== 'string') return;
    if (!ALL_PRESET_DOMAINS.includes(domain)) return;
    store.setPresetDisabled(domain, !enabled);
    void pushRulesIfBlocking();
  });

  ipcMain.handle('blocklist:add-custom', (_event, rawDomain: string) => {
    if (store === null || typeof rawDomain !== 'string') {
      return { ok: false, error: 'not ready' };
    }
    const [domain] = normalizeDomains([rawDomain]);
    if (domain === undefined || !isValidDomainFormat(domain)) {
      return { ok: false, error: 'invalid domain' };
    }
    if (ALL_PRESET_DOMAINS.includes(domain)) {
      return { ok: false, error: 'already in presets' };
    }
    const existing = store.getCustomDomains();
    if (existing.includes(domain)) {
      return { ok: false, error: 'already added' };
    }
    store.addCustomDomain(domain);
    void pushRulesIfBlocking();
    return { ok: true };
  });

  ipcMain.handle('blocklist:remove-custom', (_event, domain: string) => {
    if (store === null || typeof domain !== 'string') return;
    store.removeCustomDomain(domain);
    void pushRulesIfBlocking();
  });

  ipcMain.handle('passes:buy-domain', async (_event, rawDomain: string) => {
    if (store === null) return { ok: false, error: 'not ready' };
    const [domain] = normalizeDomains([typeof rawDomain === 'string' ? rawDomain : '']);
    if (domain === undefined || !isValidDomainFormat(domain)) {
      return { ok: false, error: 'invalid domain' };
    }
    if (store.getCounter('coins') < 1) {
      return { ok: false, error: 'not enough coins' };
    }
    if (!(await pollHelperStatus(1))) {
      const ready = await ensureHelperReady();
      if (!ready) return { ok: false, error: 'helper not running' };
    }
    try {
      await helper.domainPass(domain, DOMAIN_PASS_MINUTES);
      store.addCounter('coins', -1);
      store.logPass('domain', domain, 1);
      broadcastGamify();
      return { ok: true };
    } catch {
      return { ok: false, error: 'helper unreachable' };
    }
  });

  ipcMain.handle('passes:buy-break', async () => {
    if (store === null) return { ok: false, error: 'not ready' };
    if (store.getCounter('coins') < 1) {
      return { ok: false, error: 'not enough coins' };
    }
    try {
      await helper.pausePass(BREAK_PASS_MINUTES);
      store.addCounter('coins', -1);
      store.logPass('pause', null, 1);
      broadcastGamify();
      return { ok: true };
    } catch {
      return { ok: false, error: 'helper unreachable' };
    }
  });

  ipcMain.handle('settings:set-strict', (_event, strict: boolean) => {
    store?.setSettingNumber('strict', strict ? 1 : 0);
    broadcastSnapshot(sessions.getSnapshot());
  });

  ipcMain.handle('settings:get-prefs', () => {
    const stored = store?.getSettingString('theme');
    return {
      autostart: store?.getSettingNumber('autostart') === 1,
      notifications: store?.getSettingNumber('notifications') !== 0,
      sounds: store?.getSettingNumber('sounds') !== 0,
      theme: isThemeId(stored) ? stored : DEFAULT_THEME,
    };
  });

  ipcMain.handle('settings:set-autostart', (_event, enabled: boolean) => {
    store?.setSettingNumber('autostart', enabled ? 1 : 0);
    if (enabled) {
      app.setLoginItemSettings({ openAtLogin: true, openAsHidden: true, args: ['--hidden'] });
    } else {
      app.setLoginItemSettings({ openAtLogin: false });
    }
  });

  ipcMain.handle('settings:set-notifications', (_event, enabled: boolean) => {
    store?.setSettingNumber('notifications', enabled ? 1 : 0);
  });

  ipcMain.handle('settings:set-sounds', (_event, enabled: boolean) => {
    store?.setSettingNumber('sounds', enabled ? 1 : 0);
  });

  ipcMain.handle('settings:set-daily-goal', (_event, sessions: unknown) => {
    if (store === null || typeof sessions !== 'number') return;
    if (!Number.isFinite(sessions)) return;
    store.setSettingNumber(
      'dailyGoal',
      Math.min(12, Math.max(0, Math.round(sessions))),
    );
    broadcastGamify();
  });

  ipcMain.handle('stats:export-csv', async () => {
    if (store === null) return { ok: false };
    const { canceled, filePath } = await dialog.showSaveDialog({
      title: 'Export focus data',
      defaultPath: `focus-router-export-${localDayString(new Date())}.csv`,
      filters: [{ name: 'CSV', extensions: ['csv'] }],
    });
    if (canceled || !filePath) return { ok: false };
    const rows = store.exportRows();
    const lines = ['day,timestamp,minutes,xp,coins,outcome'];
    for (const r of rows) {
      lines.push(
        [
          r.day,
          new Date(r.ts).toISOString(),
          r.minutes,
          r.xp,
          r.coins,
          r.outcome,
        ].join(','),
      );
    }
    await fs.writeFile(filePath, lines.join('\n') + '\n', 'utf8');
    return { ok: true, path: filePath };
  });

  ipcMain.handle('settings:set-theme', (_event, id: unknown) => {
    if (isThemeId(id)) {
      store?.setSettingString('theme', id);
    }
  });
}

const DOMAIN_PASS_MINUTES = 10;
const BREAK_PASS_MINUTES = 5;

async function pushRulesIfBlocking(): Promise<void> {
  if (prevPhase !== 'focus') return;
  try {
    await helper.rulesUpdate(currentSessionPatterns(), sessionMode());
  } catch (err) {
    console.error('[main] rules update failed:', err);
  }
}

if (!HELPER_SERVICE_MODE) {
  app.whenReady().then(async () => {
    helper.token = await loadOrCreateToken();
    store = new Store(path.join(app.getPath('userData'), 'focus-router.db'));
    const savedFocus = store.getSettingNumber('focusMin');
    const savedBreak = store.getSettingNumber('breakMin');
    if (savedFocus !== null || savedBreak !== null) {
      sessions.setSettings({
        focusMin: savedFocus ?? 25,
        breakMin: savedBreak ?? 5,
      });
    }
    if (store.getSettingNumber('autostart') === 1) {
      app.setLoginItemSettings({ openAtLogin: true, openAsHidden: true, args: ['--hidden'] });
    }
    registerIpc();
    if (!process.argv.includes('--hidden') && !app.getLoginItemSettings().wasOpenedAtLogin) {
      createWindow();
    }
    createTray();
    scheduleUpdateCheck();
    registerGlobalHotkeys();
    setInterval(updateTrayTooltip, 1000);
    setTimeout(() => void weeklyReportCheck(), 20_000);
  });
}

function registerGlobalHotkeys(): void {
  try {
    const ok = globalShortcut.register('Control+Alt+F', () => {
      const snap = sessions.getSnapshot();
      if (snap.phase === 'idle') sessions.start();
      else if (snap.running) sessions.pause();
      else sessions.resume();
    });
    if (!ok) {
      console.warn('[main] Control+Alt+F is taken by another app');
    }
  } catch (err) {
    console.error('[main] hotkey registration failed:', err);
  }
}

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

// Monday-morning recap of last week's focus minutes vs the week before.
async function weeklyReportCheck(): Promise<void> {
  if (store === null || !app.isPackaged) return;
  const now = new Date();
  if (now.getDay() !== 1) return; // Mondays only

  const jan1 = new Date(now.getFullYear(), 0, 1);
  const weekNumber = Math.ceil(
    ((now.getTime() - jan1.getTime()) / 86_400_000 + jan1.getDay() + 1) / 7,
  );
  const weekKey = `${now.getFullYear()}-W${weekNumber}`;
  if (store.getSettingString('weeklyReport') === weekKey) return;

  const totals = store.dailyTotals(14).slice().reverse(); // ascending
  if (totals.length === 0) return;
  const last7 = totals.slice(-7).reduce((a, d) => a + d.minutes, 0);
  const prev7 = totals.slice(0, Math.max(0, totals.length - 7)).reduce((a, d) => a + d.minutes, 0);
  if (last7 === 0 && prev7 === 0) return;

  let detail = `You focused ${Math.round(last7 / 60)}h last week.`;
  if (prev7 > 0) {
    const pct = Math.round(((last7 - prev7) / prev7) * 100);
    detail += pct >= 0 ? ` That's ${pct}% up on the week before.` : ` ${-pct}% down on the week before — this week resets the board.`;
  }
  notify('Your focus week', detail);
  store.setSettingString('weeklyReport', weekKey);
}

let cleanupDone = false;

app.on('before-quit', (event) => {
  if (cleanupDone || prevPhase !== 'focus') {
    quitting = true;
    return;
  }
  event.preventDefault();
  const strict =
    store !== null && store.getSettingNumber('strict') === 1;
  void (async () => {
    if (strict) {
      // Quit-commit ritual: make the cost of walking away explicit.
      const { response } = await dialog.showMessageBox({
        type: 'warning',
        title: 'Focus Router',
        message: 'Abandon this focus session?',
        detail:
          'Strict mode: quitting now burns 5 coins and records the session as abandoned. Your streak survives, your pride may not.',
        buttons: ['Stay focused', 'Abandon & quit'],
        defaultId: 0,
        cancelId: 0,
      });
      if (response === 0) {
        cleanupDone = false;
        return; // user chose to stay; quit aborted
      }
    }
    cleanupDone = true;
    penalizeStrictAbandonIfDue();
    recordFocusFailure('abandoned', sessions.getSnapshot());

    const cleanup = Promise.allSettled([
      helper.dnsRevert(),
      helper.sessionStop(),
    ]);
    const timeout = new Promise<void>((resolve) => setTimeout(resolve, 2000));
    void Promise.race([cleanup, timeout]).then(() => app.exit(0));
  })();
});

app.on('window-all-closed', () => {
  // Tray app: keep running unless the user quits explicitly.
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
