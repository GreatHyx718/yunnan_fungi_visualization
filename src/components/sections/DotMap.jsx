import { useMemo, useRef } from "react";
import { geoMercator, geoPath } from "d3-geo";
import { median } from "d3-array";
import { MONTH_ABBR, SEM, countyName, fmt, prefName, prefectures, records } from "../../utils/theme.js";
import { Mark, RoughPaths, STROKE, gen, toPaths } from "../../utils/sketch.jsx";
import { useTip } from "../../utils/ui.jsx";
import { toEnglishName } from "../../utils/placeName.js";
import { NotesColumn } from "../notebook/Notes.jsx";
import DataNote from "../notebook/DataNote.jsx";
import useInView from "../notebook/useInView.js";
// Chapter 2 · observation map (改版方案 第 2 章, 版式 A with a notes column).
//   1 dot = 1 record at its real location, nudged by at most 1.5 map units (as in the Design
//   Scheme sample, section 09 ②); records at the same spot overlap into a darker spot.
//   Each note lights up the prefectures it talks about (deeper paper colour, bold name) and puts
//   its number beside them; dots elsewhere fade while the note is current.
// The map, projection, dot positions, base map and tooltip are exported so chapter 6
// (SeasonPath.jsx) and chapter 7 (PoisonSpecies.jsx) draw the same map.
export const DOT_W = 640;
export const DOT_H = 600;
export const dotProjection = geoMercator().fitExtent(
  [
    [10, 10],
    [DOT_W - 10, DOT_H - 10],
  ],
  prefectures,
);
export const dotPath = geoPath(dotProjection);
export const DOT_R = 2.3;
const JITTER = 3; // total range of the nudge, in map units
const kindOf = (r) => (r.ed === 1 ? "edible" : r.ed === 2 ? "edibleToxic" : "other");
const DRAW_ORDER = { other: 0, edibleToxic: 1, edible: 2 }; // coloured dots on top of the grey ones
const LEGEND = ["edible", "edibleToxic", "other"];
// records whose coordinateUncertaintyInMeters is over 10 km (data/redlist/yunnan_2010_2026.jsonl)
const VAGUE_N = 101;
/**
 * Dot positions, computed once: the projected location plus a small random nudge, so records at
 * the same spot do not hide each other completely. Fixed random source: same layout every time.
 */
function layoutDots() {
  let s = 7;
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const nodes = records
    .filter((r) => r.lon != null && r.lat != null)
    .map((r) => {
      const [x0, y0] = dotProjection([r.lon, r.lat]);
      return { r, kind: kindOf(r), x0, y0, x: x0 + (rand() - 0.5) * JITTER, y: y0 + (rand() - 0.5) * JITTER };
    });
  // drop-in order: north to south, with a little scatter
  const [ymin, ymax] = [Math.min(...nodes.map((n) => n.y0)), Math.max(...nodes.map((n) => n.y0))];
  nodes.forEach((n, i) => {
    n.i = i;
    n.delay = Math.round(((n.y0 - ymin) / (ymax - ymin)) * 1100 + rand() * 300);
  });
  return nodes;
}
export const dots = layoutDots();
// ---------------------------------------------------------------- data for the notes
const PF = { kunming: 530100, yuxi: 530400, lijiang: 530700, lincang: 530900, chuxiong: 532300, banna: 532800, diqing: 533400, nujiang: 533300 };
function useMapData() {
  return useMemo(() => {
    const perPref = new Map();
    const perCounty = new Map();
    for (const { r } of dots) {
      perPref.set(r.pf, (perPref.get(r.pf) || 0) + 1);
      if (!perCounty.has(r.ct)) perCounty.set(r.ct, []);
      perCounty.get(r.ct).push(r);
    }
    const county = (zh) => {
      const c = [...countyName.values()].find((v) => v.name === zh);
      const list = perCounty.get(c.id) || [];
      return { name: toEnglishName(zh), n: list.length, el: median(list, (r) => r.el) };
    };
    const top = [...perPref.entries()].sort((a, b) => b[1] - a[1])[0][0];
    return {
      perPref,
      top,
      placed: dots.length,
      mengla: county("勐腊县"),
      yulong: county("玉龙纳西族自治县"),
      shangrila: county("香格里拉市"),
    };
  }, []);
}
// ---------------------------------------------------------------- map
// label position (map units) for each prefecture: centroid, nudged where dots or borders crowd it
const LABEL_SHIFT = {
  530100: [6, -26], // Kunming: above the city's cluster
  530300: [8, -16],
  530400: [-14, 14],
  530500: [-8, 0],
  530600: [6, -12],
  530700: [14, 6],
  530800: [0, 0],
  530900: [0, 0],
  532300: [-6, 18],
  532500: [0, 10],
  532600: [6, 0],
  532800: [-16, 8],
  532900: [-6, 8],
  533100: [0, 8],
  533300: [-2, 20],
  533400: [0, 24],
};
// note number markers (map units), one entry per note; empty for notes about the whole map
const MARKERS = [[], [[338, 574]], [[92, 40]], [[340, 248]], [[62, 170], [128, 392], [370, 392]]];
const HIGHLIGHT = [[], [PF.banna], [PF.lijiang, PF.diqing], [PF.chuxiong, PF.kunming], [PF.nujiang, PF.lincang, PF.yuxi]];
/** Prefecture name positions (map units), shared with chapter 7. */
export const PLACE_LABELS = prefectures.features.map((f) => {
  const id = f.properties.adcode;
  const [cx, cy] = dotPath.centroid(f);
  const [dx, dy] = LABEL_SHIFT[id] || [0, 0];
  return { id, x: cx + dx, y: cy + dy, name: prefName.get(id).en };
});
/** viewBox of the map: the province plus a small margin (map units). */
export const DOT_VIEW = (() => {
  const [[x0, y0], [x1, y1]] = dotPath.bounds(prefectures);
  return [x0 - 8, y0 - 6, x1 - x0 + 16, y1 - y0 + 12];
})();
const VIEW = DOT_VIEW;
/**
 * The paper base map: thick province edge, prefecture fills and thin prefecture lines.
 * `prefState(adcode)` gives each fill's state class ("on" | "past" | "off"); `children` are drawn
 * between the fills and the lines (e.g. highlighted counties).
 */
export function PrefectureBase({ prefState = () => "off", children }) {
  return (
    <>
      {/* outer border: thick lines under opaque fills, so only the province edge stays thick */}
      {prefectures.features.map((f) => (
        <path key={f.properties.adcode} d={dotPath(f)} className="nb-pref-edge" />
      ))}
      {prefectures.features.map((f) => (
        <path key={f.properties.adcode} d={dotPath(f)} className={`nb-pref is-${prefState(f.properties.adcode)}`} />
      ))}
      {children}
      <g className="nb-pref-lines">
        {prefectures.features.map((f) => (
          <path key={f.properties.adcode} d={dotPath(f)} />
        ))}
      </g>
    </>
  );
}
/** Tooltip content for one record: name, place, month and year, height. */
export function dotTip(r) {
  const place = `${toEnglishName(countyName.get(r.ct)?.name || "")}, ${prefName.get(r.pf)?.en}`;
  const when = [r.m ? MONTH_ABBR[r.m - 1] : null, r.y].filter(Boolean).join(" ");
  return (
    <>
      <strong>{r.sp || (r.ge ? `${r.ge} sp.` : r.fa)}</strong>
      <div>{place}</div>
      <div className="tip-sub">
        {when}
        {r.el != null ? ` · ${fmt(r.el)} m` : ""}
      </div>
    </>
  );
}
const markerCircle = (seed) => toPaths(gen.circle(0, 0, 22, { roughness: 0.8, stroke: STROKE, strokeWidth: 1.3, seed }));
const MARKER_PATHS = MARKERS.map((list, step) => list.map((_, k) => markerCircle(900 + step * 5 + k)));
export function MapMarker({ x, y, n, paths, state, scale }) {
  return (
    <g className={`nb-mapnum is-${state}`} transform={`translate(${x},${y}) scale(${scale})`}>
      <circle r={11} className="nb-mapnum__bg" />
      <RoughPaths paths={paths} stroke="currentColor" />
      <text dy="0.36em" textAnchor="middle">
        {n}
      </text>
    </g>
  );
}
const stepState = (i, active, still) => (still ? "active" : i < active ? "past" : i === active ? "active" : "future");
function DotMapChart({ active, still, d, tip }) {
  const wrapRef = useRef(null);
  const seen = useInView(wrapRef, 0.9);
  const dropped = still || seen;
  const on = new Set(still ? [] : HIGHLIGHT[active] || []);
  const past = new Set(HIGHLIGHT.slice(0, still ? HIGHLIGHT.length : active).flat());
  const prefState = (id) => (on.has(id) ? "on" : past.has(id) ? "past" : "off");
  const fadeOthers = on.size > 0;
  // dots grouped by prefecture, so a step only changes the opacity of 16 groups
  const groups = useMemo(() => {
    const m = new Map();
    for (const n of [...dots].sort((a, b) => DRAW_ORDER[a.kind] - DRAW_ORDER[b.kind])) {
      if (!m.has(n.r.pf)) m.set(n.r.pf, []);
      m.get(n.r.pf).push(n);
    }
    return [...m.entries()];
  }, []);
  const dotLayer = useMemo(
    () =>
      groups.map(([pf, list]) => [
        pf,
        list.map((n) => (
          <circle
            key={n.i}
            data-i={n.i}
            className="nb-dot"
            cx={n.x}
            cy={n.y}
            r={DOT_R}
            fill={SEM[n.kind].color}
            fillOpacity={n.kind === "other" ? 0.7 : 0.95}
            style={{ "--d": `${n.delay}ms` }}
          />
        )),
      ]),
    [groups],
  );
  const onMove = (e) => {
    const i = e.target.dataset?.i;
    if (i == null) return tip.hide();
    tip.show(e, dotTip(dots[+i].r));
  };
  return (
    <figure ref={wrapRef} className={`nb-dotmap${still ? " is-still" : ""}`} style={{ "--ar": VIEW[2] / VIEW[3] }}>
      <div className="nb-dotmap__map">
        <svg viewBox={VIEW.join(" ")} className="nb-dotmap__svg" role="img" aria-label="Map of Yunnan with one dot per record; most records are in Xishuangbanna in the far south and in Lijiang and Diqing in the north-west">
          <PrefectureBase prefState={prefState} />
          <g className={`nb-dots${dropped ? " is-in" : ""}`} onMouseMove={onMove} onMouseLeave={tip.hide}>
            {dotLayer.map(([pf, circles]) => (
              <g key={pf} className={`nb-dotgroup${fadeOthers && !on.has(pf) ? " is-faded" : ""}`}>
                {circles}
              </g>
            ))}
          </g>
          {PLACE_LABELS.map((l) => (
            <text key={l.id} x={l.x} y={l.y} textAnchor="middle" className={`nb-place is-${prefState(l.id)}`}>
              {l.name}
              <tspan className="nb-place__n" dx="4">
                {d.perPref.get(l.id) || 0}
              </tspan>
            </text>
          ))}
          {MARKERS.map((list, step) =>
            list.map(([x, y], k) => <MapMarker key={`${step}-${k}`} x={x} y={y} n={step + 1} paths={MARKER_PATHS[step][k]} state={stepState(step, active, still)} scale={still ? 1.5 : 1.2} />),
          )}
        </svg>
      </div>
      <div className="nb-maplegend" aria-hidden="true">
        <span>1 dot = 1 record:</span>
        {LEGEND.map((k) => (
          <span key={k}>
            <i style={{ background: SEM[k].color }} />
            {SEM[k].label}
          </span>
        ))}
      </div>
      <figcaption>
        {fmt(d.placed)} of the {fmt(records.length)} records have coordinates and are drawn here. Records from the same spot overlap, and for {VAGUE_N} records the
        spot may be more than 10 km off.
      </figcaption>
      {tip.node}
    </figure>
  );
}
// ---------------------------------------------------------------- chapter
/** Dashed box where a landscape sketch will go (改版方案 2.9). */
export const Sketch = ({ children }) => (
  <div className="nb-ph" aria-hidden="true">
    <span>sketch to come</span>
    {children}
  </div>
);
export default function DotMap() {
  const tip = useTip();
  const d = useMapData();
  const n = (id) => fmt(d.perPref.get(id) || 0);
  const nw = (d.perPref.get(PF.lijiang) || 0) + (d.perPref.get(PF.diqing) || 0);
  const highLow = Math.min(d.yulong.el, d.shangrila.el);
  const notes = useMemo(
    () => [
      {
        id: "dots",
        content: <p>Each dot is one record, drawn where it was found. Most of them sit at the two ends of the province: the far south and the north-west.</p>,
      },
      {
        id: "south",
        content: (active) => (
          <>
            <p>
              The tropical south. <Mark show={active}>Xishuangbanna has {n(PF.banna)} records</Mark>, more than any other prefecture. {fmt(d.mengla.n)} of them come
              from {d.mengla.name}, at a median height of {fmt(d.mengla.el)} m.
            </p>
            <Sketch>rainforest around {d.mengla.name}</Sketch>
          </>
        ),
      },
      {
        id: "north-west",
        content: (active) => (
          <>
            <p>
              The north-west mountains.{" "}
              <Mark show={active}>
                Lijiang ({n(PF.lijiang)}) and Diqing ({n(PF.diqing)}) have {fmt(nw)} records together
              </Mark>
              . In {d.yulong.name} and {d.shangrila.name} the median height is over {fmt(Math.floor(highLow / 100) * 100)} m, more than{" "}
              {fmt(Math.floor((highLow - d.mengla.el) / 100) * 100)} m above {d.mengla.name}.
            </p>
            <Sketch>conifer forest below Jade Dragon Snow Mountain</Sketch>
          </>
        ),
      },
      {
        id: "centre",
        content: (
          <p>
            In the middle of the province, Chuxiong ({n(PF.chuxiong)}) and Kunming ({n(PF.kunming)}) have many records too.
          </p>
        ),
      },
      {
        id: "few",
        content: (active) => (
          <>
            <p>
              Few records come from the west and from Yuxi:{" "}
              <Mark show={active} type="underline" color="#3d3a35" strokeWidth={1.6} padding={2}>
                Nujiang {n(PF.nujiang)}, Lincang {n(PF.lincang)}, Yuxi {n(PF.yuxi)}
              </Mark>
              .
            </p>
            {/* data note (数据说明) stuck onto the notebook page under the last note */}
            <DataNote tilt={1.5} className="nb-dotmap__datanote">
              A low count does not have to mean few mushrooms. It also depends on who went there and uploaded what they found.
            </DataNote>
          </>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [d],
  );
  // the heading sits above the sticky part, in the same column and size as chapter 3
  return (
    <section id="map" className="nb-page nb-a">
      <header className="nb-a__head">
        <p className="nb-kicker">Observations by location</p>
        <h2>Mushroom records across Yunnan&rsquo;s prefectures</h2>
      </header>
      <NotesColumn notes={notes} readingLine={0.3} gapAbove="2.2rem" renderChart={(active, { still }) => <DotMapChart active={active} still={still} d={d} tip={tip} />} />
    </section>
  );
}
