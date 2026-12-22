import { scaleLinear } from "d3-scale";
import { line, area } from "d3-shape";
import { useMemo, useRef, useState, useEffect } from "react";
import { C, MONTH_ABBR, cdc, fmt, records } from "../../utils/theme.js";
import { poisonousSpeciesSet } from "../../utils/toxic.js";
import { useTip } from "../../utils/ui.jsx";
import "../../styles/storyLayout.css";

// Colors from design system
const COLORS = {
  deaths: "#4a4a4a",      // --n-700 dark grey
  patients: "#888888",    // --n-500 light grey
  all: "#344C3D",         // --p-400 green
  poisonous: "#C4A058",   // --warning yellow
};
const MONTHS = [6, 7, 8, 9, 10];
const FULL_MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

// Eases a list of { year, patients, deaths } rows towards a new target, so the lines, points and
// axes glide between the yearly and cumulative views. The first render and reduced-motion users
// get the target straight away; at the end of the motion the value is exactly the target.
function useTweenedRows(target, ms = 800) {
  const [rows, setRows] = useState(target);
  const current = useRef(target);
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      current.current = target;
      setRows(target);
      return undefined;
    }
    const from = current.current;
    const start = performance.now();
    let raf = 0;
    const step = (now) => {
      const t = Math.min(1, (now - start) / ms);
      const e = easeInOut(t);
      const next = t >= 1
        ? target
        : target.map((d, i) => ({
          ...d,
          patients: from[i].patients + (d.patients - from[i].patients) * e,
          deaths: from[i].deaths + (d.deaths - from[i].deaths) * e,
        }));
      current.current = next;
      setRows(next);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return rows;
}

// Annual trends line chart component with scroll interaction
function AnnualTrendsChart({ isCumulative, tip, reveal = false }) {
  const data = useMemo(() => {
    const years = [2020, 2021, 2022, 2023, 2024, 2025];
    const result = years.map(y => {
      const cdcRow = cdc.annual.find(d => d.year === y) || { patients: 0, deaths: 0 };
      return {
        year: y,
        patients: cdcRow.patients,
        deaths: cdcRow.deaths
      };
    });
    return result;
  }, []);

  // Calculate cumulative data
  const cumulativeData = useMemo(() => {
    const cumulative = [];
    let cumPatients = 0;
    let cumDeaths = 0;
    
    data.forEach(d => {
      cumPatients += d.patients;
      cumDeaths += d.deaths;
      
      cumulative.push({
        year: d.year,
        patients: cumPatients,
        deaths: cumDeaths
      });
    });
    
    return cumulative;
  }, [data]);

  const currentData = useTweenedRows(isCumulative ? cumulativeData : data);

  const w = 720;
  const h = 460;
  const margin = { top: 30, right: 70, bottom: 80, left: 70 };
  const chartW = w - margin.left - margin.right;
  const chartH = h - margin.top - margin.bottom;

  const xScale = scaleLinear()
    .domain([2020, 2025])
    .range([0, chartW]);

  // Left Y axis for patients - use a tighter domain to spread out the line
  const yScalePatients = scaleLinear()
    .domain([0, Math.max(...currentData.map(d => d.patients)) * 1.1])
    .range([chartH, 0]);

  // Right Y axis for deaths - use a much larger multiplier to spread out the line
  const yScaleDeaths = scaleLinear()
    .domain([0, Math.max(...currentData.map(d => d.deaths)) * 1.3])
    .range([chartH, 0]);

  const lineGenPatients = line()
    .x(d => xScale(d.year))
    .y(d => yScalePatients(d.patients));

  const lineGenDeaths = line()
    .x(d => xScale(d.year))
    .y(d => yScaleDeaths(d.deaths));

  const areaGenPatients = area()
    .x(d => xScale(d.year))
    .y0(chartH)
    .y1(d => yScalePatients(d.patients));

  const areaGenDeaths = area()
    .x(d => xScale(d.year))
    .y0(chartH)
    .y1(d => yScaleDeaths(d.deaths));

  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ display: "block", width: "100%", height: "auto" }}>
      <g transform={`translate(${margin.left},${margin.top})`}>
        {/* Grid lines */}
        {[0, 0.25, 0.5, 0.75, 1].map(t => (
          <line
            key={t}
            x1={0}
            y1={chartH * t}
            x2={chartW}
            y2={chartH * t}
            stroke="#e0e0e0"
            strokeWidth={1}
          />
        ))}

        {/* X axis */}
        <line x1={0} y1={chartH} x2={chartW} y2={chartH} stroke="#333" strokeWidth={2} />
        {data.map(d => (
          <g key={d.year} transform={`translate(${xScale(d.year)},${chartH})`}>
            <line y2={6} stroke="#333" strokeWidth={2} />
            <text y={24} textAnchor="middle" fill="#333" fontSize={14} fontWeight={600}>{d.year}</text>
          </g>
        ))}

        {/* Left Y axis (Patients) */}
        <line x1={0} y1={0} x2={0} y2={chartH} stroke="#333" strokeWidth={2} />
        {yScalePatients.ticks(5).map(t => (
          <g key={t}>
            <text x={-12} y={yScalePatients(t)} dy="0.35em" textAnchor="end" fontSize={12} fill="#666">
              {t}
            </text>
          </g>
        ))}
        <text
          transform={`translate(-55,${chartH / 2}) rotate(-90)`}
          textAnchor="middle"
          fill={COLORS.patients}
          fontSize={13}
          fontWeight={600}
        >
          {isCumulative ? "Cumulative Patients" : "Poisoning Patients"}
        </text>

        {/* Right Y axis (Deaths) */}
        <line x1={chartW} y1={0} x2={chartW} y2={chartH} stroke="#333" strokeWidth={2} />
        {yScaleDeaths.ticks(5).map(t => (
          <g key={t}>
            <text x={chartW + 12} y={yScaleDeaths(t)} dy="0.35em" textAnchor="start" fontSize={12} fill="#666">
              {t}
            </text>
          </g>
        ))}
        <text
          transform={`translate(${chartW + 55},${chartH / 2}) rotate(90)`}
          textAnchor="middle"
          fill={COLORS.deaths}
          fontSize={13}
          fontWeight={600}
        >
          {isCumulative ? "Cumulative Deaths" : "Deaths"}
        </text>

        {/* When coming back from the GBIF chart, areas, lines and points are uncovered from left to right */}
        {reveal && (
          <clipPath id="poison-reveal">
            <rect className="reveal-rect" x={-14} y={-14} width={chartW + 28} height={chartH + 28} />
          </clipPath>
        )}
        <g clipPath={reveal ? "url(#poison-reveal)" : undefined}>
        {/* Area fills: always drawn, faded in for the cumulative view and out for the yearly one */}
        <path
          d={areaGenPatients(currentData)}
          fill={COLORS.patients}
          fillOpacity={isCumulative ? 0.2 : 0}
          style={{ transition: "fill-opacity 0.8s ease" }}
        />
        <path
          d={areaGenDeaths(currentData)}
          fill={COLORS.deaths}
          fillOpacity={isCumulative ? 0.2 : 0}
          style={{ transition: "fill-opacity 0.8s ease" }}
        />

        {/* Lines */}
        <path
          d={lineGenPatients(currentData)}
          fill="none"
          stroke={COLORS.patients}
          strokeWidth={3}
        />
        <path
          d={lineGenDeaths(currentData)}
          fill="none"
          stroke={COLORS.deaths}
          strokeWidth={3}
          strokeDasharray="6,4"
        />

        {/* Data points with tooltips */}
        {currentData.map(d => (
          <g key={`pts-${d.year}`}>
            <circle 
              cx={xScale(d.year)} 
              cy={yScalePatients(d.patients)} 
              r={6}
              fill="transparent"
              style={{ cursor: 'pointer' }}
              onMouseMove={(e) => tip.show(e, 
                <>
                  <strong>{d.year}</strong>
                  <div>Poisoning Patients: {d.patients}</div>
                </>
              )}
              onMouseLeave={tip.hide}
            />
            <circle cx={xScale(d.year)} cy={yScalePatients(d.patients)} r={4} fill={COLORS.patients} stroke="#fff" strokeWidth={2} pointerEvents="none" />
            
            <circle 
              cx={xScale(d.year)} 
              cy={yScaleDeaths(d.deaths)} 
              r={6}
              fill="transparent"
              style={{ cursor: 'pointer' }}
              onMouseMove={(e) => tip.show(e, 
                <>
                  <strong>{d.year}</strong>
                  <div>Deaths: {d.deaths}</div>
                </>
              )}
              onMouseLeave={tip.hide}
            />
            <circle cx={xScale(d.year)} cy={yScaleDeaths(d.deaths)} r={4} fill={COLORS.deaths} stroke="#fff" strokeWidth={2} pointerEvents="none" />
          </g>
        ))}

        </g>

        {/* Legend below chart on the right side */}
        <g transform={`translate(${chartW - 200},${chartH + 46})`}>
          <g transform="translate(0,0)">
            <line x1={0} y1={0} x2={30} y2={0} stroke={COLORS.patients} strokeWidth={2.5} />
            <circle cx={15} cy={0} r={3.5} fill={COLORS.patients} stroke="#fff" strokeWidth={1.5} />
            <text x={36} y={4} fontSize={12} fill="#333">Poisoning Patients</text>
          </g>
          <g transform="translate(0,20)">
            <line x1={0} y1={0} x2={30} y2={0} stroke={COLORS.deaths} strokeWidth={2.5} strokeDasharray="6,4" />
            <circle cx={15} cy={0} r={3.5} fill={COLORS.deaths} stroke="#fff" strokeWidth={1.5} />
            <text x={36} y={4} fontSize={12} fill="#333">Deaths</text>
          </g>
        </g>
      </g>
    </svg>
  );
}

// Jun–Oct records of all years: every record vs records of poisonous species (shared axis)
function MonthlyCompareChart({ tip, rows }) {
  const w = 720, h = 460;
  const margin = { top: 30, right: 40, bottom: 90, left: 70 };
  const chartW = w - margin.left - margin.right;
  const chartH = h - margin.top - margin.bottom;
  const max = Math.max(...rows.map((d) => d.total)) * 1.12;
  const x = scaleLinear().domain([6, 10]).range([40, chartW - 40]);
  const y = scaleLinear().domain([0, max]).range([chartH, 0]);
  const lineAll = line().x((d) => x(d.m)).y((d) => y(d.total));
  const linePoison = line().x((d) => x(d.m)).y((d) => y(d.poison));

  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ display: "block", width: "100%", height: "auto" }}>
      <g transform={`translate(${margin.left},${margin.top})`}>
        {y.ticks(5).map((t) => (
          <g key={t}>
            <line x1={0} x2={chartW} y1={y(t)} y2={y(t)} stroke="#e0e0e0" />
            <text x={-12} y={y(t)} dy="0.35em" textAnchor="end" fontSize={12} fill="#666">{t}</text>
          </g>
        ))}
        <line x1={0} y1={chartH} x2={chartW} y2={chartH} stroke="#333" strokeWidth={2} />
        <line x1={0} y1={0} x2={0} y2={chartH} stroke="#333" strokeWidth={2} />
        <text transform={`translate(-55,${chartH / 2}) rotate(-90)`} textAnchor="middle" fill="#333" fontSize={13} fontWeight={600}>
          Records, all years
        </text>
        {rows.map((d) => (
          <g key={d.m} transform={`translate(${x(d.m)},${chartH})`}>
            <line y2={6} stroke="#333" strokeWidth={2} />
            <text y={24} textAnchor="middle" fontSize={14} fontWeight={600} fill="#333">{MONTH_ABBR[d.m - 1]}</text>
          </g>
        ))}

        <path className="draw-line" pathLength={1} d={lineAll(rows)} fill="none" stroke={COLORS.all} strokeWidth={3} />
        <path className="draw-line draw-line--late" pathLength={1} d={linePoison(rows)} fill="none" stroke={COLORS.poisonous} strokeWidth={3} />

        {rows.map((d) => {
          const tipBody = (
            <>
              <strong>{MONTH_ABBR[d.m - 1]}</strong>
              <div>All records: {fmt(d.total)}</div>
              <div>Poisonous species: {fmt(d.poison)} ({d.total ? Math.round((d.poison / d.total) * 100) : 0}%)</div>
            </>
          );
          return (
            <g key={d.m} className="fade-late">
              <circle cx={x(d.m)} cy={y(d.total)} r={4} fill={COLORS.all} stroke="#fff" strokeWidth={2} pointerEvents="none" />
              <circle cx={x(d.m)} cy={y(d.poison)} r={4} fill={COLORS.poisonous} stroke="#fff" strokeWidth={2} pointerEvents="none" />
              <text x={x(d.m)} y={y(d.total) - 12} textAnchor="middle" fontSize={12} fill="#333">{d.total}</text>
              <text x={x(d.m)} y={y(d.poison) - 12} textAnchor="middle" fontSize={12} fill="#333">{d.poison}</text>
              <circle cx={x(d.m)} cy={y(d.total)} r={9} fill="transparent" style={{ cursor: "pointer" }} onMouseMove={(e) => tip.show(e, tipBody)} onMouseLeave={tip.hide} />
              <circle cx={x(d.m)} cy={y(d.poison)} r={9} fill="transparent" style={{ cursor: "pointer" }} onMouseMove={(e) => tip.show(e, tipBody)} onMouseLeave={tip.hide} />
            </g>
          );
        })}

        <g transform={`translate(${chartW - 200},${chartH + 52})`}>
          <g>
            <line x1={0} x2={30} y1={0} y2={0} stroke={COLORS.all} strokeWidth={2.5} />
            <circle cx={15} cy={0} r={3.5} fill={COLORS.all} stroke="#fff" strokeWidth={1.5} />
            <text x={36} y={4} fontSize={12} fill="#333">All records</text>
          </g>
          <g transform="translate(0,24)">
            <line x1={0} x2={30} y1={0} y2={0} stroke={COLORS.poisonous} strokeWidth={2.5} />
            <circle cx={15} cy={0} r={3.5} fill={COLORS.poisonous} stroke="#fff" strokeWidth={1.5} />
            <text x={36} y={4} fontSize={12} fill="#333">Poisonous species</text>
          </g>
        </g>
      </g>
    </svg>
  );
}

export default function Poison() {
  const tip = useTip();
  const monthRows = useMemo(() => {
    const set = poisonousSpeciesSet(records);
    return MONTHS.map((m) => {
      const rs = records.filter((r) => r.m === m);
      return { m, total: rs.length, poison: rs.filter((r) => r.sp && set.has(r.sp)).length };
    });
  }, []);
  const monthTotal = monthRows.reduce((a, d) => a + d.total, 0);
  const monthPoison = monthRows.reduce((a, d) => a + d.poison, 0);
  const peakRow = monthRows.reduce((a, d) => (d.poison > a.poison ? d : a));
  const years = cdc.annual.filter((d) => d.year >= 2020 && d.year <= 2025);
  const totalPatients = years.reduce((a, d) => a + d.patients, 0);
  const totalDeaths = years.reduce((a, d) => a + d.deaths, 0);
  const worst = years.reduce((a, d) => (d.patients > a.patients ? d : a));
  const zero = years.find((d) => d.deaths === 0) || years[years.length - 1];
  const minPatients = Math.min(...years.map((d) => d.patients));
  const stepRefs = useRef([]);
  const [activeIndex, setActiveIndex] = useState(0);
  // true once the GBIF chart has been shown, so that returning to the CDC charts plays the reveal
  const seenGbif = useRef(false);
  if (activeIndex === 2) seenGbif.current = true;

  useEffect(() => {
    const handleScroll = () => {
      const windowHeight = window.innerHeight;
      const scrollY = window.scrollY;

      let newIndex = 0;
      stepRefs.current.forEach((ref, i) => {
        if (!ref) return;
        const rect = ref.getBoundingClientRect();
        const top = rect.top + scrollY;
        if (scrollY + windowHeight * 0.5 >= top) {
          newIndex = i;
        }
      });

      setActiveIndex(newIndex);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <section id="poisoning" className="story-section">
      <div className="story-col story-col--blocks">
        <div
          ref={(el) => (stepRefs.current[0] = el)}
          className={`story-block${activeIndex === 0 ? " is-active" : ""}`}
        >
          <header className="story-head">
            <h2>Poisoning cases</h2>
          </header>
          <p>
            China CDC reported {fmt(totalPatients)} mushroom-poisoning patients and {totalDeaths} deaths in Yunnan from 2020 to 2025.{" "}
            {worst.year} was the worst year, with {worst.patients} patients and {worst.deaths} deaths, and {zero.year} had {zero.patients} patients and no deaths.
          </p>
          <p className="story-hint">(*) Scroll to move from yearly counts to cumulative totals and then to the GBIF records.</p>
        </div>

        <div
          ref={(el) => (stepRefs.current[1] = el)}
          className={`story-block${activeIndex === 1 ? " is-active" : ""}`}
        >
          <p>
            Over the six years the totals reach {fmt(totalPatients)} patients and {totalDeaths} deaths, a case fatality of {((totalDeaths / totalPatients) * 100).toFixed(1)}%.
            Every year adds {minPatients} or more patients, so the cumulative curve keeps rising.
          </p>
        </div>

        <div
          ref={(el) => (stepRefs.current[2] = el)}
          className={`story-block${activeIndex === 2 ? " is-active" : ""}`}
        >
          <p>
            From June to October, {fmt(monthTotal)} GBIF records were made across all years, and {fmt(monthPoison)} of them ({Math.round((monthPoison / monthTotal) * 100)}%) belong to
            Poisonous or Edible-Poisonous species. Poisonous records peak in {FULL_MONTH[peakRow.m - 1]}, with {peakRow.poison}.
          </p>
        </div>
      </div>

      <div className="story-stage">
        <div className="month-stage" style={{ height: '100%' }}>
          <div className="month-chart chart-fit" style={{ "--ar": 720 / 460, "--fit-reserve": "0.5rem" }}>
            {/* the key makes the chart fade in again when switching between the CDC charts and the GBIF chart */}
            {activeIndex === 2 ? (
              <div key="gbif" className="chart-swap">
                <MonthlyCompareChart tip={tip} rows={monthRows} />
              </div>
            ) : (
              <div key="cdc" className="chart-swap">
                <AnnualTrendsChart isCumulative={activeIndex === 1} tip={tip} reveal={seenGbif.current} />
              </div>
            )}
          </div>
        </div>
        {tip.node}
      </div>
    </section>
  );
}
