import {
  createContext, createElement, useContext, useEffect, useMemo, useState, useCallback,
} from 'react';
import { parseGEDCOM, linkMedia, extractYear } from '../utils/gedcomParser.js';
import { applyOverlay, changesForField, personDigits } from '../utils/changes.js';
import { READONLY } from '../config.js';

const TreeContext = createContext(null);

// Where to fetch the change log from, if anywhere. Locally the dev server
// has an /api/changes middleware that can also accept edits. The public
// build has no server at all, so at build time the same log gets written
// into dist/ as changes.json and fetched as a plain static file. Trees that
// never allow editing skip the fetch entirely.
const changesUrlFor = (tree) =>
  tree.allowsEditing ? (READONLY ? '/changes.json' : '/api/changes') : null;

export function TreeProvider({ tree, children }) {
  const changesUrl = changesUrlFor(tree);
  const editable = !READONLY && tree.allowsEditing;
  // Build an in-app link that stays inside the active tree. The default tree
  // keeps the original short URLs like /person/:id, because I didn't want to
  // break links that existed before multiple trees were a thing. Add-on
  // trees get prefixed with their /t/{id} base.
  const treePath = useCallback(
    (p = '/') => (p === '/' ? (tree.base || '/') : `${tree.base}${p}`),
    [tree],
  );

  const [state, setState] = useState({ status: 'loading', error: null });
  const [changes, setChanges] = useState([]);
  const [recent, setRecent] = useState(() => {
    try { return JSON.parse(localStorage.getItem(tree.recentKey)) || []; }
    catch { return []; }
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [gedRes, manRes, mapRes, recRes, chgRes] = await Promise.all([
          fetch(tree.ged),
          tree.manifest ? fetch(tree.manifest) : Promise.resolve(null),
          tree.mediaMap ? fetch(tree.mediaMap) : Promise.resolve(null),
          fetch(tree.recordsMap),
          changesUrl ? fetch(changesUrl) : Promise.resolve(null),
        ]);
        if (!gedRes.ok) throw new Error(`Could not load GEDCOM (${gedRes.status})`);
        const [gedText, manifest, personMediaMap, recordsMap, changeLog] = await Promise.all([
          gedRes.text(),
          manRes && manRes.ok ? manRes.json() : {},
          mapRes && mapRes.ok ? mapRes.json() : {},
          recRes.ok ? recRes.json() : {},
          chgRes && chgRes.ok ? chgRes.json() : [],
        ]);

        const { individuals, families, sources } = parseGEDCOM(gedText);
        const media = linkMedia(individuals, manifest, personMediaMap);

        if (!cancelled) {
          setChanges(Array.isArray(changeLog) ? changeLog : []);
          setState({
            status: 'ready', error: null,
            individuals, families, sources, media, manifest, recordsMap,
          });
        }
      } catch (err) {
        if (!cancelled) setState({ status: 'error', error: err.message });
      }
    })();
    return () => { cancelled = true; };
  }, [tree, changesUrl]);

  // The edit overlay. Components never see the raw parsed GEDCOM, they see
  // this derived view of base data plus every change that hasn't been
  // undone. Keeping the parsed maps immutable means undo is trivial: flip
  // the flag on a change and this view just re-derives itself.
  const effectiveIndividuals = useMemo(
    () => (state.status === 'ready' ? applyOverlay(state.individuals, changes) : null),
    [state, changes],
  );

  const submitChanges = useCallback(async (entries) => {
    if (!changesUrl) throw new Error('This tree is read-only.');
    const res = await fetch(changesUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entries),
    });
    if (!res.ok) throw new Error(`Saving changes failed (${res.status})`);
    setChanges(await res.json());
  }, [changesUrl]);

  const setChangeUndone = useCallback(async (id, undone) => {
    if (!changesUrl) return;
    const res = await fetch(`${changesUrl}/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ undone }),
    });
    if (!res.ok) throw new Error(`Updating change failed (${res.status})`);
    setChanges(await res.json());
  }, [changesUrl]);

  // Headline numbers for the home page (people count, year span and so on).
  const stats = useMemo(() => {
    if (state.status !== 'ready') return null;
    let minYear = Infinity, maxYear = -Infinity, withDates = 0;
    for (const p of effectiveIndividuals.values()) {
      const by = p.birth.year;
      if (by) { minYear = Math.min(minYear, by); maxYear = Math.max(maxYear, by); withDates++; }
      const dy = p.death.year;
      if (dy) { maxYear = Math.max(maxYear, dy); }
    }
    return {
      people: effectiveIndividuals.size,
      families: state.families.size,
      sources: state.sources.size,
      mediaLinked: state.media.size,
      minYear: Number.isFinite(minYear) ? minYear : null,
      maxYear: Number.isFinite(maxYear) ? maxYear : null,
      withDates,
    };
  }, [state, effectiveIndividuals]);

  // Recently viewed people, kept in localStorage per tree so coming back to
  // the site drops you near where you left off.
  const addRecent = useCallback((id) => {
    setRecent((prev) => {
      const next = [id, ...prev.filter((x) => x !== id)].slice(0, 8);
      try { localStorage.setItem(tree.recentKey, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, [tree]);

  // Relationship helpers. GEDCOM links people indirectly (person -> family
  // -> person), and I didn't want every component re-deriving that walk, so
  // it's all resolved here once.
  const helpers = useMemo(() => {
    if (state.status !== 'ready') return {};
    const { families, media } = state;
    const individuals = effectiveIndividuals;

    const getPerson = (id) => individuals.get(id) || null;
    const getAllPeople = () => [...individuals.values()];
    const getFamily = (id) => families.get(id) || null;
    const getMedia = (id) => media.get(id) || [];

    // Scanned record images and their transcriptions. The records map is
    // keyed by the digits of the xref ("@I52@" becomes "52"), the same
    // convention the media linking uses.
    const getRecords = (id) => {
      const m = /I(\d+)/.exec(id || '');
      const entry = m && state.recordsMap ? state.recordsMap[m[1]] : null;
      return entry ? entry.records : [];
    };

    const getParents = (person) => {
      if (!person) return [];
      const out = [];
      for (const fid of person.familiesAsChild) {
        const fam = families.get(fid);
        if (!fam) continue;
        if (fam.husbandId && individuals.get(fam.husbandId)) out.push(individuals.get(fam.husbandId));
        if (fam.wifeId && individuals.get(fam.wifeId)) out.push(individuals.get(fam.wifeId));
      }
      return out;
    };

    const getSpouseFamilies = (person) =>
      (person?.familiesAsSpouse || []).map((fid) => families.get(fid)).filter(Boolean);

    const getSpouses = (person) => {
      if (!person) return [];
      const out = [];
      for (const fam of getSpouseFamilies(person)) {
        const spouseId = fam.husbandId === person.id ? fam.wifeId : fam.husbandId;
        const sp = spouseId && individuals.get(spouseId);
        if (sp) out.push({ spouse: sp, family: fam });
      }
      return out;
    };

    const getChildren = (person) => {
      if (!person) return [];
      const out = [];
      for (const fam of getSpouseFamilies(person)) {
        for (const cid of fam.children) {
          const c = individuals.get(cid);
          if (c) out.push(c);
        }
      }
      return out;
    };

    const getSiblings = (person) => {
      if (!person) return [];
      const seen = new Set([person.id]);
      const out = [];
      for (const fid of person.familiesAsChild) {
        const fam = families.get(fid);
        if (!fam) continue;
        for (const cid of fam.children) {
          if (!seen.has(cid) && individuals.get(cid)) {
            seen.add(cid);
            out.push(individuals.get(cid));
          }
        }
      }
      return out;
    };

    // Father and mother for the pedigree chart. This resolves by the role
    // the person plays in the family record (husband or wife) instead of by
    // their sex field. That distinction matters: plenty of older ancestors
    // have a blank or unknown sex in the data, and matching on sex made
    // those branches silently vanish from the chart.
    const parentsByRole = (person) => {
      if (!person) return { father: null, mother: null };
      for (const fid of person.familiesAsChild) {
        const fam = families.get(fid);
        if (!fam) continue;
        const father = fam.husbandId ? individuals.get(fam.husbandId) : null;
        const mother = fam.wifeId ? individuals.get(fam.wifeId) : null;
        if (father || mother) return { father: father || null, mother: mother || null };
      }
      return { father: null, mother: null };
    };
    const getFather = (person) => parentsByRole(person).father;
    const getMother = (person) => parentsByRole(person).mother;

    return {
      getPerson, getAllPeople, getFamily, getMedia, getRecords, getParents, getSpouses,
      getSpouseFamilies, getChildren, getSiblings, getFather, getMother,
    };
  }, [state, effectiveIndividuals]);

  // Name search. Just a linear scan over every person, which sounds crude
  // but is instant at the size of a family file and needs no index to keep
  // in sync with edits.
  const search = useCallback((query, limit = 40) => {
    if (state.status !== 'ready' || !query) return [];
    const q = query.toLowerCase().trim();
    if (!q) return [];
    const terms = q.split(/\s+/);
    const out = [];
    for (const p of effectiveIndividuals.values()) {
      const hay = p.name.toLowerCase();
      if (terms.every((t) => hay.includes(t))) {
        // Light ranking so "mar" puts Mary above Omar: a name starting with
        // the whole query beats a word-start match, which beats a plain
        // substring hit.
        let score = 0;
        if (hay.startsWith(q)) score += 3;
        if (hay.split(' ').some((w) => w.startsWith(terms[0]))) score += 1;
        out.push({ person: p, score });
      }
    }
    out.sort((a, b) => b.score - a.score || a.person.name.localeCompare(b.person.name));
    return out.slice(0, limit).map((r) => r.person);
  }, [state, effectiveIndividuals]);

  // History for a single field, so profile pages can show a little "edited"
  // mark next to values that differ from the original GEDCOM.
  const getFieldChanges = useCallback(
    (personXref, fieldOrPrefix) =>
      changesForField(changes, personDigits(personXref), fieldOrPrefix),
    [changes],
  );

  const value = useMemo(() => ({
    ...state, stats, recent, addRecent, search, ...helpers,
    changes, submitChanges, setChangeUndone, getFieldChanges,
    tree, rootId: tree.rootId, editable, treePath,
  }), [state, stats, recent, addRecent, search, helpers,
    changes, submitChanges, setChangeUndone, getFieldChanges,
    tree, editable, treePath]);

  return createElement(TreeContext.Provider, { value }, children);
}

export function useTreeData() {
  const ctx = useContext(TreeContext);
  if (!ctx) throw new Error('useTreeData must be used within a TreeProvider');
  return ctx;
}

// "1876 – 1942", "b. 1876", "d. 1942", or nothing if I know neither year.
export function lifespan(person) {
  if (!person) return '';
  const b = person.birth.year;
  const d = person.death.year;
  if (b && d) return `${b} – ${d}`;
  if (b) return `b. ${b}`;
  if (d) return `d. ${d}`;
  return '';
}

export { extractYear };
