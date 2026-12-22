/**
 * The plans of the BW15.1 byte law (`site { … datum <mm> "<system>" }`), importable without vitest,
 * so the baseline was measured against the `src/` before the field existed by this very list.
 *
 * {@link SITE_DATUM_INLINE_ROWS} never write the field, on the edges it forks from: the word `datum`
 * as the name it has always been (a binding, a reassignment, a room id, a component), the
 * `datum level <n>` statement beside a `site` with every other field, a site with no `street`, and
 * the clause's own text inside a string (a room label and a note), which the lexer keeps whole.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { corpusFiles, REPO_ROOT } from "../helpers/corpus.js";
import type { LawRow } from "../helpers/rectilinear-rooms-law.js";
import { DATUM_GROUND_INLINE_ROWS } from "./datum-ground-plans.js";
import { SITE_STREET_INLINE_ROWS } from "./site-street-optional-plans.js";

const SHELL = `    wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    room id=a at (0,0) size 6000x4000 label "Hall" uses hall
    door id=d at (3000,4000) width 900 wall s`;

export const SITE_DATUM_INLINE_ROWS: readonly LawRow[] = [
  {
    // `datum` as a binding, a reassigned binding, a room id and a component; a `site` with every
    // field but `datum`; the clause's text in a label and a note.
    name: "inline:site-datum-words-as-names",
    src: `plan "W" {
  units mm
  paper A3
  let datum = 680960
  component datum_bay() {
    room id=bay at (6000,2000) size 2000x2000 label "Bed" uses bedroom
  }
  datum = datum + 1
  site {
    street south
    hemisphere north
    boundary (-2000,-2000) (11000,-2000) (11000,7000) (-2000,7000)
    ground -450
  }
  notes "datum 680960 \\"DHHN2016\\""
${SHELL}
  room id=datum at (6000,0) size 2000x2000 label "datum 680960" uses storage
  datum_bay()
}
`,
  },
  {
    // `datum level <n>` with a `site` whose `ground` opens the `heights` block on every storey.
    name: "inline:site-datum-level-and-ground",
    src: `plan "L" {
  units mm
  datum level 0
  site { street east ground -300 }
  level -1 "Basement" height 2510 {
${SHELL}
  }
  level 0 "Ground" height 2660 slab 320 {
${SHELL}
  }
  level 1 "Upper" height 2660 slab 320 clear 2340 {
${SHELL}
  }
}
`,
  },
  {
    // A site with no `street` (RM-D144): its `hemisphere` and `ground` alone.
    name: "inline:site-datum-no-street",
    src: `plan "N" {
  units mm
  site {
    hemisphere south
    ground 120.5
  }
${SHELL}
}
`,
  },
];

/**
 * Every row of the law, in a fixed order: each `.arch` file under `examples/` and `test/fixtures/`
 * (recursively, `lib` modules included), gerontec's three-storey house (the plan the form is for),
 * {@link SITE_DATUM_INLINE_ROWS}, and the BW11 and RM-D144 inline rows, which write every other
 * `site` field and `datum level`.
 */
export function siteDatumLawRows(): LawRow[] {
  const files = [
    ...corpusFiles({ dirs: ["examples", "test/fixtures"] }),
    "test/stair-facts-fixtures/haus_winders.arch",
  ];
  return [
    ...files.map((name) => ({
      name,
      src: readFileSync(join(REPO_ROOT, name), "utf8"),
    })),
    ...SITE_DATUM_INLINE_ROWS,
    ...DATUM_GROUND_INLINE_ROWS,
    ...SITE_STREET_INLINE_ROWS,
  ];
}
