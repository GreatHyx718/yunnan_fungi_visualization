// Builds src/data/app-data.json and src/data/prefectures.json from data/.
// Run: node scripts/build-data.mjs
import fs from "node:fs";

const read = (p) => fs.readFileSync(p, "utf8");
const jsonl = (p) =>
  read(p)
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l));
const csv = (p, n) =>
  read(p)
    .trim()
    .split("\n")
    .slice(1)
    .map((l) => l.split(",").slice(0, n));

const main = jsonl("data/redlist/yunnan_2010_2026_combined.jsonl");
const edible = new Map(
  jsonl("data/edible/yunnan_edible_2010_2026.jsonl").map((e) => [
    e.gbifID,
    e.edible_status === "edible" ? 1 : 2, // 2 = edible but flagged toxic
  ]),
);

const counties = JSON.parse(read("data/geography/yunnan_counties.geojson"));
const prefs = JSON.parse(read("data/geography/yunnan_prefectures.geojson"));

// Planar ray-casting test (d3 geoContains is winding-sensitive and these files
// are not wound the way d3 expects).
const inRing = (ring, x, y) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const inPolygon = (poly, x, y) =>
  inRing(poly[0], x, y) && !poly.slice(1).some((h) => inRing(h, x, y));
const contains = (f, x, y) => {
  const g = f.geometry;
  const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  return polys.some((p) => inPolygon(p, x, y));
};
const findCounty = (lon, lat) => counties.features.find((f) => contains(f, lon, lat));

const records = main.map((r) => {
  const has = r.decimalLatitude != null && r.decimalLongitude != null;
  const c = has ? findCounty(r.decimalLongitude, r.decimalLatitude) : null;
  return {
    id: r.gbifID,
    m: r.month ?? null,
    y: r.year ?? null,
    lon: has ? +r.decimalLongitude.toFixed(4) : null,
    lat: has ? +r.decimalLatitude.toFixed(4) : null,
    el: r.elevation_dem ?? null,
    ph: r.phylum || null,
    cl: r.class || null,
    or: r.order || null,
    fa: r.family || null,
    ge: r.genus || null,
    sp: r.species || null,
    ed: edible.get(r.gbifID) ?? 0,
    pf: c?.properties.prefecture_adcode ?? null,
    ct: c?.properties.adcode ?? null,
  };
});

const coordN = records.filter((r) => r.lat != null).length;
const placed = records.filter((r) => r.ct != null).length;
console.log("records", records.length, "with coords", coordN, "in county", placed);

const countyList = counties.features.map((f) => ({
  id: f.properties.adcode,
  name: f.properties.name,
  pref: f.properties.prefecture_adcode,
  center: f.properties.center,
}));

const topMonths = [6, 7, 8, 9, 10];
const edibleRecords = records.filter((r) => r.ed);
const allMonthCounts = new Map();
for (const r of edibleRecords) {
  const family = r.fa || "Unidentified";
  allMonthCounts.set(family, (allMonthCounts.get(family) || 0) + 1);
}
const top5 = topMonths.flatMap((month) => {
  const monthRecords = edibleRecords.filter((r) => r.m === month);
  const families = new Map();
  for (const r of monthRecords) {
    const family = r.fa || "Unidentified";
    const item = families.get(family) || { family, records: 0, genera: new Set(), species: new Set(), flagged: 0 };
    item.records++;
    if (r.ge) item.genera.add(r.ge);
    if (r.sp) item.species.add(r.sp);
    if (r.ed === 2) item.flagged++;
    families.set(family, item);
  }
  return [...families.values()]
    .sort((a, b) => b.records - a.records || allMonthCounts.get(b.family) - allMonthCounts.get(a.family) || a.family.localeCompare(b.family))
    .slice(0, 5)
    .map((item, index) => ({
      month,
      rank: index + 1,
      family: item.family,
      records: item.records,
      genusN: item.genera.size,
      speciesN: item.species.size,
      flagged: item.flagged,
      allMonths: allMonthCounts.get(item.family),
      monthTotal: monthRecords.length,
    }));
});

const cdc = {
  annual: csv("data/cdc/part3_yunnan_annual_patients_deaths.csv", 3).map((c) => ({
    year: +c[0],
    patients: +c[1],
    deaths: +c[2],
  })),
  timing: csv("data/cdc/part3_timing_total_vs_toxic.csv", 3).map((c) => ({
    month: +c[0],
    total: +c[1],
    toxic: +c[2],
  })),
  monthly2025: csv("data/cdc/yunnan_2025_monthly_incidents.csv", 2).map((c) => ({
    month: +c[0],
    incidents: +c[1],
  })),
};

// ---------- Yunnan rows of the CDC species tables, 2020–2025 (chapter 8, 改版方案 第 8 章) ----------
// yunnan_rows: every row of the yearly species tables (supplement S1) whose distribution names
// Yunnan. yunnan_species: the 101 species that poisoned someone in Yunnan (no E/U mark), with the
// years and the number of records on the site. Both were checked by hand against cdc/pdfs/.
/** CSV with quoted fields (the distribution and species cells contain commas). */
const table = (p) => {
  const rows = [];
  let row = [];
  let f = "";
  let q = false;
  const t = read(p).replace(/^\uFEFF/, ""); // these files start with a byte-order mark
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"' && t[i + 1] === '"') (f += '"'), i++;
      else if (ch === '"') q = false;
      else f += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") row.push(f), (f = "");
    else if (ch === "\n") row.push(f), rows.push(row), (row = []), (f = "");
    else if (ch !== "\r") f += ch;
  }
  if (f || row.length) row.push(f), rows.push(row);
  const [head, ...body] = rows.filter((r) => r.some((c) => c.trim()));
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
};
// "Russula subnigricans, Cantharellus applanatusE, R. nigrocarpaU" -> names with their marks.
// Marks follow the name without a space (E edible, U unclassified, G/M/P/R other notes, several
// separated by commas: "Macrolepiota proceraE,M,G"); "R." repeats the genus of the name before.
const cellNames = (cell) => {
  let genus = "";
  return cell
    .replace(/may mixed with/g, ",")
    .split(/,\s*|\s+and\s+/)
    .map((t) => t.trim())
    .filter((t) => t && !/^[A-Z]$/.test(t))
    .map((t) => {
      const m = t.match(/^(.*[a-z.)])([A-Z]+)$/);
      let name = m ? m[1] : t;
      const marks = m ? m[2] : "";
      const abbr = name.match(/^([A-Z])\.\s+(.+)$/);
      if (abbr && genus.startsWith(abbr[1])) name = `${genus} ${abbr[2]}`;
      else genus = name.split(" ")[0];
      return { name, marks };
    });
};
const yunnanRows = table("data/cdc/yunnan_rows_2020_2025.csv").map((r) => ({
  year: +r.year,
  deaths: +r.deaths,
  names: cellNames(r.species_cell),
}));
const onSite = new Set(records.map((r) => r.sp).filter(Boolean));
cdc.yunnanSpecies = table("data/cdc/yunnan_species_2020_2025.csv").map((r) => {
  const names = new Set([r.species_gbif_name, ...r.names_in_cdc.split("; ")]);
  const rows = yunnanRows.filter((row) => row.names.some((n) => names.has(n.name) && !/[EU]/.test(n.marks)));
  return {
    sp: r.species_gbif_name,
    years: r.years_with_yunnan_poisoning.split(" ").map(Number),
    rec: +r.records_on_site,
    // named in a table row that reported deaths (the row may cover other provinces too)
    deaths: rows.some((row) => row.deaths > 0),
  };
});
// species on the site that a Yunnan row names with an E (listed as edible) or U (unclassified) mark
cdc.yunnanNamedEdible = yunnanRows.flatMap((row) =>
  row.names
    .filter((n) => onSite.has(n.name) && /[EU]/.test(n.marks))
    .map((n) => ({ sp: n.name, year: row.year, mark: n.marks.includes("E") ? "E" : "U" })),
);

// Chapter 7: what the two references say about each species on the site. Wu 2019 Table 1 lists the
// Chinese macrofungi that are edible, medicinal or poisonous; only its E and P marks were parsed, so
// a listed species with neither is medicinal (M). Zhang 2021 Table 2 lists the species sold in
// Yunnan's wild-mushroom markets: E, P, M, or U (edibility unconfirmed; N, new to China, is not a
// use, so a species with only N counts as U). A species matches by its GBIF name or a two-word GBIF
// synonym; Wu's varieties and forms are left out, so a variety's marks don't pass to its species.
const litMarks = new Map();
const addMarks = (name, marks) => litMarks.set(name, new Set([...(litMarks.get(name) || []), ...marks]));
JSON.parse(read("data/edible/reference_tables/wu2019_table1_parsed.json"))
  .filter((e) => !e.infra)
  .forEach((e) => addMarks(`${e.genus} ${e.epithet}`, e.E || e.P ? [e.E && "E", e.P && "P"].filter(Boolean) : ["M"]));
JSON.parse(read("data/edible/reference_tables/zhang2021_table2_parsed.json")).forEach((e) => {
  const marks = e.status.filter((m) => m !== "N");
  addMarks(e.species, marks.length ? marks : ["U"]);
});
const synonyms = JSON.parse(read("data/edible/reference_tables/gbif_synonyms_by_speciesKey.json"));
const speciesKey = new Map(main.filter((r) => r.species && r.speciesKey).map((r) => [r.species, String(r.speciesKey)]));
const lit = {};
new Set(records.map((r) => r.sp).filter(Boolean)).forEach((sp) => {
  const names = [sp, ...(synonyms[speciesKey.get(sp)] || []).filter((n) => n.trim().split(/\s+/).length === 2)];
  const marks = new Set(names.flatMap((n) => [...(litMarks.get(n.trim()) || [])]));
  if (marks.size) lit[sp] = [..."EPMU"].filter((m) => marks.has(m)).join("");
});
console.log("species with marks in the references", Object.keys(lit).length);
fs.mkdirSync("src/data", { recursive: true });
fs.writeFileSync(
  "src/data/app-data.json",
  JSON.stringify({ records, counties: countyList, top5, cdc, lit }),
);
fs.copyFileSync(
  "data/geography/yunnan_prefectures.geojson",
  "src/data/prefectures.json",
);
// County outlines are needed for the county-level choropleth (step 7).
fs.copyFileSync(
  "data/geography/yunnan_counties.geojson",
  "src/data/counties.json",
);
console.log("written src/data/*");
