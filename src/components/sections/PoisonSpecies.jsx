import { useEffect, useId, useMemo, useRef, useState } from "react";
import { scaleLinear } from "d3-scale";
import { median } from "d3-array";
import { INK, SEM, fmt, lit, prefectures, records } from "../../utils/theme.js";
import { InkLoop, Mark, PenDotDefs, RoughPaths, STROKE, gen, hatchedRectPaths, loopPaths, penDotShapes, reducedMotion, toPaths } from "../../utils/sketch.jsx";
import { useTip } from "../../utils/ui.jsx";
import { NotesColumn, useNarrow } from "../notebook/Notes.jsx";
import DataNote from "../notebook/DataNote.jsx";
import useInView from "../notebook/useInView.js";
import { DOT_R, DOT_VIEW, MapMarker, PLACE_LABELS, PrefectureBase, Sketch, dotPath, dotTip, dots } from "./DotMap.jsx";
import { TOXIC_SPECIES } from "./Amanita.jsx";
import { Screen } from "./PoisonCases.jsx";
// Chapter 7 · poisonous species (改版方案 第 7 章, 版式 E), three screens:
//   Screen 1  how many: 1 dot = 1 species, for the species that a source rates (kindOf). Scrolling
//             sorts the dots into the three kinds along the paths of the old particle flow
//             (Amanita.jsx FlowChart), and runs it backwards when you scroll back; then jianshouqing
//             and ganba, and the amanitas, are picked out.
//   Screen 2  where: the chapter 2 map, records of poisonous kinds over all records, with notes on
//             central Yunnan (Chuxiong and Kunming).
//   Screen 3  why they are hard to avoid: the heights of poisonous kinds against all records, and
//             edible and poisonous species in the same family; a place for the look-alike pair.
// "Poisonous kinds" = poisonous + edible but reported poisonous.

// ---------------------------------------------------------------- data
const edMax = new Map();
records.forEach((r) => r.sp && edMax.set(r.sp, Math.max(edMax.get(r.sp) || 0, r.ed || 0)));
/**
 * Kind of a species, from three sources: the China CDC poisoning reports (TOXIC_SPECIES), and the
 * marks in Wu 2019 and Zhang 2021 (`lit`, and the edible records' `ed`, which come from the same
 * two tables). Edible: listed as edible, or marked E (edible) in a CDC report. Poisonous: named in
 * a CDC report, or listed as poisonous. Both: edible but reported poisonous. Neither, but listed
 * as medicinal: counted with the edible ones. null: no source rates it (or only as unconfirmed),
 * so it isn't drawn.
 */
function kindOf(sp) {
  const t = TOXIC_SPECIES[sp]?.type;
  const m = lit[sp] || "";
  const E = t === "edible-toxic" || m.includes("E") || edMax.get(sp) > 0;
  const P = !!t || m.includes("P") || edMax.get(sp) === 2;
  if (E && P) return "edibleToxic";
  if (P) return "poisonous";
  if (E || m.includes("M")) return "edible";
  return null;
}
const KIND = new Map([...edMax.keys()].map((sp) => [sp, kindOf(sp)]).filter(([, k]) => k));
const UNRATED = edMax.size - KIND.size; // species on the site that no source rates
const isMedicinal = (sp) => KIND.get(sp) === "edible" && !(lit[sp] || "").includes("E") && !(edMax.get(sp) > 0);
const GROUPS = { edible: [], poisonous: [], edibleToxic: [] };
KIND.forEach((k, sp) => GROUPS[k].push(sp));
Object.values(GROUPS).forEach((list) => list.sort((a, b) => a.localeCompare(b)));
const TOXIC_KINDS = ["poisonous", "edibleToxic"];
const isToxic = (r) => !!r.sp && TOXIC_KINDS.includes(KIND.get(r.sp));
const pct = (a, b) => `${Math.round((a / b) * 100)}%`;

// screen 2: records with coordinates (the chapter 2 dots)
const PF = { kunming: 530100, chuxiong: 532300, banna: 532800 };
const TOXIC_ALL = records.filter(isToxic).length;
const inPref = (list, pf) => list.filter((n) => n.r.pf === pf).length;
const toxicDots = dots.filter((n) => isToxic(n.r));
const WHERE = (() => {
  const centre = [PF.chuxiong, PF.kunming];
  const cTox = centre.reduce((a, pf) => a + inPref(toxicDots, pf), 0);
  const cAll = centre.reduce((a, pf) => a + inPref(dots, pf), 0);
  const cx = { tox: inPref(toxicDots, PF.chuxiong), all: inPref(dots, PF.chuxiong) };
  const banna = { tox: inPref(toxicDots, PF.banna), all: inPref(dots, PF.banna) };
  // Chuxiong's two busiest years for poisonous kinds
  const years = new Map();
  toxicDots.filter((n) => n.r.pf === PF.chuxiong).forEach((n) => years.set(n.r.y, (years.get(n.r.y) || 0) + 1));
  const top = [...years.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2);
  const tenths = (cx.tox / cx.all) * 10;
  return {
    centreTox: pct(cTox, toxicDots.length),
    centreAll: pct(cAll, dots.length),
    cx,
    cxInTen: `${tenths < Math.round(tenths) - 0.05 ? "nearly " : ""}${Math.round(tenths)} in 10`,
    bannaOneIn: Math.round(banna.all / banna.tox),
    cxTop: { n: top.reduce((a, d) => a + d[1], 0), years: top.map((d) => d[0]).sort() },
  };
})();

// screen 3: heights (records with coordinates) and families
function density(values, { to = 5000, step = 50, bw = 150 } = {}) {
  const c = 100 / (values.length * bw * Math.sqrt(2 * Math.PI)); // share of records per 100 m
  const out = [];
  for (let x = 0; x <= to; x += step) out.push([x, c * values.reduce((a, v) => a + Math.exp(-0.5 * ((x - v) / bw) ** 2), 0)]);
  return out;
}
const HEIGHT = (() => {
  const all = dots.map((n) => n.r.el).filter((v) => v != null);
  const tox = toxicDots.map((n) => n.r.el).filter((v) => v != null);
  return { all: { n: all.length, med: median(all), curve: density(all) }, tox: { n: tox.length, med: median(tox), curve: density(tox) } };
})();
// families that hold edible species and poisonous kinds, most species first
const FAMILY_KINDS = ["edible", "edibleToxic", "poisonous"];
const FAMILIES = (() => {
  const famOf = new Map(records.filter((r) => r.sp).map((r) => [r.sp, r.fa]));
  const m = new Map();
  KIND.forEach((k, sp) => {
    const f = famOf.get(sp);
    if (!m.has(f)) m.set(f, { fa: f, edible: 0, edibleToxic: 0, poisonous: 0 });
    m.get(f)[k]++;
  });
  return [...m.values()]
    .filter((f) => f.edible > 0 && f.poisonous + f.edibleToxic > 0)
    .map((f) => ({ ...f, total: f.edible + f.edibleToxic + f.poisonous }))
    .sort((a, b) => b.total - a.total || a.fa.localeCompare(b.fa));
})();

// seeded random numbers: the dots get the same shape, turn and size on every render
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

// ---------------------------------------------------------------- screen 1: how many
// Chart units (1 unit = 1 --u). The cloud sits left of the pencil line at CX; after the line each
// dot eases from the band it was squeezed into (as in the old particle flow) to the height of its
// row, then slides into its slot. Slots: COLS per row, grouped by kind, stacked at GX.
const FLOW = { W: 1200, CX: 330, CY: 172, SPREAD: 125, BAND: 85, GX: 780, COLS: 20, PITCH: 15.5, R: 5 };
const XS = FLOW.GX - 26; // where a dot leaves its channel for its slot
const DUR = 0.42; // share of the flow each dot takes to travel; starts are spread over the rest
const FLOW_FROM = 0.08; // scroll progress through the screen: the flow runs from here …
const FLOW_TO = 0.58; // … to here, then three steps follow
const STEP_AT = [0.6, 0.74, 0.87];
const SORT_VH = 80; // scroll length per step (as chapter 8's screens)
const SORT_STEPS = 5;
const FLOW_KINDS = ["edible", "poisonous", "edibleToxic"];
const FLOW_LABEL = { edible: "edible or medicinal", poisonous: "poisonous", edibleToxic: "edible but reported poisonous" };
const clamp01 = (t) => Math.min(1, Math.max(0, t));
const smooth = (t) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
// smootherstep: flat at both ends, so the curve joins the straight parts without a kink
const ease = (t) => {
  const c = clamp01(t);
  return c * c * c * (c * (c * 6 - 15) + 10);
};
const recN = new Map();
records.forEach((r) => r.sp && recN.set(r.sp, (recN.get(r.sp) || 0) + 1));
const FLOW_GROUPS = (() => {
  let y = 10;
  return FLOW_KINDS.map((k, g) => {
    // the amanitas first (so step 3 can circle each group's run of them once), then the rest
    // with the fewest records first, so each group ends with its most recorded species
    const am = (sp) => (sp.startsWith("Amanita ") ? 0 : 1);
    const list = [...GROUPS[k]].sort((a, b) => am(a) - am(b) || recN.get(a) - recN.get(b) || a.localeCompare(b));
    const h = Math.ceil(list.length / FLOW.COLS) * FLOW.PITCH;
    const grp = { k, g, list, labelY: y + 20, top: y + 30, h };
    y = grp.top + h + 24;
    return grp;
  });
})();
const HINT_Y = FLOW.CY + FLOW.SPREAD + 34;
const FLOW_H = (() => {
  const last = FLOW_GROUPS[FLOW_GROUPS.length - 1];
  // the last group is the reported-poisonous one: room for the names under its box (step 2)
  return Math.ceil(Math.max(last.top + last.h + 34, HINT_Y + 10));
})();
const FLOW_SHAPES = penDotShapes(FLOW.R, { seed: 191 });
const FLOW_DOTS = (() => {
  const rand = rng(393);
  const out = [];
  FLOW_GROUPS.forEach((grp) =>
    grp.list.forEach((sp, k) => {
      let a;
      let b;
      do {
        a = rand() * 2 - 1;
        b = rand() * 2 - 1;
      } while (a * a + b * b > 1);
      out.push({
        sp,
        kind: grp.k,
        g: grp.g,
        amanita: sp.startsWith("Amanita "),
        x0: 150 + a * 135,
        y0: FLOW.CY + b * FLOW.SPREAD,
        sx: FLOW.GX + (k % FLOW.COLS) * FLOW.PITCH + FLOW.PITCH / 2,
        sy: grp.top + Math.floor(k / FLOW.COLS) * FLOW.PITCH + FLOW.PITCH / 2,
        shape: Math.floor(rand() * FLOW_SHAPES.length),
        turn: `rotate(${Math.round(rand() * 360)}) scale(${(0.88 + rand() * 0.22).toFixed(2)})`,
      });
    }),
  );
  // start order: shuffled, so the four kinds leave the cloud mixed
  const order = out.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  order.forEach((i, rank) => (out[i].start = (rank / out.length) * (1 - DUR)));
  return out.map((d, i) => ({ ...d, i }));
})();
const KEEP = FLOW.BAND / FLOW.SPREAD;
/** Position of dot `d` at its own progress u (0 = in the cloud, 1 = in its slot). */
function flowAt(d, u) {
  if (u <= 0) return [d.x0, d.y0];
  if (u >= 1) return [d.sx, d.sy];
  const band = FLOW.CY + (d.y0 - FLOW.CY) * KEEP;
  if (u < 0.3) {
    const a = u / 0.3;
    return [d.x0 + (FLOW.CX - d.x0) * a, FLOW.CY + (d.y0 - FLOW.CY) * (1 - (1 - KEEP) * smooth(a))];
  }
  if (u < 0.78) {
    const b = (u - 0.3) / 0.48;
    return [FLOW.CX + (XS - FLOW.CX) * b, band + (d.sy - band) * ease(b)];
  }
  const c = (u - 0.78) / 0.22;
  return [XS + (d.sx - XS) * (1 - (1 - c) * (1 - c)), d.sy];
}
// the still parts: pencil line, channel edges (in each kind's colour), the outline of each group
const FLOW_SK = (() => {
  const edge = (y0, y1, seed) => {
    const pts = [];
    for (let x = FLOW.CX; x <= XS; x += 15) pts.push([x, y0 + (y1 - y0) * ease((x - FLOW.CX) / (XS - FLOW.CX))]);
    pts.push([XS, y1]);
    return toPaths(gen.curve(pts, { roughness: 0.3, bowing: 0.2, stroke: STROKE, strokeWidth: 1, disableMultiStroke: true, seed }));
  };
  return {
    line: toPaths(gen.line(FLOW.CX, FLOW.CY - FLOW.BAND - 26, FLOW.CX, FLOW.CY + FLOW.BAND + 26, { roughness: 0.7, bowing: 0.5, stroke: STROKE, strokeWidth: 1.5, seed: 1901 })),
    groups: FLOW_GROUPS.map((grp, i) => ({
      k: grp.k,
      edges: [...edge(FLOW.CY - FLOW.BAND, grp.top - 3, 1911 + i * 2), ...edge(FLOW.CY + FLOW.BAND, grp.top + grp.h + 3, 1912 + i * 2)],
      box: toPaths(
        gen.rectangle(FLOW.GX - 6, grp.top - 5, FLOW.COLS * FLOW.PITCH + 12, grp.h + 10, { roughness: 0.6, bowing: 0.4, stroke: STROKE, strokeWidth: 1, seed: 1931 + i }),
      ),
    })),
  };
})();
// step 2: a loop round the two most recorded reported-poisonous species (the last two of the group,
// which sit in the same row as long as the group's size isn't 1 more than a multiple of COLS), with
// their names under it, just below the group's box
const ET_GROUP = FLOW_GROUPS.find((grp) => grp.k === "edibleToxic");
const ET_PICK = FLOW_DOTS.filter((d) => d.kind === "edibleToxic").slice(-2);
const ET_MARK = (() => {
  const cx = (ET_PICK[0].sx + ET_PICK[1].sx) / 2;
  const cy = ET_PICK[0].sy;
  return { loop: loopPaths(cx, cy, 19, 12, { tilt: -5, seed: 1951, strokeWidth: 1.6 }), x: cx, y: ET_GROUP.top + ET_GROUP.h + 26 };
})();
const spRec = (sp) => recN.get(sp) || 0;
const [GANBA, JSQ] = ["Thelephora ganbajun", "Butyriboletus roseoflavus"];
// step 3: one loop round each group's amanitas (they open the group's first row)
const AMANITAS = FLOW_DOTS.filter((d) => d.amanita);
const AM_LOOPS = FLOW_GROUPS.map((grp, i) => {
  const m = grp.list.filter((sp) => sp.startsWith("Amanita ")).length;
  if (!m) return null;
  const half = (m * FLOW.PITCH) / 2;
  return loopPaths(FLOW.GX + half, grp.top + FLOW.PITCH / 2, half + 10, 13, { n: 2.3, tilt: -2, seed: 1971 + i * 3, strokeWidth: 1.5 });
}).filter(Boolean);
const amIn = (k) => AMANITAS.filter((d) => d.kind === k).length;
const TOXIC_N = GROUPS.poisonous.length + GROUPS.edibleToxic.length;

function SortChart({ step, still, dotsRef, countRefs, hintRef, tip }) {
  const id = useId().replace(/:/g, "");
  // the dots never re-render: their transform and "sorted" class are set on scroll (SortScreen)
  const dotEls = useMemo(
    () =>
      FLOW_DOTS.map((d) => (
        <use
          key={d.i}
          href={`#${id}-dot${d.shape}`}
          data-i={d.i}
          transform={`translate(${d.x0.toFixed(1)} ${d.y0.toFixed(1)}) ${d.turn}`}
          className={`c7-fdot is-${d.kind}${d.amanita ? " is-amanita" : ""}`}
        />
      )),
    [id],
  );
  const onMove = (e) => {
    const i = e.target.dataset?.i;
    if (i == null) return tip.hide();
    const d = FLOW_DOTS[+i];
    return tip.show(
      e,
      <>
        <strong>
          <i>{d.sp}</i>
        </strong>
        <div>{isMedicinal(d.sp) ? "Medicinal" : SEM[d.kind].label}</div>
        <div className="tip-sub">
          {spRec(d.sp)} {spRec(d.sp) === 1 ? "record" : "records"}
        </div>
      </>,
    );
  };
  // narrow screens: only the sorted groups, on a canvas cropped to them
  const view = still ? [FLOW.GX - 14, 0, FLOW.W - FLOW.GX + 14, FLOW_H] : [0, 0, FLOW.W, FLOW_H];
  return (
    <svg
      viewBox={view.join(" ")}
      className="c7-sort__svg"
      style={still ? undefined : { width: `calc(${FLOW.W} * var(--u))` }}
      role="img"
      aria-label={`The ${KIND.size} species on this site, one dot each, sorted into ${FLOW_KINDS.map((k) => `${GROUPS[k].length} ${FLOW_LABEL[k]}`).join(", ")}.`}
    >
      <PenDotDefs id={id} shapes={FLOW_SHAPES} />
      {still ? null : (
        <g aria-hidden="true">
          <RoughPaths paths={FLOW_SK.line} stroke={INK} className="c7-sort__line" />
          {FLOW_SK.groups.map((grp) => (
            <g key={grp.k} className={`c7-sort__ch is-${grp.k}`}>
              <RoughPaths paths={grp.edges} stroke={SEM[grp.k].color} />
            </g>
          ))}
          <text ref={hintRef} x={150} y={HINT_Y} textAnchor="middle" className="c7-t-hint">
            1 dot = 1 species &middot; scroll to sort them
          </text>
        </g>
      )}
      {FLOW_GROUPS.map((grp, i) => (
        <g key={grp.k} className={`c7-sort__group is-${grp.k}`}>
          <RoughPaths paths={FLOW_SK.groups[i].box} stroke="#b7ad9c" dash="4 5" />
          <text x={FLOW.GX - 6} y={grp.labelY} className="c7-t-group" style={{ fill: SEM[grp.k].ink }}>
            <tspan ref={(el) => (countRefs.current[i] = el)} className="c7-t-count">
              0
            </tspan>
            <tspan dx="8">{FLOW_LABEL[grp.k]}</tspan>
          </text>
        </g>
      ))}
      <g onMouseMove={onMove} onMouseLeave={tip.hide} ref={dotsRef}>
        {dotEls}
      </g>
      {/* step 2: jianshouqing and ganba */}
      <g className={`c7-sort__et${step >= 2 ? " on" : ""}${!still && step > 2 ? " is-past" : ""}`}>
        <InkLoop paths={ET_MARK.loop} on={step >= 2} delay={200} />
        <text x={ET_MARK.x} y={ET_MARK.y} textAnchor="middle" className="c7-t-pick">
          jianshouqing and ganba
        </text>
      </g>
      {/* step 3: every Amanita */}
      <g className="c7-sort__am">
        {AM_LOOPS.map((loop, k) => (
          <InkLoop key={k} paths={loop} on={step >= 3} delay={150 + k * 160} />
        ))}
      </g>
    </svg>
  );
}
function SortScreen() {
  const narrow = useNarrow();
  const ref = useRef(null);
  const dotsRef = useRef(null);
  const countRefs = useRef([]);
  const hintRef = useRef(null);
  const [step, setStep] = useState(0);
  const tip = useTip();
  useEffect(() => {
    const els = dotsRef.current ? [...dotsRef.current.querySelectorAll(".c7-fdot")] : [];
    const still = narrow || reducedMotion();
    let raf = 0;
    let last = -1;
    const apply = (P) => {
      if (P === last) return;
      last = P;
      const counts = FLOW_GROUPS.map(() => 0);
      FLOW_DOTS.forEach((d, i) => {
        const u = clamp01((P - d.start) / DUR);
        const [x, y] = flowAt(d, u);
        els[i].setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)}) ${d.turn}`);
        els[i].classList.toggle("is-sorted", u >= 0.3);
        if (u >= 1) counts[d.g]++;
      });
      counts.forEach((n, g) => {
        if (countRefs.current[g]) countRefs.current[g].textContent = n;
      });
      hintRef.current?.classList.toggle("is-gone", P > 0);
    };
    const update = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      let p = 1;
      if (!narrow) {
        const r = el.getBoundingClientRect();
        const travel = r.height - window.innerHeight;
        p = travel > 0 ? clamp01(-r.top / travel) : 0;
      }
      apply(still ? 1 : clamp01((p - FLOW_FROM) / (FLOW_TO - FLOW_FROM)));
      setStep(narrow ? 3 : STEP_AT.filter((t) => p >= t).length);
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
  }, [narrow]);
  const noteState = (n) => (narrow || step === n ? " on" : "");
  return (
    <div
      ref={ref}
      className={`c8-screen c7-s1${narrow ? " is-narrow" : ""}`}
      style={narrow ? undefined : { height: `calc(${SORT_STEPS * SORT_VH}vh + 100vh)` }}
    >
      <div className="c8-stage">
        <div className="c8-canvas">
          <header className="c8-head">
            <p className="nb-kicker">Species by kind</p>
            <h2>The species on this site known to be edible or poisonous, sorted by kind</h2>
            <p className="c8-lede">
              Each dot is one of the {fmt(KIND.size)} species on this site that a poisoning report or a reference on edible mushrooms rates.
            </p>
          </header>
          {/* phones: everything drawn at once, nothing faded */}
          <div className={`c7-sort${narrow ? " is-still" : ` is-step${step}`}`}>
            <SortChart step={step} still={narrow} dotsRef={dotsRef} countRefs={countRefs} hintRef={hintRef} tip={tip} />
            <div className="c7-sort__notes">
              <div className={`c7-sort__note${noteState(1)}`}>
                <p className="c8-lede">
                  <Mark show={narrow || step === 1}>
                    {GROUPS.poisonous.length} of them are poisonous, and {GROUPS.edibleToxic.length} more are edible but have been reported poisonous
                  </Mark>
                  . Together that is {pct(TOXIC_N, KIND.size)} of them.
                </p>
              </div>
              <div className={`c7-sort__note${noteState(2)}`}>
                <p className="c8-lede">
                  The two most recorded of the reported-poisonous ones are{" "}
                  <Mark show={narrow || step === 2}>
                    jianshouqing ({spRec(JSQ)} records) and ganba ({spRec(GANBA)})
                  </Mark>
                  : the most recorded edible mushrooms of June, and of July and August.
                </p>
              </div>
              <div className={`c7-sort__note${noteState(3)}`}>
                <p className="c8-lede">
                  Amanitas are in all three groups.{" "}
                  <Mark show={narrow || step === 3}>Amanita has more poisonous species here than any other genus</Mark>: {amIn("poisonous")} of the{" "}
                  {GROUPS.poisonous.length} poisonous, and {amIn("edibleToxic")} of the {GROUPS.edibleToxic.length} reported poisonous.
                </p>
                <DataNote tilt={1.2} className="c8-datanote">
                  Edible or medicinal: listed so by Wu (2019) or Zhang (2021), and never reported poisonous. Poisonous: in a China CDC poisoning report or
                  listed as poisonous, but not listed as edible. Edible but reported poisonous: both. The other {UNRATED} species on this site are left out, as
                  no source rates them.
                </DataNote>
              </div>
            </div>
          </div>
        </div>
      </div>
      {tip.node}
    </div>
  );
}

// ---------------------------------------------------------------- screen 2: where
const MAP_DOTS = penDotShapes(3, { seed: 171 });
const TOXIC_NODES = (() => {
  const rand = rng(7);
  return toxicDots.map((n) => ({
    ...n,
    kind: KIND.get(n.r.sp),
    shape: Math.floor(rand() * MAP_DOTS.length),
    turn: `rotate(${Math.round(rand() * 360)}) scale(${(0.9 + rand() * 0.2).toFixed(2)})`,
  }));
})();
const otherDots = dots.filter((n) => !isToxic(n.r));
const featureOf = (pf) => prefectures.features.find((f) => f.properties.adcode === pf);
// note 2: a loop round Chuxiong and Kunming together, with the note number on its upper right
const CENTRE = (() => {
  const b = [PF.chuxiong, PF.kunming].map((pf) => dotPath.bounds(featureOf(pf)));
  const x0 = Math.min(...b.map((d) => d[0][0]));
  const y0 = Math.min(...b.map((d) => d[0][1]));
  const x1 = Math.max(...b.map((d) => d[1][0]));
  const y1 = Math.max(...b.map((d) => d[1][1]));
  const [cx, cy, rx, ry] = [(x0 + x1) / 2, (y0 + y1) / 2, ((x1 - x0) / 2) * 1.02, ((y1 - y0) / 2) * 1.06];
  return { loop: loopPaths(cx, cy, rx, ry, { n: 2.2, seed: 1701, strokeWidth: 1.8 }), marker: [cx + rx * 0.78, cy - ry * 0.78] };
})();
const centroid = (pf) => dotPath.centroid(featureOf(pf));
// note 3: numbers beside Chuxiong and Xishuangbanna
const NOTE3_MARKERS = [
  [centroid(PF.chuxiong)[0] - 44, centroid(PF.chuxiong)[1] + 30],
  [centroid(PF.banna)[0] + 34, centroid(PF.banna)[1] - 30],
];
const markerPaths = (seed) => toPaths(gen.circle(0, 0, 22, { roughness: 0.8, stroke: STROKE, strokeWidth: 1.3, seed }));
const MARKERS = [[], [{ at: CENTRE.marker, paths: markerPaths(1711) }], NOTE3_MARKERS.map((at, k) => ({ at, paths: markerPaths(1721 + k) }))];
const HIGHLIGHT = [[], [PF.chuxiong, PF.kunming], [PF.chuxiong, PF.banna]];
const stepState = (i, active, still) => (still ? "active" : i < active ? "past" : i === active ? "active" : "future");

function ToxicMap({ active, still, tip }) {
  const ref = useRef(null);
  const inView = useInView(ref, 0.6);
  const seen = still || inView;
  const id = useId().replace(/:/g, "");
  // drawn once on narrow screens: central Yunnan picked out, Xishuangbanna as read
  const on = new Set(still ? HIGHLIGHT[1] : HIGHLIGHT[active]);
  const past = new Set(HIGHLIGHT.slice(0, still ? HIGHLIGHT.length : active).flat());
  const prefState = (pf) => (on.has(pf) ? "on" : past.has(pf) ? "past" : "off");
  const grey = useMemo(() => otherDots.map((n) => <circle key={n.i} cx={n.x} cy={n.y} r={DOT_R * 0.8} className="c7-map__grey" />), []);
  const onMove = (e) => {
    const i = e.target.dataset?.i;
    if (i == null) return tip.hide();
    const n = dots[+i];
    return tip.show(
      e,
      <>
        {dotTip(n.r)}
        <div className="tip-sub">{SEM[KIND.get(n.r.sp)].label}</div>
      </>,
    );
  };
  return (
    <figure ref={ref} className={`nb-dotmap c7-map${still ? " is-still" : ""}`} style={{ "--ar": DOT_VIEW[2] / DOT_VIEW[3] }}>
      <div className="nb-dotmap__map">
        <svg
          viewBox={DOT_VIEW.join(" ")}
          className="nb-dotmap__svg"
          role="img"
          aria-label={`Map of Yunnan: records of poisonous kinds over all records. Chuxiong and Kunming have ${WHERE.centreTox} of the poisonous-kind records and ${WHERE.centreAll} of all records.`}
        >
          <PenDotDefs id={id} shapes={MAP_DOTS} />
          <PrefectureBase prefState={prefState} />
          <g className="c7-map__others">{grey}</g>
          <g className={`nb-dots${seen ? " is-in" : ""}`} onMouseMove={onMove} onMouseLeave={tip.hide}>
            {TOXIC_NODES.map((n) => (
              <g key={n.i} transform={`translate(${n.x.toFixed(1)} ${n.y.toFixed(1)})`}>
                <g className="nb-dot" style={{ "--d": `${n.delay}ms` }}>
                  <use href={`#${id}-dot${n.shape}`} data-i={n.i} transform={n.turn} className={`c7-dot is-${n.kind}`} />
                </g>
              </g>
            ))}
          </g>
          {PLACE_LABELS.map((l) => {
            const state = prefState(l.id);
            return (
              <text key={l.id} x={l.x} y={l.y} textAnchor="middle" className={`nb-place is-${state}`}>
                {l.name}
                {state === "on" ? (
                  <tspan className="nb-place__n" dx="4">
                    {inPref(toxicDots, l.id)} of {inPref(dots, l.id)}
                  </tspan>
                ) : null}
              </text>
            );
          })}
          <InkLoop paths={CENTRE.loop} on={still || active >= 1} delay={250} className={!still && active > 1 ? "is-past" : ""} />
          {MARKERS.map((list, step) =>
            list.map((m, k) => <MapMarker key={`${step}-${k}`} x={m.at[0]} y={m.at[1]} n={step + 1} paths={m.paths} state={stepState(step, active, still)} scale={still ? 1.5 : 1.2} />),
          )}
        </svg>
      </div>
      <div className="nb-maplegend" aria-hidden="true">
        <span>1 dot = 1 record:</span>
        {[...TOXIC_KINDS, "other"].map((k) => (
          <span key={k}>
            <i style={{ background: SEM[k].color }} />
            {k === "other" ? "all other records" : SEM[k].label}
          </span>
        ))}
      </div>
      <figcaption>
        {toxicDots.length} of the {TOXIC_ALL} records of poisonous kinds have coordinates and are drawn here. The names of the picked-out prefectures show their
        poisonous-kind records out of all their records.
      </figcaption>
      {tip.node}
    </figure>
  );
}
function WhereScreen() {
  const tip = useTip();
  const notes = useMemo(
    () => [
      {
        id: "dots",
        content: (
          <p>
            Each coloured dot is one record of a poisonous kind: red for poisonous species, ochre for edible ones that have been reported poisonous. The grey dots are
            all the other records.
          </p>
        ),
      },
      {
        id: "centre",
        content: (active) => (
          <p>
            Poisonous kinds gather in central Yunnan.{" "}
            <Mark show={active}>
              Chuxiong and Kunming have {WHERE.centreTox} of their records
            </Mark>
            , but only {WHERE.centreAll} of all records.
          </p>
        ),
      },
      {
        id: "share",
        content: (active) => (
          <>
            <p>
              In Chuxiong, <Mark show={active}>{WHERE.cxInTen} records are of a poisonous kind</Mark>. In Xishuangbanna, which has the most records, it is 1 in{" "}
              {WHERE.bannaOneIn}.
            </p>
            <DataNote tilt={1.5} className="nb-dotmap__datanote">
              Chuxiong: {WHERE.cxTop.n} of its {WHERE.cx.tox} records of poisonous kinds come from just two years, {WHERE.cxTop.years.join(" and ")}.
            </DataNote>
          </>
        ),
      },
    ],
    [],
  );
  return (
    <div className="nb-a c7-where">
      <header className="nb-a__head">
        <p className="nb-kicker">Poisonous species by location</p>
        <h3 className="c7-h3">Poisonous and reported-poisonous records across Yunnan&rsquo;s prefectures</h3>
      </header>
      <NotesColumn notes={notes} readingLine={0.3} gapAbove="2.2rem" renderChart={(active, { still }) => <ToxicMap active={active} still={still} tip={tip} />} />
    </div>
  );
}

// ---------------------------------------------------------------- screen 3: why they are hard to avoid
function HeightChart({ on }) {
  const W = 620;
  const H = 410;
  const P = { l: 8, r: 16, t: 112, b: 50 };
  const x = scaleLinear().domain([0, 5000]).range([P.l, W - P.r]);
  const yMax = Math.max(...HEIGHT.all.curve.map((d) => d[1]), ...HEIGHT.tox.curve.map((d) => d[1]));
  const y = scaleLinear()
    .domain([0, yMax * 1.04])
    .range([H - P.b, P.t]);
  const base = y(0);
  const sk = useMemo(() => {
    const curve = (list, seed, strokeWidth) =>
      toPaths(gen.curve(list.map(([a, b]) => [x(a), y(b)]), { roughness: 0.3, bowing: 0.2, stroke: STROKE, strokeWidth, disableMultiStroke: true, seed }));
    const dash = (v, seed) => toPaths(gen.line(x(v), base, x(v), P.t - 10, { roughness: 0.5, bowing: 0.2, stroke: STROKE, strokeWidth: 1.3, seed }));
    return {
      all: curve(HEIGHT.all.curve, 2101, 2),
      tox: curve(HEIGHT.tox.curve, 2103, 2.6),
      medAll: dash(HEIGHT.all.med, 2105),
      medTox: dash(HEIGHT.tox.med, 2107),
      baseline: toPaths(gen.line(P.l - 4, base, W - P.r, base, { roughness: 0.8, bowing: 0.4, stroke: STROKE, strokeWidth: 1.5, seed: 2109 })),
      key: [0, 1].map((k) => toPaths(gen.line(0, 0, 30, 0, { roughness: 0.4, stroke: STROKE, strokeWidth: k ? 2.6 : 2, seed: 2111 + k }))),
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const medX = x((HEIGHT.all.med + HEIGHT.tox.med) / 2);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className={`c7-height${on ? " is-on" : ""}`}
      style={{ width: `calc(${W} * var(--u))` }}
      role="img"
      aria-label={`Height of the records: poisonous kinds (median ${fmt(HEIGHT.tox.med)} m) against all records (median ${fmt(HEIGHT.all.med)} m).`}
    >
      <text x={0} y={34} className="c8-t-title">
        Height of the records
      </text>
      <text x={0} y={66} className="c8-t-sub">
        share of each group&rsquo;s records, per 100 m
      </text>
      {/* key, top right, where both curves are low */}
      {[
        [HEIGHT.all, "all records", "#8f887c", 0],
        [HEIGHT.tox, "poisonous kinds", SEM.poisonous.color, 1],
      ].map(([g, label, color, k]) => (
        <g key={label} transform={`translate(${W - P.r - 210} ${P.t + 6 + k * 30})`}>
          <RoughPaths paths={sk.key[k]} stroke={color} />
          <text x={40} y={6} className="c8-t-v">
            {label} ({fmt(g.n)})
          </text>
        </g>
      ))}
      {[1000, 2000, 3000, 4000].map((v) => (
        <text key={v} x={x(v)} y={base + 26} textAnchor="middle" className="c8-t-m">
          {fmt(v)} m
        </text>
      ))}
      <RoughPaths paths={sk.baseline} stroke={INK} />
      <InkLoop paths={sk.all} on={on} color="#8f887c" delay={100} className="c7-curve" />
      <InkLoop paths={sk.tox} on={on} color={SEM.poisonous.color} delay={500} className="c7-curve" />
      <g className="c7-medians">
        <RoughPaths paths={sk.medAll} stroke="#8f887c" dash="5 5" />
        <RoughPaths paths={sk.medTox} stroke={SEM.poisonous.ink} dash="5 5" />
        <text x={medX + 8} y={P.t - 12} className="c8-t-note">
          medians: {fmt(HEIGHT.tox.med)} m and {fmt(HEIGHT.all.med)} m
        </text>
      </g>
    </svg>
  );
}
function FamilyChart({ on }) {
  const W = 560;
  const rowH = 34;
  const top = 100;
  const labelW = 150;
  const unit = 14; // units per species
  const barH = 20;
  // the two circled families sit a little apart from the rest, so their loop has room
  const GAP = 12;
  const H = top + FAMILIES.length * rowH + GAP + 52;
  const sk = useMemo(() => {
    const rows = FAMILIES.map((f, i) => {
      let x0 = labelW;
      const y0 = top + i * rowH + (rowH - barH) / 2 + (i >= 2 ? GAP : 0);
      const segs = FAMILY_KINDS.filter((k) => f[k] > 0).map((k, j) => {
        const w = f[k] * unit;
        const seg = { k, x: x0, w, paths: hatchedRectPaths(x0, y0, w, barH, k, 2200 + i * 13 + j * 3) };
        x0 += w;
        return seg;
      });
      return { ...f, y0, segs, end: x0 };
    });
    // the two families with the most species, circled together: a slightly tilted loop that
    // grazes the ends of the names and counts (labels end at labelW - 12, counts run ~70 past the bars)
    const x0 = labelW - 82;
    const x1 = Math.max(rows[0].end, rows[1].end) + 78;
    const loop = loopPaths((x0 + x1) / 2, top + rowH, (x1 - x0) / 2 + 40, 44, { n: 2.4, tilt: -1.2, seed: 2301, strokeWidth: 1.6 });
    const keys = FAMILY_KINDS.map((k, j) => hatchedRectPaths(0, 0, 22, 16, k, 2401 + j * 3));
    return { rows, loop, keys };
  }, []);
  const keyX = [0, 180, 400];
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className={`c7-family${on ? " is-on" : ""}`}
      style={{ width: `calc(${W} * var(--u))` }}
      role="img"
      aria-label={`Species per family, for the ${FAMILIES.length} families that have both edible species and poisonous kinds: ${FAMILIES.map((f) => `${f.fa} ${f.edible} edible, ${f.edibleToxic} edible but reported poisonous, ${f.poisonous} poisonous`).join("; ")}.`}
    >
      <text x={0} y={34} className="c8-t-title">
        Species in the same family
      </text>
      <text x={0} y={66} className="c8-t-sub">
        families with both edible (or medicinal) and poisonous kinds
      </text>
      {sk.rows.map((r, i) => (
        <g key={r.fa} className="c7-frow" style={{ "--d": `${i * 70}ms` }}>
          <text x={labelW - 12} y={r.y0 + barH - 4} textAnchor="end" className="c7-t-fam">
            {r.fa}
          </text>
          {r.segs.map((s) => (
            <g key={s.k}>
              <rect x={s.x} y={r.y0} width={s.w} height={barH} fill={SEM[s.k].color} opacity={0.22} />
              <RoughPaths paths={s.paths.fill} fill={SEM[s.k].color} />
              <RoughPaths paths={s.paths.outline} stroke={INK} />
            </g>
          ))}
          <text x={r.end + 10} y={r.y0 + barH - 4} className="c8-t-v">
            {FAMILY_KINDS.map((k) => r[k]).join(" / ")}
          </text>
        </g>
      ))}
      <InkLoop paths={sk.loop} on={on} delay={900} />
      <g transform={`translate(0 ${H - 26})`} className="c7-frow" style={{ "--d": `${FAMILIES.length * 70}ms` }}>
        {FAMILY_KINDS.map((k, j) => (
          <g key={k} transform={`translate(${keyX[j]} 0)`}>
            <rect x={0} y={0} width={22} height={16} fill={SEM[k].color} opacity={0.22} />
            <RoughPaths paths={sk.keys[j].fill} fill={SEM[k].color} />
            <RoughPaths paths={sk.keys[j].outline} stroke={INK} />
            <text x={30} y={14} className="c7-t-key">
              {k === "edible" ? "edible or medicinal" : SEM[k].label.toLowerCase()}
            </text>
          </g>
        ))}
      </g>
    </svg>
  );
}
function WhyScreen() {
  return (
    <Screen steps={2} className="c7-s3">
      {(step, { seen }) => (
        <>
          <header className="c8-head">
            <p className="nb-kicker">Poisonous species by height and family</p>
            <h3 className="c8-title">The heights of poisonous and all records, and the kinds of species in each family</h3>
          </header>
          <div className="c7-s3__body">
            <div className="c7-s3__col">
              <p className="c8-lede">
                Poisonous kinds grow where everything else grows.{" "}
                <Mark show={seen}>
                  Half of their records are below {fmt(HEIGHT.tox.med)} m, and half of all records below {fmt(HEIGHT.all.med)} m
                </Mark>
                .
              </p>
              <HeightChart on={seen} />
              <p className="c7-cap">Heights are estimated from each record&rsquo;s coordinates (±200 m), so only records with coordinates are counted.</p>
            </div>
            <div className="c7-s3__col">
              <p className={`c8-lede c8-reveal${step >= 1 ? " on" : ""}`}>
                They share families with the ones we eat, too:{" "}
                <Mark show={step >= 1}>{FAMILIES.length} families have edible or medicinal species and poisonous kinds</Mark>, most of all the boletes and the amanitas.
              </p>
              <FamilyChart on={step >= 1} />
              <div className={`c7-pair c8-reveal${step >= 1 ? " on" : ""}`}>
                <Sketch>look-alike pair: an edible egg mushroom (drawn) and a poisonous Amanita (to draw)</Sketch>
              </div>
            </div>
          </div>
        </>
      )}
    </Screen>
  );
}

export default function PoisonSpecies() {
  return (
    <section id="poisonous" className="nb-page c7">
      <SortScreen />
      <WhereScreen />
      <WhyScreen />
    </section>
  );
}
