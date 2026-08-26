import { useState, useMemo } from 'react';
import { useTreeData } from '../hooks/useTreeData.js';
import PersonCard from '../components/PersonCard.jsx';

// The full-page version of search, with room for a proper results grid
// instead of the header dropdown's eight rows.
export default function SearchPage() {
  const { search } = useTreeData();
  const [q, setQ] = useState('');
  const results = useMemo(() => (q.trim() ? search(q, 60) : []), [q, search]);

  return (
    <div className="page container">

      <div className="search-field big" style={{ maxWidth: 640, margin: '0 auto' }}>
        <input
          autoFocus
          value={q}
          placeholder="Type a name…"
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search people"
        />
      </div>

      <div className="section">
        {q.trim() === '' ? (
          <div className="empty-note">Type a name into the box above.</div>
        ) : results.length === 0 ? (
          <div className="empty-note">No one matches “{q}”.</div>
        ) : (
          <>
            <p className="faint mt-2" style={{ marginBottom: 16 }}>
              {results.length} {results.length === 1 ? 'match' : 'matches'}
            </p>
            <div className="pcard-grid">
              {results.map((p) => <PersonCard key={p.id} person={p} />)}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
