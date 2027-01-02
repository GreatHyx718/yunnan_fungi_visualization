import { memo, useEffect, useMemo, useRef, useState } from "react";
import { INK, SEM, fmt, prefName, records, top5 } from "../../utils/theme.js";
import { FILL, HATCH, ROUGH, RoughPaths, STROKE, gen, reducedMotion, toPaths } from "../../utils/sketch.jsx";
import DataNote from "../notebook/DataNote.jsx";
import { useNarrow } from "../notebook/Notes.jsx";
import spreadImg from "../../images/spread-h0046-01-39.webp";
import paperA from "../../images/sketch-w1112-2-2.webp";
import paperB from "../../images/sketch-w1028-24.webp";
import paperC from "../../images/sketch-w1112-2-7.webp";
import tapeA from "../../images/tape-w1028-14.webp";
import tapeB from "../../images/tape-w1028-16.png";
import clipImg from "../../images/clip-h0046-05-16.webp";
import tabImg from "../../images/tab-h0046-01-23.webp";
import tabOnImg from "../../images/tab-h0046-01-23-on.webp";
import rubroboletusImage from "../../images/Rubroboletus sinicus中华红孔牛肝菌（红见手） 1.png";
import coprinusImage from "../../images/coprinus-comatus毛头鬼伞 1.png";
import phallusImage from "../../images/phallus-indusiatus-pencil长裙竹荪 1.png";
import schizophyllumImage from "../../images/schizophyllum-balanced裂褶菌 1.png";
import lycoperdaceaeImage from "../../images/lycoperdaceae-puffball马勃科 1.png";
import suillusImage from "../../images/suillus-brunneissimus-v2褐乳牛肝菌（荞面菌） 1.png";
import thelephoraImage from "../../images/thelephora-ganbajun-bright干巴革菌（干巴菌） 1.png";
import amanitaHemibaphaImage from "../../images/amanita-hemibapha-v2半色彩鹅膏（鸡蛋菌） 1.png";
import amanitaOchraceaImage from "../../images/amanita-ochracea赭色鹅膏 1.png";
import russulaVirescensImage from "../../images/russula-virescens变绿红菇（青头菌） 1.png";
import tricholomaImage from "../../images/tricholoma-matsutake-v2松口蘑（松茸） 1.png";
import polyozellusImage from "../../images/polyozellus-multiplex-v2乌鸡油菌（蓝鸡油） 1.png";
import helvellaImage from "../../images/helvella-crispa皱马鞍菌（白马鞍） 1.png";

// Chapter 5 · layout D (改版方案 第 5 章): Jun's notebook, one spread per month. Left page: the
// month's top 5 edible families as sketches taped into the book, a paper clip on the current one.
// Right page: one archive card for the current rank. Scrolling first walks #1 to #5 inside a
// month (the card is peeled off and replaced), then turns the whole page to the next month.
//
// Book units: the open book is 2000 x 1320 units (two pages of 1000 x 1320, the spine at x 1000).
// CSS sizes everything in these units (--u = book width / 2000), so the spread scales as one piece.

const MONTHS = [6, 7, 8, 9, 10];
const NAME = { 6: "June", 7: "July", 8: "August", 9: "September", 10: "October" };
const ABBR = { 6: "Jun", 7: "Jul", 8: "Aug", 9: "Sep", 10: "Oct" };
// English names from GBIF (物种名称对照.md); some are the name of the main genus
const FAMILY_EN = {
  Boletaceae: "boletes",
  Agaricaceae: "agarics",
  Amanitaceae: "amanitas",
  Russulaceae: "milkcaps and brittlegills",
  Phallaceae: "stinkhorns",
  Lycoperdaceae: "puffballs",
  Thelephoraceae: "earthfans",
  Tricholomataceae: "knights",
  Suillaceae: "slippery jacks",
  Helvellaceae: "saddles",
  Schizophyllaceae: "split gills",
  Physalacriaceae: "",
};
// species -> drawing. Species without one get a "sketch to come" placeholder (素材需求清单 C1–C4).
const DRAWING = {
  "Rubroboletus sinicus": rubroboletusImage,
  "Coprinus comatus": coprinusImage,
  "Phallus indusiatus": phallusImage,
  "Schizophyllum commune": schizophyllumImage,
  "Sutorius brunneissimus": suillusImage,
  "Thelephora ganbajun": thelephoraImage,
  "Amanita hemibapha": amanitaHemibaphaImage,
  "Amanita ochracea": amanitaOchraceaImage,
  "Tricholoma matsutake": tricholomaImage,
  "Polyozellus multiplex": polyozellusImage,
  "Helvella crispa": helvellaImage,
};
// a drawing of a related species stands in (same family); the card says which one is drawn
const STAND_IN = {
  "Lactifluus tenuicystidiatus": { src: russulaVirescensImage, label: "Russula virescens" },
  "Calvatia craniiformis": { src: lycoperdaceaeImage, label: "a puffball" },
  "Lycoperdon perlatum": { src: lycoperdaceaeImage, label: "a puffball" },
};

// ---------------------------------------------------------------- data
const edible = records.filter((r) => r.ed);
const countBy = (list, key) => {
  const m = new Map();
  for (const r of list) m.set(r[key], (m.get(r[key]) || 0) + 1);
  return m;
};
const speciesAll = countBy(edible, "sp");
const monthTotal = Object.fromEntries(MONTHS.map((m) => [m, edible.filter((r) => r.m === m).length]));

function familyStats(family) {
  const all = records.filter((r) => r.fa === family);
  const ed = all.filter((r) => r.ed);
  const per = MONTHS.map((m) => ed.filter((r) => r.m === m).length);
  const coord = ed.filter((r) => r.pf != null);
  const top3 = [...countBy(coord, "pf").entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  const dem = coord
    .map((r) => r.el)
    .filter((v) => v != null)
    .sort((a, b) => a - b);
  return {
    all: all.length,
    edible: ed.length,
    notEdible: all.length - ed.length,
    flagged: ed.filter((r) => r.ed === 2).length,
    species: new Set(all.map((r) => r.sp).filter(Boolean)).size,
    per,
    share: per.map((v, i) => (monthTotal[MONTHS[i]] ? Math.round((v / monthTotal[MONTHS[i]]) * 100) : 0)),
    dem,
    median: dem.length ? dem[Math.floor(dem.length / 2)] : null,
    top3: top3.map(([pf, n]) => [prefName.get(pf)?.en ?? "?", n]),
  };
}

/** The species behind a family's records in one month, and the one to draw. */
function speciesOf(list) {
  const c = [...countBy(list, "sp").entries()]
    .map(([sp, n]) => ({ sp, n }))
    // ties: the species with more edible records over the whole season, then the name
    .sort((a, b) => b.n - a.n || (speciesAll.get(b.sp) || 0) - (speciesAll.get(a.sp) || 0) || a.sp.localeCompare(b.sp));
  const top = c[0];
  const tied = c.filter((x) => x.n === top.n);
  let line;
  if (c.length === 1) line = top.n === 1 ? `1 record: ${top.sp}` : `all ${top.sp} (${top.n})`;
  else if (tied.length === 1) line = `mostly ${top.sp} (${top.n})`;
  else if (top.n === 1) line = `${c.length} species, 1 record each`;
  else line = `mostly ${tied.map((x) => x.sp).join(" and ")} (${top.n} each)`;
  const own = DRAWING[top.sp];
  const stand = STAND_IN[top.sp];
  return { line, rep: top.sp, src: own || stand?.src || null, drawn: stand ? stand.label : null };
}

const STATS = new Map();
const statsOf = (family) => {
  if (!STATS.has(family)) STATS.set(family, familyStats(family));
  return STATS.get(family);
};

const DATA = MONTHS.map((m, mi) => {
  const fams = countBy(
    edible.filter((r) => r.m === m),
    "fa",
  );
  const rows = top5
    .filter((t) => t.month === m)
    .sort((a, b) => a.rank - b.rank)
    .map((t) => {
      const firsts = top5.filter((o) => o.family === t.family && o.rank === 1 && o.month !== m).map((o) => ABBR[o.month]);
      const others = top5.filter((o) => o.family === t.family && o.month !== m).map((o) => ABBR[o.month]);
      return {
        rank: t.rank,
        family: t.family,
        en: FAMILY_EN[t.family] ?? "",
        n: t.records,
        pct: Math.round((t.records / monthTotal[m]) * 100),
        tied: [...fams.entries()].some(([f, n]) => f !== t.family && n === t.records),
        isNew: mi > 0 && !top5.some((o) => o.family === t.family && o.month < m),
        stamp: firsts.length ? `also #1 in ${firsts.join(", ")}` : others.length ? `also top 5 in ${others.join(", ")}` : null,
        sp: speciesOf(edible.filter((r) => r.m === m && r.fa === t.family)),
      };
    });
  return { m, mi, name: NAME[m], abbr: ABBR[m], total: monthTotal[m], rows };
});

const spN = (m, sp) => edible.filter((r) => r.m === m && r.sp === sp).length;
const row = (m, rank) => DATA[MONTHS.indexOf(m)].rows[rank - 1];

// what Jun wrote at the bottom of each left page (改版方案 第 5 章 "要讲的结论")
const NOTES = {
  6: (
    <>
      Boletes lead:{" "}
      <span className="c5-hl">
        {spN(6, "Butyriboletus roseoflavus")} of their {row(6, 1).n} records are jianshouqing
      </span>{" "}
      (Butyriboletus roseoflavus).
    </>
  ),
  7: (
    <>
      Boletes stay first, but the most recorded species is now ganba (Thelephora ganbajun, {spN(7, "Thelephora ganbajun")}).{" "}
      <span className="c5-hl">Amanitas join the top 5</span>, a family that also has deadly species.
    </>
  ),
  8: (
    <>
      The peak month, with {monthTotal[8]} edible records.{" "}
      <span className="c5-hl">
        Ganba ({spN(8, "Thelephora ganbajun")}) and matsutake ({spN(8, "Tricholoma matsutake")})
      </span>{" "}
      are the most recorded species.
    </>
  ),
  9: (
    <>
      Only {monthTotal[9]} records:{" "}
      <span className="c5-hl">
        boletes and earthfans tie at {row(9, 1).n}
      </span>
      , and #4 and #5 have one record each.
    </>
  ),
  10: (
    <>
      Agarics lead, with puffballs and split gills: <span className="c5-hl">families that only make the top 5 in June and October</span>.
    </>
  ),
};

// ---------------------------------------------------------------- scroll timeline
// The page scroll only turns months: per month one hold, then one page turn (lengths in screen
// heights), so the chapter is five stops long. Ranks change on the card itself (click, drag, keys).
const HOLD = 0.5;
const TURN = 0.8;
const SEGS = [];
let TOTAL = 0;
MONTHS.forEach((_, mi) => {
  SEGS.push({ type: "hold", mi, s0: TOTAL, s1: TOTAL + HOLD });
  TOTAL += HOLD;
  if (mi < MONTHS.length - 1) {
    SEGS.push({ type: "turn", mi, s0: TOTAL, s1: TOTAL + TURN });
    TOTAL += TURN;
  }
});
const holdAt = (mi) => {
  const g = SEGS.find((x) => x.type === "hold" && x.mi === mi);
  return (g.s0 + g.s1) / 2;
};
const turnSeg = (mi) => SEGS.find((x) => x.type === "turn" && x.mi === mi);
// the page rests a moment at both ends of a turn
const turnF = (t) => {
  const x = Math.min(1, Math.max(0, (t - 0.08) / 0.84));
  return x * x * (3 - 2 * x);
};
// hint under the card while it can be clicked: what the next click, drag or scroll shows
const nextLabel = (mi, k) => (k < 4 ? `click, drag or scroll for #${k + 2}` : mi < MONTHS.length - 1 ? `click or scroll for ${NAME[MONTHS[mi + 1]]}` : null);
// colour for things the reader can operate (blue pen): not one of the data colours
const HINT = "#2f6fd6";
// wheel deltas in pixels (Firefox may report lines)
const wheelPx = (e) => {
  const d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
  return e.deltaMode === 1 ? d * 16 : e.deltaMode === 2 ? d * window.innerHeight : d;
};

/**
 * Pointer gestures on the current card. A tap (or Enter / Space) shows the next card. A sideways
 * drag moves the card with the pointer, fading as it goes; let go past `limit()` px to show the
 * next card (drag left) or the previous one (drag right), or earlier to let it spring back.
 */
function useCardDrag({ onNext, onPrev, limit }) {
  const st = useRef(null);
  const [dx, setDx] = useState(null);
  const handlers = {
    onPointerDown(e) {
      if (e.button !== 0) return;
      st.current = { x: e.clientX, id: e.pointerId, moved: false };
      e.currentTarget.setPointerCapture?.(e.pointerId);
    },
    onPointerMove(e) {
      const s = st.current;
      if (!s || s.id !== e.pointerId) return;
      const d = e.clientX - s.x;
      if (!s.moved && Math.abs(d) > 6) s.moved = true;
      if (s.moved) setDx(d);
    },
    onPointerUp(e) {
      const s = st.current;
      if (!s || s.id !== e.pointerId) return;
      st.current = null;
      const d = e.clientX - s.x;
      setDx(null);
      if (!s.moved) onNext(1);
      else if (d <= -limit()) onNext(-1);
      else if (d >= limit()) onPrev();
    },
    onPointerCancel() {
      st.current = null;
      setDx(null);
    },
    onKeyDown(e) {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onNext(1);
      }
    },
  };
  // while dragging: follow the pointer and tilt a little (it stays opaque so the card underneath
  // does not show through; it fades out once it is let go past the limit)
  const style = dx == null ? undefined : { transform: `translateX(${dx}px) rotate(${(dx / 40).toFixed(2)}deg)` };
  // dragging left uncovers the next card underneath
  return { handlers, style, dragging: dx != null, peek: dx != null && dx < 0 };
}

// ---------------------------------------------------------------- left page
// sketch positions on the left page (x, y of the paper's top-left corner, tilt in degrees)
const POS = [
  [110, 215, -2.5],
  [390, 205, 2],
  [670, 221, -1.2],
  [240, 680, 2.2],
  [530, 688, -2],
];
const PAPERS = [paperA, paperB, paperC, paperA, paperB];

function Placeholder({ sp, className }) {
  return (
    <span className={`c5-ph ${className || ""}`}>
      <span>sketch to come</span>
      {sp}
    </span>
  );
}

function SketchPaper({ r, i, on, live, onPick, style }) {
  return (
    <button
      type="button"
      className={`c5-sk${on ? " is-on" : ""}`}
      style={style}
      tabIndex={live ? 0 : -1}
      onClick={onPick ? () => onPick(i) : undefined}
      aria-label={`#${r.rank} ${r.family}, ${r.n} records`}
      aria-pressed={on}
    >
      <span className="c5-sk__paper" style={{ "--r": POS[i][2] }}>
        <img className="c5-sk__bg" src={PAPERS[i]} alt="" />
        {r.sp.src ? <img className="c5-sk__art" src={r.sp.src} alt="" /> : <Placeholder sp={r.sp.rep} className="c5-sk__ph" />}
        <img className="c5-sk__tape" src={i % 2 ? tapeB : tapeA} alt="" />
        {r.isNew ? <span className="c5-new">new</span> : null}
      </span>
      <span className="c5-sk__label">
        <b>
          #{r.rank} {r.family}
        </b>
        <small>{r.n === 1 ? "1 record" : `${r.n} records`}</small>
      </span>
    </button>
  );
}

function LeftPage({ mo, k, live, onPick }) {
  const [px, py] = POS[k];
  return (
    <div className="c5-left">
      <h3 className="c5-left__month">{mo.name}</h3>
      <p className="c5-left__sub">
        top 5 edible families · {mo.total} records
      </p>
      {mo.rows.map((r, i) => (
        <SketchPaper key={r.family} r={r} i={i} on={i === k} live={live} onPick={onPick} style={{ "--x": POS[i][0], "--y": POS[i][1] }} />
      ))}
      <img className="c5-clip" src={clipImg} alt="" style={{ "--x": px + 250 - 44, "--y": py - 30 }} />
      <p className="c5-left__note">{NOTES[mo.m]}</p>
    </div>
  );
}

// ---------------------------------------------------------------- archive card
function RoughRule({ seed }) {
  const paths = useMemo(() => toPaths(gen.line(2, 5, 732, 3.5, { roughness: 1.1, stroke: STROKE, strokeWidth: 1.6, seed })), [seed]);
  return (
    <svg className="c5-rule" viewBox="0 0 734 8" preserveAspectRatio="none" aria-hidden="true">
      <RoughPaths paths={paths} stroke="#a49c8d" />
    </svg>
  );
}

function Bars({ s, cur, W, seed }) {
  const g = useMemo(() => {
    const base = 128;
    const maxH = 94;
    const slot = (W - 20) / 5;
    const bw = 64;
    const mx = Math.max(...s.per, 1);
    const bars = s.per.map((v, i) => {
      const x = 10 + i * slot + (slot - bw) / 2;
      const h = v ? (v / mx) * maxH + 3 : 0;
      return {
        v,
        x,
        h,
        cx: x + bw / 2,
        fill: h >= 3 ? toPaths(gen.rectangle(x, base - h, bw, h, { ...ROUGH, ...HATCH.edible, hachureGap: 8, fillWeight: 1.5, fill: FILL, stroke: "none", seed: seed + i * 3 })) : [],
        outline: h > 0 ? toPaths(gen.rectangle(x, base - h, bw, h, { ...ROUGH, stroke: STROKE, strokeWidth: i === cur ? 2.4 : 1.5, seed: seed + i * 3 + 1 })) : [],
      };
    });
    const axis = toPaths(gen.line(4, base, W - 4, base + 1.5, { roughness: 0.9, stroke: STROKE, strokeWidth: 2, seed: seed + 40 }));
    return { base, bars, axis };
  }, [s, cur, W, seed]);
  return (
    <svg className="c5-chart" viewBox={`0 0 ${W} ${g.base + 70}`} aria-hidden="true">
      {g.bars.map((b, i) => (
        <g key={i}>
          {b.h ? <rect x={b.x} y={g.base - b.h} width={64} height={b.h} fill={SEM.edible.color} opacity={0.16} /> : null}
          <RoughPaths paths={b.fill} fill={SEM.edible.color} />
          <RoughPaths paths={b.outline} stroke={i === cur ? INK : "#8f877a"} />
          <text x={b.cx} y={g.base - b.h - 11} textAnchor="middle" fontSize={27} className={i === cur ? "is-cur" : ""}>
            {b.v}
          </text>
          <text x={b.cx} y={g.base + 33} textAnchor="middle" fontSize={26} className={i === cur ? "is-cur" : ""}>
            {ABBR[MONTHS[i]]}
          </text>
          <text x={b.cx} y={g.base + 61} textAnchor="middle" fontSize={23} className="is-faint">
            {s.share[i]}%
          </text>
        </g>
      ))}
      <RoughPaths paths={g.axis} stroke={INK} />
    </svg>
  );
}

const ELEV_MAX = 5200;
function Elevation({ s, W, seed }) {
  const g = useMemo(() => {
    const x0 = 10;
    const x1 = W - 26;
    const ey = 28;
    const X = (v) => x0 + (v / ELEV_MAX) * (x1 - x0);
    const o = { roughness: 0.8, stroke: STROKE };
    return {
      ey,
      X,
      axis: toPaths(gen.line(x0, ey, x1, ey + 2, { ...o, strokeWidth: 1.8, seed: seed + 1 })),
      ticks: [0, 2500, 5000].flatMap((v, i) => toPaths(gen.line(X(v), ey - 6, X(v), ey + 7, { ...o, strokeWidth: 1.4, roughness: 0.5, seed: seed + 2 + i }))),
      dots: s.dem.flatMap((v, i) =>
        toPaths(gen.circle(X(v), ey + ((i % 3) - 1) * 3, 13, { roughness: 0.6, fill: FILL, fillStyle: "solid", stroke: STROKE, strokeWidth: 1, seed: seed + 10 + i })),
      ),
      median: s.median != null ? toPaths(gen.line(X(s.median), ey - 20, X(s.median) + 2, ey + 20, { ...o, strokeWidth: 2.6, seed: seed + 5 })) : [],
    };
  }, [s, W, seed]);
  return (
    <svg className="c5-chart" viewBox={`0 0 ${W} ${g.ey + 50}`} aria-hidden="true">
      <RoughPaths paths={g.axis} stroke="#8f877a" />
      <RoughPaths paths={g.ticks} stroke="#8f877a" />
      <RoughPaths paths={g.dots} fill="rgba(54, 97, 74, 0.75)" stroke={SEM.edible.ink} />
      <RoughPaths paths={g.median} stroke={INK} />
      {[
        ["0", 0],
        ["2,500", 2500],
        ["5,000 m", 5000],
      ].map(([l, v]) => (
        <text key={v} x={g.X(v)} y={g.ey + 42} textAnchor="middle" fontSize={22} className="is-faint">
          {l}
        </text>
      ))}
    </svg>
  );
}

function RankDots({ k, seed }) {
  const paths = useMemo(
    () =>
      [0, 1, 2, 3, 4].map((i) =>
        toPaths(
          gen.circle(10 + i * 30, 10, 16, i === k ? { fill: FILL, fillStyle: "solid", stroke: STROKE, strokeWidth: 1.4, roughness: 0.5, seed: seed + i } : { stroke: STROKE, strokeWidth: 1.4, roughness: 0.6, seed: seed + i }),
        ),
      ),
    [k, seed],
  );
  return (
    <svg className="c5-dots" viewBox="0 0 140 20" aria-hidden="true">
      {paths.map((p, i) => (
        <RoughPaths key={i} paths={p} fill={INK} stroke={INK} />
      ))}
    </svg>
  );
}

const Card = memo(function Card({ mo, r, compact = false, next = null }) {
  const s = statsOf(r.family);
  const cur = mo.mi;
  const seed = 1000 + mo.mi * 100 + r.rank * 13;
  const W = compact ? 540 : 734;
  return (
    <article className="c5-card" aria-label={`#${r.rank} in ${mo.name}: ${r.family}`}>
      <img className="c5-card__tape" src={tapeB} alt="" />
      <div className="c5-card__top">
        <div>
          <p className="c5-card__rank">
            #{r.rank} in {mo.name}
            {r.tied ? <span> · tied</span> : null}
          </p>
          <h3 className="c5-card__fam">{r.family}</h3>
          {r.en ? <p className="c5-card__en">{r.en}</p> : null}
        </div>
        <figure className="c5-card__art">
          {r.sp.src ? <img src={r.sp.src} alt="" /> : <Placeholder sp={r.sp.rep} />}
          {r.sp.drawn ? <figcaption>drawn: {r.sp.drawn}</figcaption> : null}
        </figure>
        <ul className="c5-tags">
          <li className="c5-tag c5-tag--edible">edible range</li>
          {s.flagged ? <li className="c5-tag c5-tag--toxic">{s.flagged} reported poisonous</li> : null}
          <li className="c5-tag">{s.species} species</li>
        </ul>
      </div>
      <div className="c5-card__month">
        <div>
          <p className="c5-card__n">
            {mo.name}: {r.n} edible-range {r.n === 1 ? "record" : "records"} ({r.pct}%)
          </p>
          <p className="c5-card__sp">{r.sp.line}</p>
        </div>
        {r.stamp ? <p className="c5-stamp">{r.stamp}</p> : null}
      </div>
      <RoughRule seed={seed + 3} />
      <div className="c5-three">
        <p>
          <b>{fmt(s.all)}</b>
          <span>all records</span>
        </p>
        <p className="is-ed">
          <b>{fmt(s.edible)}</b>
          <span>edible range records</span>
        </p>
        <p>
          <b>{fmt(s.notEdible)}</b>
          <span>not in edible range</span>
        </p>
      </div>
      <p className="c5-cap">edible records, Jun–Oct (share of that month)</p>
      <Bars s={s} cur={cur} W={W} seed={seed + 20} />
      <p className="c5-cap">
        elevation <span className="c5-badge">DEM estimate ±200 m</span>
      </p>
      {s.dem.length ? (
        <>
          <Elevation s={s} W={W} seed={seed + 60} />
          <p className="c5-small">
            n = {s.dem.length}, median {fmt(s.median)} m, range {fmt(s.dem[0])}–{fmt(s.dem[s.dem.length - 1])} m
          </p>
        </>
      ) : (
        <p className="c5-small">No coordinates, so no elevation estimate.</p>
      )}
      <p className="c5-cap">top 3 prefectures (edible records)</p>
      <p className="c5-prefs">{s.top3.length ? s.top3.map(([p, n]) => `${p} ${n}`).join("  ·  ") : "no coordinates"}</p>
      <footer className="c5-card__foot">
        {next ? <span className="c5-card__next">{next} →</span> : null}
        <RankDots k={r.rank - 1} seed={seed + 90} />
        <span>{r.rank} / 5</span>
      </footer>
    </article>
  );
});
/** Blue pen loop drawn round the card that can be operated (shown during the first hint and on keyboard focus). */
function CardRing() {
  const paths = useMemo(
    () => toPaths(gen.rectangle(-12, -12, 846, 1174, { roughness: 2.4, bowing: 4, stroke: STROKE, strokeWidth: 3, seed: 777 })),
    [],
  );
  return (
    <svg className="c5-ring" viewBox="-24 -24 870 1198" aria-hidden="true">
      <RoughPaths paths={paths} stroke={HINT} />
    </svg>
  );
}

/**
 * The month's five cards in one place; earlier ones are peeled off (to the side given by `gd`),
 * later ones wait underneath. `drag` (from useCardDrag) makes the current card interactive.
 */
function RightPage({ mo, k, gd = 1, drag = null, hinting = false }) {
  return (
    <div className={`c5-right${hinting ? " is-hinting" : ""}`} style={{ "--gd": gd }}>
      {[...mo.rows].reverse().map((r) => {
        const i = r.rank - 1;
        const on = i === k;
        const st = i < k ? "is-gone" : on ? "is-on" : `is-next${drag?.peek && i === k + 1 ? " is-peek" : ""}`;
        const live = on && drag;
        return (
          <div
            key={r.family}
            className={`c5-slot ${st}${live ? " is-live" : ""}${live && drag.dragging ? " is-drag" : ""}`}
            aria-hidden={!on}
            style={live ? drag.style : undefined}
            {...(live
              ? { ...drag.handlers, role: "button", tabIndex: 0, "aria-label": `Card ${r.rank} of 5. ${nextLabel(mo.mi, k) || "Last card"}.` }
              : {})}
          >
            {live ? <CardRing /> : null}
            <Card mo={mo} r={r} next={live ? nextLabel(mo.mi, k) : null} />
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- month tabs
// One tab per month at the paper edge, staggered like divider tabs; months already turned sit on
// the left edge. The current month's tab is deep kraft (red is kept for "poisonous").
const tabTop = (i) => 97 + i * 232;
function Tab({ mi, side, on, onClick, live = true }) {
  return (
    <button
      type="button"
      className={`c5-tab c5-tab--${side}${on ? " is-on" : ""}`}
      style={{ "--y": tabTop(mi) }}
      onClick={onClick}
      tabIndex={live ? 0 : -1}
      aria-label={`Go to ${NAME[MONTHS[mi]]}`}
      aria-current={on ? "page" : undefined}
    >
      <img src={on ? tabOnImg : tabImg} alt="" />
      <span>{ABBR[MONTHS[mi]]}</span>
    </button>
  );
}

// ---------------------------------------------------------------- desktop spread
/**
 * Hint on the card until the reader first does something in the book (clicks, drags or scrolls
 * the card, picks a sketch or a tab, drags a page): the card is circled in blue pen, a fingertip
 * taps it and drags it aside (the card nudges along), and a blue tag says what to do.
 */
function Coach({ still }) {
  return (
    <div className={`c5-coach${still ? " is-still" : ""}`} aria-hidden="true">
      {still ? null : (
        <span className="c5-coach__hand">
          <i className="c5-coach__trail" />
          <i className="c5-coach__ring" />
          <i className="c5-coach__dot" />
        </span>
      )}
      <p className="c5-coach__label">
        Click, drag or scroll the card for the next one
        <small>scroll beside the card to turn the month</small>
      </p>
    </div>
  );
}

function Spread() {
  const scroller = useRef(null);
  const book = useRef(null);
  const [view, setView] = useState({ mi: 0, turn: -1 });
  // the rank shown in each month (kept when the reader comes back to a month)
  const [ks, setKs] = useState([0, 0, 0, 0, 0]);
  // side the last card was peeled off to (1 right, -1 left)
  const [gd, setGd] = useState(1);
  const [hint, setHint] = useState("wait"); // wait -> on -> done
  const [edging, setEdging] = useState(false);
  const reduced = useMemo(() => reducedMotion(), []);
  const pinned = useRef(false);
  const now = useRef({});
  now.current = { view, ks };

  const scrollToS = (s, behavior = reduced ? "auto" : "smooth") => {
    const el = scroller.current;
    if (!el) return;
    window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top + s * window.innerHeight, behavior });
  };
  const setK = (mi, k) => setKs((a) => a.map((v, i) => (i === mi ? k : v)));
  const unit = () => (book.current?.clientWidth || 1200) / 2000;

  // ---- months follow the page scroll
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = scroller.current;
      const bk = book.current;
      if (!el || !bk) return;
      const rect = el.getBoundingClientRect();
      pinned.current = rect.top <= 1 && rect.bottom >= window.innerHeight - 1;
      if (pinned.current) setHint((h) => (h === "wait" ? "on" : h));
      const s = Math.min(TOTAL - 1e-6, Math.max(0, -rect.top / window.innerHeight));
      const seg = SEGS.find((g) => s < g.s1) || SEGS[SEGS.length - 1];
      let next;
      if (seg.type === "hold") next = { mi: seg.mi, turn: -1 };
      else {
        const t = (s - seg.s0) / (seg.s1 - seg.s0);
        if (reduced) next = { mi: t < 0.5 ? seg.mi : seg.mi + 1, turn: -1 };
        else {
          next = { mi: seg.mi, turn: seg.mi };
          const f = turnF(t);
          const lift = Math.sin(Math.PI * f);
          bk.style.setProperty("--f", f.toFixed(4));
          bk.style.setProperty("--cast-r", f < 0.5 ? (lift * 0.9).toFixed(3) : "0");
          bk.style.setProperty("--cast-l", f >= 0.5 ? (lift * 0.9).toFixed(3) : "0");
        }
      }
      setView((v) => (v.mi === next.mi && v.turn === next.turn ? v : next));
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
  }, [reduced]);
  // ---- ranks: next / previous card; past #5 or before #1 the page turns to the next month
  const next = (dir = 1) => {
    const { view: v, ks: k } = now.current;
    if (v.turn >= 0) return;
    setHint("done");
    setGd(dir);
    if (k[v.mi] < 4) setK(v.mi, k[v.mi] + 1);
    else if (v.mi < MONTHS.length - 1) {
      setK(v.mi + 1, 0);
      scrollToS(holdAt(v.mi + 1));
    }
  };
  const prev = () => {
    const { view: v, ks: k } = now.current;
    if (v.turn >= 0) return;
    setHint("done");
    if (k[v.mi] > 0) setK(v.mi, k[v.mi] - 1);
    else if (v.mi > 0) {
      setK(v.mi - 1, 4);
      scrollToS(holdAt(v.mi - 1));
    }
  };
  const drag = useCardDrag({ onNext: next, onPrev: prev, limit: () => 110 * unit() });
  const actions = useRef({});
  actions.current = { next, prev };
  // ← / → while the spread is on screen
  useEffect(() => {
    const onKey = (e) => {
      if (!pinned.current || e.altKey || e.ctrlKey || e.metaKey || e.target.closest?.("input, textarea, select")) return;
      if (e.key === "ArrowRight") actions.current.next(1);
      else if (e.key === "ArrowLeft") actions.current.prev();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ---- wheel on the card: one card per gesture. A gesture ends after 220 ms without wheel
  // events, so trackpad momentum does not run through the cards. What a gesture does is decided
  // when it starts: on the card of a pinned spread it changes the card; anywhere else, at the two
  // ends (June #1 up, October #5 down) or while the page is still coming in, the page scrolls.
  useEffect(() => {
    const bk = book.current;
    if (!bk) return undefined;
    let mode = null;
    let acc = 0;
    let timer = 0;
    const onWheel = (e) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        mode = null;
        acc = 0;
      }, 220);
      const d = wheelPx(e);
      if (mode === null) {
        const { view: v, ks: k } = now.current;
        const atEnd = d > 0 ? v.mi === MONTHS.length - 1 && k[v.mi] === 4 : v.mi === 0 && k[0] === 0;
        mode = pinned.current && v.turn < 0 && !atEnd && e.target.closest?.(".c5-slot.is-live") ? "card" : "page";
      }
      if (mode === "page") return;
      e.preventDefault();
      if (mode === "done") return;
      acc += d;
      if (Math.abs(acc) < 20) return;
      mode = "done";
      if (acc > 0) actions.current.next(1);
      else actions.current.prev();
    };
    bk.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      bk.removeEventListener("wheel", onWheel);
      clearTimeout(timer);
    };
  }, []);

  // ---- months by dragging the page edge: the turn follows the pointer (through the scroll
  // position); let go past 35% to finish it, earlier to let the page fall back
  const edge = useRef(null);
  const edgeHandlers = (dir) => ({
    onPointerDown(e) {
      const from = now.current.view.mi;
      const to = from + dir;
      if (e.button !== 0 || now.current.view.turn >= 0 || to < 0 || to >= MONTHS.length) return;
      edge.current = { id: e.pointerId, x: e.clientX, from, to, seg: turnSeg(Math.min(from, to)), p: 0 };
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setEdging(true);
      setHint("done");
    },
    onPointerMove(e) {
      const g = edge.current;
      if (!g || g.id !== e.pointerId) return;
      g.p = Math.min(1, Math.max(0, ((g.x - e.clientX) * dir) / (book.current.clientWidth * 0.42)));
      const t = dir > 0 ? g.p : 1 - g.p;
      scrollToS(g.seg.s0 + (0.08 + 0.84 * t) * (g.seg.s1 - g.seg.s0), "instant");
    },
    onPointerUp(e) {
      const g = edge.current;
      if (!g || g.id !== e.pointerId) return;
      edge.current = null;
      setEdging(false);
      scrollToS(holdAt(g.p > 0.35 ? g.to : g.from));
    },
    onPointerCancel() {
      const g = edge.current;
      edge.current = null;
      setEdging(false);
      if (g) scrollToS(holdAt(g.from));
    },
  });

  const turning = view.turn >= 0;
  const left = DATA[view.mi];
  const right = turning ? DATA[view.mi + 1] : DATA[view.mi];
  const fade = reduced ? " is-fade" : "";
  const live = !turning;
  return (
    <div ref={scroller} className="c5-scroll" style={{ height: `${(TOTAL + 1) * 100}vh` }}>
      <div className="c5-stage">
        <div className="c5-spread">
          <div ref={book} className="c5-book">
            <img className="c5-book__img" src={spreadImg} alt="" />
            <div key={`l${left.m}`} className={`c5-half c5-half--left${fade}`}>
              <LeftPage
                mo={left}
                k={ks[view.mi]}
                live={live}
                onPick={(i) => {
                  setHint("done");
                  setGd(1);
                  setK(view.mi, i);
                }}
              />
              {turning ? <div className="c5-cast c5-cast--left" /> : null}
            </div>
            <div key={`r${right.m}`} className={`c5-half c5-half--right${fade}`}>
              <RightPage mo={right} k={ks[right.mi]} gd={gd} drag={live ? drag : null} hinting={live && hint === "on"} />
              {turning ? <div className="c5-cast c5-cast--right" /> : null}
            </div>
            {live && hint === "on" ? <Coach still={reduced} /> : null}
            <div className="c5-tabs">
              {MONTHS.map((_, i) => {
                if (turning && i === view.turn) return null; // this tab rides on the turning page
                const side = i < view.mi || (turning && i < view.turn) ? "left" : "right";
                return (
                  <Tab
                    key={i}
                    mi={i}
                    side={side}
                    on={!turning && i === view.mi}
                    onClick={() => {
                      setHint("done");
                      scrollToS(holdAt(i));
                    }}
                  />
                );
              })}
            </div>
            {/* page edges: drag to turn the month (stay mounted while a drag is going on) */}
            <div
              className={`c5-edge c5-edge--next${(live && view.mi < MONTHS.length - 1) || edging ? "" : " is-off"}`}
              title="Drag to turn the page"
              {...edgeHandlers(1)}
            />
            <div className={`c5-edge c5-edge--prev${(live && view.mi > 0) || edging ? "" : " is-off"}`} title="Drag to turn back" {...edgeHandlers(-1)} />
            {turning ? (
              <div className="c5-leaf" aria-hidden="true">
                <div className="c5-face c5-face--front">
                  <div className="c5-face__content">
                    <RightPage mo={DATA[view.turn]} k={ks[view.turn]} gd={gd} />
                    <Tab mi={view.turn} side="right" on={false} live={false} />
                  </div>
                  <div className="c5-face__shade" />
                </div>
                <div className="c5-face c5-face--back">
                  <div className="c5-face__content">
                    <LeftPage mo={DATA[view.turn + 1]} k={ks[view.turn + 1]} live={false} />
                    <Tab mi={view.turn} side="left" on={false} live={false} />
                  </div>
                  <div className="c5-face__shade" />
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- narrow screens
// No spread: per month the five sketches in a row that scrolls sideways, then the card of the
// one picked. Tap the card or a sketch to change it, or swipe the card sideways.
function MobileMonth({ mo }) {
  const [k, setK] = useState(0);
  const drag = useCardDrag({
    onNext: () => setK((v) => (v < 4 ? v + 1 : 0)),
    onPrev: () => setK((v) => Math.max(0, v - 1)),
    limit: () => 70,
  });
  return (
    <section className="c5-mmonth" aria-label={mo.name}>
      <h3 className="c5-mmonth__title">{mo.name}</h3>
      <p className="c5-mmonth__sub">top 5 edible families · {mo.total} records</p>
      <div className="c5-strip">
        {mo.rows.map((r, i) => (
          <SketchPaper key={r.family} r={r} i={i} on={i === k} live onPick={setK} />
        ))}
      </div>
      <div
        className={`c5-mcard${drag.dragging ? " is-drag" : ""}`}
        style={drag.style}
        role="button"
        tabIndex={0}
        aria-label={`Card ${k + 1} of 5. Tap for the next one.`}
        {...drag.handlers}
      >
        <div key={k} className="c5-mcard__in">
          <Card mo={mo} r={mo.rows[k]} compact next={k < 4 ? `tap or swipe for #${k + 2}` : "tap for #1"} />
        </div>
      </div>
      <p className="c5-mmonth__note">{NOTES[mo.m]}</p>
    </section>
  );
}

// ---------------------------------------------------------------- chapter
// highlighter stroke for the notes on the left pages (drawn once with rough.js; the notes sit on
// pages that turn in 3D, where rough-notation cannot measure the text)
const HL = (() => {
  const d = toPaths(gen.rectangle(2, 4, 196, 24, { fill: FILL, fillStyle: "solid", stroke: "none", roughness: 1.6, seed: 17 }))
    .map((p) => p.d)
    .join(" ");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 32" preserveAspectRatio="none"><path d="${d}" fill="rgba(212,167,106,0.45)"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
})();

export default function EdibleSpread() {
  const narrow = useNarrow();
  return (
    <section id="cards" className="nb-page c5" style={{ "--c5-hl": HL }}>
      <header className="nb-a__head c5-head">
        <p className="nb-kicker">Edible families by month</p>
        <h2>The five edible families with the most records in each month</h2>
        <p className="c5-lede">
          Each page of Jun&rsquo;s notebook is one month: the five edible families with the most records, with a sketch of the species she found most.{" "}
          {narrow ? "Tap or swipe a card for the next family, or tap a sketch." : "Scroll to turn the month. Click, drag or scroll the card for the next family, or click a sketch or a tab."}
        </p>
      </header>
      {narrow ? (
        <div className="c5-mobile">
          {DATA.map((mo) => (
            <MobileMonth key={mo.m} mo={mo} />
          ))}
        </div>
      ) : (
        <Spread />
      )}
      <div className="c5-after">
        <DataNote tilt={-1.2}>
          Edible records are few: {MONTHS.map((m) => monthTotal[m]).join(", ").replace(/, (\d+)$/, " and $1")} from June to October. Many lower ranks hold one or two
          records and tie with families not shown; ties go to the family with more edible records over the whole year, then to the name. Where a species has no drawing yet, a
          related one from the same family stands in (&ldquo;drawn: &hellip;&rdquo;).
        </DataNote>
      </div>
    </section>
  );
}
