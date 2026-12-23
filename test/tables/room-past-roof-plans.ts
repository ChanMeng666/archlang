/**
 * The plans of `W_ROOM_PAST_ROOF` (`test/lint-room-past-roof.test.ts`): an attic over the 37° gable of
 * `./roof-storeys-plans.ts`, whose roof meets the attic's floor at y 1551.70 and 5448.30 (the sums are in
 * `test/roof-storeys.test.ts`).
 */

import { GABLE_ATTIC } from "./roof-storeys-plans.js";

/** `src` with each `[from, to]` replaced once; a `from` that is not there throws. */
export const edited = (src: string, ...pairs: readonly (readonly [string, string])[]): string =>
  pairs.reduce((s, [from, to]) => {
    if (!s.includes(from)) throw new Error(`not in the plan: ${from}`);
    return s.replace(from, to);
  }, src);

const ATTIC_LINES = [
  "    wall id=gw exterior thickness 400 { (0,1552) (0,5448) }\n",
  "    wall id=ge exterior thickness 400 { (9000,1552) (9000,5448) }\n",
  '    room id=attic at (0,1552) size 9000x3896 label "Attic" uses storage\n',
  "    window id=wa on gw at 1948 width 600 sill 300 head 900\n",
  "    wall id=ch3 partition thickness 120 material brick height 2100 { (4200,4300) (4800,4300) (4800,4800) (4200,4800) close }\n",
].join("");
const RING = "    wall id=aw exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }\n";

/** The attic storey written as `body`. */
export const attic = (body: string): string => edited(GABLE_ATTIC, [ATTIC_LINES, body]);
/** The lower storey's closed ring repeated on the attic, with one room written as `shape` and `more` beside it. */
export const ringed = (shape: string, more = "", tail = 'label "Attic" uses storage'): string =>
  attic(`${RING}    room id=attic ${shape} ${tail}\n${more}`);

const FULL = "at (0,0) size 9000x7000";
const CUT = "at (0,1552) size 9000x3896";
type Frame = "plain" | "mirror" | "turn";

function coordinates(frame: Frame) {
  const point = (x: number, y: number) =>
    frame === "turn" ? `(${-y},${x})` : `(${x},${frame === "mirror" ? 7000 - y : y})`;
  const rect = (x: number, y: number, w: number, h: number) =>
    `at ${point(x, frame === "plain" ? y : y + h)} size ${frame === "turn" ? `${h}x${w}` : `${w}x${h}`}`;
  return { point, rect };
}

/** A 37° gable, mirrored across its ridge or turned a quarter turn about the origin.
 * Coordinates below are in the original frame, where the lines round to 1552 and 5448. */
export function dormerPlan(frame: Frame, start: number, end: number, bay = false, inset = 0): string {
  const { point, rect } = coordinates(frame);
  const ring = `${point(0, 0)} ${point(9000, 0)} ${point(9000, 7000)} ${point(0, 7000)}`;
  return `plan "Dormer" {
  units mm
  level 2 height 2570 {
    wall id=main exterior thickness 400 { ${ring} close }
    roof overhang 400 wall main ridge ${frame === "turn" ? "y" : "x"} pitch 37 eaves 1250
  }
  level 3 {
    wall exterior thickness 400 { ${ring} close }
    roof polygon ${point(3000, -300)} ${point(6000, -300)} ${point(6000, 3000)} ${point(3000, 3000)}
    room id=attic ${rect(inset, start, 9000 - 2 * inset, end - start)} label "Attic" uses storage
    ${bay ? `room id=bay ${rect(3000, 0, 3000, 1552)} label "Bay" uses storage` : ""}
  }
}
`;
}

/** Follow the floor hint either by extending the attic or by drawing the bay as a separate room. */
export function dormerEdits(frame: Frame) {
  const { point, rect } = coordinates(frame);
  const cut = dormerPlan(frame, 1552, 5448);
  const polygon = (...ps: [number, number][]) => `polygon ${ps.map(([x, y]) => point(x, y)).join(" ")}`;
  const roof = (x: number, end: number, y: number) => `    roof ${polygon([x, y], [end, y], [end, 3000], [x, 3000])}\n`;
  const own = roof(3000, 6000, -300);
  const extend = (src: string, width = 3000, end = 5448) =>
    edited(src, [
      rect(0, 1552, 9000, 3896),
      polygon(
        [0, 1552],
        [3000, 1552],
        [3000, 0],
        [3000 + width, 0],
        [3000 + width, 1552],
        [9000, 1552],
        [9000, end],
        [0, end],
      ),
    ]);
  const draw = (src: string, y: number, width = 3000) =>
    edited(src, [
      "    room id=attic",
      `    room id=bay ${rect(3000, y, width, 1552 - y)} label "Bay"\n    room id=attic`,
    ]);
  const lower = edited(cut, [own, ""], ["  }\n  level 3", `${roof(3000, 6000, 500)}  }\n  level 3`]);
  const middle = edited(
    cut,
    [own, ""],
    ["height 2570", "height 2170"],
    ["  level 3", `  level 3 height 400 {\n${own}  }\n  level 4`],
  );
  const two = edited(cut, [own, roof(3000, 5000, 0) + roof(4000, 6000, 0)]);
  return {
    cut,
    extended: extend(cut),
    wide: extend(cut, 3001),
    far: extend(cut, 3000, 7000),
    lower,
    below: draw(lower, 500),
    middle,
    above: extend(middle),
    two,
    split: draw(two, 200),
    overwide: draw(two, 200, 3001),
    whole: draw(cut, 0, 3600),
    trimmed: draw(cut, 0),
  };
}

const PLACED = (at: string) =>
  edited(ringed(CUT), [
    "  level 2 ",
    `  component bay() { room id=b at (0,0) size 3000x7000 label "Bay" uses storage }\n  level 2 `,
  ]).replace(/ {4}room id=attic .*\n/, `${at}\n`);

/** {@link ringed}, with component `kit` drawing `drawn` and the attic calling it. */
const kitted = (shape: string, drawn: string, call = "    kit()\n"): string =>
  edited(ringed(shape, call), ["  level 2 ", `  component kit() { ${drawn} }\n  level 2 `]);

/** An attic whose storey adds `roof`, 3 m wide. */
const dormer = (y0: number, y1: number): string =>
  ringed(FULL, `    roof polygon (3000,${y0}) (6000,${y0}) (6000,${y1}) (3000,${y1})\n`);

/** The full attic with a storey 400 high between it and the gable, which stands as high above it as before; `roof` on that storey. */
const overMid = (roof: string): string =>
  edited(
    ringed(FULL),
    ["height 2570 slab 250", "height 2170 slab 250"],
    [
      "  level 3 ",
      `  level 3 "Mid" height 400 slab 200 {\n    room id=mid at (0,3000) size 9000x1000\n${roof}  }\n  level 4 `,
    ],
  );

/** An attic of `n` upright strips past the near line and `n` lying across them: every upright has a fix, and every
 *  measurement of the one face reads all 2n rooms. */
export function strips(n: number): string {
  const [w, h] = [Math.floor(9000 / n), Math.floor(3400 / n)];
  const rooms: string[] = [];
  for (let i = 0; i < n; i++) rooms.push(`    room id=v${i} at (${i * w},1000) size ${w}x4400 uses storage\n`);
  for (let i = 0; i < n; i++) rooms.push(`    room id=h${i} at (0,${2000 + i * h}) size 9000x${h} uses storage\n`);
  return attic(RING + rooms.join(""));
}

/** An attic on `grid 700` whose near line, y 1547.7, rounds to 2100. The floor beside it, 550 wide from the west
 *  wall's face, is too narrow to stand in until the cut leaves 552 more round the corner. */
export const cornered = (shape: string): string =>
  edited(
    attic(
      edited(RING, ["thickness 400", "thickness 300"]) +
        `    room id=attic ${shape} label "Attic" uses storage\n` +
        '    room id=wc at (1400,1400) size 7600x1400 label "Bath" uses bath\n' +
        '    room id=rest at (0,2800) size 9000x2800 label "Rest" uses bath\n',
    ),
    ["  units mm", "  units mm\n  grid 700"],
    ["eaves 1250 ceiling 1150", "eaves 1140 ceiling 1040"],
  );

/** One row of the design's fix table: the plan, and the room's line once fixed (`null`: no fix is offered). */
export interface FixRow {
  name: string;
  src: string;
  /** The fixed shape as written in the source. */
  fixed: string | null;
}

export const FIX_TABLE: readonly FixRow[] = [
  { name: "`at … size …` in numbers, the lower ring repeated", src: ringed(FULL), fixed: CUT },
  {
    name: "`at … size …` under `grid 50`",
    src: edited(ringed(FULL), ["  units mm", "  units mm\n  grid 50"]),
    fixed: "at (0,1600) size 9000x3800",
  },
  {
    name: "1552 written under `grid 50`, which snaps it back to 1550",
    src: edited(ringed(CUT), ["  units mm", "  units mm\n  grid 50"]),
    fixed: "at (0,1600) size 9000x3800",
  },
  { name: "past one line only", src: ringed("at (0,1552) size 9000x5448"), fixed: CUT },
  {
    name: "an L",
    src: ringed("polygon (0,0) (9000,0) (9000,7000) (4500,7000) (4500,4000) (0,4000)"),
    fixed: "polygon (0,1552) (9000,1552) (9000,5448) (4500,5448) (4500,4000) (0,4000)",
  },
  {
    name: "a U whose arms stay joined",
    src: ringed("polygon (0,0) (9000,0) (9000,5000) (6000,5000) (6000,2500) (3000,2500) (3000,5000) (0,5000)"),
    fixed: "polygon (0,1552) (9000,1552) (9000,5000) (6000,5000) (6000,2500) (3000,2500) (3000,5000) (0,5000)",
  },
  {
    name: "an L whose step is past the line: its two corners come to one point, written once",
    src: ringed("polygon (0,0) (4000,0) (4000,1000) (9000,1000) (9000,5448) (0,5448)"),
    fixed: "polygon (0,1552) (4000,1552) (9000,1552) (9000,5448) (0,5448)",
  },
  {
    name: "in a `zone`",
    src: ringed(FULL).replace(/ {4}room id=attic.*/, (l) => `    zone up {\n${l}\n    }`),
    fixed: CUT,
  },
  { name: "the room left 748 mm deep", src: ringed("at (0,0) size 9000x2300"), fixed: "at (0,1552) size 9000x748" },
  { name: "the room left 648 mm deep", src: ringed("at (0,0) size 9000x2200"), fixed: null },
  {
    name: "an arm of it left 448 mm deep",
    src: ringed("polygon (0,0) (9000,0) (9000,5000) (3000,5000) (3000,2000) (0,2000)"),
    fixed: null,
  },
  { name: "a slanted edge", src: ringed("polygon (1000,0) (9000,0) (9000,7000) (0,7000)"), fixed: null },
  { name: "a slant of equal areas", src: ringed("polygon (1000,0) (9000,0) (8000,7000) (0,7000)"), fixed: null },
  {
    name: "the line would split it",
    src: ringed("polygon (0,0) (9000,0) (9000,5000) (6000,5000) (6000,1000) (3000,1000) (3000,5000) (0,5000)"),
    fixed: null,
  },
  { name: "wholly past the line", src: ringed("at (0,0) size 9000x1000"), fixed: null },
  { name: "past the roof's ring at the gable", src: ringed("at (0,0) size 12000x7000"), fixed: null },
  { name: "past the roof's ring at the eaves", src: ringed("at (0,-200) size 9000x7200"), fixed: null },
  {
    name: "a door in the side wall of the strip",
    src: ringed(FULL, "    door id=d on aw at 10000 width 900 head 1400\n"),
    fixed: null,
  },
  {
    name: "a door on the room's old edge",
    src: ringed(FULL, "    door id=d on aw at 4000 width 900 head 1400\n"),
    fixed: null,
  },
  {
    name: "a window whose jamb reaches the new edge",
    src: ringed(FULL, "    window id=w on aw at 10852 width 600 sill 300 head 500\n"),
    fixed: null,
  },
  {
    name: "a window clear of the strip",
    src: ringed(FULL, "    window id=w on aw at 12500 width 600 sill 300 head 900\n"),
    fixed: CUT,
  },
  {
    name: "a cased opening in the strip",
    src: ringed(FULL, "    opening id=o on aw at 10000 width 900\n"),
    fixed: null,
  },
  {
    name: "a stair in the strip",
    src: ringed(FULL, "    stair id=s at (6000,1000) size 1000x3000 dir up\n"),
    fixed: null,
  },
  {
    name: "a stair whose landing is in the strip",
    src: ringed(FULL, "    stair id=s at (6000,2000) size 1000x3000 dir up\n"),
    fixed: null,
  },
  {
    name: "a stair clear of it, its landings too",
    src: ringed(FULL, "    stair id=s at (4000,3000) size 2600x900 dir up\n"),
    fixed: CUT,
  },
  {
    name: "a void in the strip",
    src: ringed(FULL, "    void id=v at (6000,500) size 1000x3000\n"),
    fixed: null,
  },
  {
    name: "furniture in the strip",
    src: ringed(FULL, "    furniture wardrobe at (1000,300) size 1200x600\n"),
    fixed: null,
  },
  {
    name: "furniture clear of it, by its own coordinates",
    src: ringed(FULL, "    furniture wardrobe at (1000,3000) size 1200x600\n"),
    fixed: CUT,
  },
  {
    name: "furniture placed `in` the room",
    src: ringed(FULL, "    furniture wardrobe in attic centered size 1200x600\n"),
    fixed: null,
  },
  {
    name: "a room placed against it",
    src: attic(
      `${RING}    room id=attic at (0,0) size 5000x7000 label "Attic" uses storage\n    room id=b right-of attic size 4000x3000 label "B" uses storage\n`,
    ),
    fixed: null,
  },
  {
    name: "an opening `from <room>.<edge>`",
    src: ringed(
      FULL,
      "    wall id=n exterior thickness 400 { (0,3500) (9000,3500) }\n    window id=w on n at 3500 from attic.left width 600 sill 300 head 900\n",
    ),
    fixed: null,
  },
  {
    name: "a window `corner <room>.<edge>`",
    src: ringed(
      FULL,
      "    window id=w on attic.right at corner attic.top width 600 sill 300 head 900\n    window id=w2 on attic.top at corner attic.right width 600 sill 300 head 900\n",
    ),
    fixed: null,
  },
  {
    name: "a window `on <room>.<edge>`",
    src: ringed(FULL, "    window id=w on attic.right at center width 600 sill 300 head 900\n"),
    fixed: null,
  },
  {
    name: "`walls from rooms`",
    src: attic(
      `    room id=attic ${FULL} label "Attic" uses storage\n    walls from rooms exterior 400 partition 120\n`,
    ),
    fixed: null,
  },
  {
    name: "a `keep` on it",
    src: ringed(
      "at (0,0) size 5000x7000",
      '    room id=b at (5000,1552) size 4000x3896 label "B" uses storage\n    keep align attic.right b.left\n',
    ),
    fixed: null,
  },
  {
    name: "furniture `in` the room, in a component called bare",
    src: kitted(FULL, "furniture wardrobe in attic centered size 1200x600"),
    fixed: null,
  },
  {
    name: "a window on the room's edge, in a component a bare-called one calls",
    src: edited(kitted(FULL, "inner()"), [
      "  component kit() ",
      "  component inner() { window on attic.right at center width 600 sill 300 head 900 }\n  component kit() ",
    ]),
    fixed: null,
  },
  {
    name: "a bare call inside an `if`",
    src: kitted(FULL, "column at (attic.right - 300,attic.bottom - 3500) size 200x200", "    if true { kit() }\n"),
    fixed: null,
  },
  {
    name: "a bare call of a component that does not name the room",
    src: kitted(FULL, "furniture wardrobe at (1000,3000) size 1200x600"),
    fixed: CUT,
  },
  { name: "a dormer's own `roof polygon` over part of the strip", src: dormer(-300, 3000), fixed: null },
  { name: "a `roof polygon` inside the lines, up to one", src: dormer(1552, 3000), fixed: CUT },
  { name: "a `roof polygon` outside the ring, up to the strip", src: dormer(-900, 0), fixed: CUT },
  {
    name: "a `roof polygon` of the lower storey inside the strip",
    src: edited(ringed(FULL), [
      "    roof overhang 400 wall main",
      "    roof polygon (3000,500) (6000,500) (6000,3000) (3000,3000)\n    roof overhang 400 wall main",
    ]),
    fixed: null,
  },
  {
    name: "a `roof polygon` of a storey between, over part of the strip",
    src: overMid("    roof polygon (3000,-300) (6000,-300) (6000,3000) (3000,3000)\n"),
    fixed: null,
  },
  { name: "a storey between with no roof", src: overMid(""), fixed: CUT },
  {
    name: "the room placed against another",
    src: attic(
      `${RING}    room id=a at (0,1552) size 4000x3896 label "A" uses storage\n    room id=attic right-of a size 5000x5448 label "Attic" uses storage\n`,
    ),
    fixed: null,
  },
  { name: "a computed size", src: ringed("at (0,0) size 9000x(2 * 3500)"), fixed: null },
  { name: "a computed place", src: ringed("at (0,1000 - 1000) size 9000x7000"), fixed: null },
  {
    name: "in a `for`",
    src: attic(`${RING}    for i in 0..1 { room id=attic at (0,0) size 9000x7000 label "Attic" uses storage }\n`),
    fixed: null,
  },
  { name: "drawn by a `place`", src: PLACED("    place bay() as p at (3000,0)"), fixed: null },
  {
    name: "a bath: its new edge needs a wall",
    src: ringed(FULL, "", 'label "Bath" uses bath'),
    fixed: null,
  },
  {
    name: "left under its least area",
    src: ringed("at (0,0) size 2000x2900", "", 'label "Attic" uses bedroom'),
    fixed: null,
  },
  {
    name: "its label pinned in the strip",
    src: ringed(FULL, "", 'label "Attic" at (4500,800) uses storage'),
    fixed: null,
  },
  {
    name: "a grid so coarse that it leaves floor to stand on",
    src: edited(ringed(FULL), ["  units mm", "  units mm\n  grid 600"]),
    fixed: null,
  },
];
