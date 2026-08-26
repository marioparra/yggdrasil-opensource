// The edit overlay. I never rewrite the GEDCOM file itself. Edits live in an
// append-only log (changes.json) and get replayed on top of the parsed data
// every time. That buys me a full audit trail for free, and undo is nothing
// more than flipping `undone` on a log entry and re-deriving the view.
//
// Each entry looks like:
//   { id, timestamp, personId ("52", the digits of the @I52@ xref),
//     field, oldValue, newValue, author, undone }
//
// Fields are addressed with dotted paths:
//   name.given / name.surname / name.suffix
//   birth.date / birth.place / death.date / death.place
//   event.{idx}.date / event.{idx}.place / event.{idx}.note
//     (idx is the event's stable parse-time index, see gedcomParser)
//   notes              (replaces the whole notes text)
//   fact.add           (newValue is {type, date, place, description})

import { extractYear } from './gedcomParser.js'

export const personDigits = (xref) => {
  const m = /I(\d+)/.exec(xref || '')
  return m ? m[1] : null
}

function clonePerson(p) {
  return {
    ...p,
    birth: { ...p.birth },
    death: { ...p.death },
    burial: p.burial ? { ...p.burial } : null,
    events: p.events.map((e) => ({ ...e })),
    notes: [...p.notes],
  }
}

function rebuildName(p) {
  p.name = [p.firstName, p.lastName].filter(Boolean).join(' ').trim()
    + (p.suffix ? ` ${p.suffix}` : '')
  if (!p.name) p.name = 'Unknown'
}

// Birth and death exist twice on a person: once as the hero birth/death
// block and once as BIRT/DEAT events on the timeline. An edit to either one
// has to update both, or the profile header and the timeline disagree.
function syncVital(p, tag, which, field, value) {
  p[which][field] = value
  if (field === 'date') p[which].year = extractYear(value)
  const ev = p.events.find((e) => e.tag === tag)
  if (ev) {
    ev[field] = value
    if (field === 'date') ev.year = extractYear(value)
  }
}

function applyChange(p, c) {
  const { field, newValue } = c
  if (field === 'name.given') { p.firstName = newValue; rebuildName(p) }
  else if (field === 'name.surname') { p.lastName = newValue; rebuildName(p) }
  else if (field === 'name.suffix') { p.suffix = newValue; rebuildName(p) }
  else if (field === 'birth.date') syncVital(p, 'BIRT', 'birth', 'date', newValue)
  else if (field === 'birth.place') syncVital(p, 'BIRT', 'birth', 'place', newValue)
  else if (field === 'death.date') syncVital(p, 'DEAT', 'death', 'date', newValue)
  else if (field === 'death.place') syncVital(p, 'DEAT', 'death', 'place', newValue)
  else if (field === 'notes') p.notes = newValue ? [newValue] : []
  else if (field === 'fact.add') {
    const v = newValue || {}
    p.events.push({
      tag: 'EVEN',
      label: v.type || 'Event',
      date: v.date || '',
      place: v.place || '',
      note: v.description || '',
      year: extractYear(v.date),
      idx: `added-${c.id}`,
      added: true,
      changeId: c.id,
    })
  } else if (field.startsWith('event.')) {
    const [, idx, prop] = field.split('.')
    const ev = p.events.find((e) => String(e.idx) === idx)
    if (!ev || !['date', 'place', 'note'].includes(prop)) return
    if (ev.tag === 'BIRT' && prop !== 'note') syncVital(p, 'BIRT', 'birth', prop, newValue)
    else if (ev.tag === 'DEAT' && prop !== 'note') syncVital(p, 'DEAT', 'death', prop, newValue)
    else {
      ev[prop] = newValue
      if (prop === 'date') ev.year = extractYear(newValue)
    }
  }
}

// Replay every non-undone change over the parsed individuals. People with
// changes get cloned first so the original parsed map is never touched, and
// changes replay oldest first so later edits win.
export function applyOverlay(individuals, changes) {
  const active = (changes || []).filter((c) => !c.undone)
  if (!active.length) return individuals

  const byPerson = new Map()
  for (const c of active) {
    const xref = `@I${c.personId}@`
    if (!byPerson.has(xref)) byPerson.set(xref, [])
    byPerson.get(xref).push(c)
  }

  const out = new Map(individuals)
  for (const [xref, list] of byPerson) {
    const base = out.get(xref)
    if (!base) continue
    const p = clonePerson(base)
    list.sort((a, b) => (a.timestamp || '').localeCompare(b.timestamp || ''))
    for (const c of list) applyChange(p, c)
    out.set(xref, p)
  }
  return out
}

// Every change (newest first) that touched a given field, or anything under
// a prefix like "event.3". Drives the little history popovers.
export function changesForField(changes, personId, fieldOrPrefix) {
  return (changes || [])
    .filter((c) => c.personId === personId
      && (c.field === fieldOrPrefix || c.field.startsWith(fieldOrPrefix + '.')))
    .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''))
}

// Turn a raw log entry into something readable for the changes page,
// like "Birth date: (empty) → 12 Jan 1901".
export function describeChange(c) {
  if (c.field === 'fact.add') {
    const v = c.newValue || {}
    return {
      label: 'Added fact',
      detail: [v.type, v.date, v.place, v.description].filter(Boolean).join(' · '),
    }
  }
  const FIELD_LABELS = {
    'name.given': 'Given name', 'name.surname': 'Surname', 'name.suffix': 'Suffix',
    'birth.date': 'Birth date', 'birth.place': 'Birth place',
    'death.date': 'Death date', 'death.place': 'Death place',
    notes: 'Notes',
  }
  let label = FIELD_LABELS[c.field]
  if (!label && c.field.startsWith('event.')) {
    const prop = c.field.split('.')[2]
    label = `Event ${prop}`
  }
  return {
    label: label || c.field,
    detail: `${c.oldValue || '(empty)'} → ${c.newValue || '(empty)'}`,
  }
}
