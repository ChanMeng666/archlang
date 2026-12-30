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

it("compares the same bedroom route only when the nearest bath stays the same", () => {
  const src = plan(
    room("3600x4500", "bedroom"),
    "room id=a at (-2000,0) size 2000x4500 uses bath",
    "room id=b at (3600,0) size 2000x4500 uses bath",
    walls,
    "door on r.bottom at center width 1000 swing outward",
    "door between r and a at 2900 from start width 750 swing into a",
    "door between r and b at 2900 from start width 750 swing into b",
    "furniture wc in a anchor top-left flush",
    "furniture wc in b anchor top-right flush",
  );
  const route = (s: string) => describe(s).circulation?.routes[0];
  expect(route(src)).toMatchObject({ fromRoomId: "r", toRoomId: "a", bottleneckClearWidthMm: 690 });
  const result = furnish(src);
  expect(result.source).toContain("bed in r anchor top-left flush size 1500x2000");
  expect(route(result.source)).toMatchObject({ fromRoomId: "r", toRoomId: "b", bottleneckClearWidthMm: 690 });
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

it("checks the walls near each room independently of distant partitions", () => {
  const points = Array.from({ length: 101 }, (_, i) => `(${i * 40},6000+j*50)`).join(" ");
  const kitchens = Array.from({ length: 19 }, (_, i) => `room id=k${i} at (${i * 5000},0) size 5000x4000 uses kitchen`);
  const src = plan(
    "for j in 0..20 {",
    `wall partition thickness 20 { ${points} }`,
    "}",
    ...kitchens,
    "room id=r at (95000,0) size 4000x4000 uses dining",
    walls,
  );
  // Exercise both kitchen searches without re-resolving a furnished
  // floor for every kitchen. The dining room still gets its own check.
  const result = furnishStage(src, {}, (candidate) => ({
    errors: false,
    codes: new Map(candidate.includes("kitchen_sink") ? [["W_TEST_BLOCK", 1]] : []),
  }));
  expect(result.rooms).toBe(kitchens.length + 1);
  expect(result.changes.find((c) => c.room === "r")?.text).toContain("dining_table");
});
