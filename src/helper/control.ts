import http from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';

export interface HelperStatus {
  blocking: boolean;
  rules: number;
  dnsApplied: boolean;
  uptimeSec: number;
  totalQueries?: number;
  blockedQueries?: number;
}

export interface ControlHandlers {
  getStatus(): HelperStatus;
  sessionStart(domains: string[]): void;
  sessionStop(): void;
  heartbeat(): void;
  dnsApply(): Promise<void>;
  dnsRevert(): Promise<void>;
}

const MAX_BODY_BYTES = 1_000_000;

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(payload);
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function startControlApi(
  port: number,
  token: string,
  handlers: ControlHandlers,
): Promise<http.Server> {
  const startedAt = Date.now();

  const server = http.createServer((req, res) => {
    void (async () => {
      try {
        const auth = req.headers.authorization ?? '';
        if (!timingSafeEqual(auth, `Bearer ${token}`)) {
          sendJson(res, 401, { error: 'unauthorized' });
          return;
        }

        switch (`${req.method} ${req.url}`) {
          case 'GET /status': {
            sendJson(res, 200, { ...handlers.getStatus(), startedAt });
            return;
          }
          case 'POST /session/start': {
            const body = JSON.parse((await readBody(req)) || '{}');
            const domains = Array.isArray(body.domains)
              ? body.domains.filter((d: unknown): d is string => typeof d === 'string')
              : [];
            handlers.sessionStart(domains);
            sendJson(res, 200, { ok: true, rules: domains.length });
            return;
          }
          case 'POST /session/stop': {
            handlers.sessionStop();
            sendJson(res, 200, { ok: true });
            return;
          }
          case 'POST /heartbeat': {
            handlers.heartbeat();
            sendJson(res, 200, { ok: true });
            return;
          }
          case 'POST /dns/apply': {
            await handlers.dnsApply();
            sendJson(res, 200, { ok: true });
            return;
          }
          case 'POST /dns/revert': {
            await handlers.dnsRevert();
            sendJson(res, 200, { ok: true });
            return;
          }
          default:
            sendJson(res, 404, { error: 'not found' });
        }
      } catch (err) {
        console.error('[control] error:', err);
        if (!res.headersSent) {
          sendJson(res, 500, { error: 'internal' });
        }
      }
    })();
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}
