export interface DnsQuestion {
  name: string;
  type: number;
  class: number;
}

export interface ParsedQuery {
  id: number;
  questions: DnsQuestion[];
  questionEnd: number;
}

const TYPE_A = 1;
const CLASS_IN = 1;

export function parseQuery(buf: Buffer): ParsedQuery | null {
  if (buf.length < 12) return null;
  const id = buf.readUInt16BE(0);
  const qdcount = buf.readUInt16BE(4);
  if (qdcount === 0 || qdcount > 4) return null;

  let offset = 12;
  const questions: DnsQuestion[] = [];

  for (let i = 0; i < qdcount; i++) {
    const labels: string[] = [];
    for (;;) {
      if (offset >= buf.length) return null;
      const len = buf[offset];
      if (len === 0) {
        offset += 1;
        break;
      }
      if ((len & 0xc0) !== 0) return null;
      if (offset + 1 + len > buf.length) return null;
      labels.push(buf.toString('ascii', offset + 1, offset + 1 + len));
      offset += 1 + len;
    }
    if (offset + 4 > buf.length) return null;
    const type = buf.readUInt16BE(offset);
    const klass = buf.readUInt16BE(offset + 2);
    offset += 4;
    questions.push({ name: labels.join('.').toLowerCase(), type, class: klass });
  }

  return { id, questions, questionEnd: offset };
}

export function matchPattern(
  name: string,
  patterns: Iterable<string>,
): string | null {
  for (const pattern of patterns) {
    if (pattern.startsWith('*.')) {
      const suffix = pattern.slice(2);
      if (name.length > suffix.length && name.endsWith('.' + suffix)) {
        return pattern;
      }
    } else if (name === pattern || name.endsWith('.' + pattern)) {
      return pattern;
    }
  }
  return null;
}

export function matchesBlocklist(
  name: string,
  patterns: Iterable<string>,
): boolean {
  return matchPattern(name, patterns) !== null;
}

export function buildBlockedResponse(query: Buffer, parsed: ParsedQuery): Buffer {
  const question = query.subarray(12, parsed.questionEnd);
  const first = parsed.questions[0];
  const wantsA =
    first !== undefined && first.type === TYPE_A && first.class === CLASS_IN;

  const flags = query.readUInt16BE(2);
  const responseFlags = 0x8000 | (flags & 0x7900) | 0x0080;

  const header = Buffer.alloc(12);
  header.writeUInt16BE(parsed.id, 0);
  header.writeUInt16BE(responseFlags, 2);
  header.writeUInt16BE(1, 4);
  header.writeUInt16BE(wantsA ? 1 : 0, 6);

  const parts: Buffer[] = [header, Buffer.from(question)];

  if (wantsA) {
    const answer = Buffer.alloc(16);
    answer.writeUInt16BE(0xc00c, 0);
    answer.writeUInt16BE(TYPE_A, 2);
    answer.writeUInt16BE(CLASS_IN, 4);
    answer.writeUInt32BE(5, 6);
    answer.writeUInt16BE(4, 10);
    answer.writeUInt32BE(0, 12);
    parts.push(answer);
  }

  return Buffer.concat(parts);
}
