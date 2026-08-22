import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);

const PS_TIMEOUT_MS = 20_000;

function ps(script: string): Promise<string> {
  return exec(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', script],
    { timeout: PS_TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 },
  ).then((r) => r.stdout);
}

interface SavedAdapter {
  ifIndex: number;
  alias: string;
  servers: string[];
}

interface RawServerEntry {
  InterfaceIndex: number;
  InterfaceAlias: string;
  AddressFamily: number;
  ServerAddresses: string[] | string | null;
}

function normalizeServers(value: RawServerEntry['ServerAddresses']): string[] {
  if (Array.isArray(value)) return value.filter((v) => typeof v === 'string');
  if (typeof value === 'string' && value.length > 0) return [value];
  return [];
}

export class WindowsHostDns {
  private saved = new Map<number, SavedAdapter>();
  private applied = false;

  async apply(): Promise<void> {
    const listJson = await ps(
      "$a = @(Get-NetAdapter | Where-Object { $_.Status -eq 'Up' }); " +
        'ConvertTo-Json -Compress -InputObject @($a | Select-Object Name, ifIndex)',
    );
    const adapters = parseJsonArray<{ Name: string; ifIndex: number }>(listJson);
    if (adapters.length === 0) {
      throw new Error('no active network adapters found');
    }

    for (const adapter of adapters) {
      await this.ensureSaved(adapter.ifIndex, adapter.Name);
      await ps(
        `Set-DnsClientServerAddress -InterfaceIndex ${adapter.ifIndex} ` +
          "-ServerAddresses '127.0.0.1'",
      );
    }
    this.applied = true;
    console.log(`[host-dns] applied to ${adapters.length} adapter(s)`);
  }

  async revert(): Promise<void> {
    if (!this.applied) return;
    try {
      for (const saved of this.saved.values()) {
        try {
          await this.restore(saved);
        } catch (err) {
          console.error(`[host-dns] revert failed for ${saved.alias}:`, err);
        }
      }
      console.log('[host-dns] reverted');
    } finally {
      this.saved.clear();
      this.applied = false;
    }
  }

  private async ensureSaved(ifIndex: number, alias: string): Promise<void> {
    if (this.saved.has(ifIndex)) return;
    const rawJson = await ps(
      '$s = @(Get-DnsClientServerAddress); ' +
        'ConvertTo-Json -Compress -InputObject ' +
        '@($s | Select-Object InterfaceIndex, InterfaceAlias, AddressFamily, ServerAddresses)',
    );
    const entries = parseJsonArray<RawServerEntry>(rawJson).filter(
      (e) => e.InterfaceIndex === ifIndex,
    );
    const servers = entries.flatMap((e) => normalizeServers(e.ServerAddresses));
    this.saved.set(ifIndex, { ifIndex, alias, servers });
  }

  private async restore(saved: SavedAdapter): Promise<void> {
    if (saved.servers.length === 0) {
      // Interface had no static DNS (DHCP defaults): reset instead of setting [].
      await ps(
        `Set-DnsClientServerAddress -InterfaceIndex ${saved.ifIndex} -ResetServerAddresses`,
      );
      return;
    }
    const list = saved.servers.map((s) => `'${s}'`).join(',');
    await ps(
      `Set-DnsClientServerAddress -InterfaceIndex ${saved.ifIndex} ` +
        `-ServerAddresses ${list}`,
    );
  }
}

function parseJsonArray<T>(raw: string): T[] {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return [];
  const parsed = JSON.parse(trimmed) as T | T[];
  return Array.isArray(parsed) ? parsed : [parsed];
}
