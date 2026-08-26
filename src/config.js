// The person the site opens on, Arthur James Ashford (@I1@ in the demo
// GEDCOM). Swap this if your own file roots somewhere else.
export const ROOT_ID = '@I1@';

// Read-only mode, for hosting the site publicly as static files. It hides
// every editing control (the Edit button, Add fact, the edited marks, the
// Changes page) but still applies the changes.json overlay, so visitors see
// the corrected data without being able to touch it. Set VITE_READONLY=true
// at build time; a local npm run dev leaves it unset and keeps editing.
export const READONLY = import.meta.env.VITE_READONLY === 'true';
