/**
 * `W_OPENING_ABOVE_LINING` and `W_OPENING_ABOVE_ROOF` on a storey under the roof of a storey below (card RM9.290):
 * `underRoofsBelow` in `src/lint/rules/opening-head.ts`, on the surface `src/analyze/carried-roof.ts` carries up.
 *
 * Every height is worked out by hand. The house is a 9000 x 7000 ring of 400 mm walls, so its outer faces are at y -200
 * and 7200, and the storey is 2500 high. With `ridge x pitch 45 eaves 1000` a millimetre of run is a millimetre of
 * rise: over y the roof stands 1000 + (y + 200) - 2500 = y - 1300 above the attic floor up to the ridge at y 3500, where
 * it is 2200, and as much on the other side. `ceiling 1000` starts a lining at the inner face, y 200: y - 1700 there.
 */
import { resolvePlan } from "../src/resolve-full.js";
import { describe, expect, it } from "vitest";
import { countAnalysisSteps } from "../src/analysis-steps.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { makeFrame, tp } from "../src/frame.js";
import { compile, type Diagnostic, lintWithCoverage } from "../src/index.js";
import { buildLintContext } from "../src/lint/context.js";
import { roofsAbove } from "../src/lint/roofs-above.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { openingHeadMetered } from "../src/lint/rules/opening-head.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { lintStoreys } from "../src/lint/storeys.js";
import { makeVirtualWorld } from "../src/world.js";
import { GABLE_ATTIC } from "./tables/roof-storeys-plans.js";

const LINING = "W_OPENING_ABOVE_LINING";
const ROOF = "W_OPENING_ABOVE_ROOF";

const RING = "wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }";
const HOUSE = `${RING}\n    room id=living at (0,0) size 9000x7000 label "Living"`;
const GABLE = "roof overhang 400 wall main ridge x pitch 45 eaves 1000";
const LINED = `${GABLE} ceiling 1000`;
/** The gable wall of the attic, its room, and a window in it from y `from`, `width` wide. */
const attic = (
  from: number,
  width: number,
  head: number | string,
) => `wall id=gw exterior thickness 400 { (0,1300) (0,5700) }
    room id=attic at (0,1300) size 9000x4400 label "Attic"
    window id=wa at (0,${from + width / 2}) width ${width} sill 100 head ${head}`;
const level = (n: number, body: string, head = "height 2500") => `  level ${n} ${head} {\n    ${body}\n  }\n`;
const plan = (...levels: string[]) => `plan "p" {\n  units mm\n${levels.join("")}}\n`;
const house = (roof: string, upper: string) => plan(level(1, `${HOUSE}\n    ${roof}`), level(2, upper));

const worldOf = (modules?: Record<string, string>) => (modules ? { world: makeVirtualWorld(modules) } : {});

/** The two codes' findings on a plan that compiles, and every skip of the family with its rooms. */
function read(src: string, modules?: Record<string, string>): { found: Diagnostic[]; skips: string[] } {
  expect(compile(src, worldOf(modules)).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  const r = lintWithCoverage(src, worldOf(modules));
  const family = r.coverage!.families.find((f) => f.family === "openings")!;
  expect(family.status).toBe(family.skipped ? "partial" : "ran");
  return {
    found: r.diagnostics.filter((d) => d.code === LINING || d.code === ROOF),
    skips: (family.skipped ?? []).map((s) => `${s.reason}: ${(s.rooms ?? []).join(", ")}`),
  };
}

/** `kind width-in-conflict/width z height @x,y`, off the message; `z none` where the roof is under the floor. */
function brief(d: Diagnostic): string {
  const m = d.message;
  const over = /over (?:(\d+) mm of its|its whole) (\d+) mm width/.exec(m)!;
  const at = /at \((-?\d+), (-?\d+)\)/.exec(m)!;
  const z = /down to (\d+) mm/.exec(m)?.[1] ?? "none";
  return `${d.code === LINING ? "lining" : "roof"} ${over[1] ?? over[2]}/${over[2]} z ${z} @${at[1]},${at[2]}`;
}
const briefs = (src: string, modules?: Record<string, string>) => read(src, modules).found.map(brief);
const CLEAN = { found: [], skips: [] };

describe("the card's attic", () => {
  // 37 degrees: 0.7535540501 x (2300 + 200) + 1250 - 2570 = 563.89 above the attic floor at the window's low jamb.
  const src = (head: number) =>
    GABLE_ATTIC.replace("at 1948 width 600 sill 300 head 900", `at 1048 width 600 sill 300 head ${head}`);

  it("reports a head at 1400 where the roof of the storey below stands 564 mm high", () => {
    const { found, skips } = read(src(1400));
    expect(skips).toEqual([]);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ code: ROOF, severity: "warning", level: 3 });
    expect(found[0]!.message).toBe(
      'The window of "Attic" has its head above the roof of level 2: the head is at 1400 mm, and over its whole 600 mm ' +
        "width the roof plane is lower, down to 563 mm at (0, 2300) (837 mm too high).",
    );
    expect(found[0]!.hints![0]).toBe("Write `head 563` or less on `wa`, which clears this warning.");
    expect(found[0]!.fixes).toBeUndefined();
  });

  it("is quiet at the head the hint gives, and not a millimetre above it", () => {
    expect(read(src(563))).toEqual(CLEAN);
    expect(briefs(src(564))).toEqual(["roof 1/600 z 563 @0,2300"]);
  });
});

describe("the outer planes of a roof with no lining above the floor", () => {
  it("reports one warning, none exactly on the plane", () => {
    expect(briefs(house(GABLE, attic(2000, 600, 701)))).toEqual(["roof 1/600 z 700 @0,2000"]);
    expect(read(house(GABLE, attic(2000, 600, 700)))).toEqual(CLEAN);
    // A lining that stops at a collar under the attic floor is not above it, and is not read.
    expect(briefs(house(`${LINED} flat 2300`, attic(2000, 600, 701)))).toEqual(["roof 1/600 z 700 @0,2000"]);
  });

  it("finds the low jamb on the far side of the ridge, and both sides at once", () => {
    expect(briefs(house(GABLE, attic(4400, 600, 800)))).toEqual(["roof 100/600 z 700 @0,5000"]);
    // 1000 at each jamb, 2200 in the middle: under 1500 for 500 mm in from either.
    expect(briefs(house(GABLE, attic(2300, 2400, 1500)))).toEqual(["roof 1000/2400 z 1000 @0,2300"]);
  });

  it("follows each number of the roof", () => {
    const w = attic(2000, 600, 700);
    expect(briefs(house(GABLE.replace("eaves 1000", "eaves 990"), w))).toEqual(["roof 10/600 z 690 @0,2000"]);
    expect(read(house(GABLE.replace("eaves 1000", "eaves 1010"), w))).toEqual(CLEAN);
    // The outer face of a 300 mm wall stands 50 mm further in, so the roof is 50 mm lower.
    expect(
      briefs(house(GABLE, w).replace("wall id=main exterior thickness 400", "wall id=main exterior thickness 300")),
    ).toEqual(["roof 50/600 z 650 @0,2000"]);
    const mono = "roof overhang 400 wall main rise down pitch 45 eaves 1000";
    expect(briefs(house(mono, attic(2000, 600, 701)))).toEqual(["roof 1/600 z 700 @0,2000"]);
    expect(read(house(mono, attic(4400, 600, 2000)))).toEqual(CLEAN);
    // The storey between floors is what lowers it.
    expect(briefs(plan(level(1, `${HOUSE}\n    ${GABLE}`, "height 2600"), level(2, w)))).toEqual([
      "roof 100/600 z 600 @0,2000",
    ]);
  });

  it("reads a gable flush with the house's outer face, thinner or thicker", () => {
    for (const [x, t] of [
      [-100, 200],
      [-150, 100],
      [0, 100],
      [0, 600],
    ]) {
      const w = attic(2000, 600, 701)
        .replace("thickness 400 { (0,1300) (0,5700) }", `thickness ${t} { (${x},1300) (${x},5700) }`)
        .replace("at (0,2300)", `at (${x},2300)`);
      expect(briefs(house(GABLE, w)), `${x} ${t}`).toEqual([`roof 1/600 z 700 @${x},2000`]);
    }
  });

  it("reads a wall on the ring to its outer face, past the centreline", () => {
    // Eaves 3000: 500 over the attic floor at the outer face y -200, 700 at the centreline.
    const w = (head: number) => `wall id=s exterior thickness 400 { (0,0) (9000,0) }
    room id=attic at (0,0) size 9000x7000 label "Attic"
    window id=wa at (4000,0) width 1000 sill 100 head ${head}`;
    const roof = GABLE.replace("eaves 1000", "eaves 3000");
    expect(read(house(roof, w(500)))).toEqual(CLEAN);
    expect(briefs(house(roof, w(501)))).toEqual(["roof 1000/1000 z 500 @3500,0"]);
  });

  it("reads a wall at an angle along itself, at its lower face", () => {
    // Along x = y from (2000,2000), 100 thick: the lower face is 50/sqrt 2 = 35.36 nearer y 0. Centre y 2500, the
    // low jamb 353.55 lower: y 2111.09, so 811.09.
    const w = (head: number) => `wall id=slant partition thickness 100 { (2000,2000) (3000,3000) }
    room id=attic at (0,1300) size 9000x4400 label "Attic"
    window id=wa at (2500,2500) width 1000 sill 100 head ${head}`;
    expect(read(house(GABLE, w(811)))).toEqual(CLEAN);
    expect(briefs(house(GABLE, w(900)))).toEqual(["roof 126/1000 z 811 @2146,2146"]);
  });

  it("clears when the opening gets a roof of its own, as the hint says", () => {
    const src = house(GABLE, attic(2000, 600, 1400));
    const { found } = read(src);
    expect(found[0]!.hints![1]).toContain("draw that as this `level`'s own `roof` with a `pitch`");
    const own = "    roof polygon (-600,1500) (2000,1500) (2000,3000) (-600,3000) rise right pitch 10 eaves 1500";
    expect(read(house(GABLE, `${attic(2000, 600, 1400)}\n${own}`)).found).toEqual([]);
  });

  it("says so where the roof is under the floor, and offers no head", () => {
    const past = `wall id=gw exterior thickness 400 { (0,0) (0,7000) }
    room id=attic at (0,1300) size 9000x4400 label "Attic"
    window id=wa at (0,1500) width 600 sill 100 head 700`;
    const [low] = read(house(GABLE, past)).found;
    expect(brief(low!)).toBe("roof 600/600 z none @0,1200");
    expect(low!.message).toContain("and does not stand above this floor at all at (0, 1200).");
    expect(low!.hints!.join()).not.toContain("Write `head");
  });
});

describe("a lining that rises above the floor", () => {
  it("is the one surface compared: one warning, whether or not the head is through the roof too", () => {
    // y - 1700: 300 at the low jamb, where the roof stands 700.
    expect(read(house(LINED, attic(2000, 600, 300)))).toEqual(CLEAN);
    expect(briefs(house(LINED, attic(2000, 600, 301)))).toEqual(["lining 1/600 z 300 @0,2000"]);
    const { found, skips } = read(house(LINED, attic(2000, 600, 1400)));
    expect(found.map(brief)).toEqual(["lining 600/600 z 300 @0,2000"]);
    expect(found[0]!.message).toContain("has its head above the sloped ceiling of level 1:");
    expect(found[0]!.hints!.join()).not.toContain("declares no ceiling lining");
    expect(skips).toEqual([]);
  });

  it("is level at a collar above the floor", () => {
    expect(briefs(house(`${LINED} flat 3000`, attic(3000, 1000, 501)))).toEqual(["lining 1000/1000 z 500 @0,3000"]);
    expect(read(house(`${LINED} flat 3000`, attic(3000, 1000, 500)))).toEqual(CLEAN);
  });

  it("is read on both faces of a partition", () => {
    // Faces at y 2450 and 2550: 750 and 850.
    const w = (head: number) => `wall id=mid partition thickness 100 { (0,2500) (9000,2500) }
    room id=a at (0,1700) size 9000x800 label "A"
    room id=b at (0,2500) size 9000x2800 label "B"
    door id=d1 at (4000,2500) width 900 head ${head}`;
    expect(read(house(LINED, w(750)))).toEqual(CLEAN);
    expect(briefs(house(LINED, w(760)))).toEqual(["lining 900/900 z 750 @3550,2500"]);
  });
});

describe("every turn and mirror", () => {
  it("gives the same finding, its place carried by the frame", () => {
    const module = (body: string) => `plan "m" {\n  units mm\n    ${body}\n}\n`;
    for (const [roof, head, want] of [
      [GABLE, 900, "roof 200/600 z 700"],
      [LINED, 500, "lining 200/600 z 300"],
    ] as const) {
      const modules = { "low.arch": module(`${HOUSE}\n    ${roof}`), "up.arch": module(attic(2000, 600, head)) };
      for (const rotate of [0, 90, 180, 270] as const)
        for (const mirror of [undefined, "x", "y"] as const) {
          const turn = `${rotate ? ` rotate ${rotate}` : ""}${mirror ? ` mirror ${mirror}` : ""}`;
          const at = (m: string) => `place ${m}() as g at (1300,-700)${turn}`;
          const src = `plan "p" {\n  units mm\n  import "low.arch" as low\n  import "up.arch" as up\n${level(1, at("low"))}${level(2, at("up"))}}\n`;
          const q = tp(
            makeFrame({
              origin: { x: 1300, y: -700 },
              rotate,
              ...(mirror ? { mirror } : {}),
              prefix: "g",
              component: "m",
            }),
            { x: 0, y: 2000 },
          );
          expect(read(src, modules).skips, turn).toEqual([]);
          expect(briefs(src, modules), turn).toEqual([`${want} @${q.x},${q.y}`]);
        }
    }
  });
});

describe("three storeys", () => {
  const top = attic(2600, 600, 701);

  it("carries the lowest roof past a storey with none", () => {
    // 600 more: y - 1900, so 700 at y 2600.
    const src = (h: string) => plan(level(1, `${HOUSE}\n    ${GABLE}`), level(2, "", "height 600"), level(3, h));
    expect(briefs(src(top))).toEqual(["roof 1/600 z 700 @0,2600"]);
    expect(read(src(top.replace("head 701", "head 700")))).toEqual(CLEAN);
    expect(read(src(top)).found[0]!.message).toContain("the roof of level 1:");
  });

  it("reads the nearest storey's roof over the room", () => {
    const near = GABLE.replace("eaves 1000", "eaves 1600");
    // The middle roof: 1600 + (y + 200) - 2500 = y - 700.
    const src = plan(
      level(1, `${HOUSE}\n    ${GABLE}`),
      level(2, `${HOUSE}\n    ${near}`),
      level(3, attic(2000, 600, 1400)),
    );
    expect(read(src).found.map((d) => [brief(d), d.message.includes("the roof of level 2:")])).toEqual([
      ["roof 100/600 z 1300 @0,2000", true],
    ]);
  });
});

describe("two roofs below", () => {
  const pair = (b: string) => `wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    wall id=next exterior thickness 400 { (9400,0) (18400,0) (18400,7000) (9400,7000) close }
    ${GABLE}
    ${b}`;
  const both = `wall id=ge exterior thickness 400 { (18400,1300) (18400,5700) }
    wall id=gw exterior thickness 400 { (0,1300) (0,5700) }
    room id=a at (0,1300) size 9000x4400 label "A"
    room id=b at (9400,1300) size 9000x4400 label "B"
    window id=wa at (0,2300) width 600 sill 100 head 800
    window id=wb at (18400,2300) width 600 sill 100 head 800`;

  it("reads each opening under its own", () => {
    const other = "roof overhang 400 wall next ridge x pitch 45 eaves";
    expect(briefs(plan(level(1, pair(`${other} 1050`)), level(2, both)))).toEqual([
      "roof 100/600 z 700 @0,2000",
      "roof 50/600 z 750 @18400,2000",
    ]);
    expect(briefs(plan(level(1, pair(`${other} 1200`)), level(2, both)))).toEqual(["roof 100/600 z 700 @0,2000"]);
  });

  it("does not choose where two stand over one opening and disagree", () => {
    const again = "roof overhang 400 wall main ridge x pitch 45 eaves 1200";
    const src = (head: number) =>
      plan(level(1, `${HOUSE}\n    ${GABLE}\n    ${again}`), level(2, attic(2000, 600, head)));
    expect(read(src(800))).toEqual({ found: [], skips: ["roof-junction: Attic"] });
    // Above both: the higher is what must still be cleared.
    expect(briefs(src(1000))).toEqual(["roof 100/600 z 900 @0,2000"]);
    expect(read(src(700))).toEqual(CLEAN);
  });

  // A wing on the south side whose ridge runs into the main roof, 1700 above the attic floor.
  const wing = (roof: string) => `${HOUSE}
    wall id=wing exterior thickness 400 { (3000,-4000) (6000,-4000) (6000,0) (3000,0) close }
    ${GABLE}
    ${roof}`;
  const JOINED = "roof overhang 400 wall wing ridge y pitch 30 eaves 2900";
  const inside = (
    x: number,
    y: number,
    head: number,
  ) => `wall id=p partition thickness 100 { (${x - 600},${y}) (${x + 600},${y}) }
    room id=attic at (0,0) size 9000x7000 label "Attic"
    opening id=o at (${x},${y}) width 600 head ${head}`;

  it("reads a wing's roof where it runs into the main one", () => {
    // At y 1500 the main roof is 200 high; the wing's, at x 4200 to 4800, is 400 + (x - 2800) tan 30 = 1208.29 or more.
    const src = (head: number) => plan(level(1, wing(JOINED)), level(2, inside(4500, 1500, head)));
    expect(read(src(1208))).toEqual(CLEAN);
    expect(briefs(src(1250))).toEqual(["roof 144/600 z 1208 @4200,1500"]);
    // Beside the wing the main roof alone, at the face nearer the eaves.
    expect(briefs(plan(level(1, wing(JOINED)), level(2, inside(8000, 1500, 300))))).toEqual([
      "roof 600/600 z 150 @7700,1500",
    ]);
  });

  it("says nothing of floor a wing with no planes stands against", () => {
    const src = plan(level(1, wing("roof overhang 400 wall wing")), level(2, inside(4500, 1000, 900)));
    expect(read(src)).toEqual({ found: [], skips: ["roof-junction: Attic"] });
  });
});

describe("a roof that is not over the opening's room", () => {
  // A two-storey house, and a wing on its west side whose roof rises past the upper floor.
  const lower = `${RING}
    wall id=wing exterior thickness 400 { (-5000,1000) (0,1000) (0,6000) (-5000,6000) close }
    roof overhang 10 wall wing ridge x pitch 45 eaves 1000`;
  const upper = (rooms: string) => `${RING}
    ${rooms}
    window id=w at (0,3500) width 900 sill 100 head 2100`;

  it("a window that looks out over a wing's roof is not under it", () => {
    const src = plan(level(1, lower), level(2, upper('room id=bed at (0,0) size 9000x7000 label "Bed"')));
    expect(read(src)).toEqual({ found: [], skips: ["no-roof-plane: Bed"] });
  });

  it("a door from the room under a roof into a part of the house beside it is a junction", () => {
    const tower = `room id=attic at (0,1300) size 9000x4400 label "Attic"
    wall id=tw exterior thickness 400 { (9000,0) (12000,0) (12000,7000) (9000,7000) close }
    room id=tower at (9000,0) size 3000x7000 label "Tower"
    door id=d1 at (9000,3500) width 900 head`;
    const { found, skips } = read(house(GABLE, `${tower} 2100`));
    expect(found).toEqual([]);
    expect(skips).toHaveLength(1);
    expect(skips[0]).toMatch(/^roof-junction: (Attic, Tower|Tower, Attic)$/);
    expect(read(house(GABLE, `${tower} 1700`))).toEqual(CLEAN);
  });

  it("with no room drawn, one face under it proves nothing", () => {
    expect(read(plan(level(1, lower), level(2, upper(""))))).toEqual({ found: [], skips: ["roof-junction: "] });
  });
});

describe("what is not compared is in the coverage report", () => {
  const w = attic(2000, 600, 1400);
  const NOT = { found: [], skips: ["roof-not-carried: Attic"] };

  it("hips, a polygon, a storey height nobody wrote and an outline over the room", () => {
    const hips = "roof overhang 400 wall main edges eave eave eave eave pitch 45 eaves 1000";
    const polygon = "roof polygon (-600,-600) (9600,-600) (9600,7600) (-600,7600) ridge x pitch 45 eaves 1000";
    expect(read(house(hips, w))).toEqual(NOT);
    expect(read(house(polygon, w))).toEqual(NOT);
    expect(read(plan(level(1, `${HOUSE}\n    ${GABLE}`, ""), level(2, w)))).toEqual(NOT);
    expect(read(house(GABLE, `${w}\n    roof polygon (-600,-600) (9600,-600) (9600,7600) (-600,7600)`))).toEqual(NOT);
  });

  it("a polygon over the opening and only part of its room, alone or beside a roof that is read", () => {
    const part = (eaves: number, to = 5000) =>
      `roof polygon (-600,-600) (${to},-600) (${to},7600) (-600,7600) ridge x pitch 45 eaves ${eaves}`;
    // Alone: its plane stands 1100 above this floor at the low jamb.
    expect(read(house(part(1000), w))).toEqual(NOT);
    // Beside the carried gable, 700 there, which 650 clears: the polygon, at 600, is lower.
    expect(read(house(`${GABLE}\n    ${part(500)}`, attic(2000, 600, 650)))).toEqual(NOT);
    // The warning for the gable stands beside the skip.
    const both = read(house(`${GABLE}\n    ${part(500)}`, attic(2000, 600, 1400)));
    expect(both.skips).toContain("roof-not-carried: Attic");
    // Over neither the opening nor most of the room, it says nothing: the window is on the east wall.
    const east = w.replaceAll("(0,1300) (0,5700)", "(9000,1300) (9000,5700)").replace("at (0,2300)", "at (9000,2300)");
    expect(read(house(part(1000), east))).toEqual(CLEAN);
    // Up to the wall's inner face it shares no floor with the hole; a millimetre further it does.
    const flush = east.replaceAll("thickness 400", "thickness 200");
    expect(read(house(part(1000, 8900), flush))).toEqual(CLEAN);
    expect(read(house(part(1000, 8901), flush))).toEqual(NOT);
  });

  it("a porch below the floor, and an opening with no written head, are nothing to report", () => {
    const porch = "roof polygon (-600,-600) (9600,-600) (9600,7600) (-600,7600) rise right pitch 5 eaves 1000";
    expect(read(house(porch, w))).toEqual(CLEAN);
    expect(read(house(GABLE, w.replace(" head 1400", "")))).toEqual(CLEAN);
  });

  it("a curved wall", () => {
    const arc = `wall id=gw exterior thickness 400 { (0,1300) arc (0,5700) radius 6000 cw }
    room id=attic at (0,1300) size 9000x4400 label "Attic"
    window id=wa on gw at center width 600 sill 100 head 2300`;
    const { found, skips } = read(house(GABLE, arc));
    expect(found).toEqual([]);
    expect(skips).toContain("curved-opening-host: Attic");
  });

  it("a dormer that leaves its floor with no lining", () => {
    const roof = `${LINED} dormer up 2000 6000 eaves 3600 pitch 5`;
    const src = house(
      roof,
      `room id=attic at (0,0) size 9000x7000 label "Attic"
    wall id=p partition thickness 100 { (3000,1500) (5000,1500) }
    opening id=o at (4000,1500) width 600 head 1400`,
    );
    expect(read(src)).toEqual({ found: [], skips: ["no-roof-plane: Attic"] });
  });
});

describe("a storey with a roof of its own", () => {
  it("reads as if no storey below had one", () => {
    const own = `${attic(2000, 600, 1400)}\n    wall id=up exterior thickness 400 { (0,1300) (9000,1300) (9000,5700) (0,5700) close }\n    roof overhang 200 wall up ridge x pitch 30 eaves 500`;
    const judged = read(house(GABLE, own));
    expect(judged.found.map((d) => d.code)).toEqual([ROOF]);
    expect(judged.found[0]!.message).not.toContain("of level");
    const spaces = " ".repeat(GABLE.length);
    expect(read(house(spaces, own))).toEqual(judged);
  });
});

describe("the work", () => {
  const contextOf = (src: string) => {
    const { ir, levels } = resolvePlan(src);
    const up = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm, { roofs: roofsAbove })[1]!;
    const skips: string[] = [];
    const ctx = buildLintContext(up.ir, DEFAULT_RULESET, LINT_RULES, up.building);
    return { ctx: { ...ctx, skip: (reason: string) => void skips.push(reason) } as typeof ctx, skips };
  };

  it("is nothing on a storey with no roof below, or no written head", () => {
    for (const src of [
      house("", attic(2000, 600, 1400)),
      house(GABLE, attic(2000, 600, 1400).replace(" head 1400", "")),
    ]) {
      const { ctx, skips } = contextOf(src);
      expect(countAnalysisSteps(() => openingHeadMetered(ctx, 0)).steps).toBe(0);
      expect(skips).toEqual([]);
    }
  });

  it("a roof reading that stopped is its own skip, never read as no roof", () => {
    for (const [stop, reason] of [
      ["budget", "roof-line-budget"],
      ["plan-budget", "plan-budget"],
    ] as const) {
      const { ctx, skips } = contextOf(house(GABLE, attic(2000, 600, 1400)));
      const stopped = { ...ctx, building: { ...ctx.building, roofs: () => stop } } as typeof ctx;
      expect(openingHeadMetered(stopped, 0)).toEqual([]);
      expect(skips, stop).toEqual([reason]);
    }
  });

  it("pays the plan's total once for the roofs and once for the heads", () => {
    const { ctx } = contextOf(house(GABLE, attic(2000, 600, 1400)));
    const plan = ctx.building.planSteps!;
    const before = plan.left;
    const { steps } = countAnalysisSteps(() => openingHeadMetered(ctx, 0));
    expect(steps).toBeGreaterThan(0);
    expect(plan.left).toBe(before - steps);
    // With too little left for the heads, the total is spent and never passed.
    const short = contextOf(house(GABLE, attic(2000, 600, 1400))).ctx;
    short.building.planSteps!.left = steps - 1;
    expect(openingHeadMetered(short, 0)).toEqual([]);
    expect(short.building.planSteps!.left).toBeGreaterThanOrEqual(0);
  });

  it("grows with the openings, and stops at the step budget with a skip", () => {
    const row = (n: number) =>
      house(
        GABLE,
        `room id=attic at (0,1300) size 9000x4400 label "Attic"\n${Array.from(
          { length: n },
          (_, i) =>
            `    wall partition thickness 100 { (${100 + i * 20},2000) (${100 + i * 20},3000) }\n    window at (${100 + i * 20},2500) width 600 sill 100 head 1400`,
        ).join("\n")}`,
      );
    const steps = (n: number) => {
      const { ctx } = contextOf(row(n));
      return countAnalysisSteps(() => openingHeadMetered(ctx, 0)).steps;
    };
    const [a, b] = [steps(100), steps(200)];
    expect(b).toBeLessThan(2.1 * a);
    const { ctx, skips } = contextOf(row(10));
    // What it had found stands.
    const found = openingHeadMetered(ctx, MAX_EVAL_STEPS - 500);
    expect(found.length).toBeGreaterThan(0);
    expect(found.length).toBeLessThan(10);
    expect(skips).toEqual(["slope-budget"]);
  }, 30_000);
});
