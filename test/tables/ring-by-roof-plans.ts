/**
 * The plans of the exterior ring closed by the roof (`test/lint-ring-by-roof.test.ts`): the design's table
 * "Attic walls | Ring" (`docs/plans/product-roadmap/design/roof-across-storeys.md`, § "The ring closed by the
 * roof") row by row, then plans with a real opening that must not go quiet. The attics stand over the two roofs
 * of `./roof-storeys-plans.ts`, which meet their floors at y 1551.70 and 5448.30, and at 5941.70 and 10398.30 (the
 * sums are in `test/roof-storeys.test.ts`). The walls are 2100 high, so that the rule reads them.
 */

import { WING_ATTIC } from "./roof-storeys-plans.js";
import { attic as low, edited } from "./room-past-roof-plans.js";

/** The attic over the 37° gable, 2100 high, written as `lines`. */
export const atticOf = (...lines: string[]): string =>
  edited(low(lines.map((l) => `    ${l}\n`).join("")), ["height 1500", "height 2100"]);

/** An exterior wall along x `x` from `a` to `b`. */
export const gable = (x: number, a: number, b: number, thickness = 400): string =>
  `wall exterior thickness ${thickness} { (${x},${a}) (${x},${b}) }`;
const run = (pts: string, thickness = 400): string => `wall exterior thickness ${thickness} { ${pts} }`;
const room = (id: string, at: string, size: string): string =>
  `room id=${id} at (${at}) size ${size} label "${id.toUpperCase()}" uses storage`;

const CUT = room("a", "0,1552", "9000x3896");
const FULL = room("a", "0,0", "9000x7000");
/** Both gables from `a` to as far from the other eaves, the room ended at the lines. */
const pair = (a: number, thickness = 400): string =>
  atticOf(gable(0, a, 7000 - a, thickness), gable(9000, a, 7000 - a, thickness), CUT);
/** The wing's attic with both gables `by` shorter at each end. */
const shorter = (by: number): string =>
  WING_ATTIC.replaceAll(",6200) (", `,${6200 + by}) (`).replaceAll(",10140) }", `,${10140 - by}) }`);

/** A gable from (0,5448) toward (900,1552), as far as `end`, on the slanted edge of its room. */
const slanted = (end: string): string =>
  atticOf(
    run(`(0,5448) (${end})`),
    gable(9000, 1552, 5448),
    'room id=a polygon (900,1552) (9000,1552) (9000,5448) (0,5448) label "A" uses storage',
  );

/** The ring of the lower storey with `roof` on the attic's own, its gables on the line. */
const withRoof = (roof: string, ...more: string[]): string =>
  atticOf(gable(0, 1552, 5448), gable(9000, 1552, 5448), CUT, ...more, `roof ${roof}`);

/** The 9 m attic, its gables on the line, with `air` cut into the eaves at x 3000–6000, 1448 deep, and `walls`. */
const cutIn = (air: string, ...walls: string[]): string =>
  atticOf(
    gable(0, 1552, 5448),
    gable(9000, 1552, 5448),
    ...walls,
    air,
    'room id=a polygon (0,1552) (3000,1552) (3000,3000) (6000,3000) (6000,1552) (9000,1552) (9000,5448) (0,5448) label "A" uses storage',
  );
const BALCONY = "outdoor balcony at (3000,1552) size 3000x1448";
const DECK = "outdoor deck at (4500,1552) size 4500x1448";
const TERRACE = 'room id=t at (3000,1552) size 3000x1448 label "Terrace"';
const CHEEKS = run("(3000,1552) (3000,3000) (6000,3000) (6000,1552)", 200);

/** The terrace meets the eaves at x 2000–3500 and 5500–7000. The room between its wings
 *  needs the intervening 2 m of roof to complete its three walls. */
function wings(air: "room" | "outdoor", walled: boolean): string {
  const outline =
    "polygon (2000,1552) (3500,1552) (3500,3200) (5500,3200) (5500,1552) (7000,1552) (7000,4100) (2000,4100)";
  return atticOf(
    gable(0, 1552, 5448),
    gable(9000, 1552, 5448),
    run("(2000,1552) (2000,4100) (7000,4100) (7000,1552)", 200),
    run(`${walled ? "(3500,1552) " : ""}(3500,3200) (5500,3200) (5500,1552)`, 200),
    air === "room" ? `room id=t ${outline} label "Terrace"` : `outdoor deck ${outline}`,
    room("a", "3500,1552", "2000x1648"),
    'room id=b polygon (0,1552) (2000,1552) (2000,4100) (7000,4100) (7000,1552) (9000,1552) (9000,5448) (0,5448) label "B" uses storage',
  );
}

/** An L-shaped attic (card RM9.332): room B is set back behind a corner terrace, and the cross wall between the
 *  rooms, on the terrace's own line, has a gap at y 3600–4500. */
export function cornerTerrace(change: Partial<Record<"west" | "east" | "corner" | "far" | "b" | "air", string>> = {}) {
  const parts = {
    west: gable(0, 1552, 5448),
    east: gable(9000, 3000, 5448),
    corner: run("(4500,1552) (4500,3000) (9000,3000)", 200),
    far: gable(4500, 4500, 5448, 200),
    b: room("b", "4500,3000", "4500x2448"),
    air: DECK,
    ...change,
  };
  return atticOf(
    ...[parts.west, parts.east, parts.corner, gable(4500, 3000, 3600, 200), parts.far].filter(Boolean),
    room("a", "0,1552", "4500x3896"),
    parts.b,
    parts.air,
  );
}

/** One plan: how many gaps the rule reports, with the roof read and (`bare`) with none carried. */
export interface RingRow {
  name: string;
  src: string;
  open: number;
  bare: number;
}

/** The design's table, each row with the result written there. */
export const RING_TABLE: readonly RingRow[] = [
  { name: "gables on the line", src: pair(1552), open: 0, bare: 2 },
  { name: "gables written full width", src: atticOf(gable(0, 0, 7000), gable(9000, 0, 7000), CUT), open: 0, bare: 2 },
  {
    name: "one gable full width and one on the line",
    src: atticOf(gable(0, 0, 7000), gable(9000, 1552, 5448), CUT),
    open: 0,
    bare: 2,
  },
  {
    name: "gables with short returns along the line",
    src: atticOf(
      run("(600,1552) (0,1552) (0,5448) (600,5448)"),
      run("(8400,1552) (9000,1552) (9000,5448) (8400,5448)"),
      CUT,
    ),
    open: 0,
    bare: 2,
  },
  {
    name: "three exterior gables over two rooms",
    src: atticOf(
      gable(0, 1552, 5448),
      gable(4500, 1552, 5448),
      gable(9000, 1552, 5448),
      room("a", "0,1552", "4500x3896"),
      room("b", "4500,1552", "4500x3896"),
    ),
    open: 0,
    bare: 2,
  },
  {
    name: "200 mm gables flush with the outer face of the 400 mm wall below",
    src: atticOf(gable(-100, 1552, 5448, 200), gable(9100, 1552, 5448, 200), CUT),
    open: 0,
    bare: 2,
  },
  { name: "100 mm gables ending 140 mm inside the line", src: pair(1692, 100), open: 0, bare: 2 },
  { name: "100 mm gables ending 149.3 mm inside the line", src: pair(1701, 100), open: 0, bare: 2 },
  { name: "100 mm gables ending 150.3 mm inside the line", src: pair(1702, 100), open: 2, bare: 2 },
  { name: "100 mm gables ending 151 mm inside the line", src: pair(1703, 100), open: 2, bare: 2 },
  {
    name: "a lined attic, gables on the lining's line",
    src: edited(
      atticOf(gable(0, 2085, 4915), gable(9000, 2085, 4915), room("a", "0,2085", "9000x2830")),
      ["slab 250 {", "slab 250 clear 2240 {"],
      [" flat 2240", ""],
    ),
    open: 0,
    bare: 2,
  },
  { name: "the attic beside the wing, drawn ends 48.3 mm inside", src: WING_ATTIC, open: 0, bare: 2 },
  { name: "the same, each end 51 mm shorter: 99.3 mm", src: shorter(51), open: 0, bare: 2 },
  { name: "the same, each end 53 mm shorter: 101.3 mm", src: shorter(53), open: 2, bare: 2 },
  { name: "gables 1 m short of the line", src: pair(2552), open: 2, bare: 2 },
  {
    name: "gables on the line, the room still written 7000 deep",
    src: atticOf(gable(0, 1552, 5448), gable(9000, 1552, 5448), FULL),
    open: 2,
    bare: 2,
  },
  {
    name: "the attic beside the wing written from y 4400",
    src: edited(WING_ATTIC, ["at (0,6200) size 11500x3940", "at (0,4400) size 11500x7540"]),
    open: 2,
    bare: 2,
  },
  {
    name: "an annex outside the roof, open to the south",
    src: atticOf(
      gable(0, 1552, 5448),
      gable(9000, 1552, 5448),
      run("(9000,5448) (12000,5448) (12000,1552)"),
      CUT,
      room("b", "9000,1552", "3000x3896"),
    ),
    open: 1,
    bare: 2,
  },
  {
    name: "two rooms, a gable and a cross wall, the far gable missing",
    src: atticOf(
      gable(0, 1552, 5448),
      gable(4500, 1552, 5448),
      room("a", "0,1552", "4500x3896"),
      room("b", "4500,1552", "4500x3896"),
    ),
    open: 2,
    bare: 2,
  },
  {
    name: "both gables missing, eaves walls only",
    src: atticOf(run("(0,1552) (9000,1552)"), run("(0,5448) (9000,5448)"), CUT),
    open: 2,
    bare: 2,
  },
  {
    name: "a hole in one gable",
    src: atticOf(gable(0, 1552, 3000), gable(0, 3900, 5448), gable(9000, 1552, 5448), CUT),
    open: 1,
    bare: 3,
  },
  {
    name: "a mono-pitch roof with its high side open",
    src: edited(atticOf(gable(0, 1552, 7000), gable(9000, 1552, 7000), room("a", "0,1552", "9000x5448")), [
      "ridge x pitch 37 eaves 1250 ceiling 1150 flat 2240",
      "rise down pitch 37 eaves 1250",
    ]),
    open: 2,
    bare: 2,
  },
];

/** Beside the table: what else the roof closes. */
export const ALSO_CLOSED: readonly RingRow[] = [
  {
    name: "a full width gable with a return past each line",
    src: atticOf(run("(600,0) (0,0) (0,7000) (600,7000)"), gable(9000, 1552, 5448), CUT),
    open: 0,
    bare: 2,
  },
  {
    name: "an oblique gable crossing both lines",
    src: atticOf(
      run("(1400,0) (0,7000)", 200),
      gable(9000, 1552, 5448),
      'room id=a polygon (1089,1555) (9000,1555) (9000,5445) (311,5445) label "A" uses storage',
    ),
    open: 0,
    bare: 2,
  },
  {
    name: "a gap in an interior cross wall between enclosed rooms",
    src: divided(true),
    open: 0,
    bare: 3,
  },
  { name: "a room between the wings of a terrace", src: wings("room", true), open: 0, bare: 4 },
  { name: "a room between the wings of a deck", src: wings("outdoor", true), open: 0, bare: 4 },
  { name: "a slanted gable carried to the line", src: slanted("900,1552"), open: 0, bare: 2 },
  {
    name: "a canopy of the attic's own inside the room, clear of the line",
    src: withRoof("polygon (3000,2500) (6000,2500) (6000,4000) (3000,4000)"),
    open: 0,
    bare: 2,
  },
  { name: "a balcony cut into the roof, walls round it to the line", src: cutIn(BALCONY, CHEEKS), open: 0, bare: 3 },
  { name: "a terrace written as a room, walled the same way", src: cutIn(TERRACE, CHEEKS), open: 0, bare: 3 },
  { name: "a corner terrace on the line of a gap between two rooms", src: cornerTerrace(), open: 0, bare: 3 },
  {
    name: "the same, the terrace written as a room",
    src: cornerTerrace({ air: 'room id=t at (4500,1552) size 4500x1448 label "Terrace"' }),
    open: 0,
    bare: 3,
  },
  {
    name: "the same, with a second gap in the cross wall",
    src: cornerTerrace({ far: `${gable(4500, 4000, 4400, 200)}\n    ${gable(4500, 4800, 5448, 200)}` }),
    open: 0,
    bare: 4,
  },
  {
    name: "the same, the wall past the gap thicker",
    src: cornerTerrace({ far: gable(4500, 4500, 5448, 300) }),
    open: 0,
    bare: 3,
  },
];

/** Plans with a real opening, or one nobody can rule out. Each keeps at least one warning. */
export const STILL_OPEN: readonly RingRow[] = [
  ...(
    [
      ["with a deck in the gap", { air: `${DECK}\n    outdoor deck at (4500,3800) size 1000x300` }, 1, 3],
      [
        "with a deck against the drawn end of the wall",
        { air: `${DECK}\n    outdoor deck at (4500,3520) size 1000x60` },
        1,
        3,
      ],
      ["with the west gable missing", { west: "" }, 2, 2],
      ["with the east gable missing", { east: "" }, 3, 3],
      ["with the terrace's side wall missing", { corner: run("(4500,3000) (9000,3000)", 200) }, 3, 3],
      ["with a gap that runs to the eaves", { far: "" }, 1, 2],
      [
        "with two rooms along one side of the gap",
        { b: `${room("b", "4500,3000", "4500x1000")}\n    ${room("c", "4500,4000", "4500x1448")}` },
        1,
        3,
      ],
      [
        "with a second terrace on a second gap",
        {
          far: `${gable(4500, 4000, 4400, 200)}\n    ${gable(4500, 4800, 5448, 200)}`,
          air: `${DECK}\n    outdoor deck at (4500,4450) size 1000x300`,
        },
        2,
        4,
      ],
      [
        "with a wall along the eaves in front of the terrace, and none between the terrace and the room",
        {
          corner: `${run("(3000,1552) (9000,1552)", 200)}\n    ${run("(4500,3000) (9000,3000)", 200)}`,
          east: gable(9000, 1552, 5448),
        },
        1,
        3,
      ],
      ["with a second gap that runs to the eaves", { far: gable(4500, 4000, 4400, 200) }, 2, 3],
      [
        "with the wall past the gap thicker, its drawn end over the room's edge",
        { far: gable(4500, 5300, 5448, 400) },
        1,
        3,
      ],
      [
        "with the wall past the gap thicker, a deck beside the gap within reach of it",
        { far: gable(4500, 4500, 5448, 400), air: `${DECK}\n    outdoor deck at (4750,3800) size 1000x300` },
        1,
        3,
      ],
      ["with the drawn end past the gap over the room's edge", { far: gable(4500, 5400, 5448, 200) }, 1, 3],
    ] as const
  ).map(([name, change, open, bare]) => ({ name: `a corner terrace ${name}`, src: cornerTerrace(change), open, bare })),
  {
    name: "a terrace set back from the eaves, one side wall missing, beside a gap further along that wall's line",
    src: atticOf(
      gable(0, 1552, 5448),
      gable(9000, 1552, 5448),
      gable(6500, 1552, 5448, 200),
      run("(4500,3000) (6500,3000)", 200),
      gable(4500, 3000, 3600, 200),
      gable(4500, 4500, 5448, 200),
      room("a", "0,1552", "4500x3896"),
      room("b", "4500,3000", "2000x2448"),
      room("c", "6500,1552", "2500x3896"),
      "outdoor deck at (4500,1700) size 2000x1300",
    ),
    open: 1,
    bare: 4,
  },
  {
    name: "a terrace set back from the eaves with nothing on its east side but the gable",
    src: atticOf(
      gable(0, 1552, 5448),
      gable(9000, 1552, 5448),
      run("(9000,3000) (6500,3000)", 200),
      gable(6500, 3000, 3600, 200),
      gable(6500, 4500, 5448, 200),
      room("a", "0,1552", "6500x3896"),
      room("b", "6500,3000", "2500x2448"),
      "outdoor deck at (6500,1700) size 2500x1300",
    ),
    open: 3,
    bare: 3,
  },
  {
    name: "a cross wall whose ends extend beyond the shared room edge",
    src: atticOf(
      gable(0, 1552, 5448),
      gable(4500, 1852, 5148, 100),
      gable(9000, 1552, 5448),
      room("a", "0,1952", "4500x3096"),
      room("b", "4500,1952", "4500x3096"),
    ),
    open: 2,
    bare: 2,
  },
  {
    name: "a return past each line with a hole in the opposite gable",
    src: atticOf(run("(600,0) (0,0) (0,7000) (600,7000)"), gable(9000, 1552, 3000), gable(9000, 3900, 5448), CUT),
    open: 1,
    bare: 3,
  },
  {
    name: "an interior cross wall with a gable missing",
    src: divided(false),
    open: 3,
    bare: 3,
  },
  { name: "a side wall missing between terrace wings", src: wings("room", false), open: 4, bare: 4 },
  { name: "a balcony cut into the roof with no wall round it", src: cutIn(BALCONY), open: 2, bare: 2 },
  { name: "a terrace written as a room, with no wall round it", src: cutIn(TERRACE), open: 2, bare: 2 },
  {
    name: "a balcony with one of its side walls missing",
    src: cutIn(BALCONY, run("(3000,1552) (3000,3000) (6000,3000)", 200)),
    open: 3,
    bare: 3,
  },
  {
    name: "a dormer of the attic's own over part of the line",
    src: withRoof("polygon (3000,-300) (6000,-300) (6000,3000) (3000,3000)"),
    open: 2,
    bare: 2,
  },
  {
    name: "a dormer whose front stands on the line",
    src: withRoof("polygon (3000,1552) (6000,1552) (6000,3000) (3000,3000)"),
    open: 2,
    bare: 2,
  },
  {
    name: "a flat roof of the attic's own over the whole room",
    src: withRoof("polygon (-300,-300) (9300,-300) (9300,7300) (-300,7300)"),
    open: 2,
    bare: 2,
  },
  {
    name: "a lantern of the attic's own, its ring inside the room: the room's ceiling is that roof",
    src: withRoof(
      "overhang 100 wall tower",
      "wall id=tower partition thickness 100 { (4000,3000) (5000,3000) (5000,4000) (4000,4000) close }",
    ),
    open: 2,
    bare: 2,
  },
  {
    name: "two roofs of the lower storey that disagree over the ring",
    src: edited(pair(1552), [
      "    roof overhang 400 wall main",
      "    roof overhang 400 wall main rise up pitch 30 eaves 1250\n    roof overhang 400 wall main",
    ]),
    open: 2,
    bare: 2,
  },
  {
    name: "a room longer than the roof, its far gable past the roof's end",
    src: atticOf(gable(0, 1552, 5448), gable(12000, 1552, 5448), room("a", "0,1552", "12000x3896")),
    open: 2,
    bare: 2,
  },
  {
    name: "the same, with a gable at the roof's end too",
    src: atticOf(
      gable(0, 1552, 5448),
      gable(9000, 1552, 5448),
      gable(12000, 1552, 5448),
      room("a", "0,1552", "12000x3896"),
    ),
    open: 2,
    bare: 2,
  },
  {
    name: "a gable that ends 201 mm past the end of the 400 mm wall below",
    src: atticOf(gable(0, 1552, 5448), gable(9201, 1552, 5448), room("a", "0,1552", "9201x3896")),
    open: 2,
    bare: 2,
  },
  {
    name: "a partition where one gable should be",
    src: atticOf(
      run("(600,1552) (0,1552) (0,5448) (600,5448)"),
      "wall partition thickness 100 { (9000,1552) (9000,5448) }",
      CUT,
    ),
    open: 1,
    bare: 1,
  },
  {
    name: "a lower storey with no written height",
    src: edited(pair(1552), ["height 2570 slab 250", "slab 250"]),
    open: 2,
    bare: 2,
  },
  {
    name: "a slanted gable that stops 974 mm inside",
    src: slanted("675,2526"),
    open: 2,
    bare: 2,
  },
];

/** {@link WING_ATTIC} with its east gable written as `lines`. */
export const eastGable = (...lines: string[]): string =>
  edited(WING_ATTIC, [
    "    wall id=ge exterior thickness 420 { (11500,6200) (11500,10140) }\n",
    lines.map((l) => `    ${l}\n`).join(""),
  ]);

/** Issue #1733's second plan as its author varied it: what the walls alone give, and what the roof then drops. */
export interface GableRow extends RingRow {
  /** The free ends the reading of the walls finds, the candidates a gap is paired from. */
  ends: number;
}

/** A whole gable missing beside a part of one missing. */
export const GABLES: readonly GableRow[] = [
  { name: "both gables", src: WING_ATTIC, ends: 4, bare: 2, open: 0 },
  { name: "the east gable missing", src: eastGable(), ends: 0, bare: 0, open: 0 },
  {
    name: "a 900 mm hole in the east gable",
    src: eastGable(gable(11500, 6200, 7700, 420), gable(11500, 8600, 10140, 420)),
    ends: 6,
    bare: 3,
    open: 1,
  },
  {
    name: "the east gable 1000 mm shorter at one end",
    src: eastGable(gable(11500, 7200, 10140, 420)),
    ends: 4,
    bare: 2,
    open: 2,
  },
];

/** `src` with every `roof` statement taken out. */
export const roofless = (src: string): string =>
  src
    .split("\n")
    .filter((l) => !/^ *roof /.test(l))
    .join("\n");

/** The wing's attic with its east end left open on purpose, onto a balcony. */
export const OPEN_END = eastGable("outdoor balcony at (11500,6200) size 2000x3940");

/** The wing's attic with no east gable, the west one written with 600 mm returns. */
export const RETURNS_ALONE = edited(eastGable(), [
  "{ (0,6200) (0,10140) }",
  "{ (600,6200) (0,6200) (0,10140) (600,10140) }",
]);

/** One storey, open on three sides on purpose: a lean-to's one exterior wall, its room as wide as the attic's. */
export const LEAN_TO = `plan "Lean-to" {
  units mm
  wall id=back exterior thickness 420 { (0,6200) (0,10140) }
  room id=shed at (0,6200) size 11500x3940 label "Shed" uses storage
}
`;

export function divided(both: boolean, ...more: string[]): string {
  return atticOf(
    gable(0, 1552, 5448),
    gable(4500, 1552, 3000),
    gable(4500, 3900, 5448),
    ...(both ? [gable(9000, 1552, 5448)] : []),
    room("a", "0,1552", "4500x3896"),
    room("b", "4500,1552", "4500x3896"),
    ...more,
  );
}

/** An attic of the west gable, one more wall for the east side, and a room `width` wide between the two lines. */
export const eastWall = (points: string, width: number, ...more: string[]): string =>
  atticOf(gable(0, 1552, 5448), run(points), room("a", "0,1552", `${width}x3896`), ...more);

/** Two houses side by side, a roof on each: the gables of the attic over the second stop 500.3 mm inside its
 *  line, y 8551.70, and stand far past the first one's, y 5448.30, which room `a` has read. */
export const TWO_ROOFS = `plan "Two roofs" {
  units mm
  level 2 height 2570 slab 250 {
    wall id=m1 exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    wall id=m2 exterior thickness 400 { (0,7000) (9000,7000) (9000,14000) (0,14000) close }
    room id=l1 at (0,0) size 9000x7000 label "L1" uses living
    room id=l2 at (0,7000) size 9000x7000 label "L2" uses living
    roof overhang 100 wall m1 ridge x pitch 37 eaves 1250 ceiling 1150 flat 2240
    roof overhang 100 wall m2 ridge x pitch 37 eaves 1250 ceiling 1150 flat 2240
  }
  level 3 height 2100 slab 220 {
    ${gable(0, 9052, 12448)}
    ${gable(9000, 9052, 12448)}
    room id=a at (0,1552) size 9000x3896 label "A" uses storage
    room id=b at (0,8552) size 9000x3896 label "B" uses storage
  }
}
`;

/** `src` with each storey's body a module of its own, placed by `rotate` and, with `mirror`, mirrored too. */
export function placed(
  src: string,
  rotate: 0 | 90 | 180 | 270,
  mirror: boolean,
): { src: string; modules: Record<string, string> } {
  const out: string[] = [];
  const modules: Record<string, string> = {};
  let body: string[] | undefined;
  const turn = `${rotate ? ` rotate ${rotate}` : ""}${mirror ? " mirror x" : ""}`;
  for (const line of src.trimEnd().split("\n")) {
    const n = Object.keys(modules).length;
    if (/^ {2}level .*\{$/.test(line)) {
      body = [];
      out.push(line, `    place s${n}() as g at (1300,-700)${turn}`);
    } else if (body && line === "  }") {
      modules[`s${n}.arch`] = `plan "S" {\n  units mm\n${body.join("\n")}\n}\n`;
      body = undefined;
      out.push(line);
    } else (body ?? out).push(line);
  }
  const head = out.findIndex((l) => l.startsWith("  level "));
  const imports = Object.keys(modules).map((m, i) => `  import "${m}" as s${i}`);
  return { src: `${[...out.slice(0, head), ...imports, ...out.slice(head)].join("\n")}\n`, modules };
}
