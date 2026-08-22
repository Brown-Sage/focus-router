import { execFile } from 'node:child_process';
import { promises as fs, realpathSync } from 'node:fs';
import { promisify } from 'node:util';
import { WindowsHostDns } from './host-dns-windows';

const execFileP = promisify(execFile);

export type DnsMode = 'resolved' | 'networkmanager' | 'resolv.conf';

export interface HostDnsLike {
  apply(): Promise<void>;
  revert(): Promise<void>;
}

export function createHostDns(): HostDnsLike {
  if (process.platform === 'win32') {
    return new WindowsHostDns();
  }
  return new LinuxHostDns();
}

interface SavedNmConnection {
  name: string;
  device: string;
  dns: string;
  ignoreAutoDns: string;
}

async function unitIsActive(unit: string): Promise<boolean> {
  try {
    await execFileP('systemctl', ['is-active', '--quiet', unit]);
    return true;
  } catch {
    return false;
  }
}

async function commandExists(cmd: string): Promise<boolean> {
  try {
    await execFileP('which', [cmd]);
    return true;
  } catch {
    return false;
  }
}

class LinuxHostDns implements HostDnsLike {
  private mode: DnsMode | null = null;
  private applied = false;
  private savedNm: SavedNmConnection[] = [];
  private savedResolvConfPath: string | null = null;
  private savedResolvConfContent: string | null = null;

  async detect(): Promise<DnsMode> {
    if (await unitIsActive('systemd-resolved')) return 'resolved';
    if ((await commandExists('nmcli')) && (await unitIsActive('NetworkManager'))) {
      return 'networkmanager';
    }
    return 'resolv.conf';
  }

  async apply(): Promise<void> {
    if (this.mode === null) {
      this.mode = await this.detect();
    }
    switch (this.mode) {
      case 'resolved':
        await this.applyResolved();
        break;
      case 'networkmanager':
        await this.applyNetworkManager();
        break;
      case 'resolv.conf':
        await this.applyResolvConf();
        break;
    }
    this.applied = true;
    console.log(`[host-dns] applied via ${this.mode}`);
  }

  async revert(): Promise<void> {
    if (!this.applied || this.mode === null) return;
    try {
      switch (this.mode) {
        case 'resolved':
          await this.revertResolved();
          break;
        case 'networkmanager':
          await this.revertNetworkManager();
          break;
        case 'resolv.conf':
          await this.revertResolvConf();
          break;
      }
      console.log(`[host-dns] reverted (${this.mode})`);
    } finally {
      this.applied = false;
    }
  }

  private async activeLinks(): Promise<string[]> {
    const { stdout } = await execFileP('resolvectl', ['status']);
    const links = [...stdout.matchAll(/Link \d+ \(([^)]+)\)/g)].map((m) => m[1]);
    return [...new Set(links)];
  }

  private async applyResolved(): Promise<void> {
    for (const link of await this.activeLinks()) {
      await execFileP('resolvectl', ['dns', link, '127.0.0.1']);
    }
  }

  private async revertResolved(): Promise<void> {
    for (const link of await this.activeLinks()) {
      try {
        await execFileP('resolvectl', ['revert', link]);
      } catch (err) {
        console.error(`[host-dns] revert failed for ${link}:`, err);
      }
    }
  }

  private async activeConnections(): Promise<SavedNmConnection[]> {
    const { stdout } = await execFileP('nmcli', [
      '-t',
      '-f',
      'NAME,DEVICE,TYPE',
      'con',
      'show',
      '--active',
    ]);
    const connections: SavedNmConnection[] = [];
    for (const line of stdout.split('\n')) {
      const parts = line.split(':');
      if (parts.length < 3) continue;
      const type = parts[2];
      if (type === 'loopback') continue;
      const name = parts.slice(0, -2).join(':');
      const device = parts[parts.length - 2];
      connections.push({ name, device, dns: '', ignoreAutoDns: '' });
    }
    return connections;
  }

  private async applyNetworkManager(): Promise<void> {
    if (!this.applied) {
      const current = await this.activeConnections();
      for (const conn of current) {
        try {
          const { stdout } = await execFileP('nmcli', [
            '-t',
            '-f',
            'ipv4.dns,ipv4.ignore-auto-dns',
            'con',
            'show',
            conn.name,
          ]);
          for (const line of stdout.split('\n')) {
            const [key, ...rest] = line.split(':');
            const value = rest.join(':').trim();
            if (key === 'ipv4.dns') conn.dns = value;
            if (key === 'ipv4.ignore-auto-dns') conn.ignoreAutoDns = value;
          }
        } catch (err) {
          console.error(`[host-dns] failed to read ${conn.name}:`, err);
        }
      }
      this.savedNm = current;
    }

    for (const conn of this.savedNm) {
      try {
        await execFileP('nmcli', [
          'con',
          'modify',
          conn.name,
          'ipv4.dns',
          '127.0.0.1',
          'ipv4.ignore-auto-dns',
          'yes',
        ]);
        await execFileP('nmcli', ['device', 'reapply', conn.device]);
      } catch (err) {
        console.error(`[host-dns] nm apply failed for ${conn.name}:`, err);
      }
    }
  }

  private async revertNetworkManager(): Promise<void> {
    for (const conn of this.savedNm) {
      try {
        await execFileP('nmcli', [
          'con',
          'modify',
          conn.name,
          'ipv4.dns',
          conn.dns,
          'ipv4.ignore-auto-dns',
          conn.ignoreAutoDns === '' ? 'no' : conn.ignoreAutoDns,
        ]);
        await execFileP('nmcli', ['device', 'reapply', conn.device]);
      } catch (err) {
        console.error(`[host-dns] nm revert failed for ${conn.name}:`, err);
      }
    }
    this.savedNm = [];
  }

  private async resolvConfPath(): Promise<string> {
    return realpathSync('/etc/resolv.conf');
  }

  private async applyResolvConf(): Promise<void> {
    const target = await this.resolvConfPath();
    if (!this.applied) {
      this.savedResolvConfPath = target;
      this.savedResolvConfContent = await fs.readFile(target, 'utf8');
    }
    await fs.writeFile(target, 'nameserver 127.0.0.1\noptions timeout:2 attempts:2\n');
  }

  private async revertResolvConf(): Promise<void> {
    if (this.savedResolvConfPath !== null && this.savedResolvConfContent !== null) {
      await fs.writeFile(this.savedResolvConfPath, this.savedResolvConfContent);
    }
    this.savedResolvConfPath = null;
    this.savedResolvConfContent = null;
  }
}
