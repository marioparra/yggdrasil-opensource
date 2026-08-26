// Generates the demo dataset's placeholder images: sepia silhouette
// "portraits" and ruled-paper record "scans" for the fictional Ashford
// family. Everything is drawn procedurally in plain Node with the same
// hand-rolled PNG encoder as gen-favicon.mjs, so there are no image
// dependencies and no real photographs anywhere in the demo.
import zlib from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');

// A minimal PNG encoder, 8-bit RGB, no filtering. It's more code than
// pulling in a library but it keeps the repo dependency-free.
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
function encodePNG(w, h, rgb) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc(h * (w * 3 + 1));
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0; // filter: none
    rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

// A seeded PRNG so every run of the script produces byte-identical images,
// which keeps the generated files from churning in git.
function lcg(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 0x100000000);
}

const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

// Render a w by h image by sampling color(px, py) -> [r,g,b]. The 2x2
// supersampling is what keeps the silhouette edges from looking jagged.
function render(w, h, color) {
  const buf = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0;
      for (const [dx, dy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        const [cr, cg, cb] = color(x + dx, y + dy);
        r += cr; g += cg; b += cb;
      }
      const o = (y * w + x) * 3;
      buf[o] = Math.round(r / 4); buf[o + 1] = Math.round(g / 4); buf[o + 2] = Math.round(b / 4);
    }
  }
  return encodePNG(w, h, buf);
}

// Old-photo vignette, darkening toward the corners. This does a lot of the
// work of making a flat silhouette read as a period photograph.
function vignette(rgb, px, py, w, h) {
  const nx = (px / w) * 2 - 1, ny = (py / h) * 2 - 1;
  const d = Math.min(1, (nx * nx + ny * ny) / 2);
  return mix(rgb, [30, 24, 18], d * 0.35);
}

// One head-and-shoulders silhouette. cx/cy position the head, r is roughly
// the head radius, and the body fills from a rounded shoulder curve down
// to bottomY.
function silhouette(px, py, cx, cy, r, bottomY) {
  const dx = px - cx;
  const dy = py - cy;
  if (dx * dx + dy * dy <= r * r) return true; // head
  if (py > bottomY) return false;
  if (Math.abs(dx) <= r * 0.38 && py >= cy) return true; // neck
  // shoulders: rounded curve sloping away from the neck, filled downward
  const rx = r * 1.9, ry = r * 1.1, sy = cy + r * 1.05;
  if (Math.abs(dx) <= rx) {
    const curve = sy + ry * (1 - Math.sqrt(Math.max(0, 1 - (dx / rx) ** 2)));
    if (py >= curve) return true;
  }
  return false;
}

function portrait(w, h, bg, fg, seed) {
  const rnd = lcg(seed);
  const jx = (rnd() - 0.5) * w * 0.06;
  return render(w, h, (px, py) => {
    const grain = (rnd() - 0.5) * 10;
    let c = silhouette(px, py, w / 2 + jx, h * 0.38, h * 0.16, h) ? fg : bg;
    c = vignette(c, px, py, w, h).map((v) => Math.max(0, Math.min(255, v + grain)));
    return c;
  });
}

function group(w, h, bg, fg, seed) {
  const rnd = lcg(seed);
  const figures = [
    [w * 0.22, h * 0.42, h * 0.115], [w * 0.5, h * 0.38, h * 0.13], [w * 0.78, h * 0.43, h * 0.115],
    [w * 0.36, h * 0.6, h * 0.085], [w * 0.64, h * 0.61, h * 0.085],
  ];
  return render(w, h, (px, py) => {
    const grain = (rnd() - 0.5) * 10;
    const hit = figures.some(([cx, cy, r]) => silhouette(px, py, cx, cy, r, h * 0.86));
    let c = hit ? fg : (py > h * 0.82 ? mix(bg, fg, 0.25) : bg); // darker ground band
    c = vignette(c, px, py, w, h).map((v) => Math.max(0, Math.min(255, v + grain)));
    return c;
  });
}

function building(w, h, bg, fg, seed) {
  const rnd = lcg(seed);
  return render(w, h, (px, py) => {
    const grain = (rnd() - 0.5) * 10;
    let c = py > h * 0.78 ? mix(bg, fg, 0.3) : bg; // ground
    const inBlock = px > w * 0.18 && px < w * 0.82 && py > h * 0.36 && py < h * 0.78;
    const inGable = py > h * 0.2 && py < h * 0.36 &&
      Math.abs(px - w * 0.5) < ((py - h * 0.2) / (h * 0.16)) * w * 0.32;
    const inChimney = px > w * 0.68 && px < w * 0.73 && py > h * 0.1 && py < h * 0.3;
    if (inBlock || inGable || inChimney) {
      c = fg;
      // window grid on the main block
      const wx = (px - w * 0.18) / (w * 0.64), wy = (py - h * 0.36) / (h * 0.42);
      const col = Math.floor(wx * 7), row = Math.floor(wy * 3);
      const fx = wx * 7 - col, fy = wy * 3 - row;
      if (inBlock && fx > 0.3 && fx < 0.7 && fy > 0.25 && fy < 0.75) c = mix(fg, bg, 0.55);
    }
    c = vignette(c, px, py, w, h).map((v) => Math.max(0, Math.min(255, v + grain)));
    return c;
  });
}

// A ruled ledger page with a header band and ink dashes standing in for
// handwriting. Squint and it passes for a census scan, which is all the
// demo needs.
function documentScan(w, h, seed) {
  const paper = [232, 222, 198], line = [176, 160, 128], ink = [58, 48, 40];
  const rnd = lcg(seed);
  const rowH = h / 18;
  // Pre-plot ink dashes: per ruled row, a few segments of varying length.
  const dashes = [];
  for (let row = 3; row < 17; row++) {
    let x = w * (0.06 + rnd() * 0.05);
    while (x < w * 0.9) {
      const len = w * (0.04 + rnd() * 0.1);
      if (rnd() > 0.25) dashes.push([x, row * rowH - rowH * 0.3, len, 1.6 + rnd() * 1.4]);
      x += len + w * (0.02 + rnd() * 0.04);
    }
  }
  return render(w, h, (px, py) => {
    let c = paper;
    if (py < rowH * 2.2) c = mix(paper, line, 0.35); // header band
    const inRow = py % rowH;
    if (py > rowH * 2.2 && inRow < 1.2) c = line; // ruled lines
    if (px % (w / 4) < 1.2 && py > rowH * 2.2) c = mix(paper, line, 0.7); // column rules
    for (const [dx, dy, len, th] of dashes) {
      if (px >= dx && px <= dx + len && Math.abs(py - dy) <= th) { c = ink; break; }
    }
    // aged edges
    const nx = (px / w) * 2 - 1, ny = (py / h) * 2 - 1;
    const d = Math.min(1, (nx * nx * nx * nx + ny * ny * ny * ny));
    return mix(c, [150, 128, 96], d * 0.4);
  });
}

// The demo files themselves.
const MEDIA = join(PUBLIC, 'media');
const RECORDS = join(PUBLIC, 'record_images');
mkdirSync(MEDIA, { recursive: true });
mkdirSync(RECORDS, { recursive: true });

const sepia = [[212, 193, 164], [86, 68, 52]];
const slate = [[196, 198, 194], [70, 74, 78]];

const out = [
  ['media', 'arthur-ashford-1943.png', portrait(480, 600, ...slate, 11)],
  ['media', 'margaret-larkin-1940.png', portrait(480, 600, ...sepia, 22)],
  ['media', 'walter-ashford-1920.png', portrait(480, 600, ...sepia, 33)],
  ['media', 'josiah-ashford-1895.png', portrait(480, 600, [205, 184, 152], [72, 56, 42], 44)],
  ['media', 'ashford-family-1950.png', group(640, 480, ...sepia, 55)],
  ['media', 'fall-brook-mill-1908.png', building(640, 480, [200, 188, 166], [78, 66, 52], 66)],
  ['record_images', 'census-1920-ashford-household.png', documentScan(800, 600, 77)],
  ['record_images', 'passenger-list-1884-catalonia.png', documentScan(800, 600, 88)],
  ['record_images', 'wwi-draft-1917-bennett.png', documentScan(600, 800, 99)],
];

for (const [dir, name, png] of out) {
  writeFileSync(join(PUBLIC, dir, name), png);
  console.log(`wrote public/${dir}/${name} (${png.length} bytes)`);
}
