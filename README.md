# Yggdrasil

A family tree viewer that runs entirely in your browser. It reads a GEDCOM file
(the standard export format used by Ancestry, FamilySearch, RootsMagic and most
other genealogy software) and presents it as a browsable archive: person
profiles with photos, scanned records with transcriptions, an hourglass
pedigree chart, a whole-family web view, full name search, and a local edit
log. There is no backend and no external services. Nothing leaves your machine.

The repo ships with a fictional demo dataset (the Ashford family, about 35
people across five generations), so it works out of the box. Swap in your own
GEDCOM when you're ready.

## Requirements

- [Node.js](https://nodejs.org) version 20.19 or newer (the current LTS is
  fine). Installing Node also installs npm, which the steps below use.

That's it. Everything else is pulled in by `npm install`.

## Install and run

1. Get the code. Either clone it:

   ```
   git clone https://github.com/marioparra/yggdrasil-opensource.git
   cd yggdrasil-opensource
   ```

   or use "Code > Download ZIP" on GitHub and unzip it.

2. Install the dependencies:

   ```
   npm install
   ```

3. Start the app:

   ```
   npm run dev
   ```

4. Open the URL it prints (normally http://localhost:5173). You're looking at
   the demo Ashford family.

## Features

- **GEDCOM 5.5 parser** (`src/utils/gedcomParser.js`): individuals, families,
  sources, events (birth, death, burial, marriage, residence, immigration,
  military service, custom `EVEN` types), notes, and name parts.
- **Person profiles**: a timeline of events, photos, scanned records with
  transcriptions and clickable household members, and relationships.
- **Pedigree view**: a focused hourglass chart (grandparents, parents, spouses,
  children) that re-centres as you click.
- **Family web view**: the whole connected file laid out as a layered graph. A
  family file is a many-rooted web, not a single tree.
- **Search and browse**: ranked name search, an all-people index, and a
  recently viewed list.
- **Editing with a change log**: in `npm run dev`, edits are saved to
  `changes.json` by a small middleware inside the Vite server, applied as a
  non-destructive overlay on the parsed GEDCOM, and individually undoable from
  the Changes page. The GEDCOM itself is never modified.
- **Multiple trees**: register additional read-only trees under `/t/{slug}`
  (see `src/trees.js`).
- **Light and dark themes**, no external fonts, no analytics, no network calls.

## Using your own data

All data is static files under `public/`, wired up in `src/trees.js`:

| File | What it is |
| --- | --- |
| `public/ashford-family.ged` | The GEDCOM. Point `ged` in `trees.js` at your own file. |
| `public/manifest.json` | Media metadata, keyed by filename: `{ title, id, category, date, description }`. |
| `public/person_media_map.json` | Person to media: maps the digits of a person's xref (`@I52@` becomes `"52"`) to a list of media `id`s from the manifest. |
| `public/media/` | The image files themselves. |
| `public/person_records_map.json` | Person to scanned records with transcriptions (see the demo file for the shape). |
| `public/record_images/` | Record scans referenced by `imageFile`. |

Minimal setup: drop your `.ged` in `public/`, update `ged` and `rootId` (the
xref of the person the pedigree should open on) in `src/trees.js` and
`src/config.js`, and set the tree's `name`. The media and records maps can be
empty objects; those sections simply don't render.

### Read-only builds

A read-only build hides every editing control, which is useful if you host a
copy for relatives to browse. The current `changes.json` is baked into the
build as a static snapshot.

On macOS or Linux:

```
VITE_READONLY=true npm run build
```

On Windows (PowerShell):

```
$env:VITE_READONLY='true'; npm run build
```

The result lands in `dist/`, ready for any static host.

## Demo data

Every person, photo, and record in the demo dataset is fictional. The "photos"
are procedurally drawn silhouettes and the record "scans" are drawn ledger
pages (`npm run gen:demo-media` regenerates them). Any resemblance to real
persons is coincidental.

If you publish a site with real data, follow the genealogist's convention:
**never publish information about living people.**

## Privacy

Everything runs locally. The app fetches only its own static files, and edits
are written to a local `changes.json`, which is gitignored.
