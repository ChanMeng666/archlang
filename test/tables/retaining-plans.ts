/**
 * The plans of the BW15.4 byte law (`wall … retaining left|right`), importable without vitest, so the
 * baseline was measured against the `src/` before the clause existed by this very list.
 *
 * {@link RETAINING_INLINE_ROWS} never write the clause, on the edges it forks from: the word
 * `retaining` as the name it has always been (a binding read as a wall's thickness and height, a
 * reassignment, a room id, a component), every other wall-head clause in its place (`height`,
 * `status`), the pairwise walls it is refused on, a mirrored component of walls, and the clause's
 * own text inside a string, which the lexer keeps whole.
 *
 * {@link retainingLawRows} adds the corpus and every inline plan of `test/tables/*.ts`, found by
 * walking each table module's exports for `plan "…"` sources, so a table's plan is pinned without
 * being retyped here.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { corpusFiles, REPO_ROOT } from "../helpers/corpus.js";
import type { LawRow } from "../helpers/law-digest.js";
import * as rectilinearLaw from "../helpers/rectilinear-rooms-law.js";
import * as arcOpenings from "./arc-openings-plans.js";
import * as cornerWindow from "./corner-window-plans.js";
import * as datumGround from "./datum-ground-plans.js";
import * as floorMaterials from "./floor-materials-plans.js";
import * as furnitureRelations from "./furniture-relations-plans.js";
import * as gaps from "./gaps-plans.js";
import * as openCrossing from "./open-crossing-plans.js";
import * as openingsBetween from "./openings-between-plans.js";
import * as rectilinearRooms from "./rectilinear-rooms-plans.js";
import * as segmentSelect from "./segment-select-plans.js";
import * as settingRepeated from "./setting-repeated-plans.js";
import * as sharedGrid from "./shared-grid-plans.js";
import * as sheetText from "./sheet-text-plans.js";
import * as siteDatum from "./site-datum-plans.js";
import * as siteStreet from "./site-street-optional-plans.js";
import * as slabClear from "./slab-clear-plans.js";
import * as swingBuilding from "./swing-building-plans.js";
import * as voidRail from "./void-rail-plans.js";
import * as wallBetweenAround from "./wall-between-around-plans.js";
import * as wallsFromRooms from "./walls-from-rooms-plans.js";
import * as windowKinds from "./window-kinds-plans.js";

const ROOMS = `  room id=a at (0,0) size 5000x4000 label "Hall" uses hall
  room id=b at (5000,0) size 3000x4000 label "Store" uses storage`;

export const RETAINING_INLINE_ROWS: readonly LawRow[] = [
  {
    // `retaining` as a binding (read where the clause would stand: a thickness, a height and a
    // point), a reassignment, a room id and a component; the clause's text in a label and a note.
    name: "inline:retaining-words-as-names",
    src: `plan "W" {
  units mm
  paper A3
  let retaining = 200
  component retaining_bay() {
    room id=bay at (8000,2000) size 2000x2000 label "Bed" uses bedroom
  }
  retaining = retaining + 50
  notes "wall … retaining right"
  wall id=s exterior thickness retaining height retaining * 12 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  wall id=p partition thickness 100 { (5000,0) (5000, retaining * 16) }
  room id=retaining at (0,0) size 5000x4000 label "retaining left" uses hall
  room id=b at (5000,0) size 3000x4000 label "Store" uses storage
  door id=d at (2500,4000) width 900 wall s
  retaining_bay()
}
`,
  },
  {
    // Every other wall-head clause, in the order the clause would join them: `material`, `height`
    // and `status`, on a ring and on an open run drawn each way.
    name: "inline:retaining-other-head-clauses",
    src: `plan "H" {
  units mm
  wall id=s exterior thickness 300 material concrete height 3200 status existing { (0,0) (8000,0) (8000,4000) (0,4000) close }
  wall id=n garden thickness 250 status new { (0,6000) (8000,6000) }
  wall id=m garden thickness 250 status demolish { (8000,7000) (0,7000) }
  wall id=p partition thickness 100 height 2700 { (5000,0) (5000,4000) }
${ROOMS}
  door id=d at (2500,4000) width 900 wall s
}
`,
  },
  {
    // The pairwise walls the clause is refused on (their direction comes from a rule), with a status.
    name: "inline:retaining-pairwise-walls",
    src: `plan "P" {
  units mm
${ROOMS}
  wall id=e exterior thickness 200 status new around [a b]
  wall id=x partition thickness 100 between a and b
  door id=d on x at 50% width 800
}
`,
  },
  {
    // A component of walls placed plain, turned and mirrored: the frames a side would flip under.
    name: "inline:retaining-mirrored-component",
    src: `plan "M" {
  units mm
  component shed() {
    wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
    wall id=f garden thickness 150 { (0,4000) (4000,4000) }
    room id=r at (0,0) size 4000x3000 label "Shed" uses storage
  }
  place shed() as east at (0,0)
  place shed() as west at (10000,0) mirror x
  place shed() as north at (0,10000) rotate 90 mirror y
}
`,
  },
];

/** Every `plan "…"` source a table module exports, at any depth of its arrays and records. */
function plansIn(file: string, mod: Record<string, unknown>): LawRow[] {
  const out: LawRow[] = [];
  const walk = (v: unknown, path: string, depth: number): void => {
    if (typeof v === "string") {
      if (v.trimStart().startsWith('plan "')) out.push({ name: `table:${file}#${path}`, src: v });
      return;
    }
    if (depth > 4 || v === null || typeof v !== "object") return;
    const row = v as Partial<LawRow>;
    if (typeof row.name === "string" && typeof row.src === "string") {
      if (row.src.trimStart().startsWith('plan "')) out.push({ name: `table:${file}#${path}`, src: row.src });
      return;
    }
    if (Array.isArray(v)) {
      v.forEach((x, i) => {
        // A law row names itself; any other entry is named by its index.
        const named = x !== null && typeof x === "object" && typeof (x as LawRow).name === "string";
        walk(x, named ? `${path}[${(x as LawRow).name}]` : `${path}[${i}]`, depth + 1);
      });
      return;
    }
    for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`, depth + 1);
  };
  for (const [name, value] of Object.entries(mod).sort(([a], [b]) => a.localeCompare(b))) walk(value, name, 0);
  return out;
}

/** The table modules whose plans the law pins, by file. A table holding no whole plan (CLI cases,
 *  statement fragments, the block-stair builders, the equivariance models built in a vitest suite) is
 *  not listed. */
const TABLES: Array<[string, Record<string, unknown>]> = [
  ["helpers/rectilinear-rooms-law", rectilinearLaw],
  ["arc-openings-plans", arcOpenings],
  ["corner-window-plans", cornerWindow],
  ["datum-ground-plans", datumGround],
  ["floor-materials-plans", floorMaterials],
  ["furniture-relations-plans", furnitureRelations],
  ["gaps-plans", gaps],
  ["open-crossing-plans", openCrossing],
  ["openings-between-plans", openingsBetween],
  ["rectilinear-rooms-plans", rectilinearRooms],
  ["segment-select-plans", segmentSelect],
  ["setting-repeated-plans", settingRepeated],
  ["shared-grid-plans", sharedGrid],
  ["sheet-text-plans", sheetText],
  ["site-datum-plans", siteDatum],
  ["site-street-optional-plans", siteStreet],
  ["slab-clear-plans", slabClear],
  ["swing-building-plans", swingBuilding],
  ["void-rail-plans", voidRail],
  ["wall-between-around-plans", wallBetweenAround],
  ["walls-from-rooms-plans", wallsFromRooms],
  ["window-kinds-plans", windowKinds],
];

/**
 * Every row of the law, in a fixed order: each `.arch` file under `examples/` and `test/fixtures/`
 * (recursively, `lib` modules included), gerontec's three-storey house, {@link RETAINING_INLINE_ROWS},
 * then every table plan, each source once (the first name it is found under).
 */
export function retainingLawRows(): LawRow[] {
  const files = [
    ...corpusFiles({ dirs: ["examples", "test/fixtures"] }),
    "test/stair-facts-fixtures/haus_winders.arch",
  ];
  const rows: LawRow[] = [
    ...files.map((name) => ({ name, src: readFileSync(join(REPO_ROOT, name), "utf8") })),
    ...RETAINING_INLINE_ROWS,
    ...TABLES.flatMap(([file, mod]) => plansIn(file, mod)),
  ];
  const seen = new Set<string>();
  return rows.filter((r) => {
    if (seen.has(r.src)) return false;
    seen.add(r.src);
    return true;
  });
}
