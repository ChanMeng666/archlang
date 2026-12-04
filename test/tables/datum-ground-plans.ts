/**
 * The plans of the BW11 byte law (`datum level <n>`, `site { … ground <mm> }`), importable without
 * vitest, so the baseline was measured against an older `src/` by this very list.
 *
 * {@link DATUM_GROUND_INLINE_ROWS} write neither form, on the edges the forms fork from: the words
 * `datum` and `ground` as the names they have always been (bindings, a reassignment, a macro call
 * and a component, room ids, a `level` header whose `height` reads a binding named `datum`), a
 * `site` with every other field, and storeys that author heights without either form, so the
 * `heights` block they already report is the one the law holds.
 */

import type { LawRow } from "../helpers/rectilinear-rooms-law.js";

const SHELL = `    wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    room id=a at (0,0) size 6000x4000 label "Hall" uses hall
    door id=d at (3000,4000) width 900 wall s`;

export const DATUM_GROUND_INLINE_ROWS: readonly LawRow[] = [
  {
    name: "inline:datum-ground-words-as-names",
    src: `plan "W" {
  units mm
  let datum = 200
  let ground = 3
  component bay() {
    room id=ground at (6000,2000) size 2000x2000 label "Bed" uses bedroom
  }
  datum = datum + ground
${SHELL}
  room id=datum at (6000,0) size 2000x2000 label "Store" uses storage
  bay()
}
`,
  },
  {
    // `datum` at the start of a statement that is not `datum level <n>` (a macro call inside a storey),
    // and a level header whose height reads a binding named `ground`, in a storey plan.
    name: "inline:datum-words-in-storeys",
    src: `plan "N" {
  units mm
  let ground = 2800
  component datum() {
    room id=store at (7000,0) size 1000x1000
  }
  ground = ground + 100
  level 0 "Ground" height ground {
${SHELL}
    datum()
  }
  level 1 "Upper" {
${SHELL}
  }
}
`,
  },
  {
    // A `site` with every field but `ground`, on a storey plan that authors heights and a `slab`: the
    // `heights` block it reports already is the one the law holds.
    name: "inline:site-and-heights-without-the-forms",
    src: `plan "S" {
  units mm
  north 15
  site {
    street south
    hemisphere north
    boundary (-2000,-2000) (9000,-2000) (9000,7000) (-2000,7000)
  }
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
];
