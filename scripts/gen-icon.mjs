import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const SIZE = 256;
const CENTER = (SIZE - 1) / 2;
const BG = [108, 92, 231];
const FG = [255, 255, 255];
const CORNER_R = 58;
const RING_OUTER = 78;
const RING_INNER = 54;
const DOT_R = 20;

function inRoundedRect(x, y) {
  const dx = Math.max(CORNER_R - x, x - (SIZE - 1 - CORNER_R), 0);
  const dy = Math.max(CORNER_R - y, y - (SIZE - 1 - CORNER_R), 0);
  return dx * dx + dy * dy <= CORNER_R * CORNER_R;
}

function dist(x, y) {
  const ddx = x - CENTER;
  const ddy = y - CENTER;
  return Math.sqrt(ddx * ddx + ddy * ddy);
}

const raw = Buffer.alloc(SIZE * (SIZE * 4 + 1));
for (let y = 0; y < SIZE; y++) {
  const rowStart = y * (SIZE * 4 + 1);
  raw[rowStart] = 0;
  for (let x = 0; x < SIZE; x++) {
    const o = rowStart + 1 + x * 4;
    let px = [0, 0, 0, 0];
    if (inRoundedRect(x, y)) {
      const d = dist(x, y);
      if ((d <= RING_OUTER && d >= RING_INNER) || d <= DOT_R) {
        px = [...FG, 255];
      } else {
        px = [...BG, 255];
      }
    }
    raw[o] = px[0];
    raw[o + 1] = px[1];
    raw[o + 2] = px[2];
    raw[o + 3] = px[3];
  }
}

const CRC_TABLE = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8;
ihdr[9] = 6;

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw)),
  chunk('IEND', Buffer.alloc(0)),
]);

const outDir = path.resolve('src/assets');
mkdirSync(outDir, { recursive: true });
writeFileSync(path.join(outDir, 'icon.png'), png);
console.log(`wrote ${path.join(outDir, 'icon.png')} (${png.length} bytes)`);
