import { startControlApi } from './control';
import { createHostDns } from './host-dns';
import { matchesBlocklist } from './packet';
import { DnsProxy } from './server';
import { HELPER_VERSION } from '../shared/versions';
import fs from 'node:fs';
import path from 'node:path';

const CONTROL_PORT = Number(process.env.FOCUS_ROUTER_CONTROL_PORT ?? 5354);
const DNS_PORT = Number(process.env.FOCUS_ROUTER_DNS_PORT ?? 53);
const TOKEN = process.env.FOCUS_ROUTER_TOKEN || readTokenFile();
const HEARTBEAT_TIMEOUT_MS = 15_000;
const DNS_REASSERT_MS = 30_000;
const WATCHDOG_INTERVAL_MS = 5_000;

// Windows services cannot receive env vars, so install.ps1 drops the token
// into a SYSTEM-only file next to helper.js.
function readTokenFile(): string {
  try {
    return fs.readFileSync(path.join(__dirname, 'token'), 'utf8').trim();
  } catch {
    return '';
  }
}

if (!TOKEN) {
  console.error('[helper] no token (env or token file)');
  process.exit(1);
}

interface HelperState {
  blocking: boolean;
  patterns: string[];
  lastHeartbeat: number;
  dnsApplied: boolean;
  pauseUntil: number;
  passes: Map<string, number>;
}

const state: HelperState = {
  blocking: false,
  patterns: [],
  lastHeartbeat: 0,
  dnsApplied: false,
  pauseUntil: 0,
  passes: new Map(),
};

const proxy = new DnsProxy(DNS_PORT);
const hostDns = createHostDns();

function prunePasses(now: number): void {
  for (const [domain, expiresAt] of state.passes) {
    if (expiresAt <= now) state.passes.delete(domain);
  }
}

proxy.setShouldBlock((name) => {
  if (!state.blocking) return false;
  const now = Date.now();
  prunePasses(now);
  if (now < state.pauseUntil) return false;
  if (!matchesBlocklist(name, state.patterns)) return false;
  return !matchesBlocklist(name, state.passes.keys());
});

async function stopBlocking(reason: string): Promise<void> {
  state.blocking = false;
  state.patterns = [];
  state.passes.clear();
  state.pauseUntil = 0;
  proxy.setPatterns([]);
  if (state.dnsApplied) {
    try {
      await hostDns.revert();
    } catch (err) {
      console.error(`[helper] dns revert failed (${reason}):`, err);
    }
    state.dnsApplied = false;
  }
  console.log(`[helper] blocking stopped (${reason})`);
}

async function main(): Promise<void> {
  await proxy.start();
  console.log(`[helper] dns proxy listening on 127.0.0.1:${DNS_PORT}`);

  await startControlApi(CONTROL_PORT, TOKEN, {
    getStatus: () => ({
      version: HELPER_VERSION,
      blocking: state.blocking,
      rules: proxy.getPatternCount(),
      dnsApplied: state.dnsApplied,
      uptimeSec: process.uptime(),
      totalQueries: proxy.stats.totalQueries,
      blockedQueries: proxy.stats.blockedQueries,
      pauseUntil: state.pauseUntil,
      passes: [...state.passes].map(([domain, expiresAt]) => ({ domain, expiresAt })),
    }),
    sessionStart: (domains) => {
      state.patterns = domains;
      proxy.setPatterns(domains);
      state.passes.clear();
      state.pauseUntil = 0;
      state.blocking = true;
      state.lastHeartbeat = Date.now();
      console.log(`[helper] session started with ${domains.length} rules`);
    },
    sessionStop: () => {
      void stopBlocking('session-stop');
    },
    heartbeat: () => {
      state.lastHeartbeat = Date.now();
    },
    dnsApply: async () => {
      await hostDns.apply();
      state.dnsApplied = true;
    },
    dnsRevert: async () => {
      await hostDns.revert();
      state.dnsApplied = false;
    },
    rulesUpdate: (domains) => {
      if (!state.blocking) return;
      state.patterns = domains;
      proxy.setPatterns(domains);
      console.log(`[helper] rules updated to ${domains.length}`);
    },
    domainPass: (domain, minutes) => {
      const expiresAt = Date.now() + clampMinutes(minutes) * 60_000;
      state.passes.set(domain, Math.max(expiresAt, state.passes.get(domain) ?? 0));
      console.log(`[helper] pass granted for ${domain} until ${expiresAt}`);
    },
    pausePass: (minutes) => {
      const expiresAt = Date.now() + clampMinutes(minutes) * 60_000;
      state.pauseUntil = Math.max(expiresAt, state.pauseUntil);
      console.log(`[helper] pause until ${state.pauseUntil}`);
    },
  });
  console.log(`[helper] control api listening on 127.0.0.1:${CONTROL_PORT}`);

  let lastReassert = Date.now();
  setInterval(() => {
    if (!state.blocking) return;
    const now = Date.now();

    if (now - state.lastHeartbeat > HEARTBEAT_TIMEOUT_MS) {
      console.warn('[helper] watchdog: app heartbeat lost, lifting block');
      void stopBlocking('watchdog-timeout');
      return;
    }

    if (state.dnsApplied && now - lastReassert > DNS_REASSERT_MS) {
      lastReassert = now;
      hostDns.apply().catch((err) =>
        console.error('[helper] dns reassert failed:', err),
      );
    }
  }, WATCHDOG_INTERVAL_MS);

  const shutdown = (signal: string): void => {
    console.log(`[helper] received ${signal}`);
    void stopBlocking('shutdown').finally(() => process.exit(0));
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  console.error('[helper] fatal:', err);
  process.exit(1);
});

function clampMinutes(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(60, Math.max(1, Math.round(value)));
}
