import dgram from 'node:dgram';
import { buildBlockedResponse, matchesBlocklist, parseQuery } from './packet';

const UPSTREAMS = ['1.1.1.1', '8.8.8.8'];
const UPSTREAM_TIMEOUT_MS = 2500;
const SECONDARY_DELAY_MS = 1200;

export interface DnsProxyStats {
  totalQueries: number;
  blockedQueries: number;
}

export class DnsProxy {
  private socket: dgram.Socket | null = null;
  private patterns = new Set<string>();
  private shouldBlockFn: ((name: string) => boolean) | null = null;
  stats: DnsProxyStats = { totalQueries: 0, blockedQueries: 0 };

  constructor(private readonly port: number) {}

  setPatterns(domains: string[]): void {
    this.patterns = new Set(domains);
  }

  getPatternCount(): number {
    return this.patterns.size;
  }

  setShouldBlock(fn: (name: string) => boolean): void {
    this.shouldBlockFn = fn;
  }

  start(): Promise<void> {
    return new Promise((resolve, reject) => {
      const socket = dgram.createSocket('udp4');
      this.socket = socket;

      socket.once('error', (err) => {
        if (this.socket === socket) this.socket = null;
        reject(err);
      });

      socket.on('message', (msg, rinfo) => {
        void this.handle(msg, rinfo);
      });

      socket.bind(this.port, '127.0.0.1', () => {
        socket.removeAllListeners('error');
        socket.on('error', (err) => console.error('[dns] socket error:', err.message));
        resolve();
      });
    });
  }

  stop(): void {
    this.socket?.close();
    this.socket = null;
  }

  private async handle(msg: Buffer, rinfo: dgram.RemoteInfo): Promise<void> {
    this.stats.totalQueries += 1;

    const parsed = parseQuery(msg);
    const question = parsed?.questions[0];

    if (parsed !== null && question !== undefined && question.class === 1) {
      const blocked = this.shouldBlockFn
        ? this.shouldBlockFn(question.name)
        : matchesBlocklist(question.name, this.patterns);
      if (blocked) {
        this.stats.blockedQueries += 1;
        const response = buildBlockedResponse(msg, parsed);
        this.reply(response, rinfo);
        return;
      }
    }

    await this.forward(msg, rinfo);
  }

  private reply(msg: Buffer, rinfo: dgram.RemoteInfo): void {
    this.socket?.send(msg, rinfo.port, rinfo.address);
  }

  private forward(msg: Buffer, rinfo: dgram.RemoteInfo): Promise<void> {
    return new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          try {
            upstream.close();
          } catch {
            // already closed
          }
          resolve();
        }
      };

      const upstream = dgram.createSocket('udp4');
      upstream.on('message', (response) => {
        this.reply(response, rinfo);
        finish();
      });
      upstream.on('error', () => finish());

      try {
        upstream.send(msg, 53, UPSTREAMS[0]);
      } catch {
        finish();
        return;
      }

      const timer = setTimeout(() => {
        if (settled) return;
        try {
          upstream.send(msg, 53, UPSTREAMS[1]);
        } catch {
          finish();
        }
      }, SECONDARY_DELAY_MS);

      setTimeout(finish, UPSTREAM_TIMEOUT_MS);
    });
  }
}
