// Media path helpers. Every downloaded file lives under /public/media.
export const mediaUrl = (filename) => `/media/${encodeURIComponent(filename)}`;

// The portrait shown on cards and profiles: simply the first image in the
// person's media list.
export function portraitOf(mediaList) {
  if (!mediaList || !mediaList.length) return null;
  const img = mediaList.find((m) => m.kind === 'image');
  return img ? mediaUrl(img.filename) : null;
}
