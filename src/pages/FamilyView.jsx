import { useParams, useNavigate, Link } from 'react-router-dom';
import { useTreeData } from '../hooks/useTreeData.js';
import PersonCard from '../components/PersonCard.jsx';
import Avatar from '../components/Avatar.jsx';
import { portraitOf } from '../utils/media.js';
import { lifespan } from '../hooks/useTreeData.js';

// One family unit on its own page: the couple with their marriage details
// in the middle, children below. Handy when someone married more than once
// and you want to see exactly one household at a time.
export default function FamilyView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { getFamily, getPerson, getMedia, treePath } = useTreeData();

  const family = getFamily(id);
  if (!family) {
    return <div className="page container"><div className="empty-note">Unknown family. <Link to={treePath('/')} className="chip">Home</Link></div></div>;
  }

  const husband = family.husbandId ? getPerson(family.husbandId) : null;
  const wife = family.wifeId ? getPerson(family.wifeId) : null;
  const children = family.children.map(getPerson).filter(Boolean);

  return (
    <div className="page container">
      <span className="back-link" onClick={() => navigate(-1)}>← Back</span>

      <span className="eyebrow">A family unit</span>
      <h1 className="serif" style={{ fontSize: '2rem', color: 'var(--navy)', margin: '6px 0 24px' }}>
        {[husband?.name, wife?.name].filter(Boolean).join(' & ') || 'Family'}
      </h1>

      {/* Couple */}
      <div className="card card-pad">
        <div className="fam-couple">
          <SpouseTile person={husband} getMedia={getMedia} treePath={treePath} />
          <div className="fam-bond">
            <span className="ring">⚭</span>
            {family.marriage.date && <span>{family.marriage.date}</span>}
            {family.marriage.place && <span className="faint" style={{ textTransform: 'none', letterSpacing: 0 }}>{family.marriage.place}</span>}
            {!family.marriage.date && !family.marriage.place && <span>Married</span>}
            {family.divorce && <span className="faint" style={{ textTransform: 'none', letterSpacing: 0 }}>div. {family.divorce.date || ''}</span>}
          </div>
          <SpouseTile person={wife} getMedia={getMedia} treePath={treePath} />
        </div>
      </div>

      {/* Children */}
      <section className="section">
        <h3 className="section-title">Children{children.length ? ` · ${children.length}` : ''}</h3>
        {children.length === 0 ? (
          <div className="empty-note">No children recorded for this family.</div>
        ) : (
          <div className="fam-children">
            {children.map((c) => <PersonCard key={c.id} person={c} />)}
          </div>
        )}
      </section>
    </div>
  );
}

function SpouseTile({ person, getMedia, treePath }) {
  if (!person) {
    return (
      <div className="center faint">
        <Avatar size="lg" />
        <div className="mt-2">Unknown</div>
      </div>
    );
  }
  return (
    <Link to={treePath(`/person/${person.id}`)} className="center" style={{ display: 'block' }}>
      <Avatar person={person} src={portraitOf(getMedia(person.id))} size="lg" frame />
      <div className="ped-name mt-2" style={{ fontSize: '1.1rem' }}>{person.name}</div>
      <div className="ped-dates">{lifespan(person)}</div>
    </Link>
  );
}
