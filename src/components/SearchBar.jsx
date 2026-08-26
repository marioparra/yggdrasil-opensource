import { useState, useRef, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTreeData, lifespan } from '../hooks/useTreeData.js';
import { portraitOf } from '../utils/media.js';
import Avatar from './Avatar.jsx';

// Search-as-you-type with a results dropdown. Arrow keys move the
// highlight, Enter opens the highlighted person, Escape closes it.
export default function SearchBar({ big = false, autoFocus = false, placeholder = 'Search by name…' }) {
  const { search, getMedia, treePath } = useTreeData();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrapRef = useRef(null);

  const results = useMemo(() => (q.trim() ? search(q, 8) : []), [q, search]);

  // Reset the keyboard highlight whenever the query changes.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setActive(0); }, [q]);

  // Close the dropdown when you click anywhere else on the page.
  useEffect(() => {
    const onClick = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const go = (person) => {
    if (!person) return;
    setOpen(false);
    setQ('');
    navigate(treePath(`/person/${person.id}`));
  };

  const onKey = (e) => {
    if (!open || !results.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); go(results[active]); }
    else if (e.key === 'Escape') { setOpen(false); }
  };

  return (
    <div className="search-wrap" ref={wrapRef}>
      <div className={`search-field ${big ? 'big' : ''}`}>
        <input
          value={q}
          autoFocus={autoFocus}
          placeholder={placeholder}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKey}
          aria-label="Search people"
        />
      </div>

      {open && q.trim() && (
        <div className="search-results">
          {results.length === 0 ? (
            <div className="search-empty">No one found for “{q}”.</div>
          ) : (
            results.map((p, i) => (
              <div
                key={p.id}
                className={`search-row ${i === active ? 'active' : ''}`}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => { e.preventDefault(); go(p); }}
              >
                <Avatar person={p} src={portraitOf(getMedia(p.id))} size="sm" />
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="sr-name">{p.name}</div>
                  <div className="sr-meta">{lifespan(p) || 'dates unknown'}
                    {p.birth.place ? ` · ${p.birth.place.split(',').slice(-1)[0].trim()}` : ''}</div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
