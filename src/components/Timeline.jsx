import EditedMark from './EditedMark.jsx';

// The vertical life-events timeline. Events sort chronologically with the
// undated ones sinking to the bottom rather than being hidden, since an
// undated residence or note is still worth reading. In edit mode the date
// and place turn into inputs whose values live in the drafts object owned
// by the profile page, keyed by each event's stable idx.
export default function Timeline({ events, person, editable = false, drafts = {}, onDraft }) {
  if (!events || !events.length) {
    return <div className="empty-note">No recorded life events.</div>;
  }
  const sorted = [...events].sort((a, b) => {
    if (a.year == null && b.year == null) return 0;
    if (a.year == null) return 1;
    if (b.year == null) return -1;
    return a.year - b.year;
  });

  const draftVal = (e, prop) => drafts[e.idx]?.[prop] ?? e[prop] ?? '';

  return (
    <div className="timeline">
      {sorted.map((e) => {
        // Birth and death get edited up in the profile hero, so their
        // timeline rows stay read-only to avoid two inputs for one value.
        const rowEditable = editable && e.tag !== 'BIRT' && e.tag !== 'DEAT';
        return (
          <div className="tl-item" key={e.idx}>
            {rowEditable ? (
              <div className="tl-edit-row">
                <input
                  className="edit-input tl-edit-date"
                  value={draftVal(e, 'date')}
                  placeholder="Date"
                  onChange={(ev) => onDraft(e.idx, 'date', ev.target.value)}
                />
                <input
                  className="edit-input"
                  value={draftVal(e, 'place')}
                  placeholder="Place"
                  onChange={(ev) => onDraft(e.idx, 'place', ev.target.value)}
                />
              </div>
            ) : (
              <div className="tl-date">{e.date || 'Date unknown'}</div>
            )}
            <div className="tl-label">
              {e.label}
              {e.added && <span className="added-chip" title="Added by a family member">added</span>}
              {person && <EditedMark person={person.id} field={e.added ? 'fact.add' : `event.${e.idx}`} />}
            </div>
            {!rowEditable && e.place && <div className="tl-place">{e.place}</div>}
            {e.note && <div className="tl-note">{e.note}</div>}
          </div>
        );
      })}
    </div>
  );
}
