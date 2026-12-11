// Genera los iconos PNG de la PWA sin dependencias (dibujo geometrico sencillo).
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
mkdirSync(out, { recursive: true });

const NAVY = [18, 40, 76];
const WHITE = [255, 255, 255];
const GREEN = [46, 160, 103];

const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4);
  c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
}
function rrect(x, y, x0, y0, x1, y1, r) {
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}
function circle(x, y, cx, cy, r) {
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}
// u, v en 0..1. s = escala del dibujo (zona segura para maskable).
function color(u, v, s, round) {
  if (round && !rrect(u, v, 0, 0, 1, 1, 0.22)) return null;
  const x = (u - 0.5) / s + 0.5;
  const y = (v - 0.5) / s + 0.5;
  if (circle(x, y, 0.33, 0.655, 0.05) || circle(x, y, 0.67, 0.655, 0.05)) return WHITE;
  if (circle(x, y, 0.33, 0.655, 0.095) || circle(x, y, 0.67, 0.655, 0.095)) return NAVY;
  if (rrect(x, y, 0.36, 0.385, 0.64, 0.47, 0.03)) return NAVY; // ventanilla
  if (rrect(x, y, 0.3, 0.33, 0.7, 0.56, 0.07)) return WHITE; // cabina
  if (rrect(x, y, 0.15, 0.47, 0.85, 0.66, 0.07)) return WHITE; // carroceria
  if (rrect(x, y, 0.3, 0.76, 0.7, 0.79, 0.015)) return GREEN; // linea
  return NAVY;
}
function png(size, { scale = 1, round = false } = {}) {
  const SS = 4;
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let py = 0; py < size; py++) {
    const row = py * (size * 4 + 1);
    raw[row] = 0;
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++)
        for (let sx = 0; sx < SS; sx++) {
          const c = color((px + (sx + 0.5) / SS) / size, (py + (sy + 0.5) / SS) / size, scale, round);
          if (c) { r += c[0]; g += c[1]; b += c[2]; a += 1; }
        }
      const o = row + 1 + px * 4;
      if (a > 0) { raw[o] = Math.round(r / a); raw[o + 1] = Math.round(g / a); raw[o + 2] = Math.round(b / a); }
      raw[o + 3] = Math.round((a / (SS * SS)) * 255);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

writeFileSync(join(out, 'icon-192.png'), png(192, { round: true }));
writeFileSync(join(out, 'icon-512.png'), png(512, { round: true }));
writeFileSync(join(out, 'icon-maskable-512.png'), png(512, { scale: 0.72 }));
writeFileSync(join(out, 'apple-touch-icon.png'), png(180));
writeFileSync(
  join(out, 'icon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <rect width="100" height="100" rx="22" fill="#12284c"/>
  <rect x="15" y="47" width="70" height="19" rx="7" fill="#fff"/>
  <rect x="30" y="33" width="40" height="23" rx="7" fill="#fff"/>
  <rect x="36" y="38.5" width="28" height="8.5" rx="3" fill="#12284c"/>
  <circle cx="33" cy="65.5" r="9.5" fill="#12284c"/><circle cx="33" cy="65.5" r="5" fill="#fff"/>
  <circle cx="67" cy="65.5" r="9.5" fill="#12284c"/><circle cx="67" cy="65.5" r="5" fill="#fff"/>
  <rect x="30" y="76" width="40" height="3" rx="1.5" fill="#2ea067"/>
</svg>
`,
);
console.log('Iconos generados en', out);
