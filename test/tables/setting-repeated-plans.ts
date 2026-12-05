/**
 * The inline plans of the BW20 byte law (`W_SETTING_REPEATED`, RM-D145), importable without vitest, so
 * the baseline was measured against an older `src/` by this very list. Each writes every setting it
 * can once, and the ones that legitimately repeat (lists that append, flags that only turn on, keyed
 * maps that merge) twice: none of it is a repeat, so nothing it reports may move.
 */

import type { LawRow } from "../helpers/law-digest.js";

const SHELL = `    wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    room id=a at (0,0) size 6000x4000 label "Hall" uses hall
    door id=d at (3000,4000) width 900 wall s`;

export const SETTING_REPEATED_INLINE_ROWS: readonly LawRow[] = [
  {
    name: "inline:every-setting-once",
    src: `plan "Every" {
  units mm
  grid 50
  paper A3 landscape
  scale 1:100
  height 2800 clear 2500
  north right
  site {
    street south
    hemisphere north
    boundary (-2000,-2000) (9000,-2000) (9000,7000) (-2000,7000)
    ground -300
  }
  dims auto rooms
  title { project "Every" drawn_by "BW20" date "2026-12-05" number "A-1" revision "B" }
  theme blueprint { wall: "#123456" }
  theme { wall: "#654321" }
  style wall { stroke: "#111111" }
  style wall { stroke: "#222222" }
  schedule rooms net
  schedule rooms
  schedule openings
  legend all
  legend
  notes "one"
  notes "two"
  axes { x at 0 }
  axes { x at 6000 y at 0 }
  accTitle "Every setting"
  accDescr "Once each, the repeatable ones twice"
  sheet text { total "SUMME" }
  north hidden
  scale hidden
${SHELL.replaceAll("    ", "  ")}
}
`,
  },
  {
    name: "inline:datum-and-theme-from-once",
    src: `plan "Datum" {
  units mm
  datum level 0
  theme from "#335577"
  title hidden
  level -1 "Basement" height 2510 {
${SHELL}
  }
  level 0 "Ground" height 2660 {
${SHELL}
  }
}
`,
  },
];
