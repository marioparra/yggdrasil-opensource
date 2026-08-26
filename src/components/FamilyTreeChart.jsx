import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTreeData, lifespan } from '../hooks/useTreeData.js';
import PanZoom from './PanZoom.jsx';
import WebTree from './WebTree.jsx';
import { bloodRelatives, relationToFocal, RELATION_LABEL } from '../utils/webLayout.js';

// The family chart, in two modes sharing one component.
//
// "Focused" is the hourglass: one person in the middle, grandparents fanning
// in at the top, then parents with their siblings, then the focal person
// with theirs, then children and grandchildren below. Clicking anyone
// re-centres the whole view on them, which is how you wander the tree.
//
// "Full" draws the entire connected family, everyone reachable through
// blood or marriage. That cannot be a single tree because marriages keep
// joining separate bloodlines, so it renders as a generation-banded graph
// instead. The maths for that live in utils/webLayout.js and the drawing in
// WebTree. Clicking a person there drops you back into focused mode on them.
//
// One layout trick worth knowing about: the top half is a CSS grid with
// 1fr auto 1fr columns, so the seam between father and mother always lands
// on the chart's centre axis no matter how lopsided the two sides are. The
// bottom half is a centred ul/li tree whose root hub sits on that same
// axis, which is why the two halves line up without any measuring.

const byBirth = (a, b) =>
  ((a.person.birth.year || 9999) - (b.person.birth.year || 9999)) ||
  a.person.name.localeCompare(b.person.name);

export default function FamilyTreeChart({ focalId, mode = 'focused', onSelect, tipOpen = false }) {
  const { getPerson, getParents, getFather, getMother, getSpouses, getChildren, getSiblings } = useTreeData();

  const primarySpouse = useCallback(
    (p) => (p ? getSpouses(p)[0]?.spouse || null : null),
    [getSpouses],
  );

  // Blood/marriage classification for the relation pills, using the exact
  // same logic as the whole-family view so a person never reads differently
  // between the two modes. It re-runs every time the chart recentres because
  // "blood relative" only means anything relative to who you're looking at.
  const { blood, ancestors } = useMemo(
    () => bloodRelatives(
      focalId,
      (id) => getParents(getPerson(id)).map((p) => p.id),
      (id) => getChildren(getPerson(id)).map((p) => p.id),
    ),
    [focalId, getParents, getChildren, getPerson],
  );
  const relationOf = useCallback(
    (id) => relationToFocal(id, focalId, blood, ancestors),
    [focalId, blood, ancestors],
  );

  const model = useMemo(() => {
    const F = getPerson(focalId);
    if (!F) return null;
    if (mode === 'full') return { F };

    const father = getFather(F);
    const mother = getMother(F);

    const couplesOf = (people) =>
      people.map((p) => ({ person: p, spouse: primarySpouse(p) }));

    // Parents row. The father goes at the right edge of his side and the
    // mother at the left edge of hers, so the couple meet in the middle of
    // the chart and the aunts and uncles fan outward from them.
    const fatherSibs = father ? couplesOf(getSiblings(father)).sort(byBirth) : [];
    const motherSibs = mother ? couplesOf(getSiblings(mother)).sort(byBirth) : [];

    const focalGen = [
      ...couplesOf(getSiblings(F)),
      { person: F, spouse: primarySpouse(F), isFocal: true },
    ].sort(byBirth);

    return {
      F, father, mother,
      pGF: father ? getFather(father) : null,
      pGM: father ? getMother(father) : null,
      mGF: mother ? getFather(mother) : null,
      mGM: mother ? getMother(mother) : null,
      paternalRow: [...fatherSibs, father ? { person: father, isParent: true } : null].filter(Boolean),
      maternalRow: [mother ? { person: mother, isParent: true } : null, ...motherSibs].filter(Boolean),
      focalGen,
      // Children come with their own children attached, so the focal person
      // sits properly in the middle of an hourglass: two generations up and
      // two generations down.
      children: couplesOf(getChildren(F)).sort(byBirth).map((c) => ({
        ...c,
        kids: couplesOf(getChildren(c.person)).sort(byBirth),
      })),
    };
  }, [focalId, mode, primarySpouse, getPerson, getFather, getMother, getChildren, getSiblings]);

  // Whether a person has relatives the chart isn't currently showing. Boxes
  // get a small stub above or below when there is more to see, so you can
  // tell a real dead end from a cropped branch before clicking into it.
  const hasParents = useCallback((p) => !!(p && (getFather(p) || getMother(p))), [getFather, getMother]);
  const hasKids = useCallback((p) => !!(p && getChildren(p).length > 0), [getChildren]);

  // Why the connector between the parents and the focal row is measured
  // instead of pure CSS: the hourglass top is two independent mini-trees,
  // and each one centres a parent under that parent's own ancestors, so the
  // two parents almost never land where a fixed marriage bar would expect
  // them. The first version drew the bar with CSS and it floated in space,
  // attached to nothing. So the measure pass reads the rendered boxes
  // and draws the connector to their actual positions. It also evens up the
  // two side widths to keep the chart balanced.
  const [sideWidth, setSideWidth] = useState(null);
  const [connector, setConnector] = useState(null);
  const chartRef = useRef(null);
  const roRef = useRef(null);

  // Positions are measured with getBoundingClientRect for sub-pixel accuracy
  // (offsetLeft/offsetTop round to whole pixels, which left a visible 1px jog
  // where the SVG met the CSS stub), then divided by the chart's current
  // scale so PanZoom's transform cancels out and the numbers are always in
  // the chart's own layout space.
  const measure = useCallback(() => {
    const el = chartRef.current;
    if (!el) return;
    let max = 0;
    el.querySelectorAll('.ft-mini').forEach((t) => { max = Math.max(max, t.offsetWidth); });
    if (max) setSideWidth((prev) => (prev === max ? prev : max));

    const base = el.getBoundingClientRect();
    const k = el.offsetWidth ? base.width / el.offsetWidth : 1;
    const pos = (node) => {
      const r = node.getBoundingClientRect();
      return { x: (r.left - base.left) / k, y: (r.top - base.top) / k, w: r.width / k, h: r.height / k };
    };
    const hub = el.querySelector('.ft-spine .ft-hub');
    const parents = [...el.querySelectorAll('.ped-box.is-parent')]
      .map(pos)
      .sort((a, b) => a.x - b.x);
    if (!hub || parents.length === 0) { setConnector((p) => (p === null ? p : null)); return; }
    // End the SVG at the hub itself — the 0×0 point the spine's CSS
    // connectors hang from — not at the spine box's centre, which drifts
    // from the hub whenever padding shifts content inside the box. The +0.5
    // matches the CSS stub's rendering: a 1px border-left fills rightward
    // from the hub's x, so its visual centre (where a centred SVG stroke
    // must land) is half a pixel further right.
    const hp = pos(hub);
    const endX = hp.x + 0.5;
    const endY = hp.y;
    let bar = null, midX, barY;
    if (parents.length >= 2) {
      const f = parents[0], m = parents[parents.length - 1];
      const fr = f.x + f.w, ml = m.x;
      barY = (f.y + f.h / 2 + m.y + m.h / 2) / 2;
      bar = { x1: fr, x2: ml };
      midX = (fr + ml) / 2;
    } else {
      const p = parents[0];
      midX = p.x + p.w / 2;
      barY = p.y + p.h;
    }
    // A sub-pixel dog-leg renders as a visible kink at high zoom — when the
    // drop is already on the centre axis (±1px), draw it dead straight.
    if (Math.abs(midX - endX) < 1) midX = endX;
    const next = { bar, midX, barY, endX, endY };
    setConnector((prev) => {
      if (prev && prev.midX === midX && prev.barY === barY && prev.endX === endX && prev.endY === endY
        && (!!prev.bar === !!bar) && (!bar || (prev.bar.x1 === bar.x1 && prev.bar.x2 === bar.x2))) return prev;
      return next;
    });
  }, []);

  // Not a one-shot snapshot. This re-measures after every commit, plus via
  // a ResizeObserver for layout changes React can't see, like webfont swaps
  // and container resizes. Cheap enough because the setters bail out when
  // nothing actually moved.
  // Measuring the DOM then storing the result is the point here; the
  // setters bail out when nothing moved, so this can't cascade.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useLayoutEffect(measure);
  const setChartEl = useCallback((el) => {
    chartRef.current = el;
    if (roRef.current) { roRef.current.disconnect(); roRef.current = null; }
    if (el && typeof ResizeObserver !== 'undefined') {
      roRef.current = new ResizeObserver(measure);
      roRef.current.observe(el);
    }
  }, [measure]);

  if (!model) return null;

  if (mode === 'full') {
    return <WebTree focalId={focalId} onSelect={onSelect} tipOpen={tipOpen} />;
  }

  const { pGF, pGM, mGF, mGM, paternalRow, maternalRow, focalGen, children } = model;
  const hasAncestors = paternalRow.length > 0 || maternalRow.length > 0;
  const cellStyle = sideWidth ? { width: sideWidth } : undefined;

  return (
    <PanZoom resetSignal={`focused:${focalId}:${sideWidth || 0}`} min={0.15} fit="height">
      <div className="ft-chart" ref={setChartEl}>
        {hasAncestors && connector && (
          <svg className="ft-links" aria-hidden="true">
            {connector.bar && (
              <line x1={connector.bar.x1} y1={connector.barY} x2={connector.bar.x2} y2={connector.barY} />
            )}
            <path
              d={`M ${connector.midX} ${connector.barY} V ${(connector.barY + connector.endY) / 2} H ${connector.endX} V ${connector.endY}`}
              fill="none"
            />
          </svg>
        )}
        {hasAncestors && (
          <>
            <div className="ft-top">
              <div className="ft-cell ft-cell-l" style={cellStyle}>
                {paternalRow.length > 0 && (
                  <MiniTree
                    root={{ a: pGF, b: pGM }}
                    rootMoreUp={hasParents(pGF)} rootSpouseMoreUp={hasParents(pGM)}
                    rootEndUp={!!pGF && !hasParents(pGF)} rootSpouseEndUp={!!pGM && !hasParents(pGM)}
                    childRow={paternalRow} hasKids={hasKids} hasParents={hasParents} relationOf={relationOf} onSelect={onSelect}
                  />
                )}
              </div>
              <div className="ft-cell ft-cell-c" />
              <div className="ft-cell ft-cell-r" style={cellStyle}>
                {maternalRow.length > 0 && (
                  <MiniTree
                    root={{ a: mGF, b: mGM }}
                    rootMoreUp={hasParents(mGF)} rootSpouseMoreUp={hasParents(mGM)}
                    rootEndUp={!!mGF && !hasParents(mGF)} rootSpouseEndUp={!!mGM && !hasParents(mGM)}
                    childRow={maternalRow} hasKids={hasKids} hasParents={hasParents} relationOf={relationOf} onSelect={onSelect}
                  />
                )}
              </div>
            </div>
            <div className="ft-join" />
          </>
        )}

        <div className="tree ft-spine">
          <ul>
            <li>
              <div className="ft-hub" />
              <ul>
                {focalGen.map((n) => (
                  <li key={n.person.id}>
                    <CoupleBox
                      a={n.person} b={n.spouse}
                      focal={n.isFocal} tipOpen={n.isFocal && tipOpen}
                      moreDown={!n.isFocal && hasKids(n.person)}
                      endUp={n.isFocal && !hasAncestors}
                      relationOf={relationOf} onSelect={onSelect}
                    />
                    {n.isFocal && children.length > 0 && (
                      <ul>
                        {children.map((c) => (
                          <li key={c.person.id}>
                            <CoupleBox a={c.person} b={c.spouse} relationOf={relationOf} onSelect={onSelect} />
                            {c.kids.length > 0 && (
                              <ul>
                                {c.kids.map((g) => (
                                  <li key={g.person.id}>
                                    <CoupleBox a={g.person} b={g.spouse} moreDown={hasKids(g.person)} relationOf={relationOf} onSelect={onSelect} />
                                  </li>
                                ))}
                              </ul>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            </li>
          </ul>
        </div>
      </div>
    </PanZoom>
  );
}

// One grandparent couple with their children fanned out beneath them, drawn
// with the shared ul/li tree connectors. If neither grandparent is known the
// children still render as a bare row with no root box.
function MiniTree({ root, rootMoreUp, rootSpouseMoreUp, rootEndUp, rootSpouseEndUp, childRow, hasKids, hasParents, relationOf, onSelect }) {
  const hasRoot = root.a || root.b;
  return (
    <div className="tree ft-mini">
      <ul>
        <li>
          {hasRoot
            ? <CoupleBox a={root.a} b={root.b} moreUp={rootMoreUp} spouseMoreUp={rootSpouseMoreUp} endUp={rootEndUp} spouseEndUp={rootSpouseEndUp} relationOf={relationOf} onSelect={onSelect} />
            : <div className="ft-hub" />}
          <ul>
            {childRow.map((c) => (
              <li key={c.person.id}>
                <CoupleBox
                  a={c.person} b={c.spouse} parent={c.isParent}
                  moreDown={!c.isParent && hasKids(c.person)}
                  endUp={c.isParent && !hasParents(c.person)}
                  relationOf={relationOf} onSelect={onSelect}
                />
              </li>
            ))}
          </ul>
        </li>
      </ul>
    </div>
  );
}

// A person plus their spouse if they have one, joined by a marriage bond.
// The moreUp/moreDown stubs belong to the blood relative (a). The spouse (b)
// only gets a stub via spouseMoreUp, which really only comes up on
// grandparent couples where both partners are ancestors in their own right.
function CoupleBox({ a, b, focal, parent, tipOpen, moreUp, moreDown, spouseMoreUp, endUp, spouseEndUp, relationOf, onSelect }) {
  return (
    <div className="ft-couple">
      <PersonBox person={a} focal={focal} parent={parent} tipOpen={tipOpen} moreUp={moreUp} moreDown={moreDown} endUp={endUp} relation={a && relationOf ? relationOf(a.id) : null} onSelect={onSelect} />
      {b && (
        <>
          <span className="ft-bond" />
          <PersonBox person={b} moreUp={spouseMoreUp} endUp={spouseEndUp} relation={relationOf ? relationOf(b.id) : null} onSelect={onSelect} />
        </>
      )}
    </div>
  );
}

function PersonBox({ person, focal, parent, tipOpen, moreUp, moreDown, endUp, relation, onSelect }) {
  const { treePath } = useTreeData();
  if (!person) {
    return <div className="ped-box empty"><div className="ped-name">Unknown</div></div>;
  }
  const content = (
    <>
      <div className="ped-name">{person.name}</div>
      <div className="ped-dates">{lifespan(person) || '—'}</div>
      {RELATION_LABEL[relation] && (
        <div className={`ped-rel ped-rel-${relation}`}>{RELATION_LABEL[relation]}</div>
      )}
      {moreUp && <span className="ft-more ft-more-up" aria-hidden="true" />}
      {moreDown && <span className="ft-more ft-more-down" aria-hidden="true" />}
      {endUp && <span className="ft-end">Line ends here</span>}
    </>
  );
  const cls = `ped-box${focal ? ' is-root' : ''}${parent ? ' is-parent' : ''}`;
  return (
    <div className={cls}>
      {focal ? (
        <div className="ped-box-link">{content}</div>
      ) : (
        <button
          type="button"
          className="ped-box-link ped-box-btn"
          title={`Centre the chart on ${person.name}`}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); onSelect && onSelect(person.id); }}
        >
          {content}
        </button>
      )}
      {focal && tipOpen && (
        <Link
          to={treePath(`/person/${person.id}`)}
          className="ped-tip"
          title={`View ${person.name}'s profile`}
          onClick={(e) => e.stopPropagation()}
        >
          <span className="ped-tip-name">{person.name}</span>
          <span className="ped-tip-dates">{lifespan(person) || '—'}</span>
          <span className="ped-tip-link">View profile →</span>
        </Link>
      )}
    </div>
  );
}
