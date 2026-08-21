import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import path from 'node:path';

const SIZES = [16, 24, 32, 48, 64, 128, 256, 512];
const BG = [108, 92, 231];
const FG = [255, 255, 255];

function inRoundedRect(x, y, size) {
  const r = Math.round(size * 0.227);
  const dx = Math.max(r - x, x - (size - 1 - r), 0);
  const dy = Math.max(r - y, y - (size - 1 - r), 0);
  return dx * dx + dy * dy <= r * r;
}

function render(size) {
  const center = (size - 1) / 2;
  const ringOuter = size * (78 / 256);
  const ringInner = size * (54 / 256);
  const dotR = size * (20 / 256);
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const o = rowStart + 1 + x * 4;
      let px = [0, 0, 0, 0];
      if (inRoundedRect(x, y, size)) {
        const ddx = x - center;
        const ddy = y - center;
        const d = Math.sqrt(ddx * ddx + ddy * ddy);
        if ((d <= ringOuter && d >= ringInner) || d <= dotR) {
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
  return raw;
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

function encodePng(raw, size) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const outDir = path.resolve('build/icons');
mkdirSync(outDir, { recursive: true });
for (const size of SIZES) {
  const png = encodePng(render(size), size);
  const file = path.join(outDir, `${size}x${size}.png`);
  writeFileSync(file, png);
  console.log(`wrote ${file} (${png.length} bytes)`);
}
writeFileSync(path.join(outDir, 'icon.png'), readFileSync(path.join(outDir, '256x256.png')));
console.log(`wrote ${path.join(outDir, 'icon.png')} (copy of 256x256)`);
