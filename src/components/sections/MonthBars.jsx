import { useMemo, useRef } from "react";
import { scaleLinear, scaleSqrt } from "d3-scale";
import { INK, MONTH_ABBR, SEM, SHARE_RAMP, fmt, records } from "../../utils/theme.js";
import { useTip } from "../../utils/ui.jsx";
import { FILL, InkLoop, Mark, ROUGH, RoughPaths, STROKE, SemLegend, gen, hatchedRectPaths, loopPaths, toPaths } from "../../utils/sketch.jsx";
import DataNote from "../notebook/DataNote.jsx";
import useInView from "../notebook/useInView.js";
import useNarrow from "../notebook/useNarrow.js";

// Chapter 3 · months, in layout B (改版方案 3, 第 3 章): one narrow column of text with two small
// hand-drawn charts between the paragraphs, nothing sticky.
//   chart 1: records per month, stacked by semantic kind, June–October picked out
//   chart 2: one row per year, each row as shares of that year's records, so years compare

const SEASON = [6, 7, 8, 9, 10];
const STACK = ["edible", "edibleToxic", "other"]; // bottom to top
const kindOf = (r) => (r.ed === 1 ? "edible" : r.ed === 2 ? "edibleToxic" : "other");
const pct = (v) => `${Math.round(v * 100)}%`;
const MUTED = "#c9c1b3";
const MONTH_NAME = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function useMonthData() {
  return useMemo(() => {
    const months = Array.from({ length: 12 }, (_, i) => ({ m: i + 1, edible: 0, edibleToxic: 0, other: 0, total: 0 }));
    const byYear = new Map();
    for (const r of records) {
      if (!r.m) continue;
      const row = months[r.m - 1];
      row[kindOf(r)]++;
      row.total++;
      if (!byYear.has(r.y)) byYear.set(r.y, Array(12).fill(0));
      byYear.get(r.y)[r.m - 1]++;
    }
    const years = [...byYear.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([y, counts]) => {
        const n = counts.reduce((a, b) => a + b, 0);
        const season = SEASON.reduce((a, m) => a + counts[m - 1], 0);
        const peak = counts.indexOf(Math.max(...counts));
        return { y, counts, n, share: season / n, peakMonth: peak + 1, peakN: counts[peak] };
      });
    const seasonN = SEASON.reduce((a, m) => a + months[m - 1].total, 0);
    const offMax = Math.max(...months.filter((r) => !SEASON.includes(r.m)).map((r) => r.total));
    const edibleShare = (r) => (r.edible + r.edibleToxic) / r.total;
    const byShare = [...years].sort((a, b) => a.share - b.share);
    return {
      months,
      years,
      seasonN,
      offMax,
      edibleShare,
      exception: byShare[0],
      // every other year has at least this share in June–October
      floorShare: Math.floor(byShare[1].share * 100),
    };
  }, []);
}

// ---------------------------------------------------------------- chart 1: records per month
// On narrow screens the charts are drawn on a narrower canvas (and the text is set larger), so
// they fit the screen without sideways scrolling and the labels stay readable.
const DIMS1 = { wide: { W: 880, H: 536 }, compact: { W: 440, H: 486 } };
const P1 = { l: 52, r: 18, t: 90, b: 132 };

function MonthChart({ d, on, tip, compact }) {
  const { W: W1, H: H1 } = DIMS1[compact ? "compact" : "wide"];
  const { months, seasonN, edibleShare } = d;
  const max = Math.max(...months.map((r) => r.total));
  const y = scaleLinear()
    .domain([0, Math.ceil(max / 100) * 100])
    .range([H1 - P1.b, P1.t]);
  const bw = (W1 - P1.l - P1.r) / 12;
  const barX = (i) => P1.l + i * bw + bw * 0.14;
  const barW = bw * 0.72;
  const base = y(0);
  const aug = months[7];
  const PEAK_RX = compact ? 34 : 40;

  const sk = useMemo(() => {
    const grid = y
      .ticks(5)
      .filter((t) => t > 0)
      .map((t, i) => ({
        t,
        paths: toPaths(gen.line(P1.l, y(t), W1 - P1.r, y(t), { roughness: 0.5, bowing: 0.3, stroke: STROKE, strokeWidth: 0.9, seed: 300 + i })),
      }));
    const baseline = toPaths(gen.line(P1.l - 6, base, W1 - P1.r, base, { roughness: 0.8, bowing: 0.4, stroke: STROKE, strokeWidth: 1.5, seed: 299 }));
    const bars = months.map((r, i) => {
      const x = barX(i);
      let top = base;
      const segs = STACK.map((kind, k) => {
        const h = base - y(r[kind]);
        const seg = { kind, y: top - h, h, paths: hatchedRectPaths(x, top - h, barW, h, kind, 20 + i * 11 + k * 3, { outline: false }).fill };
        top -= h;
        return seg;
      });
      const dividers = segs
        .slice(0, -1)
        .filter((s, k) => s.h > 0 && segs.slice(k + 1).some((t) => t.h > 0))
        .map((s, k) => toPaths(gen.line(x, s.y, x + barW, s.y, { ...ROUGH, stroke: STROKE, strokeWidth: 1, seed: 600 + i * 5 + k })));
      return {
        segs,
        outline: r.total ? toPaths(gen.rectangle(x, y(r.total), barW, base - y(r.total), { ...ROUGH, stroke: STROKE, strokeWidth: 1.3, seed: 700 + i })) : [],
        dividers: dividers.flat(),
      };
    });
    // bracket under June–October
    const bx1 = barX(5);
    const bx2 = barX(9) + barW;
    const by = base + 72;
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
        { roughness: 0.9, bowing: 0.5, stroke: STROKE, strokeWidth: 1.4, seed: 401 },
      ),
    );
    // pen loop round the August total (the peak); it dips just over the top of the bar
    const peakLoop = loopPaths(barX(7) + barW / 2, y(aug.total) - 14, PEAK_RX, 22, { tilt: -6, seed: 411, strokeWidth: 1.6 });
    return { grid, baseline, bars, bracket, by, mid, peakLoop };
  }, [months, compact]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <svg viewBox={`0 0 ${W1} ${H1}`} className={`nb-sketch${compact ? " is-compact" : ""}`} role="img" aria-label="Records per month, stacked by kind; June to October hold most records">
      <text x={2} y={34} className="t-title">
        Mushroom records per month
      </text>
      <text x={2} y={66} className="t-sub">
        all years, 2010–2026
      </text>
      {sk.grid.map((g) => (
        <g key={g.t}>
          <RoughPaths paths={g.paths} stroke="#cfc6b6" dash="5 7" />
          <text x={P1.l - 10} y={y(g.t)} textAnchor="end" dy="0.33em" className="t-axis">
            {g.t}
          </text>
        </g>
      ))}
      {months.map((r, i) => {
        const season = SEASON.includes(r.m);
        const x = barX(i);
        const b = sk.bars[i];
        return (
          <g key={r.m} className={`sk-fade${on && !season ? " is-off" : ""}`}>
            {b.segs.map((s) =>
              s.h > 0 ? (
                <g key={s.kind}>
                  <rect x={x} y={s.y} width={barW} height={s.h} fill={SEM[s.kind].color} opacity={0.2} />
                  <RoughPaths paths={s.paths} fill={SEM[s.kind].color} />
                </g>
              ) : null,
            )}
            <RoughPaths paths={b.dividers} stroke={INK} />
            <RoughPaths paths={b.outline} stroke={INK} />
            <text x={x + barW / 2} y={y(r.total) - 8} textAnchor="middle" className="t-n">
              {r.total}
            </text>
            <text x={x + barW / 2} y={base + 22} textAnchor="middle" className={`t-axis${on && season ? " is-on" : ""}`}>
              {MONTH_ABBR[i]}
            </text>
          </g>
        );
      })}
      <RoughPaths paths={sk.baseline} stroke={INK} />

      {/* the peak: its total circled in pen, with a direct label */}
      <InkLoop paths={sk.peakLoop} on={on} delay={250} />
      <text x={barX(7) + barW / 2 + PEAK_RX + 8} y={y(aug.total) - 8} className={`t-note sk-reveal${on ? " on" : ""}`}>
        the peak
      </text>

      {/* edible-range share under each month of the season */}
      <g className={`sk-reveal${on ? " on" : ""}`}>
        <text x={barX(5) - 10} y={base + 44} textAnchor="end" className="t-small">
          {compact ? "edible" : "edible range"}
        </text>
        {SEASON.map((m) => (
          <text key={m} x={barX(m - 1) + barW / 2} y={base + 44} textAnchor="middle" className={`t-small${m === 6 ? " is-edible" : ""}`}>
            {pct(edibleShare(months[m - 1]))}
          </text>
        ))}
        <RoughPaths paths={sk.bracket} stroke={INK} />
        <text x={compact ? W1 - P1.r : sk.mid} y={sk.by + 30} textAnchor={compact ? "end" : "middle"} className="t-note">
          Jun–Oct: {fmt(seasonN)} of {fmt(records.length)} records ({pct(seasonN / records.length)})
        </text>
      </g>

      {/* hover targets: hatching has gaps, so each month gets a full-height transparent column */}
      {months.map((r, i) => (
        <rect
          key={r.m}
          x={P1.l + i * bw}
          y={P1.t}
          width={bw}
          height={base - P1.t}
          fill="transparent"
          onMouseMove={(e) =>
            tip.show(
              e,
              <>
                <strong>{MONTH_ABBR[i]}</strong>
                <div>{r.total} records</div>
                <div>Edible: {r.edible}</div>
                <div>Edible but reported poisonous: {r.edibleToxic}</div>
                <div>Other: {r.other}</div>
              </>,
            )
          }
          onMouseLeave={tip.hide}
        />
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- chart 2: year x month shares
// Dot size and colour both show the month's share of that year's records, in four colour steps.
const SHARE_STEPS = [0.05, 0.15, 0.35]; // <5%, 5–15%, 15–35%, 35%+
const SHARE_LABELS = ["under 5%", "5–15%", "15–35%", "35% or more"];
const SHARE_SAMPLE = [0.03, 0.1, 0.25, 0.5]; // dot size drawn in the legend for each step
const shareStep = (s) => SHARE_STEPS.filter((t) => s >= t).length;

/** Hand-drawn solid dot: a colour wash plus a wobbly outline in the darker ink. */
function dotPaths(x, y, rad, seed) {
  return [
    ...toPaths(gen.circle(x, y, rad * 2, { roughness: 0.55, fill: FILL, fillStyle: "solid", stroke: "none", seed })),
    ...toPaths(gen.circle(x, y, rad * 2, { roughness: 0.7, stroke: STROKE, strokeWidth: 1.1, seed: seed + 1 })),
  ];
}

function ShareLegend({ rOf }) {
  const swatches = useMemo(
    () =>
      SHARE_SAMPLE.map((s, i) => {
        const rad = Math.max(2.6, rOf(s));
        const size = Math.ceil(rad * 2 + 4);
        return { size, paths: dotPaths(size / 2, size / 2, rad, 1500 + i * 3) };
      }),
    [rOf],
  );
  return (
    <div className="nb-legend">
      <span>share of that year's records:</span>
      {swatches.map((sw, i) => (
        <span key={i}>
          <svg className="sketch-swatch" viewBox={`0 0 ${sw.size} ${sw.size}`} width={sw.size} height={sw.size} aria-hidden="true">
            <RoughPaths paths={sw.paths} fill={SHARE_RAMP[i].color} stroke={SHARE_RAMP[i].ink} />
          </svg>
          {SHARE_LABELS[i]}
        </span>
      ))}
      <span>
        <svg className="sketch-swatch" viewBox="0 0 8 8" width={8} height={8} aria-hidden="true">
          <circle cx={4} cy={4} r={1.5} fill={MUTED} />
        </svg>
        no records
      </span>
    </div>
  );
}

const DIMS2 = {
  wide: { W: 880, l: 92, cw: 52, rh: 28, shareGap: 64, nGap: 74, rMax: 13.5 },
  compact: { W: 440, l: 64, cw: 24, rh: 26, shareGap: 38, nGap: 42, rMax: 11 },
};

function YearGrid({ d, on, tip, compact }) {
  const { years, exception } = d;
  const dim = DIMS2[compact ? "compact" : "wide"];
  const W2 = dim.W;
  const P2 = { l: dim.l, t: 116 };
  const CW = dim.cw;
  const RH = dim.rh;
  const SHARE_X = P2.l + 12 * CW + dim.shareGap;
  const N_X = SHARE_X + dim.nGap;
  const H2 = P2.t + years.length * RH + 24;
  const cx = (m) => P2.l + (m - 1) * CW + CW / 2;
  const cy = (i) => P2.t + i * RH + RH / 2;
  const r = useShareRadius(years, dim.rMax);
  const sk = useMemo(() => {
    const band = toPaths(
      gen.rectangle(cx(6) - CW / 2 + 2, P2.t - 30, CW * 5 - 4, years.length * RH + 36, {
        roughness: 0.8,
        bowing: 0.4,
        fill: FILL,
        fillStyle: "solid",
        stroke: STROKE,
        strokeWidth: 1,
        seed: 900,
      }),
    );
    const circles = years.map((yr, i) =>
      yr.counts.map((c, k) => {
        if (!c) return null;
        const rad = Math.max(2.6, r(c / yr.n));
        return { rad, step: SHARE_RAMP[shareStep(c / yr.n)], paths: dotPaths(cx(k + 1), cy(i), rad, 1000 + i * 29 + k * 2) };
      }),
    );
    const exRow = years.findIndex((yr) => yr.y === exception.y);
    const marker = toPaths(gen.circle(compact ? 9 : 18, cy(exRow), compact ? 17 : 19, { roughness: 0.7, stroke: STROKE, strokeWidth: 1.2, seed: 1400 }));
    return { band, circles, exRow, marker };
  }, [years, compact]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <svg viewBox={`0 0 ${W2} ${H2}`} className={`nb-sketch${compact ? " is-compact" : ""}`} role="img" aria-label="Share of each year's records by month, 2010 to 2026">
      <text x={2} y={34} className="t-title">
        Each year&rsquo;s records by month
      </text>
      <text x={2} y={66} className="t-sub">
        {compact ? "each row is one year" : "each row is one year; dot size and colour show the month's share of that year's records"}
      </text>
      <g opacity={0.9}>
        <RoughPaths paths={sk.band} fill="rgba(61, 58, 53, 0.05)" stroke="#cfc6b6" dash="4 5" />
      </g>
      {MONTH_ABBR.map((mName, k) => (
        <text key={mName} x={cx(k + 1)} y={P2.t - 12} textAnchor="middle" className={`t-axis${SEASON.includes(k + 1) ? " is-on" : ""}`}>
          {mName[0]}
        </text>
      ))}
      <text x={SHARE_X} y={P2.t - 12} textAnchor="end" className="t-small">
        Jun–Oct
      </text>
      <text x={N_X} y={P2.t - 12} textAnchor="end" className="t-small">
        records
      </text>
      {years.map((yr, i) => {
        const ex = i === sk.exRow;
        return (
          <g key={yr.y} className={`sk-reveal${on ? " on" : ""}`} style={{ transitionDelay: on ? `${i * 35}ms` : "0ms" }}>
            <text x={P2.l - 16} y={cy(i)} dy="0.35em" textAnchor="end" className={ex ? "t-n" : "t-axis"} style={ex ? { fill: INK } : undefined}>
              {yr.y}
            </text>
            {yr.counts.map((c, k) => {
              const s = sk.circles[i][k];
              if (!s) return <circle key={k} cx={cx(k + 1)} cy={cy(i)} r={1.3} fill={MUTED} />;
              return <RoughPaths key={k} paths={s.paths} fill={s.step.color} stroke={s.step.ink} />;
            })}
            <text x={SHARE_X} y={cy(i)} dy="0.35em" textAnchor="end" className={ex ? "t-n" : "t-axis"} style={ex ? { fill: INK } : undefined}>
              {pct(yr.share)}
            </text>
            <text x={N_X} y={cy(i)} dy="0.35em" textAnchor="end" className="t-small">
              {yr.n}
            </text>
            {/* hover targets */}
            {yr.counts.map((c, k) => (
              <rect
                key={`h${k}`}
                x={cx(k + 1) - CW / 2}
                y={cy(i) - RH / 2}
                width={CW}
                height={RH}
                fill="transparent"
                onMouseMove={(e) =>
                  tip.show(
                    e,
                    <>
                      <strong>
                        {MONTH_ABBR[k]} {yr.y}
                      </strong>
                      <div>
                        {c} of {yr.n} records ({pct(c / yr.n)})
                      </div>
                    </>,
                  )
                }
                onMouseLeave={tip.hide}
              />
            ))}
          </g>
        );
      })}
      {/* numbered marker for the exception (the note is in the caption, no leader line) */}
      <g className={`sk-reveal${on ? " on" : ""}`}>
        <RoughPaths paths={sk.marker} stroke={INK} />
        <text x={compact ? 9 : 18} y={cy(sk.exRow)} dy="0.36em" textAnchor="middle" className="t-small" style={{ fill: INK }}>
          1
        </text>
      </g>
    </svg>
  );
}

/** Dot radius for a share: area grows with the share, the largest cell gets rMax. */
function useShareRadius(years, rMax) {
  return useMemo(() => {
    const maxShare = Math.max(...years.flatMap((yr) => yr.counts.map((c) => c / yr.n)));
    return scaleSqrt().domain([0, maxShare]).range([0, rMax]);
  }, [years, rMax]);
}

// ---------------------------------------------------------------- chapter
export default function MonthBars() {
  const d = useMonthData();
  const tip = useTip();
  const compact = useNarrow(640);
  const p = [useRef(null), useRef(null), useRef(null), useRef(null)];
  const fig1 = useRef(null);
  const fig2 = useRef(null);
  // each paragraph's mark is drawn once the paragraph reaches the upper 70% of the screen
  const seen = [useInView(p[0], 0.7), useInView(p[1], 0.7), useInView(p[2], 0.7), useInView(p[3], 0.7)];
  const on1 = useInView(fig1, 0.6);
  const on2 = useInView(fig2, 0.65);
  const { months, years, seasonN, offMax, edibleShare, exception, floorShare } = d;
  const jun = months[5];
  const julOct = [7, 8, 9, 10].map((m) => edibleShare(months[m - 1]));
  // the legend dots are drawn at the size they have in the chart
  const legendR = useShareRadius(years, DIMS2[compact ? "compact" : "wide"].rMax);

  return (
    <section id="months" className="nb-page nb-b">
      <div className="nb-b__col">
        <p className="nb-kicker">Observations by month</p>
        <h2>The mushroom season runs from June to October</h2>
        <p ref={p[0]}>
          Grandma was waiting for the summer rains, and the records point to the same months.{" "}
          <Mark show={seen[0]}>
            June to October holds {fmt(seasonN)} of the {fmt(records.length)} records ({pct(seasonN / records.length)})
          </Mark>
          .
        </p>

        <figure ref={fig1} className="nb-fig">
          <MonthChart d={d} on={on1} tip={tip} compact={compact} />
          <SemLegend kinds={STACK} className="nb-legend" />
        </figure>

        <p ref={p[1]}>
          <Mark show={seen[1]} type="underline" color={INK} strokeWidth={1.6} padding={2}>
            August is the peak, with {fmt(months[7].total)} records
          </Mark>
          , followed by July with {fmt(months[6].total)}. No month outside June to October has more than {fmt(offMax)}.
        </p>
        <p ref={p[2]}>
          June is the best month for edible finds:{" "}
          <Mark show={seen[2]}>
            {pct(edibleShare(jun))} of June records are of species in the edible range
          </Mark>{" "}
          ({jun.edible + jun.edibleToxic} of {jun.total}). From July to October it is {pct(Math.min(...julOct)).replace("%", "")}–{pct(Math.max(...julOct))}.
        </p>
        <p ref={p[3]}>
          The season barely moves from year to year.{" "}
          <Mark show={seen[3]} type="underline" color={INK} strokeWidth={1.6} padding={2}>
            In {years.length - 1} of the {years.length} years, at least {floorShare}% of that year's records fall between June and October
          </Mark>
          . The only exception is {exception.y}.
        </p>

        <figure ref={fig2} className="nb-fig">
          <YearGrid d={d} on={on2} tip={tip} compact={compact} />
          <ShareLegend rOf={legendR} />
          <figcaption>
            <strong>(1)</strong> {exception.y} is the only year below {floorShare}%: just {pct(exception.share)} of its records fall in June–October, and{" "}
            {MONTH_NAME[exception.peakMonth - 1]} ({exception.peakN} records) was its busiest month.
          </figcaption>
        </figure>

        <DataNote>
          Some years have far more records than others ({fmt(years.find((yr) => yr.y === 2013)?.n ?? 0)} in 2013,{" "}
          {fmt(years.find((yr) => yr.y === 2023)?.n ?? 0)} in 2023), mostly because more people uploaded them. So the rows above compare
          shares within each year, not totals. {fmt(records.length - months.reduce((a, r) => a + r.total, 0))} records have no month and are
          left out of both charts.
        </DataNote>
      </div>
      {tip.node}
    </section>
  );
}
