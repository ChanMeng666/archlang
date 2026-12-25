/**
 * RM9.524: a fix never writes one element's computed numbers into a statement that draws several.
 *
 * `offWallFix` wrote one element's projected percentage over the statement a loop, a component used
 * twice or two storeys share, so `arch fix` stood every element on one point and said ok. The same
 * mistake in the other compile-stage fixes that write or drop a computed value is held here too. A
 * statement that draws one element from literals keeps the fix it had, byte for byte.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { compile, type Diagnostic } from "../src/index.js";
import { storeySharedStatements } from "../src/ir/shared-statements.js";
import { parse } from "../src/parser.js";
import { runArch } from "./helpers/cli.js";
import { AF9_PLANS } from "./helpers/opening-moves.js";
import { withTmpDir } from "./helpers/tmp.js";

const RING = "wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,4000) (0,4000) close }";
const plan = (...body: string[]): string => `plan "P" {\n  units mm\n  north up\n  ${body.join("\n  ")}\n}\n`;
/** A ring, a room and one opening inside a component of parameter `k`, with `calls` after it. */
const unit = (opening: string, ...calls: string[]): string =>
  plan(`component Unit(k) {\n    ${RING}\n    ${opening}\n  }`, ...calls);

const raised = (src: string, code: string): Diagnostic[] => {
  const ds = compile(src, { noCache: true }).diagnostics.filter((d) => d.code === code);
  expect(ds.length, code).toBeGreaterThan(0);
  return ds;
};
/** What each fix of `code` writes. */
const texts = (src: string, code: string): string[] =>
  raised(src, code).flatMap((d) => (d.fixes ?? []).flatMap((f) => f.edits.map((e) => e.newText)));

describe("the off-wall fix is withheld from a statement that cannot hold one constant", () => {
  const window = (at: string): string => `window at ${at} width 900`;
  const cases: Record<string, string> = {
    "a loop, its position computed": plan(RING, `for i in 0..3 { ${window("(1500 + i*3000, 400)")} }`),
    "a loop, its position literal": plan(RING, `for i in 0..2 { ${window("(1500, 400)")} }`),
    "a component called twice": unit(window("(k + 2000, 400)"), "Unit(0)", "Unit(3000)"),
    "a component placed twice, turned": unit(
      window("(k, 400)"),
      "place Unit(1000) as a at (0,0)",
      "place Unit(2500) as b at (20000,0) rotate 90",
    ),
    "a component placed twice, mirrored, its position literal": unit(
      window("(1000, 400)"),
      "place Unit(1) as a at (0,0)",
      "place Unit(1) as b at (30000,0) mirror x",
    ),
    "a component called on two storeys": unit(window("(k, 400)"), "level 1 { Unit(1000) }", "level 2 { Unit(4000) }"),
    "a component called on two storeys, its position literal": unit(
      window("(1000, 400)"),
      "level 1 { Unit(1) }",
      "level 2 { Unit(1) }",
    ),
    "one element, its position a name": plan(RING, "let X = 1500", window("(X, 400)")),
    "one element, one coordinate a sum": plan(RING, window("(1500, 200 + 200)")),
  };
  for (const [name, src] of Object.entries(cases)) it(name, () => expect(texts(src, "W_WINDOW_OFF_WALL")).toEqual([]));

  it("holds for a door and a cased opening", () => {
    const loop = (o: string): string => plan(RING, `for i in 0..2 { ${o} at (1500 + i*3000, 400) width 900 }`);
    expect(texts(loop("door"), "W_DOOR_OFF_WALL")).toEqual([]);
    expect(texts(loop("opening"), "W_OPENING_OFF_WALL")).toEqual([]);
  });

  it("`fix` leaves the loop as written, with --unsafe too", async () => {
    const src = plan(
      RING,
      "for i in 0..3 {\n    window at (1500 + i*3000, 400) width 1200\n  }",
      "door on w at 11000 width 900",
    );
    await withTmpDir(async (dir) => {
      const file = join(dir, "f.arch");
      writeFileSync(file, src);
      for (const flags of [[], ["--unsafe"]]) {
        const r = await runArch(["fix", file, "--json", ...flags], {});
        expect(JSON.parse(r.stdout)).toMatchObject({ applied: [], wrote: false });
        expect(readFileSync(file, "utf8")).toBe(src);
      }
    });
  });
});

describe("the off-wall fix one element from literals had is byte-identical", () => {
  it.each([
    [plan(RING, "window at (1500, 400) width 900"), "W_WINDOW_OFF_WALL", "window on w at 5.769% width 900"],
    [plan(RING, "window at (-0400, +1000) width 900"), "W_WINDOW_OFF_WALL", "window on w at 96.154% width 900"],
    [
      plan(RING, "door id=d at (1500, 400) width 900 hinge right"),
      "W_DOOR_OFF_WALL",
      "door id=d on w at 5.769% width 900 hinge right",
    ],
    [plan(RING, "opening at (1500, 400) width 900"), "W_OPENING_OFF_WALL", "opening on w at 5.769% width 900"],
    // One turn of a loop, and one use of a component, turned, each draw one element.
    [
      plan(RING, "for i in 0..1 { window at (1500, 400) width 900 }"),
      "W_WINDOW_OFF_WALL",
      "window on w at 5.769% width 900",
    ],
    [
      unit("window at (1500, 400) width 900", "place Unit(1) as a at (0,0) rotate 90 mirror x"),
      "W_WINDOW_OFF_WALL",
      "window on w at 5.769% width 900",
    ],
    // Another storey draws other statements only.
    [
      unit("window at (1500, 400) width 900", "level 1 { Unit(1) }", `level 2 { ${RING} }`),
      "W_WINDOW_OFF_WALL",
      "window on w at 5.769% width 900",
    ],
  ])("%s", (src, code, text) => expect(texts(src, code)).toEqual([text]));
});

describe("the other compile-stage fixes that write a computed value", () => {
  it.each([
    ["E_ATTACH_POS_RANGE", "window on w at 6000 + i*12000 width 600"],
    ["E_ATTACH_POS_RANGE", "window on w at 40 + i*40% width 600"],
    ["E_DOOR_OPEN_RANGE", "door sliding on w at 1500 + i*3000 width 900 open 0.4 + i*0.4"],
    ["E_HEIGHT_RANGE", "window on w at 1500 + i*3000 width 900 sill 900 - i*900 head 2300"],
    [
      "E_HEIGHT_RANGE",
      "wall partition thickness 100 height 2000 - i*3000 { (1000 + i*3000,1000) (3000 + i*3000,1000) }",
    ],
    ["E_SILL_ABOVE_HEAD", "window on w at 1500 + i*3000 width 900 sill 1000 + i*700 head 2300"],
    ["E_OPENING_ABOVE_WALL", "window on w at 1500 + i*3000 width 900 head 2300 + i*500"],
    ["E_ARC_RADIUS", "wall partition thickness 100 { (1000,1000) arc (3000 + i*3000,1000) radius 1200 }"],
    ["E_ROOM_ARC_RADIUS", "room polygon (0,0) (3000 + i*3000,0) arc (3000 + i*3000,3000) radius 1200 (0,3000)"],
  ])("%s is not fixed for one turn of a loop: %s", (code, stmt) => {
    expect(texts(plan(RING, `for i in 0..3 { ${stmt} }`), code)).toEqual([]);
  });

  it.each([
    ["E_DOOR_OPEN_RANGE", "door sliding on w at 1500 + i*3000 width 900 open 1.5", "open 1"],
    ["E_HEIGHT_RANGE", "window on w at 1500 + i*3000 width 900 sill -5", ""],
    ["E_SILL_ABOVE_HEAD", "window on w at 1500 + i*3000 width 900 sill 2400 head 2300", ""],
    ["E_ARC_RADIUS", "wall partition thickness 100 { (1000,1000) arc (5000,1000) radius 1200 }", "radius 2000"],
  ])("%s keeps its fix where every turn asks for the same one: %s", (code, stmt, text) => {
    const got = texts(plan(RING, `for i in 0..3 { ${stmt} }`), code);
    expect(got).toHaveLength(3);
    expect(new Set(got).size).toBe(1);
    expect(got[0]).toContain(text);
  });

  it("E_OPENING_NIB: a relational opening's move is not offered to one of two instances", () => {
    const src = AF9_PLANS.nib;
    expect(texts(src, "E_OPENING_NIB")).toEqual(["at 600 from start"]);
    const body = src.slice(src.indexOf("{") + 1, src.lastIndexOf("}")).replace(/^\s*units mm\s*$/m, "");
    const twice = `plan "P" {\n  component U() {${body}}\n  place U() as a at (0,0)\n  place U() as b at (50000,0)\n}\n`;
    expect(texts(twice, "E_OPENING_NIB")).toEqual([]);
  });
});

describe("storeySharedStatements", () => {
  it("holds what two storeys reach, through another component and in a cycle, and nothing else", () => {
    const { plan: ast } = parse(
      `plan "P" {\n  component A() { column at (1,1) size 1x1 }\n  component B() { A() column at (2,2) size 1x1 }\n` +
        `  component C() { column at (3,3) size 1x1 }\n  component D() { if 1 > 0 { D() } else { C() } }\n` +
        `  level 1 { B() C() }\n  level 2 { for i in 0..2 { zone z { A() } } }\n  level 3 { D() }\n}\n`,
    );
    const at = [...storeySharedStatements(ast!)].flatMap((s) =>
      s.kind === "column" && s.at.x.t === "num" ? [s.at.x.value] : [],
    );
    expect(at.sort()).toEqual([1, 3]);
  });
});
