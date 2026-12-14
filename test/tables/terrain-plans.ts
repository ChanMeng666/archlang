/**
 * The plans of the BW15.2 byte law (`site { … terrain { tri (x,y,z) (x,y,z) (x,y,z) … } }`),
 * importable without vitest, so the baseline was measured against the `src/` before the field
 * existed by this very list.
 *
 * {@link TERRAIN_INLINE_ROWS} never write the field, on the edges it forks from: the words `terrain`
 * and `tri` as the names they have always been (a binding read as a coordinate, a reassignment, a
 * room id, a component, a function), a `site` with every other field and no `terrain`, a site with no
 * `street`, a three-number point in an expression (an array), and the field's own text inside a
 * string, which the lexer keeps whole.
 *
 * {@link terrainLawRows} is the BW15.4 law's rows (the corpus, gerontec's house and every inline plan
 * of `test/tables/*.ts`, walked by `retainingLawRows`) plus these, each source once.
 */

import type { LawRow } from "../helpers/law-digest.js";
import { retainingLawRows } from "./retaining-plans.js";

export const TERRAIN_INLINE_ROWS: readonly LawRow[] = [
  {
    // `terrain` and `tri` as bindings (read where a point and a size stand), reassigned, a room id,
    // a component and a function; a `site` with every field but `terrain`; the field's text in a
    // label and a note.
    name: "inline:terrain-words-as-names",
    src: `plan "T" {
  units mm
  paper A3
  let terrain = 4000
  let tri = 1
  let tri3(v) = v * 3
  component terrain_bay() {
    room id=bay at (8000,1000) size 2000x2000 label "Bed" uses bedroom
  }
  tri = tri + tri3(2)
  terrain = terrain + 0
  site {
    street south
    hemisphere north
    boundary (-2000,-2000) (12000,-2000) (12000,7000) (-2000,7000)
    ground -450
    datum 680960 "DHHN2016"
  }
  notes "site { terrain { tri (0,0,0) (1000,0,0) (0,1000,0) } }"
  wall id=s exterior thickness 200 { (0,0) (8000,0) (8000,terrain) (0,terrain) close }
  room id=terrain at (0,0) size 5000x4000 label "terrain { tri }" uses hall
  room id=tri at (5000,0) size 3000x4000 label "Store" uses storage
  door id=d at (2500,terrain) width 900 wall s
  terrain_bay()
}
`,
  },
  {
    // A site with no `street` (RM-D144) whose fields are the ones a terrain would sit beside, and a
    // three-number array where a point list could stand.
    name: "inline:terrain-site-without-street",
    src: `plan "S" {
  units mm
  let pts = [38517, 12640, 5659]
  let tri_off = 600
  site {
    ground -130
    datum 680960 "DHHN2016"
  }
  wall id=g exterior thickness 300 { (32000,8000) (38000,8000) (38000,2000) (32000,2000) }
  room id=garage at (32150,2150) size 5700x5700 label "Garage" uses garage
  dim (32000, 8000 + pts[2] - 5659)->(38000,8000) offset tri_off
}
`,
  },
];

/**
 * Every row of the law, in a fixed order: {@link retainingLawRows} (the corpus, gerontec's house,
 * the BW15.4 inline plans and every table plan), then {@link TERRAIN_INLINE_ROWS}, each source once.
 */
export function terrainLawRows(): LawRow[] {
  const rows = [...retainingLawRows(), ...TERRAIN_INLINE_ROWS];
  const seen = new Set<string>();
  return rows.filter((r) => {
    if (seen.has(r.src)) return false;
    seen.add(r.src);
    return true;
  });
}
