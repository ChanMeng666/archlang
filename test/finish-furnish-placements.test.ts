/** Furnish checks the walk and the solid floor and explains each use it leaves out (RM9.709–710). */
import { expect, it, vi } from "vitest";
import * as defining from "../src/lint/defining.js";
import { furnishStage } from "../src/furnish.js";
import { compile, describe, finish, lint } from "../src/index.js";

const plan = (...lines: string[]) => ['plan "P" {', ...lines, "}"].join("\n");
const room = (size: string, uses: string) => `room id=r at (0,0) size ${size} uses ${uses}`;
const walls = "walls from rooms exterior 200 partition 100";
const furnish = (source: string) => {
  expect(compile(source).errors).toEqual([]);
  return finish(source, { only: "furnish" });
};

const path = (width: number) =>
  plan(
    room(`${width}x6000`, "dining"),
    `room id=s below r size ${width}x2000 uses hall`,
    walls,
    "door on r.top at center width 900 swing outward",
    "door between r and s at center width 750 swing into s",
  );

const narrow = path(1700);
const sealed = narrow.slice(0, -1) + "furniture dining_table in r anchor center size 1500x1800 rotate 90\n}";

it.each([
  ["empty", narrow],
  ["blocked", sealed],
] as const)("counts one narrow walk in the %s plan", (_, source) => {
  expect(compile(source).errors).toEqual([]);
  expect(lint(source).filter((d) => d.code === "W_PATH_TOO_NARROW")).toHaveLength(1);
});

it("distinguishes a 690 mm walk from a complete seal", () => {
  expect(describe(narrow).circulation?.rooms.find((r) => r.roomId === "s")?.bottleneckClearWidthMm).toBe(690);
  expect(describe(sealed).circulation?.blocked).toContainEqual({ roomId: "s", widestWayInMm: 0 });
});

it("keeps a narrow walk to the hall passable even when its warning count would stay the same", () => {
  const result = finish(narrow, { only: "furnish" });
  expect(result.source).toBe(narrow);
  expect(result.unresolved.find((n) => n.room === "r")?.codes).toContain("W_PATH_TOO_NARROW");
});

it("allows a table that leaves the same narrow doorway usable", () => {
  const result = furnish(path(5000));
  expect(result.source).toContain("furniture dining_table");
  expect(describe(result.source).circulation?.rooms.find((r) => r.roomId === "s")?.bottleneckClearWidthMm).toBe(690);
});

const dining = room("3000x3000", "dining");
const partition = (thickness: number, ends = "(300,1500) (2700,1500)") =>
  `wall id=w partition thickness ${thickness} { ${ends} }`;

it.each([1, 29, 30, 31])("keeps a dining table off a %i mm partition", (thickness) => {
  const source = plan(dining, partition(thickness));
  expect(furnish(source).source).toBe(source);
});

it.each([
  "(1500,2700) (1500,300)",
  "(2700,1500) (300,1500)",
  "(300,300) (2700,2700)",
  "(300,1500) arc (2700,1500) radius 3000",
])("uses the actual wall segment %s in either direction", (ends) => {
  const source = plan(dining, partition(30, ends));
  expect(furnish(source).source).toBe(source);
});

it("allows contact at an open wall end and rejects a small overlap", () => {
  const table = (end: number) => furnish(plan(dining, partition(30, `(0,1500) (${end},1500)`))).changes[0]?.text;
  expect(table(600)).toContain("1800x1500");
  expect(table(601)).toContain("1500x1800");
});

it("keeps a millimetre of solid at the end of a wall with a distant opening", () => {
  const source = plan(dining, partition(30, "(0,1500) (601,1500)"), "opening on w at 200 width 200");
  expect(furnish(source).changes[0]?.text).toContain("1500x1800");
});

it("does not put back a demolished partition", () => {
  const source = plan(dining, partition(30).replace("30 {", "30 status demolish {"));
  expect(furnish(source).changes[0]?.text).toContain("1800x1500");
});

it("keeps the same room id independent on two floors", () => {
  const result = furnish(plan("level 0 {", dining, "}", "level 1 {", dining, partition(30), "}"));
  expect(result.changes.map((c) => c.level)).toEqual([0]);
  expect(result.unresolved).toContainEqual(expect.objectContaining({ room: "r", level: 1 }));
});

it.each([0, 900, 1600])("keeps the wall under a window with sill %i solid for placement", (sill) => {
  const source = plan(dining, partition(100), `window on w at center width 2000 sill ${sill}`);
  expect(furnish(source).source).toBe(source);
});

it("keeps the solid between two cased openings on the same segment", () => {
  const source = plan(
    room("6000x3000", "dining"),
    partition(30, "(0,1500) (6000,1500)"),
    "opening on w at 700 width 800",
    "opening on w at 5300 width 800",
  );
  expect(furnish(source).source).toBe(source);
});

it("leaves an authored table alone and does not change the lint tolerance", () => {
  const source = plan(dining, partition(30), "furniture dining_table in r anchor center size 1800x1500 rotate 0");
  expect(furnish(source).source).toBe(source);
  expect(lint(source).map((d) => d.code)).not.toContain("W_FURNITURE_WALL_COLLISION");
});

it.each([
  ["right-of", "left"],
  ["left-of", "right"],
] as const)("keeps the only walk to the hall %s the dining room", (dir, entry) => {
  const src = plan(
    room("6000x1700", "dining"),
    `room id=s ${dir} r size 2000x1700 uses hall`,
    walls,
    `door on r.${entry} at center width 900 swing outward`,
    "door between r and s at center width 750 swing into s",
  );
  expect(describe(src).circulation?.rooms.find((r) => r.roomId === "s")?.bottleneckClearWidthMm).toBe(690);
  expect(furnish(src).source).toBe(src);
});

it("protects the measured width even within the same advisory range", () => {
  const src = path(2500).replace("width 750", "width 900");
  const width = (s: string) => describe(s).circulation?.rooms.find((r) => r.roomId === "s")?.bottleneckClearWidthMm;
  expect(width(src)).toBe(840);
  expect(width(src.slice(0, -1) + "furniture dining_table in r anchor center size 1500x1800 rotate 90\n}")).toBe(700);
  expect(width(furnish(src).source)).toBe(840);
});

it("keeps the remaining gap on a walk that already stops short", () => {
  const src = plan(
    "room id=u at (0,0) size 2100x6000 uses hall",
    "room id=r below u size 2100x6000 uses dining",
    "room id=s below r size 2100x2000 uses storage",
    walls,
    "door on u.top at center width 900 swing outward",
    "door between u and r at center width 900 swing into u",
    "door between r and s at center width 900 swing into s",
    "furniture dining_table in u anchor center size 1200x1500 rotate 0",
  );
  const gap = (s: string) => describe(s).circulation?.blocked?.find((r) => r.roomId === "s")?.widestWayInMm;
  expect(gap(src)).toBe(500);
  expect(gap(src.slice(0, -1) + "furniture dining_table in r anchor center size 1500x1800 rotate 90\n}")).toBe(200);
  expect(gap(furnish(src).source)).toBe(500);
});

it("judges a kitchen by its own back door while the main walk stays open", () => {
  const src = plan(
    "north up",
    "site { street north }",
    room("2500x6000", "dining"),
    "room id=s below r size 2500x2600 uses kitchen",
    "room id=t left-of r size 2200x2000 uses storage",
    walls,
    "door id=front on r.top at center width 1000 swing outward",
    "door between r and s at center width 1000 swing into s",
    "door id=back on s.bottom at center width 1000 swing outward",
    "door between r and t at center width 750 swing into t",
    "furniture kitchen_sink in s anchor top-left size 500x500",
  );
  const result = furnish(src);
  expect(result.source).toContain("dining_table in r anchor center size 1500x1800 rotate 90");
  const facts = describe(result.source).circulation?.rooms;
  expect(facts?.find((r) => r.roomId === "s")).toMatchObject({ entranceId: "back", bottleneckClearWidthMm: 940 });
  expect(facts?.find((r) => r.roomId === "t")?.bottleneckClearWidthMm).toBe(690);
});

const twoBaths = (width: number) =>
  plan(
    room("3600x4500", "bedroom"),
    "room id=a at (-2000,0) size 2000x4500 uses bath",
    "room id=b at (3600,0) size 2000x4500 uses bath",
    walls,
    "door on r.bottom at center width 1000 swing outward",
    "door between r and a at 2900 from start width 750 swing into a",
    `door between r and b at 2900 from start width ${width} swing into b`,
    "furniture wc in a anchor top-left flush",
    "furniture wc in b anchor top-right flush",
  );

it("keeps a bed when the new nearest bath is just as accessible", () => {
  const src = twoBaths(750);
  const route = (s: string) => describe(s).circulation?.routes[0];
  expect(route(src)).toMatchObject({ fromRoomId: "r", toRoomId: "a", bottleneckClearWidthMm: 690 });
  const result = furnish(src);
  expect(result.source).toContain("bed in r anchor top-left flush size 1500x2000");
  expect(route(result.source)).toMatchObject({ fromRoomId: "r", toRoomId: "b", bottleneckClearWidthMm: 690 });
});

it("protects the bedroom's route when a narrower bath becomes nearest", () => {
  const src = twoBaths(700);
  const route = (s: string) => describe(s).circulation?.routes.find((r) => r.fromRoomId === "r");
  const proposed =
    src.slice(0, -1) +
    [
      "furniture bed in r anchor top-left flush size 1500x2000 rotate 0",
      "furniture wardrobe in r anchor top-right flush size 1800x600 rotate 0",
      "}",
    ].join("\n");
  expect(compile(proposed).errors).toEqual([]);
  expect(route(src)).toMatchObject({ toRoomId: "a", bottleneckClearWidthMm: 690 });
  expect(route(proposed)).toMatchObject({ toRoomId: "b", bottleneckClearWidthMm: 640 });
  expect(route(furnish(src).source)?.bottleneckClearWidthMm).toBe(690);
});

// Split each long side so the tub can only be backed by a short side.
// Its exact fit produces a fractional offset in either wall direction.
function bathroom(edge: number, t: number, reverse: boolean): string {
  const span = 1700 + t;
  const [w, d] = edge % 2 ? ([3100, span] as const) : ([span, 3100] as const);
  const corners = [
    [0, 0],
    [w, 0],
    [w, d],
    [0, d],
  ];
  const lines = corners.flatMap((a, i) => {
    const b = corners[(i + 1) % 4]!;
    const wall = (suffix: string, p: number[], q: number[]) =>
      `wall id=w${i}${suffix} partition thickness ${t} { (${reverse ? q : p}) (${reverse ? p : q}) }`;
    if (i % 2 === edge % 2) return [wall("", a, b)];
    const split = edge === 0 || edge === 3 ? 1500 : 1600;
    const mid = i % 2 ? [a[0]!, split] : [split, a[1]!];
    return [wall("a", a, mid), wall("b", mid, b)];
  });
  return plan(room(`${w}x${d}`, "bath"), ...lines);
}
for (const thickness of [115, 114.3])
  for (const reverse of [false, true])
    it.each([0, 1, 2, 3])(`allows a rounded tub offset on edge %i (wall ${thickness}, reversed ${reverse})`, (edge) => {
      const result = furnish(bathroom(edge, thickness, reverse));
      expect(result.source).toContain(
        `bathtub against wall w${edge} offset ${Math.round(850 + thickness / 2)} side ${reverse ? "right" : "left"} in r`,
      );
      expect(compile(result.source).errors).toEqual([]);
    });

it.each(["(1500,0) (1500,6000)", "(1500,6000) (1500,0)"])(
  "uses the vertical run of %s for glazing and openings",
  (ends) => {
    const src = room("3000x6000", "dining");
    for (const openings of [
      ["window on w at center width 2000 sill 900"],
      ["opening on w at 700 width 800", "opening on w at 5300 width 800"],
    ]) {
      const s = plan(src, partition(30, ends), ...openings);
      expect(furnish(s).source).toBe(s);
    }
  },
);

it("keeps the middle of the table off a placed component's partition", () => {
  const s = plan("component screen() {", partition(30), "}", dining, "place screen() as divider at (0,3000) mirror y");
  expect(furnish(s).source).toBe(s);
});

it("keeps the table off an upstairs void", () => {
  const src = plan(
    "level 0 {",
    "room id=g at (0,0) size 3000x3000 uses hall",
    "}",
    "level 1 {",
    dining,
    "void id=v at (1000,1000) size 1000x1000",
    "}",
  );
  expect(furnish(src).source).toBe(src);
});

// Each kitchen has a rejected proposal and separate attempts. Keep the
// same number of segments, either outside the rooms or along their top edges.
function wallChecks(near: boolean, divider: boolean, upstairs = false) {
  const points = Array.from({ length: 101 }, (_, i) =>
    near ? `(${i % 2 ? 94995 : 5},1+j*4+${i}/50)` : `(${i * 40},6000+j*50)`,
  ).join(" ");
  const kitchens = Array.from({ length: 19 }, (_, i) => `room id=k${i} at (${i * 5000},0) size 5000x4000 uses kitchen`);
  const src = plan(
    ...(upstairs ? [`level 0 { ${dining} }`, "level 1 {"] : []),
    "for j in 0..20 {",
    `wall partition thickness 1 { ${points} }`,
    "}",
    ...kitchens,
    `room id=r at (95000,0) size 4000x4000 uses ${upstairs ? "bedroom" : "dining"}`,
    ...(divider ? [partition(30, "(95000,2000) (99000,2000)")] : []),
    walls,
    ...(upstairs ? ["}"] : []),
  );
  let submitted = false;
  const result = furnishStage(src, {}, (candidate) => {
    if (candidate.includes("dining_table")) submitted = true;
    return { errors: false, codes: new Map(candidate.includes("kitchen_sink") ? [["W_TEST_BLOCK", 1]] : []) };
  });
  expect(result.rooms).toBe(kitchens.length + (upstairs ? 2 : 1));
  return { result, submitted };
}

it("keeps the table in the unobstructed dining room", () => {
  const { result } = wallChecks(false, false);
  expect(result.changes.find((c) => c.room === "r")?.text).toContain("dining_table");
  expect(result.unresolved.filter((n) => n.room === "r")).toEqual([]);
});

it("still checks the dining room partition after ignoring distant walls", () => {
  const { result, submitted } = wallChecks(false, true);
  expect(submitted).toBe(false);
  expect(result.changes.some((c) => c.room === "r")).toBe(false);
  expect(result.unresolved.find((n) => n.room === "r")?.reason).toContain("wall");
});

it("defers the dining table to the ordinary checks when the wall allowance is spent", () => {
  const { result, submitted } = wallChecks(true, true);
  expect(submitted).toBe(true);
  expect(result.changes.find((c) => c.room === "r")?.text).toContain("dining_table in r anchor center");
  expect(result.unresolved.filter((n) => n.reason.includes("wall check was incomplete"))).toMatchObject([
    {
      stage: "furnish",
      room: "r",
      reason:
        'The extra wall check was incomplete for piece 1 (`dining_table`) in "r". Check its footprint against the walls before using this layout.',
    },
  ]);
});

it("identifies each retained piece on its own floor and distinguishes the front strip", () => {
  const { result } = wallChecks(true, false, true);
  expect(result.changes.map((c) => [c.level, c.text])).toEqual([
    [0, "furniture dining_table in r anchor center size 1800x1500 rotate 0"],
    [1, "furniture bed in r anchor top-left flush size 1500x2000 rotate 0"],
    [1, "furniture wardrobe in r anchor top-right flush size 1800x600 rotate 0"],
  ]);
  expect(result.unresolved.filter((n) => n.reason.includes("wall check was incomplete"))).toMatchObject([
    { level: 1, room: "r", reason: expect.stringMatching(/piece 1 .*bed.*level 1.*its footprint against/) },
    {
      level: 1,
      room: "r",
      reason: expect.stringMatching(/piece 2 .*wardrobe.*level 1.*its footprint and the space in front/),
    },
  ]);
});

it("does not ask for a wall check on a floor with no wall", () => {
  const result = furnish(plan(dining));
  expect(result.changes.map((c) => c.text)).toEqual([
    "furniture dining_table in r anchor center size 1800x1500 rotate 0",
  ]);
  expect(result.unresolved).toEqual([]);
});

const gridWalls = "walls from rooms exterior 200 partition 200";
it.each([
  [
    plan("grid 200", room("1600x1400", "office"), gridWalls),
    "desk",
    "top-left flush size 1200x600 rotate 0",
    "W_GRID_SNAPPED",
  ],
  [
    plan(
      room("1800x3000", "bedroom"),
      walls,
      "window on r.top width 1200 sill 0",
      "window on r.bottom width 1200 sill 1600",
    ),
    "bed",
    "bottom-left flush size 1500x2000 rotate 180",
    "W_FURNITURE_OVER_WINDOW",
  ],
])("reports the three individual trials for %s", (source, piece, position, code) => {
  const result = furnish(source);
  expect(result.source).toBe(source);
  expect(result.unresolved[0]?.codes).toContain(code);
  expect(result.unresolved[0]?.reason).toContain(`tried 3 positions for the required \`${piece}\``);
  expect(result.unresolved[0]?.reason).not.toContain("no position");
  const witness = source.slice(0, -1) + `furniture ${piece} in r anchor ${position}\n}`;
  expect(compile(witness).diagnostics).toEqual([]);
  for (const profile of [undefined, "accessibility-advisory"]) {
    const codes = (s: string) =>
      lint(s, profile ? { profile } : {})
        .map((d) => d.code)
        .sort();
    expect(codes(witness)).toEqual(codes(source));
  }
});

it("names the half-edge cutoff when a shorter wall would support the kitchen", () => {
  const kitchen = (length: number) => plan(room("6000x2500", "kitchen"), partition(100, `(0,0) (${length},0)`));
  const reason = furnish(kitchen(2800)).unresolved[0]?.reason;
  expect(reason).toContain("at least half");
  expect(reason).not.toContain("has no wall behind");
  expect(furnish(kitchen(3000)).source).toContain("furniture kitchen_sink against wall w");
});

it("names the desk omitted at the eight-piece limit on the first pass", () => {
  const result = furnish(plan(room("5000x5000", "kitchen bedroom living office"), walls));
  expect(result.changes).toHaveLength(9);
  expect(result.source).not.toContain("furniture desk");
  expect(result.unresolved).toHaveLength(1);
  expect(result.unresolved[0]?.reason).toMatch(/office.*desk.*8/);
  expect(result.unresolved[0]?.codes).toBeUndefined();
  expect(furnish(result.source).source).toBe(result.source);
});

it("explains both uses in an empty room", () => {
  const { unresolved } = furnish(plan(room("1300x1300", "living office"), walls));
  expect(unresolved.map((n) => n.reason)).toEqual([
    expect.stringMatching(/living.*sofa/),
    expect.stringMatching(/office.*desk/),
  ]);
});

it("keeps a desk trial's code off the bed ruled out by geometry", () => {
  const { unresolved } = furnish(plan("grid 200", room("1600x1600", "bedroom office"), gridWalls));
  expect(unresolved).toHaveLength(2);
  expect(unresolved[0]?.reason).toMatch(/bedroom.*`bed`/);
  expect(unresolved[0]?.codes).toBeUndefined();
  expect(unresolved[1]?.reason).toMatch(/office.*desk/);
  expect(unresolved[1]?.codes).toEqual(["W_GRID_SNAPPED"]);
});

it("names each use sharing a required item only when it is missing", () => {
  const notes = (size: string) => furnish(plan(room(size, "bath wc"), walls)).unresolved.map((n) => n.reason);
  expect(notes("800x800")).toEqual([expect.stringMatching(/bath.*wc/), expect.stringMatching(/wc.*basin/)]);
  expect(notes("4000x4000")).toEqual([]);
});

it("distinguishes a column from absent doors and earlier pieces", () => {
  const office = room("1600x1000", "office");
  const result = furnish(plan(office, walls, "column at (700,400) size 200x200"));
  expect(result.changed).toBe(false);
  expect(result.unresolved[0]?.reason).toMatch(/desk.*column/);
  expect(result.unresolved[0]?.reason).not.toMatch(/doors|pieces before/);
  expect(furnish(plan(office, walls)).changes[0]?.text).toContain("desk");
});

it("names the sink and stove run when only the sink fits", () => {
  const kitchen = room("1300x1400", "kitchen");
  const wall = partition(100, "(0,0) (1300,0)");
  const result = furnish(plan(kitchen, wall));
  expect(result.changed).toBe(false);
  expect(result.unresolved[0]?.reason).toMatch(/kitchen_sink.*stove.*side by side/);
  expect(
    compile(plan(kitchen, wall, "furniture kitchen_sink against wall w offset 400 side left in r")).errors,
  ).toEqual([]);
});

it("reports an extra instance of an existing grid warning", () => {
  const source = plan("grid 200", room("2000x2000", "living"), walls);
  const count = (s: string) => compile(s).diagnostics.filter((d) => d.code === "W_GRID_SNAPPED").length;
  expect(count(source)).toBe(1);
  expect(count(source.slice(0, -1) + "furniture sofa in r anchor top flush size 1600x900 rotate 0\n}")).toBeGreaterThan(
    1,
  );
  const note = furnish(source).unresolved[0];
  expect(note?.codes).toEqual(["W_GRID_SNAPPED"]);
  expect(note?.reason).toContain("additional");
  expect(note?.reason).not.toContain("does not have");
});

it("counts one individual trial when only the smaller orientation fits", () => {
  const source = plan(room("1400x1300", "dining"));
  const trials: string[] = [];
  const result = furnishStage(source, {}, (candidate) => {
    if (candidate !== source) trials.push(candidate);
    return { errors: false, codes: new Map(candidate === source ? [] : [["W_TEST_BLOCK", 1]]) };
  });
  expect(trials).toHaveLength(2);
  for (const candidate of trials) expect(candidate).toContain("size 1400x1300 rotate 0");
  expect(result.unresolved[0]?.reason).toContain("tried 1 position for the required `dining_table`");
  expect(result.unresolved[0]?.codes).toEqual(["W_TEST_BLOCK"]);
});

it("shares the ADR 0025 allowance across uses and wet sets", () => {
  const source = plan(
    room("5000x5000", "bath"),
    room("5000x5000", "kitchen living office bedroom").replace("id=r at (0,0)", "id=k at (5000,0)"),
    "wall id=w exterior thickness 200 { (0,0) (5000,0) (5000,5000) (0,5000) close }",
    "wall id=kitchen exterior thickness 200 { (5000,0) (10000,0) (10000,5000) (5000,5000) }",
  );
  expect(compile(source).errors).toEqual([]);
  let calls = 0;
  let tubs = 0;
  const result = furnishStage(source, {}, (candidate) => {
    calls++;
    // Accept the pan and basin. The proposal, individual trials and hint
    // precede the whole sets. A further complete set would be accepted.
    const blocked = candidate.includes(" in k") || (candidate.includes("bathtub") && ++tubs <= 9);
    return { errors: false, codes: new Map(blocked ? [["W_TEST_BLOCK", 1]] : []) };
  });
  expect(result.rooms).toBe(2);
  expect(calls).toBe(result.checks + 1);
  expect(calls).toBeGreaterThan(8);
  expect(calls).toBeLessThanOrEqual(1 + 17 * result.rooms);
  expect(tubs).toBe(9);
  expect(result.source).toBe(source);
  expect(result.unresolved[0]?.reason).toMatch(/tried 3 positions.*bathtub.*W_TEST_BLOCK.*hint.*4 .*sets/);
  expect(result.unresolved[0]?.reason).not.toContain("no position");
});

it("identifies the unchecked front of a bathtub supplied by the lint hint", () => {
  const source = plan(room("5000x5000", "bath"), walls);
  let tubs = 0;
  const hint = vi.spyOn(defining, "pasteSet");
  try {
    const r = furnishStage(source, {}, (candidate) => ({
      errors: false,
      codes: new Map(candidate.includes("bathtub") && ++tubs <= 4 ? [["W_TEST_BLOCK", 1]] : []),
    }));
    expect(hint).toHaveBeenCalledOnce();
    expect(compile(r.source).errors).toEqual([]);
    expect(r.changes.map((c) => c.text)).toEqual([
      "furniture wc in r anchor top-left flush size 400x700 rotate 0",
      "furniture basin in r anchor top-right flush size 600x450 rotate 0",
      "furniture bathtub in r anchor top flush size 1700x700",
    ]);
    expect(r.unresolved.map((n) => n.reason)).toEqual([
      'The extra wall check was incomplete for piece 3 (`bathtub`) in "r". Check the space in front against the walls before using this layout.',
    ]);
  } finally {
    hint.mockRestore();
  }
});

it("explains why the hint was not checked when the uses shared the piece checks", () => {
  const src = plan(room("5000x5000", "office bath"), walls);
  let checked = 0;
  const result = furnishStage(src, {}, (candidate) => {
    const blocked = candidate.includes("bathtub") || checked++ % 3 !== 0;
    return { errors: false, codes: new Map(blocked ? [["W_TEST_BLOCK", 1]] : []) };
  });
  expect(result.unresolved.map((n) => n.reason)).toEqual([
    expect.stringMatching(/bath.*tried 3 positions.*bathtub.*budget ran out.*hint/),
    expect.stringMatching(/office.*budget ran out/),
  ]);
});

it.each([
  ["column at (1200,300) size 250x450", /2 positions.*kitchen_sink.*stove.*column/],
  ["window on w at center width 1200 sill 900", /3 positions.*kitchen_sink.*stove.*window/],
] as const)("distinguishes %s from a short kitchen wall", (obstacle, expected) => {
  const src = plan(room("2400x2000", "kitchen"), partition(100, "(0,0) (2400,0)"), obstacle);
  const reason = furnish(src).unresolved[0]?.reason;
  expect(reason).toMatch(expected);
  expect(reason).not.toContain("side by side");
});

it("does not imply that a column accounts for every rejected position", () => {
  const office = room("2700x1300", "office");
  const column = "column at (1000,650) size 200x200";
  const door = "door on r.right at center width 900 swing in";
  expect(furnish(plan(office, walls, column)).changed).toBe(true);
  const result = furnish(plan(office, walls, column, door));
  expect(result.changed).toBe(false);
  expect(result.unresolved[0]?.reason).toMatch(/desk.*including.*column/);
});

it.each([
  ["unverified", /limit|as many.*as it may/],
  ["squeeze", /placement found.*walk/],
  ["raises", /placement found.*finding/],
] as const)("explains the %s hint outcome without inventing separate trials", (failure, expected) => {
  const src = plan(room("1200x2000", "bath"), walls);
  const hint = vi.spyOn(defining, "pasteSet").mockImplementation((_ctx, _room, items) => ({
    item: items[0]!,
    footprint: null,
    failure,
  }));
  try {
    const result = furnishStage(src, {}, () => ({ errors: false, codes: new Map() }));
    expect(hint).toHaveBeenCalledOnce();
    const reason = result.unresolved[0]?.reason;
    expect(reason).toMatch(expected);
    expect(reason).toContain("bathtub");
    expect(reason).not.toMatch(/stopped|0 positions|\((unverified|squeeze|raises)\)/);
  } finally {
    hint.mockRestore();
  }
});
