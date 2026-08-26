import { useState, useRef, useEffect } from 'react';
import { BrowserRouter, Routes, Route, NavLink, Link, Navigate, useParams,} from 'react-router-dom';
import { TreeProvider, useTreeData } from './hooks/useTreeData.js';
import { DEFAULT_TREE, getTreeBySlug, viewTreeMenu } from './trees.js';
import { IconHistory, IconSun, IconMoon } from './components/icons.jsx';
import Home from './pages/Home.jsx';
import SearchPage from './pages/SearchPage.jsx';
import PeoplePage from './pages/PeoplePage.jsx';
import PersonProfile from './pages/PersonProfile.jsx';
import PedigreeView from './pages/PedigreeView.jsx';
import FamilyView from './pages/FamilyView.jsx';
import ChangesPage from './pages/ChangesPage.jsx';
import RecentPage from './pages/RecentPage.jsx';

function Header() {
  const { treePath, editable } = useTreeData();
  return (
    <header className="site-header">
      <div className="container">
        {/* The brand always links to the site root, whatever tree you're in.
            Add-on trees live inside the one archive, they don't get their
            own identity. */}
        <Link to="/" className="brand">
          <span className="b1">Yggdrasil</span>
        </Link>
        <nav className="nav">
          {/* Home always goes to the default tree's homepage. It's the one
              front door; add-on trees don't have homepages of their own. */}
          <NavLink to="/" end>Home</NavLink>
          <NavLink to={treePath('/search')}>Search</NavLink>
          <NavLink to={treePath('/people')}>People</NavLink>
          <ViewTreeNav />
          <NavLink to={treePath('/recent')}>Recently Viewed</NavLink>
          {editable && <ChangesNavLink />}
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}

// The "View Tree" dropdown, shared by the whole archive. The two main family
// lines come first, then a labelled break, then the add-on trees. Every
// entry links by absolute path on purpose, so the menu behaves exactly the
// same no matter which tree you're currently inside. The entries themselves
// live in trees.js (viewTreeMenu).
function ViewTreeNav() {
  const { tree } = useTreeData();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const onClick = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const { primary, others } = viewTreeMenu();
  const item = (e, active) => (
    <Link key={e.key} to={e.to} onClick={() => setOpen(false)} className={active ? 'is-active' : ''}>
      <span className="nav-dd-line">{e.label}</span>
      {e.sub && <span className="nav-dd-role">{e.sub}</span>}
    </Link>
  );

  return (
    <div className="nav-dd" ref={ref}>
      <button className="nav-dd-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu">
        View Tree <span className="nav-dd-chev" aria-hidden>▾</span>
      </button>
      {open && (
        <div className="nav-dd-menu">
          {primary.map((e) => item(e, false))}
          {others.length > 0 && <div className="nav-dd-sep" aria-hidden>Other trees</div>}
          {others.map((e) => item(e, e.treeId === tree.id))}
        </div>
      )}
    </div>
  );
}

// Edit-history icon with a count of active edits. I kept it deliberately
// quieter than the main nav items: findable, but not competing with them.
function ChangesNavLink() {
  const { changes, treePath } = useTreeData();
  const active = (changes || []).filter((c) => !c.undone).length;
  return (
    <NavLink to={treePath('/changes')} className="nav-icon" title="Recent changes" aria-label="Recent changes">
      <IconHistory />
      {active > 0 ? <span className="nav-count">{active}</span> : null}
    </NavLink>
  );
}

// Light/dark toggle. The initial theme is applied by an inline script in
// index.html before React mounts, otherwise the page flashes light on every
// load for dark-mode users. This button just reflects and updates that
// choice by flipping the data-theme attribute the CSS keys off.
function ThemeToggle() {
  const [theme, setTheme] = useState(
    () => document.documentElement.getAttribute('data-theme') || 'light'
  );
  const dark = theme === 'dark';

  function toggle() {
    const next = dark ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('theme', next); } catch { /* ignore */ }
  }

  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={toggle}
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      aria-pressed={dark}
    >
      {dark ? <IconSun /> : <IconMoon />}
    </button>
  );
}

function Loader({ tree }) {
  return (
    <div className="loader-screen">
      <div>
        <h2>Gathering the family records…</h2>
        <p>{`Opening the ${tree?.short || ''} family tree…`}</p>
      </div>
    </div>
  );
}

function ErrorScreen({ message }) {
  return (
    <div className="loader-screen">
      <div>
        <h2>We couldn’t open the archive</h2>
        <p className="mt-2">{message}</p>
        <p className="faint mt-4">Make sure this tree’s GEDCOM and data files are
          present in the <code>public/</code> folder.</p>
      </div>
    </div>
  );
}

// The app for one tree. Routes here are relative, so they resolve under
// whatever base the active tree has: the site root for the default tree,
// /t/{id} for add-ons. Same routes, two mount points.
function Shell() {
  const { status, error, editable, treePath, tree, rootId } = useTreeData();
  if (status === 'loading') return <Loader tree={tree} />;
  if (status === 'error') return <ErrorScreen message={error} />;
  return (
    <div className="shell">
      <Header />
      <main className="grow">
        <Routes>
          {/* Add-on trees have no homepage, they open straight onto their
              pedigree chart instead. */}
          <Route index element={tree.isDefault
            ? <Home />
            : <Navigate to={treePath(`/pedigree/${rootId}`)} replace />} />
          <Route path="search" element={<SearchPage />} />
          <Route path="people" element={<PeoplePage />} />
          <Route path="person/:id" element={<PersonProfile />} />
          {editable && <Route path="changes" element={<ChangesPage />} />}
          <Route path="recent" element={<RecentPage />} />
          <Route path="pedigree/:id" element={<PedigreeView />} />
          <Route path="family/:id" element={<FamilyView />} />
          <Route path="*" element={<Navigate to={treePath('/')} replace />} />
        </Routes>
      </main>
    </div>
  );
}

// Work out which tree the URL points at and mount a provider for it. The
// key matters: keying the provider on tree.id forces a full remount and
// refetch when you switch trees, which is much simpler than teaching the
// provider to swap datasets in place.
function TreeApp() {
  const { treeId } = useParams();
  const tree = getTreeBySlug(treeId);
  return (
    <TreeProvider key={tree.id} tree={tree}>
      <Shell />
    </TreeProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/t/:treeId/*" element={<TreeApp />} />
        <Route path="/*" element={<TreeApp />} />
      </Routes>
    </BrowserRouter>
  );
}
