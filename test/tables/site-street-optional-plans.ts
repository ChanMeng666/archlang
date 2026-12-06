/**
 * The plans of the BW19 byte law (RM-D144: `site` may leave out `street` when it writes a
 * `boundary` or a `ground`), importable without vitest, so the baseline was measured against an
 * older `src/` by this very list.
 *
 * {@link SITE_STREET_INLINE_ROWS} write a `street`, on the paths the change touched: the orientation
 * rule firing (`W_ROOM_NOT_EQUATOR_FACING`, its message naming the hemisphere), the main entrance
 * chosen on the street side, and a `site` with every field on a storey plan.
 */

import type { LawRow } from "../helpers/law-digest.js";

const SHELL = `  wall exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  wall partition thickness 100 { (5000,0) (5000,6000) }
  room id=liv at (0,0) size 5000x6000 label "Living"
  room id=bed at (5000,0) size 3000x6000 label "Bedroom"
  door on exterior at 10% width 900
  door on partition at 50% width 800
  window id=w_liv at (2500,6000) width 1400
  window id=w_bed at (6500,0) width 1400`;

export const SITE_STREET_INLINE_ROWS: readonly LawRow[] = [
  {
    // `bed`'s one window faces N, the equator side S: the rule fires on it.
    name: "inline:site-street-rule-fires",
    src: `plan "R" {
  units mm
  site { street north }
${SHELL}
}
`,
  },
  {
    // The southern hemisphere flips the equator side; `north right` turns every facing.
    name: "inline:site-street-south-turned",
    src: `plan "T" {
  units mm
  north right
  site { street west hemisphere south ground -300 }
${SHELL}
}
`,
  },
  {
    // Every field, on a storey plan: the lot facts, the ground and the five names on each storey.
    name: "inline:site-every-field-storeys",
    src: `plan "S" {
  units mm
  site {
    street east
    hemisphere north
    boundary (-2000,-2000) (10000,-2000) (10000,8000) (-2000,8000)
    ground -450
  }
  level 0 "Ground" height 2800 {
${SHELL}
  }
  level 1 "Upper" height 2800 {
${SHELL}
  }
}
`,
  },
];
