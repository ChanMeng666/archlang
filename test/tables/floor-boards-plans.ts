/**
 * The inline plans of the `floor boards` byte law (issue #1323), importable without vitest, so the
 * baseline was measured against an older `src/` by this very list. None writes the form: each sits
 * on a path the form forks from (a room's `floor` clause on a rectangle, a strip room and a placed
 * component, the older floor words, and `floor boards` as the bare unknown word it always was).
 */

import type { LawRow } from "../helpers/law-digest.js";

/** The two-room plan of issue #1323 (an 1800 mm archway), with no floor clause. */
export const TWO_ROOMS = `plan "Boards through an archway" {
  units mm
  scale 1:50
  north up
  level 0 "EG" {
    room id=st at (0, 5895) size 3685 x 3015 label "Stube" uses living
    room id=wz at (0, 8910) size 5085 x 4090 label "Wohnzimmer" uses living
    walls from rooms exterior 280 partition 150
    window at (0, 6810) width 1150 wall exterior
    window at (3615, 13000) width 1060 wall exterior
    door double at (0, 10985) width 2000 wall exterior swing into wz
    opening at (1845, 8910) width 1800 wall partition
  }
}
`;

export const FLOOR_BOARDS_INLINE_ROWS: readonly LawRow[] = [
  { name: "inline:two-rooms", src: TWO_ROOMS },
  {
    name: "inline:older-floor-words",
    src: TWO_ROOMS.replace("uses living\n    room", "uses living floor timber\n    room").replace(
      'label "Wohnzimmer" uses living',
      'label "Wohnzimmer" uses living floor deck',
    ),
  },
  {
    name: "inline:bare-boards-word",
    src: TWO_ROOMS.replace('label "Stube" uses living', 'label "Stube" uses living floor boards'),
  },
  {
    name: "inline:strip-and-component",
    src: `plan "Strip and component" {
  units mm
  legend
  strip right at (0,0) gap 0 height 4000 {
    room id=a size 4000 label "A" uses living floor tile
    room id=b size 3000 label "B" uses bedroom floor timber
  }
  component bay() {
    room id=r at (0,0) size 3000x2000 label "Bay" uses office floor stone
  }
  place bay() as p1 at (0,5000)
  place bay() as p2 at (7000,5000) mirror x
  place bay() as p3 at (10000,5000) rotate 90
  walls from rooms exterior 200 partition 100
}
`,
  },
];
