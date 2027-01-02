import { useId, useMemo, useRef } from "react";
import { scaleLinear } from "d3-scale";
import { INK, MONTH_ABBR, SEM, cdc, fmt, records } from "../../utils/theme.js";
import { InkLoop, Mark, PenDotDefs, ROUGH, RoughPaths, STROKE, gen, hatchedRectPaths, loopPaths, penDotShapes, toPaths } from "../../utils/sketch.jsx";
import { useNarrow, useScrollStep } from "../notebook/Notes.jsx";
import DataNote from "../notebook/DataNote.jsx";
import useInView from "../notebook/useInView.js";
import { Sketch } from "./DotMap.jsx";
// Chapter 8 · poisoning cases (改版方案 第 8 章, 版式 E: one point per screen).
//   Screen 1  1 dot = 1 patient, 2020–2025, grouped by year; the deaths turn poisonous red. Then
//             the 2025 incidents by month come in below, with June–August bracketed.
//   Screen 2  two handwritten lists on facing pages: the species that poisoned people in Yunnan in
//             at least 4 of the 6 years, and the species recorded most often on this site. Nothing
//             joins the two pages; that is the point.
//   Screen 3  Grandma's rule on one notebook page, leading into storyboard 9.
// Screens 1 and 2 pin for a few scroll steps. Inside them everything is sized in canvas units
// (--u, see .c8-canvas), so a screen keeps its layout at any window size; SVG charts use the
// same units (1 viewBox unit = 1 --u).
const YEARS = [2020, 2021, 2022, 2023, 2024, 2025];
const STEP_VH = 80;
const sum = (list, f) => list.reduce((a, d) => a + f(d), 0);
const pct = (a, b) => `${Math.round((a / b) * 100)}%`;

// ---------------------------------------------------------------- data
const annual = YEARS.map((y) => cdc.annual.find((d) => d.year === y));
const PATIENTS = sum(annual, (d) => d.patients);
const DEATHS = sum(annual, (d) => d.deaths);
const MIN_PATIENTS = Math.min(...annual.map((d) => d.patients));
const MAX_PATIENTS = Math.max(...annual.map((d) => d.patients));
const NO_DEATHS = annual.filter((d) => d.deaths === 0).map((d) => d.year);
const monthly = cdc.monthly2025;
const INCIDENTS = sum(monthly, (d) => d.incidents);
const PEAK_MONTHS = [6, 7, 8];
const PEAK_INCIDENTS = sum(
  monthly.filter((d) => PEAK_MONTHS.includes(d.month)),
  (d) => d.incidents,
);
// CDC species tables, Yunnan rows only (scripts/build-data.mjs, checked against cdc/pdfs/)
const POISON_SP = cdc.yunnanSpecies;
const ALL_ZERO = POISON_SP.filter((s) => s.rec === 0).length;
// left page: poisoned someone in Yunnan in at least MIN_YEARS of the 6 years (table order: most
// years first, then most incidents)
const MIN_YEARS = 4;
const LEFT = POISON_SP.filter((s) => s.years.length >= MIN_YEARS).map((s) => ({
  ...s,
  kinds: YEARS.map((y) => (s.years.includes(y) ? "poisonous" : null)),
}));
// right page: the most recorded species on the site (each with at least MIN_RECORDS records)
const MIN_RECORDS = 9;
const recBySp = new Map();
records.forEach((r) => r.sp && recBySp.set(r.sp, (recBySp.get(r.sp) || 0) + 1));
const RIGHT = [...recBySp.entries()]
  .filter(([, n]) => n >= MIN_RECORDS)
  .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  .map(([sp, rec]) => {
    const poison = POISON_SP.find((s) => s.sp === sp);
    const named = cdc.yunnanNamedEdible.filter((x) => x.sp === sp);
    // a year box: poisoned someone (red), named but listed as edible (ochre), named as unclassified (grey)
    const kinds = YEARS.map((y) =>
      poison?.years.includes(y) ? "poisonous" : named.some((x) => x.year === y && x.mark === "E") ? "edibleToxic" : named.some((x) => x.year === y) ? "other" : null,
    );
    return { sp, rec, kinds };
  });

// seeded random numbers, so the deaths sit in the same places on every render
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- pinned screen
/**
 * A screen that pins for `steps` scroll steps (one step per STEP_VH of scrolling). `children` is
 * a function (step, { narrow, seen }); `seen` turns true once the screen is half way up the window.
 * On narrow screens nothing pins and the last step is drawn at once. Chapter 7 uses it too.
 */
export function Screen({ steps, className = "", children }) {
  const narrow = useNarrow();
  const ref = useRef(null);
  const step = useScrollStep(ref, steps, !narrow);
  const inView = useInView(ref, 0.5);
  const seen = inView || narrow;
  return (
    <div
      ref={ref}
      className={`c8-screen ${className}${narrow ? " is-narrow" : ""}${seen ? " is-seen" : ""}`}
      style={narrow ? undefined : { height: `calc(${steps * STEP_VH}vh + 100vh)` }}
    >
      <div className="c8-stage">
        <div className="c8-canvas">{children(narrow ? steps - 1 : step, { narrow, seen })}</div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- screen 1: patients
const UNIT = { cols: 19, pitch: 9.4, r: 3.1 };
// Hand-drawn dots: a few pen dots drawn once with rough.js, reused for all 1,615 patients with a
// small random shift, turn and size, so no two neighbours look the same.
const DOT_SHAPES = penDotShapes(UNIT.r);
function unitLayout(compact) {
  const gw = UNIT.cols * UNIT.pitch;
  const perRow = compact ? 3 : 6;
  const W = compact ? 600 : 1200;
  const gap = (W - perRow * gw) / (perRow - 1);
  const dotsH = Math.ceil(MAX_PATIENTS / UNIT.cols) * UNIT.pitch;
  const blockH = dotsH + 100;
  const groups = annual.map((d, i) => {
    const gx = (i % perRow) * (gw + gap);
    const base = Math.floor(i / perRow) * blockH + dotsH + 2;
    const rows = Math.ceil(d.patients / UNIT.cols);
    const rand = rng(d.year);
    const dead = new Set();
    while (dead.size < d.deaths) dead.add(Math.floor(rand() * d.patients));
    const dots = Array.from({ length: d.patients }, (_, k) => {
      const row = Math.floor(k / UNIT.cols);
      const cx = gx + (k % UNIT.cols) * UNIT.pitch + UNIT.pitch / 2 + (rand() - 0.5) * 1.3;
      const cy = base - row * UNIT.pitch - UNIT.pitch / 2 + (rand() - 0.5) * 1.3;
      return {
        k,
        shape: Math.floor(rand() * DOT_SHAPES.length),
        at: `translate(${cx.toFixed(1)} ${cy.toFixed(1)}) rotate(${Math.round(rand() * 360)}) scale(${(0.86 + rand() * 0.26).toFixed(2)})`,
        dead: dead.has(k),
        // each year fills from the bottom up, one year after the other
        delay: Math.round(i * 170 + (row / rows) * 850),
      };
    });
    // pen loop round "no deaths" (the year label row at base + 86)
    const loop = d.deaths ? null : loopPaths(gx + 40, base + 80, 52, 14, { seed: 71 + i });
    return { ...d, i, gx, base, dots, loop };
  });
  // dashed pencil line at the smallest year's height, across each row of years: every year is above it
  const refs = [...new Set(groups.map((g) => g.base))].map((base, k) => {
    const y = base - (MIN_PATIENTS / UNIT.cols) * UNIT.pitch;
    const o = { roughness: 0.6, bowing: 0.2, stroke: STROKE, seed: 81 + k };
    return { y, line: toPaths(gen.line(-6, y, W + 6, y, { ...o, strokeWidth: 1.4 })), halo: toPaths(gen.line(-6, y, W + 6, y, { ...o, strokeWidth: 4.5 })) };
  });
  // label: in the left margin; on phones there is none, so it goes in the gap after the first year
  const refLabel = compact ? { x: (UNIT.cols * UNIT.pitch + (perRow > 1 ? gap / 2 : 0)), anchor: "middle", dy: -7 } : { x: -12, anchor: "end", dy: 6 };
  return { W, H: Math.ceil(annual.length / perRow) * blockH, groups, refs, refLabel };
}
function UnitChart({ compact, dead }) {
  const g = useMemo(() => unitLayout(compact), [compact]);
  const id = useId().replace(/:/g, "");
  const label = annual.map((d) => `${d.year}: ${d.patients} patients, ${d.deaths} deaths`).join("; ");
  return (
    <svg
      viewBox={`0 0 ${g.W} ${g.H}`}
      className={`c8-unit${dead ? " is-dead" : ""}`}
      style={{ width: `calc(${g.W} * var(--u))` }}
      role="img"
      aria-label={`Mushroom poisoning patients in Yunnan, one dot per patient. ${label}.`}
    >
      <PenDotDefs id={id} shapes={DOT_SHAPES} />
      {/* in the empty corner above the shortest columns: top right (2025), or top left (2020) on phones */}
      <text x={compact ? 0 : g.W} y={14} textAnchor={compact ? "start" : "end"} className="c8-t-unit">
        1 dot = 1 patient
      </text>
      {g.groups.map((y) => (
        <g key={y.year} style={{ "--dd": `${y.i * 140}ms` }}>
          {y.dots.map((d) => (
            <g key={d.k} transform={d.at}>
              <use href={`#${id}-dot${d.shape}`} className={`c8-dot${d.dead ? " is-death" : ""}`} style={{ "--d": `${d.delay}ms` }} />
            </g>
          ))}
          <text x={y.gx} y={y.base + 32} className="c8-t-year">
            {y.year}
          </text>
          <text x={y.gx} y={y.base + 60} className="c8-t-n">
            {y.patients} people
          </text>
          <text x={y.gx} y={y.base + 86} className={`c8-t-dead${y.deaths ? "" : " is-none"}`}>
            {y.deaths ? `${y.deaths} ${y.deaths === 1 ? "death" : "deaths"}` : "no deaths"}
          </text>
          {y.loop ? <InkLoop paths={y.loop} on={dead} delay={1100} /> : null}
        </g>
      ))}
      {g.refs.map((r) => (
        <g key={r.y} className="c8-ref" aria-hidden="true">
          <RoughPaths paths={r.halo} stroke="currentColor" className="c8-ref__halo" dash="7 6" />
          <RoughPaths paths={r.line} stroke={INK} dash="7 6" />
          <text x={g.refLabel.x} y={r.y + g.refLabel.dy} textAnchor={g.refLabel.anchor} className="c8-t-ref">
            {MIN_PATIENTS}
          </text>
        </g>
      ))}
    </svg>
  );
}
function MonthChart({ compact, on }) {
  const W = compact ? 600 : 740;
  const H = 300;
  const P = { l: 4, r: 4, t: 104, b: 82 };
  const y = scaleLinear().domain([0, 40]).range([H - P.b, P.t]);
  const bw = (W - P.l - P.r) / 12;
  const barW = bw * 0.68;
  const barX = (i) => P.l + i * bw + (bw - barW) / 2;
  const base = y(0);
  const sk = useMemo(() => {
    const bars = monthly.map((d, i) => (d.incidents ? hatchedRectPaths(barX(i), y(d.incidents), barW, base - y(d.incidents), "poisonous", 40 + i * 7) : null));
    const baseline = toPaths(gen.line(P.l - 4, base, W - P.r, base, { roughness: 0.8, bowing: 0.4, stroke: STROKE, strokeWidth: 1.5, seed: 31 }));
    const bx1 = barX(5);
    const bx2 = barX(7) + barW;
    const by = base + 44;
    const mid = (bx1 + bx2) / 2;
    const bracket = toPaths(
      gen.linearPath(
        [
          [bx1, by - 8],
          [bx1 + 3, by],
          [mid - 6, by],
          [mid, by + 7],
          [mid + 6, by],
          [bx2 - 3, by],
          [bx2, by - 8],
        ],
        { roughness: 0.9, bowing: 0.5, stroke: STROKE, strokeWidth: 1.4, seed: 33 },
      ),
    );
    return { bars, baseline, bracket, by, mid };
  }, [compact]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className={`c8-month${on ? " is-on" : ""}`}
      style={{ width: `calc(${W} * var(--u))` }}
      role="img"
      aria-label={`Poisoning incidents in Yunnan in 2025 by month: ${monthly.map((d) => `${MONTH_ABBR[d.month - 1]} ${d.incidents}`).join(", ")}. June to August: ${PEAK_INCIDENTS} of ${INCIDENTS}.`}
    >
      <text x={0} y={34} className="c8-t-title">
        Poisoning incidents per month
      </text>
      <text x={0} y={66} className="c8-t-sub">
        Yunnan, 2025
      </text>
      {monthly.map((d, i) => {
        const b = sk.bars[i];
        return (
          <g key={d.month} className={`c8-bar${PEAK_MONTHS.includes(d.month) ? " is-peak" : ""}`} style={{ "--d": `${i * 60}ms` }}>
            {b ? (
              <>
                <g className="c8-bar__shape">
                  <rect x={barX(i)} y={y(d.incidents)} width={barW} height={base - y(d.incidents)} fill={SEM.poisonous.color} opacity={0.2} />
                  <RoughPaths paths={b.fill} fill={SEM.poisonous.color} />
                  <RoughPaths paths={b.outline} stroke={INK} />
                </g>
                <text x={barX(i) + barW / 2} y={y(d.incidents) - 9} textAnchor="middle" className="c8-t-v">
                  {d.incidents}
                </text>
              </>
            ) : null}
            <text x={barX(i) + barW / 2} y={base + 24} textAnchor="middle" className="c8-t-m">
              {MONTH_ABBR[d.month - 1]}
            </text>
          </g>
        );
      })}
      <RoughPaths paths={sk.baseline} stroke={INK} />
      <g className="c8-bracket">
        <RoughPaths paths={sk.bracket} stroke={INK} />
        <text x={sk.mid} y={sk.by + 30} textAnchor="middle" className="c8-t-note">
          Jun–Aug: {PEAK_INCIDENTS} of {INCIDENTS} ({pct(PEAK_INCIDENTS, INCIDENTS)})
        </text>
      </g>
    </svg>
  );
}
function PatientsScreen() {
  return (
    <Screen steps={3} className="c8-s1">
      {(step, { narrow, seen }) => (
        <div className={`c8-s1__in${step >= 2 ? " is-low" : ""}`}>
          <div className="c8-s1__top">
            <header className="c8-head">
              <p className="nb-kicker">Poisoning cases by year</p>
              <h2>The number of people poisoned and killed in Yunnan each year</h2>
              <p className="c8-lede">
                Grandma&rsquo;s brother was not the only one.{" "}
                <Mark show={seen}>
                  China CDC counted {fmt(PATIENTS)} people poisoned by mushrooms in Yunnan from 2020 to 2025
                </Mark>
                , between {MIN_PATIENTS} and {MAX_PATIENTS} each year.
              </p>
              <p className={`c8-lede c8-lede--dead c8-reveal${step >= 1 ? " on" : ""}`}>
                <i className="c8-key-dot" aria-hidden="true" /> {DEATHS} of them died ({((DEATHS / PATIENTS) * 100).toFixed(1)}%). Only {NO_DEATHS.join(" and ")} had no
                deaths.
              </p>
            </header>
            <UnitChart compact={narrow} dead={step >= 1} />
          </div>
          <div className={`c8-s1__low c8-reveal${step >= 2 ? " on" : ""}`}>
            <MonthChart compact={narrow} on={step >= 2} />
            <div className="c8-s1__side">
              <p className="c8-lede">
                Most poisonings come with the mushroom season:{" "}
                <Mark show={step >= 2}>
                  {PEAK_INCIDENTS} of the {INCIDENTS} incidents in 2025 were in June to August
                </Mark>
                .
              </p>
              <DataNote tilt={1.2} className="c8-datanote">
                Monthly counts are only published for 2025, and they count incidents (one meal can poison several people), not patients.
              </DataNote>
            </div>
          </div>
        </div>
      )}
    </Screen>
  );
}

// ---------------------------------------------------------------- screen 2: two lists
// six year boxes, 35 units apart, centred under the year labels of the header row
const BOX = { pitch: 35, size: 23, y: 6 };
const boxX = (i) => i * BOX.pitch + (BOX.pitch - BOX.size) / 2;
function Boxes({ kinds, seed, label }) {
  const paths = useMemo(
    () =>
      kinds.map((k, i) =>
        k
          ? hatchedRectPaths(boxX(i), BOX.y, BOX.size, BOX.size, k, seed + i * 3)
          : { fill: [], outline: toPaths(gen.rectangle(boxX(i), BOX.y, BOX.size, BOX.size, { ...ROUGH, stroke: STROKE, strokeWidth: 1.1, seed: seed + i * 3 + 1 })) },
      ),
    [kinds, seed],
  );
  return (
    <svg
      viewBox={`0 0 ${BOX.pitch * kinds.length} 34`}
      className="c8-boxes"
      style={{ width: `calc(${BOX.pitch * kinds.length} * var(--u))` }}
      role={label ? "img" : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
    >
      {paths.map((p, i) => {
        const k = kinds[i];
        return (
          <g key={i} className={k ? `c8-box is-${k}` : "c8-box"}>
            {k ? <rect x={boxX(i)} y={BOX.y} width={BOX.size} height={BOX.size} fill={SEM[k].color} opacity={0.22} /> : null}
            <RoughPaths paths={p.fill} fill={k ? SEM[k].color : undefined} />
            <RoughPaths paths={p.outline} stroke={k ? INK : "#b7ad9c"} />
          </g>
        );
      })}
    </svg>
  );
}
/** Small hand-drawn cross in the page margin: the species is named in cases with deaths. */
function Cross({ seed = 1 }) {
  const paths = useMemo(() => {
    const o = { roughness: 0.6, bowing: 0.4, stroke: STROKE, strokeWidth: 2, seed };
    return [...toPaths(gen.line(4, 4, 16, 16, o)), ...toPaths(gen.line(16, 4, 4, 16, { ...o, seed: seed + 1 }))];
  }, [seed]);
  return (
    <svg viewBox="0 0 20 20" className="c8-cross" role="img" aria-label="named in cases with deaths">
      <RoughPaths paths={paths} stroke={SEM.poisonous.ink} />
    </svg>
  );
}
function YearHead() {
  return (
    <span className="c8-years" aria-hidden="true">
      {YEARS.map((y) => (
        <span key={y}>&rsquo;{String(y).slice(2)}</span>
      ))}
    </span>
  );
}
const yearsOf = (kinds, kind) => YEARS.filter((_, i) => kinds[i] === kind);
// Pen marks on the pages, in page units: a page is 600 units wide (half the 1200-unit spread, or
// the whole narrow canvas) and its rows are one 32-unit ruled line each, so the list's rows start
// 3 lines down (page padding, title, header row). Left page: a loop round the "records here"
// column of zeros. Right page: the year boxes fill the page's height, so a round loop would cut
// through them; a brace under them carries the count of empty boxes instead.
const PAGE = { w: 600, h: 96 + 32 * 14 + 16, top: 96, rows: 13 * 32 };
const LOOP_LEFT = loopPaths(534, PAGE.top + PAGE.rows / 2, 30, 210, { n: 2.5, tilt: 0.8, seed: 1501 });
const EMPTY = { n: RIGHT.reduce((a, s) => a + s.kinds.filter((k) => !k).length, 0), of: RIGHT.length * 6 };
const BRACE_RIGHT = (() => {
  const [x1, x2, y] = [377, 573, PAGE.top + PAGE.rows + 2];
  const mid = (x1 + x2) / 2;
  const pts = [[x1, y - 7], [x1 + 3, y], [mid - 6, y], [mid, y + 6], [mid + 6, y], [x2 - 3, y], [x2, y - 7]];
  return { paths: toPaths(gen.linearPath(pts, { roughness: 0.9, bowing: 0.5, stroke: STROKE, strokeWidth: 1.4, seed: 2501 })), x: mid, y: y + 26 };
})();
function PageMarks({ loop, brace, on }) {
  return (
    <svg viewBox={`0 0 ${PAGE.w} ${PAGE.h}`} className="c8-page__marks" aria-hidden="true">
      {loop ? <InkLoop paths={loop} on={on} delay={1400} /> : null}
      {brace ? (
        <g className={`c8-page__brace${on ? " on" : ""}`}>
          <RoughPaths paths={brace.paths} stroke={INK} />
          <text x={brace.x} y={brace.y} textAnchor="middle" className="c8-t-brace">
            {EMPTY.n} of {EMPTY.of} boxes empty
          </text>
        </g>
      ) : null}
    </svg>
  );
}
function PoisonPage({ on }) {
  return (
    <div className={`c8-page c8-page--left${on ? " is-on" : ""}`}>
      <p className="c8-page__title">Poisoned people in Yunnan in {MIN_YEARS} or more of the 6 years</p>
      <div className="c8-row c8-row--head" aria-hidden="true">
        <span />
        <span />
        <YearHead />
        <span className="c8-n">records here</span>
      </div>
      <ol className="c8-list">
        {LEFT.map((s, i) => (
          <li key={s.sp} className="c8-row c8-row--item" style={{ "--i": i }}>
            <span className="c8-mark">{s.deaths ? <Cross seed={900 + i * 2} /> : null}</span>
            <span className="c8-name">{s.sp}</span>
            <Boxes kinds={s.kinds} seed={1000 + i * 20} label={`poisoned someone in Yunnan in ${s.years.join(", ")}`} />
            <span className={`c8-n${s.rec ? "" : " is-zero"}`}>{s.rec}</span>
          </li>
        ))}
      </ol>
      <p className="c8-row c8-row--item c8-page__key" style={{ "--i": LEFT.length }}>
        <span className="c8-key">
          <Boxes kinds={["poisonous"]} seed={1990} label="" /> poisoned someone in Yunnan that year
        </span>
        <span className="c8-key">
          <Cross seed={1995} /> named in cases with deaths
        </span>
      </p>
      <PageMarks loop={LOOP_LEFT} on={on} />
    </div>
  );
}
function RecordsPage({ on }) {
  return (
    <div className={`c8-page c8-page--right${on ? " is-on" : ""}`}>
      <p className="c8-page__title">Recorded most often on this site</p>
      <div className="c8-row c8-row--head" aria-hidden="true">
        <span />
        <span />
        <span className="c8-n">records</span>
        <YearHead />
      </div>
      <ol className="c8-list">
        {RIGHT.map((s, i) => {
          const edible = yearsOf(s.kinds, "edibleToxic");
          const poison = yearsOf(s.kinds, "poisonous");
          const label = poison.length
            ? `poisoned someone in Yunnan in ${poison.join(", ")}`
            : edible.length
              ? `named in a Yunnan case in ${edible.join(", ")}, listed as edible`
              : "not named in any Yunnan case";
          return (
            <li key={s.sp} className="c8-row c8-row--item" style={{ "--i": i }}>
              <span className="c8-mark" />
              <span className="c8-name">{s.sp}</span>
              <span className="c8-n">{s.rec}</span>
              <Boxes kinds={s.kinds} seed={2000 + i * 20} label={label} />
            </li>
          );
        })}
      </ol>
      <p className="c8-row c8-row--item c8-page__key" style={{ "--i": RIGHT.length }}>
        <span className="c8-key">
          <Boxes kinds={["edibleToxic"]} seed={2990} label="" /> named once, listed as edible
        </span>
      </p>
      <PageMarks brace={BRACE_RIGHT} on={on} />
    </div>
  );
}
function ListsScreen() {
  return (
    <Screen steps={3} className="c8-s2">
      {(step, { seen }) => (
        <>
          <header className="c8-head">
            <p className="nb-kicker">Poisoning cases by species</p>
            <h3 className="c8-title">Species that poisoned people in Yunnan, and species recorded most often</h3>
          </header>
          <div className="c8-spread">
            <PoisonPage on={seen} />
            <RecordsPage on={step >= 1} />
          </div>
          <div className={`c8-s2__foot c8-reveal${step >= 2 ? " on" : ""}`}>
            <p className="c8-bottom">
              The mushrooms that poison people here almost never show up in the records.{" "}
              <Mark show={step >= 2}>
                {ALL_ZERO} of the {POISON_SP.length} species that poisoned someone in Yunnan in 2020–2025 never appear in our {fmt(records.length)} records
              </Mark>
              .
            </p>
            <DataNote tilt={-1.4} className="c8-datanote">
              The CDC tables list the provinces for each species but often not how many cases each had, so the boxes count years, not cases. Few records doesn&rsquo;t
              mean rare: records depend on who goes out to photograph or collect.
            </DataNote>
          </div>
        </>
      )}
    </Screen>
  );
}

// ---------------------------------------------------------------- screen 3: Grandma's rule
function GrandmaRule() {
  const ref = useRef(null);
  const seen = useInView(ref, 0.6);
  return (
    <div ref={ref} className="c8-rule">
      <div className="c8-rule__page">
        <p className="c8-rule__kicker">Grandma&rsquo;s rule</p>
        <p className="c8-rule__big">
          <Mark show={seen}>If you don&rsquo;t know a mushroom, never pick it.</Mark>
        </p>
        <p>
          In six years {fmt(PATIENTS)} people in Yunnan were poisoned, and {DEATHS} of them died.
        </p>
        <p>
          {ALL_ZERO} of the {POISON_SP.length} species that poisoned them never show up in our records.{" "}
          <Mark show={seen} type="underline" color={INK} strokeWidth={1.6} padding={2}>
            Knowing the common ones is not enough.
          </Mark>
        </p>
      </div>
      <div className="c8-rule__grandma">
        <Sketch>Grandma (D5, cut from storyboard 8)</Sketch>
      </div>
    </div>
  );
}

export default function PoisonCases() {
  return (
    <section id="poisoning" className="nb-page c8">
      <PatientsScreen />
      <ListsScreen />
      <GrandmaRule />
    </section>
  );
}
