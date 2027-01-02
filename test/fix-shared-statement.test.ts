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
import { compile, type Diagnostic, makeVirtualWorld } from "../src/index.js";
import type { Statement } from "../src/ast.js";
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
    "a one-turn loop inside a component called twice": unit(
      `for i in 0..1 { ${window("(1000, 400)")} }`,
      "Unit(1)",
      "Unit(2)",
    ),
    "a component inside a component called twice, on one storey": plan(
      `component In() { ${window("(1000, 400)")} }`,
      `component Out() { ${RING} In() }`,
      "level 1 { place Out() as a at (0,0) place Out() as b at (20000,0) }",
      `level 2 { ${RING} }`,
    ),
    "a statement beside two levels": plan(
      RING,
      window("(1000, 400)"),
      "level 1 { column at (2000,2000) size 200x200 }",
      "level 2 { column at (2000,2000) size 200x200 }",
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
    // A statement beside one `level` block is drawn once.
    [
      plan(RING, "window at (1500, 400) width 900", "level 1 { column at (2000,2000) size 200x200 }"),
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
    ["E_SILL_ABOVE_HEAD", "window on w at 1500 + i*3000 width 900 sill 2400", ""],
  ])("%s keeps its fix where every turn asks for the same one: %s", (code, stmt, text) => {
    const got = texts(plan(RING, `for i in 0..3 { ${stmt} }`), code);
    expect(got).toHaveLength(3);
    expect(new Set(got).size).toBe(1);
    expect(got[0]).toContain(text);
  });

  it("E_ARC_RADIUS keeps the same radius-only edit on every literal turn", () => {
    const stmt = "wall partition thickness 100 { (1000,1000) arc (5000,1000) radius 1200 }";
    const src = plan(RING, `for i in 0..3 { ${stmt} }`);
    expect(texts(src, "E_ARC_RADIUS")).toEqual(["2000", "2000", "2000"]);
    const edit = raised(src, "E_ARC_RADIUS")[0]!.fixes![0]!.edits[0]!;
    const fixed = src.slice(0, edit.span.start) + edit.newText + src.slice(edit.span.end);
    expect(fixed).toBe(src.replace("radius 1200", "radius 2000"));
    expect(compile(fixed).diagnostics).toEqual([]);
  });

  it("E_OPENING_NIB: a relational opening's move is not offered to one of two instances", () => {
    const src = AF9_PLANS.nib;
    expect(texts(src, "E_OPENING_NIB")).toEqual(["at 600 from start"]);
    const body = src.slice(src.indexOf("{") + 1, src.lastIndexOf("}")).replace(/^\s*units mm\s*$/m, "");
    const twice = `plan "P" {\n  component U() {${body}}\n  place U() as a at (0,0)\n  place U() as b at (50000,0)\n}\n`;
    expect(texts(twice, "E_OPENING_NIB")).toEqual([]);
  });
});

describe("components of imported files", () => {
  const W = `${RING}\n  window at (1500, 400) width 900`;
  const UNIT = `component Unit() {\n  ${W}\n  }`;
  const files = makeVirtualWorld({
    "flat.arch": plan(`component W() {\n  ${W}\n  }`, "W()"),
    "m.arch": plan(UNIT),
  });
  const fixes = (src: string): number[] => {
    const ds = compile(src, { world: files, noCache: true }).diagnostics.filter((d) => d.code === "W_WINDOW_OFF_WALL");
    return ds.map((d) => d.fixes?.length ?? 0);
  };
  const imports = (head: string, ...body: string[]): string => `plan "P" {\n  ${head}\n  ${body.join("\n  ")}\n}\n`;

  it("a whole file two storeys call shares what its own components draw", () => {
    const head = 'import "flat.arch" as Flat';
    expect(fixes(imports(head, "level 1 { Flat() }", "level 2 { Flat() }"))).toEqual([0, 0]);
    expect(fixes(imports(head, "level 1 { Flat() }", `level 2 { ${RING} }`))).toEqual([1]);
  });

  it("one component imported under two names, a storey each, is one statement", () => {
    const head = 'import "m.arch": Unit as A, Unit as B';
    expect(fixes(imports(head, "level 1 { A() }", "level 2 { B() }"))).toEqual([0, 0]);
  });

  it("the importer's own component of the same name keeps its fix", () => {
    const src = imports(
      'import "flat.arch" as Flat',
      `component W() {\n  ${W}\n  }`,
      "level 1 { Flat() }",
      "level 2 { Flat() }",
      "level 3 { W() }",
    );
    expect(fixes(src)).toEqual([0, 0, 1]);
  });
});

describe("the relational fixes that name an edge or a datum", () => {
  // The review's plan: `x` has no room `b`, so what is right for `y` names a room `x` lacks.
  const U = (opening: string, second = "if k > 0 { room id=b at (4000,0) size 3000x3000 }"): string =>
    `component U(k) {\n    room id=a at (0,0) size 4000x3000\n    ${second}\n    walls from rooms exterior 200 partition 100\n    ${opening}\n  }`;
  const [X, Y] = ["place U(0) as x at (0,0)", "place U(1) as y at (20000,0)"];
  const each: [string, string, string][] = [
    ["E_OPENING_NO_SHARED_WALL", U("door on a.right at center width 900"), "between a and b"],
    ["E_OPENING_DATUM", U("window on a.top at 600 from a.bottom width 800"), "a.left"],
    [
      "E_OPENING_HOST_AMBIGUOUS",
      U("window on a.right at center width 800", "room id=b at (4000,0) size 3000x1500"),
      "at ",
    ],
  ];
  it.each(each)("%s is not fixed from one of two instances", (code, unitOf, text) => {
    expect(texts(plan(unitOf, Y), code).join("|"), "the control").toContain(text);
    expect(texts(plan(unitOf, X, Y), code)).toEqual([]);
  });

  const bare = "window on a.top at 1500 width 800";
  it.each([
    ["loop", plan(U(`for i in 0..2 { ${bare} }`, ""), X)],
    ["two placements", plan(U(bare, ""), X, Y)],
    ["two storeys", plan(U(bare, ""), `level 1 { ${X} }`, `level 2 { ${Y} }`)],
  ])("keeps the offset without choosing one end for a shared statement: %s", (_, src) => {
    const ds = raised(src, "E_OPENING_DATUM");
    expect(ds).toHaveLength(2);
    const end = src.indexOf(" width 800");
    for (const d of ds) {
      expect(d.hints?.join(" ")).toContain("at 1500 from start|end");
      expect(d.fixes).toHaveLength(1);
      const f = d.fixes![0]!;
      expect(f.applicability).toBe("has-placeholders");
      expect(f.title).not.toContain("write it in mm");
      expect(f.edits).toEqual([{ span: { start: end, end }, newText: " from <start or end>" }]);
      const suffix = f.edits[0]!.newText.replace("<start or end>", "end");
      expect(
        compile(src.slice(0, end) + suffix + src.slice(end)).diagnostics.filter((x) => x.severity === "error"),
      ).toEqual([]);
    }
  });

  it("also gives the spelling when both copies come from an imported file", () => {
    const world = makeVirtualWorld({ "lib.arch": plan(U(bare, "")) });
    const src = plan('import "lib.arch": U', X, Y);
    const ds = compile(src, { world }).diagnostics.filter((d) => d.code === "E_OPENING_DATUM");
    expect(ds).toHaveLength(2);
    for (const d of ds) {
      expect(d.hints?.join(" ")).toContain("at 1500 from start|end");
      expect(d.fixes).toBeUndefined();
    }
  });

  it("the placeholder forms stay: they name nothing of one instance", () => {
    const src = plan(U("door on a.right at 600 width 800"), X, Y);
    const ds = raised(src, "E_OPENING_DATUM");
    for (const d of ds) expect(d.hints?.join(" ")).toContain("at 600 from start|end");
    expect(ds.map((d) => d.fixes?.[0]?.applicability)).toEqual(["has-placeholders", "has-placeholders"]);
  });
});

describe("the hint of a withheld off-wall fix", () => {
  it("says the statement is shared, or the position computed, and nothing when a fix is offered", () => {
    const hint = (src: string): string => (raised(src, "W_WINDOW_OFF_WALL")[0]!.hints ?? []).join();
    expect(hint(plan(RING, "for i in 0..2 { window at (1500, 400) width 900 }"))).toContain(
      "can draw more than one window",
    );
    expect(hint(plan(RING, "let X = 1500", "window at (X, 400) width 900"))).toContain("is computed");
    expect(hint(plan(RING, "window at (1500, 400) width 900"))).toBe("");
    // No wall a statement can name: there never was a fix to withhold.
    const derived = "walls from rooms exterior 200 partition 100";
    const src = plan("room id=a at (0,0) size 9000x4000", derived, "let X = 1500", "window at (X, 400) width 900");
    expect(hint(src)).toBe("");
  });
});

describe("storeySharedStatements", () => {
  it("holds what two storeys reach, through another component and in a cycle, and nothing else", () => {
    const { plan: ast } = parse(
      `plan "P" {\n  component A() { column at (1,1) size 1x1 }\n  component B() { A() column at (2,2) size 1x1 }\n` +
        `  component C() { column at (3,3) size 1x1 }\n  component D() { if 1 > 0 { D() } else { C() } }\n` +
        `  level 1 { B() C() }\n  level 2 { for i in 0..2 { zone z { A() } } }\n  level 3 { D() }\n}\n`,
    );
    const at = [...(storeySharedStatements(ast!) as ReadonlySet<Statement>)].flatMap((s) =>
      s.kind === "column" && s.at.x.t === "num" ? [s.at.x.value] : [],
    );
    expect(at.sort()).toEqual([1, 3]);
  });
});
