import { Link } from 'react-router-dom';
import { useTreeData } from '../hooks/useTreeData.js';
import { describeChange } from '../utils/changes.js';

// The global edit log, every change ever made, newest first. Undo only
// flips a flag on the entry. Nothing is ever deleted from the log, which is
// the whole point: family members should be able to edit freely knowing
// nothing can be permanently lost.
export default function ChangesPage() {
  const { changes, setChangeUndone, getPerson, treePath } = useTreeData();

  const sorted = [...changes].sort(
    (a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''),
  );

  return (
    <div className="page container">
      <h1 className="serif">Recent Changes</h1>
      <p className="muted">
        Every edit made by the family is logged here and can be undone (and
        re-done) at any time. Undone entries stay in the log — nothing is ever
        permanently deleted.
      </p>

      {sorted.length === 0 ? (
        <div className="empty-note">No changes yet. Edits made on profile pages will appear here.</div>
      ) : (
        <div className="card changes-list">
          {sorted.map((c) => {
            const person = getPerson(`@I${c.personId}@`);
            const d = describeChange(c);
            return (
              <div key={c.id} className={`change-row${c.undone ? ' undone' : ''}`}>
                <div className="ch-main">
                  <span className="ch-person">
                    {person
                      ? <Link to={treePath(`/person/${person.id}`)}>{person.name}</Link>
                      : `Person ${c.personId}`}
                  </span>
                  <span className="ch-field">{d.label}</span>
                  <span className="ch-detail">{d.detail}</span>
                </div>
                <div className="ch-side">
                  <span className="ch-time">{new Date(c.timestamp).toLocaleString()}</span>
                  <button className="fh-btn" onClick={() => setChangeUndone(c.id, !c.undone)}>
                    {c.undone ? 'Redo' : 'Undo'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
