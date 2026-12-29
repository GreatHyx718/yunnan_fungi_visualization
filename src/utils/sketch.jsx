import { useEffect, useMemo, useRef } from "react";
import rough from "roughjs";
import { annotate } from "rough-notation";
import { INK, SEM, SEM_KINDS } from "./theme.js";

// Hand-drawn ("field notebook") helpers shared by the sketch-style charts.
//
// Shapes are generated once with rough.js and rendered as plain React <path>s, so React keeps
// control of the SVG and colours can change (and transition in CSS) without re-generating the
// shape. Every shape needs a fixed `seed`, otherwise the lines would wobble on each render.

export const gen = rough.generator();

// Placeholder colours: rough.js writes options.fill / options.stroke into the output paths; we
// swap them for the real colours at render time.
export const FILL = "__fill";
export const STROKE = "__stroke";

/** rough.js drawable -> array of { d, role: "fill" | "stroke", strokeWidth }. */
export function toPaths(drawable) {
  return gen
    .toPaths(drawable)
    .filter((p) => p.stroke !== "none" || (p.fill && p.fill !== "none"))
    .map((p) => ({
      d: p.d,
      strokeWidth: p.strokeWidth,
      // hachure / cross-hatch fills come out as stroked lines in the fill colour
      role: p.stroke === FILL || p.fill === FILL ? "fill" : "stroke",
      solid: p.fill === FILL,
    }));
}

/** Renders paths from toPaths() with the given colours. */
export function RoughPaths({ paths, fill, stroke, className, dash }) {
  return paths.map((p, i) => {
    const color = p.role === "fill" ? fill : stroke;
    return (
      <path
        key={i}
        d={p.d}
        className={className}
        fill={p.solid ? color : "none"}
        stroke={p.solid ? "none" : color}
        strokeWidth={p.strokeWidth}
        // toPaths() drops rough.js's strokeLineDash, so dashes are passed here
        strokeDasharray={dash}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  });
}

// ---------- Semantic hatching ----------
// Each semantic kind (theme.js SEM) has its own fill pattern, so the four kinds stay apart in
// greyscale and for colour-blind readers:
//   edible: single diagonal hatch      poisonous: cross-hatch
//   edibleToxic: zigzag                other: sparse dashed hatch
export const HATCH = {
  edible: { fillStyle: "hachure", hachureAngle: -41, hachureGap: 4.4, fillWeight: 1.1 },
  poisonous: { fillStyle: "cross-hatch", hachureAngle: -41, hachureGap: 4.6, fillWeight: 0.9 },
  edibleToxic: { fillStyle: "zigzag", hachureAngle: -41, hachureGap: 5.2, fillWeight: 1 },
  other: { fillStyle: "dashed", hachureAngle: 41, hachureGap: 5.6, fillWeight: 1, dashOffset: 4, dashGap: 3 },
};
// default hand-drawn feel for shapes: a slight wobble, corners kept in place
export const ROUGH = { roughness: 0.9, bowing: 0.6, preserveVertices: true };

/** Hatch fill + outline paths for a rectangle. Short shapes (< 3px) get no hatch, only the wash. */
export function hatchedRectPaths(x, y, w, h, kind, seed, { outline = true, hatch = HATCH[kind] } = {}) {
  return {
    fill: h >= 3 && w >= 3 ? toPaths(gen.rectangle(x, y, w, h, { ...ROUGH, ...hatch, fill: FILL, stroke: "none", seed })) : [],
    outline: outline && h > 0 && w > 0 ? toPaths(gen.rectangle(x, y, w, h, { ...ROUGH, stroke: STROKE, strokeWidth: 1.2, seed: seed + 1 })) : [],
  };
}

/**
 * Rectangle in the notebook style: a light wash of the kind's colour, its hatch pattern and a
 * pencil outline. `color` / `ink` override the semantic colours (e.g. greys for muted bars).
 */
export function HatchedRect({ x, y, w, h, kind = "other", seed = 1, color, ink = INK, wash = 0.22, outline = true, className }) {
  const paths = useMemo(() => hatchedRectPaths(x, y, w, h, kind, seed, { outline }), [x, y, w, h, kind, seed, outline]);
  const c = color || SEM[kind].color;
  return (
    <g className={className}>
      {wash ? <rect x={x} y={y} width={Math.max(0, w)} height={Math.max(0, h)} fill={c} opacity={wash} /> : null}
      <RoughPaths paths={paths.fill} fill={c} className="sk" />
      <RoughPaths paths={paths.outline} stroke={ink} className="sk" />
    </g>
  );
}

/** Small legend swatch for a semantic kind. */
export function SemSwatch({ kind, color, seed = 500, size = [22, 16] }) {
  const [w, h] = size;
  return (
    <svg className="sketch-swatch" viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-hidden="true">
      <HatchedRect x={1.5} y={1.5} w={w - 3} h={h - 3} kind={kind} color={color} seed={seed} />
    </svg>
  );
}

/** Legend row: one hand-drawn swatch per kind. `labels` overrides the default SEM labels. */
export function SemLegend({ kinds = SEM_KINDS, labels = {}, className = "" }) {
  return (
    <div className={`sem-legend ${className}`}>
      {kinds.map((k, i) => (
        <span key={k}>
          <SemSwatch kind={k} seed={510 + i * 3} /> {labels[k] || SEM[k].label}
        </span>
      ))}
    </div>
  );
}

/**
 * Hand-drawn arrow from `from` to `to` ([x, y] each), slightly bent. `bend` is the sideways
 * offset of the curve as a share of its length (negative bends the other way).
 */
export function roughArrowPaths(from, to, { bend = 0.18, seed = 1, head = 10, strokeWidth = 1.4 } = {}) {
  const [x1, y1] = from;
  const [x2, y2] = to;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const cx = (x1 + x2) / 2 - (dy / len) * len * bend;
  const cy = (y1 + y2) / 2 + (dx / len) * len * bend;
  const opts = { roughness: 0.7, bowing: 0.5, stroke: STROKE, strokeWidth };
  const line = toPaths(gen.curve([[x1, y1], [cx, cy], [x2, y2]], { ...opts, seed }));
  const ang = Math.atan2(y2 - cy, x2 - cx);
  const heads = [-1, 1].flatMap((s, k) => {
    const a = ang + Math.PI + s * 0.5;
    return toPaths(gen.line(x2, y2, x2 + head * Math.cos(a), y2 + head * Math.sin(a), { ...opts, roughness: 0.5, seed: seed + 1 + k }));
  });
  return [...line, ...heads];
}

export const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Hand-drawn mark on a piece of running text (rough-notation): highlight, underline, circle, box…
 * Drawn while `show` is true, removed when it turns false.
 */
export function Mark({ show, type = "highlight", color = "rgba(212, 167, 106, 0.45)", strokeWidth, padding, children }) {
  const ref = useRef(null);
  const ann = useRef(null);
  const showRef = useRef(show);
  showRef.current = show;
  useEffect(() => {
    const el = ref.current;
    const make = (animate) =>
      annotate(el, {
        type,
        color,
        strokeWidth,
        padding,
        multiline: true,
        iterations: type === "highlight" ? 1 : 2,
        animate: animate && !reducedMotion(),
        animationDuration: 700,
      });
    ann.current = make(true);
    // rough-notation keeps the line boxes it measured and only re-measures on window resize, so a
    // mark drawn before the web fonts arrive (or before the paragraph re-wraps) sits on the old
    // lines. Redraw it, without the animation, when the fonts load or the paragraph changes size.
    let raf = 0;
    const redraw = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        ann.current?.remove();
        ann.current = make(false);
        if (showRef.current) ann.current.show();
      });
    };
    let alive = true;
    if (document.fonts && document.fonts.status !== "loaded") document.fonts.ready.then(() => alive && redraw());
    const block = el.parentElement?.closest("p, li, div") || el.parentElement;
    let size = null;
    const ro = new ResizeObserver(([e]) => {
      const next = `${e.contentRect.width}x${e.contentRect.height}`;
      if (size !== null && next !== size) redraw();
      size = next;
    });
    if (block) ro.observe(block);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      ann.current?.remove();
    };
  }, [type, color, strokeWidth, padding]);
  useEffect(() => {
    if (!ann.current) return;
    if (show) ann.current.show();
    else ann.current.hide();
  }, [show, type, color, strokeWidth, padding]);
  return <span ref={ref} className="sk-mark">{children}</span>;
}
