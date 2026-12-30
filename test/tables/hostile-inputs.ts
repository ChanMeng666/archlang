/**
 * The hostile-input table (card RM9.580): small plans that are awkward on purpose, and plans grown
 * by a count. `test/hostile-inputs-*.test.ts` and `packages/mcp/test/hostile-inputs-*.test.ts` run
 * every public function, every `describe` fact, every CLI flag and every MCP tool parameter over
 * each row (`test/helpers/hostile-laws.ts` has the laws).
 *
 * Each row writes its plan through {@link At}, so the same plan can be printed moved by a whole
 * number of millimetres. Every coordinate prints with the same number of digits before and after
 * the move: the moved source has the same length, the same lines and the same UTF-16 spans, so the
 * only thing a result may differ by is the move itself.
 *
 * To add a row: write the plan, say in `why` what makes it awkward, and name the review finding
 * or source line it came from when there is one.
 */

import type { SceneSummary } from "../../src/index.js";

/** A whole-plan translation in millimetres. */
export interface Offset {
  readonly x: number;
  readonly y: number;
}

/** No move. */
export const ORIGIN: Offset = { x: 0, y: 0 };

/**
 * The move the translation law applies. Both parts are multiples of every `grid` the table
 * writes, differ from each other, and are no coordinate, size or width any row writes, so a
 * number that changed by one of them changed because the plan moved.
 */
export const MOVE: Offset = { x: 73_000, y: 41_000 };

/**
 * A second move, across a power of ten: with it a wall face 100 mm outside the plan's corner is
 * written with five digits (99900) and one inside it with six. Coordinates the rows write keep
 * six digits, so the source still has the same length. It is there because a reader that orders
 * positions as text orders them differently on each side of that line.
 */
export const ACROSS: Offset = { x: -100_000, y: -100_000 };

/**
 * Where every plan's own (0, 0) stands. With it each written coordinate has six digits at
 * {@link ORIGIN}, after {@link MOVE} and after {@link ACROSS} (a row stays under 700 m from its
 * corner), which is what keeps a moved source the same length.
 */
const BASE = 200_000;

/** Writes absolute plan positions for one {@link Offset}. */
export interface At {
  /** `(x, y)` moved by the offset. */
  (x: number, y: number): string;
  /** A moved x alone, for an expression (`${p.x(0)} + i * 3000`). */
  x(v: number): string;
  /** A moved y alone. */
  y(v: number): string;
}

/** The {@link At} for one offset. */
export function at(o: Offset): At {
  const six = (v: number): string => {
    const text = String(v + BASE);
    if (text.length !== 6) throw new Error(`hostile-inputs: coordinate ${v} does not print as six digits`);
    return text;
  };
  const f = ((x: number, y: number) => `(${six(x + o.x)},${six(y + o.y)})`) as At;
  f.x = (v) => six(v + o.x);
  f.y = (v) => six(v + o.y);
  return f;
}

/**
 * Something a row's plan makes true whatever a reader thinks, stated against `describe()` with
 * every opt-in fact. It is the part of a case no general law can say: the law knows a result
 * names real ids, not that the door named `yard` leads nowhere.
 */
export interface RowClaim {
  /** The claim, as a sentence; it names the claim in the known list. */
  readonly name: string;
  /** Why the claim does not hold for this summary, or nothing when it does. */
  readonly broken: (s: SceneSummary, source: string) => string | undefined;
}

export interface HostileRow {
  /** A short name, unique in the table; it names the row in a failure. */
  readonly name: string;
  /** What makes this plan awkward, and where the case came from. */
  readonly why: string;
  /** The plan, written at an offset. */
  readonly source: (p: At) => string;
  /** How many storeys the plan writes (default 1); the laws check they read every one. */
  readonly storeys?: number;
  /** What must be true of this plan in particular. */
  readonly claims?: readonly RowClaim[];
}

/** A plan grown by a count: the same shape at every size. */
export interface ScaledRow {
  readonly name: string;
  readonly why: string;
  /** What `n` counts: elements (the growth law) or thousands of characters of text (the echo law). */
  readonly grows: "count" | "text";
  /** The plan with `n` repetitions. */
  readonly source: (n: number, p: At) => string;
  /** The sizes the growth law compares, each about double the one before. The last one is the size a reviewer asks about (60 thousand characters; a chain of 64 rooms, 192 m long; a ring of 34 rooms, 27 × 30 m; 32 rooms on one spot). */
  readonly sizes: readonly [number, number, number, number];
}

/** The rooms of every storey. */
const everyRoom = (s: SceneSummary): SceneSummary["rooms"] => (s.levels ? s.levels.flatMap((l) => l.rooms) : s.rooms);
const unless = (ok: boolean, why: string): string | undefined => (ok ? undefined : why);

const plan = (title: string, body: string): string => `plan "${title}" {\n  units mm\n  grid 100\n${body}\n}\n`;

export const HOSTILE: readonly HostileRow[] = [
  {
    name: "empty-label",
    why: 'label "" is a written label with no characters, not a missing one: a reader that tests the label for truth reads the room as unnamed (review of 2026-12-25)',
    claims: [
      {
        name: "the caption names every room, by its id when the label is empty",
        broken: (d) =>
          unless(
            d.caption.includes(": a (") && d.caption.includes(", B ("),
            `the caption is ${JSON.stringify(d.caption)}`,
          ),
      },
      {
        name: "the empty label is still reported as written",
        broken: (d) => unless(d.rooms[0]?.label === "", `rooms[0].label is ${JSON.stringify(d.rooms[0]?.label)}`),
      },
    ],
    source: (p) =>
      plan(
        "Empty label",
        `  room id=a at ${p(0, 0)} size 3000x3000 label "" uses bedroom
  room id=b at ${p(3000, 0)} size 3000x3000 label "B" uses hall
  walls from rooms exterior 200 partition 100
  door between a and b at 1500 from start width 800 swing into a
  door on b.right at center width 900
  furniture id=f bed in a anchor top-left flush label ""`,
      ),
  },
  {
    name: "cjk-names",
    why: "a title, labels and text in CJK: one character is three bytes and one UTF-16 unit, so any reader that mixes byte spans with string indexes lands mid-character",
    source: (p) =>
      plan(
        "两室户型",
        `  accTitle "两室一厅"
  room id=keting at ${p(0, 0)} size 4000x3000 label "客厅" uses living
  room id=woshi at ${p(4000, 0)} size 3000x3000 label "卧室（主）" uses bedroom
  walls from rooms exterior 200 partition 100
  door between keting and woshi at 1500 from start width 800 swing into woshi
  door on keting.left at center width 900
  window on woshi.right width 1200
  dim ${p(0, 3000)}->${p(7000, 3000)} text "七米"`,
      ),
  },
  {
    name: "same-label",
    why: "three rooms share one label: a reader that keys rooms by label merges them",
    claims: [
      {
        name: "four rooms stay four, whatever they are called",
        broken: (d) =>
          unless(
            new Set(d.rooms.map((r) => r.id)).size === 4 && d.totals.rooms === 4,
            `${d.rooms.length} rooms, totals.rooms ${d.totals.rooms}`,
          ),
      },
    ],
    source: (p) =>
      plan(
        "Same label",
        `  room id=b1 at ${p(0, 0)} size 3000x3000 label "Bedroom" uses bedroom
  room id=b2 at ${p(3000, 0)} size 3000x3000 label "Bedroom" uses bedroom
  room id=b3 at ${p(6000, 0)} size 3000x3000 label "Bedroom" uses bedroom
  room id=h at ${p(0, 3000)} size 9000x1500 label "Hall" uses hall
  walls from rooms exterior 200 partition 100
  door between b1 and h at 1500 from start width 800 swing into b1
  door between b2 and h at 1500 from start width 800 swing into b2
  door between b3 and h at 1500 from start width 800 swing into b3
  door on h.bottom at center width 900`,
      ),
  },
  {
    name: "component-twice-mirrored",
    why: "one component placed twice, once mirrored: every id exists twice under an instance prefix, and its wall is named `north`, an edge name (a component wall `id=north` was read as the room's edge; review of 2026-12-25)",
    claims: [
      {
        name: "each instance's `north` wall touches its own room's top edge and nothing else",
        broken: (d) => {
          const contacts = (id: string) => JSON.stringify(d.depends?.elements.find((e) => e.id === id)?.contacts);
          return unless(
            contacts("c1.north") === '[{"room":"c1.main","edge":"top"}]' &&
              contacts("c2.north") === '[{"room":"c2.main","edge":"top"}]',
            `c1.north: ${contacts("c1.north")}, c2.north: ${contacts("c2.north")}`,
          );
        },
      },
    ],
    source: (p) =>
      plan(
        "Component twice",
        `  component cell(w) {
    room id=main at (0,0) size w x 3000 label "Cell" uses office
    wall id=north exterior thickness 200 { (0,0) (w,0) }
    wall id=side partition thickness 100 { (0,0) (0,3000) }
    wall id=south partition thickness 100 { (0,3000) (w,3000) }
    door id=d on south at 50% width 900
    window id=win on north at 50% width 1200
    furniture id=desk desk in main anchor top-left inset 300 size 1400x700
  }
  place cell(3000) as c1 at ${p(0, 0)}
  place cell(3000) as c2 at ${p(6000, 0)} mirror x
  room id=corridor at ${p(0, 3000)} size 6000x1500 label "Corridor" uses circulation
  wall exterior thickness 200 { ${p(0, 3000)} ${p(0, 4500)} ${p(6000, 4500)} ${p(6000, 3000)} }
  door id=front on corridor.bottom at center width 1000`,
      ),
  },
  {
    name: "for-elements",
    why: "rooms, doors and furniture written inside a `for`: ids are generated per pass, and a reader that walks the written statements sees one room, not four",
    claims: [
      {
        name: "four passes of the loop are four rooms, four desks and four doors",
        broken: (d) =>
          unless(
            d.rooms.length === 5 && d.furniture.length === 4 && d.doors.length === 5,
            `${d.rooms.length} rooms, ${d.furniture.length} pieces, ${d.doors.length} doors`,
          ),
      },
    ],
    source: (p) =>
      plan(
        "For elements",
        `  for i in 0..4 {
    room at (${p.x(0)} + i * 3000,${p.y(0)}) size 3000x3000 label "Bay {i}" uses office
    furniture desk at (${p.x(300)} + i * 3000,${p.y(300)}) size 1400x700
  }
  room id=spine at ${p(0, 3000)} size 12000x1500 label "Spine" uses circulation
  walls from rooms exterior 200 partition 100
  for i in 0..4 {
    door at (${p.x(1500)} + i * 3000,${p.y(3000)}) width 800
  }
  door on spine.bottom at center width 1000`,
      ),
  },
  {
    name: "second-storey",
    why: "two storeys with the same ids on each and a shared stair: a reader of the top-level keys sees only the lowest storey",
    storeys: 2,
    claims: [
      {
        name: "the stair joins storey 1 to storey 2, and both storeys keep their own rooms",
        broken: (d) =>
          unless(
            JSON.stringify(d.vertical?.connections.map((c) => [c.id, c.levels])) === '[["st",[1,2]]]' &&
              everyRoom(d).length === 4,
            `connections ${JSON.stringify(d.vertical?.connections)}, ${everyRoom(d).length} rooms`,
          ),
      },
    ],
    source: (p) =>
      plan(
        "Two storeys",
        `  level 1 "Ground" {
    room id=main at ${p(0, 0)} size 5000x4000 label "Living" uses living
    room id=hall at ${p(5000, 0)} size 2000x4000 label "Hall" uses hall
    walls from rooms exterior 200 partition 100
    door between main and hall at 2000 from start width 800 swing into main
    door on hall.bottom at center width 900
    stair id=st at ${p(5500, 500)} size 1000x3000 dir up
  }
  level 2 "First" {
    room id=main at ${p(0, 0)} size 5000x4000 label "Bedroom" uses bedroom
    room id=hall at ${p(5000, 0)} size 2000x4000 label "Landing" uses hall
    walls from rooms exterior 200 partition 100
    door between main and hall at 2000 from start width 800 swing into main
    stair id=st at ${p(5500, 500)} size 1000x3000 dir down
    void id=well at ${p(5500, 500)} size 1000x3000
  }`,
      ),
  },
  {
    name: "stair-on-one-storey",
    why: "a stair written on the lower storey only: it climbs to nothing, and a reader that pairs flights by id finds no partner",
    storeys: 2,
    claims: [
      {
        name: "a stair written on one storey connects no storeys",
        broken: (d) =>
          unless(
            (d.vertical?.connections ?? []).length === 0,
            `connections ${JSON.stringify(d.vertical?.connections)}`,
          ),
      },
    ],
    source: (p) =>
      plan(
        "Half a stair",
        `  level 1 "Ground" {
    room id=main at ${p(0, 0)} size 5000x4000 label "Living" uses living
    walls from rooms exterior 200 partition 100
    door on main.bottom at center width 900
    stair id=st at ${p(500, 500)} size 1000x3000 dir up
  }
  level 2 "First" {
    room id=main at ${p(0, 0)} size 5000x4000 label "Loft" uses bedroom
    walls from rooms exterior 200 partition 100
  }`,
      ),
  },
  {
    name: "enclosed-courtyard",
    why: "four rooms round a yard no room covers: the yard is outside every room and inside the building, so `exterior` means two things (an enclosed yard was read as outdoors; review of 2026-12-25)",
    claims: [
      {
        name: "the door into the walled yard is not an entrance: nobody can reach the yard from outside",
        broken: (d) =>
          unless(!d.access.entrances.includes("yard"), `access.entrances is ${JSON.stringify(d.access.entrances)}`),
      },
      {
        name: "the door in the outer wall is an entrance",
        broken: (d) =>
          unless(d.access.entrances.includes("front"), `access.entrances is ${JSON.stringify(d.access.entrances)}`),
      },
    ],
    source: (p) =>
      plan(
        "Courtyard",
        `  room id=n at ${p(0, 0)} size 9000x3000 label "North" uses living
  room id=w at ${p(0, 3000)} size 3000x3000 label "West" uses kitchen
  room id=e at ${p(6000, 3000)} size 3000x3000 label "East" uses bedroom
  room id=s at ${p(0, 6000)} size 9000x3000 label "South" uses hall
  wall id=outer exterior thickness 200 { ${p(0, 0)} ${p(9000, 0)} ${p(9000, 9000)} ${p(0, 9000)} close }
  wall id=inner exterior thickness 200 { ${p(3000, 3000)} ${p(6000, 3000)} ${p(6000, 6000)} ${p(3000, 6000)} close }
  wall partition thickness 100 { ${p(0, 3000)} ${p(3000, 3000)} }
  wall partition thickness 100 { ${p(6000, 3000)} ${p(9000, 3000)} }
  wall partition thickness 100 { ${p(0, 6000)} ${p(3000, 6000)} }
  wall partition thickness 100 { ${p(6000, 6000)} ${p(9000, 6000)} }
  door at ${p(1500, 3000)} width 800
  door at ${p(7500, 3000)} width 800
  door at ${p(1500, 6000)} width 800
  door id=yard at ${p(4500, 3000)} width 900
  door id=front at ${p(4500, 9000)} width 900
  window at ${p(3000, 4500)} width 1200
  window at ${p(6000, 4500)} width 1200`,
      ),
  },
  {
    name: "polygon-extra-vertex",
    why: "a rectangle written as a polygon with one more vertex in the middle of an edge: five vertices, four sides, and an edge index that no longer matches a side",
    claims: [
      {
        name: "the extra vertex changes neither the area nor the neighbour",
        broken: (d) =>
          unless(
            d.rooms[0]?.area_m2 === 12 && d.rooms[0]?.adjacent.join() === "b",
            `area ${d.rooms[0]?.area_m2}, adjacent ${d.rooms[0]?.adjacent}`,
          ),
      },
    ],
    source: (p) =>
      plan(
        "Extra vertex",
        `  room id=a polygon ${p(0, 0)} ${p(2000, 0)} ${p(4000, 0)} ${p(4000, 3000)} ${p(0, 3000)} label "A" uses living
  room id=b at ${p(4000, 0)} size 3000x3000 label "B" uses bedroom
  walls from rooms exterior 200 partition 100
  door between a and b at 1500 from start width 800 swing into b
  door on b.right at center width 900
  window on b.top width 1200`,
      ),
  },
  {
    name: "ids-named-like-edges",
    why: "ids that are also edge, anchor and position words (`top`, `left`, `north`, `center`, `start`, `exterior`): `on top.left` and `between left and exterior` must read the id, not the word",
    claims: [
      {
        name: "the door named `exterior` joins `center` to the outside, and the door `in` joins `top` and `left`",
        broken: (d) => {
          const between = (id: string) => d.doors.find((x) => x.id === id)?.between.join();
          return unless(
            between("exterior") === "exterior,center" && between("in") === "top,left",
            `exterior: ${between("exterior")}, in: ${between("in")}`,
          );
        },
      },
    ],
    source: (p) =>
      plan(
        "Edge-named ids",
        `  room id=top at ${p(0, 0)} size 3000x3000 label "Top" uses living
  room id=left at ${p(3000, 0)} size 3000x3000 label "Left" uses bedroom
  room id=center at ${p(6000, 0)} size 3000x3000 label "Center" uses hall
  wall id=north exterior thickness 200 { ${p(0, 0)} ${p(9000, 0)} ${p(9000, 3000)} ${p(0, 3000)} close }
  wall id=start partition thickness 100 { ${p(3000, 0)} ${p(3000, 3000)} }
  wall id=end partition thickness 100 { ${p(6000, 0)} ${p(6000, 3000)} }
  door id=in on start at 50% width 800
  door id=out on end at 50% width 800
  door id=exterior on north at 7500 width 900
  window id=bottom on north at 1500 width 1200`,
      ),
  },
  {
    name: "open-wall-ends",
    why: "walls whose ends meet nothing: the building has no closed ring, so nothing is inside or outside and every face-based fact has no face to read",
    source: (p) =>
      plan(
        "Open ends",
        `  room id=a at ${p(0, 0)} size 4000x3000 label "A" uses living
  wall exterior thickness 200 { ${p(0, 0)} ${p(4000, 0)} ${p(4000, 2000)} }
  wall exterior thickness 200 { ${p(0, 500)} ${p(0, 3000)} ${p(3000, 3000)} }
  door on a.top at center width 900
  window on a.left at 1750 from start width 1000
  furniture sofa in a centered size 2000x900`,
      ),
  },
  {
    name: "top-level-lets",
    why: "sizes written as `let` names: the only kind of plan a `--set NAME=value` override, `impact --set` and `applyLetOverride` have anything to change, so without it those are refused on every row",
    claims: [
      {
        name: "two rooms of the size the lets give",
        broken: (d) =>
          unless(
            JSON.stringify(everyRoom(d).map((r) => [r.id, r.bbox.w, r.bbox.h])) === '[["a",3000,4000],["b",3000,4000]]',
            `rooms ${JSON.stringify(everyRoom(d).map((r) => [r.id, r.bbox.w, r.bbox.h]))}`,
          ),
      },
    ],
    source: (p) =>
      plan(
        "Lets",
        `  let w = 3000
  let d = 4000
  room id=a at ${p(0, 0)} size w x d label "A" uses living
  room id=b at (${p.x(0)} + w,${p.y(0)}) size w x d label "B" uses bedroom
  walls from rooms exterior 200 partition 100
  door between a and b at center width 800
  door on a.bottom at center width 900`,
      ),
  },
  {
    name: "counted-while",
    why: "a counted `while` loop: deprecated, still drawn, and the one thing `proveWhileFixes` and the `while` to `for` fix have to work on",
    claims: [
      {
        name: "the loop draws its three rooms",
        broken: (d) => unless(everyRoom(d).length === 3, `${everyRoom(d).length} rooms`),
      },
    ],
    source: (p) =>
      plan(
        "While",
        `  let i = 0
  while i < 3 {
    room at (${p.x(0)} + i * 3000,${p.y(0)}) size 3000x4000 label "W{i}"
    i = i + 1
  }
  walls from rooms exterior 200 partition 100
  door on room_1.bottom at center width 900`,
      ),
  },
  {
    name: "roofs-meeting-under-an-attic",
    why: "a main roof and a wing's roof that meet in two valleys, under a storey that stands in them: the only kind of plan `roofValleys`, `carriedRoofs` and the headroom facts have anything to measure",
    storeys: 2,
    claims: [
      {
        name: "the attic is a room of storey 2 and the storey below keeps its own",
        broken: (d) =>
          unless(
            JSON.stringify(d.levels?.map((l) => l.rooms.map((r) => r.id))) === '[["big"],["attic"]]',
            `rooms by storey ${JSON.stringify(d.levels?.map((l) => l.rooms.map((r) => r.id)))}`,
          ),
      },
    ],
    source: (p) =>
      plan(
        "Roofs",
        `  level 1 "Upper floor" height 2600 {
    wall id=main exterior thickness 300 { ${p(0, 5000)} ${p(10000, 5000)} ${p(10000, 13000)} ${p(0, 13000)} close }
    room id=big polygon ${p(0, 5000)} ${p(10000, 5000)} ${p(10000, 13000)} ${p(0, 13000)} label "Big"
    roof overhang 400 wall main ridge x pitch 45 eaves 1500
    wall id=wing exterior thickness 300 { ${p(3000, 0)} ${p(8000, 0)} ${p(8000, 5000)} ${p(3000, 5000)} close }
    roof overhang 400 wall wing ridge y pitch 45 eaves 2600
  }
  level 2 "Attic" height 6000 {
    room id=attic polygon ${p(0, 5000)} ${p(10000, 5000)} ${p(10000, 13000)} ${p(0, 13000)} label "Attic" uses living
    wall id=gw exterior thickness 300 { ${p(0, 5000)} ${p(0, 13000)} }
    wall id=ge exterior thickness 300 { ${p(10000, 5000)} ${p(10000, 13000)} }
    wall id=gn interior thickness 300 { ${p(0, 5000)} ${p(10000, 5000)} }
    wall id=gs interior thickness 300 { ${p(0, 13000)} ${p(10000, 13000)} }
  }`,
      ),
  },
  {
    name: "written-out-run-and-backward-fixture",
    why: "three columns written out at equal steps, and a WC with its back to the room: the only plan here `reroll` has a run to offer a loop for, and the only one with a lint warning that carries a fix to rank and apply",
    claims: [
      {
        name: "one room, one fixture and one door are reported",
        broken: (d) =>
          unless(
            d.rooms.length === 1 && d.furniture.length === 1 && d.doors.length === 1,
            `${d.rooms.length} rooms, ${d.furniture.length} pieces, ${d.doors.length} doors`,
          ),
      },
    ],
    source: (p) =>
      plan(
        "Run",
        `  room id=hall at ${p(0, 0)} size 3000x3000 label "Hall"
  walls from rooms exterior 200 partition 100
  door on hall.bottom at center width 900
  column at ${p(500, 500)} size 200x200
  column at ${p(1000, 500)} size 200x200
  column at ${p(1500, 500)} size 200x200
  furniture wc at ${p(100, 1300)} size 700x400 rotate 90`,
      ),
  },
];

/** A text of `n` characters that is no keyword and has no quote, brace or backslash. */
export const longText = (n: number): string => "abcdefghij".repeat(Math.ceil(n / 10)).slice(0, n);

export const SCALED: readonly ScaledRow[] = [
  {
    name: "long-chain",
    why: "n rooms in a row, each reached only through the one before: a path fact that lists every route, or a chain that prints itself once per link, grows with n squared or worse (the exit fact printed about 370 MB by a review's estimate)",
    grows: "count",
    // From 8: below about 20 rooms the sheet is large enough for every label, and past that each
    // room gets one warning. From 4 that threshold falls between the last two steps, where four
    // sizes cannot tell it from a square.
    sizes: [8, 16, 32, 64],
    source: (n, p) =>
      plan(
        "Long chain",
        `  for i in 0..${n} {
    room at (${p.x(0)} + i * 3000,${p.y(0)}) size 3000x3000 label "R{i}" uses hall
  }
  walls from rooms exterior 200 partition 100
  for i in 1..${n} {
    door at (${p.x(0)} + i * 3000,${p.y(1500)}) width 800
  }
  door at ${p(0, 1500)} width 900`,
      ),
  },
  {
    name: "ring",
    why: "4k+2 rooms (n = 4k) round a yard, each joined to both neighbours: every pair of rooms has two routes, so a walk without a visited set never ends and one that lists routes doubles per room",
    grows: "count",
    sizes: [4, 8, 16, 32],
    source: (n, p) => {
      // n is a multiple of 4: the top and bottom rows hold k+1 rooms each, the two sides k each.
      const k = n / 4;
      const w = (k + 1) * 3000;
      const h = (k + 2) * 3000;
      return plan(
        "Ring",
        `  for i in 0..${k + 1} {
    room at (${p.x(0)} + i * 3000,${p.y(0)}) size 3000x3000 label "T{i}" uses hall
    room at (${p.x(0)} + i * 3000,${p.y(h - 3000)}) size 3000x3000 label "B{i}" uses hall
  }
  for i in 1..${k + 1} {
    room at (${p.x(0)},${p.y(0)} + i * 3000) size 3000x3000 label "L{i}" uses hall
    room at (${p.x(w - 3000)},${p.y(0)} + i * 3000) size 3000x3000 label "E{i}" uses hall
  }
  wall exterior thickness 200 { ${p(0, 0)} ${p(w, 0)} ${p(w, h)} ${p(0, h)} close }
  wall exterior thickness 200 { ${p(3000, 3000)} ${p(w - 3000, 3000)} ${p(w - 3000, h - 3000)} ${p(3000, h - 3000)} close }
  for i in 1..${k + 1} {
    wall partition thickness 100 { (${p.x(0)} + i * 3000,${p.y(0)}) (${p.x(0)} + i * 3000,${p.y(3000)}) }
    wall partition thickness 100 { (${p.x(0)} + i * 3000,${p.y(h - 3000)}) (${p.x(0)} + i * 3000,${p.y(h)}) }
    door at (${p.x(0)} + i * 3000,${p.y(1500)}) width 800
    door at (${p.x(0)} + i * 3000,${p.y(h - 1500)}) width 800
  }
  for i in 1..${k + 2} {
    wall partition thickness 100 { (${p.x(0)},${p.y(0)} + i * 3000) (${p.x(3000)},${p.y(0)} + i * 3000) }
    wall partition thickness 100 { (${p.x(w - 3000)},${p.y(0)} + i * 3000) (${p.x(w)},${p.y(0)} + i * 3000) }
    door at (${p.x(1500)},${p.y(0)} + i * 3000) width 800
    door at (${p.x(w - 1500)},${p.y(0)} + i * 3000) width 800
  }
  door at ${p(1500, 0)} width 900`,
      );
    },
  },
  {
    name: "many-overlaps",
    why: "n rooms on one spot, each over all the others: every pair overlaps, so a warning or a fact per pair is n squared lines. Each is 6500 wide and 100 further along than the last, so up to 32 of them no edge of one lies on an edge of another: adjacency that appears only between rooms 40 apart would look like growth and be a threshold",
    grows: "count",
    sizes: [4, 8, 16, 32],
    source: (n, p) =>
      plan(
        "Many overlaps",
        `  for i in 0..${n} {
    room at (${p.x(0)} + i * 100,${p.y(0)} + i * 100) size 6500x6500 label "O{i}" uses living
    furniture sofa at (${p.x(500)} + i * 100,${p.y(500)}) size 2000x900
  }
  wall exterior thickness 200 { ${p(0, 0)} ${p(13000, 0)} ${p(13000, 13000)} ${p(0, 13000)} close }
  door at ${p(6500, 0)} width 900`,
      ),
  },
  {
    name: "long-argument",
    why: "one label, one title and one dimension text of n thousand characters: text a result echoes once is linear, text echoed per finding or per element is not (an `acc_id_prefix` printed about 520 MB by a review's estimate)",
    grows: "text",
    sizes: [8, 15, 30, 60],
    source: (n, p) =>
      plan(
        longText(n * 100),
        `  accDescr "${longText(n * 100)}"
  room id=a at ${p(0, 0)} size 3000x3000 label "${longText(n * 1000)}" uses bedroom
  room id=b at ${p(3000, 0)} size 3000x3000 label "B" uses hall
  walls from rooms exterior 200 partition 100
  door between a and b at 1500 from start width 800 swing into a
  door on b.right at center width 900
  dim ${p(0, 3000)}->${p(6000, 3000)} text "${longText(n * 100)}"`,
      ),
  },
];

/** Every plan of the table at one offset: the hand-written rows, then each scaled row at its middle size. */
export function hostilePlans(o: Offset = ORIGIN): { name: string; source: string; storeys: number }[] {
  const p = at(o);
  return [
    ...HOSTILE.map((r) => ({ name: r.name, source: r.source(p), storeys: r.storeys ?? 1 })),
    ...SCALED.map((r) => ({ name: `${r.name}×${r.sizes[1]}`, source: r.source(r.sizes[1], p), storeys: 1 })),
  ];
}

/** A source that cannot be drawn, with the one error `compile()` must answer it with. */
export interface BadRow {
  readonly name: string;
  readonly why: string;
  readonly source: string;
  /** The catalogued code of the error. */
  readonly code: string;
  /** Runs to the step budget (about half a second a call): only the work law runs it, not every reader. */
  readonly heavy?: true;
}

/**
 * Sources no reader can draw. Every reader is run over the light ones: it must not throw, must
 * answer the same twice, and every code in its answer must be in the catalogue
 * (`test/helpers/hostile-laws.ts`, law 6).
 */
export const BAD: readonly BadRow[] = [
  {
    name: "bad-syntax",
    why: "a statement cut off in the middle: the parser's own error, and no plan for anything after it",
    code: "E_PARSE",
    source: plan("Cut off", `  room id=a at ${at(ORIGIN)(0, 0)} size 3000x`),
  },
  {
    name: "bad-out-of-range",
    why: "a coordinate past the modelling range: it parses and evaluates, and must stop before geometry is built on it",
    code: "E_OUT_OF_RANGE",
    source: plan("Too far", "  room id=a at (99999999999,200000) size 3000x3000"),
  },
  {
    name: "bad-5000-parentheses",
    why: "an expression nested 5000 deep: a recursive reader overflows the stack on it unless the depth is counted",
    code: "E_PARSE",
    source: plan("Deep", `  room id=a at (${"(".repeat(5000)}1${")".repeat(5000)},200000) size 3000x3000`),
  },
  {
    name: "bad-door-width",
    why: "a door of no width: an error that carries a fix, which is what `codeActions` offers and nothing in a plan that compiles gives it",
    code: "E_DOOR_WIDTH",
    source: plan(
      "No width",
      `  room id=a at ${at(ORIGIN)(0, 0)} size 3000x3000\n  walls from rooms exterior 200 partition 100\n  door on a.bottom at center width 0`,
    ),
  },
  {
    name: "bad-endless-while",
    why: "a `while` whose condition never turns false: the loop's own count of turns ends it, long before the step budget",
    code: "E_WHILE_LIMIT",
    source: plan("Endless", "  let i = 0\n  while i < 1 { let z = i }\n  room id=a at (200000,200000) size 3000x3000"),
  },
  {
    name: "bad-runaway-loop",
    why: "two nested loops of 10^10 turns: only the step meter ends it, by count",
    code: "E_STEP_LIMIT",
    heavy: true,
    source: plan(
      "Runaway",
      "  for i in 0..100000 { for j in 0..100000 { let z = i + j } }\n  room id=a at (200000,200000) size 3000x3000",
    ),
  },
];
