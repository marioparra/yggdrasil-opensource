import { useState, useEffect, useCallback } from 'react';
import { mediaUrl } from '../utils/media.js';

// The photo and document gallery. Images open in a lightbox with prev/next
// arrows; PDFs and other documents just open in a new tab, since the
// browser already views those better than any lightbox I'd write.
export default function MediaGallery({ items }) {
  const images = (items || []).filter((m) => m.kind === 'image');
  const [lightbox, setLightbox] = useState(null); // index into `images`

  const close = useCallback(() => setLightbox(null), []);
  const step = useCallback((dir) => {
    setLightbox((i) => (i == null ? i : (i + dir + images.length) % images.length));
  }, [images.length]);

  useEffect(() => {
    if (lightbox == null) return;
    const onKey = (e) => {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox, close, step]);

  if (!items || !items.length) {
    return <div className="empty-note">No photos or documents linked yet.</div>;
  }

  const openItem = (m) => {
    if (m.kind === 'image') setLightbox(images.findIndex((x) => x.filename === m.filename));
    else window.open(mediaUrl(m.filename), '_blank', 'noopener');
  };

  return (
    <>
      <div className="media-grid">
        {items.map((m) => (
          <figure className="media-item" key={m.filename} style={{ margin: 0 }}>
            <button className="media-thumb" onClick={() => openItem(m)} title={m.title}>
              {m.kind === 'image' ? (
                <img src={mediaUrl(m.filename)} alt={m.title} loading="lazy" />
              ) : (
                <span className="doc">
                  <span className="doc-kind">{m.kind === 'pdf' ? 'PDF' : 'Document'}</span>
                  <span>Open ↗</span>
                </span>
              )}
            </button>
            <figcaption className="media-cap">{m.title}{m.date ? ` · ${m.date}` : ''}</figcaption>
          </figure>
        ))}
      </div>

      {lightbox != null && images[lightbox] && (
        <div className="lightbox" onClick={close}>
          <button className="lb-close" onClick={close}>Close ✕</button>
          {images.length > 1 && (
            <>
              <button className="lb-nav lb-prev" onClick={(e) => { e.stopPropagation(); step(-1); }} aria-label="Previous">‹</button>
              <button className="lb-nav lb-next" onClick={(e) => { e.stopPropagation(); step(1); }} aria-label="Next">›</button>
            </>
          )}
          <img src={mediaUrl(images[lightbox].filename)} alt={images[lightbox].title}
            onClick={(e) => e.stopPropagation()} />
          <div className="lb-cap">{images[lightbox].title}
            {images[lightbox].date ? ` · ${images[lightbox].date}` : ''}
            {images.length > 1 ? `  (${lightbox + 1} / ${images.length})` : ''}</div>
        </div>
      )}
    </>
  );
}
