/** Polygon furniture geometry, round trips, diagnostics and existing-plan byte identity. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { computeRoomClearances } from "../src/analyze/occupancy.js";
import { furnitureSummaries } from "../src/describe/furniture.js";
import * as core from "../src/index.js";
import { buildLintContext } from "../src/lint/context.js";
import { swingObstructed } from "../src/lint/rules/doors.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { lintStoreys } from "../src/lint/storeys.js";
import { resolvedToJson } from "../src/plan-json/to-json.js";
import { allStoreysDigestWith, sha256 } from "./helpers/byte-identity-digest.js";
import { outlinePurse, sourceConflicts } from "../src/repair.js";
import { doorwayBlocked } from "../src/lint/rules/doorway.js";
import { scaleSource } from "../src/cli/transform.js";
import { compareScaled } from "../src/cli/transform-check.js";
import { exampleNames } from "./helpers/corpus.js";

const plan = (body: string): string => `plan "Polygon furniture" {
  units mm
  ${body}
}`;

const island = `let depth = 1422
  furniture island id=kitchen_island polygon
    (0,483)
    (0,0)
    (2007,0)
    (2007,depth)
    (940,depth)
    label "Island"`;

const counter =
  "furniture counter polygon (0,0) (2000,0) (2000,400) (300,400) (300,1500) (2000,1500) (2000,1900) (0,1900)";

describe("polygonal furniture", () => {
  it("draws the authored footprint without a built-in fitting and round-trips through Plan JSON", () => {
    const src = plan(island);
    const { svg, errors } = core.compile(src);
    expect(errors).toEqual([]);
    expect(svg.match(/<g id="A-FURN"[^>]*>([\s\S]*?)<\/g>/)?.[1]?.match(/<polygon\b/g)).toHaveLength(1);
    expect(svg).toContain('points="0,483 0,0 2007,0 2007,1422 940,1422"');
    const { json } = core.planToJson(src);
    expect(json?.furniture[0]?.polygon).toHaveLength(5);
    const roundTrip = core.planJsonToArch(json);
    expect(roundTrip.diagnostics).toEqual([]);
    expect(core.compile(roundTrip.source!).svg).toBe(svg);
    expect(core.compile(core.format(src)).svg).toBe(svg);
  });

  it("finds actual overlaps without blocking the empty corner of the bounding box", () => {
    const src = plan(`${island}
  furniture bin id=outside at (50,1050) size 200x200 label "Outside"
  furniture bin id=inside at (1550,1050) size 200x200 label "Inside"`);
    const overlaps = core.lint(src).filter((d) => d.code === "W_FURNITURE_OVERLAP");
    expect(overlaps.map((d) => d.message)).toEqual(['Furniture "Inside" overlaps "Island".']);
  });

  it("keeps the declared room through placement, rotation and reflection", () => {
    const src = plan(`component kitchen() {
      room id=k at (0,0) size 3000x3000
      furniture island id=i polygon (300,400) (1400,400) (1400,1800) in k
    }
    place kitchen() as west at (2000,3000) rotate 90 mirror x`);
    expect(core.compile(src).errors).toEqual([]);
    expect(core.describe(src).furniture?.[0]).toMatchObject({ id: "west.i", room: "west.k" });
    expect(core.lint(src).some((d) => d.code === "W_FIXTURE_WRONG_ROOM")).toBe(false);
  });

  it("leaves furniture in the empty corner in place when repairing a clean plan", () => {
    const src = plan(`${island}
      furniture bin id=outside at (50,1050) size 200x200`);
    expect(core.repair(src)).toMatchObject({ source: src, changes: [], unresolved: [] });
    const overlap = core.repair(src.replace("(50,1050)", "(1550,1050)"));
    expect(overlap.changes.map(({ id }) => id)).toEqual(["outside"]);
  });

  it("measures 800 mm of declared and catalogue clearance in a concave footprint", () => {
    const declared = plan(`${counter}
      furniture stool at (500,500) size 200x200 clear front 1000`);
    expect(core.describe(declared).furniture?.[1]?.clear?.front?.measured).toBe(800);
    expect(core.lint(declared).find((d) => d.code === "W_FURN_CLEAR_FRONT")?.message).toContain("800 mm");

    const catalogued = plan(`${counter}
      furniture basin at (500,650) size 600x600`);
    expect(core.lint(catalogued).find((d) => d.code === "W_FURN_CLEARANCE")?.message).toContain("250 mm");
  });

  it.each([
    ["W_FURNITURE_ON_VOID", "void id=v at (600,550) size 400x300", "(600,1450)"],
    ["W_FURNITURE_ON_STAIR", "stair id=s at (600,550) size 300x550 dir up", "(600,1100)"],
  ])("tests the furniture shape against the floor for %s", (code, feature, overlap) => {
    const src = plan(`${counter}\n${feature}`);
    expect(core.compile(src).errors).toEqual([]);
    expect(core.lint(src).some((d) => d.code === code)).toBe(false);
    expect(core.lint(src.replace("(600,550)", overlap)).some((d) => d.code === code)).toBe(true);
  });

  it("checks declared room containment using the outline and its edges", () => {
    const src = plan(`room id=k polygon (0,0) (2000,0) (2000,800) (800,800) (800,2000) (0,2000)
      furniture island polygon (100,100) (1800,100) (1800,500) (500,500) (500,1800) (100,1800) in k`);
    expect(core.lint(src).some((d) => d.code === "W_FIXTURE_WRONG_ROOM")).toBe(false);
    expect(core.lint(src.replace("(500,500) ", "")).some((d) => d.code === "W_FIXTURE_WRONG_ROOM")).toBe(true);
  });

  it("does not name a second obstruction when its outline leaves the approach empty", () => {
    const src = plan(`${counter}
      wall id=w interior thickness 100 { (1000,575) (1000,1325) }
      door on w at 50% width 600
      furniture bin at (1100,800) size 200x200 label "Bin"`);
    const warning = core.lint(src).find((d) => d.code === "W_DOORWAY_BLOCKED");
    expect(warning?.message).toContain("Bin");
    expect(warning?.hints?.join(" ")).not.toContain("counter");
    expect(warning?.hints?.join(" ")).not.toContain("every piece");
  });

  it("skips symbol-specific facing, bed head and WC side rules for outlines", () => {
    const rules = [
      "W_FIXTURE_BACK_TO_ROOM",
      "W_BED_HEAD_AT_WINDOW",
      "W_WC_SIDE_CLEARANCE",
      "W_ACCESSIBLE_WC_SIDE_WALL",
    ];
    const src = plan(`room id=r at (0,0) size 6000x4000 label "Accessible WC"
      wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
      window on w at 1500 width 1000 sill 500
      furniture bed at (1000,100) size 1000x1800
      furniture wc at (100,2500) size 450x700
      furniture wc at (3500,2500) size 450x700`);
    expect(
      core
        .lint(src)
        .filter((d) => rules.includes(d.code ?? ""))
        .map((d) => d.code),
    ).toEqual(expect.arrayContaining(rules));
    const polygons = src
      .replace("at (1000,100) size 1000x1800", "polygon (1000,100) (2000,100) (2000,1900) (1000,1900)")
      .replace("at (100,2500) size 450x700", "polygon (100,2500) (550,2500) (550,3200) (100,3200)")
      .replace("at (3500,2500) size 450x700", "polygon (3500,2500) (3950,2500) (3950,3200) (3500,3200)");
    expect(core.compile(polygons).errors).toEqual([]);
    expect(core.lint(polygons).filter((d) => rules.includes(d.code ?? ""))).toEqual([]);
  });

  it("renames variable references in every vertex", () => {
    const src = plan(island.replace("(0,483)", "(0,depth - 939)"));
    const edits = core.rename(src, src.indexOf("depth"), "reach");
    expect(edits?.map(({ span }) => span.start).sort((a, b) => a - b)).toEqual(
      [...src.matchAll(/depth/g)].map(({ index }) => index),
    );
  });

  it("counts polygon swing tests against the plan's allowance", () => {
    const src = plan(`wall id=w interior thickness 100 { (0,0) (4000,0) }
      door on w at 50% width 900
      furniture island polygon (1550,-300) (2450,-300) (2450,300) (1550,300)`);
    const { ir, levels } = core.resolvePlan(src);
    expect(ir).toBeDefined();
    const run = (left: number) => {
      const [storey] = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm, { planSteps: { left } });
      const skipped: string[] = [];
      const ctx = buildLintContext(storey!.ir, DEFAULT_RULESET, [], storey!.building, (reason) => skipped.push(reason));
      return { warnings: swingObstructed.check(ctx), skipped };
    };
    expect(run(10_000).warnings).toHaveLength(1);
    expect(run(0)).toEqual({ warnings: [], skipped: ["plan-budget"] });
  });

  it("counts an outline's approach read against the plan's allowance", () => {
    // More points than the steps a storey has before the plan's allowance is asked.
    const top = Array.from({ length: 200 }, (_, i) => `(${1550 + 4 * i},${100 + (i % 2)})`).join(" ");
    const src = plan(`wall id=w interior thickness 100 { (0,0) (4000,0) }
      door on w at 50% width 900
      furniture bench polygon ${top} (2450,100) (2450,300) (1550,300)`);
    const { ir, levels } = core.resolvePlan(src);
    const run = (left: number) => {
      const [storey] = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm, { planSteps: { left } });
      const skipped: string[] = [];
      const ctx = buildLintContext(storey!.ir, DEFAULT_RULESET, [], storey!.building, (reason) => skipped.push(reason));
      return { found: doorwayBlocked.check(ctx).map((d) => d.code), skipped: [...new Set(skipped)] };
    };
    expect(run(10_000)).toEqual({ found: ["W_DOORWAY_BLOCKED"], skipped: [] });
    expect(run(0)).toEqual({ found: [], skipped: ["plan-budget"] });
  });

  describe("repair and outlines", () => {
    /** `n` combs of `teeth` teeth, each box over the next. */
    const combs = (n: number, teeth: number): string => {
      const comb = (x: number, y: number): string => {
        const step = 5000 / teeth;
        const points = [
          [x, y],
          [x + 5000, y],
        ];
        for (let i = teeth - 1; i >= 0; i--) {
          const a = x + i * step;
          points.push([a + 40, y + 10], [a + 40, y + 2000], [a + 20, y + 2000], [a + 20, y + 10]);
        }
        return [...points, [x, y + 10]].map(([a, b]) => `(${a},${b})`).join(" ");
      };
      return Array.from({ length: n }, (_, i) => `furniture bench id=c${i} polygon ${comb(0, i * 15)}`).join("\n");
    };
    const counting = () => {
      const purse = outlinePurse();
      const asked: number[] = [];
      const count = (steps: number): void => {
        asked.push(steps);
        purse(steps);
      };
      const pay = Object.assign(count, { known: purse.known });
      return { pay, asked };
    };

    it("pays for each comparison before it is made, and stops at the limit", () => {
      const few = counting();
      expect(sourceConflicts(plan(combs(2, 10)), {}, few.pay)?.conflicts.size).toBe(1);
      // Two rings of 43 points are paid for before the price of comparing them is reckoned.
      expect(few.asked[0]).toBe(86);
      expect(few.asked[1]).toBeGreaterThan(86);
      const short = counting();
      short.pay(4_999_900);
      expect(sourceConflicts(plan(combs(2, 10)), {}, short.pay)).toBeNull();
      expect(short.asked).toEqual([4_999_900, ...few.asked.slice(0, 2)]);
    });

    it("changes nothing and says so when the outlines are past the limit", () => {
      const src = plan(`room id=k at (-500,-500) size 9000x9000
        furniture wardrobe id=w at (-700,7000) size 1000x600 in k
        ${combs(40, 50)}`);
      const r = core.repair(src);
      expect(r).toMatchObject({ source: src, changed: false, changes: [] });
      expect(r.unresolved).toHaveLength(1);
      expect(r.unresolved[0]).toMatchObject({ id: "plan", reason: expect.stringContaining("reached its work limit") });
    });

    it("names an outline lint flags and says repair does not move it", () => {
      const src = plan(`room id=r at (0,0) size 4000x3000
        wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
        furniture counter id=u polygon (-300,1000) (900,1000) (900,1600) (-300,1600) in r
        furniture counter id=v polygon (2000,1000) (2900,1000) (2900,1600) (2000,1600) in r`);
      const codes = core.lint(src).map((d) => d.code);
      expect(codes).toEqual(expect.arrayContaining(["W_FIXTURE_WRONG_ROOM", "W_FURNITURE_WALL_COLLISION"]));
      const notes = core.repair(src).unresolved.filter((u) => /polygon/.test(u.reason));
      expect(notes.map((u) => u.id)).toEqual(["u"]);
      expect(notes[0]!.reason).toMatch(
        /W_FURNITURE_WALL_COLLISION.*W_FIXTURE_WRONG_ROOM.*does not move a piece drawn by/,
      );
    });
  });

  it.each([
    ["the rectangle's four corners", 80, "(-80,1000) (900,1000) (900,1600) (-80,1600)", "at (-80,1000) size 980x600"],
    ["the same past the slack", 120, "(-120,1000) (900,1000) (900,1600) (-120,1600)", "at (-120,1000) size 1020x600"],
  ])("gives an outline in a polygon room the rectangle's overhang: %s", (_, over, points, rect) => {
    const room = "room id=k polygon (0,0) (6000,0) (6000,3000) (4000,3000) (4000,5000) (0,5000)\n";
    const wrong = (piece: string) =>
      core.lint(plan(`${room}furniture counter ${piece} in k`)).some((d) => d.code === "W_FIXTURE_WRONG_ROOM");
    expect(wrong(rect)).toBe(over > 100);
    expect(wrong(`polygon ${points}`)).toBe(over > 100);
    // An L with the same side past the room's edge.
    expect(wrong(`polygon (${-over},1000) (900,1000) (900,2500) (300,2500) (300,1600) (${-over},1600)`)).toBe(
      over > 100,
    );
  });

  it.each([
    ["a sharp end 900 mm out", "(-900,2000) (3000,1750) (3000,2250)", true],
    ["a sharp end 150 mm out", "(-150,2000) (3000,1750) (3000,2250)", true],
    ["a sharp end 90 mm out", "(-90,2000) (3000,1750) (3000,2250)", false],
    [
      "an L over a corner of the room by the slack on both sides",
      "(-95,-95) (1000,-95) (1000,500) (500,500) (500,1500) (-95,1500)",
      false,
    ],
  ])("holds every corner of an outline to the overhang: %s", (_, points, wrong) => {
    const src = plan(`room id=k at (0,0) size 4000x4000\n furniture counter polygon ${points} in k`);
    expect(core.compile(src).errors).toEqual([]);
    expect(core.lint(src).some((d) => d.code === "W_FIXTURE_WRONG_ROOM")).toBe(wrong);
  });

  it("gives an outline no transposed-footprint warning", () => {
    const turned = (piece: string) =>
      core.lint(plan(`furniture bed ${piece}`)).some((d) => d.code === "W_FOOTPRINT_TRANSPOSED");
    expect(turned("at (0,0) size 2000x1500")).toBe(true);
    expect(turned("polygon (0,0) (2000,0) (2000,1500) (0,1500)")).toBe(false);
  });

  it("takes its size from the outline it keeps, not from a spike that encloses nothing", () => {
    const { ir } = core.resolvePlan(plan("furniture island polygon (0,0) (1000,0) (1000,3000) (1000,1000) (0,1000)"));
    const f = ir!.elements.find((e) => e.kind === "furniture");
    expect(f).toMatchObject({ at: { x: 0, y: 0 }, size: { w: 1000, h: 1000 } });
  });

  it.each(["clear_corners", "clear_allow", "rotate"])("refuses `%s` beside a polygon in Plan JSON", (key) => {
    const { json } = core.planToJson(plan(island));
    Object.assign(json!.furniture[0]!, { [key]: key === "rotate" ? 90 : key === "clear_allow" ? {} : true });
    expect(
      core
        .planJsonToArch(json)
        .diagnostics.map((d) => d.message)
        .join(),
    ).toContain(key);
  });

  it("scales an outline with its plan, and refuses one whose corners do not all scale", () => {
    const src = plan(`room id=k at (0,0) size 5000x5000
      furniture island id=u polygon (1000,1000) (3000,1000) (3000,3000) (2000,3000) (2000,2000) (1000,2000) in k
      furniture bin at (4000,4000) size 300x300`);
    const scaled = scaleSource(src, "0.5");
    const out = (scaled as { source: string }).source;
    expect(out).toContain("polygon (500,500) (1500,500) (1500,1500) (1000,1500) (1000,1000) (500,1000)");
    expect(out).toContain("at (2000,2000) size 300x300");
    expect(compareScaled(src, out, 0.5)).toMatchObject({ ok: true });
    expect(compareScaled(src, out.replace("(1000,1000)", "(1100,1000)"), 0.5)).toMatchObject({ ok: false, id: "u" });
  });

  it("finds the room of an outline by a point inside it, not by its box's centre", () => {
    // A bed in an L round the kitchen: its box is centred on the kitchen.
    const r6 = (piece: string) =>
      (
        core.taste(
          plan(`room id=k at (1000,1000) size 4000x4000 label "Kitchen" uses kitchen
          room id=b polygon (0,0) (5000,0) (5000,1000) (1000,1000) (1000,5000) (0,5000) label "Bedroom" uses bedroom
          furniture bed ${piece}`),
        ) as any
      ).criteria.find((c: any) => c.id === "R6")?.measured;
    expect(r6("polygon (0,0) (4500,0) (4500,900) (900,900) (900,4500) (0,4500)")).toEqual({ num: 1, den: 1 });
    expect(r6("at (2000,2000) size 1500x2000")).toEqual({ num: 0, den: 1 });
  });

  /** The codes of `rules` a plan raises, with its outline and with the box round it. */
  const twoWays = (src: string, outline: string, box: string, rules: RegExp) => {
    const codes = (piece: string) =>
      core.lint(plan(src.replace("PIECE", piece))).flatMap((d) => (rules.test(d.code ?? "") ? [d.code] : []));
    expect(core.compile(plan(src.replace("PIECE", outline))).errors).toEqual([]);
    return { outline: codes(outline), box: codes(box) };
  };
  const shell = `room id=k at (0,0) size 8000x6000 uses kitchen
    room id=h right-of k size 4000x6000 uses hall
    walls from rooms exterior 200 partition 100 { open between k and h }
    `;

  it.each([
    [
      "a wide opening",
      `${shell}furniture bench PIECE`,
      "polygon (6000,300) (7900,300) (7900,900) (6600,900) (6600,5100) (7900,5100) (7900,5700) (6000,5700)",
      "at (6000,300) size 1900x5400",
      /^W_DOORWAY_BLOCKED$/,
    ],
    [
      "the floor before an exit",
      `${shell}door on h.right at center width 1000 swing into h
      furniture bench PIECE`,
      "polygon (9000,300) (11400,300) (11400,900) (9600,900) (9600,4000) (9000,4000)",
      "at (9000,300) size 2400x3700",
      /^W_EXIT_APPROACH_BLOCKED$/,
    ],
    [
      "a bed's clear corner",
      `${shell}furniture bed at (1000,1000) size 1400x2000 clear front 800 clear sides 700 clear corners
      furniture wardrobe PIECE`,
      "polygon (2500,5000) (4500,5000) (4500,3000) (4000,3000) (4000,4500) (2500,4500)",
      "at (2500,3000) size 2000x2000",
      /^W_FURN_CLEAR_SIDES$/,
    ],
    [
      "a window",
      `${shell}window on k.top at center width 1200
      furniture wardrobe PIECE`,
      "polygon (1500,120) (3000,120) (3000,1200) (5500,1200) (5500,1800) (1500,1800)",
      "at (1500,120) size 4000x1680",
      /^W_FURNITURE_OVER_WINDOW$/,
    ],
  ])("reads the outline, not its box, at %s", (_, src, outline, box, rules) => {
    const { outline: read, box: whole } = twoWays(src, outline, box, rules);
    expect(whole).toHaveLength(1);
    expect(read).toEqual([]);
  });

  it("still reports a wide opening an outline does narrow, with the width it leaves", () => {
    const src = plan(`${shell}furniture bench id=u
      polygon (6000,300) (7900,300) (7900,2700) (6600,2700) (6600,3600) (7900,3600) (7900,5700) (6000,5700)`);
    const d = core.lint(src).find((d) => d.code === "W_DOORWAY_BLOCKED");
    expect(d?.message).toContain("leaves 900 mm of its 5800 mm clear");
  });

  it("measures an overlap with a column on the outline", () => {
    const over = (piece: string) =>
      core
        .lint(plan(`${shell}column at (2000,2000) size 400x400\n furniture bench ${piece}`))
        .find((d) => d.message.includes("overlaps a column"))?.message;
    expect(over("at (1000,1000) size 1300x1300")).toContain("by 300x300 mm");
    // An L whose foot stands on the column's upper left, and whose box reaches as far as the rectangle.
    expect(over("polygon (1000,1000) (2300,1000) (2300,1500) (2100,1500) (2100,2300) (1000,2300)")).toContain(
      "by 100x300 mm",
    );
  });

  it("finds the chair that faces away from an outline table it only shares a box with", () => {
    const chair = (at: string) =>
      core
        .lint(
          plan(`${shell}furniture table polygon (1000,1000) (3000,1000) (3000,1600) (1600,1600) (1600,3000) (1000,3000)
          furniture chair ${at}`),
        )
        .some((d) => d.code === "W_SEAT_FACING_AWAY");
    expect(chair("at (1700,2400) size 450x450")).toBe(true);
    expect(chair("at (2000,1700) size 450x450 rotate 180")).toBe(false);
  });

  it.each(["size 1000x1000", "rotate 90", "arc (0,1000) radius 2000"])(
    "points at the unsupported clause %s",
    (clause) => {
      const src = plan(`furniture island polygon (0,0) (1000,0) (1000,1000) ${clause}`);
      const [d] = core.compile(src).diagnostics;
      expect(d?.span?.start).toBe(src.indexOf(clause));
      expect(d?.message).toContain(clause.startsWith("arc") ? "straight edges" : "only label, seating and in");
    },
  );

  it("copies the footprint points in summaries and Plan JSON", () => {
    const { ir } = core.resolvePlan(plan(island));
    const f = ir!.elements.find((e) => e.kind === "furniture")!;
    if (f.kind !== "furniture") throw new Error("expected furniture");
    const summary = furnitureSummaries([f], [], [], [])[0]?.polygon;
    const json = resolvedToJson(ir!).furniture[0]?.polygon;
    for (const ring of [summary, json]) {
      expect(ring).toEqual(f.poly);
      expect(ring).not.toBe(f.poly);
      expect(ring?.[0]).not.toBe(f.poly?.[0]);
    }
  });

  it("uses the ring when measuring a declared clearance", () => {
    const src = plan(`${island}
  furniture custom id=upper at (50,600) size 200x200 clear front 800
  furniture custom id=lower at (1550,1600) size 200x200 rotate 180 clear front 400`);
    const pieces = core.describe(src).furniture!;
    expect(pieces.find((f) => f.id === "upper")?.clear?.front?.measured).toBe(800);
    expect(pieces.find((f) => f.id === "lower")?.clear?.front?.measured).toBe(178);
  });

  it("uses the ring for wall collisions and clear floor", () => {
    const src = plan(`${island}
  room id=k at (-500,-500) size 3000x2500
  wall id=outside interior thickness 100 { (50,1050) (250,1050) }
  wall id=entry exterior thickness 100 { (-500,-500) (2500,-500) }
  door on entry at 50% width 900`);
    expect(core.lint(src).some((d) => d.code === "W_FURNITURE_WALL_COLLISION")).toBe(false);
    expect(
      core
        .lint(src.replace("(50,1050) (250,1050)", "(1550,1050) (1750,1050)"))
        .some((d) => d.code === "W_FURNITURE_WALL_COLLISION"),
    ).toBe(true);
    const { ir } = core.resolvePlan(src);
    const room = ir!.elements.find((e) => e.kind === "room")!;
    const piece = ir!.elements.find((e) => e.kind === "furniture")!;
    if (room.kind !== "room" || piece.kind !== "furniture") throw new Error("expected a room and a piece");
    const [floor] = computeRoomClearances(
      [room],
      [piece],
      ir!.elements.filter((e) => e.kind === "door"),
      [],
      ir!.walls,
      200,
    );
    expect(floor!.totalClearAreaM2).toBeGreaterThan(5);
  });

  it.each(["(0,0) (1000,0) (2000,0)", "(0,0) (1000,1000) (1000,0) (0,1000)"])(
    "reports invalid footprints with a source span: %s",
    (points) => {
      const { diagnostics } = core.compile(plan(`furniture island polygon ${points}`));
      expect(diagnostics).toEqual([expect.objectContaining({ code: "E_FURN_POLYGON", span: expect.any(Object) })]);
    },
  );

  // Measured on f62f98624, before polygon furniture. Use small batches so the corpus
  // law stays within the local gate's per-test time limit.
  it.each([
    // RM9.949 (was f826f578): a sliding door is read by its one moving panel, or the example door changed.
    // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was f826f578).
    [0, "49e5d9e8fc75674a7c30aa5cdbc57ab9466de6690aa5bce0fe51d2c53de0d36e"],
    // RM9.949 (was 67df1971): a sliding door is read by its one moving panel, or the example door changed.
    // RM9.820 (was 67df1971): overall size rounded to 0.01 mm.
    // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 67df1971).
    [6, "fb7efb03616875208405d6e44490a8889bd1f9b7812a453f99da6b9cc3de6e79"],
    // RM9.1013: a `sofa_l` is checked by the L it draws (was c434b2ec). RM9.936 (RM-D487, was 5ec43720): hillside-villa's garage is 200 mm short of two bays and says `expect`.
    // RM9.949 (was 0758890c): a sliding door is read by its one moving panel, or the example door changed.
    // RM9.820 (was 0758890c): overall size rounded to 0.01 mm.
    // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 6014ad10).
    // RM9.1069: the opening over a stair is drawn over it (was 99578d38).
    // RM9.936 (RM-D487, was 5ec43720): hillside-villa's garage is 200 mm short of two bays and says `expect`.
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 5ec43720).
    // RM9.1103: hexagon-pavilion's sliding door writes `slide right`; RM-D488: `detourRatio` counts from the door's inner wall face (hillside-villa) (was a59e012c).
    [12, "71dfdcc286bb79fbd916da1aabfe919a415d3f27b32ae9dc297d29f94fff2ad2"],
    // RM9.949 (was c4d4112c): a sliding door is read by its one moving panel, or the example door changed.
    // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 7ace9037).
    // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was c4d4112c).
    [18, "7cebe6eb91f706b51f7825c6390fe457143df27edd9aa42c1300a335c25b8f46"],
    // RM9.949 (was bc90edc6): a sliding door is read by its one moving panel, or the example door changed.
    // RM-D488: `detourRatio` counts from the door's inner wall face (was bc90edc6).
    [24, "ab0b58cd2c0ea75eb35b005231b0b887b2662bb8362185a2e48d7b716208b94c"],
    // RM9.949 (was c4d2c3cf): a sliding door is read by its one moving panel, or the example door changed.
    // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was c4d2c3cf).
    [30, "88b66a38bc2b2b9bcb0e5404ceb84c213e3954ee898773ffbc5d75e49c3216ac"],
    // RM-D488: `detourRatio` counts from the door's inner wall face (was ce4e4d1c).
    [36, "7f5a012474da9083a1881dce15fc004261454b972699de012b23257acc0ead72"],
  ] as const)(
    "holds the SVG, describe and lint bytes of the shipped examples from index %i",
    { timeout: 60_000 },
    (first, digest) => {
      const files = exampleNames();
      expect(files).toHaveLength(38);
      const rows = files
        .slice(first, first + 6)
        .map((name) => [name, allStoreysDigestWith(core, readFileSync(`examples/${name}`, "utf8"))]);
      expect(sha256(JSON.stringify(rows))).toBe(digest);
    },
  );
});
