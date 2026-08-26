import { useRef, useState, useCallback, useEffect, useLayoutEffect } from 'react';

// My little zoom and pan canvas. I didn't want a dependency for this, and
// it turns out one CSS transform (translate plus scale) held in React state
// covers everything the charts need. No scrollbars anywhere.
//
// Wheel or pinch zooms toward the cursor, shift+wheel pans sideways, drag
// pans, the +/- buttons zoom around the centre, and Reset refits the chart.
// It refits whenever resetSignal changes, which the charts use after a
// re-centre or a remeasure.
export default function PanZoom({ children, resetSignal, min = 0.2, max = 3, fit: fitMode = 'width', focusX = null }) {
  const viewportRef = useRef(null);
  const contentRef = useRef(null);
  const drag = useRef(null);
  const moved = useRef(false);
  const [t, setT] = useState({ scale: 1, x: 0, y: 0 });
  const [animate, setAnimate] = useState(false);

  const clamp = useCallback((s) => Math.min(max, Math.max(min, s)), [min, max]);

  const fit = useCallback(() => {
    const vp = viewportRef.current, ct = contentRef.current;
    if (!vp || !ct) return;
    const vw = vp.clientWidth, vh = vp.clientHeight;
    const cw = ct.scrollWidth || ct.offsetWidth || 1;
    const ch = ct.scrollHeight || ct.offsetHeight || 1;
    if (fitMode === 'height') {
      // The hourglass chart is much wider than it is tall, and squeezing it
      // to fit its full width made every name unreadable. So wide charts fit
      // to height instead, at a scale you can actually read, and the long
      // rows of relatives overflow the sides where panning reaches them.
      const scale = clamp(Math.min(1, (vh - 24) / ch));
      // If the caller gave a focus point (the focal person in the web view),
      // centre on that; otherwise centre on the middle of the content.
      const x = focusX != null ? vw / 2 - focusX * scale : (vw - cw * scale) / 2;
      setT({ scale, x, y: Math.max(12, (vh - ch * scale) / 2) });
      return;
    }
    const scale = clamp(Math.min(1, vw / (cw + 32)));
    setT({ scale, x: (vw - cw * scale) / 2, y: 18 });
  }, [clamp, fitMode, focusX]);

  // fit() has to read the rendered chart's size before setting the transform.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useLayoutEffect(() => { setAnimate(false); fit(); }, [fit, resetSignal]);

  const zoomAt = useCallback((clientX, clientY, factor) => {
    const rect = viewportRef.current.getBoundingClientRect();
    const px = clientX - rect.left, py = clientY - rect.top;
    setT((p) => {
      const ns = clamp(p.scale * factor);
      const k = ns / p.scale;
      return { scale: ns, x: px - k * (px - p.x), y: py - k * (py - p.y) };
    });
  }, [clamp]);

  // The wheel listener is attached manually because React's onWheel is
  // passive, and a passive listener can't preventDefault the page scroll.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e) => {
      e.preventDefault();
      setAnimate(false);
      if (e.shiftKey && !e.ctrlKey) {
        setT((p) => ({ ...p, x: p.x - (e.deltaY || e.deltaX) }));
        return;
      }
      // Zoom speed took real tuning. Trackpads fire streams of tiny deltas
      // (zooming felt sluggish) while mouse wheels fire big chunky ones, so
      // I clamp the magnitude and use a stronger factor for trackpad pinch
      // (browsers report pinch with ctrlKey set) than for plain wheels.
      let dy = e.deltaY;
      if (e.deltaMode === 1) dy *= 16;          // delta was in lines, not pixels
      else if (e.deltaMode === 2) dy *= 400;    // or in whole pages
      dy = Math.max(-60, Math.min(60, dy));
      const k = e.ctrlKey ? 0.022 : 0.0075;
      zoomAt(e.clientX, e.clientY, Math.exp(-dy * k));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  const onPointerDown = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Record where the press started but don't capture the pointer yet.
    // Capturing immediately steals the click from the person boxes inside,
    // so nothing in the chart is clickable. The drag only becomes real (and
    // captures) once the pointer moves past a small threshold.
    drag.current = { sx: e.clientX, sy: e.clientY, ox: t.x, oy: t.y, active: false };
    moved.current = false;
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
    if (!d.active) {
      if (Math.abs(dx) + Math.abs(dy) <= 4) return; // still counts as a click
      d.active = true;
      moved.current = true;
      setAnimate(false);
      viewportRef.current.classList.add('grabbing');
      viewportRef.current.setPointerCapture?.(e.pointerId);
    }
    setT((p) => ({ ...p, x: d.ox + dx, y: d.oy + dy }));
  };
  const endDrag = (e) => {
    const d = drag.current;
    if (d?.active) {
      viewportRef.current?.classList.remove('grabbing');
      viewportRef.current?.releasePointerCapture?.(e.pointerId);
    }
    drag.current = null;
  };
  // Releasing a drag still fires a click, and without this that click would
  // re-centre the chart on whoever happened to be under the cursor.
  const onClickCapture = (e) => {
    if (moved.current) { e.stopPropagation(); e.preventDefault(); moved.current = false; }
  };

  const btnZoom = (factor) => {
    const rect = viewportRef.current.getBoundingClientRect();
    setAnimate(true);
    zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, factor);
  };
  const reset = () => { setAnimate(true); fit(); };

  return (
    <div
      className="panzoom-viewport"
      ref={viewportRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onPointerLeave={endDrag}
      onClickCapture={onClickCapture}
    >
      <div
        ref={contentRef}
        className={`panzoom-content ${animate ? 'animate' : ''}`}
        style={{ transform: `translate(${t.x}px, ${t.y}px) scale(${t.scale})` }}
      >
        {children}
      </div>
      <div className="panzoom-controls">
        <button className="pz-btn" onClick={() => btnZoom(1.2)} title="Zoom in" aria-label="Zoom in">+</button>
        <button className="pz-btn" onClick={() => btnZoom(1 / 1.2)} title="Zoom out" aria-label="Zoom out">−</button>
        <button className="pz-btn pz-reset" onClick={reset} title="Reset view">Reset</button>
      </div>
    </div>
  );
}
