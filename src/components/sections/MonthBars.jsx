import { useEffect, useMemo, useRef, useState } from "react";
import { scaleLinear } from "d3-scale";
import { C, MONTH_ABBR, fmt, records } from "../../utils/theme.js";
import { useTip } from "../../utils/ui.jsx";
import { FILL, Mark, RoughPaths, STROKE, gen, toPaths } from "../../utils/sketch.jsx";
import "../../styles/storyLayout.css";

const W = 880;
const H = 540;
// extra room on top for the hand-written title, and below for the June–October bracket
const PAD = { l: 52, r: 16, t: 64, b: 96 };
const HIGHLIGHT_MONTHS = [6, 7, 8, 9, 10];
// Months outside the highlight: greys with the same lightness as the greens they replace.
const MUTED_EDIBLE = "#b8b8b8";
const MUTED_OTHER = "#d2d2d2";
const INK = "#3d3d3d";
const MUTED_INK = "#c4c4c4";
const GRID = "#cfcfcf";

// Hatch styles: edible range = dense cross-hatch, other records = single hatch (as in a notebook).
const EDIBLE_FILL = { fillStyle: "cross-hatch", hachureGap: 4.2, hachureAngle: -41, fillWeight: 1 };
const OTHER_FILL = { fillStyle: "hachure", hachureGap: 4.6, hachureAngle: -41, fillWeight: 1.1 };
const ROUGH = { roughness: 0.9, bowing: 0.6, preserveVertices: true };

/** Small hand-drawn legend swatch. */
function Swatch({ color, fillOpts, seed }) {
  const paths = useMemo(
    () => [
      ...toPaths(gen.rectangle(1.5, 1.5, 19, 13, { ...ROUGH, ...fillOpts, fill: FILL, stroke: "none", seed })),
      ...toPaths(gen.rectangle(1.5, 1.5, 19, 13, { ...ROUGH, stroke: STROKE, strokeWidth: 1.1, seed: seed + 1 })),
    ],
    [fillOpts, seed],
  );
  return (
    <svg className="sketch-swatch" viewBox="0 0 22 16" width="22" height="16" aria-hidden="true">
      <rect x="1.5" y="1.5" width="19" height="13" fill={color} opacity="0.2" />
      <RoughPaths paths={paths} fill={color} stroke={INK} />
    </svg>
  );
}

export default function MonthBars() {
  const tip = useTip();
  // phase 0: all twelve months look alike; phase 1: June–October are highlighted
  const [phase, setPhase] = useState(0);
  const stepRefs = useRef([]);
  // June–October light up once the second paragraph has scrolled into the upper part of the screen,
  // and fall back when the reader scrolls up again
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = stepRefs.current[1];
      if (el) setPhase(el.getBoundingClientRect().top < window.innerHeight * 0.55 ? 1 : 0);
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
  }, []);
  const { rows } = useMemo(() => {
    const rows = Array.from({ length: 12 }, (_, i) => ({ m: i + 1, edible: 0, other: 0 }));
    let noMonth = 0;
    for (const r of records) {
      if (!r.m) {
        noMonth++;
        continue;
      }
      rows[r.m - 1][r.ed ? "edible" : "other"]++;
    }
    return { rows, noMonth };
  }, []);
  const max = Math.max(...rows.map((r) => r.edible + r.other));
  const y = scaleLinear()
    .domain([0, Math.ceil(max / 100) * 100])
    .range([H - PAD.b, PAD.t]);
  const bw = (W - PAD.l - PAD.r) / 12;
  const barX = (i) => PAD.l + i * bw + bw * 0.14;
  const barW = bw * 0.72;
  const peakN = rows.filter((r) => HIGHLIGHT_MONTHS.includes(r.m)).reduce((a, r) => a + r.edible + r.other, 0);
  const peakShare = Math.round((peakN / records.length) * 100);
  const august = rows[7].edible + rows[7].other;
  const july = rows[6].edible + rows[6].other;
  const otherMax = Math.max(...rows.filter((r) => !HIGHLIGHT_MONTHS.includes(r.m)).map((r) => r.edible + r.other));

  // Hand-drawn geometry, generated once with fixed seeds so the lines stay put between renders.
  const sketch = useMemo(() => {
    const ticks = y.ticks(5);
    const grid = ticks
      .filter((t) => t > 0)
      .map((t, i) => ({
        t,
        paths: toPaths(
          gen.line(PAD.l, y(t), W - PAD.r, y(t), {
            roughness: 0.5,
            bowing: 0.3,
            stroke: STROKE,
            strokeWidth: 0.9,
            seed: 300 + i,
          }),
        ),
      }));
    const baseline = toPaths(
      gen.line(PAD.l - 6, y(0), W - PAD.r, y(0), { roughness: 0.8, bowing: 0.4, stroke: STROKE, strokeWidth: 1.5, seed: 299 }),
    );
    const bars = rows.map((r, i) => {
      const x = barX(i);
      const total = r.edible + r.other;
      const seed = 10 + i * 7;
      const segE = y(0) - y(r.edible);
      const segO = y(r.edible) - y(total);
      const fill = (top, h, opts, s) =>
        h >= 3 ? toPaths(gen.rectangle(x, top, barW, h, { ...ROUGH, ...opts, fill: FILL, stroke: "none", seed: s })) : [];
      return {
        edibleFill: fill(y(r.edible), segE, EDIBLE_FILL, seed),
        otherFill: fill(y(total), segO, OTHER_FILL, seed + 1),
        outline: total
          ? toPaths(gen.rectangle(x, y(total), barW, y(0) - y(total), { ...ROUGH, stroke: STROKE, strokeWidth: 1.3, seed: seed + 2 }))
          : [],
        divider:
          r.edible && r.other
            ? toPaths(gen.line(x, y(r.edible), x + barW, y(r.edible), { ...ROUGH, stroke: STROKE, strokeWidth: 1, seed: seed + 3 }))
            : [],
      };
    });

    // bracket under June–October
    const bx1 = barX(5);
    const bx2 = barX(9) + barW;
    const by = H - PAD.b + 36;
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

    // curved arrow from the note to the top of the August bar
    const augTop = y(rows[7].edible + rows[7].other);
    const tipX = barX(7) + barW + 7;
    const tipY = augTop + 10;
    const noteX = barX(9) + 8;
    const noteY = augTop + 30;
    const startX = noteX - 8;
    const startY = noteY - 6;
    const ctrlX = (startX + tipX) / 2 + 4;
    const ctrlY = tipY - 18;
    const arrowLine = toPaths(
      gen.curve(
        [
          [startX, startY],
          [ctrlX, ctrlY],
          [tipX, tipY],
        ],
        { roughness: 0.8, stroke: STROKE, strokeWidth: 1.5, seed: 402 },
      ),
    );
    const ang = Math.atan2(tipY - ctrlY, tipX - ctrlX);
    const head = [-1, 1].flatMap((s, k) => {
      const a = ang + Math.PI + s * 0.5;
      return toPaths(
        gen.line(tipX, tipY, tipX + 11 * Math.cos(a), tipY + 11 * Math.sin(a), {
          roughness: 0.6,
          stroke: STROKE,
          strokeWidth: 1.5,
          seed: 403 + k,
        }),
      );
    });

    return { grid, baseline, bars, bracket, bracketY: by, bracketMid: mid, arrow: [...arrowLine, ...head], noteX, noteY };
  }, [rows]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section id="months" className="story-section">
      <div className="story-col story-col--blocks">
        <div className={`story-block${phase === 0 ? " is-active" : ""}`}>
          <header className="story-head">
            <h2>Observations by month</h2>
          </header>
          <p>
            Records are concentrated in summer. June to October holds{" "}
            <Mark show={phase === 0}>
              {fmt(peakN)} of the {fmt(records.length)} records ({peakShare}%)
            </Mark>
            .
          </p>
        </div>
        <div className={`story-block${phase === 1 ? " is-active" : ""}`}>
          <p ref={(el) => (stepRefs.current[1] = el)}>
            <Mark show={phase === 1} type="underline" color={C.p400} strokeWidth={2} padding={2}>
              August is the peak with {fmt(august)} records
            </Mark>
            , followed by July with {fmt(july)}. No month outside June to October has more than {fmt(otherMax)}.
          </p>
          <p className="story-hint">(*) Hover a bar for the edible-range and other counts.</p>
        </div>
      </div>

      <div className="story-stage month-stage">
        <div className="month-chart month-chart--sketch chart-fit" style={{ "--ar": W / H, "--fit-reserve": "3.6rem" }}>
          <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Stacked bar chart of records per month">
            <text x={PAD.l - 6} y={28} className="sketch-title">
              Mushroom records per month
            </text>
            <text x={PAD.l - 6} y={50} className="sketch-sub">
              all years, 2010–2026
            </text>

            {sketch.grid.map((g) => (
              <g key={g.t}>
                <RoughPaths paths={g.paths} stroke={GRID} dash="5 7" />
                <text x={PAD.l - 10} y={y(g.t)} textAnchor="end" dy="0.33em" className="axis">
                  {g.t}
                </text>
              </g>
            ))}
            <text x={PAD.l - 10} y={y(0)} textAnchor="end" dy="0.33em" className="axis">
              0
            </text>

            {rows.map((r, i) => {
              const peak = HIGHLIGHT_MONTHS.includes(r.m);
              const lit = phase === 0 || peak; // in phase 1 only June–October stay in full colour
              const x = barX(i);
              const total = r.edible + r.other;
              const colE = lit ? C.p400 : MUTED_EDIBLE;
              const colO = lit ? C.a400 : MUTED_OTHER;
              const ink = lit ? INK : MUTED_INK;
              const b = sketch.bars[i];
              return (
                <g key={r.m}>
                  {/* light wash under the hatching so short bars still read as solid */}
                  <rect x={x} y={y(r.edible)} width={barW} height={y(0) - y(r.edible)} fill={colE} opacity={0.22} />
                  <rect x={x} y={y(total)} width={barW} height={y(r.edible) - y(total)} fill={colO} opacity={0.22} />
                  <RoughPaths paths={b.edibleFill} fill={colE} className="sk" />
                  <RoughPaths paths={b.otherFill} fill={colO} className="sk" />
                  <RoughPaths paths={b.divider} stroke={ink} className="sk" />
                  <RoughPaths paths={b.outline} stroke={ink} className="sk" />
                  <text x={x + barW / 2} y={y(total) - 8} textAnchor="middle" className={lit ? "bar-n" : "bar-n is-muted"}>
                    {total}
                  </text>
                  <text x={x + barW / 2} y={H - PAD.b + 20} textAnchor="middle" className={phase === 1 && peak ? "axis strong" : "axis"}>
                    {MONTH_ABBR[i]}
                  </text>
                </g>
              );
            })}
            <RoughPaths paths={sketch.baseline} stroke={INK} />

            {/* June–October bracket (matches the first paragraph) */}
            <g className="sketch-note-group">
              <RoughPaths paths={sketch.bracket} stroke={INK} />
              <text x={sketch.bracketMid} y={sketch.bracketY + 30} textAnchor="middle" className="sketch-note">
                Jun–Oct: {fmt(peakN)} of {fmt(records.length)} records ({peakShare}%)
              </text>
            </g>

            {/* August peak arrow (appears with the second paragraph) */}
            <g className={`sketch-reveal${phase === 1 ? " on" : ""}`}>
              <RoughPaths paths={sketch.arrow} stroke={C.p400} />
              <text x={sketch.noteX} y={sketch.noteY} className="sketch-note sketch-note--accent">
                the peak!
              </text>
              <text x={sketch.noteX} y={sketch.noteY + 22} className="sketch-note sketch-note--accent">
                {fmt(august)} records in August
              </text>
            </g>

            {/* hover targets: hatching has gaps, so each month gets a full-height transparent column */}
            {rows.map((r, i) => (
              <rect
                key={r.m}
                x={PAD.l + i * bw}
                y={PAD.t}
                width={bw}
                height={y(0) - PAD.t}
                fill="transparent"
                onMouseMove={(e) =>
                  tip.show(
                    e,
                    <>
                      <strong>{MONTH_ABBR[i]}</strong>
                      <div>{r.edible + r.other} records</div>
                      <div>In edible range: {r.edible}</div>
                      <div>Other: {r.other}</div>
                    </>,
                  )
                }
                onMouseLeave={tip.hide}
              />
            ))}
          </svg>
          <div className="legend">
            <span>
              <Swatch color={C.p400} fillOpts={EDIBLE_FILL} seed={501} /> Edible range
            </span>
            <span>
              <Swatch color={C.a400} fillOpts={OTHER_FILL} seed={503} /> Other records
            </span>
            {phase === 1 ? (
              <span className="legend-fade">
                <Swatch color={MUTED_EDIBLE} fillOpts={EDIBLE_FILL} seed={505} />
                <Swatch color={MUTED_OTHER} fillOpts={OTHER_FILL} seed={507} /> Other months
              </span>
            ) : null}
          </div>
        </div>
        {tip.node}
      </div>
    </section>
  );
}
