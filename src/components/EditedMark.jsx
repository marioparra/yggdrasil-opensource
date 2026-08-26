import { useState, useRef, useEffect } from 'react';
import { useTreeData } from '../hooks/useTreeData.js';
import { describeChange } from '../utils/changes.js';

// The small "edited" tag that appears next to any field with log entries.
// I wanted edits to be visible but honest: you can always see that a value
// was changed, click through to what it used to say, and undo it.
export default function EditedMark({ person, field }) {
  const { getFieldChanges, setChangeUndone, editable } = useTreeData();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  const history = getFieldChanges(person, field);
  const activeCount = history.filter((c) => !c.undone).length;

  useEffect(() => {
    if (!open) return undefined;
    const onClick = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [open]);

  if (!editable || !history.length) return null;

  return (
    <span className="edited-wrap" ref={ref}>
      <button
        className={`edited-mark${activeCount ? '' : ' all-undone'}`}
        onClick={() => setOpen((o) => !o)}
        title="This field has been edited. Click to view its history"
      >
        edited
      </button>
      {open && (
        <span className="field-history">
          <span className="fh-title">Edit history</span>
          {history.map((c) => {
            const d = describeChange(c);
            return (
              <span key={c.id} className={`fh-row${c.undone ? ' undone' : ''}`}>
                <span className="fh-detail">{d.detail}</span>
                <span className="fh-meta">{new Date(c.timestamp).toLocaleString()}</span>
                <button
                  className="fh-btn"
                  onClick={() => setChangeUndone(c.id, !c.undone)}
                >
                  {c.undone ? 'Redo' : 'Undo'}
                </button>
              </span>
            );
          })}
        </span>
      )}
    </span>
  );
}
