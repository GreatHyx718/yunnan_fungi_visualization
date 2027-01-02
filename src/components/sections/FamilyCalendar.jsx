import { useMemo, useRef } from "react";
import { scaleSqrt } from "d3-scale";
import { INK, MONTH_ABBR, SHARE_RAMP, fmt, records } from "../../utils/theme.js";
import { FILL, Mark, RoughPaths, STROKE, gen, toPaths } from "../../utils/sketch.jsx";
import { useTip } from "../../utils/ui.jsx";
import { NotesColumn, useNarrow } from "../notebook/Notes.jsx";
import useInView from "../notebook/useInView.js";
import sheetImg from "../../images/sheet-h0046-02-57.webp";
import tapeImg from "../../images/tape-w1028-14.webp";
import clearTapeImg from "../../images/tape-h0046-05-30.webp";
import boletusIcon from "../../images/icon-boletus-sinoedulis.webp";
import phallusIcon from "../../images/icon-phallus-indusiatus.webp";
import agaricusIcon from "../../images/icon-agaricus-campestris.webp";
import amanitaIcon from "../../images/icon-amanita-hemibapha.webp";
import thelephoraIcon from "../../images/icon-thelephora-ganbajun.webp";
import russulaIcon from "../../images/icon-russula-virescens.webp";

// Chapter 4 · mushroom calendar (改版方案 第 4 章): the ten families with the most records in
// June–October, and each one's share of every month's records, drawn on a punched grid sheet
// taped into the notebook (H0046 Papers #57). Dots follow chapter 3's year chart: size and colour
// both show the share (SHARE_RAMP, steps fitted to this chart), and the family's biggest month is
// ringed in pencil. Notes on the right (版式 A, NotesColumn): what a family is, then one per
// month; the current month's column gets a strip of clear tape (H0046 Tape #30).

// ---------------------------------------------------------------- data
const MONTHS = [6, 7, 8, 9, 10];
const MONTH_NAME = { 6: "June", 7: "July", 8: "August", 9: "September", 10: "October" };
const monthTotal = Object.fromEntries(MONTHS.map((m) => [m, records.filter((r) => r.m === m).length]));
const FAMILIES = (() => {
  const inSeason = records.filter((r) => r.fa && MONTHS.includes(r.m));
  const n = new Map();
  inSeason.forEach((r) => n.set(r.fa, (n.get(r.fa) || 0) + 1));
  const top = [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10);
  return (
    top
      .map(([fa, total]) => {
        const count = Object.fromEntries(MONTHS.map((m) => [m, inSeason.filter((r) => r.fa === fa && r.m === m).length]));
        const share = Object.fromEntries(MONTHS.map((m) => [m, count[m] / monthTotal[m]]));
        const peak = MONTHS.reduce((a, m) => (share[m] > share[a] ? m : a), MONTHS[0]);
        return { fa, total, count, share, peak };
      })
      // by biggest month, then by records: reading down the sheet, the season moves on
      .sort((a, b) => a.peak - b.peak || b.total - a.total)
  );
})();
const MAX_SHARE = Math.max(...FAMILIES.flatMap((f) => MONTHS.map((m) => f.share[m])));
const share = (fa, m) => FAMILIES.find((f) => f.fa === fa).share[m];
const pct = (v) => `${Math.round(v * 100)}%`;
// colour steps: under 3%, 3–6%, 6–10%, 10% or more (chapter 3 uses 5/15/35% for its wider range)
const STEPS = [0.03, 0.06, 0.1];
const STEP_LABELS = ["under 3%", "3–6%", "6–10%", "10% or more"];
const STEP_SAMPLE = [0.02, 0.045, 0.08, 0.15]; // dot size drawn in the key for each step
const stepOf = (s) => STEPS.filter((t) => s >= t).length;

// English names from GBIF (物种名称对照.md), as in chapter 5; some are the main genus's name
const FAMILY_EN = {
  Boletaceae: "boletes",
  Phallaceae: "stinkhorns",
  Agaricaceae: "agarics",
  Ophiocordycipitaceae: "cordyceps",
  Amanitaceae: "amanitas",
  Thelephoraceae: "earthfans",
  Hygrophoraceae: "waxcaps",
  Cortinariaceae: "webcaps",
  Russulaceae: "milkcaps and brittlegills",
  Polyporaceae: "polypores",
};
// row icons (from the illustrations, longest side 192 px); the others are still to draw
// (素材需求清单 C5–C8)
const ICON = {
  Boletaceae: boletusIcon,
  Phallaceae: phallusIcon,
  Agaricaceae: agaricusIcon,
  Amanitaceae: amanitaIcon,
  Thelephoraceae: thelephoraIcon,
  Russulaceae: russulaIcon,
};
const TO_DRAW = { Hygrophoraceae: "蜡伞", Cortinariaceae: "丝膜菌", Polyporaceae: "多孔菌", Ophiocordycipitaceae: "虫草" };

// ---------------------------------------------------------------- chart
// Sheet units (the SVG viewBox): the sheet is 812 x 690, the table starts under the punch holes.
const SHEET = { w: 812, h: 690 };
const T = { x: 58, top: 66, label: 232, col: 100, head: 42, row: 51 };
const R = 16; // radius of the largest share
const colX = (i) => T.x + T.label + T.col * i + T.col / 2;
const rowY = (j) => T.top + T.head + T.row * j + T.row / 2;
const TABLE_W = T.label + T.col * MONTHS.length;
const TABLE_B = T.top + T.head + T.row * FAMILIES.length;
const KEY_Y = TABLE_B + 36;
// the clear tape runs from just above the month names to just below the last row
const HL = { top: T.top - 18, len: TABLE_B + 14 - (T.top - 18), w: 84 };
const rOf = scaleSqrt().domain([0, MAX_SHARE]).range([0, R]);
const dotR = (s) => Math.max(2.8, rOf(s));

/** A dot as in chapter 3: a colour wash and a wobbly outline in the darker ink. */
function dotPaths(x, y, r, seed) {
  return [
    ...toPaths(gen.circle(x, y, r * 2, { roughness: 0.55, fill: FILL, fillStyle: "solid", stroke: "none", seed })),
    ...toPaths(gen.circle(x, y, r * 2, { roughness: 0.7, stroke: STROKE, strokeWidth: 1.1, seed: seed + 1 })),
  ];
}
const SK = (() => {
  let seed = 4000;
  const next = () => (seed += 3);
  const rule = (x0, y0, x1, y1, w, color) => ({ color, paths: toPaths(gen.line(x0, y0, x1, y1, { roughness: 0.7, stroke: STROKE, strokeWidth: w, seed: next() })) });
  const rules = [
    rule(T.x - 6, T.top + T.head, T.x + TABLE_W, T.top + T.head + 1, 1.3, INK),
    ...FAMILIES.slice(1).map((_, j) => rule(T.x, T.top + T.head + T.row * (j + 1), T.x + TABLE_W, T.top + T.head + T.row * (j + 1), 0.7, "#b9b1a2")),
    ...MONTHS.map((_, i) => rule(T.x + T.label + T.col * i, T.top + 4, T.x + T.label + T.col * i, TABLE_B, 0.7, "#b9b1a2")),
  ];
  const cells = FAMILIES.map((f, j) =>
    MONTHS.map((m, i) => {
      const s = f.share[m];
      if (!s) return null;
      const r = dotR(s);
      const x = colX(i);
      const y = rowY(j);
      return {
        step: SHARE_RAMP[stepOf(s)],
        dot: dotPaths(x, y, r, next()),
        ring: m === f.peak ? toPaths(gen.circle(x, y, r * 2 + 10, { roughness: 0.8, stroke: STROKE, strokeWidth: 1.4, seed: next() })) : null,
      };
    }),
  );
  const placeholders = FAMILIES.map((f, j) =>
    ICON[f.fa] ? null : toPaths(gen.rectangle(T.x - 6, rowY(j) - 23, 46, 46, { roughness: 0.8, stroke: STROKE, strokeWidth: 0.8, seed: next() })),
  );
  return { rules, cells, placeholders };
})();
// the key: swatches drawn at the chart's size, laid out as HTML so the labels set the spacing
const KEY_STEPS = STEP_SAMPLE.map((s, i) => {
  const r = dotR(s);
  const size = Math.ceil(r * 2 + 4);
  return { size, label: STEP_LABELS[i], step: SHARE_RAMP[i], paths: dotPaths(size / 2, size / 2, r, 4900 + i * 3) };
});
const KEY_RING = toPaths(gen.circle(14, 14, 24, { roughness: 0.8, stroke: STROKE, strokeWidth: 1.4, seed: 4931 }));
/** Key along the bottom of the sheet (on phones: under it). Sizes are in sheet units (--su). */
function Key() {
  return (
    <div className="c4-key" style={{ "--ky": KEY_Y }} aria-hidden="true">
      <span>share of the month&rsquo;s records:</span>
      {KEY_STEPS.map((k) => (
        <span key={k.label}>
          <svg viewBox={`0 0 ${k.size} ${k.size}`} style={{ "--s": k.size }}>
            <RoughPaths paths={k.paths} fill={k.step.color} stroke={k.step.ink} />
          </svg>
          {k.label}
        </span>
      ))}
      <span>
        <i className="c4-key__none" />
        none
      </span>
      <span>
        <svg viewBox="0 0 28 28" style={{ "--s": 28 }}>
          <RoughPaths paths={KEY_RING} stroke={INK} />
        </svg>
        the family&rsquo;s biggest month
      </span>
    </div>
  );
}

/** `month`: index into MONTHS of the current month's note, or -1 (the family note, or phones). */
function CalendarChart({ month, still, tip }) {
  const ref = useRef(null);
  const inView = useInView(ref, 0.8);
  const seen = still || inView;
  const narrow = useNarrow();
  const onCell = (e, f, m) =>
    tip.show(
      e,
      <>
        <strong>
          {f.fa} &middot; {MONTH_NAME[m]}
        </strong>
        <div>
          {f.count[m]} of {fmt(monthTotal[m])} records ({pct(f.share[m])})
        </div>
        {m === f.peak ? <div className="tip-sub">its biggest share of any month</div> : null}
      </>,
    );
  return (
    <figure ref={ref} className={`c4-cal${seen ? " is-in" : ""}${still ? " is-still" : ""}`}>
      <div className="c4-sheet">
        <svg
          viewBox={`0 0 ${SHEET.w} ${SHEET.h}`}
          className="c4-sheet__svg"
          role="img"
          aria-label={`Share of each month's records, June to October, for the ten families with the most records: ${FAMILIES.map(
            (f) => `${f.fa} ${MONTHS.map((m) => `${MONTH_ABBR[m - 1]} ${pct(f.share[m])}`).join(", ")}`,
          ).join("; ")}.`}
        >
          <defs>
            <filter id="c4-shadow" x="-5%" y="-5%" width="110%" height="110%">
              <feDropShadow dx="2" dy="4" stdDeviation="5" floodColor="#281e0f" floodOpacity="0.26" />
            </filter>
          </defs>
          <image href={sheetImg} x="0" y="0" width={SHEET.w} height={SHEET.h} preserveAspectRatio="none" filter="url(#c4-shadow)" />
          {/* the current month: a strip of clear tape down its column */}
          {MONTHS.map((m, i) => (
            <image
              key={m}
              href={clearTapeImg}
              className={`c4-hl${i === month ? " on" : ""}`}
              x={-HL.len / 2}
              y={-HL.w / 2}
              width={HL.len}
              height={HL.w}
              preserveAspectRatio="none"
              transform={`translate(${colX(i)} ${HL.top + HL.len / 2}) rotate(90.8)`}
            />
          ))}
          <g aria-hidden="true">
            {SK.rules.map((r, k) => (
              <RoughPaths key={k} paths={r.paths} stroke={r.color} />
            ))}
            {MONTHS.map((m, i) => (
              <text key={m} x={colX(i)} y={T.top + 29} textAnchor="middle" className={`c4-t-mon${still || i === month ? " is-on" : ""}`}>
                {MONTH_ABBR[m - 1]}
              </text>
            ))}
            {FAMILIES.map((f, j) => {
              const y = rowY(j);
              return (
                <g key={f.fa}>
                  {ICON[f.fa] ? (
                    <image href={ICON[f.fa]} x={T.x - 6} y={y - 23} width={46} height={46} preserveAspectRatio="xMidYMid meet" />
                  ) : (
                    <>
                      <RoughPaths paths={SK.placeholders[j]} stroke="#b0a795" dash="3 3" />
                      <text x={T.x + 17} y={y + 4} textAnchor="middle" className="c4-t-todraw">
                        {TO_DRAW[f.fa]}
                      </text>
                    </>
                  )}
                  <text x={T.x + 52} y={y + 2} className="c4-t-fam">
                    {f.fa}
                  </text>
                  {narrow ? null : (
                    <text x={T.x + 52} y={y + 21} className="c4-t-common">
                      {FAMILY_EN[f.fa]}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
          {FAMILIES.map((f, j) =>
            MONTHS.map((m, i) => {
              const c = SK.cells[j][i];
              return (
                <g key={`${f.fa}-${m}`} className="c4-cell" style={{ "--d": `${i * 90 + j * 25}ms` }}>
                  {c ? (
                    <>
                      <RoughPaths paths={c.dot} fill={c.step.color} stroke={c.step.ink} />
                      {c.ring ? <RoughPaths paths={c.ring} stroke={INK} /> : null}
                    </>
                  ) : (
                    <circle cx={colX(i)} cy={rowY(j)} r={1.6} fill="#b5ad9f" />
                  )}
                  <rect
                    x={colX(i) - T.col / 2}
                    y={rowY(j) - T.row / 2}
                    width={T.col}
                    height={T.row}
                    fill="transparent"
                    onMouseMove={(e) => onCell(e, f, m)}
                    onMouseLeave={tip.hide}
                  />
                </g>
              );
            }),
          )}
        </svg>
        <img className="c4-tape c4-tape--a" src={tapeImg} alt="" aria-hidden="true" />
        <img className="c4-tape c4-tape--b" src={tapeImg} alt="" aria-hidden="true" />
        {narrow ? null : <Key />}
      </div>
      {narrow ? <Key /> : null}
    </figure>
  );
}

// ---------------------------------------------------------------- chapter
export default function FamilyCalendar() {
  const tip = useTip();
  const ledeRef = useRef(null);
  const ledeSeen = useInView(ledeRef, 0.8);
  const agaricales = new Set(records.filter((r) => r.or === "Agaricales" && r.fa).map((r) => r.fa)).size;
  const notes = useMemo(
    () => [
      {
        id: "family",
        content: (
          <p>
            Each row is a family: a group of related genera, such as the boletes (Boletaceae) or the amanitas (Amanitaceae). Families sit inside orders, which are
            bigger: the gilled-mushroom order, Agaricales, has {agaricales} families on this site.
          </p>
        ),
      },
      {
        id: "jun",
        content: (active) => (
          <p>
            In June,{" "}
            <Mark show={active}>
              agarics ({pct(share("Agaricaceae", 6))} of the month&rsquo;s records) and boletes ({pct(share("Boletaceae", 6))}) come up first
            </Mark>
            .
          </p>
        ),
      },
      {
        id: "jul",
        content: (active) => (
          <p>
            In July, <Mark show={active}>boletes still lead ({pct(share("Boletaceae", 7))})</Mark>. Stinkhorns, amanitas and cordyceps join them.
          </p>
        ),
      },
      {
        id: "aug",
        content: (active) => (
          <p>
            August has the most records, {fmt(monthTotal[8])}.{" "}
            <Mark show={active}>
              Amanitas ({pct(share("Amanitaceae", 8))}) and ganba&rsquo;s family ({pct(share("Thelephoraceae", 8))}) lead
            </Mark>
            , just ahead of the boletes and waxcaps.
          </p>
        ),
      },
      {
        id: "sep",
        content: (active) => (
          <p>
            In September,{" "}
            <Mark show={active}>
              boletes and ganba&rsquo;s family have {pct(share("Boletaceae", 9))} each
            </Mark>
            .
          </p>
        ),
      },
      {
        id: "oct",
        content: (active) => (
          <p>
            In October, <Mark show={active}>polypores lead ({pct(share("Polyporaceae", 10))})</Mark>. Most of them grow on dead wood.
          </p>
        ),
      },
    ],
    [agaricales],
  );
  return (
    <section id="composition" className="nb-page nb-a c4">
      <header className="nb-a__head">
        <p className="nb-kicker">Families by month</p>
        <h2>The ten most recorded families, and their share of each month&rsquo;s records</h2>
        <p ref={ledeRef} className="c4-lede">
          Each month has its own leading families, and <Mark show={ledeSeen}>no family has more than {pct(MAX_SHARE)} of any month&rsquo;s records</Mark>.
        </p>
      </header>
      <NotesColumn
        notes={notes}
        side="right"
        readingLine={0.3}
        gapAbove="1rem"
        renderChart={(active, { still }) => <CalendarChart month={still ? -1 : active - 1} still={still} tip={tip} />}
      />
      {tip.node}
    </section>
  );
}
