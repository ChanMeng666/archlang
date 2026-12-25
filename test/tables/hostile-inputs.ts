/**
 * The hostile-input table (card RM9.580): small plans that are awkward on purpose, and plans grown
 * by a count. `test/hostile-inputs-*.test.ts` and `packages/mcp/test/hostile-inputs.test.ts` run
 * every public function, every `describe` fact, every CLI flag and every MCP tool parameter over
 * each row (`test/helpers/hostile-laws.ts` has the laws).
 *
 * Each row writes its plan through {@link At}, so the same plan can be printed moved by a whole
 * number of millimetres. Every coordinate is padded to one width: the moved source has the same
 * length, the same lines and the same byte spans, so the only thing a result may differ by is the
 * move itself.
 *
 * To add a row: write the plan, say in `why` what makes it awkward, and name the review finding
 * or source line it came from when there is one.
 */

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
 * number that moved by one of them moved because the plan did.
 */
export const MOVE: Offset = { x: 73_000, y: 41_000 };

/** The width every written coordinate is padded to. */
const PAD = 8;

/** Writes absolute plan positions for one {@link Offset}. */
export interface At {
  /** `(x, y)` moved by the offset. */
  (x: number, y: number): string;
  /** A moved x alone, for an expression (`${at.x(0)} + i * 3000`). */
  x(v: number): string;
  /** A moved y alone. */
  y(v: number): string;
}

/** The {@link At} for one offset. */
export function at(o: Offset): At {
  const pad = (v: number): string => String(v).padStart(PAD, " ");
  const f = ((x: number, y: number) => `(${pad(x + o.x)},${pad(y + o.y)})`) as At;
  f.x = (v) => pad(v + o.x);
  f.y = (v) => pad(v + o.y);
  return f;
}

export interface HostileRow {
  /** A short name, unique in the table; it names the row in a failure. */
  readonly name: string;
  /** What makes this plan awkward, and where the case came from. */
  readonly why: string;
  /** The plan, written at an offset. */
  readonly source: (p: At) => string;
  /** The ids the plan writes or derives that a result must be able to name; checked against the parse. */
  readonly storeys?: number;
}

/** A plan grown by a count: the same shape at every size. */
export interface ScaledRow {
  readonly name: string;
  readonly why: string;
  /** The plan with `n` repetitions. */
  readonly source: (n: number, p: At) => string;
  /** The sizes the growth law compares, each double the one before. */
  readonly sizes: readonly [number, number, number];
}

const plan = (title: string, body: string): string => `plan "${title}" {\n  units mm\n  grid 100\n${body}\n}\n`;

export const HOSTILE: readonly HostileRow[] = [
  {
    name: "empty-label",
    why: 'label "" is a written label with no characters, not a missing one: a reader that tests the label for truth reads the room as unnamed (review of 2026-12-25)',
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
    source: (p) =>
      plan(
        "Same label",
        `  room id=b1 at ${p(0, 0)} size 3000x3000 label "Bedroom" uses bedroom
  room id=b2 at ${p(3000, 0)} size 3000x3000 label "Bedroom" uses bedroom
  room id=b3 at ${p(6000, 0)} size 3000x3000 label "Bedroom" uses bedroom
  room id=h at ${p(0, 3000)} size 9000x1500 label "Hall" uses hall
  walls from rooms exterior 200 partition 100
  door between b1 and h at 1500 from start width 800 swing into b1
  door between b2 and h at 4500 from start width 800 swing into b2
  door between b3 and h at 7500 from start width 800 swing into b3
  door on h.bottom at center width 900`,
      ),
  },
  {
    name: "component-twice-mirrored",
    why: "one component placed twice, once mirrored: every id exists twice under an instance prefix, and its wall is named `north`, an edge name (a component wall `id=north` was read as the room's edge; review of 2026-12-25)",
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
    door on spine.top at 1500 + i * 3000 from start width 800
  }
  door on spine.bottom at center width 1000`,
      ),
  },
  {
    name: "second-storey",
    why: "two storeys with the same ids on each and a shared stair: a reader of the top-level keys sees only the lowest storey",
    storeys: 2,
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
    source: (p) =>
      plan(
        "Courtyard",
        `  room id=n at ${p(0, 0)} size 9000x3000 label "North" uses living
  room id=w at ${p(0, 3000)} size 3000x3000 label "West" uses kitchen
  room id=e at ${p(6000, 3000)} size 3000x3000 label "East" uses bedroom
  room id=s at ${p(0, 6000)} size 9000x3000 label "South" uses hall
  walls from rooms exterior 200 partition 100
  door between n and w at 1500 from start width 800 swing into w
  door between n and e at 7500 from start width 800 swing into e
  door between w and s at 1500 from start width 800 swing into w
  door id=yard on n.bottom at 4500 from start width 900
  door id=front on s.bottom at center width 900
  window on w.right width 1200
  window on e.left width 1200`,
      ),
  },
  {
    name: "polygon-extra-vertex",
    why: "a rectangle written as a polygon with one more vertex in the middle of an edge: five vertices, four sides, and an edge index that no longer matches a side",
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
];

/** A text of `n` characters that is no keyword and has no quote, brace or backslash. */
export const longText = (n: number): string => "abcdefghij".repeat(Math.ceil(n / 10)).slice(0, n);

export const SCALED: readonly ScaledRow[] = [
  {
    name: "long-chain",
    why: "n rooms in a row, each reached only through the one before: a path fact that lists every route, or a chain that prints itself once per link, grows with n squared or worse (the exit fact printed about 370 MB by a review's estimate)",
    sizes: [8, 16, 32],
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
    why: "n rooms round a yard, each joined to both neighbours: every pair of rooms has two routes, so a walk without a visited set never ends and one that lists routes doubles per room",
    sizes: [8, 16, 32],
    source: (n, p) => {
      // n is a multiple of 4: n/4 rooms a side, the corners belonging to the top and bottom rows.
      const k = n / 4;
      const side = (k + 1) * 3000;
      return plan(
        "Ring",
        `  for i in 0..${k + 1} {
    room at (${p.x(0)} + i * 3000,${p.y(0)}) size 3000x3000 label "T{i}" uses hall
    room at (${p.x(0)} + i * 3000,${p.y(side)}) size 3000x3000 label "B{i}" uses hall
  }
  for i in 1..${k + 1} {
    room at (${p.x(0)},${p.y(0)} + i * 3000) size 3000x3000 label "L{i}" uses hall
    room at (${p.x(side - 3000)},${p.y(0)} + i * 3000) size 3000x3000 label "E{i}" uses hall
  }
  walls from rooms exterior 200 partition 100
  for i in 1..${k + 1} {
    door at (${p.x(0)} + i * 3000,${p.y(1500)}) width 800
    door at (${p.x(0)} + i * 3000,${p.y(side + 1500)}) width 800
    door at (${p.x(1500)},${p.y(0)} + i * 3000) width 800
    door at (${p.x(side - 1500)},${p.y(0)} + i * 3000) width 800
  }
  door at (${p.x(1500)},${p.y(side + 3000)}) width 800
  door at (${p.x(side - 1500)},${p.y(side + 3000)}) width 800
  door at ${p(1500, 0)} width 900`,
      );
    },
  },
  {
    name: "many-overlaps",
    why: "n rooms on one spot, each over all the others: every pair overlaps, so a warning or a fact per pair is n squared lines",
    sizes: [8, 16, 32],
    source: (n, p) =>
      plan(
        "Many overlaps",
        `  for i in 0..${n} {
    room at (${p.x(0)} + i * 100,${p.y(0)} + i * 100) size 4000x3000 label "O{i}" uses living
    furniture sofa at (${p.x(500)} + i * 100,${p.y(500)}) size 2000x900
  }
  wall exterior thickness 200 { ${p(0, 0)} ${p(8000, 0)} ${p(8000, 7000)} ${p(0, 7000)} close }
  door at ${p(4000, 0)} width 900`,
      ),
  },
  {
    name: "long-argument",
    why: "one label, one title and one dimension text of n thousand characters: text a result echoes once is linear, text echoed per finding or per element is not (an `acc_id_prefix` printed about 520 MB by a review's estimate)",
    sizes: [15, 30, 60],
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
