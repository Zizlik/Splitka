/**
 * Vygeneruje PNG ikony aplikace (koláčový graf na teal pozadí) bez externích knihoven.
 * Spuštění: npm run icons
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, '..', 'public', 'icons');
fs.mkdirSync(OUT, { recursive: true });

// ---------- PNG encoder ----------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 4)] = 0; // filter none
    rgba.copy(raw, y * (1 + width * 4) + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- kreslení ----------

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function drawIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;
  const R = size * 0.31; // koláč
  const corner = size * 0.22;

  // barvy
  const bgTop = [15, 118, 110]; // #0f766e
  const bgBot = [13, 148, 136]; // #0d9488
  const white = [255, 255, 255];
  const slice = [153, 246, 228]; // #99f6e4

  const gap = (size * 0.012) | 0;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      // zakulacený čtverec
      const dx = Math.max(corner - x, x - (size - 1 - corner), 0);
      const dy = Math.max(corner - y, y - (size - 1 - corner), 0);
      const outside = Math.hypot(dx, dy) > corner;
      if (outside) {
        rgba[i + 3] = 0;
        continue;
      }
      const t = y / size;
      let r = lerp(bgTop[0], bgBot[0], t);
      let g = lerp(bgTop[1], bgBot[1], t);
      let b = lerp(bgTop[2], bgBot[2], t);

      const ddx = x - cx;
      const ddy = y - cy;
      const dist = Math.hypot(ddx, ddy);
      if (dist <= R) {
        // výseč 0°–120° (od 12 hodin doprava) je světlá – "odkrojený" díl
        const angle = ((Math.atan2(ddx, -ddy) * 180) / Math.PI + 360) % 360;
        const inSlice = angle >= 8 && angle <= 112 && dist > gap * 2.2;
        const c = inSlice ? slice : white;
        // jemný odskok výseče
        const off = inSlice ? size * 0.015 : 0;
        const d2 = Math.hypot(ddx - off, ddy - off * 0.6);
        if (d2 <= R) {
          r = c[0];
          g = c[1];
          b = c[2];
        }
      }
      rgba[i] = r | 0;
      rgba[i + 1] = g | 0;
      rgba[i + 2] = b | 0;
      rgba[i + 3] = 255;
    }
  }
  return encodePng(size, size, rgba);
}

for (const [name, size] of [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['apple-touch-icon.png', 180],
]) {
  fs.writeFileSync(path.join(OUT, name), drawIcon(size));
  console.log('OK', name);
}
