import { Link } from 'react-router-dom';
import { useTreeData, lifespan } from '../hooks/useTreeData.js';
import { portraitOf } from '../utils/media.js';
import SearchBar from '../components/SearchBar.jsx';
import Avatar from '../components/Avatar.jsx';

export default function Home() {
  const { stats, getPerson, getMedia, getSpouses, rootId, treePath } = useTreeData();
  const featured = getPerson(rootId);
  // The matriarch gets equal billing with the patriarch on the homepage.
  // Her family line is its own separate lineage, and without a card here
  // the only way into it was through her husband's profile, which felt
  // wrong for half the family.
  const spouse = featured ? getSpouses(featured)[0]?.spouse : null;

  return (
    <div className="page container">
      {/* Hero + search */}
      <section className="home-hero">
      </section>

      {/* The featured couple, patriarch and matriarch side by side */}
      {featured && (
        <section className="section">
          <h3 className="section-title">{spouse ? 'The Patriarch & Matriarch' : 'The Patriarch'}</h3>
          <div className="featured-pair">
            <FeaturedCard person={featured} eyebrow="Patriarch · his family line" getMedia={getMedia} treePath={treePath} />
            {spouse && (
              <FeaturedCard person={spouse} eyebrow="Matriarch · her family line" getMedia={getMedia} treePath={treePath} />
            )}
          </div>
        </section>
      )}
    </div>
  );
}

function FeaturedCard({ person, eyebrow, getMedia, treePath }) {
  const photo = portraitOf(getMedia(person.id));
  // The whole card is one big link straight into this person's tree.
  return (
    <Link to={treePath(`/pedigree/${person.id}`)} className="card featured featured-link">
      <Avatar person={person} src={photo} size="lg" frame />
      <div style={{ position: 'relative' }}>
        <span className="eyebrow">{eyebrow}</span>
        <h2>{person.name}</h2>
        <div className="profile-dates">{lifespan(person) || 'Dates private'}</div>
        {person.birth.place && <p className="muted mt-2">Born in {person.birth.place}</p>}
        <span className="featured-cta">Explore tree →</span>
      </div>
    </Link>
  );
}
