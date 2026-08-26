import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTreeData, lifespan } from '../hooks/useTreeData.js';
import PanZoom from './PanZoom.jsx';
import { layoutWeb, BOX_W, BOX_H, RELATION_LABEL } from '../utils/webLayout.js';

// The "whole family" view: everyone connected to the focal person by blood
// or marriage, drawn as one generation-banded graph. The point of this view
// is exactly what the hourglass can't do, showing all the separate lineages
// that marriages weave together instead of one bloodline at a time. All the
// layout maths live in utils/webLayout.js; this component just draws the
// boxes and connectors and wires up click-to-recentre.
export default function WebTree({ focalId, onSelect, tipOpen = false }) {
  const { getPerson, getParents, getChildren, getSpouses, treePath } = useTreeData();

  const layout = useMemo(() => {
    const ids = (people) => people.map((p) => p.id);
    return layoutWeb({
      focalId,
      parentsOf: (id) => ids(getParents(getPerson(id))),
      childrenOf: (id) => ids(getChildren(getPerson(id))),
      spousesOf: (id) => getSpouses(getPerson(id)).map((s) => s.spouse.id),
      birthYear: (id) => getPerson(id)?.birth.year || 0,
      nameOf: (id) => getPerson(id)?.name || '',
    });
  }, [focalId, getPerson, getParents, getChildren, getSpouses]);

  const { nodes, edges, width, height, focalX } = layout;

  return (
    <PanZoom resetSignal={`web:${focalId}`} min={0.04} fit="height" focusX={focalX}>
      <div className="web-chart" style={{ width, height }}>
        <svg className="web-edges" width={width} height={height} aria-hidden="true">
          {edges.map((e, i) =>
            e.kind === 'spouse' ? (
              <line key={i} x1={e.x1} y1={e.y1} x2={e.x2} y2={e.y2} />
            ) : (
              <path
                key={i}
                d={`M ${e.fx} ${e.fy} L ${e.fx} ${(e.fy + e.cy) / 2} L ${e.cx} ${(e.fy + e.cy) / 2} L ${e.cx} ${e.cy}`}
                fill="none"
              />
            ),
          )}
        </svg>
        {nodes.map((n) => {
          const person = getPerson(n.id);
          if (!person) return null;
          const isFocal = n.id === focalId;
          const style = { left: n.x, top: n.y, width: BOX_W, height: BOX_H };
          return (
            <div
              key={n.id}
              className={`ped-box web-box${isFocal ? ' is-root' : ''}`}
              style={style}
            >
              {isFocal ? (
                <div className="ped-box-link">
                  <div className="ped-name">{person.name}</div>
                  <div className="ped-dates">{lifespan(person) || '—'}</div>
                </div>
              ) : (
                <button
                  type="button"
                  className="ped-box-link ped-box-btn"
                  title={`Centre the chart on ${person.name}`}
                  onClick={(ev) => { ev.preventDefault(); ev.stopPropagation(); onSelect && onSelect(n.id); }}
                >
                  <div className="ped-name">{person.name}</div>
                  <div className="ped-dates">{lifespan(person) || '—'}</div>
                  {RELATION_LABEL[n.relation] && (
                    <div className={`ped-rel ped-rel-${n.relation}`}>{RELATION_LABEL[n.relation]}</div>
                  )}
                </button>
              )}
              {isFocal && tipOpen && (
                <Link
                  to={treePath(`/person/${person.id}`)}
                  className="ped-tip"
                  title={`View ${person.name}'s profile`}
                  onClick={(ev) => ev.stopPropagation()}
                >
                  <span className="ped-tip-name">{person.name}</span>
                  <span className="ped-tip-dates">{lifespan(person) || '—'}</span>
                  <span className="ped-tip-link">View profile →</span>
                </Link>
              )}
            </div>
          );
        })}
      </div>
    </PanZoom>
  );
}
