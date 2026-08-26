import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTreeData } from '../hooks/useTreeData.js';

// A person's scanned records as a thumbnail grid. Clicking one opens a
// two-pane modal, original scan on the left and the transcription on the
// right, because reading a census scan without the transcription next to it
// is miserable. Household members who exist in the tree become links, which
// turns a census page into a way of hopping between the family's profiles.

const recordImageUrl = (filename) => `/record_images/${encodeURIComponent(filename)}`;

export default function RecordsSection({ records }) {
  const [open, setOpen] = useState(null); // index into `records`

  if (!records || !records.length) return null;

  return (
    <>
      <div className="media-grid">
        {records.map((rec, i) => (
          <figure className="media-item" key={rec.citationId} style={{ margin: 0 }}>
            <button className="media-thumb" onClick={() => setOpen(i)} title={rec.title}>
              <img src={recordImageUrl(rec.imageFile)} alt={rec.title} loading="lazy" />
            </button>
            <figcaption className="media-cap">
              {rec.title}
              {factSummary(rec) ? ` · ${factSummary(rec)}` : ''}
            </figcaption>
          </figure>
        ))}
      </div>

      {open != null && records[open] && (
        <RecordModal record={records[open]} onClose={() => setOpen(null)} />
      )}
    </>
  );
}

// A short "Residence, 1920" style suffix for the thumbnail captions.
function factSummary(rec) {
  const f = (rec.facts || []).find((x) => x.date) || (rec.facts || [])[0];
  if (!f) return '';
  return [f.type, f.date].filter(Boolean).join(', ');
}

function RecordModal({ record, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const tf = record.transcribedFields || {};
  const fields = Object.entries(tf.fields || {});
  const household = tf.household || [];
  const related = tf.related || [];

  return (
    <div className="rec-modal" onClick={onClose}>
      <div className="rec-panel" onClick={(e) => e.stopPropagation()}>
        <header className="rec-head">
          <div>
            <h2>{record.title}</h2>
            {record.description && <div className="rec-sub">{record.description}</div>}
          </div>
          <button className="rec-close" onClick={onClose}>Close ✕</button>
        </header>

        <div className="rec-body">
          <div className="rec-image">
            <a href={recordImageUrl(record.imageFile)} target="_blank" rel="noopener noreferrer"
              title="Open full-size scan in a new tab">
              <img src={recordImageUrl(record.imageFile)} alt={record.title} />
            </a>
            <div className="rec-image-hint">Click image to open full size ↗</div>
          </div>

          <div className="rec-detail">
            {fields.length > 0 ? (
              <table className="rec-table">
                <tbody>
                  {fields.map(([label, value]) => (
                    <tr key={label}>
                      <th>{label}</th>
                      <td>{value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="empty-note">
                No transcription for this record — the original scan is the record.
              </div>
            )}

            <HouseholdTable title="Household Members" rows={household} onNavigate={onClose} />
            <HouseholdTable title="Others Listed" rows={related} onNavigate={onClose} />

            {(record.facts || []).length > 0 && (
              <div className="rec-facts">
                <div className="rec-facts-label">Cited by</div>
                {record.facts.map((f, i) => (
                  <div key={i} className="rec-fact">
                    {[f.type, f.date, f.place].filter(Boolean).join(' · ')}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function HouseholdTable({ title, rows, onNavigate }) {
  const { treePath } = useTreeData();
  if (!rows || !rows.length) return null;
  // The column labels are whatever the scraped record table used, so they
  // vary by record type. The two internal keys just need hiding.
  const cols = Object.keys(rows[0]).filter((k) => k !== 'recordId' && k !== 'personRef');
  return (
    <div className="rec-household">
      <div className="rec-facts-label">{title}</div>
      <table className="rec-table">
        <thead>
          <tr>{cols.map((c) => <th key={c}>{c.replace(/\s*\(Name\)\s*/, '')}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {cols.map((c, j) => (
                <td key={c}>
                  {j === 0 && row.personRef ? (
                    <Link to={treePath(`/person/@I${row.personRef}@`)} className="rec-person-link"
                      onClick={onNavigate}>
                      {row[c]}
                    </Link>
                  ) : row[c]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
