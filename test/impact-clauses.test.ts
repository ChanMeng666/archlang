/**
 * Every clause an author can write on an element, changed once: `impact` has a row for it, or
 * `coverage.elements.not_read` names it (RM9.546). The rows below that the resolver keeps under `_`
 * (a reflection, a `clear`, the end a run is boarded at) used to be dropped with its bookkeeping.
 */
import { describe as suite, expect, it } from "vitest";
import { STOREY_HEIGHT } from "../src/datum.js";
import { compile, impact, lint } from "../src/index.js";

const plan = (body: string): string => `plan "S" {
  units mm
  wall id=s exterior thickness 200 { (0,0) (9000,0) (9000,6000) (0,6000) close }
  wall id=p partition thickness 100 { (6000,0) (6000,6000) }
  room id=a at (0,0) size 6000x6000 uses living
  room id=b at (6000,0) size 3000x6000 uses office
  ${body}
}`;
const check = (before: string, after: string) => {
  for (const src of [before, after])
    expect(compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return impact(before, after);
};
const rows = (a: string, b: string): string[] =>
  check(plan(a), plan(b)).changed.map((c) => `${c.id ?? c.name}: ${c.detail}`);

const SOFA = "furniture sofa_l id=k at (500,500) size 2000x1500";
const DOOR = "door id=d on p at 3000 width 900";
const SLIDING = "door id=d sliding on p at 3000 width 1800";
const WINDOW = "window id=n on s at 3000 width 900";
const CASEMENT = "window id=n casement on s at 3000 width 900";
const ROOM = "room id=c at (0,7000) size 1000x1000";
const STAIR = "stair id=t at (500,500) size 900x3000 dir up";
const DIM = "dim (0,7000) -> (3000,7000) offset 300";
const WALL = (words: string, category = "garden") =>
  `wall id=g ${category} thickness 200 ${words} { (0,9000) (3000,9000) }`;

suite("one clause of an element, changed", () => {
  it.each([
    [SOFA, `${SOFA} mirror`, "k: mirrored"],
    [`${SOFA} mirror`, SOFA, "k: no longer mirrored"],
    [SOFA, `${SOFA} clear front 600`, "k: clear front none → 600 mm"],
    [`${SOFA} clear front 600`, `${SOFA} clear front 1500`, "k: clear front 600 mm → 1500 mm"],
    [`${SOFA} clear sides 100`, SOFA, "k: clear sides 100 mm → none"],
    [
      `${SOFA} clear sides 700`,
      `${SOFA} clear sides 700 allow side_table within 600`,
      "k: clear sides 700 mm → 700 mm allow side_table within 600 mm",
    ],
    [SOFA, `${SOFA} clear left 600`, "k: clear left none → 600 mm"],
    [`${SOFA} clear left 600`, `${SOFA} clear right 600`, "k: clear left 600 mm → none, clear right none → 600 mm"],
    [SOFA, `${SOFA} mirror clear front 600`, "k: mirrored; clear front none → 600 mm"],
    [SOFA, `${SOFA} mirror label "Settee"`, "k: changed"],
    [SOFA, `${SOFA} label "Settee"`, "k: changed"],
    // It is said though the drawing of a sofa is its own reflection: the clause is what the plan says.
    [
      "furniture sofa id=k at (500,500) size 2000x900",
      "furniture sofa id=k at (500,500) size 2000x900 mirror",
      "k: mirrored",
    ],
    [SOFA, `${SOFA} rotate 180`, "k: changed"],
    [SOFA, `${SOFA} in a`, "k: changed"],
    [DOOR, `${DOOR} hinge right`, "d: changed"],
    [DOOR, `${DOOR} swing out`, "d: changed"],
    [DOOR, `${DOOR} head 2200`, "d: changed"],
    [DOOR, `${DOOR.replace("id=d", "id=d barn")}`, "d: changed"],
    [SLIDING, `${SLIDING} slide right`, "d: changed"],
    [SLIDING, `${SLIDING} open 0.2`, "d: changed"],
    [WINDOW, WINDOW.replace("id=n", "id=n casement"), "n: changed"],
    [`${CASEMENT} hinge left`, `${CASEMENT} hinge right`, "n: changed"],
    [WINDOW, `${WINDOW} sill 600`, "n: changed"],
    [WINDOW, `${WINDOW} head 2300`, "n: changed"],
    // At its default, a clause is still what checks ask for (`W_BALCONY_NO_DOOR`, `W_OPENING_ABOVE_ROOF`).
    [WINDOW, `${WINDOW} sill 900`, "n: sill written (900 mm)"],
    [`${WINDOW} sill 900`, WINDOW, "n: sill no longer written"],
    [WINDOW, `${WINDOW} head 2100`, "n: head written (2100 mm)"],
    [WINDOW, `${WINDOW} sill 900 head 2100`, "n: sill written (900 mm); head written (2100 mm)"],
    [DOOR, `${DOOR} head 2100`, "d: head written (2100 mm)"],
    [DOOR.replace("door id=d", "opening id=o"), `${DOOR.replace("door id=d", "opening id=o")} head 2200`, "o: changed"],
    [ROOM, `${ROOM} uses office`, "c: changed"],
    [ROOM, `${ROOM} floor tile`, "c: changed"],
    [`${ROOM} label "C"`, `${ROOM} label "C" at (300,7300)`, "c: changed"],
    [STAIR, `${STAIR} rail left`, "t: rail unspecified → left"],
    [STAIR, `${STAIR} width 800`, "t: changed"],
    [STAIR, STAIR.replace("up", "down"), "t: changed"],
    [DIM, `${DIM} text "x"`, "dim_1: changed"],
    [DIM, DIM.replace("300", "400"), "dim_1: changed"],
    [
      "section A (3000,-500) -> (3000,6500) look east",
      "section A (3000,-500) -> (3000,6500) look west",
      "section_1: changed",
    ],
    ["fence id=f { (0,9000) (3000,9000) }", "fence id=f panel { (0,9000) (3000,9000) }", "f: changed"],
    ["route id=u ped (0,6500) (3000,6500)", "route id=u fire (0,6500) (3000,6500)", "u: changed"],
  ])("%s → %s", (a, b, row) => {
    expect(rows(a, b)).toEqual([row]);
  });

  it.each([
    [WALL(""), WALL("", "partition"), "wall.category"],
    [WALL(""), WALL("height 900"), "wall.height"],
    [WALL(""), WALL("material brick"), "wall.material"],
    [WALL("material brick"), WALL("material brick scale 2"), "wall.material"],
    [WALL(""), WALL("retaining left"), "wall.retaining"],
    [WALL(""), WALL("load_bearing"), "wall.load_bearing"],
    [WALL(""), WALL("status new"), "wall.status"],
  ])("%s → %s is named as not read", (a, b, word) => {
    const r = check(plan(a), plan(b));
    expect(r.changed).toEqual([]);
    expect(r.coverage?.elements.not_read).toContain(word);
  });

  it("a piece with no written id too, and only the one whose clause changed", () => {
    const two = (clear: string) =>
      `furniture sofa at (500,500) size 2000x900 clear front 500\nfurniture sofa at (500,3000) size 2000x900 clear front ${clear}`;
    expect(rows(two("500"), two("600"))).toEqual(["sofa_2: clear front 500 mm → 600 mm"]);
  });

  it("reads an allow by what it lets in: an alias or another order is no change", () => {
    const sides = (allow: string) => `${SOFA} clear sides 700 ${allow}`;
    expect(rows(sides("allow nightstand allow chair"), sides("allow chair allow bedside_table"))).toEqual([]);
  });

  it("reads a clear as it prints, in either order", () => {
    expect(rows(`${SOFA} clear front 0.3`, `${SOFA} clear front (0.1 + 0.2)`)).toEqual([]);
    expect(rows(`${SOFA} clear front 9 clear sides 5`, `${SOFA} clear sides 5 clear front 9`)).toEqual([]);
  });

  it("a clause that comes out the same is no change", () => {
    expect(rows(`${WINDOW} sill 900`, `${WINDOW} sill (800 + 100)`)).toEqual([]);
    expect(rows(`${SOFA} rotate 0`, SOFA)).toEqual([]);
  });
});

const codes = (src: string, code: string): number => lint(src).filter((d) => d.code === code).length;

suite("a clause that says what the plan already had, and a finding that asks whether it is written", () => {
  const house = (body: string) =>
    `plan "H" {
 units mm
 room id=a at (0,0) size 6000x5000 uses living
 walls from rooms exterior 200 partition 100
 ${body}
}`;
  const CHAIR = `furniture table id=t at (2000,1000) size 1200x800
    furniture desk id=u at (1000,3500) size 1200x700
    furniture chair id=k at (1400,1200) size 450x450`;
  const ROOF = "roof overhang 300 ridge x pitch 30 eaves 1500";
  const BALCONY = `outdoor id=o balcony at (0,5000) size 4000x1600
 window id=k on a.bottom at 2000 from start width 1600`;
  it.each([
    ["sill", BALCONY, `${BALCONY} sill 900`, "W_BALCONY_NO_DOOR", [0, 1], "sill written (900 mm)"],
    ["facing", CHAIR, `${CHAIR} facing u`, "W_SEAT_FACING_AWAY", [1, 0], "facing none → u"],
    ...["window", "door"].map((kind) => {
      const at = `${ROOF}
 ${kind} id=k on a.top at center width 900`;
      return ["head", at, `${at} head 2100`, "W_OPENING_ABOVE_ROOF", [0, 1], "head written (2100 mm)"] as const;
    }),
  ] as const)("%s", (_, a, b, code, found, detail) => {
    expect([codes(house(a), code), codes(house(b), code)]).toEqual(found);
    const r = impact(house(a), house(b), { lock: ["k"] });
    expect(r.changed.map((c) => [c.id, c.detail])).toEqual([["k", detail]]);
    expect(r.lock?.violations.map((v) => v.detail)).toEqual([detail]);
  });

  it("a cased opening's `head`, at the wall's own height", () => {
    const at = `${ROOF}
 opening id=k on a.top at center width 900`;
    expect(impact(house(at), house(`${at} head ${STOREY_HEIGHT}`)).changed.map((c) => c.detail)).toEqual([
      `head written (${STOREY_HEIGHT} mm)`,
    ]);
  });

  it("a new label does not hide it from a lock", () => {
    const r = impact(house(CHAIR), house(`${CHAIR} facing u label "X"`), { lock: ["k"] });
    expect(r.lock?.violations.map((v) => v.detail)).toEqual(["facing none → u"]);
    const both = impact(plan(SOFA), plan(`${SOFA} mirror clear front 600`), { lock: ["k"] });
    expect(both.lock?.violations.map((v) => v.detail)).toEqual(["mirrored; clear front none → 600 mm"]);
    const held = `${SOFA} clear sides 700 allow side_table`;
    const wider = impact(plan(held), plan(`${held} within 600`), { lock: ["k"] });
    expect(wider.lock?.violations.map((v) => v.detail)).toEqual([
      "clear sides 700 mm allow side_table → 700 mm allow side_table within 600 mm",
    ]);
    expect(impact(plan(held), plan(held), { lock: ["k"] }).lock?.violations).toEqual([]);
  });

  const ROUTE = "route id=k ped (0,6500) (3000,6500)";
  const BOW = "wall id=w garden thickness 200 { (0,9000) arc (3000,9000) radius 1500 }";
  it.each([
    [
      ROUTE,
      `${ROUTE}
 show route ped`,
      "now shown",
    ],
    [
      `${ROUTE}
 show route ped`,
      ROUTE,
      "no longer shown",
    ],
    [
      `${BOW}
 dim radius w`,
      `${BOW}
 dim (1500,9000) -> (1500,10500) offset 0 text "R1500"`,
      "no longer measures a curve",
    ],
    ["roof overhang 500", "roof polygon (-600,-600) (6600,-600) (6600,5600) (-600,5600)", "no longer follows a wall"],
  ])("%s → %s", (a, b, detail) => {
    expect(impact(house(a), house(b)).changed.map((c) => c.detail)).toEqual([detail]);
  });

  it("a wall added ahead renumbers what they measure, and is the only row", () => {
    const ring = "wall exterior thickness 200 { (0,0) (6000,0) arc (6000,4000) radius 2000 cw (0,4000) close }";
    const flat = "wall exterior thickness 200 { (9000,0) (12000,0) (12000,4000) (9000,4000) close }";
    for (const [wall, follows] of [
      [ring, "dim radius exterior"],
      [flat, "roof overhang 500"],
    ]) {
      const before = `plan "R" {
 units mm
 ${wall}
 ${follows}
}`;
      const after = before.replace("units mm\n", "units mm\n wall garden thickness 100 { (0,9000) (900,9000) }\n");
      expect(after).not.toBe(before);
      expect(check(before, after).changed.map((c) => c.detail)).toEqual(["added"]);
    }
  });
});

/** The same part turned or reflected about its own middle, so that it covers the floor it covered. */
suite("a placed part turned about its own middle", () => {
  const placed = (body: string, where: string) => plan(`component c() {\n${body}\n}\nplace c() as i ${where}`);
  const turned = (body: string, w: number, h: number, how: string) => {
    const at = `(${1000 + (how === "mirror y" ? 0 : w)},${1000 + (how === "mirror x" ? 0 : h)})`;
    return check(placed(body, "at (1000,1000)"), placed(body, `at ${at} ${how}`)).changed.map((c) => c.detail);
  };
  it.each([
    ["furniture sofa_l id=k at (0,0) size 2000x1500", 2000, 1500, "mirror x", ["mirrored"]],
    ["stair id=k at (0,0) size 900x3000 dir up", 900, 3000, "mirror x", ["mirrored"]],
    ["stair id=k at (0,0) size 900x3000 dir up", 900, 3000, "mirror y", ["entry bottom → top; mirrored"]],
    ["stair id=k at (0,0) size 900x3000 dir up", 900, 3000, "rotate 180", ["entry bottom → top"]],
    ["elevator id=k at (0,0) size 1500x1500", 1500, 1500, "rotate 180", ["entry bottom → top"]],
    ["elevator id=k at (0,0) size 1500x1500", 1500, 1500, "mirror x", []],
    ["escalator id=k at (0,0) size 1000x4000 dir up", 1000, 4000, "rotate 180", ["entry bottom → top"]],
    ["dim (0,0) -> (0,2000) offset 0", 0, 2000, "mirror x", ["mirrored"]],
  ])("%s", (body, w, h, how, details) => {
    expect(turned(body, w, h, how)).toEqual(details);
  });

  it("fails the lock of a stair whose break line alone is reflected", () => {
    const stair = "stair id=k at (0,0) size 900x3000 dir up";
    const r = impact(placed(stair, "at (1000,1000)"), placed(stair, "at (1900,1000) mirror x"), { lock: ["i.k"] });
    expect(r.lock?.violations.map((v) => [v.change, v.message])).toEqual([["changed", 'Locked stair "i.k" mirrored.']]);
  });

  it("a part carried in a frame that turns nothing is no change", () => {
    const stair = "stair id=k at (0,0) size 900x3000 dir up";
    expect(check(placed(stair, "at (1000,1000)"), placed(stair, "at (1000,1000) rotate 0")).changed).toEqual([]);
  });
});
