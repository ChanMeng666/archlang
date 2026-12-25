/**
 * Silent accepts made audible (product-roadmap RM1.4 and RM1.4b, then AF10 step 2): six warnings, never errors,
 * for what the compiler used to take without a word.
 *
 * | code | trigger | fixture |
 * |---|---|---|
 * | `W_LENGTH_IN_METRES` | a room `size` with both sides under 100 mm, a wall thickness under 10 mm (U.2) | `test/silent-accepts/length-in-metres.arch` |
 * | `W_GRID_SNAPPED` | `grid` moved a written size, wall thickness or door `at (x,y)` (PS0.25, 6.10) | `test/silent-accepts/grid-snapped.arch` |
 * | `W_SET_VALUE_WORD` | a `set` key the kind does not read (RM9.555), or a bare word its key does not (PS0.16; an error at 2.0, RM-D6) | `test/silent-accepts/set-value-word.arch` |
 * | `W_UNKNOWN_FURNITURE` | an unlabelled furniture word near a catalogued kind (U.3) | `test/silent-accepts/unknown-furniture.arch` |
 * | `W_UNKNOWN_THEME` | `theme <name>` that names no known theme (RM1.4b) | `test/silent-accepts/unknown-theme.arch` |
 * | `W_AREA_AS_LENGTH` | a length that is a name times itself, or a value proven to be an area (AF10 step 2) | `test/silent-accepts/area-as-length.arch` (clean twin `area-as-length.clean.arch`) |
 * | `W_DIMENSION_MISMATCH` | a value proven to have one dimension, read as another (AF10 step 2) | inline: `DIMENSION_MISMATCH` and its clean twin `DIMENSION_MISMATCH_CLEAN`, below (a new `.arch` file under `test/` is a new row of the corpus tables other suites count) |
 *
 * The fixtures stand in a folder of their own, outside the corpus directories (`test/helpers/corpus.ts`),
 * so no corpus table gains a plan.
 *
 * ## The law: a plan that triggers none of them is byte-identical
 *
 * {@link BASELINE} is {@link allStoreysDigestWithDiagnostics} (every storey's SVG, `describe()`,
 * `lint()` and `compile().diagnostics`) over every `examples/*.arch` and `examples/lib/*.arch`,
 * with a World serving each folder's imports, **measured against `src/` at `b385685c`** (`main`
 * before the warnings) with that tree extracted by `git archive` and its own digest body and helpers
 * imported. All 40 rows are here. Five of the examples (`aquarium`, `gallery-l`, `garden-house`,
 * `hillside-villa`, `two-bed`) raised `W_GRID_SNAPPED` as they stood, true positives (`grid 100`
 * drew their 450 mm pieces at 500, their 150/250 mm walls at 200/300 and two doors at x=-2750 at
 * -2700); by the coordinator's ruling on #704 their sources now write the values the drawing
 * already used, every edit the same length, so each row is the digest of the ORIGINAL source at
 * `b385685c` and holds against the edited one. The whole-corpus sweep (every tracked `.arch` and
 * `arch` fence) in the PR found no plan that moved other than by the new codes.
 *
 * A digest moving is a finding to explain before it is a diff to re-measure.
 *
 * Re-measured for AL1 (the north arrow keeps off the dimension and axis bands): 22 digests, of the
 * 22 plans here whose arrow moved off a band. On each moved page exactly one SVG line moved, the
 * arrow's `<g>`, and where the body hashes the Scene, the added `chrome.north` with it; `describe()`,
 * `lint()`, the diagnostics and the steps did not move. Put `main`'s SVG back (`a9db286e`) and drop
 * `chrome.north`, and this body reproduces every old digest; the new ones are this body on the branch.
 *
 * Re-measured for SR.15 (a wrapped room name keeps the spaces its break removed, each run in a
 * `<tspan font-size="0" xml:space="preserve">` between its lines): the rows of plans that draw a
 * wrapped name moved, SVG only. Strip those separators from the branch's SVG and this body
 * reproduces every old digest (`test/byte-identity-baseline.ts`, § SR.15); `describe()`, `lint()`,
 * the diagnostics and the steps did not move.
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { resolveAll } from "../src/resolve-full.js";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, ERROR_CATALOG, lint } from "../src/index.js";
import type { ElementDef, ParseCtx, ResolveCtx } from "../src/index.js";
import { BUILTIN_DEFS } from "../src/elements/defs.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { examples, libNames, REPO_ROOT } from "./helpers/corpus.js";
import { worldFor } from "./helpers/world.js";
import { runArch } from "./helpers/cli.js";
import { EXIT } from "../src/cli/io.js";
import { clearResolveCache } from "../src/ir.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { link } from "../src/import.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { makeVirtualWorld, NULL_WORLD, type World } from "../src/world.js";
import { DIAGNOSTIC_STEPS } from "../src/expr.js";

const API: CompilerApi = { compile, describe: describePlan, lint };
const NEW_CODES = [
  "W_LENGTH_IN_METRES",
  "W_GRID_SNAPPED",
  "W_SET_VALUE_WORD",
  "W_UNKNOWN_FURNITURE",
  "W_UNKNOWN_THEME",
  "W_AREA_AS_LENGTH",
  "W_DIMENSION_MISMATCH",
];

const read = (rel: string): string => readFileSync(join(REPO_ROOT, rel), "utf8");
const plan = (body: string): string => `plan "T" {\n  units mm\n${body}\n}\n`;
/** The new codes a source raises through `compile()`, in order. */
const raised = (src: string, opts: Parameters<typeof compile>[1] = {}): string[] =>
  compile(src, { noCache: true, ...opts })
    .diagnostics.map((d) => d.code ?? "")
    .filter((c) => NEW_CODES.includes(c));
/** The evaluation steps a source's resolution spends (the meter `E_STEP_LIMIT` reads). */
const stepsOf = (src: string): number => {
  clearResolveCache();
  const { plan: ast } = parse(src, BUILTIN_REGISTRY);
  if (!ast) return 0;
  return evaluationSteps(resolveAll(link(ast, NULL_WORLD, BUILTIN_REGISTRY).plan, BUILTIN_REGISTRY, NULL_WORLD));
};
const messages = (src: string, code: string): string[] =>
  compile(src, { noCache: true })
    .diagnostics.filter((d) => d.code === code)
    .map((d) => d.message);

/**
 * The fixture of `W_DIMENSION_MISMATCH`: a value proven to be no length, read as one. `W` and `D` are
 * written with a unit, so `W / D` is a ratio (1.333) and `W + W*D` adds a length to an area.
 */
const DIMENSION_MISMATCH = `plan "Dimension mismatch" {
  units mm
  let W = 4m
  let D = 3m
  let ratio = W / D
  room id=main at (0,0) size W x D label "Living"
  room id=store at (W,0) size ratio x D label "Store"
  wall id=shell exterior thickness 200 { (0,0) (W + ratio,0) (W + W*D,D) (0,D) close }
}
`;
/** Its clean twin: the ratio scales a length (`ratio * D` is one), and the shell's points are sums of lengths. */
const DIMENSION_MISMATCH_CLEAN = `plan "Dimension mismatch, fixed" {
  units mm
  let W = 4m
  let D = 3m
  let ratio = W / D
  room id=main at (0,0) size W x D label "Living"
  room id=store at (W,0) size ratio * D x D label "Store"
  wall id=shell exterior thickness 200 { (0,0) (W + ratio * D,0) (W + ratio * D,D) (0,D) close }
}
`;

/** The `W_AREA_AS_LENGTH` messages of a source compiled against `world`. */
const messages2 = (src: string, world: World): string[] =>
  compile(src, { noCache: true, world })
    .diagnostics.filter((d) => d.code === "W_AREA_AS_LENGTH")
    .map((d) => d.message);

suite("each warning fires on its fixture, through compile() and validate --strict", () => {
  const FIXTURES: [file: string, codes: string[]][] = [
    ["test/silent-accepts/length-in-metres.arch", ["W_LENGTH_IN_METRES", "W_LENGTH_IN_METRES"]],
    [
      "test/silent-accepts/grid-snapped.arch",
      ["W_GRID_SNAPPED", "W_GRID_SNAPPED", "W_GRID_SNAPPED", "W_GRID_SNAPPED", "W_GRID_SNAPPED"],
    ],
    ["test/silent-accepts/set-value-word.arch", ["W_SET_VALUE_WORD", "W_SET_VALUE_WORD"]],
    ["test/silent-accepts/unknown-furniture.arch", ["W_UNKNOWN_FURNITURE", "W_UNKNOWN_FURNITURE"]],
    ["test/silent-accepts/unknown-theme.arch", ["W_UNKNOWN_THEME"]],
    ["test/silent-accepts/area-as-length.arch", ["W_AREA_AS_LENGTH", "W_AREA_AS_LENGTH", "W_AREA_AS_LENGTH"]],
  ];

  it.each(FIXTURES)("%s raises its code, and only as a warning", (file, codes) => {
    const out = compile(read(file), { noCache: true });
    expect([...raised(read(file))].sort()).toEqual([...codes].sort());
    expect(out.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    // A warning never blocks the drawing.
    expect(out.svg.startsWith("<svg")).toBe(true);
  });

  it("each code has a catalogue entry that `arch explain` serves", () => {
    for (const c of NEW_CODES) {
      const e = ERROR_CATALOG[c];
      expect(e?.severity, c).toBe("warning");
      expect(e?.example.length, c).toBeGreaterThan(0);
    }
  });

  it("validate --strict fails on a misspelt furniture word (U.3: the same path as W_ALIAS_MATCH)", async () => {
    const r = await runArch(["validate", "test/silent-accepts/unknown-furniture.arch", "--strict", "--json"]);
    expect(r.status).toBe(EXIT.USER);
    const j = JSON.parse(r.stdout) as { ok: boolean; diagnostics: { code: string }[] };
    expect(j.ok).toBe(false);
    expect(j.diagnostics.map((d) => d.code)).toContain("W_UNKNOWN_FURNITURE");
  });

  it("`arch explain` prints each new code", async () => {
    for (const c of NEW_CODES) {
      const r = await runArch(["explain", c]);
      expect(r.status, c).toBe(0);
      expect(r.stdout, c).toContain(c);
    }
  });
});

suite("W_LENGTH_IN_METRES (U.2)", () => {
  it("names the millimetre value it was read as, and the clause in millimetres", () => {
    const src = read("test/silent-accepts/length-in-metres.arch");
    const ds = compile(src, { noCache: true }).diagnostics.filter((d) => d.code === "W_LENGTH_IN_METRES");
    expect(ds.map((d) => d.message)).toEqual([
      'Wall "shell" thickness 0.2 is read as 0.2 mm: lengths are millimetres',
      'Room "main" size 4 x 3 is read as 4 mm x 3 mm: lengths are millimetres',
    ]);
    expect(ds.map((d) => d.hints)).toEqual([
      ["If you meant metres, write `thickness 200`."],
      ["If you meant metres, write `size 4000x3000`."],
    ]);
  });

  it("is quiet on millimetres, on one small side, and at the thresholds", () => {
    expect(raised(plan("  room at (0,0) size 4000x3000"))).toEqual([]);
    expect(raised(plan("  room at (0,0) size 4000x3"))).toEqual([]);
    expect(raised(plan("  room at (0,0) size 100x100"))).toEqual([]);
    expect(raised(plan("  wall exterior thickness 10 { (0,0) (4000,0) }"))).toEqual([]);
    expect(raised(plan("  room at (0,0) size 99x99"))).toEqual(["W_LENGTH_IN_METRES"]);
    expect(raised(plan("  walls from rooms exterior 0.25 partition 100\n  room at (0,0) size 4000x3000"))).toEqual([
      "W_LENGTH_IN_METRES",
    ]);
  });

  const unitPlan = (u: string, size = "12x10.5", thickness = "0.5") =>
    `plan "T" {\n  units ${u}\n  room id=a at (0,0) size ${size}\n  wall id=w exterior thickness ${thickness} { (0,0) (6000,0) }\n}\n`;
  const hintsOf = (src: string, code: string) =>
    compile(src, { noCache: true })
      .diagnostics.filter((d) => d.code === code)
      .map((d) => d.hints);
  const TO_LITERALS =
    "write `units mm` (or leave the line out) and give each length its unit: `12ft`, `6in` or `12ft6in` (feet before inches, decimals such as `0.5in` allowed; no `'` or `\"` marks and no fractions such as `1/2in`)";

  it("after `units ft` or `units in` both hints lead to the suffixed literal, never to metres (RM9.33)", () => {
    for (const u of ["ft", "feet", "foot", "imperial", "FT", "Feet"]) {
      expect(hintsOf(unitPlan(u), "E_PARSE"), u).toEqual([[TO_LITERALS]]);
      expect(hintsOf(unitPlan(u), "W_LENGTH_IN_METRES"), u).toEqual([
        ["If you meant feet, write `thickness 0.5ft`."],
        ["If you meant feet, write `size 12ftx10.5ft`."],
      ]);
    }
    for (const u of ["in", "inch", "inches", "Inches"]) {
      expect(hintsOf(unitPlan(u), "E_PARSE"), u).toEqual([[TO_LITERALS]]);
      expect(hintsOf(unitPlan(u), "W_LENGTH_IN_METRES"), u).toEqual([
        ["If you meant inches, write `thickness 0.5in`."],
        ["If you meant inches, write `size 12inx10.5in`."],
      ]);
    }
    // Any other word is no unit this reads: the metres hint, and none on the unit.
    for (const u of ["m", "internal", "integer", "ftx"]) {
      expect(hintsOf(unitPlan(u), "E_PARSE"), u).toEqual([undefined]);
      expect(hintsOf(unitPlan(u), "W_LENGTH_IN_METRES")[1], u).toEqual([
        "If you meant metres, write `size 12000x10500`.",
      ]);
    }
    // On a storey, in a placed component and on `walls from rooms` too: the unit is the plan's.
    const storey = `plan "T" {\n  units ft\n  component c() { room id=a at (0,0) size 12 x 10 }\n  level 1 "G" {\n    place c() as k at (0,0)\n    walls from rooms exterior 0.5 partition 4\n  }\n}\n`;
    expect(hintsOf(storey, "W_LENGTH_IN_METRES").flat().sort()).toEqual([
      "If you meant feet, write `exterior 0.5ft`.",
      "If you meant feet, write `size 12ft x 10ft`.",
      "If you meant inches, write `partition 4in`.",
    ]);
  });

  it("doing only what the hints of a `units ft` plan print leaves nothing to report (RM9.33)", () => {
    for (const [u, thickness] of [
      ["ft", "0.5"],
      ["ft", "6"],
      ["in", "6"],
    ] as const) {
      let src = unitPlan(u, "12x10.5", thickness);
      const quoted = (h: string) => h.slice(h.indexOf("`") + 1, h.indexOf("`", h.indexOf("`") + 1));
      const unitHint = quoted(hintsOf(src, "E_PARSE")[0]![0]!);
      const clauses = hintsOf(src, "W_LENGTH_IN_METRES").map((h) => quoted(h![0]!));
      expect(clauses.map((c) => c.split(" ")[0])).toEqual(["thickness", "size"]);
      src = src.replace(`units ${u}`, unitHint);
      src = src.replace(`thickness ${thickness}`, clauses[0]!).replace("size 12x10.5", clauses[1]!);
      expect(raised(src), src).toEqual([]);
      expect(
        compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error"),
        src,
      ).toEqual([]);
      // The other way the hint names: no `units` line at all.
      const without = compile(src.replace("  units mm\n", ""), { noCache: true });
      expect(without.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    }
  });

  it("a thickness of 1 or more after `units ft` is read as inches, and the last `units` line counts (RM9.33)", () => {
    const thick = (u: string, t: string) => hintsOf(unitPlan(u, "4000x3000", t), "W_LENGTH_IN_METRES");
    expect(thick("ft", "0.99")).toEqual([["If you meant feet, write `thickness 0.99ft`."]]);
    expect(thick("ft", "1")).toEqual([["If you meant inches, write `thickness 1in`."]]);
    expect(thick("ft", "6")).toEqual([["If you meant inches, write `thickness 6in`."]]);
    expect(hintsOf(unitPlan("ft\n  units m"), "E_PARSE")).toEqual([[TO_LITERALS], undefined]);
    expect(hintsOf(unitPlan("ft\n  units in"), "W_LENGTH_IN_METRES")[0]).toEqual([
      "If you meant inches, write `thickness 0.5in`.",
    ]);
    for (const last of ["m", "mm"])
      expect(hintsOf(unitPlan(`ft\n  units ${last}`), "W_LENGTH_IN_METRES")[0], last).toEqual([
        "If you meant metres, write `thickness 500`.",
      ]);
  });

  it("no unit is suggested for a length that has one, a name, or a literal still too thin (RM9.33)", () => {
    const thick = (u: string, t: string) => hintsOf(unitPlan(u, "4000x3000", t), "W_LENGTH_IN_METRES");
    for (const [u, t] of [
      ["in", "0.25in"],
      ["ft", "0.25in"],
      ["ft", "5mm"],
      ["ft", "2+3"],
      ["in", "0.25"], // `0.25in` is 6 mm, still under the threshold
    ] as const)
      expect(thick(u, t), `${u} ${t}`).toEqual([undefined]);
    expect(hintsOf(unitPlan("ft", "2inx3in", "200"), "W_LENGTH_IN_METRES")).toEqual([undefined]);
    // A name may be bound to a literal that has its unit.
    expect(thick("ft\n  let T = 0.25in", "T")).toEqual([undefined]);
    // An imported component's lengths are its own module's, in millimetres.
    const world = { read: (p: string) => (p.endsWith("lib.arch") ? LIB : null) };
    const LIB = `plan "L" {\n  units mm\n  component c() { room id=a at (0,0) size 12x10 }\n}\n`;
    const src = `plan "T" {\n  units ft\n  import "lib.arch": c\n  place c() as k at (0,0)\n}\n`;
    const got = compile(src, { noCache: true, world: world as never }).diagnostics;
    expect(got.filter((d) => d.code === "W_LENGTH_IN_METRES").map((d) => d.hints)).toEqual([
      ["If you meant metres, write `size 12000x10000`."],
    ]);
  });

  it("under a grid it is reported instead of the snap, and an error the size already raises stays", () => {
    const src = plan("  grid 100\n  room at (0,0) size 4x3");
    expect(raised(src)).toEqual(["W_LENGTH_IN_METRES"]);
    expect(compile(src, { noCache: true }).diagnostics.map((d) => d.code)).toContain("E_ROOM_SIZE");
  });
});

suite("W_GRID_SNAPPED (PS0.25, 6.10)", () => {
  it("gives every written value before and after the snap (PS0.25's two 2750 mm rooms)", () => {
    expect(messages(read("test/silent-accepts/grid-snapped.arch"), "W_GRID_SNAPPED")).toEqual([
      'Room "a" size 2750 x 3000 was snapped to 2800 x 3000 by `grid 100`',
      'Room "b" size 2750 x 3000 was snapped to 2800 x 3000 by `grid 100`',
      'Door "d_front" at (1250, 0) was snapped to (1300, 0) by `grid 100`',
      'Furniture "chair_1" size 450 x 450 was snapped to 500 x 500 by `grid 100`',
      "`walls from rooms` exterior 250 was snapped to 300 by `grid 100`",
    ]);
  });

  it("6.10: a door written at 20550 lands at 20600, and the warning says so", () => {
    const src = plan(
      "  grid 100\n  wall id=w exterior thickness 200 { (0,0) (30000,0) }\n  door at (20550,0) width 900 wall w",
    );
    expect(messages(src, "W_GRID_SNAPPED")).toEqual([
      'Door "door_1" at (20550, 0) was snapped to (20600, 0) by `grid 100`',
    ]);
  });

  it("points at the value as written, a `let` name included, not at the whole statement", () => {
    const lines = [
      "  wall id=w exterior thickness 250 { (0,0) (30000,0) }",
      "  room id=r at (0,0) size 2750x3000",
      "  furniture chair at (500,500) size D x D",
      "  door at (20550, 0) width 900 wall w",
    ];
    const written = (body: string[]): string[] => {
      const src = plan(["  grid 100", "  let D = 450", ...body].join("\n"));
      return compile(src, { noCache: true })
        .diagnostics.filter((d) => d.code === "W_GRID_SNAPPED")
        .map((d) => src.slice(d.span!.start, d.span!.end));
    };
    // The order is the resolver's, as for every resolve-time diagnostic: element kinds in registry
    // order (`BUILTIN_DEFS`: wall, room, door, …, furniture), source order within a kind
    // (`test/resolve-order-byte-identity.test.ts` pins it). So the door's comes before the
    // furniture's although it is written after, and the four lines written in reverse give the
    // same order. Sorting these alone by offset would set them apart from the other resolve-time
    // diagnostics they are emitted among.
    const order = ["250", "2750x3000", "(20550, 0)", "D x D"];
    expect(written(lines)).toEqual(order);
    expect(written([...lines].reverse())).toEqual(order);
  });

  it("quotes the written value faithfully: 2749.9999 is not printed as 2750", () => {
    const src = plan("  grid 100\n  room id=r at (0,0) size 2749.9999x3000");
    expect(messages(src, "W_GRID_SNAPPED")).toEqual([
      'Room "r" size 2749.9999 x 3000 was snapped to 2700 x 3000 by `grid 100`',
    ]);
  });

  it("ranks last in validate's next (tier info): below every lint finding, and next only when alone", async () => {
    type Out = { diagnostics: { code: string }[]; next: { tier: string; code: string } | null };
    const run = async (src: string): Promise<Out> =>
      JSON.parse((await runArch(["validate", "-", "--json"], { input: src })).stdout) as Out;
    // A room with no door or window raises lint findings: the first is next, not the snap.
    const busy = await run(plan('  grid 100\n  room id=r at (0,0) size 2750x3000 label "Living"'));
    const lintCodes = busy.diagnostics.map((d) => d.code).filter((c) => c !== "W_GRID_SNAPPED");
    expect(busy.diagnostics[0]!.code).toBe("W_GRID_SNAPPED");
    expect(lintCodes.length).toBeGreaterThan(0);
    expect(busy.next!.code).not.toBe("W_GRID_SNAPPED");
    expect(busy.next!.tier).not.toBe("info");
    // Alone, it is next, in the info tier.
    const { nextDiagnostic } = await import("../src/next.js");
    const d = compile(plan("  grid 100\n  room id=r at (0,0) size 2750x3000"), { noCache: true }).diagnostics;
    expect(nextDiagnostic({ diagnostics: d, lint: [] })).toMatchObject({ tier: "info", code: "W_GRID_SNAPPED" });
  });

  it("is quiet when every value is on the grid, and with no grid at all", () => {
    const onGrid = read("test/silent-accepts/grid-snapped.arch")
      .replace(/2750x3000/g, "2800x3000")
      .replace("exterior 250", "exterior 300")
      .replace("size 450x450", "size 500x500")
      .replace("at (1250,0)", "at (1300,0)");
    expect(raised(onGrid)).toEqual([]);
    expect(raised(read("test/silent-accepts/grid-snapped.arch").replace("  grid 100\n", ""))).toEqual([]);
  });

  it("changes nothing that is drawn: the snapped plan draws as its on-grid twin", () => {
    const snapped = read("test/silent-accepts/grid-snapped.arch");
    const twin = snapped
      .replace(/2750x3000/g, "2800x3000")
      .replace("exterior 250", "exterior 300")
      .replace("size 450x450", "size 500x500")
      .replace("at (1250,0)", "at (1300,0)");
    expect(compile(snapped, { noCache: true }).svg).toBe(compile(twin, { noCache: true }).svg);
  });
});

suite("W_SET_VALUE_WORD (PS0.16)", () => {
  it("names the key, or the word its key does not read", () => {
    expect(messages(read("test/silent-accepts/set-value-word.arch"), "W_SET_VALUE_WORD")).toEqual([
      "`set door` does not read `width`, so it does nothing",
      "`set door` does not read `swing: inward`, so it does nothing",
    ]);
  });

  it("is quiet on the words a door reads, bare or quoted", () => {
    expect(raised(plan("  set door(hinge: right, swing: out)"))).toEqual([]);
    expect(raised(plan('  set door(hinge: "right", swing: "out")'))).toEqual([]);
  });

  // RM9.555: an unread key warned only for a bare word; with any other value it did nothing silently.
  it.each([
    ["set furniture(rotate: 90)", "rotate"],
    ["set dim(offset: 900)", "offset"],
    ["set door(head: 2400)", "head"],
    ['set room(label: "X")', "label"],
    ["set door(width: 900 + 0)", "width"],
    ["set door(constructor: 1)", "constructor"],
    ["set door(swing: out, head: 2400)", "head"],
  ])("warns at a key the kind does not read, whatever its value: %s", (stmt, key) => {
    const src = plan(`  ${stmt}`);
    const found = compile(src, { noCache: true }).diagnostics.filter((d) => d.code === "W_SET_VALUE_WORD");
    expect(found).toHaveLength(1);
    expect(src.slice(found[0]!.span!.start, found[0]!.span!.end)).toBe(key);
    expect(found[0]!.hints).toEqual([
      "Built-in elements read only `set door(hinge: left|right)` and `set door(swing: in|out)`; write any other value on each element.",
    ]);
  });

  it("one warning per unread key, and dropping the keys ends them", () => {
    expect(raised(plan("  set door(head: 2400, swing: out, width: 900)"))).toHaveLength(2);
    expect(raised(plan("  set door(swing: out)"))).toEqual([]);
  });

  // RM1.4 review round 2 (S1): every built-in declares `setWords`, `{}` when its resolver reads no
  // bare word from `ctx.defaults` (only the door's reads any), so these are reported again.
  it.each([
    "set window(width: W)",
    "set opening(width: W)",
    "set wall(material: brick)",
    "set window(kind: casement)",
    "set furniture(colour: red)",
  ])("warns on a built-in kind that reads no bare word: %s", (stmt) => {
    expect(raised(plan(`  ${stmt}`))).toEqual(["W_SET_VALUE_WORD"]);
  });

  it("a word the door reads is quiet and changes the drawing; a word the window does not read warns and changes nothing", () => {
    const body = [
      "  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }",
      '  room id=r at (0,0) size 6000x4000 label "Living" uses living',
      "  door at (1000,4000) width 900 wall w",
      "  window at (3000,0) width 1500 wall w",
    ].join("\n");
    const svg = (src: string): string => compile(src, { noCache: true }).svg;
    const reads = plan(`  set door(hinge: right)\n${body}`);
    const unread = plan(`  set window(kind: fixed)\n${body}`);
    expect(raised(reads)).toEqual([]);
    expect(svg(reads)).not.toBe(svg(plan(body)));
    expect(raised(unread)).toEqual(["W_SET_VALUE_WORD"]);
    expect(svg(unread)).toBe(svg(plan(body)));
  });

  it("every built-in element declares setWords (only a plugin kind is exempt)", () => {
    expect(BUILTIN_DEFS.filter((d) => d.setWords === undefined).map((d) => d.kind)).toEqual([]);
  });

  it("names the word a key reads when the written one is it in another case (hinge: Left)", () => {
    const d = compile(plan("  set door(hinge: Left)"), { noCache: true }).diagnostics.find(
      (x) => x.code === "W_SET_VALUE_WORD",
    )!;
    expect(d.hints![0]).toBe("Write `set door(hinge: left)`: words match exactly.");
  });

  it.each([
    ['set door(swing: "inward")', '"inward"', "swing: inward"],
    ["set door(hinge: 1)", "1", "hinge: 1"],
    ['set door(hinge: "Left")', '"Left"', "hinge: Left"],
  ])("warns at a literal the key does not read, quoted or a number: %s", (stmt, at, named) => {
    const src = plan(`  ${stmt}`);
    const found = compile(src, { noCache: true }).diagnostics.filter((d) => d.code === "W_SET_VALUE_WORD");
    expect(found.map((d) => d.message)).toEqual([`\`set door\` does not read \`${named}\`, so it does nothing`]);
    expect(src.slice(found[0]!.span!.start, found[0]!.span!.end)).toBe(at);
  });

  it("is quiet on a value worked out at expansion", () => {
    expect(raised(plan('  let S = "out"\n  set door(swing: "{S}")'))).toEqual([]);
  });

  it("of a plugin kind that declares its words, judges only a bare word: it may read any key as a value", () => {
    const marker: ElementDef = {
      kind: "marker",
      keyword: "marker",
      setWords: { species: ["oak"] },
      parse: () => ({ kind: "marker", id: "", line: 1 }) as never,
      idPrefix: () => "marker",
      resolve: (_node, ctx) => ({ kind: "marker", id: ctx.id }) as never,
      bounds: () => [],
      render: () => [],
    };
    const at = (stmt: string): string[] => raised(plan(`  ${stmt}`), { plugins: [marker] });
    for (const quiet of ["species: oak", "girth: 900", 'species: "elm"', "girth: 900 + 1"])
      expect(at(`set marker(${quiet})`)).toEqual([]);
    for (const loud of ["species: elm", "girth: wide"]) expect(at(`set marker(${loud})`)).toEqual(["W_SET_VALUE_WORD"]);
  });

  it("is quiet on a plugin kind that declares no setWords, whatever word it reads (RM1.4 review M1)", () => {
    let seen: unknown;
    type At = Parameters<ResolveCtx["evalPt"]>[0];
    const marker: ElementDef = {
      kind: "marker",
      keyword: "marker",
      parse(ctx: ParseCtx) {
        const kw = ctx.eatKeyword("marker");
        const at = ctx.parsePoint();
        return { kind: "marker", id: "", at, line: kw.line } as never;
      },
      idPrefix: () => "marker",
      resolve(node, ctx: ResolveCtx) {
        seen = ctx.defaults?.get("species");
        const at = ctx.evalPt((node as unknown as { at: At }).at);
        return { kind: "marker", id: ctx.id, at } as never;
      },
      bounds: (r) => {
        const { at } = r as unknown as { at: { x: number; y: number } };
        return [at, at];
      },
      render: () => [],
    };
    const r = compile(plan("  set marker(species: oak)\n  marker (100,100)"), { plugins: [marker], noCache: true });
    expect(r.errors).toEqual([]);
    expect(r.diagnostics.map((d) => d.code)).not.toContain("W_SET_VALUE_WORD");
    expect(seen).toEqual({ t: "str", v: "oak" });
  });
});

suite("W_UNKNOWN_FURNITURE (U.3)", () => {
  it("names the nearest catalogued kind, and stays quiet on a labelled custom piece", () => {
    expect(messages(read("test/silent-accepts/unknown-furniture.arch"), "W_UNKNOWN_FURNITURE")).toEqual([
      'Furniture "grand_pianno_1" is a "grand_pianno", which is not a catalogued kind, so it draws as a blank rectangle — did you mean "grand_piano"?',
      'Furniture "WC_2" is a "WC", which is not a catalogued kind, so it draws as a blank rectangle — did you mean "wc"?',
    ]);
  });

  it("is quiet on a catalogued word and on a word near no kind", () => {
    expect(raised(plan("  furniture grand_piano at (0,0) size 1500x1500"))).toEqual([]);
    expect(raised(plan("  furniture zzqqxxkk at (0,0) size 1500x1500"))).toEqual([]);
  });

  /** The kind a lone unlabelled piece of `word` is said to mean, or null when nothing is raised. */
  const meant = (word: string): string | null => {
    const d = compile(plan(`  furniture ${word} at (0,0) size 600x600`), { noCache: true }).diagnostics.find(
      (x) => x.code === "W_UNKNOWN_FURNITURE",
    );
    return d ? /did you mean "([^"]+)"/.exec(d.message)![1]! : null;
  };

  it("a slip is still named: a dropped, doubled or added letter, or another case", () => {
    expect(meant("grand_pianno")).toBe("grand_piano");
    expect(meant("WC")).toBe("wc");
    expect(meant("bath_tub")).toBe("bathtub");
    expect(meant("tables")).toBe("table");
  });

  // RM1.4 review M2: each is an ordinary word one or two letters from a kind (`cart`/`car`,
  // `rack`/`rock`, `ladder`/`larder`, `stand`/`island`), so the limit is relative to its length:
  // a word of four letters or fewer is reported only as a kind in another case.
  it.each([
    "fan",
    "harp",
    "bar",
    "cart",
    "box",
    "mat",
    "vat",
    "safe",
    "tank",
    "cask",
    "drum",
    "rack",
    "bust",
    "urn",
    "kiln",
    "stand",
    "ladder",
  ])("an ordinary word is not a slip: %s", (word) => {
    expect(meant(word)).toBeNull();
  });

  it("`arch lint --strict` fails on it as it does on W_ALIAS_MATCH (a lint rule)", async () => {
    const run = async (src: string): Promise<{ codes: string[]; status: number | null }> => {
      const r = await runArch(["lint", "-", "--strict", "--json"], { input: src });
      const codes = (JSON.parse(r.stdout) as { diagnostics: { code: string }[] }).diagnostics.map((d) => d.code);
      return { codes, status: r.status };
    };
    const shipped = read("examples/studio.arch");
    expect(await run(shipped)).toEqual({ codes: ["W_SCALE_WITHOUT_PAPER"], status: EXIT.USER });
    // Drop the scale in the test input so each one-word edit accounts for the strict exit on its own.
    const studio = shipped.replace("  scale 1:50", "");
    const alias = studio.replace('label "Bath"             uses bath', 'label "Powder"                     ');
    const piece = studio.replace("furniture fridge       at", "furniture fridges      at");
    expect(alias).not.toBe(studio);
    expect(piece).not.toBe(studio);
    expect(await run(studio)).toEqual({ codes: [], status: EXIT.OK });
    expect(await run(alias)).toEqual({ codes: ["W_ALIAS_MATCH"], status: EXIT.USER });
    expect(await run(piece)).toEqual({ codes: ["W_UNKNOWN_FURNITURE"], status: EXIT.USER });
  });
});

suite("W_UNKNOWN_THEME (RM1.4b)", () => {
  const src = read("test/silent-accepts/unknown-theme.arch");

  it("hints at the nearest known name, read from THEMES", () => {
    const d = compile(src, { noCache: true }).diagnostics.find((x) => x.code === "W_UNKNOWN_THEME")!;
    expect(d.message).toBe(
      'Unknown theme "Rendered": it selects nothing, so the plan is drawn in the default theme — did you mean "rendered"?',
    );
    expect(src.slice(d.span!.start, d.span!.end)).toBe("Rendered");
  });

  it("does not draw the mis-cased name as the known theme", () => {
    const plain = src.replace("  theme Rendered\n", "");
    const known = src.replace("theme Rendered", "theme rendered");
    expect(compile(src, { noCache: true }).svg).toBe(compile(plain, { noCache: true }).svg);
    expect(compile(src, { noCache: true }).svg).not.toBe(compile(known, { noCache: true }).svg);
    expect(raised(known)).toEqual([]);
  });

  it("the CLI's validate, lint and compile report it against THEMES, so validate --strict fails", async () => {
    const file = "test/silent-accepts/unknown-theme.arch";
    const codes = (stdout: string): string[] =>
      (JSON.parse(stdout) as { diagnostics: { code: string }[] }).diagnostics.map((d) => d.code);
    const v = await runArch(["validate", file, "--strict", "--json"]);
    expect(v.status).toBe(EXIT.USER);
    expect(codes(v.stdout)).toContain("W_UNKNOWN_THEME");
    const l = await runArch(["lint", file, "--json"]);
    expect(codes(l.stdout)[0]).toBe("W_UNKNOWN_THEME");
    const c = await runArch(["compile", file, "--json"]);
    expect(codes(c.stdout)).toEqual(["W_UNKNOWN_THEME"]);
    // A built-in name: nothing new on any of the three.
    const known = await runArch(["validate", "-", "--json"], {
      input: src.replace("theme Rendered", "theme rendered"),
    });
    expect(codes(known.stdout)).not.toContain("W_UNKNOWN_THEME");
  });

  it("the library's describe() and lint() do not raise it (a host may register the name at compile)", () => {
    expect(describePlan(src).diagnostics.map((d) => d.code)).not.toContain("W_UNKNOWN_THEME");
    expect(lint(src).map((d) => d.code)).not.toContain("W_UNKNOWN_THEME");
  });

  it("is quiet on a theme the call registers", () => {
    const own = src.replace("theme Rendered", "theme brand");
    expect(raised(own)).toEqual(["W_UNKNOWN_THEME"]);
    expect(raised(own, { themes: [{ kind: "theme", name: "brand", theme: { bg: "#ffffff" } }] })).toEqual([]);
  });
});

suite("W_AREA_AS_LENGTH (AF10 step 2, first slice)", () => {
  it("names the square, the binding it squares and the length it was read as; the hint names the element", () => {
    const src = read("test/silent-accepts/area-as-length.arch");
    const ds = compile(src, { noCache: true }).diagnostics.filter((d) => d.code === "W_AREA_AS_LENGTH");
    const wall =
      "`A` is `W` times itself, an area if `W` is a length, but a wall's point reads it as a length of 16000000 mm";
    expect(ds.map((d) => d.message)).toEqual([
      wall,
      wall,
      "`A` is `W` times itself, an area if `W` is a length, but a room's size reads it as a length of 16000000 mm",
    ]);
    const wallHint = 'Wall "shell": write the length itself (`W`). Lengths are millimetres and are never converted.';
    expect(ds.map((d) => d.hints)).toEqual([
      [wallHint],
      [wallHint],
      [
        'Room "main": write the length itself (`W`), or, for a room of that area, `size W x W`. Lengths are millimetres and are never converted.',
      ],
    ]);
    // Each points at the name as written, not at the statement.
    expect(ds.map((d) => src.slice(d.span!.start, d.span!.end))).toEqual(["A", "A", "A"]);
  });

  it("its clean twin raises none of the new codes and no error", () => {
    const clean = read("test/silent-accepts/area-as-length.clean.arch");
    expect(raised(clean)).toEqual([]);
    expect(compile(clean, { noCache: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("fires on the square however it reaches the length, and on every length clause it reads", () => {
    const at = (body: string): string[] =>
      raised(plan(["  let W = 4m", "  let A = W*W", "  let B = A", body].join("\n")));
    expect(at("  room at (0,0) size W*W x 3000")).toEqual(["W_AREA_AS_LENGTH"]);
    expect(at("  room at (0,0) size B x B")).toEqual(["W_AREA_AS_LENGTH", "W_AREA_AS_LENGTH"]);
    expect(at("  wall exterior thickness A { (0,0) (4000,0) }")).toEqual(["W_AREA_AS_LENGTH"]);
    expect(at("  walls from rooms exterior A partition 100\n  room at (0,0) size 4000x3000")).toEqual([
      "W_AREA_AS_LENGTH",
    ]);
    const host = "  wall id=w exterior thickness 200 { (0,0) (20000000,0) }";
    for (const kind of ["door", "window", "opening"]) {
      const src = plan(["  let W = 4m", host, `  ${kind} at (10000000,0) width W*W wall w`].join("\n"));
      expect(raised(src), kind).toEqual(["W_AREA_AS_LENGTH"]);
    }
    // A parameter bound to a square is a square.
    expect(at("  component c(s) { room at (0,0) size s x 3000 }\n  c(A)")).toEqual(["W_AREA_AS_LENGTH"]);
  });

  it("reads no threshold, and is quiet once arithmetic or a call makes a new value", () => {
    // Bare numbers: nothing is proven of `W` and `D`, so only the square of a name is a signal
    // (a `W` written with a unit is the dimension check's, in its own suite below).
    const at = (body: string): string[] =>
      raised(plan(["  let W = 4000", "  let D = 3000", "  let A = W*W", body].join("\n")));
    // A small square is still a square: no size is read.
    expect(raised(plan("  let k = 40\n  room at (0,0) size k*k x 3000"))).toEqual(["W_AREA_AS_LENGTH"]);
    expect(at("  room at (0,0) size A / W x 3000")).toEqual([]);
    expect(at("  room at (0,0) size sqrt(W*W + D*D) x 3000")).toEqual([]);
    expect(at("  room at (0,0) size W*D x 3000")).toEqual([]);
    expect(at("  room at (0,0) size A + 0 x 3000")).toEqual([]);
    expect(at("  room at (0,0) size W x W")).toEqual([]);
    // A square of 0 has no size to mislead, and a zero size is its element's own error.
    const zero = compile(plan("  let Z = 0\n  room at (0,0) size Z*Z x 3000"), { noCache: true }).diagnostics;
    expect(zero.map((d) => d.code)).toContain("E_ROOM_SIZE");
    expect(zero.map((d) => d.code)).not.toContain("W_AREA_AS_LENGTH");
  });

  it("never names a binding that means something else where the length reads it", () => {
    // A bare `W`: the square of a name is the only signal, and it names a binding or stays quiet.
    const at = (body: string): string[] => raised(plan(["  let W = 4000", "  let sq(x) = x*x", body].join("\n")));
    // A function's parameter: `x` is unbound (or another value) at the call site, so nothing is named.
    expect(at("  room at (0,0) size sq(W) x 3000")).toEqual([]);
    expect(at("  let S = sq(W)\n  room at (0,0) size S x 3000")).toEqual([]);
    expect(at("  let x = 5000\n  let S = sq(W)\n  room at (0,0) size S x 3000")).toEqual([]);
    // ...but where the parameter's name IS the binding it squared, the name is true and it is reported.
    const same = plan("  let x = 4m\n  let sq(x) = x*x\n  let S = sq(x)\n  room at (0,0) size S x 3000");
    expect(messages(same, "W_AREA_AS_LENGTH")).toEqual([
      "`S` is `x` times itself, an area if `x` is a length, but a room's size reads it as a length of 16000000 mm",
    ]);
    // The hint names `x` too, and its square room parses (`size x x x` is 4000 x 4000).
    const hints = compile(same, { noCache: true }).diagnostics.filter((d) => d.code === "W_AREA_AS_LENGTH");
    expect(hints.map((d) => d.hints)).toEqual([
      [
        'Room "room_1": write the length itself (`x`), or, for a room of that area, `size x x x`. Lengths are millimetres and are never converted.',
      ],
    ]);
    // A component parameter `W` shadows the outer `W` that `A` squared: not named, not reported.
    const shadow = "  let A = W*W\n  component c(W) { room at (0,0) size A x 3000 }";
    expect(at(`${shadow}\n  c(5000)`)).toEqual([]);
    // Passed the outer `W` itself, the parameter is the same binding, and the name is true.
    expect(at(`${shadow}\n  c(W)`)).toEqual(["W_AREA_AS_LENGTH"]);
    // A nested `let` of the name, or a reassignment after the square, makes `W` another value.
    expect(at("  let A = W*W\n  if true {\n    let W = 3000\n    room at (0,0) size A x W\n  }")).toEqual([]);
    expect(at("  let A = W*W\n  W = 3000\n  room at (0,0) size A x 3000")).toEqual([]);
  });

  suite("through an import (the module fallback)", () => {
    // The fixtures' folder, named by a fixture's path (the opaque-literal guard reads this file).
    const world = worldFor(dirname(join(REPO_ROOT, "test/silent-accepts/area-as-length.arch")));
    const viaImport = (body: string): string[] => raised(plan(body), { world });
    it("a module `let A = W*W` read in a component body, nothing shadowing `W`, is reported (P2c)", () => {
      expect(viaImport('  import "area-as-length-mod2.arch": e\n  e(0)')).toEqual(["W_AREA_AS_LENGTH"]);
    });
    it("a component parameter `W` shadowing the module's `W` is the name compared: quiet (P2a)", () => {
      expect(viaImport('  import "area-as-length-mod2.arch": c\n  c(3000)')).toEqual([]);
    });
    it("a root `let W` shadowing the module's `W` is the name compared: quiet (P2b)", () => {
      expect(viaImport('  let W = 9000\n  import "area-as-length-mod2.arch": e\n  e(0)')).toEqual([]);
    });
    it("`size W*W` in an imported body, `W` the module's, is reported (P1b)", () => {
      expect(viaImport('  import "area-as-length-mod1.arch": d\n  d(0,0)')).toEqual(["W_AREA_AS_LENGTH"]);
    });
    it("a body `let A = W*W` from the module's `W` is reported (P1a, SR.27: the carve-out is closed)", () => {
      // `W` is read from the module by a peek that runs nothing (`EnvFallback.peek`, `src/expr.ts`).
      expect(viaImport('  import "area-as-length-mod1.arch": c\n  c(0,0)')).toEqual(["W_AREA_AS_LENGTH"]);
      // The same body over a bare module `W` (nothing proven of it): the square of the name alone.
      const bare = makeVirtualWorld({
        "m.arch":
          'plan "m" {\n  units mm\n  let W = 40\n  component c(x) {\n    let A = W*W\n    room at (x, 0) size A x 3000\n  }\n}\n',
      });
      const src = plan('  import "m.arch": c\n  c(0)');
      expect(raised(src, { world: bare })).toEqual(["W_AREA_AS_LENGTH"]);
      expect(messages2(src, bare)).toEqual([
        "`A` is `W` times itself, an area if `W` is a length, but a room's size reads it as a length of 1600 mm",
      ]);
    });
    it("the peek never runs a module nobody read: a failing module `let` stays unreported", () => {
      // `S` is `sq`'s parameter `W` squared; the body binds no `W`, and reads none from the module, whose
      // `let Z = 1 / 0` would report `E_DIV_ZERO` the moment anything looked a name up in it.
      const world = makeVirtualWorld({
        "m.arch":
          'plan "m" {\n  units mm\n  let Z = 1 / 0\n  let W = 40\n  component c(k) {\n    let sq(W) = W*W\n    let S = sq(k)\n    room at (0, 0) size S x 3000\n  }\n}\n',
      });
      const out = compile(plan('  import "m.arch": c\n  c(50)'), { noCache: true, world });
      expect(out.diagnostics.map((d) => d.code)).toEqual([]);
    });
  });

  it("an unknown name is its own error, with no square reported beside it", () => {
    const codes = compile(plan("  room at (0,0) size Q*Q x 3000"), { noCache: true }).diagnostics.map((d) => d.code);
    expect(codes).not.toContain("W_AREA_AS_LENGTH");
    expect(codes).toContain("E_UNKNOWN_REF");
  });

  it("costs no step: a plan that squares a name and raises no warning spends the steps it did before", () => {
    // Each count is `evaluationSteps` of the plan **measured against `src/` at `490f2e36`** (`main`
    // before the warning), that tree extracted and handed this same body; the branch measures the same.
    const STEPS: [plan: string, steps: number][] = [
      [
        "  let W = 4000\n  let D = 3000\n  for i in 0..3 {\n    for j in 0..4 {\n      let d = sqrt(W*W + D*D)\n    }\n  }\n  room id=a at (0,0) size W x D",
        397,
      ],
      // Bare `W` (was `4m`: a `W` with a unit is now proven a length, and these would report).
      ["  let W = 4000\n  let sq(x) = x*x\n  let S = sq(W)\n  room id=a at (0,0) size S x 3000", 69],
      ["  let W = 4000\n  let A = W*W\n  component c(W) {\n    room at (0,0) size A x 3000\n  }\n  c(5000)", 56],
    ];
    for (const [body, steps] of STEPS) {
      const src = `plan "P" {\n  units mm\n${body}\n}\n`;
      expect(raised(src), body).toEqual([]);
      expect(stepsOf(src), body).toBe(steps);
    }
  });
});

suite("the dimension check (AF10 step 2): only what is proven", () => {
  const head = ["  let W = 4m", "  let D = 3m", "  let A = W * D"];
  const at = (body: string): string[] => raised(plan([...head, body].join("\n")));
  const said = (body: string): string[] => {
    const src = plan([...head, body].join("\n"));
    return compile(src, { noCache: true })
      .diagnostics.filter((d) => NEW_CODES.includes(d.code ?? ""))
      .map((d) => d.message);
  };

  it("names the dimension, the slot and the value; the fixture's spans are the expressions", () => {
    const src = DIMENSION_MISMATCH;
    const out = compile(src, { noCache: true });
    // Only as a warning, and the plan still draws.
    expect(out.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(out.svg.startsWith("<svg")).toBe(true);
    expect(raised(src)).toEqual(["W_DIMENSION_MISMATCH", "W_DIMENSION_MISMATCH", "W_DIMENSION_MISMATCH"]);
    const ds = out.diagnostics.filter((d) => d.code === "W_DIMENSION_MISMATCH");
    expect(ds.map((d) => d.message)).toEqual([
      "`W + ratio` is a sum or difference of two dimensions, but a wall's point reads it as a length of 4001.333 mm",
      "This value is a sum or difference of two dimensions, but a wall's point reads it as a length of 12004000 mm",
      "`ratio` is a ratio (a plain number), but a room's size reads it as a length of 1.333 mm",
    ]);
    expect(ds.map((d) => src.slice(d.span!.start, d.span!.end))).toEqual(["W + ratio", "W + W*D", "ratio"]);
    expect(ds.map((d) => d.severity)).toEqual(["warning", "warning", "warning"]);
    const clean = DIMENSION_MISMATCH_CLEAN;
    expect(raised(clean)).toEqual([]);
    expect(compile(clean, { noCache: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("two lengths multiplied are an area, a third a volume, whatever their names", () => {
    expect(said("  room at (0,0) size W*D x 3000")).toEqual([
      "`W * D` is an area (a length times a length), but a room's size reads it as a length of 12000000 mm",
    ]);
    expect(said("  room at (0,0) size A x 3000")).toEqual([
      "`A` is an area (a length times a length), but a room's size reads it as a length of 12000000 mm",
    ]);
    expect(said("  room at (0,0) size 4m * 3m * 1mm x 3000")).toEqual([
      "This value is a volume, but a room's size reads it as a length of 12000000 mm",
    ]);
    // An area stays one through a sum with a bare number, a negation, `min`/`max`, `abs`, a rounding.
    for (const e of ["A + 0", "A - 500", "0 - A", "max(A, 100)", "abs(A)", "round(A)", "A % 7000000"]) {
      expect(at(`  wall exterior thickness 200 { (0,0) (${e},0) }`), e).toEqual(["W_AREA_AS_LENGTH"]);
    }
    // A unit on the literal is the proof, in any unit the lexer folds.
    for (const lit of ["400cm", "4000mm", "12ft", "150in", "13ft1in"]) {
      expect(raised(plan(`  let W = ${lit}\n  let D = 3m\n  room at (0,0) size W*D x 3000`)), lit).toEqual([
        "W_AREA_AS_LENGTH",
      ]);
    }
  });

  it("follows the value through a let, a function, a component parameter, a loop, an array and an import", () => {
    expect(at("  let B = A\n  let C = B\n  room at (0,0) size C x 3000")).toEqual(["W_AREA_AS_LENGTH"]);
    expect(at("  let area(a, b) = a * b\n  room at (0,0) size area(W, D) x 3000")).toEqual(["W_AREA_AS_LENGTH"]);
    expect(at("  component c(s) { room at (0,0) size s x 3000 }\n  c(A)")).toEqual(["W_AREA_AS_LENGTH"]);
    // The parameter proves what its argument does: the same component is quiet for a length and for a bare number.
    expect(at("  component c(s) { room at (0,0) size s x 3000 }\n  c(W)\n  c(5000)")).toEqual([]);
    expect(at("  for s in [W, A, 3000] { room at (0, s) size s x 3000 }")).toEqual([
      "W_AREA_AS_LENGTH",
      "W_AREA_AS_LENGTH",
    ]);
    expect(at("  let xs = [W, A]\n  room at (0,0) size xs[1] x xs[0]")).toEqual(["W_AREA_AS_LENGTH"]);
    expect(at("  let s = if W > D { A } else { D }\n  room at (0,0) size s x 3000")).toEqual(["W_AREA_AS_LENGTH"]);
    const world = makeVirtualWorld({
      "m.arch":
        'plan "m" {\n  units mm\n  let W = 4m\n  let D = 3m\n  let A = W * D\n  component c(x) {\n    room at (x, 0) size A x D\n  }\n  component e(s) {\n    room at (0, 0) size s x D\n  }\n}\n',
    });
    expect(raised(plan('  import "m.arch": c\n  c(0)'), { world })).toEqual(["W_AREA_AS_LENGTH"]);
    // The importer's own area, handed to the module's parameter.
    expect(raised(plan('  let P = 2m * 2m\n  import "m.arch": e\n  e(P)\n  e(2m)'), { world })).toEqual([
      "W_AREA_AS_LENGTH",
    ]);
  });

  it("is quiet for a length however it is made, and for everything a bare number touches", () => {
    for (const e of [
      "W",
      "W + 200",
      "W - D",
      "-W + 2 * W",
      "A / W",
      "A / D + 100",
      "sqrt(A)",
      "sqrt(W*W + D*D)",
      "min(W, D)",
      "max(W, 3000)",
      "abs(W - D)",
      "round(W)",
      "W % D + D",
      // A bare number proves nothing: it may be a length, a count or an area.
      "W * 3000",
      "W * 2",
      "W / 2",
      "A / 2",
      "A * 0.001",
      "(W / 2) * (D / 2)",
      "W * D / 1000000",
      "12000000",
    ]) {
      expect(at(`  room at (0,0) size ${e} x 3000`), e).toEqual([]);
    }
    // A plan that writes no unit proves nothing at all (a name times itself is the other signal).
    const bare = "  let W = 4000\n  let D = 3000\n  let A = W * D\n  let n = W / D";
    expect(raised(plan(`${bare}\n  room at (A, n) size A x n * 1000`))).toEqual([]);
  });

  it("what counts may be millimetres: never proof against a length, in a sum, a product or a quotient", () => {
    expect(at("  for i in 0..3 { room at (i, i * W) size W + i x D }")).toEqual([]);
    expect(at("  for i in 1..3 { room at (0, i * 5000) size 100 + i x len([1, 2]) * D }")).toEqual([]);
    // `x` millimetres in a product or a quotient: a length times a ratio, a snap to a module.
    expect(at("  for x in 1..3 { room at (x * W / D, x * 5000) size floor(x / 600mm + 1) * 600mm x D }")).toEqual([]);
    expect(raised(plan("  for i in 1..4 { column at (i / len([1,2]) + 1000 * i, 0) size 300x300 }"))).toEqual([]);
    // A loop over a length steps by the millimetre: ranges have no step, so this is how it is written.
    expect(at("  for x in 0..W { if x % 2000 == 1 { room at (x, 0) size 1000 x D } }")).toEqual([]);
    // A parabola: `i` is proven to count, so `i*i` is no "area if `i` is a length".
    expect(raised(plan("  for i in 1..4 { column at (i * 600, i * i) size 300x300 }"))).toEqual([]);
    // But a count times an area is an area or a volume, never a length.
    expect(said("  for i in 1..2 { room at (0, i * 5000) size i * W * D x D }")).toEqual([
      "This value is an area or a volume, but a room's size reads it as a length of 12000000 mm",
    ]);
  });

  it("a ratio, a number per length and a mixed sum are reported in a length slot", () => {
    expect(said("  room at (0,0) size W / D x 3000")).toEqual([
      "`W / D` is a ratio (a plain number), but a room's size reads it as a length of 1.333 mm",
    ]);
    expect(said("  room at (0,0) size 3000 x D / A * 1000000")).toEqual([]);
    expect(said("  let p = D / A\n  wall exterior thickness 200 { (0,0) (4000, p) }")).toEqual([
      "`p` is a number per length, but a wall's point reads it as a length of 0 mm",
    ]);
    expect(said("  room at (0,0) size W + A x 3000")).toEqual([
      "`W + A` is a sum or difference of two dimensions, but a room's size reads it as a length of 12004000 mm",
    ]);
  });

  it("reads every length slot: sizes, a radius, a thickness, a width, and the coordinates of any element", () => {
    expect(at("  room circle at (5000,5000) radius A")).toEqual(["W_AREA_AS_LENGTH"]);
    expect(said("  room at (A, 0) size W x D")).toEqual([
      "`A` is an area (a length times a length), but a coordinate of a `room` reads it as a length of 12000000 mm",
    ]);
    expect(at("  room id=r at (0,0) size W x D\n  column at (W, W / D) size 300x300")).toEqual([
      "W_DIMENSION_MISMATCH",
    ]);
    expect(at("  wall exterior thickness A { (0,0) (4000,0) }")).toEqual(["W_AREA_AS_LENGTH"]);
    expect(at("  walls from rooms exterior A partition 100\n  room at (0,0) size 4000x3000")).toEqual([
      "W_AREA_AS_LENGTH",
    ]);
    const host = "  wall id=w exterior thickness 200 { (0,0) (30000000,0) }";
    for (const kind of ["door", "window", "opening"]) {
      expect(at(`${host}\n  ${kind} at (15000000,0) width A wall w`), kind).toEqual(["W_AREA_AS_LENGTH"]);
    }
    // At a coordinate a name times itself is reported only when the product is PROVEN an area.
    // Of a bare number nothing is said (first review: `main` reads no coordinate, and a
    // coordinate is as often a plain function of a counter as a length); a size still says it.
    expect(raised(plan("  let k = 40\n  room at (k*k, 0) size 4000x3000"))).toEqual([]);
    expect(raised(plan("  let k = 40\n  room at (0, 0) size k*k x 3000"))).toEqual(["W_AREA_AS_LENGTH"]);
    expect(said("  room at (W*W / 1000, 0) size W x D")).toEqual([]);
    expect(said("  column at (W*W, 0) size 300x300")).toEqual([
      "`W * W` is an area (a length times a length), but a coordinate of a `column` reads it as a length of 16000000 mm",
    ]);
    // A ratio times itself is the ratio's own report, not "an area if `r` is a length".
    expect(said("  let r = W / D\n  room at (0,0) size r*r x 3000")).toEqual([
      "`r * r` is a ratio (a plain number), but a room's size reads it as a length of 1.778 mm",
    ]);
    // A name multiplied three times is named only by proof: of a bare `k` nothing is said (a size
    // reads the square signal as `main` does, and `main` names `k*k` alone); of a length, a volume.
    expect(raised(plan("  let k = 30\n  let c = k*k*k\n  room at (0,0) size k*k*k x c"))).toEqual([]);
    expect(said("  let e = 30mm\n  let c = e*e*e\n  room at (0,0) size c x D")).toEqual([
      "`c` is a volume, but a room's size reads it as a length of 27000 mm",
    ]);
  });

  it("a counter squared at a coordinate is a sound plan: nothing is reported (first review)", () => {
    // Three plans `main` draws without a word, each a parabola of columns.
    for (const body of [
      "  for i in 0..4 { let t = i + 1  column at (t*600, t*t) size 300x300 }",
      "  for i in 0..4 { let t = i / 2  column at (t*600, t*t) size 300x300 }",
      "  for i in [1,2,3] { column at (i*600, i*i) size 300x300 }",
    ]) {
      const out = compile(plan(body), { noCache: true });
      expect(out.diagnostics, body).toEqual([]);
    }
    // A size reads the name-times-itself signal as `main` does, a loop's counter included.
    expect(raised(plan("  for i in 40..42 { room at (0, i * 9000) size i*i x 3000 }"))).toEqual([
      "W_AREA_AS_LENGTH",
      "W_AREA_AS_LENGTH",
    ]);
  });

  it("a message never grows with a name: a quoted name is cut to 40 characters, and says so", () => {
    const k = "k".repeat(20_000);
    const lengths = (body: string): number[] =>
      compile(plan(body), { noCache: true })
        .diagnostics.filter((d) => d.code === "W_AREA_AS_LENGTH" || d.code === "W_DIMENSION_MISMATCH")
        .map((d) => d.message.length + (d.hints ?? []).join("").length);
    const cases = [
      `  let ${k} = 40\n  let c = ${k}*${k}\n  for i in 0..3 { room at (0, i * 99000) size c x ${k}*${k} }`,
      `  let ${k} = 4m\n  room at (0,0) size ${k} * ${k} x ${k} / ${k}`,
      `  let ${k} = 4m\n  let ${k}2 = ${k} * ${k}\n  room at (0,0) size ${k}2 x 3000`,
    ];
    for (const body of cases) {
      const got = lengths(body);
      expect(got.length, body.slice(-60)).toBeGreaterThan(0);
      for (const n of got) expect(n).toBeLessThan(700);
    }
    const [first] = messages(plan(cases[0]!), "W_AREA_AS_LENGTH");
    const cut = `${"k".repeat(40)}…`;
    expect(first).toBe(
      `\`c\` is \`${cut}\` times itself, an area if \`${cut}\` is a length, but a room's size reads it as a length of 1600 mm (a name over 40 characters is cut at \`…\`)`,
    );
    // A name of 40 characters is quoted whole, with no note.
    const k40 = "k".repeat(40);
    expect(messages(plan(`  let ${k40} = 40\n  room at (0,0) size ${k40}*${k40} x 3000`), "W_AREA_AS_LENGTH")).toEqual([
      `\`${k40}*${k40}\` is \`${k40}\` times itself, an area if \`${k40}\` is a length, but a room's size reads it as a length of 1600 mm`,
    ]);
  });

  it("min and max join their proven arguments first, so the order written changes nothing", () => {
    const mixed =
      "This value is a sum or difference of two dimensions, but a room's size reads it as a length of 4000 mm";
    expect(said("  room at (0,0) size max(W / D, W, 100) x D")).toEqual([mixed]);
    expect(said("  room at (0,0) size max(W / D, 100, W) x D")).toEqual([mixed]);
    expect(said("  room at (0,0) size max(100, W / D, W) x D")).toEqual([mixed]);
    // The limit, stated: `+` and `-` are read two at a time, left to right, so a bare number
    // between a ratio and a length hides the ratio. Never a false report, only a missed one.
    expect(said("  room at (0,0) size W / D + W + 100 x D")).toHaveLength(1);
    expect(said("  room at (0,0) size W / D + 100 + W x D")).toEqual([]);
  });

  it("a glued size carries its units as the spaced one does (`4mx3m`)", () => {
    const bed = (size: string): string[] =>
      said(`  room id=r at (0,0) size 9000x9000\n  let s = 2m\n  room at (20000, 0) size ${size}`);
    expect(bed("4mx3m")).toEqual([]);
    const sides = (src: string) => (parse(plan(src)).plan!.body[0] as { size?: unknown }).size;
    expect(sides("  room at (0,0) size 4mx3m")).toEqual(sides("  room at (0,0) size 4m x 3m"));
    expect(sides("  room at (0,0) size 4mx3000")).toEqual({
      w: { t: "num", value: 4000, unit: true },
      h: { t: "num", value: 3000 },
    });
    expect(sides("  room at (0,0) size 12ft6x10ft")).toMatchObject({ w: { unit: true }, h: { unit: true } });
  });

  it("a length is no angle", () => {
    const bed = "  room id=r at (0,0) size 5000x5000\n  furniture bed at (500,500) size 1500x2000 in r rotate";
    expect(said(`${bed} W / D * 67.5`)).toEqual([]);
    expect(said(`${bed} 90mm`)).toEqual([
      "This value is a length, but a furniture `rotate` reads it as an angle of 90 degrees",
    ]);
    // A roof's pitch is an angle too; a ratio or a count is a plain number, and quiet.
    const roofed = (pitch: string): string[] =>
      said(
        `  wall id=main exterior thickness 200 { (0,0) (W,0) (W,D) (0,D) close }\n  roof overhang 400 wall main ridge x pitch ${pitch} eaves 2500`,
      );
    expect(roofed("W / D * 26")).toEqual([]);
    expect(roofed("35mm")).toEqual(["This value is a length, but a roof's `pitch` reads it as an angle of 35 degrees"]);
    // A room-edge datum is a length too: a product of two is an area (a wall reads datums; a room may not).
    const room = "  room id=a at (0,0) size 4000x3000\n";
    expect(raised(plan(`${room}  wall interior thickness 100 { (a.right, 0) (a.right * a.bottom, 3000) }`))).toEqual([
      "W_AREA_AS_LENGTH",
    ]);
    expect(
      raised(plan(`${room}  wall interior thickness 100 { (a.right, 0) (a.right + a.bottom / 2, a.bottom) }`)),
    ).toEqual([]);
  });

  it("following the hint ends the warning", () => {
    // Area: divide by a length, or take the square root.
    expect(at("  room at (0,0) size A x 3000")).toEqual(["W_AREA_AS_LENGTH"]);
    expect(at("  room at (0,0) size A / D x 3000")).toEqual([]);
    expect(at("  room at (0,0) size sqrt(A) x 3000")).toEqual([]);
    // Ratio: multiply by the length it scales.
    expect(at("  room at (0,0) size W / D * D x 3000")).toEqual([]);
  });

  it("a loop that keeps multiplying one name grows no message", () => {
    // `P = P*W` 2,000 times: the product carries no name, and nothing is written out.
    const src = plan("  let W = 1\n  let P = W*W\n  for i in 0..2000 { P = P*W }\n  room at (0,0) size P x 3000");
    const out = compile(src, { noCache: true });
    expect(out.diagnostics.filter((d) => d.code === "W_AREA_AS_LENGTH")).toEqual([]);
    expect(Math.max(0, ...out.diagnostics.map((d) => d.message.length))).toBeLessThan(400);
  });

  it("an opening that goes with an out-of-range wall takes its warning with it", () => {
    // The wall is out of range; the door on it is dropped silently, as its other reports are.
    const src = plan(
      "  let k = 30\n  wall id=w exterior thickness 200 { (0,0) (40000000,0) }\n  door at (450,0) width k*k wall w",
    );
    const codes = compile(src, { noCache: true }).diagnostics.map((d) => d.code);
    expect(codes).toContain("E_OUT_OF_RANGE");
    expect(codes).not.toContain("W_AREA_AS_LENGTH");
  });

  it("stays beside the range error that drops its statement (SR.27)", () => {
    const codes = compile(plan("  let W = 6000\n  room id=r at (0,0) size W*W x 3000"), {
      noCache: true,
    }).diagnostics.map((d) => d.code);
    expect(codes).toEqual(["W_AREA_AS_LENGTH", "E_OUT_OF_RANGE"]);
  });

  it("costs no step and changes no drawing: the unit on a literal moves nothing but the warning", () => {
    const head = ["  let W = 4000mm", "  let D = 3000mm", "  let A = W * D"];
    // The bare twin is as long as the plan with units, so every span in `describe()` and `lint()` agrees.
    const bareOf = (src: string): string => src.replace("4000mm", "4000  ").replace("3000mm", "3000  ");
    // Quiet: the plan with units spends the steps of its bare twin.
    const quiet = plan(
      [...head, "  for i in 0..3 { room id=r{i} at (i * (W + 200), 0) size W x sqrt(A) * 0.5 }"].join("\n"),
    );
    expect(raised(quiet)).toEqual([]);
    expect(stepsOf(quiet)).toBe(stepsOf(bareOf(quiet)));
    // Warned: the same drawing as its bare twin (which proves nothing and is quiet), one diagnostic dearer.
    const warned = plan([...head, "  room id=r at (0,0) size A - 11996000 x D"].join("\n"));
    expect(raised(warned)).toEqual(["W_AREA_AS_LENGTH"]);
    expect(raised(bareOf(warned))).toEqual([]);
    expect(compile(warned, { noCache: true }).svg).toBe(compile(bareOf(warned), { noCache: true }).svg);
    // `describe()` carries the compile diagnostics; everything else it says is the same.
    const facts = (src: string): string => JSON.stringify({ ...describePlan(src), diagnostics: [] });
    expect(describePlan(warned).diagnostics.map((d) => d.code)).toEqual(["W_AREA_AS_LENGTH"]);
    expect(facts(warned)).toBe(facts(bareOf(warned)));
    expect(JSON.stringify(lint(warned))).toBe(JSON.stringify(lint(bareOf(warned))));
    expect(stepsOf(warned) - stepsOf(bareOf(warned))).toBe(DIAGNOSTIC_STEPS);
  });
});

suite("U.4: a furniture label is data, carried by describe()", () => {
  it("a drawn symbol's label reaches describe().furniture[].label", () => {
    const d = describePlan(
      plan('  room id=r at (0,0) size 4000x3000\n  furniture bed at (500,500) size 1500x2000 label "Guest bed" in r'),
    );
    expect(d.furniture.map((f) => f.label)).toEqual(["Guest bed"]);
  });
});

/**
 * Measured at `b385685c` (see the header), every example. The five rows marked RM1.4 are the digests
 * of their sources as they were then; the sources now write the snapped values, and the rows hold.
 */
const BASELINE: [string, string][] = [
  ["examples/accessible.arch", "90db6dadceeb4c8ebda69435201a449aedb02e64e060f3a18b7c80b3b4cd9789"], // net room stamps and basis note (was 5f69fe78)
  ["examples/aquarium.arch", "8e8dd80882545c2d777c7dcbc00566e0507fd34142072d75917a60043ee14301"], // Net stamp precision (was 8e8dd808). net room stamps and basis note (was 0d4ae229); RM1.4: benches written 1200x500. RM9.45 round 4: half-up net rounding (was b9a763ab)
  ["examples/attached.arch", "d337c30863b6fa49153709bd8040af20ae9c909454d99f27a3466440d57c505d"], // net room stamps and basis note (was 07995653)
  ["examples/bungalow.arch", "c83dd3aea8038ce0123b32b3c8636ca5d793b426e7d944375b810524881d0643"], // RM9.299: fridge redrawn (was 53c2ffed). net room stamps and basis note (was 852b984b); CV13 (was 074d5531): example source edited (chairs added); CV11-examples (was 0dd331e2): example source edited (hob landings added)
  ["examples/classroom-block.arch", "178dfe46f5ccd9d790f07dab549e1a2c9fabd0dd4347117b882d11f6aef2d5ec"], // RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 99d88f74). net room stamps and basis note (was aea6fc4e); SR7.37 (was 4d558795; tag fill)
  ["examples/clinic.arch", "f1544fcb815d57b85c8f9d3152404b636cf60bc0787e703d5b4eb1b2f724496e"], // single rounding of room stamps (was f1544fcb); net room stamps and basis note (was 2a9eaea4); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6a8b78ce). RM9.45 round 4: half-up net rounding (was 6b6fb44e)
  ["examples/corner-cafe.arch", "c13be8a595eb01189d90b109d6886256e77087972108b02c8de367f5fe0139ae"], // RM9.299: fridge redrawn (was d740f0f9). net room stamps and basis note (was e9cd9492); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was cc77f230); CV11-examples (was d669e11a): example source edited (hob landings added)
  ["examples/courtyard-family.arch", "b296d002716fce1849ff8f73980ae532f79a06d31f877255e5b4a81a5cee63b8"], // RM9.299: fridge redrawn (was 651f25bc). RM9.299: bunk_bed and crib redrawn (was 0710ea72); net room stamps and basis note (was 50131370); SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 1bf49ceb); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 78ab9f5f); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was c109a881); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was a9d47a7c); SR7.1 (was 09f3d352; chains stand off the building, not the ground); SR7.37 (was b55fd23f; label mask); new example (RM8.5, the courtyard-family showcase); CV11-examples (was 50c9cc31): example source edited (hob landings added)
  ["examples/courtyard-house.arch", "b9ef5206f792cf84fac58334e3cb8ec22309318c809ee5b07bf60e5509671442"], // RM9.299: fridge redrawn (was 889ec701). Net stamp precision (was 889ec701). net room stamps and basis note (was 764dd817); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 127d39a3); CV13 (was 0f6dddac): example source edited (chairs added); CV11-examples (was 3ce3c72f): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was c4e54189)
  ["examples/furnished-flat.arch", "35fe5e2deee006d09d928ba461ee89ae8d5360b9f2b5c5aabf11b8b7f75be8de"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a6c9de10). RM9.299: vanity redrawn (was 22ab6bd0); RM9.299: the bidet redrawn (was 18632c5a); net room stamps and basis note (was 4a8ce457); CV11-examples (was cdb42b5c): example source edited (hob landings added)
  ["examples/gallery-l.arch", "18a96064fb9da89162e146ddd18b316cb6db1b548a6eff89f186ba4ae1037bfa"], // Net stamp precision (was cd26884b). single rounding of room stamps (was 18a96064); net room stamps and basis note (was f3d86da1); RM1.4: partitions written 200
  ["examples/garden-house.arch", "d2e64d738d6b768b9ffe27dd4ae6546ee1753bc4d97cac71137541683c00f68c"], // RM9.299: dryer, fridge redrawn (was 0a246a2e). RM9.299: the bicycle redrawn (was b23e8fb4); RM9.133: balcony rail written out on its three free sides, none along the door (was d8193e1c); single rounding of room stamps (was d8193e1c); net room stamps and basis note (was 1314f10e); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was f02c8dfe); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was fcb90ae3); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was e1465884); SR7.73: lounger drawn along its length (was 562281bd); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1af2b2ca); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 25228625); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 7681bbd2); SR7.1 (was 938af5fd; chains stand off the building, not the ground); SR7.37 (was 9ce80944; label mask); RM1.4: four pieces on the grid; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 72528a5f); CV11-examples (was 5b0ec567): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was 654b6d96)
  ["examples/garden-loft.arch", "c3ad3303c3e595f613cc868cfb076628a6511b636c2255375db7ce16deb85965"], // RM9.438: example source edited (was 30e7c6fd). RM9.299: fridge redrawn (was 0e156cc7). net room stamps and basis note (was 3e3be924); CV13 (was e0ce8a5f): example source edited (chairs added); CV11-examples (was 2814a292): example source edited (hob landings added)
  ["examples/hexagon-pavilion.arch", "4e8e51f9b0f7436a320f7ae8701829c73c886625ab37c942235eda2cdeb9c3c2"], // RM9.367: remove duplicate φ6000 (was 5e14cae9). net room stamps and basis note (was 710beb6b); CV13 (was 3078765c): example source edited (chairs added)
  ["examples/hillside-villa.arch", "96602d892eb43b05ede4aae195ed151e02c53d60a301d1f572d64884157ac6c4"], // RM9.299: dishwasher, dryer, fridge redrawn (was bc081e81). net room stamps and basis note (was 90afea4a); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 84ce07e0); SR7.73: lounger drawn along its length (was 55ff1b97); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6f3c8e38); SR7.1 (was afc3780b; chains stand off the building, not the ground); SR7.37 (was 9cc9775a; label mask); RM1.4: 17 values on the grid; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 123f2af2); CV11-examples (was 846971b8): example source edited (hob landings added)
  ["examples/imports.arch", "949341c0b02b21c01e40ff3974bc5209daeb71fb31802ffd63dec43f74ed9dfa"], // net room stamps and basis note (was 5a91a382); CV11-examples (was 3aa7b2d5): example source edited (hob landings added)
  ["examples/knob-flat.arch", "78121ce7f68f9a8fff844f0c369160855971c9e9dec82f60d8195f6ccac71658"], // net room stamps and basis note (was 8d632bdf); CV11-examples (was 578ec755): example source edited (hob landings added)
  ["examples/laneway-house.arch", "afbaa2dcc60856e46ea56cb52b7bb12ed113c1ddf7ada559322bf9c4141c9c67"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 280a574d). RM9.299: fridge redrawn (was 559e9ffd). net room stamps and basis note (was 967ae840); CV13 (was 958934b4): example source edited (chairs added); CV11-examples (was 21f4d5bc): example source edited (hob landings added)
  ["examples/library.arch", "d14896a61e680552837bd3f818930faf57fbe462dd8eef32cb6c68cad0e2e5e4"], // RM9.367: remove duplicate R8000 and φ16000 (was 505c9984). RM9.299: fridge redrawn (was 9814b7cb). net room stamps and basis note (was 1715ba3d); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 88817f60); CV11-examples (was aa107b1b): example source edited (hob landings added)
  ["examples/materials.arch", "f9fc0baaa40f452daae1f2ea0f1add0b9e227466a3ba1cfddde77bb2be90e195"], // net room stamps and basis note (was 1c510145); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was b3d62967); RM9.424: the corner of two walls is mitred (was 576019fb); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 84ed2b03)
  ["examples/museum-wing.arch", "4533ff6cff3dab15d558c785314f3b72bccc72a9f49e37b5dcaab815ce5ce6b6"], // net room stamps and basis note (was add9b13a)
  ["examples/museum-wings.arch", "c351a53ad16aae5c3d0031b7e9a559b710494da6f63de63d2e7314a86d14d479"], // RM1.3c: museum-wings' two main leaves are one doorway (was 6ba8e1e8). net room stamps and basis note (was 4acccb8e)
  ["examples/museum.arch", "65efe54e8fc184e91b697802cfcb2e493e8af25f78002ee8449dcc2eb3af16b3"], // Net stamp precision (was 65efe54e). net room stamps and basis note (was bf1d425c). RM9.45 round 4: half-up net rounding (was 04de0961)
  ["examples/one-room.arch", "3cb63c1c69dace44f28f1ebe13d7e334743be2234ef787cf2e831a1469cd67a5"], // net room stamps and basis note (was 8c47e263)
  ["examples/parametric.arch", "1d1e292f3a2a718c845d8ead56c532293645b6ac5fea15506fba3e5ca8fe1cce"], // net room stamps and basis note (was 8fe64d76); RM-D228, RM9.124 (4) B (was 9d5cc323): the example declares `paper A4 landscape`
  ["examples/practice-office.arch", "7af5a92058c6539631c4968a130dcffdb2e868f6ed6b715232d6016729ed4b1f"], // RM9.299: fridge redrawn (was 1d151495). single rounding of room stamps (was 1d151495); net room stamps and basis note (was c6d08be2); SR7.37 (was effc9993; tag fill); CV11-examples (was bf127fd8): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was 9152d151)
  ["examples/relational.arch", "f6dc90078ef71c8d069b5730bd012e18ea23f5f7ba09e368c7fe5557e28dbf19"], // RM9.299: fridge redrawn (was 10e13b28). net room stamps and basis note (was 28d82677); CV11-examples (was d99a898c): example source edited (hob landings added)
  ["examples/remodel.arch", "c040566daf93de50857536ae225c364cf39db157fca1bb2e719474967349f2d7"], // RM9.299: fridge redrawn (was 793b3090). net room stamps and basis note (was 42e944e1); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1f173b82); SR7.32 (was b73fe28b); SR.15 (was 5fd914bb); CV13 (was f0f4a5aa): example source edited (chairs added); CV11-examples (was b7fc3b7f): example source edited (hob landings added)
  ["examples/sheet-notes.arch", "4b57206ddc28314545753b20e4a1b560f48de9d4d613d29a90de924b66b34f7f"], // issued sheet note (was 27e4713c); net room stamps and basis note (was a269821b); SR7.37 (was 708332c1; tag fill)
  ["examples/studio.arch", "a9b58bb664be21438d87ceebcd84aef9ff13ff1cee874ce0353ee6184ee8dfef"], // RM9.299: fridge redrawn (was 596c87df). net room stamps and basis note (was 92e5f9d0); CV11-examples (was b64f7234): example source edited (hob landings added)
  ["examples/terrace-row.arch", "bef0c426d1b071eef76833e7e63264383009bd5a018ceeb9e5391ecc5fb9790d"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 590c3bbd). RM9.299: fridge redrawn (was 84613296). Net stamp precision (was 5d42ac0c). single rounding of room stamps (was 84613296); net room stamps and basis note (was fa5792f3); CV08 (was 6667da00): example source edited (sofa turned to face the room); CV11-examples (was 3e8d6696): example source edited (hob landings added)
  ["examples/themed.arch", "37de6948c98db6033c6ab4186d046c7250cbf5d84114f452f95faa4e05fb5ad4"], // RM1.5b: a printed negative half rounds away from zero (was b560bb35). net room stamps and basis note (was cd70df9b)
  ["examples/tiny-house.arch", "cf0acbf812c70f2f540f822a962968d2aeca4aaac4aab3a4ff7c6e98f73f495b"], // RM9.438: example source edited (was 2007cec1). RM9.299: fridge redrawn (was e3b75eb1). net room stamps and basis note (was 23afd6e9); CV11-examples (was 7dec52e5): example source edited (hob landings added)
  ["examples/townhouse.arch", "ce645eaa1baafe8d6b58d8e8c50ac5d2b6ea372462316deb40a731056ab4f453"], // RM9.299: fridge redrawn (was a8048bf0). net room stamps and basis note (was 1de04443); SR7.38 (was 15b7dca5; thickness figure outside its unchained wall); RM9.2, see ./byte-identity-baseline.ts; CV13 (was 3657648f): example source edited (chairs added); CV08 (was 3395a3eb): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was e51de067); CV11-examples (was 42be4e4d): example source edited (hob landings added)
  ["examples/transit-hall.arch", "c806b489447742f5b23c275f574cb3517bf03f9e19a81cedd53f554e50c786de"], // net room stamps and basis note (was 649e39d3)
  ["examples/turning-stair.arch", "00bd01aeb6e80a8503aa6a592cbda9ea530b044b7b9fd49a05d444e8a7dff80c"], // RM9.516: a default sill is marked `sill_default` (was 96bc8c1a). net room stamps and basis note (was 547f1250); SR7.38 (was 4278a96b; thickness figure outside its unchained wall); RM1.2a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 4d2fb9dc)
  ["examples/two-bed.arch", "ba94c20998ccb7d7ffc2218b8b1f718b72aa5651a0a4649c17038feb9bf7d473"], // RM9.299: fridge redrawn (was faa904f4). net room stamps and basis note (was 9c7b7d3e); RM1.4: sofa and basin on the grid; CV13 (was fe871cbb): example source edited (chairs added); CV11-examples (was 6393e032): example source edited (hob landings added)
  ["examples/two-storey.arch", "02be4d1f4d1ac70eaca541abdeaedf2d5320d1fd085e7fa73e48f9706810898a"], // RM9.516: a default sill is marked `sill_default` (was e40b0696). RM9.438: example source edited (was 626ffd42). RM9.299: fridge redrawn (was b021c696). net room stamps and basis note (was 9eb43412); RM1.2a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV11-examples (was 92a71843): example source edited (hob landings added)
  ["examples/lib/doors.arch", "f57eaea084d2e6e62b85b8450ef96675e9f1466bea9aff24e2869f2d6f0c9804"],
  ["examples/lib/fixtures.arch", "57d6c78e2eea8451a9b32a5828f3babb24b0251cc5c3b72675b431be22b3f310"],
  ["examples/lib/furniture.arch", "adf16d60e17d76d76f092f95fb24dab4b7ba5ebaa977ed32bcc3a8eaddc7e05b"],
];

suite("the byte-identity law over the examples", () => {
  it.each(BASELINE)(
    "%s: the payload is the one measured before the warnings",
    (path, digest) => {
      const src = read(path);
      const world = worldFor(dirname(join(REPO_ROOT, path)));
      expect(raised(src, { world })).toEqual([]);
      expect(allStoreysDigestWithDiagnostics(API, src, { world })).toBe(digest);
    },
    30_000,
  );

  it("covers every example", () => {
    const listed = BASELINE.map((r) => r[0]).sort();
    const all = [...examples(), ...libNames().map((f) => `examples/lib/${f}`)].sort();
    expect(listed).toEqual(all);
  });
});
