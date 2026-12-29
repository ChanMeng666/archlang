/**
 * The offline dishwasher door experiment (RM9.88) measures closed and open envelopes against
 * furniture, swinging leaves and route lines, with travel supplied only by the caller.
 */
import { execFile, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import { type DoorSwing, type RDoor, doorLeaves, lint, lintWithCoverage, resolvePlan } from "../src/index.js";
import { settleWorkerRpc, yieldToEventLoop } from "./helpers/event-loop.js";
import { withTmpDir } from "./helpers/tmp.js";
// @ts-expect-error Plain Node recipe outside the TypeScript program.
import { dishwasherDoor, main } from "../tools/dishwasher-door/check.mjs";

const file = fileURLToPath(new URL("../tools/dishwasher-door/example.arch", import.meta.url));
const example = readFileSync(file, "utf8");
const contents = example.slice(example.indexOf("furniture"), example.lastIndexOf("}"));
const plan = (body: string) => `plan "Trial" { units mm\n grid 1\n ${body}\n}`;
const device = 'furniture dishwasher id=dw at (0,0) size 450x600 label ""';
const kitchen = (body: string) => plan(`${device}\n ${body}`);
const hits = (state: { hits: { kind: string; id: string }[] }) => state.hits.map((h) => `${h.kind} ${h.id}`);
const allThree = (prefix = "") => [`furniture ${prefix}opposite`, `door ${prefix}entry`, `route ${prefix}walk`];

it("holds the same front at y=600 against a counter, leaf tip and route at y=1100", () => {
  expect(lint(example)).toEqual([]);
  const exact = main([file, "1", "dw", "500", "Synthetic A"]);
  expect(exact).toMatchObject({
    ok: true,
    level: 1,
    id: "dw",
    travel_mm: 500,
    travel_source: "Synthetic A",
    closed: { status: "clear", bounds_mm: { left: 0, top: 0, right: 450, bottom: 600 }, hits: [] },
    open: { status: "clear", bounds_mm: { left: 0, top: 0, right: 450, bottom: 1100 }, hits: [] },
  });
  const short = main([file, "1", "dw", "501"]);
  expect(short.closed.count).toBe(0);
  expect(short.open).toMatchObject({ status: "overlap", new_count: 3, bounds_mm: { bottom: 1101 } });
  expect(hits(short.open)).toEqual(allThree());
  expect(short.open.hits.map((h: { category: string }) => h.category)).toEqual(["counter", "hinged", "ped"]);
  expect(main([file, "1", "dw"])).toMatchObject({
    travel_mm: null,
    travel_source: null,
    closed: { status: "clear" },
    open: { status: "unknown", reason: "missing-travel" },
  });
});

it("neither a catalogue footprint nor a declared front clearance supplies travel", () => {
  const src = plan('furniture dishwasher id=dw at (0,0) label "Model 600" clear front 700');
  const r = dishwasherDoor(src, 1, "dw");
  expect(r.closed.bounds_mm).toEqual({ left: 0, top: 0, right: 600, bottom: 600 });
  expect(r.open).toEqual({ status: "unknown", reason: "missing-travel" });
  expect(dishwasherDoor(src, 1, "dw", 701).open.status).toBe("clear");
});

it.each([
  ["rotate 90", 90, 3899, 5000, 5000, 5450],
  ["rotate 180", 180, 4550, 3899, 5000, 5000],
  ["rotate 270", 270, 5000, 4550, 6101, 5000],
  ["mirror x", 0, 4550, 5000, 5000, 6101],
  ["mirror y", 180, 5000, 3899, 5450, 5000],
  ["rotate 90 mirror x", 90, 3899, 4550, 5000, 5000],
  ["rotate 90 mirror y", 270, 5000, 5000, 6101, 5450],
])("carries a non-square appliance and its three neighbours through %s", (frame, rotate, left, top, right, bottom) => {
  const src = plan(`component unit() { ${contents} }
    place unit() as a at (0,0)
    place unit() as b at (5000,5000) ${frame}`);
  expect(dishwasherDoor(src, 1, "b.dw", 500).open.count).toBe(0);
  const r = dishwasherDoor(src, 1, "b.dw", 501);
  expect(r.rotate).toBe(rotate);
  expect(r.front_edge).toBe(["bottom", "left", "top", "right"][Number(rotate) / 90]);
  expect(r.open.bounds_mm).toEqual({ left, top, right, bottom });
  expect(hits(r.open)).toEqual(allThree("b."));
});

it("extends the actual front only, even with a 1 mm lateral overlap", () => {
  const src = plan(`room id=court polygon (-900,-500) (400,-500) (1200,-500) (1200,2100) (-900,2100) label "庭院"
    wall exterior id=shell thickness 100 { (-900,-500) (1200,-500) (1200,2100) (-900,2100) close }
    furniture dishwasher id=dw at (0,0) size 600x450 rotate 90
    furniture counter id=side at (-200,450) size 200x200
    furniture counter id=behind at (600,0) size 300x450
    furniture counter id=across at (-700,449) size 200x200`);
  expect(dishwasherDoor(src, 1, "dw", 500).open.count).toBe(0);
  expect(hits(dishwasherDoor(src, 1, "dw", 501).open)).toEqual(["furniture across"]);
});

it("reads each floor independently, including loop instances with the same label", () => {
  const src = plan(`level 1 { ${device}
    route id=a ped (-1,900) (800,900) }
  level 2 { ${device}
    for i in 0..2 { furniture counter at (i*200,1100) size 200x300 label "同名" }
  }`);
  expect(hits(dishwasherDoor(src, 1, "dw", 501).open)).toEqual(["route a"]);
  expect(hits(dishwasherDoor(src, 2, "dw", 501).open)).toEqual(["furniture counter_2", "furniture counter_3"]);
  expect(() => dishwasherDoor(src, 3, "dw", 501)).toThrow(/Level/);
});

it("checks the arc itself, even when its bounding box overlaps and both radii miss", () => {
  // Relative to the hinge (-480,1740), the nearest corner at (0,1100) is 480 east and 640 north.
  const src = kitchen(`wall interior id=w thickness 100 { (-1000,1740) (2000,1740) }
    door id=d on w at 920 width 800 hinge left swing out`);
  expect(dishwasherDoor(src, 1, "dw", 500).open.count).toBe(0);
  expect(hits(dishwasherDoor(src, 1, "dw", 501).open)).toEqual(["door d"]);
  expect(dishwasherDoor(src.replaceAll("swing out", "swing in"), 1, "dw", 501).open.count).toBe(0);
});

it("finds the slanted radius from (-20,1260) to (460,620) crossing x=450 at y=633 and a third", () => {
  const src = kitchen(`wall interior id=w thickness 100 { (-500,900) (1100,2100) }
    door id=d on w at 1000 width 800 hinge left swing out`);
  expect(dishwasherDoor(src, 1, "dw", 33).open.count).toBe(0);
  expect(hits(dishwasherDoor(src, 1, "dw", 34).open)).toEqual(["door d"]);
});

it("finds the second leaf of a double and discloses a pocket door with no swing", () => {
  const src = kitchen(`wall interior id=w thickness 100 { (-2000,1900) (2000,1900) }
    door id=d double on w at 1500 width 1600 swing out`);
  expect(dishwasherDoor(src, 1, "dw", 500).open.count).toBe(0);
  expect(hits(dishwasherDoor(src, 1, "dw", 501).open)).toEqual(["door d"]);
  const pocket = src.replaceAll("double", "pocket").replaceAll("swing out", "slide left");
  expect(dishwasherDoor(pocket, 1, "dw", 501).open).toMatchObject({ count: 0, doors_without_swing: 1 });
});

it("counts a crossing once even on a loop and distinguishes prior hits, corner contact and a repeated point", () => {
  const src = kitchen(`route id=diag ped (-50,1150) (550,550)
    route id=tangent ped (-150,950) (250,1350)
    route id=along ped (450,1000) (450,500)
    route id=back ped (1,1) (449,200)
    route id=point ped (200,900) (200,900)
    route id=loop ped (-200,900) (500,900) (500,1200) (-200,1200) (-200,900)`);
  const r = dishwasherDoor(src, 1, "dw", 500);
  expect(hits(r.closed)).toEqual(["route back"]);
  expect(hits(r.open)).toEqual(["route diag", "route back", "route loop"]);
  expect(r.open.new_count).toBe(2);
  expect(dishwasherDoor(src, 1, "dw", 501).open.new_count).toBe(3);
});

it("limits details before copying ids and keeps the total", () => {
  const src = kitchen(`furniture counter id=${"a".repeat(150)} at (0,1099) size 200x200
    for i in 0..20 { furniture counter at (i*10,1100) size 10x300 }`);
  const r = dishwasherDoor(src, 1, "dw", 501);
  expect(r.open).toMatchObject({ count: 21, new_count: 21, omitted: 5 });
  expect(r.open.hits).toHaveLength(16);
  expect(r.open.hits[0]).toEqual({ kind: "furniture", id: null, category: "counter", index: 1 });
});

it("refuses an incomplete route scan even where the first segment intersects", () => {
  const src = kitchen(`route id=path ped (-1,800) ${"(500,800) (-1,800) ".repeat(10_000)} (500,800)`);
  expect(() => dishwasherDoor(src, 1, "dw", 501)).toThrow(/segments/);
});

it("never reports clear for a bad plan, wrong target, invalid travel or unused argument", () => {
  expect(dishwasherDoor("broken plan", 1, "dw", 500)).toEqual({ ok: false, error: "E_PARSE" });
  expect(() => dishwasherDoor(example, 1, "opposite", 500)).toThrow(/dishwasher/);
  for (const n of [0, -1, Number.NaN, Infinity, 2 ** 25]) {
    expect(() => dishwasherDoor(example, 1, "dw", n)).toThrow(/range/);
  }
  expect(() => main([file, "1", "dw", "500mm"])).toThrow(/Usage/);
  expect(() => main([file, "1", "dw", "501", "trial", "--width"])).toThrow(/Usage/);
  expect(() => main([file, "1", "dw", "501", "x".repeat(60_000)])).toThrow(/source/);
});

const room = `wall exterior id=w thickness 100 { (0,0) (4000,0) (4000,4000) (0,4000) close }
  room id=r at (0,0) size 4000x4000`;
const placed = (where: string) => plan(`${room}\n furniture dishwasher id=dw ${where}`);
const unknownFront = {
  front_edge: null,
  rotate: null,
  open: { status: "unknown", reason: "front-not-established" },
};

const south = "wall interior id=w thickness 100 { (0,4000) (4000,4000) }";
const ell = "room id=r polygon (0,0) (4000,0) (4000,1500) (1800,1500) (1800,4000) (0,4000)";
const inEll = (where: string) => plan(`${south}\n ${ell}\n furniture dishwasher id=dw ${where}`);

it("declines the same front when lint warns in a rectangle or skips the L-shaped room", () => {
  const src = inEll("at (500,3350)");
  const rectangle = src.replaceAll(ell, "room id=r at (0,0) size 4000x4000");
  expect(lint(rectangle).map((d) => d.code)).toContain("W_FIXTURE_BACK_TO_ROOM");
  const { diagnostics, coverage } = lintWithCoverage(src);
  expect(diagnostics.map((d) => d.code)).not.toContain("W_FIXTURE_BACK_TO_ROOM");
  expect(coverage?.families.find((f) => f.family === "furniture")?.skipped).toContainEqual(
    expect.objectContaining({ reason: "non-rectangular-room", roomIds: ["r"] }),
  );
  for (const input of [src, rectangle, inEll("at (500,3350) in r"), inEll("in r anchor bottom")]) {
    const r = dishwasherDoor(input, 1, "dw", 500);
    expect(r).toMatchObject(unknownFront);
    expect(r.closed.status).toBe("clear");
    expect(r.open.bounds_mm).toBeUndefined();
  }
});

it("accepts explicit turns and either against form for a skipped polygon", () => {
  expect(dishwasherDoor(inEll("at (500,3350) rotate 0"), 1, "dw", 500).front_edge).toBe("bottom");
  for (const where of ["at (500,3350) rotate 180", "against wall w offset 800 in r", "against r.bottom"]) {
    expect(dishwasherDoor(inEll(where), 1, "dw", 500)).toMatchObject({
      front_edge: "top",
      open: { status: "clear", bounds_mm: { top: 2850, bottom: 3950 } },
    });
  }
});

it("uses the centre on the skipped floor, including its boundary but excluding the notch", () => {
  const src = plan(`level 1 { room id=r at (0,0) size 4000x4000
      furniture dishwasher id=dw at (500,3350) }
    level 2 { ${ell}
      furniture dishwasher id=dw at (500,3350)
      furniture dishwasher id=edge at (1500,1800)
      furniture dishwasher id=notch at (1501,2600) }`);
  expect(dishwasherDoor(src, 1, "dw", 500).open.status).toBe("clear");
  expect(dishwasherDoor(src, 2, "dw", 500)).toMatchObject(unknownFront);
  expect(dishwasherDoor(src, 2, "edge", 500)).toMatchObject(unknownFront);
  expect(dishwasherDoor(src, 2, "notch", 500).open.status).toBe("clear");
  const turned = plan(`component unit() { ${ell}\n furniture dishwasher id=dw at (500,3350) }
    place unit() as a at (6000,5000) rotate 90 mirror x`);
  expect(dishwasherDoor(turned, 1, "a.dw", 500)).toMatchObject(unknownFront);
});

describe("declines an unread front at both the storey and plan work limits", () => {
  // All the backs face the wall. 4500 pieces x 4000 segments exhaust the storey
  // allowance and, on two storeys, leave too little for the second floor's check.
  const points = Array.from({ length: 4001 }, (_, i) => `(${i * 1000},-50)`).join(" ");
  const wall = `wall interior id=w thickness 100 { ${points} }`;
  const last = "furniture dishwasher id=dw at (3600000,0)";
  const crowd = `${wall}\n for i in 0..4499 { furniture dishwasher at (i*800,0) }\n ${last}`;

  it("reads the front without the crowd", () => {
    expect(dishwasherDoor(plan(`${wall}\n ${last}`), 1, "dw", 500).open.status).toBe("clear");
  }, 30_000);

  // One full run of the tool per input. The single synchronous call can block a worker for
  // 30 s under coverage. Running the recipe asynchronously frees the worker without resetting
  // the plan allowance between storeys. The build and the call both count towards the 30 s.
  it.for([
    ["past the storey limit", plan(crowd), 1],
    ["on the second storey past the plan limit", plan(`level 1 { ${crowd} }\n level 2 { ${wall}\n ${last} }`), 2],
  ] as const)("declines it %s", { timeout: 30_000 }, async ([, source, level]) => {
    await settleWorkerRpc();
    // Check the expanded inputs separately so a truncated crowd cannot pass as a budget refusal.
    const { ir, levels } = resolvePlan(source);
    expect(ir?.elements.filter((e) => e.kind === "furniture")).toHaveLength(4499 + 1); // 0..4499 is half-open, then dw.
    await yieldToEventLoop();
    if (level === 2) {
      expect(levels[1]?.ir.elements.filter((e) => e.kind === "furniture")).toHaveLength(1);
      await yieldToEventLoop();
    }
    await withTmpDir(async (dir) => {
      const script = await buildRecipe(dir);
      const input = join(dir, "crowd.arch");
      writeFileSync(input, source);
      const { stdout } = await promisify(execFile)(process.execPath, [script, input, String(level), "dw", "500"], {
        timeout: 30_000,
      });
      expect(JSON.parse(stdout)).toMatchObject(unknownFront);
    });
  });
});

it("declines a corner with two walls and a centered piece, but accepts an explicit front", () => {
  const corner = placed("in r anchor bottom-left");
  expect(lint(corner).map((d) => d.code)).toContain("W_FIXTURE_BACK_TO_ROOM");
  for (const where of ["anchor bottom-left", "anchor top-right", "centered", "anchor center"]) {
    const r = dishwasherDoor(placed(`in r ${where}`), 1, "dw", 500);
    expect(r).toMatchObject(unknownFront);
    expect(r.closed.status).toBe("clear");
    expect(r.open.bounds_mm).toBeUndefined();
  }
  expect(dishwasherDoor(placed("in r centered rotate 0"), 1, "dw", 500).front_edge).toBe("bottom");
  expect(dishwasherDoor(placed("in r anchor bottom-left rotate 180"), 1, "dw", 500).front_edge).toBe("top");
  // Even a non-zero explicit rotation must not override a warning about this appliance.
  expect(dishwasherDoor(placed("in r anchor bottom-left rotate 90"), 1, "dw", 500)).toMatchObject(unknownFront);
});

it("uses the resolved front of a single-wall anchor and of against wall, including the wall face", () => {
  const single = plan(`wall interior id=w thickness 100 { (4000,0) (4000,4000) }
    room id=r at (0,0) size 4000x4000
    furniture dishwasher id=dw in r anchor right`);
  expect(dishwasherDoor(single, 1, "dw", 500)).toMatchObject({
    front_edge: "left",
    open: { status: "clear", bounds_mm: { left: 2900, right: 4000 } },
  });
  const against = placed("against wall w segment 2 offset 2000 in r");
  expect(dishwasherDoor(against, 1, "dw", 500)).toMatchObject({
    front_edge: "top",
    open: { status: "clear", bounds_mm: { top: 2850, bottom: 3950 } },
  });
  expect(dishwasherDoor(placed("in r anchor top"), 1, "dw", 500).front_edge).toBe("bottom");
  expect(dishwasherDoor(placed("against r.top"), 1, "dw", 500).front_edge).toBe("bottom");
});

it("does not count an unrelated wall as backing an upright anchor", () => {
  const body = `room id=r at (0,0) size 4000x4000
    furniture dishwasher id=dw in r anchor top`;
  const floating = plan(`wall interior id=w thickness 100 { (0,4000) (4000,4000) }\n ${body}`);
  expect(lint(floating).map((d) => d.code)).toContain("W_FIXTURE_FLOATING");
  expect(dishwasherDoor(floating, 1, "dw", 500)).toMatchObject(unknownFront);
  expect(dishwasherDoor(plan(body), 1, "dw", 500)).toMatchObject(unknownFront);
  const explicit = floating.replaceAll("anchor top", "anchor top rotate 0");
  expect(dishwasherDoor(explicit, 1, "dw", 500).front_edge).toBe("bottom");
});

it("attributes orientation warnings to one copy of a repeated statement and to its own level", () => {
  const wall = "wall interior id=w thickness 100 { (-1000,650) (1800,650) }";
  const kit = plan(`${wall}
    component unit() { furniture dishwasher id=dw at (0,0) }
    place unit() as a at (0,0)
    place unit() as b at (5000,0)`);
  expect(dishwasherDoor(kit, 1, "a.dw", 500)).toMatchObject(unknownFront);
  expect(dishwasherDoor(kit, 1, "b.dw", 500).open.status).toBe("clear");
  const loop = plan(`${wall}\n for i in 0..2 { furniture dishwasher at (i*5000,0) }`);
  expect(dishwasherDoor(loop, 1, "dishwasher_1", 500)).toMatchObject(unknownFront);
  expect(dishwasherDoor(loop, 1, "dishwasher_2", 500).open.status).toBe("clear");
  const floors = plan(`component unit() { furniture dishwasher id=dw at (0,0) }
    level 1 { place unit() as a at (0,0) }
    level 2 { ${wall}\n place unit() as a at (0,0)\n place unit() as b at (5000,0) }`);
  expect(dishwasherDoor(floors, 1, "a.dw", 500).open.status).toBe("clear");
  expect(dishwasherDoor(floors, 2, "a.dw", 500)).toMatchObject(unknownFront);
  expect(dishwasherDoor(floors, 2, "b.dw", 500).open.status).toBe("clear");
});

it("a frame cannot establish the missing front of an ambiguous corner", () => {
  const src = plan(`component unit() { ${room}
    furniture dishwasher id=dw in r anchor top-right }
    place unit() as a at (0,0) rotate 90 mirror y`);
  expect(dishwasherDoor(src, 1, "a.dw", 500)).toMatchObject(unknownFront);
});

it.each([
  ["rug", "underlay"],
  ["carpet", "underlay"],
  ["upper_cabinet", "above-floor"],
  ["wall_cabinet", "above-floor"],
  ["range_hood", "above-floor"],
])("lists an overlapping %s outside the floor conflicts", (category, reason) => {
  const src = kitchen(`furniture ${category} id=piece at (0,800) size 300x300`);
  const r = dishwasherDoor(src, 1, "dw", 500);
  expect(r.closed.not_counted.count).toBe(0);
  expect(r.open).toMatchObject({
    status: "clear",
    count: 0,
    new_count: 0,
    hits: [],
    not_counted: { count: 1, items: [{ id: "piece", category, reason }], omitted: 0 },
  });
});

it("caps excluded items separately so a floor cabinet still appears after them", () => {
  const src = kitchen(`for i in 0..19 { furniture rug at (0,500) size 400x500 }
    furniture tall_cabinet id=standing at (0,950) size 400x500`);
  const r = dishwasherDoor(src, 1, "dw", 500);
  expect(r.closed).toMatchObject({ status: "clear", not_counted: { count: 19, omitted: 3 } });
  expect(r.open.not_counted.items).toHaveLength(16);
  expect(r.open).toMatchObject({
    new_count: 1,
    hits: [{ category: "tall_cabinet", id: "standing" }],
    not_counted: { count: 19, omitted: 3 },
  });
});

it("keeps a missing swing distinct from a door without one and preserves positive evidence", () => {
  const doors = `door id=d at (0,1500) width 800
    door id=pair double at (3000,1500) width 1600
    door id=slide sliding at (6000,1500) width 800`;
  const r = dishwasherDoor(kitchen(doors), 1, "dw", 500);
  for (const state of [r.closed, r.open]) {
    expect(state).toMatchObject({
      status: "unknown",
      reason: "unhosted-swing",
      unhosted_swing_doors: 2,
      doors_without_swing: 1,
    });
  }
  const hit = dishwasherDoor(kitchen(`${doors}\n route id=walk ped (-10,900) (600,900)`), 1, "dw", 500);
  expect(hit.open).toMatchObject({ status: "overlap", unhosted_swing_doors: 2, hits: [{ category: "ped" }] });
  const other = plan(`level 1 { ${device} }\n level 2 { ${doors} }`);
  expect(dishwasherDoor(other, 1, "dw", 500).open).toMatchObject({ status: "clear", unhosted_swing_doors: 0 });
});

// CI shards can have no dist/. Give the unmodified programs a local package built from this checkout.
async function buildRecipe(dir: string) {
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "@chanmeng666/archlang", exports: "./index.mjs" }));
  await build({
    entryPoints: ["src/index.ts"],
    packages: "external",
    bundle: true,
    format: "esm",
    platform: "node",
    outfile: join(dir, "index.mjs"),
  });
  for (const path of ["dishwasher-door/check.mjs", "turning-space/turning_space.mjs"]) {
    mkdirSync(join(dir, path.split("/")[0]!));
    copyFileSync(join("tools", path), join(dir, path));
  }
  return join(dir, "dishwasher-door/check.mjs");
}

it("exits 0 with a report, 1 with a plan error and 2 with a usage error", async () => {
  await withTmpDir(async (dir) => {
    const script = await buildRecipe(dir);
    const run = (...args: string[]) =>
      spawnSync(process.execPath, [script, ...args], { encoding: "utf8", timeout: 5000 });
    const good = run(file, "1", "dw", "501");
    expect(good.status, good.stderr).toBe(0);
    expect(JSON.parse(good.stdout).open.new_count).toBe(3);
    const broken = join(dir, "broken.arch");
    writeFileSync(broken, "broken plan");
    const bad = run(broken, "1", "dw");
    expect(bad.status, bad.stderr).toBe(1);
    expect(JSON.parse(bad.stdout)).toEqual({ ok: false, error: "E_PARSE" });
    const usage = run(file, "1", "dw", "--width");
    expect(usage.status).toBe(2);
    expect(usage.stderr).toContain("Usage:");
    expect(usage.stdout).toBe("");
  });
}, 15_000);

// Independent sector oracle. Clip the rectangle to the leaf's two half-planes, then
// minimize distance to the hinge along each edge of that polygon, including the cuts.
function clippedHit({ hinge, farJamb, leafEnd, radius }: DoorSwing, bottom: number): boolean {
  type XY = [number, number];
  let polygon: XY[] = [
    [0, 0],
    [450, 0],
    [450, bottom],
    [0, bottom],
  ];
  for (const tip of [farJamb, leafEnd]) {
    const side = ([x, y]: XY) => (x - hinge.x) * (tip.x - hinge.x) + (y - hinge.y) * (tip.y - hinge.y);
    const next: XY[] = [];
    for (const [i, a] of polygon.entries()) {
      const b = polygon[(i + 1) % polygon.length]!;
      const u = side(a);
      const v = side(b);
      if (u >= 0) next.push(a);
      if (u * v < 0) {
        const t = u / (u - v);
        next.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      }
    }
    polygon = next;
  }
  return (
    polygon.length >= 3 &&
    polygon.some(([x, y], i) => {
      const [bx, by] = polygon[(i + 1) % polygon.length]!;
      const dx = bx - x;
      const dy = by - y;
      const t = Math.max(0, Math.min(1, ((hinge.x - x) * dx + (hinge.y - y) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(x + t * dx - hinge.x, y + t * dy - hinge.y) < radius;
    })
  );
}

it("agrees with polygon clipping on both states of 32 seeded door swings", () => {
  let seed = 988;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  let positives = 0;
  for (let i = 0; i < 32; i++) {
    const angle = [0, 1e-5, Math.PI / 2 - 1e-5, Math.PI / 4, random() * Math.PI][i % 5]!;
    const width = [2, 400, 800, 1500, 3500, 1_000_000][i % 6]!;
    const x = Math.round(random() * 2000 - 700);
    const y = Math.round(random() * 800 + 1000);
    const dx = Math.round(2_000_000 * Math.cos(angle));
    const dy = Math.round(2_000_000 * Math.sin(angle));
    const src = kitchen(`wall interior id=w thickness 100 { (${x - dx},${y - dy}) (${x + dx},${y + dy}) }
      door id=d on w at 50% width ${width} hinge ${random() < 0.5 ? "left" : "right"} swing ${random() < 0.75 ? "out" : "in"}`);
    const door = resolvePlan(src).ir?.elements.find((e): e is RDoor => e.kind === "door");
    expect(door, src).toBeDefined();
    const leaves = doorLeaves(door!);
    expect(leaves).toHaveLength(1);
    const r = dishwasherDoor(src, 1, "dw", 501);
    expect(r.ok, src).toBe(true);
    for (const [state, bottom] of [
      ["closed", 600],
      ["open", 1101],
    ] as const) {
      const hit = clippedHit(leaves[0]!, bottom);
      if (hit) positives++;
      expect(r[state].status, src).toBe(hit ? "overlap" : "clear");
      expect(hits(r[state]), src).toEqual(hit ? ["door d"] : []);
    }
  }
  expect(positives).toBeGreaterThan(0);
  expect(positives).toBeLessThan(64);
});
