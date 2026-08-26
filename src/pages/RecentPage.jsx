import { Link } from 'react-router-dom';
import { useTreeData } from '../hooks/useTreeData.js';
import PersonCard from '../components/PersonCard.jsx';

// Profiles you've opened recently, newest first. This comes straight from
// localStorage, so it's per browser and survives page reloads.
export default function RecentPage() {
  const { recent, getPerson } = useTreeData();
  const recentPeople = recent.map(getPerson).filter(Boolean);

  return (
    <div className="page container">
      <h1 className="serif">Recently Viewed</h1>
      {recentPeople.length === 0 ? (
        <div className="empty-note">
          No profiles viewed yet — <Link to="/search" className="chip">find an ancestor</Link> to begin.
        </div>
      ) : (
        <div className="pcard-grid mt-4">
          {recentPeople.map((p) => <PersonCard key={p.id} person={p} />)}
        </div>
      )}
    </div>
  );
}
