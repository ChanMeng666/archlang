/**
 * The headroom facts of `door garage … lift` (card RM9.340, second part; design
 * `docs/plans/product-roadmap/design/sectional-door-lift.md`, § `describe()`): from the head to the lowest point of what
 * is above, over the whole area the open panel takes. Every expected number is worked out by hand from the plan
 * beside it, never read back from the compiler.
 */

import { describe as suite, expect, it } from "vitest";
import { countAnalysisSteps } from "../src/analysis-steps.js";
import { describeWithoutClearHeights } from "../src/describe.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { describe as describePlan } from "../src/index.js";

/** The hall of issue #1980: 5550 x 9000 outside, walls 240, so the inner faces are x 240 and 5310, y 240 and 8760.
 *  The door stands from x 1025 to 4525 in the top gable, and its panel lies from y 240 down the page. */
const hall = (o: { n?: string; door?: string; wall?: string } = {}): string => {
  const { n = "", door = "lift standard head 3500", wall = "" } = o;
  return `  wall id=shell${n} exterior thickness 240 ${wall} { (120,120) (5430,120) (5430,8880) (120,8880) close }
  room id=g${n} at (120,120) size 5310x8760 label "Hall"
${door && `  door garage id=gate${n} at (2775,120) width 3500 wall shell${n} ${door}`}`;
};
const plan = (body: string, height = "height 5775"): string => `plan "Lift" {\n  units mm\n  ${height}\n${body}\n}\n`;
const GABLE = "\n  roof overhang 300 ridge y pitch 45 eaves 3000";

type Lift = NonNullable<ReturnType<typeof describePlan>["doors"][number]["lift"]>;
/** The headroom keys of the `lift` of each door, every storey's, lowest first. */
function headrooms(src: string): Partial<Lift>[] {
  const s = describePlan(src);
  expect(s.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return (s.levels ?? [s])
    .flatMap((l) => l.doors)
    .flatMap(({ lift }) => {
      if (!lift) return [];
      const { kind: _k, rises_mm: _r, overhead_depth_mm: _o, clear_depth_mm: _c, ...rest } = lift;
      return [rest];
    });
}
const roof = (mm: number) => ({ headroom_mm: mm, headroom_to: "roof", unlined: true });
const to = (what: string, mm: number) => ({ headroom_mm: mm, headroom_to: what });

suite("what is above, the first the plan states", () => {
  it("the outer face of a pitched roof: 525 at the jambs of the gable", () => {
    // 3000 + 1025 = 4025 over the left jamb, 3000 + (5550 - 4525) = 4025 over the right one; 5775 at the ridge.
    expect(headrooms(plan(hall() + GABLE))).toEqual([roof(525)]);
    // The panel of the other two ends elsewhere, and a gable is level along its ridge.
    expect(headrooms(plan(hall({ door: "lift high 1200 head 3500" }) + GABLE))).toEqual([roof(525)]);
    expect(headrooms(plan(hall({ door: "lift vertical head 3500" }) + GABLE))).toEqual([roof(525)]);
  });

  it("the height of the wall: 2275 under the flat outline", () => {
    const flat = "\n  roof overhang 300";
    expect(headrooms(plan(hall() + flat))).toEqual([to("wall", 2275)]);
    // Written on the wall alone.
    expect(headrooms(plan(hall({ wall: "height 5775" }) + flat, ""))).toEqual([to("wall", 2275)]);
  });

  it("a roof that falls into the room is read at the far end of the panel, not at the door", () => {
    const shed = (door: string, side: string): Partial<Lift>[] =>
      headrooms(plan(hall({ door }) + `\n  roof overhang 300 rise ${side} pitch 45 eaves 4000`, "height 20000"));
    // It rises to the door's wall from 4000 at y 9000. The panel ends at y 240 + 3500 = 3740: 4000 + 5260 = 9260.
    expect(shed("lift standard head 3500", "up")).toEqual([roof(5760)]);
    // `high 1200` ends at y 2540: 4000 + 6460 = 10460.
    expect(shed("lift high 1200 head 3500", "up")).toEqual([roof(6960)]);
    // `vertical` stays at the wall face, y 240: 4000 + 8760 = 12760.
    expect(shed("lift vertical head 3500", "up")).toEqual([roof(9260)]);
    // The other way round the low end is at the wall face: 4000 + 240 = 4240.
    expect(shed("lift standard head 3500", "down")).toEqual([roof(740)]);
  });

  it("a declared lining, before the roof", () => {
    // 2900 at the inner face, x 240: 2900 + 785 = 3685 over the jamb at x 1025.
    expect(headrooms(plan(hall() + GABLE + " ceiling 2900"))).toEqual([to("ceiling", 185)]);
    // A collar at 3600 is the lowest once the lining is above it: 3185 + 785 = 3970 over the jambs.
    expect(headrooms(plan(hall() + GABLE + " ceiling 3185 flat 3600"))).toEqual([to("ceiling", 100)]);
    // Before the storey's clear height too.
    expect(headrooms(plan(hall() + GABLE + " ceiling 2900", "height 5775 clear 2600"))).toEqual([to("ceiling", 185)]);
  });

  it("the clear height a storey writes, before the wall's", () => {
    expect(headrooms(plan(hall(), "height 5775 clear 4200"))).toEqual([to("clear", 700)]);
  });

  it("a clear height taken from the slab above", () => {
    const src = plan(
      `  level 1 height 4500 {\n${hall({ n: "1" })}\n  }\n  level 2 height 3000 slab 300 {\n${hall({ n: "2", door: "" })}\n  }`,
      "",
    );
    expect(headrooms(src)).toEqual([to("clear", 700)]);
  });

  it("no written height: the default of 3000 is no figure", () => {
    const low = "lift standard head 2200";
    expect(headrooms(plan(hall({ door: low }), ""))).toEqual([{ headroom_omitted: "no-height" }]);
    // Nor are eaves nobody wrote, which stand at it; the storey's clear height is written.
    const bare = "\n  roof overhang 300 ridge y pitch 45";
    expect(headrooms(plan(hall({ door: low }) + bare, ""))).toEqual([{ headroom_omitted: "no-height" }]);
    expect(headrooms(plan(`level 1 clear 2700 {\n${hall({ door: low })}${bare}\n}`, ""))).toEqual([to("clear", 500)]);
    // With the storey's height written the eaves stand at that: 2900 + 1025 - 2200.
    expect(headrooms(plan(hall({ door: low }) + bare, "height 2900"))).toEqual([roof(1725)]);
    // A lining over the whole area is under its own roof, whatever that one's height: 2900 + 785 - 2200.
    expect(headrooms(plan(`${hall({ door: low })}${bare} ceiling 2900`, ""))).toEqual([to("ceiling", 1485)]);
    // Nor is the default head, whatever is above.
    expect(headrooms(plan(hall({ door: "lift vertical" }) + GABLE))).toEqual([{ headroom_omitted: "no-height" }]);
  });

  it("only part of the area under a declared roof", () => {
    const canopy = (y: number) =>
      `\n  roof polygon (0,-500) (5550,-500) (5550,${y}) (0,${y}) rise down pitch 10 eaves 4000`;
    expect(headrooms(plan(hall() + canopy(2000)))).toEqual([{ headroom_omitted: "partly-covered" }]);
    // One that stops at the wall's inner face covers none of it.
    expect(headrooms(plan(hall() + canopy(240)))).toEqual([to("wall", 2275)]);
    // The panel ends at y 3740: a roof that stops there covers all of it, and 1 mm less does not.
    expect(headrooms(plan(hall() + canopy(3740)))[0]).toHaveProperty("headroom_mm");
    expect(headrooms(plan(hall() + canopy(3739)))).toEqual([{ headroom_omitted: "partly-covered" }]);
  });
});

suite("over the whole area", () => {
  it("two roofs that cover it together, the lower one read", () => {
    const strip = (y0: number, y1: number, eaves: number) =>
      `\n  roof polygon (0,${y0}) (5550,${y0}) (5550,${y1}) (0,${y1}) rise right pitch 45 eaves ${eaves}`;
    // Over the jamb at x 1025 the first stands at 5025 and the second at 4725.
    expect(headrooms(plan(hall() + strip(0, 2000, 4000) + strip(2000, 9000, 3700)))).toEqual([roof(1225)]);
    // A gap of 100 between them.
    expect(headrooms(plan(hall() + strip(0, 2000, 4000) + strip(2100, 9000, 3700)))).toEqual([
      { headroom_omitted: "partly-covered" },
    ]);
  });

  it("hips: two of the four faces, and the lining under them", () => {
    const hip = "\n  roof overhang 300 edges eave eave eave eave pitch 45 eaves 4000";
    // The face over the door is lowest at the wall face, 240 in from the outer one: 4240.
    expect(headrooms(plan(hall() + hip))).toEqual([roof(740)]);
    expect(headrooms(plan(hall() + `${hip} ceiling 3900`))).toEqual([to("ceiling", 400)]);
  });

  it("a panel longer than the hall: past the lining only the roof is above, and past the roof nothing", () => {
    // In the right-hand wall: the panel runs from x 5310 to 5310 - 5300 = 10, across the wall opposite.
    const side = (head: number): string => `  door garage id=s on shell at 7000 width 3000 lift standard head ${head}`;
    // The lining ends at x 240, at its lowest, 2900; past it the roof is down to 3010 over x 10.
    expect(headrooms(plan(`${hall({ door: "" })}\n${side(5300)}${GABLE} ceiling 2900`))).toEqual([
      { headroom_mm: -2400, headroom_to: "ceiling", unlined: true },
    ]);
    // Inside the lining: x 5310 - 5000 = 310, so 2970 there and 2900 at the door's own wall, x 5310.
    expect(headrooms(plan(`${hall({ door: "" })}\n${side(5000)}${GABLE} ceiling 2900`))).toEqual([
      to("ceiling", -2100),
    ]);
    // The eaves edge is at x -300: 5310 - 5700 is past it.
    expect(headrooms(plan(`${hall({ door: "" })}\n${side(5700)}${GABLE}`))).toEqual([
      { headroom_omitted: "partly-covered" },
    ]);
  });

  it("a roof lower than the head gives a negative figure", () => {
    // 2000 + 1025 = 3025.
    expect(headrooms(plan(hall() + "\n  roof overhang 300 ridge y pitch 45 eaves 2000"))).toEqual([roof(-475)]);
  });

  it("a wall dormer over the door: the ceiling is its lining between its sides", () => {
    // Eaves run along the door's wall. Lining 2600 at the inner face; the dormer's, 4300 there, is over the whole door.
    const ridge = "\n  roof overhang 300 ridge x pitch 45 eaves 3000 ceiling 2600 flat 5000";
    expect(headrooms(plan(hall() + ridge))).toEqual([to("ceiling", -900)]);
    expect(headrooms(plan(hall() + `${ridge} dormer up 900 4600 eaves 4600 pitch 5 ceiling 4300`))).toEqual([
      to("ceiling", 800),
    ]);
  });

  it("a demolished roof is not above", () => {
    expect(headrooms(plan(hall() + `${GABLE} status demolish`))).toEqual([to("wall", 2275)]);
  });

  it("a second roof lower than the lining is read beside it", () => {
    // It rises to the door's wall from y 3000, inside the panel; the lining is at 3685 over the jamb.
    const under = (eaves: string, height?: string): string =>
      plan(
        `${hall()}${GABLE} ceiling 2900\n  roof polygon (2000,0) (3500,0) (3500,3000) (2000,3000) rise up pitch 45 ${eaves}`,
        height,
      );
    expect(headrooms(under("eaves 3600"))).toEqual([roof(100)]);
    expect(headrooms(under("eaves 3700"))).toEqual([to("ceiling", 185)]);
    // At a height nobody wrote it may be the lower one.
    const walled = under("", "").replace("thickness 240", "thickness 240 height 5775");
    expect(headrooms(walled)).toEqual([{ headroom_omitted: "no-height" }]);
  });

  /** A house and a garage of its own beside it, sharing the wall at x 6000: jambs at x 6450 and 9050. */
  const beside = (ring: string, own: string, eaves = "ridge y pitch 45 eaves 3000"): string =>
    plan(
      `  wall id=house exterior thickness 240 { ${ring} close }
  wall id=garage exterior thickness 240 { (6000,0) (9500,0) (9500,6000) (6000,6000) close }
  room id=g at (6000,0) size 3500x6000
  door garage id=gate at (7750,0) width 2600 wall garage lift standard head 2200
  roof overhang 500 wall house ${eaves}
  roof overhang 500 wall garage ${own}`,
      "height 3000",
    );

  it("the eaves of the building next door are not above the panel", () => {
    const box = "(0,0) (6000,0) (6000,8000) (0,8000)";
    // The garage's outer faces are x 5880 and 9620: 3000 + 570 at both jambs. The house's eaves reach x 6620.
    expect(headrooms(beside(box, "ridge y pitch 45 eaves 3000"))).toEqual([roof(1370)]);
    expect(headrooms(beside(box, ""))).toEqual([to("wall", 800)]);
    // The garage in the notch of an L: the house's flat top, at 2500, hangs over it at the side.
    const ell = "(0,0) (6000,0) (6000,6000) (9500,6000) (9500,9000) (0,9000)";
    expect(headrooms(beside(ell, "", "eaves 2500"))).toEqual([to("wall", 800)]);
  });

  it("nor are the eaves of the door's own building, over the one next door", () => {
    // In the party wall, opening into the garage: jambs at y 1800 and 4200, the panel from x 6120 to 8320.
    const party = (own: string): string =>
      beside("(0,0) (6000,0) (6000,8000) (0,8000)", own).replace(
        "at (7750,0) width 2600 wall garage",
        "at (6000,3000) width 2400 wall house",
      );
    // The garage's roof at x 6120, its outer face at x 5880: 3000 + 240 - 2200.
    expect(headrooms(party("ridge y pitch 45 eaves 3000"))).toEqual([roof(1040)]);
    expect(headrooms(party(""))).toEqual([to("wall", 800)]);
  });

  it("deep eaves over a garage with no roof of its own are what is above it", () => {
    const deep = (more = ""): string =>
      plan(
        `  wall id=house exterior thickness 240 { (0,0) (6000,0) (6000,8000) (0,8000) close }
  wall id=garage exterior thickness 240 { (6000,0) (9000,0) (9000,6000) (6000,6000) }
  room id=h at (0,0) size 6000x8000
  room id=g at (6000,0) size 3000x6000
  door garage id=gate at (7500,0) width 2400 wall garage lift standard head 2200
  roof overhang 3500 verge 500 wall house ridge y pitch 20 eaves 3500${more}`,
        "height 3000",
      );
    // The far jamb at x 8700 is 2580 past the outer face at x 6120: 3500 - 2580 tan 20 = 2560.957.
    expect(headrooms(deep())).toEqual([roof(360.957)]);
    // A second building's outline over the lower half of the panel, x 7500 on: there the wall is what is above it, and
    // the roof covers the rest alone.
    expect(headrooms(deep("\n  roof polygon (7500,-500) (9500,-500) (9500,6500) (7500,6500)"))).toEqual([
      { headroom_omitted: "partly-covered" },
    ]);
  });

  it("a wing's roof run into the main one is of the same building, over either's floor", () => {
    const wing = (more: string): string =>
      plan(
        `  wall id=main exterior thickness 240 { (0,0) (6000,0) (6000,9000) (0,9000) close }
  wall id=wing exterior thickness 240 { (6000,3000) (12000,3000) (12000,7000) (6000,7000) close }
  wall id=inside partition thickness 240 { (5400,0) (5400,9000) }
  room id=a at (0,0) size 6000x9000
  room id=b at (6000,3000) size 6000x4000
  ${more}
  roof overhang 300 wall main ridge y pitch 45 eaves 3000
  roof overhang 300 wall wing ridge x pitch 45 eaves 3000`,
        "height 3000",
      );
    // In the wing's gable, jambs at y 3700 and 6300, its outer faces at y 2880 and 7120: 3000 + 820.
    const own = "door garage id=gate at (12000,5000) width 2600 wall wing lift standard head 2200";
    expect(headrooms(wing(own))).toEqual([roof(1620)]);
    // In a wall inside the main ring, where the wing's roof is the higher: jambs at y 4500 and 5500, 3000 + 1620. The
    // main roof alone would be 3000 + 6120 - 5520 = 3600 at the lower face of that wall.
    const inner = "door garage id=gate at (5400,5000) width 1000 wall inside lift vertical head 2200";
    expect(headrooms(wing(inner))).toEqual([roof(2420)]);
    // With the main roof's eaves nobody wrote, how far the wing's runs over it is not known; in its own gable it is.
    const bare = (more: string): string =>
      wing(more)
        .replace("  height 3000\n", "")
        .replace("wall main ridge y pitch 45 eaves 3000", "wall main ridge y pitch 45");
    expect(headrooms(bare(inner))).toEqual([{ headroom_omitted: "no-height" }]);
    expect(headrooms(bare(own))).toEqual([roof(1620)]);
  });

  it("a flat roof behind a parapet is lower than the wall", () => {
    expect(headrooms(plan(`${hall({ wall: "height 6000" })}\n  roof overhang 300 eaves 4700`, ""))).toEqual([
      roof(1200),
    ]);
    // Above the wall's top the wall is still what is written, and the storey's own ceiling comes before both.
    expect(headrooms(plan(`${hall({ wall: "height 4500" })}\n  roof overhang 300 eaves 4700`, ""))).toEqual([
      to("wall", 1000),
    ]);
    expect(headrooms(plan(`${hall()}\n  roof overhang 300 eaves 4700`, "height 5775 clear 4200"))).toEqual([
      to("clear", 700),
    ]);
  });
});

suite("several storeys", () => {
  const house = (one: string, two: string, h1 = "height 3000"): string =>
    plan(`  level 1 ${h1} {\n${one}\n  }\n  level 2 height 3000 {\n${two}\n  }`, "");
  const low = "lift standard head 2200";
  const over = "\n  roof overhang 300 ridge y pitch 45 eaves 4000";

  it("a room of the storey above bounds the roof and the lining of this one", () => {
    const upper = hall({ n: "2", door: "" });
    const lower = hall({ n: "1", door: low });
    // The lining runs on up to the storey above: 3900 + 785 over the jamb, but the floor above is nearer.
    expect(headrooms(house(`${lower}${over} ceiling 3900`, upper, "height 3000 clear 2700"))).toEqual([
      to("clear", 500),
    ]);
    expect(headrooms(house(lower + over, upper))).toEqual([to("wall", 800)]);
    // The room above stands elsewhere: a wing with a roof of its own.
    const aside = `  wall id=s exterior thickness 240 { (9000,0) (13000,0) (13000,4000) (9000,4000) close }\n  room id=r at (9000,0) size 4000x4000`;
    // 4000 + 1025 - 2200.
    expect(headrooms(house(lower + over, aside, "height 3000 clear 2700"))).toEqual([roof(2825)]);
  });

  it("never falls back to the wall when the attic slab takes the full height above the panel", () => {
    const upper = hall({ n: "2", door: "" });
    const lower = hall({ n: "1", door: low });
    const src = (slab: number, roof: string, room = upper) =>
      house(lower + roof, room).replace("level 2 height 3000", `level 2 height 3000 slab ${slab}`);
    for (const roof of ["", over, over + " ceiling 3900"]) {
      expect(headrooms(src(2999, roof))).toEqual([to("clear", -2199)]);
      for (const slab of [3000, 3001]) {
        const s = src(slab, roof);
        expect(describePlan(s).heights?.clear_height_omitted).toBe("slab-above-too-thick");
        expect(headrooms(s)).toEqual([{ headroom_omitted: "no-height" }]);
        expect(headrooms(s.replace("height 3000", "height 3000 clear 2700"))).toEqual([to("clear", 500)]);
      }
    }
    // A room elsewhere on the storey above does not stand over the door.
    expect(headrooms(src(3000, over, "room at (9000,0) size 4000x4000"))).toEqual([roof(2825)]);
  });

  it("the roof of the storey below, where it is carried up over the door", () => {
    const lower = hall({ n: "1", door: "" });
    const upper = hall({ n: "2", door: "lift standard head 1500" });
    // 4000 + 1025 - 3000 = 2025 above the upper floor; with the lining 3900 + 785 - 3000 = 1685.
    expect(headrooms(house(lower + over, upper))).toEqual([roof(525)]);
    expect(headrooms(house(`${lower}${over} ceiling 3900`, upper))).toEqual([to("ceiling", 185)]);
    // Lower than the upper floor over the jamb: there the headroom is the floor's, 0, less the head.
    expect(headrooms(house(`${lower}\n  roof overhang 300 ridge y pitch 45 eaves 1500`, upper))).toEqual([roof(-1500)]);
    // Hips that rise past the upper floor are not carried up, so what is over the door is not known.
    const hip = "\n  roof overhang 300 edges eave eave eave eave pitch 45 eaves 4000";
    expect(headrooms(house(lower + hip, upper))).toEqual([{ headroom_omitted: "partly-covered" }]);
  });

  it("a room above at a height nobody wrote: its floor is above, and where is not known", () => {
    const upper = hall({ n: "2", door: "" });
    const none = [{ headroom_omitted: "no-height" }];
    const bare = (one: string, words = ""): string =>
      plan(`  level 1${words} {\n${one}\n  }\n  level 2 {\n${upper}\n  }`, "");
    expect(headrooms(bare(`${hall({ n: "1", door: low })}${over} ceiling 3900`))).toEqual(none);
    expect(headrooms(bare(hall({ n: "1", door: low, wall: "height 2900" })))).toEqual(none);
    // The clear height is written.
    expect(headrooms(bare(`${hall({ n: "1", door: low })}${over} ceiling 3900`, " clear 2700"))).toEqual([
      to("clear", 500),
    ]);
  });

  it("a carried roof and the storey's own clear height: the lower", () => {
    const src = (clear: number): string =>
      house(hall({ n: "1", door: "" }) + over, hall({ n: "2", door: "lift standard head 1500" })).replace(
        "level 2 height 3000",
        `level 2 height 3000 clear ${clear}`,
      );
    // The roof is 2025 above the floor over the jambs.
    expect(headrooms(src(1900))).toEqual([to("clear", 400)]);
    expect(headrooms(src(2700))).toEqual([roof(525)]);
  });

  it("a carried roof is read to the outer faces of the thicker walls below", () => {
    // Walls 490 below and 240 above, the outer faces at 0 and 5490 on both. Eaves 4000 there.
    const shell = (n: string, t: number, more = ""): string => {
      const [a, b, c] = [t / 2, 5490 - t / 2, 9000 - t / 2];
      return `  wall id=s${n} exterior thickness ${t} { (${a},${a}) (${b},${a}) (${b},${c}) (${a},${c}) close }
  room id=r${n} at (${a},${a}) size ${b - a}x${c - a} ${more}`;
    };
    const one = `${shell("1", 490)}\n  roof overhang 300 ridge y pitch 45 eaves 4000`;
    const two = `${shell("2", 240)}\n  door garage id=gate at (2745,120) width 3000 wall s2 lift standard head 2000`;
    // The jambs at x 1245 and 4245: 4000 + 1245 - 3000 = 2245. The wall face is at y 240, the centreline below at 245.
    expect(headrooms(house(one, two))).toEqual([roof(245)]);
  });

  it("where another roof stands against the carried one nothing is known", () => {
    const one = `  wall id=a exterior thickness 240 { (0,0) (6000,0) (6000,9000) (0,9000) close }
  wall id=b exterior thickness 240 { (6000,0) (10000,0) (10000,9000) (6000,9000) close }
  room id=ra at (0,0) size 6000x9000
  room id=rb at (6000,0) size 4000x9000
  roof overhang 300 wall a ridge y pitch 45 eaves 2000
  roof overhang 300 wall b ridge y pitch 45 eaves 2000`;
    const two = `  wall id=u exterior thickness 240 { (0,0) (6000,0) (6000,9000) (0,9000) close }
  room id=ru at (0,0) size 6000x9000
  door garage id=gate at (6000,4500) width 2500 wall u lift vertical head 2100`;
    expect(headrooms(house(one, two))).toEqual([{ headroom_omitted: "partly-covered" }]);
  });

  it("the top level repeats the lowest storey", () => {
    const s = describePlan(house(hall({ n: "1", door: low }), hall({ n: "2", door: low })));
    expect(s.levels!.map((l) => l.doors[0]!.lift!.headroom_mm)).toEqual([800, 800]);
    expect(s.doors).toEqual(s.levels![0]!.doors);
  });
});

suite("a placed hall, mirrored and turned", () => {
  /** The hall as a component, its corner at the origin once placed; the roof is the plan's, over where it lands. */
  const placed = (place: string, roofs: string): string =>
    plan(`  component hall() {\n${hall()}\n  }\n  ${place}\n${roofs}`, "height 20000");
  /** A shed over the box, 4000 at its low edge, at 45 degrees. */
  const shed = (x: number, y: number, w: number, h: number, side: string): string =>
    `  roof polygon (${x},${y}) (${x + w},${y}) (${x + w},${y + h}) (${x},${y + h}) rise ${side} pitch 45 eaves 4000`;

  it.each<[string, string, string]>([
    // Each time the roof falls from the door's wall into the hall, so the low point is 3740 in from its outer face:
    // 4000 + (9000 - 3740) = 9260, less 3500.
    ["as drawn", "place hall() as a at (0,0)", shed(0, 0, 5550, 9000, "up")],
    ["mirrored across, door at the bottom", "place hall() as a at (0,0) mirror y", shed(0, -9000, 5550, 9000, "down")],
    [
      "turned a quarter, door at the right",
      "place hall() as a at (0,0) rotate 90",
      shed(-9000, 0, 9000, 5550, "right"),
    ],
    [
      "turned three quarters, door at the left",
      "place hall() as a at (0,0) rotate 270",
      shed(0, -5550, 9000, 5550, "left"),
    ],
  ])("%s", (_name, place, roofs) => {
    expect(headrooms(placed(place, roofs))).toEqual([roof(5760)]);
  });

  it("a slope along the wall is read at the low jamb, which a mirror swaps", () => {
    // Off centre, x 625 to 3625. Rising right, the low jamb is 625 up the slope; in the mirror image 5550 - 3625 = 1925.
    const off = hall({ door: "" }) + "\n  door garage id=o at (2125,120) width 3000 wall shell lift standard head 3500";
    const src = (m: string, x: number): string =>
      plan(
        `  component hall() {\n${off}\n  }\n  place hall() as a at (0,0)${m}\n${shed(x, 0, 5550, 9000, "right")}`,
        "height 20000",
      );
    expect(headrooms(src("", 0))).toEqual([roof(1125)]);
    expect(headrooms(src(" mirror x", -5550))).toEqual([roof(2425)]);
  });

  it("a wall at an angle, drawn either way", () => {
    // Along the diagonal from (0,0) to (8000,8000); the room lies to the lower left, below it on the page.
    const at = (a: string, b: string, room: string): string =>
      plan(
        `  wall id=w exterior thickness 200 { ${a} ${b} }\n  room id=r polygon ${room} label "R"\n` +
          "  door garage id=d on w at 5000 width 2000 lift vertical head 2000\n" +
          "  roof polygon (-9000,-9000) (17000,-9000) (17000,17000) (-9000,17000) rise right pitch 45 eaves 3000",
      );
    const ring = "(0,0) (8000,8000) (0,8000)";
    // From (0,0) the door is centred 5000 along; its lower jamb on the inner face is x = (5000 - 1000 - 100) / √2 = 2757.716.
    // The roof is 3000 + 9000 + x there.
    expect(headrooms(at("(0,0)", "(8000,8000)", ring))).toEqual([roof(12757.716)]);
    // From the other end the low jamb is 5000 + 1000 + 100 short of (8000,8000): x = 8000 - 6100 / √2 = 8000 - 4313.351.
    expect(headrooms(at("(8000,8000)", "(0,0)", ring))).toEqual([roof(13686.649)]);
  });
});

suite("bounds and absence", () => {
  it("a door without `lift` gains nothing, and none is read for", () => {
    const src = plan(hall({ door: "head 3500" }) + GABLE);
    expect(describePlan(src).doors[0]).not.toHaveProperty("lift");
  });

  it("the playground's `describe`, which carries no roof reader, leaves the headroom keys out and nothing else", () => {
    const src = plan(hall() + GABLE);
    const lean = describeWithoutClearHeights(src).doors[0]!.lift;
    expect(lean).toEqual({ kind: "standard", rises_mm: 0, overhead_depth_mm: 3500, clear_depth_mm: 8520 });
  });

  it("a storey past the budget says so, and what was read before it stands", () => {
    // Each door crosses 400 strips of roof, whose edges are compared pair by pair.
    const doors = 300;
    const src = plan(
      `  wall id=w exterior thickness 200 { (0,0) (10000,0) }
  for i in 0..${doors} { door garage on w at 5000 width 9000 lift standard head 4500 }
  for i in 0..500 { roof polygon (-10,i*10) (10010,i*10) (10010,i*10+10) (-10,i*10+10) rise up pitch 1 eaves 4600 }`,
    );
    const { value, steps } = countAnalysisSteps(() => headrooms(src));
    expect(value).toHaveLength(doors);
    const first = value.findIndex((l) => l.headroom_omitted === "budget");
    expect(first).toBeGreaterThan(10);
    // Each strip is 4600 at its low edge.
    for (const l of value.slice(0, first)) expect(l).toEqual(roof(100));
    for (const l of value.slice(first)) expect(l).toEqual({ headroom_omitted: "budget" });
    expect(steps).toBeLessThan(1.1 * MAX_EVAL_STEPS);
  }, 30_000);
});
