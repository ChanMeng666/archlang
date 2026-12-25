/**
 * The plans of the RM9.63 byte law (`wall … load_bearing`), importable without vitest, so the
 * baseline was measured against the `src/` before the word existed by this very list.
 *
 * {@link LOAD_BEARING_INLINE_ROWS} never write the annotation, on the edges it forks from: the word
 * `load_bearing` as the name it has always been (a binding read where the word would stand, a
 * reassignment, a room id, a component), every other wall-head clause in its place, a remodel with a
 * `legend` (the table the annotation adds a row to), the pairwise walls, a mirrored component of
 * walls with a door through one, and the word inside a string.
 *
 * {@link loadBearingLawRows} adds the corpus: each `.arch` file under `examples/` and
 * `test/fixtures/`, and gerontec's three-storey house.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { corpusFiles, REPO_ROOT } from "../helpers/corpus.js";
import type { LawRow } from "../helpers/law-digest.js";

export const LOAD_BEARING_INLINE_ROWS: readonly LawRow[] = [
  {
    name: "inline:load-bearing-words-as-names",
    src: `plan "W" {
  units mm
  paper A3
  let load_bearing = 200
  component load_bearing_bay() {
    room id=bay at (8000,2000) size 2000x2000 label "Bed" uses bedroom
  }
  load_bearing = load_bearing + 50
  notes "wall … load_bearing"
  wall id=s exterior thickness load_bearing height load_bearing * 12 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  wall id=p partition thickness 100 { (5000,0) (5000, load_bearing * 16) }
  room id=load_bearing at (0,0) size 5000x4000 label "load_bearing wall" uses hall
  room id=b at (5000,0) size 3000x4000 label "Store" uses storage
  door id=d at (2500,4000) width 900 wall s
  load_bearing_bay()
  legend
}
`,
  },
  {
    name: "inline:load-bearing-other-head-clauses",
    src: `plan "H" {
  units mm
  wall id=s exterior thickness 300 material concrete scale 2 angle 30 height 3200 status existing retaining left { (0,0) (8000,0) (8000,4000) (0,4000) close }
  wall id=e garden thickness 250 height 1200 status new { (9000,0) (12000,0) }
  wall id=w garden thickness 250 status demolish { (12000,4000) (9000,4000) }
  wall id=c partition thickness 150 material brick { (2000,0) arc (4000,2000) radius 2000 (4000,4000) }
  room id=a at (0,0) size 8000x4000 label "Hall" uses hall
  door id=d at (4000,0) width 1000 wall s
  window id=g at (8000,2000) width 1200 wall s
  legend
}
`,
  },
  {
    name: "inline:load-bearing-remodel-legend-all",
    src: `plan "R" {
  units mm
  scale 1:100
  paper A3 landscape
  style wall { stroke: "#553311" }
  wall id=env exterior thickness 300 { (0,0) (9000,0) (9000,6000) (0,6000) close }
  wall id=spine partition thickness 200 { (4500,0) (4500,6000) }
  wall id=n partition thickness 100 status new { (4500,2500) (9000,2500) }
  wall id=o partition thickness 100 status demolish { (2200,0) (2200,6000) }
  room id=a at (0,0) size 4500x6000 label "Living" uses living
  room id=b at (4500,0) size 4500x2500 label "Bed" uses bedroom
  room id=c at (4500,2500) size 4500x3500 label "Kitchen" uses kitchen
  door id=d1 at (4500,1500) width 900 wall spine
  door id=d2 at (2000,0) width 1000 wall env
  door id=d3 at (7800,2500) width 800 wall n
  furniture bed in b centered
  legend all
  schedule rooms
}
`,
  },
  {
    name: "inline:load-bearing-pairwise-and-derived",
    src: `plan "P" {
  units mm
  room id=a at (0,0) size 5000x4000 label "Hall" uses hall
  room id=b at (5000,0) size 3000x4000 label "Store" uses storage
  wall exterior thickness 200 around [a b]
  wall partition thickness 100 between a and b
  door between a and b at 1500 from start width 900
  legend
}
`,
  },
  {
    name: "inline:load-bearing-mirrored-component-levels",
    src: `plan "M" {
  units mm
  component bay(w) {
    wall id=k exterior thickness 200 { (0,0) (w,0) (w,3000) }
    wall id=j partition thickness 100 status new { (0,3000) (w,3000) }
    door id=d at (w / 2, 0) width 900 wall k
  }
  legend
  level 1 "Ground" {
    place bay(4000) as west at (0,0)
    place bay(4000) as east at (10000,0) mirror x
  }
  level 2 "Upper" {
    place bay(3000) as up at (0,0) rotate 90
    wall id=u partition thickness 120 { (0,5000) (6000,5000) }
  }
}
`,
  },
];

/** Every row of the law, in a fixed order: the corpus, then {@link LOAD_BEARING_INLINE_ROWS}. */
export function loadBearingLawRows(): LawRow[] {
  const files = [
    ...corpusFiles({ dirs: ["examples", "test/fixtures"] }),
    "test/stair-facts-fixtures/haus_winders.arch",
  ];
  return [
    ...files.map((name) => ({ name, src: readFileSync(join(REPO_ROOT, name), "utf8") })),
    ...LOAD_BEARING_INLINE_ROWS,
  ];
}
