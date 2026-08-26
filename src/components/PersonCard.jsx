import { Link } from 'react-router-dom';
import { useTreeData, lifespan } from '../hooks/useTreeData.js';
import { portraitOf } from '../utils/media.js';
import Avatar from './Avatar.jsx';

// The clickable person tile used all over the app: family sections, search
// results, children lists. The optional role prop puts a small uppercase
// label above the name, like "Spouse" or "m. 1902".
export default function PersonCard({ person, role, size = 'sm' }) {
  const { getMedia, treePath } = useTreeData();
  if (!person) return null;
  const photo = portraitOf(getMedia(person.id));
  const span = lifespan(person);
  const place = person.birth.place || person.death.place || '';

  return (
    <Link to={treePath(`/person/${person.id}`)} className="pcard">
      <Avatar person={person} src={photo} size={size} />
      <div className="grow" style={{ minWidth: 0 }}>
        {role && <div className="pc-role">{role}</div>}
        <div className="pc-name" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {person.name}
        </div>
        <div className="pc-meta">
          {span || '—'}{place ? ` · ${place.split(',')[0]}` : ''}
        </div>
      </div>
    </Link>
  );
}
