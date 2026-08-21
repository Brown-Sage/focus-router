import { startControlApi } from './control';
import { HostDns } from './host-dns';
import { DnsProxy } from './server';

const CONTROL_PORT = Number(process.env.FOCUS_ROUTER_CONTROL_PORT ?? 5354);
const DNS_PORT = Number(process.env.FOCUS_ROUTER_DNS_PORT ?? 53);
const TOKEN = process.env.FOCUS_ROUTER_TOKEN ?? '';
const HEARTBEAT_TIMEOUT_MS = 15_000;
const DNS_REASSERT_MS = 30_000;
const WATCHDOG_INTERVAL_MS = 5_000;

if (!TOKEN) {
  console.error('[helper] FOCUS_ROUTER_TOKEN is required');
  process.exit(1);
}

interface HelperState {
  blocking: boolean;
  patterns: string[];
  lastHeartbeat: number;
  dnsApplied: boolean;
}

const state: HelperState = {
  blocking: false,
  patterns: [],
  lastHeartbeat: 0,
  dnsApplied: false,
};

const proxy = new DnsProxy(DNS_PORT);
const hostDns = new HostDns();

async function stopBlocking(reason: string): Promise<void> {
  state.blocking = false;
  state.patterns = [];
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
      blocking: state.blocking,
      rules: proxy.getPatternCount(),
      dnsApplied: state.dnsApplied,
      uptimeSec: process.uptime(),
      totalQueries: proxy.stats.totalQueries,
      blockedQueries: proxy.stats.blockedQueries,
    }),
    sessionStart: (domains) => {
      state.patterns = domains;
      proxy.setPatterns(domains);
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
