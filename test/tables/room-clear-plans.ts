/**
 * The inline plans of the `clear <W>x<D>` byte law (RM9.87, ADR 0039), importable without vitest,
 * so the baseline was measured against an older `src/` by this very list. None writes the form:
 * each sits on a path the form forks from (a rectangle's `size` beside `walls from rooms`, on the
 * absolute and the relational path, with a pair thickness, in a placed component and on two
 * storeys), or uses one of its two words as what it has always been (`clear` on a piece of
 * furniture and a `dim`, `faces` on a `dim`, both as a binding and as a component).
 */

import type { LawRow } from "../helpers/law-digest.js";

/** Card RM9.65's worked example, on the centrelines: 4300 + 3700 under 200 and 100 mm walls. */
export const TWO_ROOMS_BY_SIZE = `plan "Two rooms" {
  room id=l at (0,0) size 4300x4000 label "Living" uses living
  room id=r right-of l align top size 3700x4000 label "Bedroom" uses bedroom
  walls from rooms exterior 200 partition 100
}
`;

export const ROOM_CLEAR_INLINE_ROWS: readonly LawRow[] = [
  { name: "inline:two-rooms-by-size", src: TWO_ROOMS_BY_SIZE },
  {
    name: "inline:pair-thickness-and-keep",
    src: `plan "Pair" {
  room id=a at (0,0) size 3175x3200
  room id=b right-of a size 3175x3200
  room id=c below a size 3175x3150
  room id=d right-of c size 3175x3150
  walls from rooms exterior 200 partition 100 { between a and b thickness 150 }
  keep fixed b.right at 6400
}
`,
  },
  {
    name: "inline:the-words-as-they-were",
    src: `plan "Words" {
  let clear = 600
  let faces = 2
  component clear(w) { room at (9000 + w,0) size w x 3000 }
  room id=a at (0,0) size 4000x3000
  clear(2000)
  room id=p polygon (4000,0) (8000,0) (8000,3000) (4000,3000)
  clear(1000)
  faces = 3
  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,3000) (0,3000) close }
  dim faces (0,0)->(4000,0) offset 600
  dim clear (0,3000)->(4000,3000) offset -600
  furniture bed at (1000,500) size 1500x2000 clear front clear
  room id=q circle at (14000,1500) radius 1000 label "{faces}"
}
`,
  },
  {
    // Each word after a clause of the room's own line, where it was a call or a board's width.
    name: "inline:the-words-on-a-room-line",
    src: `plan "Line" {
  let clear = 200
  let faces = 150
  component clear(w) { column at (9000 + w,9000) size 300x300 }
  room id=a at (0,0) size 4000x3000 clear(2000)
  room id=b right-of a size 4000x3000 floor boards clear x 2000
  room id=c right-of b size 4000x3000 floor boards faces x 2000 joint 5
  room id=p polygon (12000,0) (16000,0) (16000,3000) (12000,3000) clear(1000)
  room id=q circle at (20000,1500) radius 1000 clear(500)
  walls from rooms exterior 200 partition 100 { except q }
}
`,
  },
  {
    name: "inline:component-and-storeys",
    src: `plan "Placed" {
  component unit() {
    room id=a at (0,0) size 3150x3200
    room id=b right-of a size 3150x3200
    walls from rooms exterior 200 partition 100
  }
  level 0 "Ground" {
    place unit() as west at (0,0)
    place unit() as east at (20000,0) rotate 90
    place unit() as south at (0,20000) mirror x
  }
  level 1 "First" {
    room id=u at (0,0) size 6300x3200
    walls from rooms exterior 200 partition 100
  }
}
`,
  },
];
