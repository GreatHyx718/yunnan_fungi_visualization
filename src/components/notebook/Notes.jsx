import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { INK } from "../../utils/theme.js";
import { RoughPaths, STROKE, gen, roughArrowPaths, toPaths } from "../../utils/sketch.jsx";
import DataNote from "./DataNote.jsx";
// styles: notebook.css, loaded once in main.jsx after design.css (importing it here would load it
// earlier and let design.css override the page paper)

// Notebook-style text for scrolling chapters (design doc 2.4). No cards: notes are written on
// the page one after another as the reader scrolls.
//
//   <NotesColumn>  做法 1  notes in a column beside a sticky chart; the current note stops at the
//                          reading line and a hand-drawn leader line points to the chart
//   <ChartNotes>   做法 2  notes written straight onto a full-screen chart, each with an arrow;
//                          earlier notes stay (faded), so the chapter ends as a finished page
//
// Both take `notes` and a `renderChart(active, { still })` function. A note is
//   { id, content, anchor?, aside? }               (+ `at`, `width` for ChartNotes)
// `anchor` names one or more chart elements carrying data-anchor="<name>"; `aside: true` shows
// the note as a taped data note (数据说明) instead of a numbered note.
// Below 900px wide both fall back to a plain layout: the chart, then the notes as a list. The
// chart is then drawn once with `still: true`, so it can show everything the notes talk about.

const NARROW = 900;

/** True when the viewport is at most `px` wide. */
export function useNarrow(px = NARROW) {
  const query = `(max-width: ${px}px)`;
  const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return narrow;
}

/**
 * Index of the current step while `ref` (a tall section with a 100vh sticky stage inside) scrolls
 * past: the scroll distance through the section is split evenly between `count` steps.
 */
export function useScrollStep(ref, count, enabled = true) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!enabled) return undefined;
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const travel = r.height - window.innerHeight;
      const p = travel > 0 ? Math.min(1, Math.max(0, -r.top / travel)) : 0;
      setStep(Math.min(count - 1, Math.floor(p * count)));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [ref, count, enabled]);
  return step;
}

/** Re-render when the element changes size (returns a counter to use as an effect dependency). */
function useSizeTick(ref) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!ref.current) return undefined;
    let raf = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setTick((t) => t + 1));
    });
    ro.observe(ref.current);
    document.fonts?.ready.then(() => setTick((t) => t + 1));
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [ref]);
  return tick;
}

const anchorsOf = (note) => (note.anchor == null ? [] : [].concat(note.anchor));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Rect of a chart element relative to `stage`, or null. */
function anchorRect(stage, name) {
  const el = stage.querySelector(`[data-anchor="${name}"]`);
  if (!el) return null;
  const s = stage.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  return { left: r.left - s.left, top: r.top - s.top, right: r.right - s.left, bottom: r.bottom - s.top };
}

/** Arrow end points from the edge of `from` (a note box) to the nearest side of `to` (an anchor box). */
function connect(from, to, gap = 6) {
  const toC = [(to.left + to.right) / 2, (to.top + to.bottom) / 2];
  let p = [clamp(toC[0], from.left, from.right), clamp(toC[1], from.top, from.bottom)];
  // anchor centre inside the note box: leave from the bottom edge
  if (p[0] > from.left && p[0] < from.right && p[1] > from.top && p[1] < from.bottom) p = [toC[0], from.bottom];
  // for a note beside its anchor, leave at the height of the first line rather than the middle
  if (p[0] === from.left || p[0] === from.right) p[1] = clamp(toC[1], from.top + 10, Math.min(from.bottom, from.top + 28));
  const q = [clamp(p[0], to.left, to.right), clamp(p[1], to.top, to.bottom)];
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
  const ux = (q[0] - p[0]) / len;
  const uy = (q[1] - p[1]) / len;
  return [
    [p[0] + ux * gap, p[1] + uy * gap],
    [q[0] - ux * gap, q[1] - uy * gap],
  ];
}

/** SVG overlay with the hand-drawn arrows; `arrows` = [{ key, from, to, state, seed, bend }]. */
function ArrowLayer({ arrows }) {
  return (
    <svg className="nb-arrows" aria-hidden="true">
      {arrows.map((a) => (
        <g key={a.key} className={`nb-arrow is-${a.state}`}>
          <RoughPaths paths={roughArrowPaths(a.from, a.to, { seed: a.seed, bend: a.bend })} stroke={INK} />
        </g>
      ))}
    </svg>
  );
}

const stateOf = (i, active) => (i < active ? "past" : i === active ? "active" : "future");
/** Note number in a hand-drawn circle; charts use the same number next to what the note is about. */
export function NoteNumber({ n, className = "" }) {
  const paths = useMemo(() => toPaths(gen.circle(14, 14, 23, { roughness: 0.8, stroke: STROKE, strokeWidth: 1.3, seed: 500 + n })), [n]);
  return (
    <span className={`nb-num ${className}`}>
      <svg viewBox="0 0 28 28" aria-hidden="true">
        <RoughPaths paths={paths} stroke="currentColor" />
      </svg>
      <span>{n}</span>
    </span>
  );
}
function NoteBody({ note, index, state }) {
  const content = typeof note.content === "function" ? note.content(state === "active") : note.content;
  if (note.aside) {
    return (
      <div className={`nb-note nb-note--aside is-${state}`}>
        <DataNote>{content}</DataNote>
      </div>
    );
  }
  return (
    <div className={`nb-note is-${state}`}>
      <NoteNumber n={index + 1} className="nb-note__n" />
      <div className="nb-note__body">{content}</div>
    </div>
  );
}
/** Narrow screens: the chart drawn once (still), then the notes as a numbered list. */
function NarrowNotes({ id, notes, renderChart, header, className }) {
  return (
    <section id={id} className={`nb-narrow ${className || ""}`}>
      {header ? <div className="nb-header">{header}</div> : null}
      <div className="nb-narrow__chart">{renderChart(notes.length - 1, { still: true })}</div>
      <ol className="nb-narrow__list">
        {notes.map((n, i) => (
          <li key={n.id || i}>
            <NoteBody note={n} index={i} state="active" />
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * 做法 1 · notes column beside a sticky chart.
 * Props: notes, renderChart(active), header (chapter title, scrolls with the notes),
 * side ("left" | "right": side of the notes), stepVh (scroll length per note, in vh),
 * readingLine (where the current note stops, share of the screen height),
 * gapAbove (CSS length): the chart is centred in the sticky stage; with gapAbove the section is
 * pulled up so that, before the stage sticks, the chart starts this far below what comes before
 * (e.g. the chapter heading) instead of half an empty screen lower.
 * The list gets --note-end (bottom of the current note, in px), so a background drawn on it can
 * fade out below the note.
 */
export function NotesColumn({ id, notes, renderChart, header, side = "left", stepVh = 70, readingLine = 0.4, gapAbove, className = "" }) {
  const narrow = useNarrow();
  const sectionRef = useRef(null);
  const stageRef = useRef(null);
  const colRef = useRef(null);
  const noteRefs = useRef([]);
  const active = useScrollStep(sectionRef, notes.length, !narrow);
  const tick = useSizeTick(stageRef);
  const [shift, setShift] = useState(0);
  const [noteEnd, setNoteEnd] = useState(0);
  const [chartTop, setChartTop] = useState(0);
  const [arrows, setArrows] = useState([]);
  useLayoutEffect(() => {
    if (narrow) return;
    const stage = stageRef.current;
    const col = colRef.current;
    const note = noteRefs.current[active];
    if (!stage || !col || !note) return;
    // move the list so the current note's top sits on the reading line
    const colTop = col.getBoundingClientRect().top - stage.getBoundingClientRect().top;
    const s = stage.clientHeight * readingLine - colTop - note.offsetTop;
    setShift(s);
    setNoteEnd(note.offsetTop + note.offsetHeight);
    const chart = stage.querySelector(".nb-chart > *");
    if (chart) setChartTop(Math.round(chart.getBoundingClientRect().top - stage.getBoundingClientRect().top));
    // leader lines, from where the note will be once the list has moved
    const colLeft = col.getBoundingClientRect().left - stage.getBoundingClientRect().left;
    const box = {
      left: colLeft + note.offsetLeft,
      right: colLeft + note.offsetLeft + note.offsetWidth,
      top: colTop + s + note.offsetTop,
      bottom: colTop + s + note.offsetTop + note.offsetHeight,
    };
    const list = [];
    anchorsOf(notes[active]).forEach((name, k) => {
      const r = anchorRect(stage, name);
      if (!r) return;
      const [from, to] = connect(box, r);
      list.push({ key: `${active}-${k}`, from, to, state: "active", seed: 700 + active * 7 + k, bend: side === "left" ? -0.12 : 0.12 });
    });
    // keep the old (empty) array when there is nothing to draw, so the effect does not loop
    setArrows((prev) => (prev.length === 0 && list.length === 0 ? prev : list));
  }, [active, narrow, tick, readingLine, notes, side]);

  if (narrow) return <NarrowNotes id={id} notes={notes} renderChart={renderChart} header={header} className={className} />;
  return (
    <section
      id={id}
      ref={sectionRef}
      className={`nb-scrolly ${className}`}
      style={{ height: `calc(${notes.length * stepVh}vh + 100vh)`, marginTop: gapAbove ? `calc(${gapAbove} - ${chartTop}px)` : undefined }}
    >
      <div ref={stageRef} className={`nb-stage nb-stage--column nb-stage--notes-${side}`}>
        <div ref={colRef} className="nb-col">
          <div className="nb-col__list" style={{ transform: `translateY(${shift}px)`, "--note-end": `${noteEnd}px` }}>
            {header ? <div className="nb-header">{header}</div> : null}
            {notes.map((n, i) => (
              <div key={n.id || i} ref={(el) => (noteRefs.current[i] = el)} className="nb-col__item">
                <NoteBody note={n} index={i} state={stateOf(i, active)} />
              </div>
            ))}
          </div>
        </div>
        <div className="nb-chart">{renderChart(active, { still: false })}</div>
        <ArrowLayer arrows={arrows} />
      </div>
    </section>
  );
}
/**
 * 做法 2 · notes written onto a full-screen chart.
 * Props: notes (each with `at: [x, y]`, the note's top-left corner as a share of the stage, and
 * optional `width`), renderChart(active), header (shown in the top-left corner), stepVh.
 */
export function ChartNotes({ id, notes, renderChart, header, stepVh = 70, className = "" }) {
  const narrow = useNarrow();
  const sectionRef = useRef(null);
  const stageRef = useRef(null);
  const noteRefs = useRef([]);
  const active = useScrollStep(sectionRef, notes.length, !narrow);
  const tick = useSizeTick(stageRef);
  const [geometry, setGeometry] = useState([]);

  // arrows depend only on layout, not on the step, so they are measured once per size
  const measure = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const s = stage.getBoundingClientRect();
    const list = [];
    notes.forEach((n, i) => {
      const el = noteRefs.current[i];
      if (!el) return;
      const r = el.getBoundingClientRect();
      const box = { left: r.left - s.left, top: r.top - s.top, right: r.right - s.left, bottom: r.bottom - s.top };
      anchorsOf(n).forEach((name, k) => {
        const a = anchorRect(stage, name);
        if (!a) return;
        const [from, to] = connect(box, a);
        list.push({ i, key: `${i}-${k}`, from, to, seed: 800 + i * 7 + k, bend: (i + k) % 2 ? 0.15 : -0.15 });
      });
    });
    setGeometry((prev) => (prev.length === 0 && list.length === 0 ? prev : list));
  }, [notes]);
  useLayoutEffect(() => {
    if (!narrow) measure();
  }, [narrow, tick, measure]);
  const arrows = useMemo(() => geometry.map((g) => ({ ...g, state: stateOf(g.i, active) })), [geometry, active]);

  if (narrow) return <NarrowNotes id={id} notes={notes} renderChart={renderChart} header={header} className={className} />;
  return (
    <section id={id} ref={sectionRef} className={`nb-scrolly ${className}`} style={{ height: `calc(${notes.length * stepVh}vh + 100vh)` }}>
      <div ref={stageRef} className="nb-stage nb-stage--overlay">
        <div className="nb-chart">{renderChart(active, { still: false })}</div>
        <ArrowLayer arrows={arrows} />
        {header ? <div className="nb-header nb-header--corner">{header}</div> : null}
        {notes.map((n, i) => (
          <div
            key={n.id || i}
            ref={(el) => (noteRefs.current[i] = el)}
            className="nb-float"
            style={{ left: `${n.at[0] * 100}%`, top: `${n.at[1] * 100}%`, width: n.width || "17rem" }}
          >
            <NoteBody note={n} index={i} state={stateOf(i, active)} />
          </div>
        ))}
      </div>
    </section>
  );
}
