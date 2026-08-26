// Generates favicon.ico (16/32/48) and the PNG icons from the same geometry
// as public/favicon.svg. Some hosts and crawlers ignore SVG-only favicons,
// and I wanted them all to show the same tree mark the browser tab does.
// Plain Node, no image dependencies.
import zlib from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');

// Geometry mirrors public/favicon.svg (viewBox 0 0 32 32).
const NAVY = [26, 35, 50]; // #1a2332
const WHITE = [255, 255, 255];
const circles = [
  { cx: 16, cy: 9, r: 6.4 },
  { cx: 10.8, cy: 13.2, r: 5.3 },
  { cx: 21.2, cy: 13.2, r: 5.3 },
];
// Trunk: M15 14 L13.4 27 L18.6 27 L17 14 Z
const trunk = [[15, 14], [13.4, 27], [18.6, 27], [17, 14]];

function inPolygon(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function isWhite(sx, sy) {
  for (const c of circles) {
    const dx = sx - c.cx, dy = sy - c.cy;
    if (dx * dx + dy * dy <= c.r * c.r) return true;
  }
  return inPolygon(sx, sy, trunk);
}

// Render an NxN RGBA buffer. 4x4 supersampling because a 16px favicon has
// no pixels to spare for jagged edges.
function render(N) {
  const s = N / 32, SS = 4;
  const buf = Buffer.alloc(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let hits = 0;
      for (let j = 0; j < SS; j++) {
        for (let i = 0; i < SS; i++) {
          const sx = (x + (i + 0.5) / SS) / s;
          const sy = (y + (j + 0.5) / SS) / s;
          if (isWhite(sx, sy)) hits++;
        }
      }
      const cov = hits / (SS * SS);
      const o = (y * N + x) * 4;
      for (let k = 0; k < 3; k++) buf[o + k] = Math.round(NAVY[k] + (WHITE[k] - NAVY[k]) * cov);
      buf[o + 3] = 255;
    }
  }
  return buf;
}

// The same minimal PNG encoder as gen-demo-media.mjs, but RGBA.
const crcTable = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return ~c >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crc]);
}
function encodePNG(N, rgba) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(N, 0); ihdr.writeUInt32BE(N, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc(N * (N * 4 + 1));
  for (let y = 0; y < N; y++) {
    raw[y * (N * 4 + 1)] = 0; // filter: none
    rgba.copy(raw, y * (N * 4 + 1) + 1, y * N * 4, (y + 1) * N * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

// An ICO file is just a tiny directory header pointing at embedded PNGs,
// which modern Windows accepts happily.
function encodeICO(pngs) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(pngs.length, 4);
  const dir = Buffer.alloc(16 * pngs.length);
  let offset = 6 + dir.length;
  pngs.forEach((p, i) => {
    const e = i * 16;
    dir[e] = p.size >= 256 ? 0 : p.size;
    dir[e + 1] = p.size >= 256 ? 0 : p.size;
    dir[e + 2] = 0; dir[e + 3] = 0;
    dir.writeUInt16LE(1, e + 4); dir.writeUInt16LE(32, e + 6);
    dir.writeUInt32LE(p.data.length, e + 8);
    dir.writeUInt32LE(offset, e + 12);
    offset += p.data.length;
  });
  return Buffer.concat([header, dir, ...pngs.map((p) => p.data)]);
}

const icoEntries = [16, 32, 48].map((size) => ({ size, data: encodePNG(size, render(size)) }));
writeFileSync(join(PUBLIC, 'favicon.ico'), encodeICO(icoEntries));
writeFileSync(join(PUBLIC, 'favicon-32.png'), encodePNG(32, render(32)));
writeFileSync(join(PUBLIC, 'apple-touch-icon.png'), encodePNG(180, render(180)));
console.log('Wrote favicon.ico, favicon-32.png, apple-touch-icon.png to', PUBLIC);
