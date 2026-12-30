/** RM9.749. All dimensions in mm. The expected heights come from the written wall and pitch data. */
import { expect, it } from "vitest";
import { roofLitRooms } from "../src/analyze/daylight.js";
import { explain } from "../src/error-catalog.js";
import { resolveAllWith } from "../src/ir.js";
import { siteKeepReader } from "../src/keep-site.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { NULL_WORLD } from "../src/world.js";
import { checkRoofWindows } from "../src/analyze/roof-valleys.js";
import { MAX_EVAL_STEPS, withStepMeter } from "../src/expr.js";
import { compile, describe, lint, makeVirtualWorld, resolvePlan } from "../src/index.js";
import { TURNS, turnedPlan } from "./helpers/turned-plan.js";

const errors = (src: string) =>
  resolvePlan(src)
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => d.code);

function unequal(a: number, b: number, arm: number, stem: number, left: number, slope: string) {
  const back = left ? `(${left},6000) (${left},${arm}) (0,${arm})` : "(0,6000)";
  return `plan "Unequal" {
    units mm
    wall id=a exterior thickness ${a} { (0,0) (9000,0) }
    wall id=b exterior thickness ${b} { (9000,0) (9000,${arm}) }
    wall id=c exterior thickness 200 { (9000,${arm}) (${stem},${arm}) (${stem},6000) ${back} (0,0) }
    roof overhang 200 wall (a,b,c) edges eave eave verge verge verge verge${left ? " verge verge" : ""} pitch 45 eaves 1200 ceiling 1150 slope ${slope}
  }`;
}

it.each(TURNS)("checks each lining corner against the actual planes and collar, %s", (_, turn) => {
  const plan = (s: string) => unequal(400, 100, 2000, 1500, 0, s);
  // Thin eave: 150 mm spare over at most 1700 mm. Thick eave: 450 over 5700.
  expect(errors(turnedPlan(plan("21/20"), turn))).toEqual([]);
  expect(errors(turnedPlan(plan("1.08"), turn))).toEqual(["E_ROOF_CEILING"]);
  // At 1500 mm the lining just touches the east plane. At 1510 it passes through it.
  expect(errors(turnedPlan(plan("1.1 flat 2800"), turn))).toEqual([]);
  expect(errors(turnedPlan(plan("1.1 flat 2811"), turn))).toEqual(["E_ROOF_CEILING"]);
});

// Four groups of eight per shape. Start each at the corresponding draw from
// seed 749 so reordering tests does not change a single sample.
it.each([
  [0, 0, 5],
  [0, 8, 6],
  [0, 16, 3],
  [0, 24, 5],
  [1000, 32, 4],
  [1000, 40, 6],
  [1000, 48, 4],
  [1000, 56, 5],
] as const)("agrees with dense sampling on both arms, left offset %i mm, starting at %i", (left, start, unsafe) => {
  let seed = 749;
  const pick = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % n;
  };
  for (let i = 0; i < 5 * start; i++) pick(1);
  let refused = 0;
  for (let i = 0; i < 8; i++) {
    const a = 300 + pick(5) * 100,
      b = 100 + pick(2) * 100;
    const arm = 1500 + pick(14) * 100,
      stem = 1400 + pick(7) * 100;
    const slope = 102 + pick(16);
    // Every 25 mm. Wall offsets, reflex corners and intersections with u=v lie on this lattice.
    let gap = Infinity;
    for (let y = a / 2; y <= 5900; y += 25) {
      const top = y <= arm - 100;
      for (let x = top ? 100 : left + 100; x <= (top ? 9000 - b / 2 : stem - 100); x += 25) {
        const u = y - a / 2,
          v = 9000 - b / 2 - x;
        const skin = 1200 + Math.min(a + u, b + v);
        gap = Math.min(gap, (skin - 1150) * 100 - slope * Math.min(u, v));
      }
    }
    const src = unequal(a, b, arm, stem, left, `${slope}/100`);
    expect(errors(src), src).toEqual(gap < 0 ? ["E_ROOF_CEILING"] : []);
    if (gap < 0) refused++;
  }
  expect(refused).toBe(unsafe);
});

it.each(TURNS)("retains both translated ridge fields but excludes a real hip, %s", (_, turn) => {
  for (const tilt of [0, 0.01]) {
    const point = (x: number, y: number) => `(${turn(x + 0.3, y)})`;
    const plan = `plan "Rotated" {
        units mm
        roof polygon ${point(0, 0)} ${point(7680, -2240)} ${point(9360, 3520)} ${point(1680, 5760 + tilt)} edges eave verge eave verge pitch 45
      }`;
    const r = resolvePlan(plan);
    expect(r.diagnostics).toEqual([]);
    const faces = r.ir!.elements.find((e) => e.kind === "roof")!.surfaces!;
    expect(faces).toHaveLength(2);
    for (const f of faces) {
      if (tilt) expect(f.ridge).toBeUndefined();
      else {
        expect(f.ridge).toHaveLength(2);
        for (const [x, y] of [turn(840.3, 2880), turn(8520.3, 640)])
          expect(f.ridge).toContainEqual({ x: expect.closeTo(x, 6), y: expect.closeTo(y, 6) });
      }
    }
  }
});

for (const depth of [120, 200, 201]) {
  it.each(TURNS)(`checks clear spans in both wall forms at ${depth} mm, %s`, (_, turn) => {
    const top = `(0,0) (8000,0) (8000,${depth})`;
    const bottom = `(0,${depth})`;
    for (const split of [false, true]) {
      const wall = split
        ? `${top} }\n wall id=b exterior thickness 200 { (8000,${depth}) ${bottom} (0,0)`
        : `${top} ${bottom} close`;
      for (const direction of ["ridge x", "ridge y", "rise down"]) {
        const plan = (lining: string) =>
          turnedPlan(
            `plan "Thin" {
            units mm
            wall id=a exterior thickness 200 { ${wall} }
            roof overhang 200 ${split ? "wall (a,b)" : ""} ${direction} pitch 45 eaves 1200 ${lining}
          }`,
            turn,
          );
        expect(errors(plan(""))).toEqual([]);
        expect(errors(plan("ceiling 500"))).toEqual(depth > 200 ? [] : ["E_ROOF_CEILING"]);
      }
    }
  });
}

const wing = `plan "Wing" {
  units mm
  wall id=a exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  wall id=b exterior thickness 200 { (2000,6000) (6000,6000) (6000,9000) (2000,9000) close }
  roof overhang 200 wall a ridge x pitch 45 eaves 1000
  roof overhang 200 wall b ridge y pitch 45 eaves 1000
  roof_window at (3000,5000) width 800 length 1000
}`;

it.each(TURNS)("refuses crossings at either valley and the ridge extension but allows contact, %s", (_, turn) => {
  const at = (x: number, y: number) => turnedPlan(wing.replace("(3000,5000)", `(${x},${y})`), turn);
  for (const x of [3000, 4000, 5000]) expect(errors(at(x, 5000))).toEqual(["E_ROOF_WINDOW_FACE"]);
  expect(errors(at(1200, 4500))).toEqual([]);
  // The left valley is x+y=8000. Projected half-length 300; half-width 400.
  const near = (x: number) => at(x, 5000).replace("length 1000", "length 848.528137424");
  expect(errors(near(2300))).toEqual([]);
  expect(errors(near(2301))).toEqual(["E_ROOF_WINDOW_FACE"]);
  // The infinite valley line runs past the apex; the finite seam does not.
  expect(errors(at(4700, 3400))).toEqual([]);
});

it("checks the final storey across placements and leaves a separate storey alone", () => {
  const [, a, b, main, other, window] = wing.split("\n").slice(1);
  const placed = `plan "Wing" {
    units mm
    import "bay.arch" as bay
    ${a}
    ${main}
    ${window}
    place bay() as side at (0,0)
    place bay() as second at (20000,0)
  }`;
  const world = makeVirtualWorld({ "bay.arch": `plan "Bay" {\n units mm\n ${b}\n ${other}\n}` });
  expect(resolvePlan(placed, { world }).diagnostics.map((d) => d.code)).toEqual(["E_ROOF_WINDOW_FACE"]);
  const levels = `plan "Wing" {
    units mm
    level 1 {
      ${b}
      ${other}
    }
    level 2 {
      ${a}
      ${main}
      ${window}
    }
  }`;
  expect(errors(levels)).toEqual([]);
});

it("charges the roof join to the active meter before testing a footprint", () => {
  const ir = resolvePlan(wing.replace("(3000,5000)", "(1200,4500)")).ir!;
  const check = () =>
    checkRoofWindows(ir.elements, ir.walls, () => {
      throw new Error("unexpected crossing");
    });
  const enough = withStepMeter(0, check);
  expect(enough).not.toHaveProperty("signal");
  expect(enough.used).toBeGreaterThan(2 * ir.elements.length + ir.walls.length);
  expect(withStepMeter(MAX_EVAL_STEPS - enough.used + 1, check)).toHaveProperty("signal");
});

const attic = (left: number) => `plan "Attic" {
  units mm
  level 1 height 2500 {
    wall exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    roof overhang 200 ridge x pitch 45 eaves 1500 dormer up 2500 5500 eaves 3600 pitch 10 ceiling 3400
  }
  level 2 {
    room id=r polygon (${left},200) (${left + 2000},200) (${left + 2000},1600) (${left},1600) label "阁楼"
  }
}`;
const roomOf = (src: string) => describe(src, { facts: ["headroom"] }).levels![1]!.headroom!.rooms[0]!;
const warnings = (src: string) => compile(src, { overlays: ["headroom"] }).diagnostics;

it.each(TURNS)("uses the dormer lining up to the main roof, including its 1 m line, %s", (_, turn) => {
  // 900 + tan(10°) (y - 100) = 1000 at y = 667.13. The room is 2 m wide.
  const along = (v: number) => turn(v, 0)[turn(1, 0)[0] === 0 ? 1 : 0];
  const [a, b] = [along(2500), along(5500)].sort((x, y) => x - y);
  const src = turnedPlan(attic(3000), turn).replace("2500 5500", `${a} (${b})`);
  const room = roomOf(src);
  expect(room.unlined).toBeUndefined();
  expect(room.bands).toEqual({ from_2_m2: 0, from_1_to_2_m2: 1.87, under_1_m2: 0.93 });
  expect(room.lines).toHaveLength(1);
  const line = room.lines![0]!;
  expect(line.threshold_mm).toBe(1000);
  for (const [x, y] of [turn(3000, 667.13), turn(5000, 667.13)])
    expect([line.from, line.to]).toContainEqual({ x: x + 0, y: y + 0 });
  expect(warnings(src)).toEqual([]);
});

it("keeps upper bounds beside a lined dormer, explains mixed coverage and accepts the suggested main lining", () => {
  // Outside, the main roof meets this floor at y=900. The mixed room takes one metre of each strip.
  expect(roomOf(attic(400))).toMatchObject({ unlined: true, no_headroom_m2: 1.4, bands: { under_1_m2: 1.4 } });
  const mixed = attic(1500);
  expect(roomOf(mixed)).toMatchObject({
    unlined: true,
    no_headroom_m2: 0.7,
    bands: { under_1_m2: 1.17, from_1_to_2_m2: 0.93 },
  });
  const said = warnings(mixed);
  expect(said.map((d) => d.code)).toEqual(["W_HEADROOM_NOT_DRAWN"]);
  expect(said[0]!.hints?.join(" ")).toContain("dormer's own lining");
  for (const h of [1300, 1400]) expect(warnings(mixed.replace("1500 dormer", `1500 ceiling ${h} dormer`))).toEqual([]);
  const noLining = attic(3000).replace(" ceiling 3400", "");
  expect(roomOf(noLining)).toMatchObject({ unlined: true, bands: { from_1_to_2_m2: 2.8 } });
  // The lining's highest point is below 3800 mm. The exterior still reaches that storey.
  expect(roomOf(attic(3000).replace("height 2500", "height 3800")).unlined).toBe(true);
});

it("allows contact with a fractional offset, but rejects a collar above the real plane", () => {
  const at = (y: number, flat: string) => `plan "Touch" {
    units mm
    wall exterior thickness 200 { (0,${y}) (12000,${y}) (12000,${y + 7000}) (0,${y + 7000}) close }
    roof overhang 200 edges eave eave eave eave pitch 45 eaves 1200 ceiling 1150 slope 1.1 flat ${flat}
  }`;
  for (const y of [0, 6100.3, -13100.3]) {
    expect(errors(at(y, "3900"))).toEqual([]);
    expect(errors(at(y, "3900.01"))).toEqual(["E_ROOF_CEILING"]);
  }
});

it("recognises parallel fractional wall runs without accepting a tilted hip", () => {
  const wall = (last: number) => `plan "Runs" {
    units mm
    wall exterior thickness 200 { (0,0) (10000/3,-1000) (10000/3+1680,4760) (1680,${last}) close }
    roof overhang 200 edges eave verge eave verge pitch 45
  }`;
  for (const last of [5760, 5760.01]) {
    const r = resolvePlan(wall(last));
    expect(r.diagnostics).toEqual([]);
    const faces = r.ir!.elements.find((e) => e.kind === "roof")!.surfaces!;
    expect(faces).toHaveLength(2);
    expect(faces.filter((s) => s.ridge)).toHaveLength(last === 5760 ? 2 : 0);
  }
});

const buried = wing.replace("at (3000,5000) width 800 length 1000", "id=sky at (3000,5400) width 400 length 400");

const extension = `plan "Extension" {
  units mm
  wall id=a exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  wall id=b exterior thickness 200 status new { (2000,6000) (6000,6000) (6000,9000) (2000,9000) close }
  roof overhang 200 wall a ridge x pitch 45 eaves 1000
  roof overhang 200 wall b ridge y pitch 45 eaves 1000 status new
  roof_window at (3000,5400) width 400 length 400 status demolish
}`;

// Roof overhangs need a supporting wall that stays, even when the roof comes out.
const removeWingRoof = (src: string) =>
  src.replace("200 status new", "200 status existing").replace("1000 status new", "1000 status demolish");

it.each(TURNS)("checks a removed window against the roofs present before the extension, %s", (_, turn) => {
  const src = turnedPlan(extension, turn);
  const preview = compile(src, { annotate: true });
  expect(preview.errors).toEqual([]);
  expect(preview.svg).toContain('data-arch-kind="roof_window"');
  expect(errors(src.replaceAll("status new", "status existing"))).toEqual(["E_ROOF_WINDOW_FACE"]);
  expect(errors(removeWingRoof(src))).toEqual(["E_ROOF_WINDOW_FACE"]);
});

it("keeps the two roof layouts separate when both window phases are present", () => {
  const both = extension
    .replace("roof_window at", "roof_window id=old at")
    .replace("\n}", "\n  roof_window id=next at (3000,5400) width 400 length 400 status new\n}");
  for (const [src, blocked] of [
    [both, "next"],
    [removeWingRoof(both), "old"],
  ] as const) {
    const said = resolvePlan(src).diagnostics.filter((d) => d.severity === "error");
    expect(said.map((d) => d.code)).toEqual(["E_ROOF_WINDOW_FACE"]);
    expect(said[0]!.message).toContain(`"${blocked}"`);
  }
});

it.each(TURNS)("requires an exposed host face, even between the seams, %s", (_, turn) => {
  // 1700 mm on the main roof, 2100 on the wing. The nearest valley is 400 mm away along x.
  expect(errors(turnedPlan(buried, turn))).toEqual(["E_ROOF_WINDOW_FACE"]);
  expect(errors(turnedPlan(buried.replace("5400", "4400"), turn))).toEqual([]);
});

it("checks both sides of the dormer cheek where it meets a wing", () => {
  const near = (x: number) =>
    wing
      .replace("eaves 1000", "eaves 1000 dormer down 2500 3800 eaves 2600 pitch 10")
      .replace("at (3000,5000) width 800 length 1000", `at (${x},5800) width 100 length 100 roof roof_2`);
  expect(errors(near(2300))).toEqual([]);
  expect(errors(near(2500))).toEqual(["E_ROOF_WINDOW_FACE"]);
  expect(errors(near(2700))).toEqual(["E_ROOF_WINDOW_FACE"]);
});

it("names the window and both roofs, and explains the joined valley in the catalogue", () => {
  const said = resolvePlan(wing.replace("roof_window at", "roof_window id=sky at")).diagnostics;
  expect(said.map((d) => d.code)).toEqual(["E_ROOF_WINDOW_FACE"]);
  for (const id of ["sky", "roof_1", "roof_2"]) expect(said[0]!.message).toContain(`"${id}"`);
  expect(explain("E_ROOF_WINDOW_FACE")).toMatch(/valley/);
});

it("names the wing covering the window when two wings cut the same face", () => {
  const two = buried
    .replaceAll("8000", "16000")
    .replace(
      "roof_window id=sky",
      `wall id=c exterior thickness 200 { (10000,6000) (14000,6000) (14000,9000) (10000,9000) close }
  roof overhang 200 wall c ridge y pitch 45 eaves 1000
  roof_window id=sky`,
    )
    .replace("(3000,5400)", "(11000,5400)");
  const said = resolvePlan(two).diagnostics;
  expect(said.map((d) => d.code)).toEqual(["E_ROOF_WINDOW_FACE"]);
  expect(said[0]!.message).toContain('"roof_3"');
  expect(said[0]!.message).not.toContain('"roof_2"');
});

it("leaves neither a drawn footprint nor a daylight source for a refused joined window", () => {
  const plan = parse(wing.replace("roof_window", 'room id=r at (2200,4200) size 1600x1600 label ""\n  roof_window'))
    .plan!;
  const { ir, diagnostics } = resolveAllWith(siteKeepReader, plan, BUILTIN_REGISTRY, NULL_WORLD);
  expect(diagnostics.map((d) => d.code)).toEqual(["E_ROOF_WINDOW_FACE"]);
  expect(ir.elements.find((e) => e.kind === "roof_window")).toMatchObject({
    roof: "",
    footprint: [],
    head: 0,
    sill: 0,
  });
  expect(roofLitRooms([ir])[0]!.size).toBe(0);
  const alone = parse(
    wing
      .replace("roof overhang 200 wall b", "# roof overhang 200 wall b")
      .replace("roof_window", 'room id=r at (2200,4200) size 1600x1600 label ""\n  roof_window'),
  ).plan!;
  const valid = resolveAllWith(siteKeepReader, alone, BUILTIN_REGISTRY, NULL_WORLD);
  expect(valid.diagnostics).toEqual([]);
  expect(roofLitRooms([valid.ir])[0]!.get("r")).toHaveLength(1);
});

const withStair = (x: number) => {
  const stair = `stair id=s at (${x},300) size 2000x900 dir`;
  return attic(3000)
    .replace("roof overhang", `${stair} up\n    roof overhang`)
    .replace("room id=r", `${stair} down\n    room id=r`);
};

it("measures the stair arrival and flight to the dormer lining and names it in lint", () => {
  const src = withStair(3000);
  const top = (s: string) => describe(s, { facts: ["stairs"] }).levels![1]!.stairs![0]!.under_roof;
  // At y=300 the level of the lining is 900 + 200 tan(10°).
  expect(top(src)).toEqual({ roof_level: 1, head_mm: 935.265, flight_mm: 935.265 });
  const low = lint(src).find((d) => d.code === "W_STAIR_HEADROOM_LOW")!;
  expect(low.message).toContain("lining");
  expect(low.hints?.join(" ")).not.toContain("build-up");
  expect(top(withStair(200))).toMatchObject({ unlined: true });
  expect(top(withStair(1800))).toMatchObject({ unlined: true });
});

it("reports the finished surface over a lifted door panel", () => {
  const src = attic(3000).replace(
    "room id=r",
    `wall id=w exterior thickness 200 { (0,200) (8000,200) }
    door garage id=g at (4000,200) width 1600 wall w lift vertical head 800
    room id=r`,
  );
  const result = describe(src);
  expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  const lift = result.levels![1]!.doors[0]!.lift!;
  expect(lift).toMatchObject({ headroom_to: "ceiling", headroom_mm: 135.265 });
  expect(lift.unlined).toBeUndefined();
  const bare = describe(src.replace(" ceiling 3400", ""));
  expect(bare.levels![1]!.doors[0]!.lift).toMatchObject({ headroom_to: "roof", unlined: true });
});

it("identifies the dormer lining at the floor even after joining a wing", () => {
  const src = `plan "Attic" {
    units mm
    level 1 height 2500 {
      wall id=a exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
      wall id=b exterior thickness 200 { (2000,6000) (6000,6000) (6000,9000) (2000,9000) close }
      roof overhang 200 wall a ridge x pitch 45 eaves 1500 dormer up 2500 5500 eaves 2600 pitch 10 ceiling 2400
      roof overhang 200 wall b ridge y pitch 45 eaves 1500
    }
    level 2 { room id=r at (3000,200) size 2000x1400 label "R" }
  }`;
  const past = (plan: string) => {
    expect(errors(plan)).toEqual([]);
    const found = lint(plan).filter((d) => d.code === "W_ROOM_PAST_ROOF");
    expect(found).toHaveLength(1);
    return found[0]!.message;
  };
  const finish = "the roof's lining of level 1 meets this floor";
  expect(past(src.replace("roof overhang 200 wall b", "# roof overhang 200 wall b"))).toContain(finish);
  expect(past(src)).toContain(finish);
  expect(past(src.replace("(3000,200)", "(200,200)"))).toContain("the roof of level 1 meets this floor");
});

it("checks the opening head against a dormer lining on a bare main roof", () => {
  const src = attic(3000).replace(
    "room id=r",
    `wall id=w exterior thickness 200 { (0,200) (8000,200) }
    window id=win at (4000,200) width 1600 wall w sill 100 head 950
    room id=r`,
  );
  const above = (plan: string) => {
    expect(errors(plan)).toEqual([]);
    return lint(plan).filter((d) => d.code === "W_OPENING_ABOVE_LINING" || d.code === "W_OPENING_ABOVE_ROOF");
  };
  const found = above(src);
  expect(found.map((d) => d.code)).toEqual(["W_OPENING_ABOVE_LINING"]);
  expect(found[0]!.message).toContain("the sloped ceiling of level 1");
  expect(above(src.replace("head 950", "head 900"))).toEqual([]);
  expect(above(src.replace(" ceiling 3400", ""))).toEqual([]);
});

it("does not claim a dormer lining when no lining is declared", () => {
  const said = warnings(attic(3000).replace(" ceiling 3400", ""));
  expect(said.map((d) => d.code)).toEqual(["W_HEADROOM_NOT_DRAWN"]);
  expect(said[0]!.hints?.join(" ")).not.toContain("dormer's own lining");
});
