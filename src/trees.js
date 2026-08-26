// Every tree the viewer knows about, in one place.
//
// The default tree is special: it's the only one with editing and a change
// log, it owns the site root, and its assets sit at flat paths under
// public/. Add-on trees are read-only, live under /t/{id}, and keep their
// assets in /trees/{id}/ so they can't collide with the main tree's files.
//
// rootId is the xref of the person a tree's pedigree opens on. For add-on
// trees that same xref keys their person_records_map.json, which is what
// lets records join up exactly instead of by name matching.
import { ROOT_ID } from './config.js';

export const TREES = [
  {
    id: 'ashford',
    name: 'The Ashford Family',
    short: 'Ashford',
    isDefault: true,
    base: '', // the default tree owns the site root
    ged: '/ashford-family.ged',
    manifest: '/manifest.json',
    mediaMap: '/person_media_map.json',
    recordsMap: '/person_records_map.json',
    rootId: ROOT_ID,
    recentKey: 'ashford-tree-recent',
    allowsEditing: true,
  },
  // Add-on trees follow the same shape, e.g.:
  // {
  //   id: 'other',
  //   name: 'The Other Family',
  //   short: 'Other',
  //   base: '/t/other',
  //   ged: '/trees/other/tree.ged',
  //   manifest: null,
  //   mediaMap: null,
  //   recordsMap: '/trees/other/person_records_map.json',
  //   rootId: '@I1@',
  //   recentKey: 'other-tree-recent',
  //   allowsEditing: false,
  // },
];

export const DEFAULT_TREE = TREES.find((t) => t.isDefault);

// Resolve the /t/:treeId slug to a tree. No slug means the visitor is on
// the default tree's routes, and an unknown slug falls back there too
// rather than showing an error page.
export const getTreeBySlug = (slug) =>
  TREES.find((t) => t.id === slug) || DEFAULT_TREE;

// The main tree really contains two ancestral lines, one per side of the
// family, and each gets its own entry in the View Tree menu: the paternal
// line under the root person (Arthur Ashford) and the maternal line under
// his wife (Margaret Larkin, @I2@). The lines are named here by hand rather
// than derived at runtime because the menu has to render identically from
// any tree, including ones where the default tree's data isn't loaded.
export const MAIN_LINES = [
  { key: 'ashford', label: 'Ashford', role: 'paternal', personId: ROOT_ID },
  { key: 'larkin', label: 'Larkin', role: 'maternal', personId: '@I2@' },
];

// The entries for the View Tree dropdown: the two main lines first, then
// one entry per add-on tree. All the paths are absolute so the menu works
// the same from anywhere in the app.
export const viewTreeMenu = () => ({
  primary: MAIN_LINES.map((l) => ({
    key: l.key,
    label: l.label,
    sub: `${l.role} line`,
    to: `/pedigree/${l.personId}`,
    treeId: DEFAULT_TREE.id,
  })),
  others: TREES.filter((t) => !t.isDefault).map((t) => ({
    key: t.id,
    label: `${t.short} family`,
    sub: '',
    to: `${t.base}/pedigree/${t.rootId}`,
    treeId: t.id,
  })),
});
