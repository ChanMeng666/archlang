/**
 * Every clause an author can write on an element, changed once: `impact` has a row for it, or
 * `coverage.elements.not_read` names it (RM9.546). The rows below that the resolver keeps under `_`
 * (a reflection, a `clear`, the end a run is boarded at) used to be dropped with its bookkeeping.
 */
import { describe as suite, expect, it } from "vitest";
import { compile, impact } from "../src/index.js";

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
    [SOFA, `${SOFA} mirror clear front 600`, "k: mirrored; clear front none → 600 mm"],
    [SOFA, `${SOFA} mirror label "Settee"`, "k: changed"],
    [SOFA, `${SOFA} label "Settee"`, "k: changed"],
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

  it("reads a clear as it prints, in either order", () => {
    expect(rows(`${SOFA} clear front 0.3`, `${SOFA} clear front (0.1 + 0.2)`)).toEqual([]);
    expect(rows(`${SOFA} clear front 9 clear sides 5`, `${SOFA} clear sides 5 clear front 9`)).toEqual([]);
  });

  it("a clause that comes out the same is no change", () => {
    expect(rows(WINDOW, `${WINDOW} sill 900`)).toEqual([]);
    expect(rows(`${SOFA} rotate 0`, SOFA)).toEqual([]);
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

  it("a part carried in a frame that turns nothing is no change", () => {
    const stair = "stair id=k at (0,0) size 900x3000 dir up";
    expect(check(placed(stair, "at (1000,1000)"), placed(stair, "at (1000,1000) rotate 0")).changed).toEqual([]);
  });
});
