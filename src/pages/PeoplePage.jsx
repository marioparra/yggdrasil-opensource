import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTreeData, lifespan } from '../hooks/useTreeData.js';

// The full index of everyone in the tree, alphabetical by surname with A-Z
// jump links. Search is for finding a name you already know; this page
// exists for stumbling onto people you don't, including whole branches
// that aren't reachable from the main pedigree lines.
const NO_SURNAME = '–';

export default function PeoplePage() {
  const { getAllPeople, treePath } = useTreeData();

  const groups = useMemo(() => {
    const byLetter = new Map();
    for (const p of getAllPeople()) {
      const initial = (p.lastName || '').trim().charAt(0).toUpperCase();
      const letter = /[A-Z]/.test(initial) ? initial : NO_SURNAME;
      if (!byLetter.has(letter)) byLetter.set(letter, []);
      byLetter.get(letter).push(p);
    }
    const sortKey = (p) => `${p.lastName || ''}\0${p.firstName || ''}\0${p.name}`.toLowerCase();
    for (const list of byLetter.values()) {
      list.sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
    }
    // A to Z first, with the no-surname bucket at the very end.
    return [...byLetter.entries()].sort(([a], [b]) => {
      if (a === NO_SURNAME) return 1;
      if (b === NO_SURNAME) return -1;
      return a.localeCompare(b);
    });
  }, [getAllPeople]);

  const total = groups.reduce((n, [, list]) => n + list.length, 0);
  const present = new Set(groups.map(([letter]) => letter));
  const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', NO_SURNAME];

  const jump = (letter) => {
    document.getElementById(`letter-${letter === NO_SURNAME ? 'other' : letter}`)
      ?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="page container">
      <span className="eyebrow">Browse the archive</span>
      <h1 className="serif" style={{ fontSize: '2rem', color: 'var(--navy)', margin: '8px 0 6px' }}>
        All People
      </h1>
      <p className="faint" style={{ marginBottom: 18 }}>
        Every one of the {total.toLocaleString()} people in the tree, alphabetical by surname.
      </p>

      <nav className="alpha-nav" aria-label="Jump to surname letter">
        {letters.map((l) => (
          <button
            key={l}
            className="alpha-link"
            disabled={!present.has(l)}
            onClick={() => jump(l)}
            title={l === NO_SURNAME ? 'No recorded surname' : `Surnames starting with ${l}`}
          >
            {l}
          </button>
        ))}
      </nav>

      {groups.map(([letter, list]) => (
        <section key={letter} id={`letter-${letter === NO_SURNAME ? 'other' : letter}`} className="people-group">
          <h2 className="serif people-letter">
            {letter === NO_SURNAME ? 'No recorded surname' : letter}
            <span className="people-count">{list.length}</span>
          </h2>
          <ul className="people-list">
            {list.map((p) => (
              <li key={p.id}>
                <Link to={treePath(`/person/${p.id}`)} className="people-row">
                  <span className="people-name">{p.name}</span>
                  <span className="people-dates">{lifespan(p) || '—'}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
