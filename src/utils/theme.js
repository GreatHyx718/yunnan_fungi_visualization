import data from "../data/app-data.json";
import prefectures from "../data/prefectures.json";

export const records = data.records;
export const counties = data.counties;
export const top5 = data.top5;
export const cdc = data.cdc;
// species -> marks in Wu 2019 and Zhang 2021 (E edible, P poisonous, M medicinal, U unconfirmed)
export const lit = data.lit;
export { prefectures };

export const C = {
  p50: "#f0f4f1",
  p100: "#d4e0d8",
  p200: "#a8c1b1",
  p400: "#344C3D",
  p600: "#2a3d33",
  a200: "#c1d0b8",
  a400: "#8C9D83",
  a600: "#717e69",
  signal: "#A0826D",
  signalSoft: "#f0ebe6",
  signalDeep: "#6B5444",
  warning: "#C4A058",
  info: "#7D8CA3",
  n100: "#e8e8e8",
  n200: "#dcdcdc",
  n300: "#c8c8c8",
  n500: "#888888",
  text1: "#2c2c2c",
  text2: "#5a5a5a",
  text3: "#8a8a8a",
  map: "#e8e4dc",
  surface: "#ffffff",
};

// Morandi taxonomy palette from the design system (no red/green contrast).
export const M = {
  rose: "#C38D9E",
  sky: "#85B8CB",
  gold: "#D4A76A",
  taupe: "#B8A88A",
  slate: "#7D8CA3",
  mauve: "#A8908E",
  olive: "#9CB380",
  sand: "#C2B280",
};
export const M_LIST = Object.values(M);
// Text colour that keeps contrast on each swatch (design system 02b).
export const DARK_TEXT = new Set([M.gold, M.sand, M.taupe, "#bdbdb6", "#d9d9d4"]);
export const textOn = (bg) => (DARK_TEXT.has(bg) ? C.text1 : "#ffffff");

export const FAMILY_COLOR = {
  Boletaceae: M.gold,
  Amanitaceae: M.rose,
  Suillaceae: M.sky,
  Thelephoraceae: M.taupe,
  Tricholomataceae: M.sand,
  Russulaceae: M.slate,
  Phallaceae: M.mauve,
  Agaricaceae: M.olive,
};
export const OTHER_COLOR = "#bdbdb6";

// ---------- Semantic colours (notebook design system) ----------
// One fixed colour per meaning, used by every chart. Picked near colours sampled from the
// illustrations (fly-agaric red in storyboard 7 ~#e1664c, bolete / ganba ochre ~#d8903d) and
// tuned so the pairs stay apart for red-green colour blindness; each kind also has its own hatch
// pattern (see HATCH in sketch.jsx), so colour is never the only cue.
//   color: fills, hatching, marks      ink: text and outlines (contrast >= 4.5 on the page grey)
export const SEM = {
  edible: { color: "#36614A", ink: "#2B4E3B", label: "Edible" },
  poisonous: { color: "#D9694A", ink: "#A8432B", label: "Poisonous" },
  edibleToxic: { color: "#CF9A3A", ink: "#8A5F16", label: "Edible but reported poisonous" },
  other: { color: "#ABA59A", ink: "#625D54", label: "Other" },
};
export const SEM_KINDS = ["edible", "poisonous", "edibleToxic", "other"];
// pencil ink for hand-drawn outlines, axes and notes
export const INK = "#3d3a35";
// Sequential ramp for amounts (not a kind of mushroom, so it stays apart from the semantic
// colours): straw -> sage -> sky blue -> cobalt. The highest step is the purest colour, so the
// busiest cells stand out. `ink` is each fill darkened to 68% for the pencil outline.
export const SHARE_RAMP = [
  { color: "#ECE4B4", ink: "#a09b7a" },
  { color: "#A9C48C", ink: "#73855f" },
  { color: "#4FAADB", ink: "#367495" },
  { color: "#1E56C2", ink: "#143a84" },
];

export const familyColor = (f) => FAMILY_COLOR[f] || OTHER_COLOR;

export const MONTH_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const PEAK = [6, 7, 8, 9];

export const prefName = new Map(
  prefectures.features.map((f) => [
    f.properties.adcode,
    { en: f.properties.name_en, zh: f.properties.name_zh },
  ]),
);
export const countyName = new Map(counties.map((c) => [c.id, c]));

export const fmt = (n) => n.toLocaleString("en-US");
