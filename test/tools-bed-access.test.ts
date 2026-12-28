/** The bed access host separates static overlap, entry sweep, bedside floor and passage from a selected entrance (AF99). */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { isClearOfFloor, isOverhead } from "../src/fixtures-catalog-facts.js";
import { CATALOG_CATEGORIES } from "../src/fixtures-catalog.js";
import { compile, lint } from "../src/index.js";
// @ts-expect-error Checkout-only JavaScript example, resolved against the source package by Vitest.
import { HANGING, checkBedAccess, main } from "../tools/bed-access/check.mjs";
// @ts-expect-error Checkout-only JavaScript example.
import { connected } from "../tools/bed-access/passage.mjs";

const room = readFileSync("tools/bed-access/room.arch", "utf8");
const request = {
  level: 1,
  bed: "cot",
  side: "left",
  widthMm: 1200,
  depthMm: 1000,
  doorState: "open",
  clearWidthMm: 900,
  entry: "entry",
};
const add = (furniture: string) => room.replace("# Other furniture", furniture);
const pinch = (h: number) => add(`furniture wardrobe id=screen at (2000,100) size 600x${h}`);
const counter = add(`furniture counter id=work at (1200,100) size 1600x600
  furniture upper_cabinet id=hung at (1200,100) size 1600x350`);

function inspect(source: string, options: object = {}) {
  const drawing = compile(source);
  expect(drawing.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  expect(drawing.svg).toBeTruthy();
  return checkBedAccess(source, { ...request, ...options });
}

function trial(name: string) {
  const lines: string[] = [];
  expect(
    main(
      [name],
      (s: string) => lines.push(s),
      () => expect.unreachable(),
    ),
  ).toBe(0);
  expect(lines).toHaveLength(1);
  return JSON.parse(lines[0]!);
}

it("keeps the measured 400 mm on the other side advisory, even with a real lint warning", () => {
  expect(lint(room).map((d) => d.code)).toContain("W_FURN_CLEAR_SIDES");
  const report = trial("clear");
  expect(report).toMatchObject({
    footprint: { left: 4000, top: 1100, right: 5500, bottom: 3100 },
    declaredSides: { declared: 1000, measured: 400 },
    static: { status: "clear" },
    swing: { status: "clear", crossesZone: false },
    zone: { status: "clear", bounds: { left: 3000, top: 1500, right: 4000, bottom: 2700 } },
    route: {
      status: "clear",
      estimatedMm: 900,
      doorwayMm: 900,
      entryMarginMm: 0,
      start: { left: 550, top: 2100, right: 550, bottom: 2100 },
      reached: { x: 3550, y: 2100 },
    },
  });
  expect(report.unverified).toEqual(expect.arrayContaining(["equipment sweeps", "maintenance space"]));
  expect(inspect(room, { clearWidthMm: 901 }).route).toMatchObject({ status: "blocked", entryMarginMm: -1 });
  expect(inspect(room, { side: "right", depthMm: 400 }).zone.status).toBe("clear");
  expect(inspect(room, { side: "right", depthMm: 401 }).zone.reason).toBe("outside net floor");
});

it("separates occupying the strip from clipping the bed by one millimetre", () => {
  expect(trial("cabinet")).toMatchObject({
    static: { status: "clear" },
    swing: { status: "clear" },
    zone: { status: "blocked", by: "unit" },
    route: { status: "blocked" },
  });
  const cabinet = (x: number) => add(`furniture wardrobe id=unit at (${x},1500) size 1000x1200`);
  expect(inspect(cabinet(3001)).static).toMatchObject({ status: "blocked", pair: ["cot", "unit"] });
  expect(inspect(cabinet(2000)).zone.status).toBe("clear");
  expect(inspect(cabinet(2001)).zone.status).toBe("blocked");
  expect(inspect(cabinet(2000), { depthMm: 1001 }).zone.status).toBe("blocked");
  const atFoot = add("furniture nightstand at (3200,2700) size 400x300");
  expect(inspect(atFoot).zone.status).toBe("clear");
  expect(inspect(atFoot, { widthMm: 1202 }).zone.status).toBe("blocked");
});

it("can enter the room but cannot reach the clear bedside through an 800 mm gap at 900 mm", () => {
  expect(trial("pinch")).toMatchObject({
    static: { status: "clear" },
    swing: { status: "clear" },
    zone: { status: "clear" },
    route: { status: "blocked", reason: "no clear passage", roomBottleneckMm: 900, reached: null },
  });
  // Inner bottom 4100 minus the wardrobe's top 100 and its height. A detour is possible at equality.
  expect(inspect(pinch(3100)).route.status).toBe("clear");
  expect(inspect(pinch(3101)).route.status).toBe("blocked");
  expect(inspect(pinch(3200), { clearWidthMm: 800 }).route.status).toBe("clear");
  expect(inspect(pinch(3200), { clearWidthMm: 801 }).route.status).toBe("blocked");
});

it("checks vertical intervals only where the two footprints actually intersect", () => {
  expect(trial("separated").static).toEqual({
    status: "clear",
    pair: ["work", "hung"],
    heights: [
      [0, 900],
      [1400, 2100],
    ],
    gapMm: 500,
  });
  expect(trial("unknown").static).toMatchObject({
    status: "unverified",
    reason: "missing height",
    pair: ["work", "hung"],
  });
  expect(inspect(counter, { heights: { hung: [1400, 2100] } }).static.status).toBe("unverified");
  const check = (bottom: number) => inspect(counter, { heights: { work: [0, 900], hung: [bottom, 2100] } });
  expect(check(900).static).toMatchObject({ status: "clear", gapMm: 0 });
  expect(check(899).static).toMatchObject({ status: "blocked", gapMm: -1 });
  expect(inspect(counter.replace("hung at (1200", "hung at (2800")).static.status).toBe("clear");
});

it("distinguishes the quarter-disc from its bounding box and from the parked leaf", () => {
  // Hinge (0,2580), radius 960. (800,1900) lies outside, (400,1900) inside.
  const chair = (x: number, y: number) => add(`furniture chair id=seat at (${x},${y}) size 100x100`);
  expect(inspect(chair(800, 1800)).swing.status).toBe("clear");
  expect(inspect(chair(400, 1800)).swing).toMatchObject({ status: "blocked", by: "seat" });
  expect(inspect(chair(960, 2480)).swing.status).toBe("clear");
  expect(inspect(chair(959, 2480)).swing.status).toBe("blocked");
  const near = room.replace("(4000,1100)", "(1800,1100)");
  expect(inspect(near)).toMatchObject({
    static: { status: "clear" },
    swing: { status: "clear", crossesZone: true },
    zone: { status: "blocked", reason: "parked leaf" },
  });
  expect(inspect(near, { doorState: "closed" })).toMatchObject({
    swing: { status: "clear", crossesZone: true },
    zone: { status: "clear" },
    route: { status: "blocked", reason: "closed entry" },
  });
});

it("checks the reveal before the first square on the inner floor", () => {
  // A cabinet ends flush with the inner face. The centred clear span is y = 1650..2550.
  // With the leaf opening out, the cabinet takes 100 mm of the span without touching the sweep.
  const reveal = add("furniture counter id=bar at (0,1650) size 100x100").replace("swing in", "swing out");
  expect(inspect(reveal, { clearWidthMm: 800 })).toMatchObject({
    swing: { status: "clear" },
    route: { status: "clear", approachBlockedBy: "bar", reached: { y: 2150 } },
  });
  expect(inspect(reveal, { clearWidthMm: 801 }).route.status).toBe("blocked");
});

it("uses the named entrance even when another one is wider, and reports absent sweep evidence", () => {
  const two = add("door id=second at (3000,0) width 860");
  expect(inspect(two, { entry: "second" }).route).toMatchObject({
    status: "blocked",
    estimatedMm: 800,
    entryMarginMm: -100,
  });
  expect(inspect(two, { entry: "second", clearWidthMm: 800 }).route.status).toBe("clear");
  expect(inspect(two, { entry: "absent" }).route.status).toBe("unverified");
  const pocket = room.replace("door id", "door pocket id").replace(" hinge left swing in", "");
  const report = inspect(pocket);
  expect(report.static.status).toBe("clear");
  expect(report.swing.status).toBe("unverified");
  expect(report.unverified).toContain("entry sweep");
  expect(report.route.status).toBe("unverified");
  const double = room.replace("door id", "door double id").replace("hinge left ", "");
  const secondLeaf = double.replace("# Other furniture", "furniture counter id=bar at (120,1700) size 100x100");
  expect(inspect(secondLeaf, { clearWidthMm: 400 }).swing).toMatchObject({ status: "blocked", leaves: 2, by: "bar" });
  const overhead = add("furniture upper_cabinet id=hung at (120,1700) size 100x100");
  expect(inspect(overhead).swing).toMatchObject({ status: "unverified", by: "hung" });
  expect(inspect(overhead, { heights: { hung: [2200, 2500] }, bodyHeightMm: 1800 }).swing).toMatchObject({
    status: "unverified",
    by: "hung",
  });
});

it("turns the local side once, including a reflected instance and a reflected piece", () => {
  const turn = room.replace("1500x2000", "1500x2000 rotate 90");
  expect(inspect(turn).zone).toMatchObject({
    status: "clear",
    bounds: { left: 4150, top: 100, right: 5350, bottom: 1100 },
  });
  expect(inspect(turn.replace("rotate 90", "rotate 90 mirror")).zone.bounds).toEqual({
    left: 4150,
    top: 3100,
    right: 5350,
    bottom: 4100,
  });
  const copies = room.replace(
    'furniture bed id=cot at (4000,1100) size 1500x2000 label "床" clear sides 1000',
    `component berth() { furniture bed id=b at (0,0) size 1500x2000 label "床" }
  place berth() as west at (2000,1100) mirror x
  place berth() as east at (4000,1100)`,
  );
  expect(inspect(copies, { bed: "west.b" }).zone.bounds).toEqual({ left: 2000, top: 1500, right: 3000, bottom: 2700 });
  expect(inspect(copies, { bed: "east.b" }).zone.bounds.left).toBe(3000);
  expect(inspect(copies, { bed: "b" }).zone.status).toBe("unverified");
});

it("carries the approach, bedside and 900 mm detour through a rotated and reflected room", () => {
  const source = pinch(3100);
  const suite = source.slice(source.indexOf("wall exterior"), source.lastIndexOf("}"));
  const plan = `plan "Turn" { units mm
    component suite() { ${suite} }
    place suite() as wing at (0,0) rotate 90 mirror x
  }`;
  const selection = { bed: "wing.cot", entry: "wing.entry" };
  expect(inspect(plan, selection)).toMatchObject({
    zone: { status: "clear", bounds: { left: -2700, top: -4000, right: -1500, bottom: -3000 } },
    route: { status: "clear", start: { left: -2100, top: -550, right: -2100, bottom: -550 } },
  });
  expect(inspect(plan.replace("600x3100", "600x3101"), selection).route.status).toBe("blocked");
});

it("keeps same-id beds, doors and loop obstacles on their own level regardless of labels", () => {
  const body = room.slice(room.indexOf("wall exterior"), room.lastIndexOf("}"));
  const upstairs = body.replace(
    "# Other furniture",
    'for i in 0..2 { furniture counter at (i*200+3000,1500) size 200x300 label "" }',
  );
  const plan = `plan "Two floors" { units mm
  level 1 { ${body} }
  level 2 { ${upstairs} }
}`;
  expect(inspect(plan).zone.status).toBe("clear");
  expect(inspect(plan, { level: 2 })).toMatchObject({ zone: { status: "blocked" }, route: { status: "clear" } });
  expect(inspect(plan, { level: 3 }).zone.status).toBe("unverified");
  expect(inspect(plan.replace("id=cot", "id=other")).static.reason).toBe("missing bed");
});

it("does not turn absent or unsupported evidence into a pass", () => {
  const polygon = room.replace("at (0,0) size 6000x4200", "polygon (0,0) (3000,0) (6000,0) (6000,4200) (0,4200)");
  expect(inspect(polygon).route.status).toBe("clear");
  expect(inspect(polygon.replace("(3000,0)", "(3000,500)")).route.status).toBe("unverified");
  expect(inspect(room.replace(" close", "")).route.status).toBe("unverified");
  expect(inspect(room.replace("bed id", "sofa id")).zone.status).toBe("unverified");
  expect(checkBedAccess("broken", request).static.status).toBe("unverified");
  expect(checkBedAccess(room + " ".repeat(65536), request).zone.status).toBe("unverified");
  const crowd = add("for i in 0..29 { furniture counter at (i*50,100) size 50x50 }");
  expect(inspect(crowd).route.reason).toBe("inventory budget");
  const long = inspect(room.replace('label "床"', `label "${"床".repeat(60000)}"`));
  expect(long.zone.status).toBe("clear");
  expect(Buffer.byteLength(JSON.stringify(long))).toBeLessThan(2000);
});

it("rejects absent, invalid and extra host terms instead of supplying or ignoring a requirement", () => {
  for (const key of Object.keys(request))
    expect(() => checkBedAccess(room, { ...request, [key]: undefined })).toThrow();
  for (const invalid of [
    { side: "up" },
    { doorState: false },
    { depthMm: -1 },
    { widthMm: 0 },
    { clearWidthMm: Infinity },
    { bodyHeightMm: 0 },
    { entry: "x".repeat(60000) },
    { heights: { cot: [10, 0] } },
    { heights: { absent: [0, 1] } },
    { heights: new Map() },
    { minimum: 600 },
  ])
    expect(() => checkBedAccess(room, { ...request, ...invalid })).toThrow();
  for (const args of [[], ["other"], ["clear", "--ignore"]]) {
    const errors: string[] = [];
    expect(
      main(
        args,
        () => expect.unreachable(),
        (s: string) => errors.push(s),
      ),
    ).toBe(2);
    expect(errors[0]).toContain("Usage");
  }
});

it("checks clear strips against walking a two-by-two tile square on integral floor plans", () => {
  // A separate oracle occupies unit tiles, then tries every top-left position of a square.
  // All obstacle faces and all legal centre limits here are integral.
  const floor = { left: 0, top: 0, right: 12, bottom: 10 };
  const start = { left: 1, top: 5, right: 1, bottom: 5 };
  const end = { left: 11, top: 5, right: 11, bottom: 5 };
  let seed = 123;
  function pick(n: number) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * n);
  }
  let passed = 0;
  for (let trial = 0; trial < 128; trial++) {
    const tiles = new Set<number>();
    const blocks = [];
    for (let obstacle = 0; obstacle < 4; obstacle++) {
      const left = 2 + pick(8);
      const top = pick(10);
      const right = left + 1 + pick(10 - left);
      const bottom = top + 1 + pick(10 - top);
      blocks.push({ left, top, right, bottom });
      for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) tiles.add(y * 12 + x);
    }
    const seen = new Set([4 * 12]);
    for (const tile of seen) {
      const x = tile % 12;
      const y = Math.floor(tile / 12);
      for (const [a, b] of [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ] as const) {
        if (a < 0 || a > 10 || b < 0 || b > 8) continue;
        const next = b * 12 + a;
        if (![0, 1, 12, 13].some((off) => tiles.has(next + off))) seen.add(next);
      }
    }
    const reaches = seen.has(4 * 12 + 10);
    if (reaches) passed++;
    expect(connected(floor, { start, dx: 0, dy: 0 }, end, blocks, 2) !== null, JSON.stringify(blocks)).toBe(reaches);
  }
  expect(passed).toBeGreaterThan(10);
  expect(128 - passed).toBeGreaterThan(10);
});

it("rejects touching just a corner of the bedside with the centre of a 900 mm square", () => {
  const source = add(`furniture wardrobe id=a at (2500,1950) size 500x2150
    furniture nightstand id=n at (3450,1100) size 550x400`);
  // The inflated wardrobe ends at x=3450 and starts at y=1500. The nightstand
  // starts at x=3000 and ends at y=1950. The corner (3000,1500) is a dead end.
  expect(inspect(source)).toMatchObject({
    static: { status: "clear" },
    swing: { status: "clear" },
    zone: { status: "clear" },
    route: { status: "blocked", reached: null },
  });
});

it("covers shallow or narrow zones from the bed edge instead of requiring the centre inside", () => {
  expect(inspect(room, { depthMm: 400 }).route).toMatchObject({ status: "clear", reached: { x: 3550, y: 2100 } });
  // A 400 mm wide strip runs y=1900..2300. The square must cover all of it.
  const edge = add("furniture nightstand id=stop at (3100,1100) size 900x800");
  expect(inspect(edge, { widthMm: 400, depthMm: 400 }).route.reached).toEqual({ x: 3550, y: 2350 });
  expect(inspect(edge.replace("900x800", "900x801"), { widthMm: 400, depthMm: 400 }).route.status).toBe("blocked");
});

it("allows just the centred square when the zone and required width are equal", () => {
  const source = add("furniture nightstand id=stop at (3100,1100) size 900x550");
  const equal = { widthMm: 900, clearWidthMm: 900 };
  expect(inspect(source, equal).route.reached).toEqual({ x: 3550, y: 2100 });
  expect(inspect(source.replace("900x550", "900x551"), equal).route.status).toBe("blocked");
});

const overheadBedside = add("furniture upper_cabinet id=hung at (3000,1500) size 1000x1200");
const measured = { heights: { hung: [900, 1800] } };

it("leaves a measured underside unverified without the host's body height", () => {
  const missing = { status: "unverified", reason: "missing body height", by: "hung" };
  expect(inspect(overheadBedside, measured)).toMatchObject({ bodyHeightMm: null, zone: missing, route: missing });
});

it("clears the same underside at an explicit body height of exactly 900 mm", () => {
  expect(inspect(overheadBedside, { ...measured, bodyHeightMm: 900 })).toMatchObject({
    bodyHeightMm: 900,
    zone: { status: "clear" },
    route: { status: "clear" },
  });
});

it("names hanging furniture when the only usable destination depends on its height", () => {
  const source = overheadBedside;
  const missing = { status: "unverified", reason: "missing height", by: "hung" };
  expect(inspect(source)).toMatchObject({ zone: missing, route: missing });
  const low = { status: "blocked", by: "hung" };
  expect(inspect(source, { ...measured, bodyHeightMm: 901 })).toMatchObject({ zone: low, route: low });
  expect(inspect(source, { heights: { hung: [300, 900] } })).toMatchObject({ zone: low, route: low });
  const high = { status: "clear" };
  expect(inspect(source, { bodyHeightMm: 1800, heights: { hung: [1800, 2100] } })).toMatchObject({
    zone: high,
    route: high,
  });
  expect(inspect(source, { bodyHeightMm: 1801, heights: { hung: [1800, 2100] } })).toMatchObject({
    zone: low,
    route: low,
  });
});

it("uses a verified detour, distinguishes an unavoidable unknown from a known barrier and names the relevant id", () => {
  const source = add(`furniture upper_cabinet id=elsewhere at (1500,100) size 100x100
    furniture wall_cabinet id=across at (2000,100) size 600x3200`);
  expect(inspect(source)).toMatchObject({
    zone: { status: "clear" },
    route: { status: "unverified", by: "across" },
  });
  expect(inspect(source.replace("600x3200", "600x3100")).route.status).toBe("clear");
  expect(inspect(source, { heights: { across: [300, 900] } }).route).toMatchObject({ status: "blocked", by: "across" });
  const high = { heights: { across: [2200, 2500] } };
  expect(inspect(source, high)).toMatchObject({
    zone: { status: "clear" },
    route: { status: "unverified", reason: "missing body height", by: "across" },
  });
  expect(inspect(source.replace("600x3200", "600x3100"), high).route.status).toBe("clear");
  expect(inspect(source, { ...high, bodyHeightMm: 1800 }).route.status).toBe("clear");
  expect(inspect(source, { clearWidthMm: 901 }).route.status).toBe("blocked");
});

it("tracks every overhead and clear-of-floor category in the compiler catalogue", () => {
  const expected = CATALOG_CATEGORIES.filter((c) => isOverhead(c) || isClearOfFloor(c));
  expect([...HANGING].sort()).toEqual(expected.sort());
});

const screen = add(`furniture sideboard id=low at (1200,100) size 1600x450
    furniture tv id=screen at (1400,100) size 1200x80`);

it("asks for heights for the wall-mounted TV over a low sideboard", () => {
  expect(inspect(screen).static).toMatchObject({
    status: "unverified",
    reason: "missing height",
    pair: ["low", "screen"],
  });
});

it("accepts measured TV elevations and compares them with the low sideboard", () => {
  const check = (bottom: number) => inspect(screen, { heights: { low: [0, 600], screen: [bottom, 1500] } });
  expect(check(900).static).toMatchObject({ status: "clear", gapMm: 300 });
  expect(check(599).static).toMatchObject({ status: "blocked", gapMm: -1 });
});

it("names a footprint across or beyond the inner face, and allows contact", () => {
  const unit = (x: number) => add(`furniture wardrobe id=unit at (${x},3300) size 600x600`);
  expect(inspect(unit(5300)).static.status).toBe("clear");
  for (const x of [5600, 6200]) {
    expect(inspect(unit(x)).static).toMatchObject({ status: "unverified", reason: "outside net floor", by: "unit" });
  }
  expect(inspect(room.replace("(4000,1100)", "(4500,1100)")).static.by).toBe("cot");
  const outside = add("furniture counter id=street at (-1000,1650) size 900x900");
  expect(inspect(outside).route.status).toBe("clear");
});

it("lists other door ids separately and uses the right hinge sector", () => {
  const two = add("door id=second at (3000,0) width 960");
  expect(inspect(two).unverifiedDoors).toEqual(["second"]);
  expect(inspect(two, { entry: "second" }).unverifiedDoors).toEqual(["entry"]);
  const source = add("furniture chair id=seat at (800,1700) size 100x100");
  expect(inspect(source).swing.status).toBe("clear");
  expect(inspect(source.replace("hinge left", "hinge right")).swing).toMatchObject({ status: "blocked", by: "seat" });
});

it("distinguishes unsupported bed categories from an absent bed", () => {
  for (const category of ["bunk_bed", "daybed", "crib", "hospital_bed"]) {
    expect(inspect(room.replace("bed id", category + " id")).route).toMatchObject({
      status: "unverified",
      reason: "unsupported bed category",
    });
  }
  expect(inspect(room.replace("bed id", "double_bed id")).route.status).toBe("clear");
});

it("locates the right side after quarter turns and reaches a shallow strip from the correct axis", () => {
  const turn = (deg: number) => room.replace("1500x2000", "1500x2000 rotate " + deg);
  expect(inspect(turn(180), { side: "right" }).zone.bounds).toEqual({
    left: 3000,
    top: 1500,
    right: 4000,
    bottom: 2700,
  });
  for (const [deg, top, y] of [
    [90, 3100, 3550],
    [270, 700, 650],
  ] as const) {
    expect(inspect(turn(deg), { side: "right", depthMm: 400 })).toMatchObject({
      zone: { status: "clear", bounds: { left: 4150, top, right: 5350, bottom: top + 400 } },
      route: { status: "clear", reached: { y } },
    });
  }
});

it("checks the last of exactly 32 elements and reads the post-demolition room", () => {
  const full = add(`for i in 0..27 { furniture counter at (1200+i*50,100) size 50x50 }
    furniture wardrobe id=last at (3000,1500) size 1000x1200`);
  expect(inspect(full).zone).toMatchObject({ status: "blocked", by: "last" });
  const demolished = add("wall partition id=old thickness 100 status demolish { (2500,0) (2500,4200) }");
  expect(inspect(demolished).route.status).toBe("clear");
});

it("accepts an exact 899.8 mm detour on a decimal grid and rejects a bigger square", () => {
  const fractional = pinch(3100.2).replace("grid 1", "grid 0.1");
  expect(inspect(fractional, { clearWidthMm: 899.8 }).route.status).toBe("clear");
  expect(inspect(fractional, { clearWidthMm: 899.801 }).route.status).toBe("blocked");
});

it("uses the decimal doorway estimate even when the whole-mm doorway display rounds it up", () => {
  const source = room
    .replace("grid 1", "grid 0.1")
    .replace("thickness 200", "thickness 200.2")
    .replace("width 960", "width 959.8");
  expect(inspect(source, { clearWidthMm: 899.8 }).route).toMatchObject({
    status: "clear",
    entryMarginMm: 0,
    doorwayMm: 900,
    estimatedMm: 899.8,
    start: { left: 550 },
  });
  expect(inspect(source, { clearWidthMm: 899.801 }).route).toMatchObject({ status: "blocked", entryMarginMm: -0.001 });
});

it("keeps an unknown overhead footprint from hiding a measured obstruction at the inventory limit", () => {
  const source = add(`for i in 0..27 { furniture upper_cabinet at (1200+i*50,100) size 50x50 }
    furniture wall_cabinet id=last at (3000,1500) size 1000x1200`);
  expect(inspect(source).route).toMatchObject({ status: "unverified", by: "last" });
  expect(inspect(source, { heights: { last: [300, 900] } }).route).toMatchObject({ status: "blocked", by: "last" });
  const high = { heights: { last: [900, 1800] } };
  expect(inspect(source, high).route).toMatchObject({
    status: "unverified",
    reason: "missing body height",
    by: "last",
  });
  expect(inspect(source, { ...high, bodyHeightMm: 900 })).toMatchObject({
    bodyHeightMm: 900,
    route: { status: "clear" },
  });
});
