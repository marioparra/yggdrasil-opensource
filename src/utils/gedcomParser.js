// My GEDCOM parser. I kept it deliberately forgiving because real exports
// (mine came out of Ancestry) are full of quirks, odd spacing, tags I don't
// care about, values split across CONC/CONT lines. So the approach is: build
// a dumb generic tree of every line first, then cherry-pick the INDI/FAM/SOUR
// records into shapes the UI actually wants. Unknown tags just sit in the
// tree unused instead of breaking anything.

function buildTree(text) {
  const root = { children: [] };
  const stack = [{ level: -1, node: root }];

  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const m = raw.match(/^\s*(\d+)\s+(@[^@]+@)?\s*(\S+)?(?:\s(.*))?$/);
    if (!m) continue;

    const level = parseInt(m[1], 10);
    const xref = m[2] || null;
    const tag = m[3] || '';
    const value = m[4] != null ? m[4] : '';

    while (stack.length > 1 && stack[stack.length - 1].level >= level) stack.pop();
    const parent = stack[stack.length - 1].node;

    // CONC/CONT don't create nodes, they just extend whatever value came
    // before them. CONC is a plain append, CONT adds a newline first.
    if (tag === 'CONC') {
      if (parent.children.length) {
        const last = lastDeep(parent);
        last.value += value;
      }
      continue;
    }
    if (tag === 'CONT') {
      if (parent.children.length) {
        const last = lastDeep(parent);
        last.value += '\n' + value;
      }
      continue;
    }

    const node = { tag, xref, value, children: [] };
    parent.children.push(node);
    stack.push({ level, node });
  }
  return root;
}

// Continuations attach to the most recently opened node, which can be
// nested arbitrarily deep (a NOTE under an event under a person), so walk
// down the last-child chain to find it.
function lastDeep(parent) {
  let node = parent.children[parent.children.length - 1];
  while (node.children.length) node = node.children[node.children.length - 1];
  return node;
}

const child = (node, tag) => node.children.find((c) => c.tag === tag);
const childValue = (node, tag) => (child(node, tag) ? child(node, tag).value : '');
const childrenOf = (node, tag) => node.children.filter((c) => c.tag === tag);

// GEDCOM dates are free text ("ABT 1876", "12 JAN 1901", "BEF 1850"), so I
// don't try to fully parse them. Grabbing the first 3-4 digit number is
// enough for sorting timelines and showing lifespan ranges.
export function extractYear(dateStr) {
  if (!dateStr) return null;
  const m = dateStr.match(/\b(\d{3,4})\b/);
  return m ? parseInt(m[1], 10) : null;
}

// The event tags I actually saw in my own family file, mapped to labels
// people would recognise. Anything not listed here still ends up in the
// record tree, it just doesn't show on the timeline.
const EVENT_LABELS = {
  BIRT: 'Born',
  CHR: 'Christened',
  BAPM: 'Baptized',
  DEAT: 'Died',
  BURI: 'Buried',
  RESI: 'Residence',
  MARR: 'Married',
  DIV: 'Divorced',
  IMMI: 'Immigrated',
  PROB: 'Probate',
  PROP: 'Property',
  ORDN: 'Ordination',
  ADOP: 'Adopted',
  EVEN: 'Event',
};

const EVENT_TAGS = Object.keys(EVENT_LABELS);

function readEvent(node) {
  return {
    tag: node.tag,
    // Generic EVEN records carry their real name in a TYPE subtag
    // ("Arrival", "Departure" and so on), which beats showing "Event".
    label: node.tag === 'EVEN' && childValue(node, 'TYPE')
      ? childValue(node, 'TYPE')
      : EVENT_LABELS[node.tag] || node.tag,
    date: childValue(node, 'DATE'),
    place: childValue(node, 'PLAC'),
    note: childValue(node, 'NOTE'),
    year: extractYear(childValue(node, 'DATE')),
  };
}

// GEDCOM names look like "John /Smith/ Jr". The slashes mark the surname
// and anything after the closing slash is usually a suffix.
function parseName(node) {
  const raw = node.value || '';
  const slash = raw.match(/\/([^/]*)\//);
  let surname = slash ? slash[1].trim() : '';
  let given = raw.replace(/\/[^/]*\//, ' ').replace(/\s+/g, ' ').trim();
  let suffix = '';

  // Some exports also spell the parts out in SURN/GIVN/NSFX subtags. When
  // they exist I trust them over my own slash parsing.
  if (childValue(node, 'SURN')) surname = childValue(node, 'SURN');
  if (childValue(node, 'GIVN')) given = childValue(node, 'GIVN');
  if (childValue(node, 'NSFX')) suffix = childValue(node, 'NSFX');

  if (!suffix && slash) {
    const after = raw.slice(raw.lastIndexOf('/') + 1).trim();
    if (after) suffix = after;
  }

  const full = [given, surname].filter(Boolean).join(' ').trim() +
    (suffix ? ` ${suffix}` : '');
  return { given, surname, suffix, full: full.replace(/\s+/g, ' ').trim() };
}

function buildIndividual(node) {
  const nameNode = child(node, 'NAME');
  const name = nameNode
    ? parseName(nameNode)
    : { given: '', surname: '', suffix: '', full: 'Unknown' };

  const events = [];
  for (const c of node.children) {
    if (EVENT_TAGS.includes(c.tag)) events.push(readEvent(c));
  }
  // Give every event a stable index in file order. The edit log refers to
  // events by position ("event.3.date"), and if I numbered them after
  // sorting for display those references would point at the wrong event.
  events.forEach((e, i) => { e.idx = i; });

  const find = (tag) => events.find((e) => e.tag === tag) || null;
  const birth = find('BIRT') || { date: '', place: '', year: null };
  const death = find('DEAT') || { date: '', place: '', year: null };
  const burial = find('BURI');

  const notes = childrenOf(node, 'NOTE').map((n) => n.value).filter(Boolean);
  // Notes attached to individual events get pulled up to the person level
  // too. In my data that's where most of the actual stories live.
  for (const e of events) if (e.note) notes.push(e.note);

  return {
    id: node.xref,
    name: name.full || 'Unknown',
    firstName: name.given,
    lastName: name.surname,
    suffix: name.suffix,
    sex: childValue(node, 'SEX') || 'U',
    birth: { date: birth.date, place: birth.place, year: birth.year ?? extractYear(birth.date) },
    death: { date: death.date, place: death.place, year: death.year ?? extractYear(death.date) },
    burial: burial ? { date: burial.date, place: burial.place } : null,
    occupation: childValue(node, 'OCCU'),
    notes,
    events,
    sourceIds: childrenOf(node, 'SOUR').map((s) => s.value).filter(Boolean),
    familiesAsSpouse: childrenOf(node, 'FAMS').map((f) => f.value),
    familiesAsChild: childrenOf(node, 'FAMC').map((f) => f.value),
    mediaIds: [], // filled in later by linkMedia once the manifest is loaded
  };
}

function buildFamily(node) {
  const events = [];
  for (const c of node.children) {
    if (c.tag === 'MARR' || c.tag === 'DIV' || c.tag === 'EVEN') events.push(readEvent(c));
  }
  const marr = events.find((e) => e.tag === 'MARR');
  const div = events.find((e) => e.tag === 'DIV');
  return {
    id: node.xref,
    husbandId: childValue(node, 'HUSB') || null,
    wifeId: childValue(node, 'WIFE') || null,
    children: childrenOf(node, 'CHIL').map((c) => c.value),
    marriage: marr ? { date: marr.date, place: marr.place } : { date: '', place: '' },
    divorce: div ? { date: div.date, place: div.place } : null,
    events,
  };
}

export function parseGEDCOM(text) {
  const root = buildTree(text);
  const individuals = new Map();
  const families = new Map();
  const sources = new Map();

  for (const node of root.children) {
    if (!node.xref) continue;
    if (node.tag === 'INDI') individuals.set(node.xref, buildIndividual(node));
    else if (node.tag === 'FAM') families.set(node.xref, buildFamily(node));
    else if (node.tag === 'SOUR') {
      sources.set(node.xref, { id: node.xref, title: childValue(node, 'TITL') || 'Source' });
    }
  }

  return { individuals, families, sources };
}

// Media linking. I deliberately avoided any fuzzy matching of photos to
// people by name, because attaching the wrong photo to an ancestor is worse
// than showing none. It's strictly ID based: person_media_map.json maps each
// numeric PersonID to the media UUIDs verified as attached to that person,
// and manifest.json (keyed by filename) carries each downloaded file's UUID
// in meta.id. A photo only shows up if its UUID resolves to a file that
// actually exists on disk.
export function fileKind(filename) {
  if (/\.(jpe?g|png|gif|webp|bmp|tiff?)$/i.test(filename)) return 'image';
  if (/\.pdf$/i.test(filename)) return 'pdf';
  return 'document';
}

// An individual's xref is "@I123@" where 123 is the same PersonID that
// person_media_map.json uses as its key, so the digits are all I need.
const personIdOf = (xref) => {
  const m = /I(\d+)/.exec(xref || '');
  return m ? m[1] : null;
};

// One media item can legitimately belong to several people (group photos,
// a census page listing the whole household), so items are shared between
// persons rather than claimed by the first match.
export function linkMedia(individuals, manifest, personMediaMap) {
  const byUuid = new Map();
  for (const [filename, meta] of Object.entries(manifest || {})) {
    if (meta && meta.id) {
      byUuid.set(meta.id, {
        ...meta,
        filename,
        title: meta.title || filename,
        kind: fileKind(filename),
      });
    }
  }

  const result = new Map();
  for (const person of individuals.values()) {
    const pid = personIdOf(person.id);
    const uuids = pid && personMediaMap ? personMediaMap[pid] : null;
    if (!uuids || !uuids.length) continue;

    const items = [];
    for (const uuid of uuids) {
      const item = byUuid.get(uuid);
      // A UUID with no manifest entry means the file never got downloaded,
      // so there is nothing to show for it.
      if (item) items.push(item);
    }
    if (items.length) {
      result.set(person.id, items);
      person.mediaIds = items.map((m) => m.filename);
    }
  }

  return result;
}
