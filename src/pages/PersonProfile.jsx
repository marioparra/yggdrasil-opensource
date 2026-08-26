import { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useTreeData, lifespan } from '../hooks/useTreeData.js';
import { personDigits } from '../utils/changes.js';
import { portraitOf } from '../utils/media.js';
import Avatar from '../components/Avatar.jsx';
import PersonCard from '../components/PersonCard.jsx';
import Timeline from '../components/Timeline.jsx';
import MediaGallery from '../components/MediaGallery.jsx';
import RecordsSection from '../components/RecordsSection.jsx';
import EditedMark from '../components/EditedMark.jsx';

export default function PersonProfile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const {
    getPerson, getMedia, getRecords, getParents, getSiblings, getSpouses,
    getChildren, getSpouseFamilies, sources, addRecent, submitChanges,
    editable, treePath,
  } = useTreeData();

  const person = getPerson(id);
  useEffect(() => { if (person) addRecent(person.id); }, [person, addRecent]);

  // Edit mode. Drafts are kept separate from the person object so Cancel is
  // free and nothing touches the data until Save.
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(null);          // name, vitals and notes
  const [eventDrafts, setEventDrafts] = useState({}); // event idx -> {date, place}
  const [addingFact, setAddingFact] = useState(false);
  const [saveError, setSaveError] = useState(null);

  // Leaving a profile mid-edit shouldn't carry edit mode to the next person.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setEditing(false); setAddingFact(false); }, [id]);

  if (!person) {
    return (
      <div className="page container">
        <div className="empty-note">That person isn’t in the archive. <Link to={treePath('/')} className="chip">Go home</Link></div>
      </div>
    );
  }

  const media = getMedia(person.id);
  const photo = portraitOf(media);
  const parents = getParents(person);
  const siblings = getSiblings(person);
  const spouses = getSpouses(person);
  const children = getChildren(person);
  const spouseFamilies = getSpouseFamilies(person);
  const records = getRecords(person.id);
  const notesText = person.notes.join('\n\n');
  // A source that already appears as a scanned record would just show up
  // twice, so the citation list only keeps the ones without a scan.
  const recordTitles = new Set(records.map((r) => (r.title || '').toLowerCase()));
  const personSources = person.sourceIds
    .map((sid) => sources.get(sid))
    .filter(Boolean)
    .filter((s) => !recordTitles.has((s.title || '').toLowerCase()));

  const startEdit = () => {
    setDraft({
      given: person.firstName, surname: person.lastName, suffix: person.suffix,
      birthDate: person.birth.date, birthPlace: person.birth.place,
      deathDate: person.death.date, deathPlace: person.death.place,
      notes: notesText,
    });
    setEventDrafts({});
    setSaveError(null);
    setEditing(true);
  };

  const cancelEdit = () => { setEditing(false); setDraft(null); setEventDrafts({}); };

  const saveEdit = async () => {
    const pid = personDigits(person.id);
    const entries = [];
    const push = (field, oldValue, newValue) => {
      if ((newValue ?? '') !== (oldValue ?? '')) {
        entries.push({ personId: pid, field, oldValue, newValue });
      }
    };
    push('name.given', person.firstName, draft.given);
    push('name.surname', person.lastName, draft.surname);
    push('name.suffix', person.suffix, draft.suffix);
    push('birth.date', person.birth.date, draft.birthDate);
    push('birth.place', person.birth.place, draft.birthPlace);
    push('death.date', person.death.date, draft.deathDate);
    push('death.place', person.death.place, draft.deathPlace);
    push('notes', notesText, draft.notes);
    for (const [idx, d] of Object.entries(eventDrafts)) {
      const ev = person.events.find((e) => String(e.idx) === String(idx));
      // Birth and death already went through the hero fields above, so
      // skipping them here avoids writing the same change twice.
      if (!ev || ev.tag === 'BIRT' || ev.tag === 'DEAT') continue;
      if (d.date != null) push(`event.${idx}.date`, ev.date, d.date);
      if (d.place != null) push(`event.${idx}.place`, ev.place, d.place);
    }
    if (!entries.length) { cancelEdit(); return; }
    try {
      await submitChanges(entries);
      cancelEdit();
    } catch (err) {
      setSaveError(err.message);
    }
  };

  const onEventDraft = (idx, prop, value) =>
    setEventDrafts((prev) => ({ ...prev, [idx]: { ...prev[idx], [prop]: value } }));

  const set = (k) => (e) => setDraft((d) => ({ ...d, [k]: e.target.value }));

  return (
    <div className="page container">
      <span className="back-link" onClick={() => navigate(-1)}>← Back</span>

      {/* Hero */}
      <section className="card profile-hero">
        <Avatar person={person} src={photo} size="xl" frame />
        <div style={{ position: 'relative' }}>
          {editable && (
            <div className="profile-edit-actions">
              {editing ? (
                <>
                  <button className="btn" onClick={saveEdit}>Save</button>
                  <button className="btn btn-ghost" onClick={cancelEdit}>Cancel</button>
                </>
              ) : (
                <button className="btn btn-ghost" onClick={startEdit} title="Edit this person">✎ Edit</button>
              )}
            </div>
          )}
          {saveError && <div className="save-error">Could not save: {saveError}</div>}

          <span className="eyebrow">{person.sex === 'M' ? 'Son of the family' : person.sex === 'F' ? 'Daughter of the family' : 'Member'}</span>

          {editing ? (
            <div className="edit-name-row">
              <label className="edit-label">Given name
                <input className="edit-input" value={draft.given} onChange={set('given')} />
              </label>
              <label className="edit-label">Surname
                <input className="edit-input" value={draft.surname} onChange={set('surname')} />
              </label>
              <label className="edit-label">Suffix
                <input className="edit-input edit-narrow" value={draft.suffix} onChange={set('suffix')} />
              </label>
            </div>
          ) : (
            <h1>{person.name} <EditedMark person={person.id} field="name" /></h1>
          )}
          <div className="profile-dates">{lifespan(person) || 'Dates unknown'}</div>

          <div className="profile-facts">
            {editing ? (
              <>
                <div className="fact"><b>Born</b>
                  <span className="edit-pair">
                    <input className="edit-input" value={draft.birthDate} placeholder="Date" onChange={set('birthDate')} />
                    <input className="edit-input" value={draft.birthPlace} placeholder="Place" onChange={set('birthPlace')} />
                  </span>
                </div>
                <div className="fact"><b>Died</b>
                  <span className="edit-pair">
                    <input className="edit-input" value={draft.deathDate} placeholder="Date" onChange={set('deathDate')} />
                    <input className="edit-input" value={draft.deathPlace} placeholder="Place" onChange={set('deathPlace')} />
                  </span>
                </div>
              </>
            ) : (
              <>
                {person.birth.date && (
                  <div className="fact"><b>Born</b>{person.birth.date}{person.birth.place ? ` · ${person.birth.place}` : ''}
                    <EditedMark person={person.id} field="birth" /></div>
                )}
                {person.death.date && (
                  <div className="fact"><b>Died</b>{person.death.date}{person.death.place ? ` · ${person.death.place}` : ''}
                    <EditedMark person={person.id} field="death" /></div>
                )}
              </>
            )}
            {person.occupation && <div className="fact"><b>Occupation</b>{person.occupation}</div>}
            {person.burial?.place && <div className="fact"><b>Resting place</b>{person.burial.place}</div>}
          </div>

          {!editing && (
            <div className="profile-actions">
              <Link to={treePath(`/pedigree/${person.id}`)} className="btn btn-ghost">View family tree</Link>
              {spouseFamilies[0] && (
                <Link to={treePath(`/family/${spouseFamilies[0].id}`)} className="btn btn-ghost">Family unit</Link>
              )}
            </div>
          )}
        </div>
      </section>

      <div className="cols section">
        {/* Timeline */}
        <div>
          <div className="section-title-row">
            <h3 className="section-title">Life Events</h3>
            {editable && (
              <button className="btn btn-ghost btn-small" onClick={() => setAddingFact((v) => !v)}>
                {addingFact ? 'Close' : '+ Add fact'}
              </button>
            )}
          </div>
          {editable && addingFact && (
            <AddFactForm
              personId={personDigits(person.id)}
              onDone={() => setAddingFact(false)}
              submitChanges={submitChanges}
            />
          )}
          <Timeline
            events={person.events}
            person={person}
            editable={editing}
            drafts={eventDrafts}
            onDraft={onEventDraft}
          />
        </div>

        {/* Family */}
        <div>
          <h3 className="section-title">Family</h3>

          <RelGroup title="Parents" people={parents} />
          {spouses.length > 0 && (
            <div className="mt-4">
              <div className="pc-role" style={{ marginBottom: 8 }}>{spouses.length > 1 ? 'Spouses' : 'Spouse'}</div>
              <div className="pcard-grid">
                {spouses.map(({ spouse, family }) => (
                  <PersonCard key={spouse.id} person={spouse}
                    role={family.marriage.date ? `m. ${family.marriage.date}` : 'Spouse'} />
                ))}
              </div>
            </div>
          )}
          <RelGroup title="Children" people={children} className="mt-4" />
          <RelGroup title="Siblings" people={siblings} className="mt-4" />

          {parents.length === 0 && spouses.length === 0 && children.length === 0 && siblings.length === 0 && (
            <div className="empty-note">No linked relatives recorded.</div>
          )}
        </div>
      </div>

      {/* Notes */}
      {(editing || notesText) && (
        <section className="section">
          <h3 className="section-title">Notes <EditedMark person={person.id} field="notes" /></h3>
          {editing ? (
            <textarea
              className="edit-input edit-notes"
              value={draft.notes}
              placeholder="Family notes, memories, corrections…"
              onChange={set('notes')}
            />
          ) : (
            <div className="card card-pad notes-text">{notesText}</div>
          )}
        </section>
      )}

      {/* Media */}
      <section className="section">
        <h3 className="section-title">Photos &amp; Documents{media.length ? ` · ${media.length}` : ''}</h3>
        <MediaGallery items={media} />
      </section>

      {/* Scanned original records with their transcriptions */}
      {records.length > 0 && (
        <section className="section">
          <h3 className="section-title">Records · {records.length}</h3>
          <RecordsSection records={records} />
        </section>
      )}

      {/* Sources without a scanned record */}
      {personSources.length > 0 && (
        <section className="section">
          <h3 className="section-title">{records.length > 0 ? 'Other Sources' : 'Sources & Citations'}</h3>
          <div className="card card-pad">
            <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 8, color: 'var(--muted)' }}>
              {personSources.map((s) => (
                <li key={s.id}>{s.title}</li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </div>
  );
}

function AddFactForm({ personId, onDone, submitChanges }) {
  const [form, setForm] = useState({ type: '', date: '', place: '', description: '' });
  const [error, setError] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async () => {
    if (!form.type.trim()) { setError('A fact type is required (e.g. Residence, Memory).'); return; }
    try {
      await submitChanges([{ personId, field: 'fact.add', oldValue: null, newValue: { ...form, type: form.type.trim() } }]);
      onDone();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="add-fact card card-pad">
      <div className="add-fact-grid">
        <label className="edit-label">Type
          <input className="edit-input" value={form.type} placeholder="Residence, Memory, Correction…" onChange={set('type')} />
        </label>
        <label className="edit-label">Date
          <input className="edit-input" value={form.date} placeholder="e.g. 14 Jun 1952" onChange={set('date')} />
        </label>
        <label className="edit-label">Place
          <input className="edit-input" value={form.place} placeholder="City, County, State" onChange={set('place')} />
        </label>
      </div>
      <label className="edit-label">Description
        <textarea className="edit-input edit-notes" value={form.description}
          placeholder="What happened, who remembers it, where the information came from…"
          onChange={set('description')} />
      </label>
      {error && <div className="save-error">{error}</div>}
      <div className="add-fact-actions">
        <button className="btn" onClick={save}>Add fact</button>
        <button className="btn btn-ghost" onClick={onDone}>Cancel</button>
      </div>
    </div>
  );
}

function RelGroup({ title, people, className = '' }) {
  if (!people || people.length === 0) return null;
  return (
    <div className={className}>
      <div className="pc-role" style={{ marginBottom: 8 }}>{title}</div>
      <div className="pcard-grid">
        {people.map((p) => <PersonCard key={p.id} person={p} />)}
      </div>
    </div>
  );
}
