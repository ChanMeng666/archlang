/** An opening `suggest` offers must not bring a warning about its own place (RM9.986), whichever way the plan is turned. */
import { describe as suite, expect, it } from "vitest";
import { compile, lint, suggestTopology, type SuggestOptions } from "../src/index.js";
import { resolvePlan } from "../src/resolve-full.js";

type XY = [number, number];
/** A plan that can be drawn in eight directions: positions along a named wall stay as they are. */
interface Plan {
  grid?: number;
  size: XY;
  thick: number;
  walls: Array<{ id: string; thick: number; from: XY; to: XY }>;
  /** Without names, each opening is written at its coordinates. */
  unnamed?: boolean;
  rooms: Array<[id: string, use: string, at: XY, size: XY]>;
  openings: Array<{ text: string; on: string; at: number | XY; tail: string; swing?: "in" | "out" }>;
  pieces?: Array<[kind: string, at: XY, size: XY]>;
}

const TURNS = [0, 1, 2, 3, 4, 5, 6, 7];
/** `turn` & 4 mirrors left to right first; then `turn` & 3 quarter turns about the origin. */
const turned = (turn: number, [x, y]: XY): XY => {
  let p: XY = [turn & 4 ? -x : x, y];
  for (let i = 0; i < (turn & 3); i++) p = [-p[1] + 0, p[0]];
  return [p[0] + 0, p[1] + 0];
};

function draw(p: Plan, turn: number): string {
  const at = (q: XY) => `(${turned(turn, q).join(",")})`;
  const box = ([x, y]: XY, [w, h]: XY) => {
    const [a, b] = [turned(turn, [x, y]), turned(turn, [x + w, y + h])];
    return `at (${Math.min(a[0], b[0])},${Math.min(a[1], b[1])}) size ${Math.abs(a[0] - b[0])}x${Math.abs(a[1] - b[1])}`;
  };
  const id = (name: string) => (p.unnamed ? "" : ` id=${name}`);
  const [w, h] = p.size;
  const lines = [
    `wall${id("shell")} exterior thickness ${p.thick} { ${at([0, 0])} ${at([w, 0])} ${at([w, h])} ${at([0, h])} close }`,
    ...p.walls.map((v) => `wall${id(v.id)} partition thickness ${v.thick} { ${at(v.from)} ${at(v.to)} }`),
    ...p.rooms.map(([name, use, a, s]) => `room id=${name} ${box(a, s)} uses ${use}`),
    ...p.openings.map((o) => {
      // A mirror turns the side `in` opens to, since each wall keeps its first point.
      const swing = o.swing && ` hinge left swing ${turn & 4 ? (o.swing === "in" ? "out" : "in") : o.swing}`;
      const place =
        typeof o.at === "number" ? `on ${o.on} at ${o.at} ${o.tail}` : `at ${at(o.at)} ${o.tail} wall ${o.on}`;
      return `${o.text} ${place}${swing ?? ""}`;
    }),
    ...(p.pieces ?? []).map(([kind, a, s], i) => `furniture ${kind} id=f${i} ${box(a, s)}`),
  ];
  return `plan "P" {\n  ${p.grid ? `grid ${p.grid}\n  ` : ""}${lines.join("\n  ")}\n}\n`;
}

const findings = (source: string, opts: SuggestOptions = {}) => {
  const c = compile(source);
  expect(c.errors, source).toEqual([]);
  const all = new Map<string, number>();
  for (const d of [...c.diagnostics, ...lint(source, opts)]) {
    // A room with no door at all has its own code. `suggest` answers both under one.
    const code = d.code === "W_ROOM_DISCONNECTED" ? "W_ROOM_UNREACHABLE" : (d.code ?? "");
    all.set(code, (all.get(code) ?? 0) + 1);
  }
  return all;
};

/** Every choice, pasted alone: its text, where it stands, and the warnings that are new. */
function offered(source: string, code: string, opts: SuggestOptions = {}) {
  const before = findings(source, opts);
  const hint = suggestTopology(source, opts).find((h) => h.code === code);
  return (hint?.candidates ?? []).map(({ insertText: text }) => {
    const edited = source.replace(/\}\s*$/, `${text}\n}\n`);
    const after = findings(edited, opts);
    expect(after.get(code) ?? 0, edited).toBeLessThan(before.get(code)!);
    const o = resolvePlan(edited).ir!.elements.filter((e) => e.kind === "door" || e.kind === "window");
    const last = o[o.length - 1]!;
    if (last.kind !== "door" && last.kind !== "window") throw new Error(edited);
    return {
      text,
      at: [last.at.x, last.at.y] as XY,
      gained: [...after].filter(([k, n]) => n > (before.get(k) ?? 0)).map(([k]) => k),
    };
  });
}

/** Two rooms side by side, 8000 x 4000, entered through the left one. */
const pair = (thick: number, pieces: Plan["pieces"] = []): Plan => ({
  size: [8000, 4000],
  thick,
  walls: [{ id: "v1", thick: 100, from: [4000, 0], to: [4000, 4000] }],
  rooms: [
    ["a", "circulation", [0, 0], [4000, 4000]],
    ["b", "bedroom", [4000, 0], [4000, 4000]],
  ],
  openings: [
    { text: "window", on: "shell", at: 7000, tail: "width 1200" },
    { text: "door", on: "shell", at: 2000, tail: "width 900" },
  ],
  pieces,
});

/** The plan, the warning, the place of the choice under test, and its text drawn as is and mirrored. */
const CASES: Array<[name: string, plan: Plan, code: string, at: XY, plain: string, mirrored: string]> = [
  [
    // Shell face 100 + a 100 nib = 200; the table starts at 1500. Middle of 200..1500: 850 of 4000.
    "clears the furniture on the far side of the wall",
    pair(200, [["table_round", [2900, 1500], [1000, 1000]]]),
    "W_ROOM_UNREACHABLE",
    [4000, 850],
    "door on v1 at 21.25% width 900",
    "door on v1 at 21.25% width 900",
  ],
  [
    // The entrance (16800 = 2000 along the left wall) opens 900 into the 1400 hall. So does the plain leaf at
    // the middle of v1, whose `in` side is the hall: it has to open the other way. Mirrored, `in` is the bedroom.
    "hangs the leaf clear of the next door's",
    {
      size: [5400, 4000],
      thick: 200,
      walls: [{ id: "v1", thick: 100, from: [1400, 0], to: [1400, 4000] }],
      rooms: [
        ["a", "circulation", [0, 0], [1400, 4000]],
        ["b", "bedroom", [1400, 0], [4000, 4000]],
      ],
      openings: [
        { text: "window", on: "shell", at: 3400, tail: "width 1200" },
        { text: "door", on: "shell", at: 16800, tail: "width 900", swing: "in" },
      ],
    },
    "W_ROOM_UNREACHABLE",
    [1400, 2000],
    "door on v1 at 50% width 900 hinge left swing out",
    "door on v1 at 50% width 900",
  ],
  [
    // Shell face 150 + a 100 nib = 250; the wardrobe starts at 1300. Middle: 775 of 4000, jamb at 325.
    "measures from the face of the wall it meets, not from the corner",
    pair(300, [
      ["wardrobe", [4050, 1300], [600, 1200]],
      ["wardrobe", [4050, 2500], [600, 1200]],
    ]),
    "W_ROOM_UNREACHABLE",
    [4000, 775],
    "door on v1 at 19.375% width 900",
    "door on v1 at 19.375% width 900",
  ],
  [
    // The island stands 850 off the top wall's face, short of the 914 a way out needs, so the free run there
    // is 0..2000 (or 4000..6000, which the wall reaches later). Middle: 1000 of the 17200 mm wall.
    "keeps the exit's own depth, from the wall's face",
    {
      size: [6000, 2600],
      thick: 300,
      walls: [],
      rooms: [["a", "living", [0, 0], [6000, 2600]]],
      openings: [],
      pieces: [["island", [2000, 1000], [2000, 600]]],
    },
    "W_NO_ENTRANCE",
    [1000, 0],
    "door on shell at 5.814% width 900",
    "door on shell at 5.814% width 900",
  ],
];

suite.each(CASES)("%s", (_name, plan, code, at, plain, mirrored) => {
  it.each(TURNS)("in direction %i", (turn) => {
    const source = draw(plan, turn);
    const choices = offered(source, code);
    expect(
      choices.flatMap((c) => c.gained),
      source,
    ).toEqual([]);
    const choice = choices.find((c) => c.text === (turn & 4 ? mirrored : plain));
    expect(choice, JSON.stringify(choices)).toBeDefined();
    const want = turned(turn, at);
    // A percentage keeps three decimals, so a place on a long wall is within a tenth of a millimetre.
    expect(Math.abs(choice!.at[0] - want[0]), source).toBeLessThan(0.1);
    expect(Math.abs(choice!.at[1] - want[1]), source).toBeLessThan(0.1);
  });
});

it.each(TURNS)("writes a place on the plan's grid, the same one in direction %i", (turn) => {
  // Half of 3050 is 1525, between the grid points 1500 and 1550. The wall starts at 0, so 1500 is the nearer.
  const unnamed: Plan = {
    grid: 50,
    size: [8000, 3050],
    thick: 200,
    unnamed: true,
    walls: [
      { id: "v1", thick: 100, from: [4000, 0], to: [4000, 3050] },
      { id: "v2", thick: 100, from: [7000, 0], to: [7000, 3050] },
    ],
    rooms: [
      ["a", "circulation", [0, 0], [4000, 3050]],
      ["b", "bedroom", [4000, 0], [3000, 3050]],
    ],
    openings: [
      { text: "window", on: "exterior", at: [5500, 0], tail: "width 1200" },
      { text: "door", on: "exterior", at: [2000, 0], tail: "width 900" },
    ],
  };
  const first = offered(draw(unnamed, turn), "W_ROOM_UNREACHABLE")[0]!;
  expect(first.text).toBe(`door at (${turned(turn, [4000, 1500]).join(", ")}) width 900`);
  expect(first.at).toEqual(turned(turn, [4000, 1500]));
  expect(first.gained).toEqual([]);
  // A named wall takes the same place as a share of its length: 1500 of 3050.
  const named: Plan = {
    ...unnamed,
    unnamed: false,
    openings: [
      { text: "window", on: "shell", at: 5500, tail: "width 1200" },
      { text: "door", on: "shell", at: 2000, tail: "width 900" },
    ],
  };
  const share = offered(draw(named, turn), "W_ROOM_UNREACHABLE")[0]!;
  expect(share.text).toBe("door on v1 at 49.18% width 900");
  expect(share.at).toEqual(turned(turn, [4000, 1500]));
});

it.each(TURNS)("offers no window where none fits in direction %i", (turn) => {
  // The bedroom's one outside edge runs from 2000 to 3400. Each partition takes 50, and a 300 mm wall keeps a
  // nib of 150: 2200..3200 is 1000 mm, and the window is 1200.
  const plan = (right: number): Plan => ({
    size: [6000, 4000],
    thick: 300,
    walls: [
      { id: "v1", thick: 100, from: [2000, 0], to: [2000, 4000] },
      { id: "v2", thick: 100, from: [right, 0], to: [right, 4000] },
      { id: "h1", thick: 100, from: [2000, 2000], to: [right, 2000] },
    ],
    rooms: [
      ["a", "circulation", [0, 0], [2000, 4000]],
      ["b", "bedroom", [2000, 0], [right - 2000, 2000]],
      ["c", "storage", [2000, 2000], [right - 2000, 2000]],
    ],
    openings: [
      { text: "door", on: "shell", at: 1000, tail: "width 900" },
      { text: "door", on: "v1", at: 1000, tail: "width 800" },
    ],
  });
  const source = draw(plan(3400), turn);
  expect(findings(source).has("W_BEDROOM_NO_WINDOW")).toBe(true);
  expect(offered(source, "W_BEDROOM_NO_WINDOW")).toEqual([]);
  // 200 mm more is just enough: 2200..3400, its middle 2800 of the 20000 mm wall.
  const [window] = offered(draw(plan(3600), turn), "W_BEDROOM_NO_WINDOW");
  expect(window).toMatchObject({ text: "window on shell at 14% width 1200", gained: [] });
});

/** One 6000 mm outside wall before one room, with a sofa far from it. */
const hallFront = (grid: string, use: string) => `plan "P" {
  grid ${grid}
  wall id=w exterior thickness 200 { (0,0) (6000,0) }
  room id=a at (0,0) size 6000x4000 uses ${use}
  furniture sofa at (2000,2400) size 2000x800
}`;

/** 900 on each grid, never narrower: 5 x 200, 4 x 250, 3 x 400, 2 x 500, and 6 in, which reads as 152: 6 x 152.
 *  The middle is 3000, or 2964 where the wall is drawn 39 x 152 long. It is half-way between two points of the 400
 *  grid (7 and 8 steps) and of the 152 one (19 and 20), and goes to the one the wall reaches first. */
it.each([
  ["200", 1000, 3000],
  ["250", 1000, 3000],
  ["400", 1200, 2800],
  ["500", 1000, 3000],
  ["6in", 912, 2888],
])("writes a door the width grid %s draws", (grid, width, x) => {
  const choices = offered(hallFront(grid, "living"), "W_NO_ENTRANCE");
  expect(choices).toHaveLength(1);
  expect(choices[0]!.text).toMatch(new RegExp(` width ${width}$`));
  expect(choices[0]!.at).toEqual([x, 0]);
  expect(choices[0]!.gained).toEqual([]);
});

/** 1200 on each grid: 5 x 250, 3 x 500, 8 x 152. */
it.each([
  ["250", 1250],
  ["500", 1500],
  ["6in", 1216],
])("writes a window the width grid %s draws", (grid, width) => {
  const choices = offered(hallFront(grid, "bedroom"), "W_BEDROOM_NO_WINDOW");
  expect(choices).toHaveLength(1);
  expect(choices[0]!.text).toMatch(new RegExp(` width ${width}$`));
  expect(choices[0]!.gained).toEqual([]);
});

const ACCESS: SuggestOptions = { profile: "accessibility-advisory" };

/** The profile asks 900 clear and 60 for leaf and stop: 960. That is 4 x 250 and 3 x 400. The plan without the sofa
 *  has nothing standing in it, and keeps the old words for its place. */
it.each([
  [250, 1000],
  [400, 1200],
])("keeps the width the rules ask of a door on grid %i", (grid, width) => {
  const full = hallFront(String(grid), "living");
  for (const source of [full, full.replace(/\n {2}furniture.*/, "")]) {
    const choices = offered(source, "W_NO_ENTRANCE", ACCESS);
    expect(choices).toHaveLength(1);
    expect(choices[0]!.text).toMatch(new RegExp(` width ${width}$`));
    expect(choices[0]!.gained).toEqual([]);
  }
});

it("does not let the grid draw a door under the width a ruleset asks, whatever its text says", () => {
  // 900 is drawn 800 on this grid. The default rules take that, and a rule of 850 does not.
  const source = hallFront("400", "living").replace(/\n {2}furniture.*/, "");
  expect(offered(source, "W_NO_ENTRANCE")[0]!.text).toBe("door on w at 50% width 900");
  expect(offered(source, "W_NO_ENTRANCE", { ruleset: { minDoorWidthMm: 850 } })[0]!.text).toMatch(/ width 1200$/);
});

/** A sofa `gap` from the face of a 3000 mm wall, drawn either way round so that `in` opens to each side. */
it.each([
  ["(0,0) (3000,0)", "out"],
  ["(3000,0) (0,0)", "in"],
])("keeps the floor the rules ask inside a way out, by the side the leaf opens to: wall %s", (ends, outward) => {
  const source = (gap: number) => `plan "P" {
    wall id=w exterior thickness 200 { ${ends} }
    room id=a at (0,0) size 3000x4000 uses living
    furniture sofa at (0,${100 + gap}) size 3000x900
  }`;
  const texts = (gap: number, opts: SuggestOptions) =>
    offered(source(gap), "W_NO_ENTRANCE", opts).map((c) => {
      expect(c.gained, c.text).toEqual([]);
      return c.text.replace(/^.* width \d+/, "");
    });
  // 1525 on the pull side, 1220 on the push side, and 914 by default. `in` needs no words.
  const push = outward === "in" ? "" : ` hinge left swing ${outward}`;
  expect(texts(1530, ACCESS)).toEqual([""]);
  expect(texts(1300, ACCESS)).toEqual([push]);
  expect(texts(1200, ACCESS)).toEqual([]);
  expect(texts(1200, {})).toEqual([""]);
  // `null` asks for no floor there. The leaf turns 900 about the wall's line, and the sofa is 950 from it.
  expect(texts(850, {})).toEqual([]);
  expect(texts(850, { ruleset: { exitApproachMm: null } })).toEqual([""]);
});

/** One 3000 mm outside wall before one room, and what stands on either side of it. */
const front = (...lines: string[]) => `plan "P" {
  wall id=w exterior thickness 200 { (0,0) (3000,0) }
  room id=a at (0,0) size 3000x4000 uses living
  ${lines.join("\n  ")}
}`;
const only = (source: string, opts: SuggestOptions) => {
  const choices = offered(source, "W_NO_ENTRANCE", opts);
  expect(choices.flatMap((c) => c.gained)).toEqual([]);
  return choices.map((c) => c.text);
};

it("keeps the swing clearance off a shut leaf on both sides of its wall", () => {
  // The sofa's pull side is short of 1525, so the leaf opens out. The wardrobe stands on the wall's other side, from
  // 1120: 150 off it is 970, whose middle is 485. Its jamb at 965 is clear, where the middle of 1120 would not be.
  const source = front("furniture wardrobe at (1120,100) size 1880x600", "furniture sofa at (0,1400) size 3000x900");
  expect(only(source, ACCESS)).toEqual(["door on w at 16.167% width 960 hinge left swing out"]);
});

it("keeps the swing clearance where the landing is as deep as the leaf", () => {
  // The leaf reaches 900 + 150 + 2 and the landing 100 + 1000. The sofa from 1100 less 150 is 950: its middle is 475.
  const source = front("furniture sofa at (1100,100) size 1900x900");
  const ruleset = { swingClearanceMm: 150, doorwayLandingMm: 1000 };
  expect(only(source, { ruleset })).toEqual(["door on w at 15.833% width 900"]);
  // No clearance asked: the middle of 1100.
  expect(only(source, { ruleset: { doorwayLandingMm: 1000 } })).toEqual(["door on w at 18.333% width 900"]);
});

it("keeps the landing the rules ask, deeper or shallower than the default", () => {
  // 950 off the wall's face: past the leaf (900 about the wall's line) and the 914 of a way out, and inside 1000.
  const deep = front("furniture sofa at (1100,1050) size 1900x900");
  expect(only(deep, {})).toEqual(["door on w at 50% width 900"]);
  expect(only(deep, { ruleset: { doorwayLandingMm: 1000 } })).toEqual(["door on w at 18.333% width 900"]);
  // Outside, 250 off the face along the whole wall: inside the default 300, past 100. The sofa is 860 off the face
  // inside, short of the 914 of a way out, so a door clears it only between 0 and 1100.
  const shallow = front("furniture bench at (0,-750) size 3000x400", "furniture sofa at (1100,960) size 1900x900");
  expect(only(shallow, {})).toEqual([]);
  expect(only(shallow, { ruleset: { doorwayLandingMm: 100 } })).toEqual(["door on w at 18.333% width 900"]);
});

it("leaves at a corner and beside a meeting wall the share of the thickness the rules ask for", () => {
  // Three times 200 from the corner is 600. The sofa starts at 1800: the middle is 1200. By the
  // default 1 the middle of the whole 1800 will do.
  const corner = front(
    "wall id=v exterior thickness 200 { (0,0) (0,4000) }",
    "furniture sofa at (1800,100) size 1200x900",
  );
  expect(only(corner, { ruleset: { minCornerNibRatio: 3 } })).toContain("door on w at 40% width 900");
  expect(only(corner, {})).toContain("door on w at 30% width 900");
  // The stub's face is at 850, and three times 200 past it is 1450. The middle to 3000 is 2225. By 0.5
  // the nib is 100, and the middle of 750 (the plant) to 3000, 1875, will do.
  const stub = front(
    "wall id=p partition thickness 100 { (800,0) (800,1000) }",
    "furniture plant at (0,100) size 750x300",
  );
  const at = (opts: SuggestOptions) => only(stub, opts)[0];
  expect(at({ ruleset: { junctionNibThicknessRatio: 3 } })).toBe("door on w at 74.167% width 900");
  expect(at({})).toBe("door on w at 62.5% width 900");
});

it("prefers a leaf that does not open over blocked floor of the way out", () => {
  // 1500 mm of door between 0 and the sofa at 1700: 100..1600. The plant covers 1350..1600 of the pull side's 1800
  // and leaves 1250 of the 1200 a wide door has to keep, so `in` would pass. `out` leaves the whole width.
  const source = front("furniture sofa at (1700,960) size 1300x900", "furniture plant at (1350,1600) size 350x250");
  const ruleset = { minDoorWidthMm: 1500, exitApproachPullMm: 1800 };
  // A leaf this wide is warned about whichever way it hangs.
  expect(offered(source, "W_NO_ENTRANCE", { ruleset })).toMatchObject([
    { text: "door on w at 28.333% width 1500 hinge left swing out", gained: ["W_LEAF_TOO_WIDE"] },
  ]);
  const inward = source.replace(/\}$/, "door on w at 28.333% width 1500\n}");
  expect(lint(inward, { ruleset }).map((d) => d.code)).not.toContain("W_EXIT_APPROACH_BLOCKED");
});

it("leaves beside a jamb the wall the rules ask for", () => {
  // The stub's face is at 3050. A door whose jamb needs 100 stands nearer to it than one whose jamb needs 400.
  const source = `plan "P" {
    wall id=w exterior thickness 200 { (0,0) (6000,0) }
    wall partition id=p thickness 100 { (3000,0) (3000,1000) }
    room id=a at (0,0) size 6000x4000 uses living
    furniture sofa at (2000,2400) size 2000x800
  }`;
  for (const minJunctionNibMm of [100, 400, 900]) {
    const choices = offered(source, "W_NO_ENTRANCE", { ruleset: { minJunctionNibMm } });
    expect(choices, String(minJunctionNibMm)).toHaveLength(1);
    expect(choices[0]!.gained).toEqual([]);
    expect(Math.abs(choices[0]!.at[0] - 3000)).toBeGreaterThanOrEqual(50 + minJunctionNibMm + 450);
  }
});

it("writes no leaf on a window where a `set` rule changes the doors", () => {
  // A stub meets the middle of the only outside wall, so the window moves to one side of it.
  const source = `plan "P" {
    grid 50
    set door(swing: out)
    wall exterior id=w thickness 200 { (0,0) (6000,0) }
    wall partition id=p thickness 100 { (3000,0) (3000,1000) }
    room id=a at (0,0) size 6000x4000 uses bedroom
    furniture sofa at (2000,2400) size 2000x800
  }`;
  const [window] = offered(source, "W_BEDROOM_NO_WINDOW");
  expect(window!.at[0]).not.toBe(3000);
  expect(window!.text).toMatch(/^window on w at [\d.]+% width 1200$/);
  expect(window!.gained).toEqual([]);
});

it.each([
  // The wall's face is 100 from its line, where this room starts: the sofa stands 950 from it, over the 914.
  ["a room drawn from the wall's face", "at (0,100) size 3000x3000", "sofa at (500,1050) size 2000x900"],
  // 850 from the face, but only as far as x = 600. The middle door runs from 1050 to 1950, where it is 1700.
  [
    "an outline that is no rectangle",
    "at (0,0) size 3000x3000",
    "counter polygon (0,950) (600,950) (600,1800) (3000,1800) (3000,2600) (0,2600)",
  ],
])("measures the floor of a way out as lint does: %s", (_name, room, piece) => {
  const source = `plan "P" {
    wall id=w exterior thickness 200 { (0,0) (3000,0) }
    room id=a ${room} uses living
    furniture ${piece}
  }`;
  const choices = offered(source, "W_NO_ENTRANCE");
  expect(choices.map((c) => [c.text, c.gained])).toEqual([["door on w at 50% width 900", []]]);
});

it("names both sides of a leaf where a `set` rule changes the plain one", () => {
  // Mirrored, `in` is the bedroom and clears the entrance's leaf. The rule makes the plain door open `out`.
  const [, plan] = CASES[1]!;
  const source = draw(plan, 4).replace("{\n", "{\n  set door(swing: out)\n");
  const first = offered(source, "W_ROOM_UNREACHABLE")[0]!;
  expect(first).toMatchObject({ text: "door on v1 at 50% width 900 hinge left swing in", gained: [] });
});

it("keeps every choice of a plan with no furniture and no door as it was", () => {
  // Each text warns about a corner when pasted: nothing stands in the plan to measure another place against.
  const source = `plan "P" {
    wall id=w exterior thickness 200 { (0,0) (1000,0) (1000,2000) (0,2000) close }
    room id=a at (0,0) size 1000x2000
  }`;
  const texts = (s: string) => suggestTopology(s).flatMap((h) => h.candidates.map((c) => c.insertText));
  expect(texts(source)).toEqual([
    "door on w at 33.333% width 900",
    "door on w at 83.333% width 900",
    "door on w at 8.333% width 900",
  ]);
  const furnished = source.replace("size 1000x2000", "size 1000x2000\n    furniture plant at (450,950) size 100x100");
  expect(texts(furnished)).not.toContain("door on w at 8.333% width 900");
});

/** The plan of RM9.1038: everything is on the grid, and the wardrobe stands where the longest run has its middle. */
it("offers the two clear places before the one behind a wardrobe on a coarse grid", () => {
  const source = `plan "W" {
  grid 250
  room id=b at (0,0) size 3500x2500 uses bedroom label "Bed"
  walls from rooms exterior 250 partition 250
  door id=d on b.left at center width 1000 swing out
  furniture wardrobe id=w in b anchor top-left flush size 1250x500
}
`;
  const choices = offered(source, "W_BEDROOM_NO_WINDOW");
  expect(choices).toHaveLength(3);
  for (const c of choices) expect(c.text).toMatch(/ width 1250$/);
  expect(choices.map((c) => c.gained)).toEqual([[], [], ["W_FURNITURE_OVER_WINDOW"]]);
});

it("writes a door under a stricter ruleset as wide as a coarse grid draws it", () => {
  const source = `plan "G" {
  grid 400
  room id=a at (0,0) size 4000x4000 uses living label "A"
  room id=b at (4000,0) size 4000x4000 uses office label "B"
  walls from rooms exterior 400 partition 400
  door id=d on a.left at center width 1200 swing out
}
`;
  const choices = offered(source, "W_ROOM_UNREACHABLE", { ruleset: { minPathClearWidthMm: 800 } });
  expect(choices[0]!.text).toMatch(/^door on partition at 50% width 1200/);
  expect(choices[0]!.gained).toEqual([]);
});
