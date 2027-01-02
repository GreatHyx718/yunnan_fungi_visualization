import { useId, useMemo } from "react";
import { median } from "d3-array";
import countyGeo from "../../data/counties.json";
import { INK, MONTH_ABBR, countyName, fmt } from "../../utils/theme.js";
import { Mark, ROUGH, RoughPaths, STROKE, gen, hatchedRectPaths, toPaths } from "../../utils/sketch.jsx";
import { useTip } from "../../utils/ui.jsx";
import { toEnglishName } from "../../utils/placeName.js";
import { NotesColumn } from "../notebook/Notes.jsx";
import DataNote from "../notebook/DataNote.jsx";
import { DOT_R, DOT_VIEW, PrefectureBase, Sketch, dotPath, dotProjection, dotTip, dots } from "./DotMap.jsx";
// Chapter 6 · the season's path (改版方案 第 6 章, 版式 A with a notes column).
//   Same map, dots and layout as chapter 2. One note per month, June to October: the month's
//   records turn dark, its busiest county lights up, and a dashed path is drawn from county to
//   county (June -> September); October's way back south is a lighter dotted line round the east,
//   so it does not cross the main path. A timeline above the map marks the month; a strip below
//   gives the median height of each month's records.
// Accent colour: a dark kraft brown, not the poisonous red of the Design Scheme sample (red only
// means poisonous on this site).
const MONTHS = [6, 7, 8, 9, 10];
const ROUTE = "#6B5444"; // theme C.signalDeep
const VIEW = DOT_VIEW;
const [VW, VH] = [VIEW[2], VIEW[3]];
// timeline and height strip are drawn 500 units wide, one 100-unit column per month
const TL_H = 40;
const ST_H = 70;
const colX = (i) => 50 + i * 100;

// ---------------------------------------------------------------- data
const MIN_YEAR_N = 5; // a year counts for the robustness check with >= 5 heights in each half
function useSeasonData() {
  return useMemo(() => {
    const months = MONTHS.map((m) => {
      const list = dots.filter((n) => n.r.m === m).map((n) => n.r);
      const els = list.filter((r) => r.el != null).map((r) => r.el);
      const byCt = new Map();
      list.forEach((r) => byCt.set(r.ct, (byCt.get(r.ct) || 0) + 1));
      const ranked = [...byCt.entries()].sort((a, b) => b[1] - a[1]);
      const county = ([id, n]) => {
        const c = countyName.get(id);
        const own = list.filter((r) => r.ct === id);
        const years = new Map();
        own.forEach((r) => years.set(r.y, (years.get(r.y) || 0) + 1));
        const [topYear, topYearN] = [...years.entries()].sort((a, b) => b[1] - a[1])[0];
        return { id, n, name: toEnglishName(c.name), xy: dotProjection(c.center), topYear, topYearN };
      };
      const share = (f) => Math.round((els.filter(f).length / els.length) * 100);
      return {
        m,
        abbr: MONTH_ABBR[m - 1],
        name: new Date(2000, m - 1, 1).toLocaleString("en-US", { month: "long" }),
        n: list.length,
        median: median(els),
        top: county(ranked[0]),
        second: county(ranked[1]),
        below1200: share((e) => e < 1200),
        above2800: share((e) => e >= 2800),
      };
    });
    // in how many years are the Aug–Sep records higher than the Jun–Jul ones (medians)?
    const years = [...new Set(dots.map((n) => n.r.y))];
    let higher = 0;
    let counted = 0;
    for (const y of years) {
      const h = (ms) => dots.filter((n) => n.r.y === y && ms.includes(n.r.m) && n.r.el != null).map((n) => n.r.el);
      const [a, b] = [h([6, 7]), h([8, 9])];
      if (a.length < MIN_YEAR_N || b.length < MIN_YEAR_N) continue;
      counted += 1;
      if (median(b) > median(a)) higher += 1;
    }
    return { months, higher, counted, seasonN: months.reduce((s, x) => s + x.n, 0) };
  }, []);
}

// ---------------------------------------------------------------- path geometry
// Catmull-Rom through the points, as cubic Bézier pieces [p0, c1, c2, p1]
function smooth(points) {
  return points.slice(1).map((p1, i) => {
    const p0 = points[i];
    const pm = points[i - 1] || p0;
    const pn = points[i + 2] || p1;
    const c1 = [p0[0] + (p1[0] - pm[0]) / 6, p0[1] + (p1[1] - pm[1]) / 6];
    const c2 = [p1[0] - (pn[0] - p0[0]) / 6, p1[1] - (pn[1] - p0[1]) / 6];
    return [p0, c1, c2, p1];
  });
}
const pieceD = (pieces) => `M${pieces[0][0].join(",")}` + pieces.map(([, c1, c2, p1]) => `C${c1.join(",")} ${c2.join(",")} ${p1.join(",")}`).join("");
/** Point and direction (radians) on a Bézier piece at t. */
function pointAt([p0, c1, c2, p1], t) {
  const u = 1 - t;
  const pt = [0, 1].map((k) => u * u * u * p0[k] + 3 * u * u * t * c1[k] + 3 * u * t * t * c2[k] + t * t * t * p1[k]);
  const dv = [0, 1].map((k) => 3 * u * u * (c1[k] - p0[k]) + 6 * u * t * (c2[k] - c1[k]) + 3 * t * t * (p1[k] - c2[k]));
  return [pt, Math.atan2(dv[1], dv[0])];
}
function arrowHead([x, y], ang, seed, size = 7) {
  return [-1, 1].flatMap((s, k) => {
    const a = ang + Math.PI + s * 0.5;
    return toPaths(gen.line(x, y, x + size * Math.cos(a), y + size * Math.sin(a), { roughness: 0.5, stroke: STROKE, strokeWidth: 1.5, seed: seed + k }));
  });
}
// way back south in October: from Shangri-La round the east of the province, east of the
// Kunming cluster (map units)
const RETURN_VIA = [
  [262, 135],
  [300, 232],
  [425, 320],
  [415, 445],
  [330, 488],
];
// label of each month's county: offset from the county centre (map units) and text anchor
const LABEL_AT = {
  6: [-14, 4, "end"],
  7: [-34, -6, "end"],
  8: [8, 22, "start"],
  9: [-26, -8, "end"],
  10: [14, -4, "start"],
};
// on narrow screens the labels are larger: Tengchong's would run off the left edge, so it goes
// to the right of the county there
const LABEL_AT_STILL = { ...LABEL_AT, 7: [16, 4, "start"] };
// counties.json is wound the other way round from what d3-geo expects (each county would fill the
// whole sphere), so the rings are reversed
const rev = (rings) => rings.map((r) => [...r].reverse());
const countyShape = (id) => {
  const f = countyGeo.features.find((x) => x.properties.adcode === id);
  const g = f.geometry;
  return dotPath({ ...f, geometry: { ...g, coordinates: g.type === "Polygon" ? rev(g.coordinates) : g.coordinates.map(rev) } });
};

function useGeometry(months) {
  return useMemo(() => {
    const stops = months.map((x) => x.top.xy);
    // main path June -> September, one piece per month step (piece i ends at month i + 1)
    const main = smooth(stops.slice(0, 4)).map((p, i) => ({
      d: pieceD([p]),
      head: arrowHead(...pointAt(p, 0.52), 300 + i * 3),
    }));
    const back = smooth([stops[3], ...RETURN_VIA, stops[4]]);
    const segments = [
      ...main,
      { d: pieceD(back), head: arrowHead(...pointAt(back[3], 0.5), 320, 6), back: true },
    ];
    const ids = [...new Set(months.map((x) => x.top.id))];
    const shapes = ids.map((id) => ({ id, d: countyShape(id) }));
    // timeline: a pencil line with a small circle for each month
    const tl = {
      line: toPaths(gen.line(24, 27, 476, 27, { roughness: 0.8, bowing: 0.4, stroke: STROKE, strokeWidth: 1.2, seed: 340 })),
      rings: MONTHS.map((_, i) => toPaths(gen.circle(colX(i), 27, 11, { roughness: 0.7, stroke: STROKE, strokeWidth: 1.2, seed: 350 + i }))),
    };
    // height strip: hatched bars from sea level, 2,500 m = 34 units
    const base = 50;
    const barH = (el) => (el / 2500) * 34;
    const bars = months.map((x, i) => {
      const h = barH(x.median);
      const p = hatchedRectPaths(colX(i) - 19, base - h, 38, h, "other", 360 + i * 4, {
        hatch: { fillStyle: "hachure", hachureAngle: 60, hachureGap: 4.2, fillWeight: 0.9 },
      });
      return { ...p, top: base - h };
    });
    const baseline = toPaths(gen.line(20, base, 480, base, { ...ROUGH, stroke: STROKE, strokeWidth: 1.1, seed: 380 }));
    return { stops, segments, shapes, tl, bars, base, baseline };
  }, [months]);
}

// ---------------------------------------------------------------- chart
const stateOf = (i, active, still) => (still ? "on" : i < active ? "past" : i === active ? "on" : "future");

function SeasonChart({ active, still, data, tip }) {
  const uid = useId().replace(/:/g, "");
  const { months } = data;
  const g = useGeometry(months);
  const cur = months[active];
  // county fill: the current month's county, then counties of earlier months
  const countyState = (id) => {
    if (still) return "on";
    if (cur.top.id === id) return "on";
    return months.slice(0, active).some((x) => x.top.id === id) ? "past" : "off";
  };
  // dots grouped by month; the current month is drawn last, on top
  const groups = useMemo(() => {
    const m = new Map();
    for (const n of dots) {
      const k = MONTHS.includes(n.r.m) ? n.r.m : 0;
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(n);
    }
    return [...m.entries()].map(([k, list]) => [
      k,
      list.map((n) => <circle key={n.i} data-i={n.i} className="nb-sdot" cx={n.x} cy={n.y} r={DOT_R} />),
    ]);
  }, []);
  const order = still ? groups : [...groups].sort((a, b) => (a[0] === cur.m) - (b[0] === cur.m));
  const onMove = (e) => {
    const i = e.target.dataset?.i;
    if (i == null) return tip.hide();
    tip.show(e, dotTip(dots[+i].r));
  };
  // segment i (0-3: Jun->Jul ... Sep->Oct back) is drawn once the reader reaches month i + 1
  const drawn = (i) => still || active >= i + 1;
  const heightNote = `Median height: ${months.map((x) => `${x.abbr} ${fmt(x.median)} m`).join(", ")}.`;
  return (
    <figure className={`nb-dotmap nb-season${still ? " is-still" : ""}`} style={{ "--hr": VH / VW + (TL_H + ST_H) / 500 }}>
      {/* timeline: the filled marker moves to the current month */}
      <div className="nb-season__tl">
        <svg viewBox={`0 0 500 ${TL_H}`} aria-hidden="true">
          <RoughPaths paths={g.tl.line} stroke={INK} />
          {months.map((x, i) => (
            <g key={x.m} className={`nb-tl is-${stateOf(i, active, still)}`}>
              <RoughPaths paths={g.tl.rings[i]} stroke={INK} />
              <circle cx={colX(i)} cy={27} r={2.6} fill={ROUTE} className="nb-tl__past" />
              <text x={colX(i)} y={11} textAnchor="middle">
                {x.abbr}
              </text>
            </g>
          ))}
          {still ? null : <circle className="nb-tl__marker" r={6.5} cx={0} cy={27} style={{ transform: `translateX(${colX(active)}px)` }} fill={ROUTE} />}
        </svg>
      </div>
      <div className="nb-dotmap__map">
        <svg viewBox={VIEW.join(" ")} className="nb-dotmap__svg" role="img" aria-label={`Map of Yunnan with one dot per record. The busiest county moves from Mengla in the south in June to Tengchong, Yulong and Shangri-La in the north-west, and back to Mengla in October. ${heightNote}`}>
          <defs>
            {g.segments.map((s, i) => (
              <mask key={i} id={`${uid}-m${i}`} maskUnits="userSpaceOnUse" x={VIEW[0] - 20} y={VIEW[1] - 20} width={VW + 40} height={VH + 40}>
                <path d={s.d} pathLength="1" className={`nb-route__reveal${drawn(i) ? " is-drawn" : ""}`} />
              </mask>
            ))}
          </defs>
          <PrefectureBase>
            {g.shapes.map((s) => (
              <path key={s.id} d={s.d} className={`nb-county is-${countyState(s.id)}`} />
            ))}
          </PrefectureBase>
          <g className="nb-sdots" onMouseMove={onMove} onMouseLeave={tip.hide}>
            {order.map(([k, circles]) => (
              <g key={k} className={`nb-sgroup${(still ? k !== 0 : k === cur.m) ? " is-on" : ""}${still ? " is-still" : ""}`}>
                {circles}
              </g>
            ))}
          </g>
          <g className="nb-route" style={{ "--route": ROUTE }}>
            {g.segments.map((s, i) => (
              <g key={i} className={`nb-route__seg${s.back ? " is-back" : ""}${drawn(i) ? " is-drawn" : ""}`}>
                <path d={s.d} mask={`url(#${uid}-m${i})`} className="nb-route__line" />
                <g className="nb-route__head">
                  <RoughPaths paths={s.head} stroke={ROUTE} />
                </g>
              </g>
            ))}
          </g>
          {months.map((x, i) => {
            const [cx, cy] = x.top.xy;
            const [dx, dy, anchor] = (still ? LABEL_AT_STILL : LABEL_AT)[x.m];
            const state = stateOf(i, active, still);
            // Mengla is the stop for June and October: one dot, two labels
            const dot = months.findIndex((y) => y.top.id === x.top.id) === i;
            const dotState = still || months.some((y, j) => y.top.id === x.top.id && j <= active) ? "on" : "future";
            return (
              <g key={x.m} className={`nb-stop is-${state}`}>
                {dot ? <circle cx={cx} cy={cy} r={4.6} className={`nb-stop__dot is-${dotState}`} fill={ROUTE} /> : null}
                <text x={cx + dx} y={cy + dy} textAnchor={anchor} className="nb-stop__label">
                  <tspan className="nb-stop__m">{x.abbr}</tspan>
                  <tspan x={cx + dx} dy="1.15em">
                    {x.top.name} {x.top.n}
                  </tspan>
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      {/* median height of each month's records, one bar per month under the timeline column */}
      <div className="nb-season__strip">
        <p className="nb-season__strip-title">Median height of the month&rsquo;s records</p>
        <svg viewBox={`0 0 500 ${ST_H}`} aria-hidden="true">
          {g.bars.map((b, i) => {
            const state = stateOf(i, active, still);
            return (
              <g key={i} className={`nb-sbar is-${state}`}>
                <RoughPaths paths={b.fill} fill={state === "on" && !still ? ROUTE : "#a49c8d"} />
                <RoughPaths paths={b.outline} stroke={INK} />
                <text x={colX(i)} y={b.top - 7} textAnchor="middle" className="nb-sbar__v">
                  {fmt(months[i].median)} m
                </text>
                <text x={colX(i)} y={g.base + 17} textAnchor="middle" className="nb-sbar__m">
                  {months[i].abbr}
                </text>
              </g>
            );
          })}
          <RoughPaths paths={g.baseline} stroke={INK} />
        </svg>
      </div>
      <figcaption>
        1 dot = 1 record; dark: {still ? "June to October" : `${cur.name} (${fmt(cur.n)})`}. Heights are estimated from the coordinates (DEM, ±200 m).
      </figcaption>
      {tip.node}
    </figure>
  );
}

// ---------------------------------------------------------------- chapter
export default function SeasonPath() {
  const tip = useTip();
  const data = useSeasonData();
  const notes = useMemo(() => {
    const [jun, jul, aug, sep, oct] = data.months;
    return [
      {
        id: "jun",
        content: (active) => (
          <p>
            June starts in the warm south. <Mark show={active}>{jun.top.name} has the most records ({jun.top.n})</Mark>, and {jun.below1200}% of June records are below
            1,200 m.
          </p>
        ),
      },
      {
        id: "jul",
        content: (active) => (
          <p>
            In July the busiest county is in the west: <Mark show={active}>{jul.top.name} ({jul.top.n})</Mark>, just ahead of {jul.second.name} ({jul.second.n}). The
            median height rises to {fmt(jul.median)} m.
          </p>
        ),
      },
      {
        id: "aug",
        content: (active) => (
          <p>
            August is the peak. <Mark show={active}>{aug.top.name}, in the north-west mountains, has {aug.top.n} records</Mark>, and only {aug.below1200}% of August
            records are below 1,200 m.
          </p>
        ),
      },
      {
        id: "sep",
        content: (active) => (
          <p>
            In September the records are higher still. <Mark show={active}>{sep.top.name} has the most ({sep.top.n})</Mark>; the median height is {fmt(sep.median)} m,
            and {sep.above2800}% of the records are above 2,800 m (in June: {jun.above2800}%).
          </p>
        ),
      },
      {
        id: "oct",
        content: (active) => (
          <>
            <p>
              In October the most records are back in the south, in {oct.top.name} ({oct.top.n}), and the median height drops to {fmt(oct.median)} m.{" "}
              <Mark show={active} type="underline" color={INK} strokeWidth={1.6} padding={2}>
                Grandma knew where to go in each month.
              </Mark>
            </p>
            <Sketch>Grandma pointing the way</Sketch>
            <DataNote tilt={1.5} className="nb-dotmap__datanote">
              Some top counties rest on one year: {aug.top.topYearN} of {aug.top.name}&rsquo;s {aug.top.n} August records are from {aug.top.topYear},{" "}
              {sep.top.topYearN} of {sep.top.name}&rsquo;s {sep.top.n} September ones from {sep.top.topYear}. The climb itself shows in {data.higher} of the{" "}
              {data.counted} years with enough records.
            </DataNote>
          </>
        ),
      },
    ];
  }, [data]);
  return (
    <section id="hotspots" className="nb-page nb-a">
      <header className="nb-a__head">
        <p className="nb-kicker">Observations by month and location</p>
        <h2>The busiest county and the median height of the records, month by month</h2>
      </header>
      <NotesColumn notes={notes} readingLine={0.3} gapAbove="2.2rem" renderChart={(active, { still }) => <SeasonChart active={active} still={still} data={data} tip={tip} />} />
    </section>
  );
}
