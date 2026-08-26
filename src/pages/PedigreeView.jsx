import { useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useTreeData, lifespan } from '../hooks/useTreeData.js';
import FamilyTreeChart from '../components/FamilyTreeChart.jsx';

// The tree page, centred on one person at a time. The centre lives in
// component state rather than the URL on purpose: clicking around the
// family re-centres in place instead of piling up browser history, and the
// Retrace buttons give you your steps back.

export default function PedigreeView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const {
    getPerson, getFather, getMother, getChildren, getSpouses, treePath,
  } = useTreeData();

  const [anchorId, setAnchorId] = useState(id);
  const [history, setHistory] = useState([]);
  const [view, setView] = useState('focused'); // 'focused' | 'full'
  const [tipOpen, setTipOpen] = useState(false);

  // Arriving here for a different person (from search, a profile link,
  // whatever) should start fresh, not inherit the previous wander. This is
  // React's during-render reset pattern for state that depends on a prop.
  const [routeId, setRouteId] = useState(id);
  if (routeId !== id) {
    setRouteId(id);
    setAnchorId(id);
    setHistory([]);
    setView('focused');
    setTipOpen(false);
  }

  const person = getPerson(anchorId);
  if (!person) {
    return <div className="page container"><div className="empty-note">Unknown person. <Link to={treePath('/')} className="chip">Home</Link></div></div>;
  }

  // Clicking a relative drops them into the centre. From the whole-family
  // view this also switches you back to the focused hourglass around them,
  // which felt more natural than staying zoomed out.
  const recentre = (pid) => {
    if (!pid || pid === anchorId) return;
    setHistory((h) => [...h, anchorId]);
    setAnchorId(pid);
    setView('focused');
    setTipOpen(true);
  };

  const goBack = () => {
    if (history.length === 0) return;
    setAnchorId(history[history.length - 1]);
    setHistory((h) => h.slice(0, -1));
    setTipOpen(false);
  };

  const returnToStart = () => {
    setAnchorId(id);
    setHistory([]);
    setView('focused');
    setTipOpen(false);
  };

  const father = getFather(person);
  const mother = getMother(person);
  const parents = [father, mother].filter(Boolean);
  const children = getChildren(person);
  const spouses = getSpouses(person).map((s) => s.spouse);
  const atStart = anchorId === id && history.length === 0;

  return (
    <div className="page container">
      <span className="back-link" onClick={() => navigate(-1)}>← Back</span>

      <div style={{ marginBottom: 16 }}>
        <h1 className="serif" style={{ fontSize: '1.9rem', color: 'var(--navy)', margin: '6px 0 2px' }}>{person.name}</h1>
      </div>

      <div className="chart-help" style={{ marginBottom: 14 }}>
        <span className="eyebrow">HOW DO I NAVIGATE THIS TREE?</span>
        <ul>
          <li>
            <b>Re-centre</b>: click anyone (a parent, sibling, spouse or child) to move
            them to the centre focus.
          </li>
          <li>
            <b>Focused view</b> centres on one person, with two generations each way so you’re always
            in the middle: grandparents and parents above, siblings in the centre, then children and grandchildren below.
            <li>▲ more ancestors above, ▼ more descendants below.</li>
          </li>
          <li>
            <b>Whole family</b> opens <i>everyone</i> connected through
            blood <i>or</i> marriage as one big chart, oldest generation at the top down to the
            youngest.
          </li>
          <li>
            <b>Open a profile</b>: re-centre on someone, then choose <b>View profile →</b> in the
            popup, or use <b>View profile</b> in the side panel for whoever is at the centre.
          </li>
          <li>
            <b>Move around</b>: drag to pan, scroll to zoom, or use the <b>+</b>, <b>−</b>, and{' '}
            <b>Reset</b> buttons in the corner of the chart.
          </li>
        </ul>
      </div>

      <div className="card chart-stage chart-shell mt-4">
        <aside className="chart-toolbar">
          <div className="tb-section">
            <span className="tb-label">View</span>
            <button className={`btn ${view === 'focused' ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setView('focused')}>
              Focused view
            </button>
            <button className={`btn ${view === 'full' ? 'btn-gold' : 'btn-ghost'}`} onClick={() => { setView('full'); setTipOpen(false); }}>
              Whole family
            </button>
          </div>

          <div className="tb-section">
            <span className="tb-label">Centre of chart</span>
            <Link to={treePath(`/person/${person.id}`)} className="btn btn-ghost">View profile</Link>
          </div>

          <div className="tb-section">
            <span className="tb-label">Retrace</span>
            <button className="chip" onClick={goBack} disabled={history.length === 0} title="Step back to the previous centre">
              ← Back
            </button>
            <button className="chip" onClick={returnToStart} disabled={atStart} title={`Return to ${getPerson(id)?.name || 'the start'}`}>
              ↩ Return to start
            </button>
          </div>

          <div className="tb-section">
            <span className="tb-label">Move up — parents</span>
            {parents.length === 0 ? (
              <p className="tb-note">No recorded parents for {person.name}.</p>
            ) : parents.map((p) => (
              <button key={p.id} className="chip tb-child" onClick={() => recentre(p.id)} title={`Centre on ${p.name}`}>
                ↑ {p.name}
              </button>
            ))}
          </div>

          {spouses.length > 0 && (
            <div className="tb-section">
              <span className="tb-label">Spouse</span>
              {spouses.map((s) => (
                <button key={s.id} className="chip tb-child" onClick={() => recentre(s.id)} title={`Centre on ${s.name}`}>
                  ⚭ {s.name}
                </button>
              ))}
            </div>
          )}

          <div className="tb-section">
            <span className="tb-label">Move down — children</span>
            {children.length === 0 ? (
              <p className="tb-note">No recorded children for {person.name}.</p>
            ) : children.map((c) => (
              <button key={c.id} className="chip tb-child" onClick={() => recentre(c.id)} title={`Centre on ${c.name}`}>
                ↓ {c.name}
              </button>
            ))}
          </div>
        </aside>

        <div className="chart-canvas" onClick={() => setTipOpen(false)}>
          <FamilyTreeChart
            focalId={person.id}
            mode={view}
            onSelect={recentre}
            tipOpen={tipOpen}
          />
        </div>
      </div>
    </div>
  );
}
