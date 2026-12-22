import { useEffect, useRef } from "react";
import rough from "roughjs";
import { annotate } from "rough-notation";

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

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Hand-drawn mark on a piece of running text (rough-notation): highlight, underline, circle, box…
 * Drawn while `show` is true, removed when it turns false.
 */
export function Mark({ show, type = "highlight", color = "rgba(212, 167, 106, 0.45)", strokeWidth, padding, children }) {
  const ref = useRef(null);
  const ann = useRef(null);
  useEffect(() => {
    ann.current = annotate(ref.current, {
      type,
      color,
      strokeWidth,
      padding,
      multiline: true,
      iterations: type === "highlight" ? 1 : 2,
      animate: !reducedMotion(),
      animationDuration: 700,
    });
    return () => ann.current?.remove();
  }, [type, color, strokeWidth, padding]);
  useEffect(() => {
    if (!ann.current) return;
    if (show) ann.current.show();
    else ann.current.hide();
  }, [show, type, color, strokeWidth, padding]);
  return <span ref={ref}>{children}</span>;
}
