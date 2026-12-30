/** Furnish checks the walk and the solid floor and explains each use it leaves out (RM9.709–710). */
import { expect, it } from "vitest";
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
    walls,
  );
  expect(compile(source).errors).toEqual([]);
  let calls = 0;
  const result = furnishStage(source, {}, (candidate) => {
    calls++;
    return { errors: false, codes: new Map(candidate === source ? [] : [["W_TEST_BLOCK", 1]]) };
  });
  expect(result.rooms).toBe(2);
  expect(calls).toBe(result.checks + 1);
  expect(calls).toBeGreaterThan(8);
  expect(calls).toBeLessThanOrEqual(1 + 17 * result.rooms);
});
