// Layout for the "whole family" view. The thing I learned the hard way here
// is that a family file is not a tree. Marriages keep joining separate
// bloodlines, so one person's ancestors climb to lots of different roots,
// which makes the data a many-rooted DAG. You cannot draw that with nested
// ul/li where every node hangs under exactly one parent, so I lay it out the
// way proper graph drawers do: give everyone a generation band (longest
// ancestor chain), sort within each band to reduce crossings, then relax the
// bands so parents sit roughly above their children. The component draws the
// connectors itself in SVG.
//
// I kept this file free of React on purpose (it just takes accessor
// functions that return id arrays), so I can test the layout in plain Node
// against the raw GEDCOM.

export const BOX_W = 168;
export const BOX_H = 52;
const COUPLE_GAP = 12;   // gap between two spouses in a couple
const UNIT_GAP = 30;     // gap between neighbouring couples/people in a band
const BAND_PITCH = 150;  // vertical distance between generation bands
const PAD = 48;

// Labels for the little relation pill on each node. Shared between the web
// view and the hourglass so they never drift apart. Direct ancestors get
// their own label for a subtle reason: your parents and grandparents are
// both technically "blood relatives" of yours, so when a married couple of
// ancestors both wore the "Blood relative" pill it looked like every
// generation was a cousin marriage. With "Direct ancestor" split out, two
// "Blood relative" pills on a couple can only mean the real thing.
export const RELATION_LABEL = {
  ancestor: 'Direct ancestor', blood: 'Blood relative', marriage: 'By marriage',
};

// Work out who is blood related to the focal person: their ancestors, their
// descendants, and collaterals like siblings and cousins who share an
// ancestor with them. Everyone else in the family is only reachable by
// crossing a marriage, so they count as "by marriage".
//
// It has to be done in two strict phases (climb up to all ancestors, then
// walk down from all of them) rather than one free walk of the graph. If
// you walk parent and child links freely it leaks: starting from the focal
// person you can step down to a child, then back up to that child's other
// parent, and suddenly a married-in spouse is tagged as blood. Walking
// strictly downward in phase two can never bounce back up through a shared
// child, so in-laws stay out. The one exception is a real cousin marriage,
// where the spouse genuinely is a descendant of a shared ancestor, and in
// that case blood is the right answer anyway.
//
// Returns both sets because callers need the split: ancestors (focal person
// plus everyone they descend from) and blood (ancestors plus everyone
// descended from any of them). See relationToFocal for how they're used.
export function bloodRelatives(focalId, parentsOf, childrenOf) {
  const anc = new Set();          // focal person + all ancestors
  const up = [focalId];
  while (up.length) {
    const x = up.pop();
    if (!x || anc.has(x)) continue;
    anc.add(x);
    for (const y of parentsOf(x)) if (!anc.has(y)) up.push(y);
  }
  const blood = new Set();        // everyone descended from any of those (incl. themselves)
  const down = [...anc];
  while (down.length) {
    const x = down.pop();
    if (blood.has(x)) continue;
    blood.add(x);
    for (const y of childrenOf(x)) if (!blood.has(y)) down.push(y);
  }
  return { blood, ancestors: anc };
}

// Four states: the focal person themselves, direct ancestors, other blood
// kin, and everyone only reachable through a marriage. See the note above
// RELATION_LABEL for why ancestors are split from the rest.
export function relationToFocal(id, focalId, blood, ancestors) {
  if (id === focalId) return 'focal';
  if (ancestors.has(id)) return 'ancestor';
  return blood.has(id) ? 'blood' : 'marriage';
}

export function layoutWeb({ focalId, parentsOf, childrenOf, spousesOf, birthYear, nameOf }) {
  // Step 1: collect the whole connected component around the focal person,
  // following every kind of link. Disconnected fragments of the file (people
  // with no path to the focal person at all) are left out of this chart.
  const inC = new Set();
  const st = [focalId];
  while (st.length) {
    const x = st.pop();
    if (!x || inC.has(x)) continue;
    inC.add(x);
    for (const y of parentsOf(x)) if (!inC.has(y)) st.push(y);
    for (const y of childrenOf(x)) if (!inC.has(y)) st.push(y);
    for (const y of spousesOf(x)) if (!inC.has(y)) st.push(y);
  }
  const C = [...inC];

  // Cache the adjacency filtered to this component. The relaxation loops
  // below hit these constantly, so I don't want to re-filter every time.
  const Pm = new Map(), Km = new Map(), Sm = new Map();
  for (const id of C) {
    Pm.set(id, parentsOf(id).filter((x) => inC.has(x)));
    Km.set(id, childrenOf(id).filter((x) => inC.has(x)));
    Sm.set(id, spousesOf(id).filter((x) => inC.has(x)));
  }
  const P = (id) => Pm.get(id) || [];
  const K = (id) => Km.get(id) || [];
  const S = (id) => Sm.get(id) || [];

  const { blood, ancestors } = bloodRelatives(focalId, P, K);

  // Step 2: assign generation bands. A person's band is the longest chain of
  // recorded ancestors above them, which guarantees every parent draws
  // strictly above their child. Then couples get nudged onto the same band so
  // they can sit side by side, and a final parent pass repairs anything the
  // couple nudging broke. Band numbers only ever go up, so this settles.
  const gen = new Map(C.map((id) => [id, 0]));
  const parentPass = () => {
    let changed = false;
    for (const id of C) {
      let g = gen.get(id);
      for (const p of P(id)) g = Math.max(g, gen.get(p) + 1);
      if (g !== gen.get(id)) { gen.set(id, g); changed = true; }
    }
    return changed;
  };
  for (let it = 0; it < 200; it++) {
    let changed = parentPass();
    for (const id of C) {
      for (const s of S(id)) {
        const m = Math.max(gen.get(id), gen.get(s));
        if (gen.get(id) !== m) { gen.set(id, m); changed = true; }
        if (gen.get(s) !== m) { gen.set(s, m); changed = true; }
      }
    }
    if (!changed) break;
  }
  for (let it = 0; it < 200 && parentPass(); it++) { /* settle */ }

  // Step 3: group spouses into units, either a couple drawn side by side or
  // a person on their own. Ordering happens on units so partners can never
  // get separated. Second and later marriages stay as their own units and
  // just get a spouse connector drawn between them at the end.
  const unitOf = new Map();
  const units = [];
  const unitById = new Map();
  for (const id of C) {
    if (unitOf.has(id)) continue;
    const partner = S(id).find((s) => gen.get(s) === gen.get(id) && !unitOf.has(s));
    const members = partner ? [id, partner] : [id];
    members.sort((a, b) => (birthYear(a) || 99999) - (birthYear(b) || 99999));
    const u = { id: `u${units.length}`, members, gen: gen.get(id) };
    units.push(u);
    unitById.set(u.id, u);
    for (const m of members) unitOf.set(m, u.id);
  }

  const maxGen = C.length ? Math.max(...C.map((id) => gen.get(id))) : 0;
  const bands = Array.from({ length: maxGen + 1 }, () => []);
  for (const u of units) bands[u.gen].push(u);

  const ukey = (u) => Math.min(...u.members.map((m) => birthYear(m) || 99999));
  for (const b of bands) {
    b.sort((a, c) => (ukey(a) - ukey(c)) || nameOf(a.members[0]).localeCompare(nameOf(c.members[0])));
  }

  const adjUnits = (u, rel) => {
    const set = new Set();
    for (const m of u.members) for (const n of rel(m)) set.add(unitOf.get(n));
    set.delete(u.id);
    return [...set].map((x) => unitById.get(x)).filter(Boolean);
  };
  const parentUnits = (u) => adjUnits(u, P);
  const childUnits = (u) => adjUnits(u, K);

  // Step 4: reduce line crossings with barycentre sweeps, the standard trick
  // from layered graph drawing. Sort each band by the average position of
  // its neighbours in the band above, then sweep back the other way using
  // the band below, and repeat. It doesn't find the optimum (nothing
  // practical does) but a handful of sweeps untangles the chart nicely.
  const indexMap = () => {
    const idx = new Map();
    for (const b of bands) b.forEach((u, i) => idx.set(u.id, i));
    return idx;
  };
  for (let sweep = 0; sweep < 18; sweep++) {
    const down = sweep % 2 === 0;
    let idx = indexMap();
    const order = down ? bands.keys() : [...bands.keys()].reverse();
    for (const g of order) {
      const neigh = down ? parentUnits : childUnits;
      const bary = new Map();
      for (const u of bands[g]) {
        const ns = neigh(u).map((n) => idx.get(n.id)).filter((v) => v != null);
        bary.set(u.id, ns.length ? ns.reduce((a, v) => a + v, 0) / ns.length : idx.get(u.id));
      }
      bands[g].sort((a, c) => (bary.get(a.id) - bary.get(c.id)) || (idx.get(a.id) - idx.get(c.id)));
      idx = indexMap();
    }
  }

  // Step 5: x coordinates. Each band is packed shoulder to shoulder at its
  // natural width, so the chart can never grow wider than its biggest
  // generation. The only freedom left is sliding each band left or right as
  // a rigid block, which I do iteratively so parent-child links end up as
  // vertical as possible. Treating the band as rigid is the point: if every
  // unit could move independently the layout blows up with huge gaps, but a
  // band that only shifts as one block stays compact.
  const unitW = (u) => u.members.length * BOX_W + (u.members.length - 1) * COUPLE_GAP;
  const localCx = new Map();
  let widest = 0;
  for (const b of bands) {
    let x = 0;
    for (const u of b) { localCx.set(u.id, x + unitW(u) / 2); x += unitW(u) + UNIT_GAP; }
    widest = Math.max(widest, x - UNIT_GAP);
  }
  const offset = bands.map(() => widest / 2); // every band starts centred
  const cxOf = (u) => offset[u.gen] + localCx.get(u.id);
  for (let it = 0; it < 80; it++) {
    for (let g = 0; g <= maxGen; g++) {
      let sum = 0, n = 0;
      for (const u of bands[g]) {
        for (const nb of [...parentUnits(u), ...childUnits(u)]) { sum += cxOf(nb) - cxOf(u); n++; }
      }
      if (n) offset[g] += (sum / n) * 0.6;
    }
  }
  const cx = new Map();
  for (const u of units) cx.set(u.id, cxOf(u));

  // Step 6: expand units back into individual person boxes and shift
  // everything so the top-left of the chart lands at the origin.
  let minX = Infinity, maxX = -Infinity;
  for (const u of units) {
    minX = Math.min(minX, cx.get(u.id) - unitW(u) / 2);
    maxX = Math.max(maxX, cx.get(u.id) + unitW(u) / 2);
  }
  if (!Number.isFinite(minX)) { minX = 0; maxX = 0; }
  const shift = PAD - minX;
  const pos = new Map();
  const nodes = [];
  for (const u of units) {
    let x = cx.get(u.id) - unitW(u) / 2 + shift;
    const y = u.gen * BAND_PITCH + PAD;
    for (const m of u.members) {
      const p = { id: m, x, y, cx: x + BOX_W / 2, top: y, bottom: y + BOX_H, relation: relationToFocal(m, focalId, blood, ancestors) };
      pos.set(m, p);
      nodes.push(p);
      x += BOX_W + COUPLE_GAP;
    }
  }

  // Step 7: connectors. Spouses get a short horizontal bond. Children hang
  // from a "family point" midway between their parents, so full siblings
  // all drop from the same spot instead of getting one line per parent.
  const edges = [];
  const seenSp = new Set();
  for (const id of C) {
    for (const s of S(id)) {
      const key = id < s ? `${id}|${s}` : `${s}|${id}`;
      if (seenSp.has(key)) continue;
      seenSp.add(key);
      const a = pos.get(id), b = pos.get(s);
      if (!a || !b) continue;
      const [L, R] = a.x <= b.x ? [a, b] : [b, a];
      edges.push({ kind: 'spouse', x1: L.x + BOX_W, y1: L.y + BOX_H / 2, x2: R.x, y2: R.y + BOX_H / 2 });
    }
  }
  for (const id of C) {
    const ps = P(id).map((p) => pos.get(p)).filter(Boolean);
    const child = pos.get(id);
    if (!ps.length || !child) continue;
    const fx = ps.reduce((a, p) => a + p.cx, 0) / ps.length;
    const fy = Math.max(...ps.map((p) => p.bottom));
    edges.push({ kind: 'parent', fx, fy, cx: child.cx, cy: child.top });
  }

  return {
    nodes,
    edges,
    width: (maxX - minX) + PAD * 2,
    height: (maxGen + 1) * BAND_PITCH - (BAND_PITCH - BOX_H) + PAD * 2,
    focalX: pos.get(focalId)?.cx ?? null,
    focalY: pos.get(focalId)?.y ?? null,
    count: C.length,
    generations: maxGen + 1,
  };
}
