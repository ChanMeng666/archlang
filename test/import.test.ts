/** T4.3 — import in a virtual-FS (browser-like) World; T4.3 — import in a Node (real-fs) World; T4.3 — diagnostics. */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve as resolvePath } from "node:path";
import { describe, expect, it } from "vitest";
import { compile, describe as describePlan, makeVirtualWorld } from "../src/index.js";
import type { World } from "../src/index.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const examplesDir = join(__dirname, "..", "examples");

const FURNITURE_LIB = `plan "furniture" {
  units mm
  grid 50
  component bed(x, y) { furniture bed at (x, y) size 1500x2000 label "Bed" }
  component sofa(x, y) { furniture sofa at (x, y) size 2000x900 label "Sofa" }
}`;

const PLAN = `plan "P" {
  units mm
  grid 50
  import "furniture.arch": bed, sofa
  room at (0,0) size 4000x3000 label "R"
  bed(500, 500)
  sofa(500, 2000)
}`;

/**
 * How many primitives the furniture layer drew.
 *
 * These tests used to look for the imported piece's `label` text in the SVG. That worked only
 * while `bed`, `sofa` and `chair` fell through to the labelled-rectangle fallback: a category
 * with a drawn SYMBOL ignores its label, so the word is not in the output at all and the proxy
 * silently stopped standing for "the component rendered". Counting what the A-FURN layer
 * actually contains tests the same thing and does not depend on which categories draw.
 */
function furnPrimCount(svg: string): number {
  const layer = /<g id="A-FURN"[^>]*>([\s\S]*?)<\/g>/.exec(svg);
  return layer ? (layer[1]!.match(/<(polygon|line|circle|path)\b/g) ?? []).length : 0;
}

describe("potential drawing in a whole-file import (RM9.635)", () => {
  const source = 'plan "p" { import "m.arch" as wing place wing() as w at (0,0) room id=r at (2000,0) size 1000x1000 }';
  const options = (body: string) => ({ world: makeVirtualWorld({ "m.arch": `plan "m" { ${body} }` }) });
  const room = "room id=a at (0,0) size 1000x1000";

  it.each(['import "m.arch": c as wing', 'import "m.arch" as wing'])(
    "%s keeps the assignment in a mixed else and draws the room once",
    (statement) => {
      const src = `plan "p" { ${statement} place wing() as p at (0,0) }`;
      const opts = options(`let W = 1000
        component c() { room at (0,0) size W x 1000 }
        if false { c() } else { W = 2300 c() }`);
      const ds = compile(src, opts).diagnostics;
      expect(ds.map((d) => [d.code, d.file])).toEqual([["W_REASSIGN_DEPRECATED", "m.arch"]]);
      expect(describePlan(src, opts).rooms.map((r) => [r.id, r.bbox.w, r.bbox.h])).toEqual([["p.room_1", 2300, 1000]]);
    },
  );

  it.each([
    "let W = 1000",
    `level 1 { ${room} }`,
    `let W = 1000 level 1 { ${room} }`,
    "zone z { let W = 1000 }",
    "set wall(thickness: 200)",
    "if true { for i in [1] { let W = i } } else { let W = 2 }",
  ])("warns at the import for %s", (body) => {
    const opts = options(body);
    const ds = compile(source, opts).diagnostics;
    expect(ds.map((d) => d.code)).toEqual(["W_IMPORT_EMPTY_FILE"]);
    expect(source.slice(ds[0]!.span!.start, ds[0]!.span!.end)).toBe('import "m.arch" as wing');
    expect(describePlan(source, opts).rooms.map((r) => r.id)).toEqual(["r"]);
  });

  it("still runs the bindings in an empty component", () => {
    expect(compile(source, options("let W = missing")).diagnostics.map((d) => [d.code, d.file])).toEqual([
      ["W_IMPORT_EMPTY_FILE", undefined],
      ["E_UNKNOWN_REF", "m.arch"],
    ]);
  });

  const broken = "room id=a at (0,0) size";
  it.each([broken, `zone z { ${broken} }`])("reports only the parse error for %s", (body) => {
    expect(compile(source, options(body)).diagnostics.map((d) => d.code)).toEqual(["E_IMPORT_PARSE"]);
  });

  it.each([
    `let W = 1000 ${room}`,
    `zone z { if false { let n = 0 } else { for i in [1] { ${room} } } }`,
    `component helper() { ${room} } helper()`,
  ])("has a drawing with %s", (body) => {
    const opts = options(body);
    expect(compile(source, opts).diagnostics).toEqual([]);
    expect(describePlan(source, opts).rooms.map((r) => r.id)).toEqual(["w.a", "r"]);
  });

  it("does not predict whether a branch or helper will draw at runtime", () => {
    for (const body of [`if false { ${room} }`, "component c() {} place c() as inner at (0,0)"]) {
      expect(compile(source, options(body)).diagnostics).toEqual([]);
    }
  });
});

describe("the file of a failed import (RM9.635)", () => {
  const bad = 'import "missing.arch": *';
  const root = (statement: string) => `plan "入口" { ${statement} room at (0,0) size 1000x1000 }`;
  const check = (src: string, files: Record<string, string>, importer?: string) => {
    const ds = compile(src, { world: makeVirtualWorld(files) }).diagnostics;
    expect(ds.map((d) => d.code)).toEqual(["E_IMPORT_NOT_FOUND"]);
    const d = ds[0]!;
    expect(d.file).toBe(importer);
    const text = d.file === undefined ? src : files[d.file]!;
    expect(text.slice(d.span!.start, d.span!.end)).toBe(bad);
  };

  it("uses the file containing the import, including through a subdirectory and a re-export", () => {
    const mod = `plan "模块🏠" { let W = 1000 ${bad} }`;
    check(root(bad), {});
    check(root('import "m.arch": *'), { "m.arch": mod }, "m.arch");
    check(
      root('import "lib/a.arch": *'),
      {
        "lib/a.arch": 'plan "a" { import "./sub/m.arch": * }',
        "lib/sub/m.arch": mod,
      },
      "lib/sub/m.arch",
    );
  });

  it.each([
    ["E_IMPORT_BAD_SPEC", 'import "@bad": *'],
    ["E_IMPORT_PARSE", 'import "broken.arch": *'],
    ["E_IMPORT_TOO_LARGE", 'import "blocked.arch": *'],
    ["E_IMPORT_CONFLICT", 'import "leaf.arch" as taken'],
    ["E_IMPORT_CONFLICT", 'import "leaf.arch": c as taken'],
    ["E_IMPORT_NOT_EXPORTED", 'import "leaf.arch": missing'],
    ["W_IMPORT_EMPTY_FILE", 'import "empty.arch" as wing'],
  ])("%s points to the nested statement %s", (code, statement) => {
    const files: Record<string, string> = {
      "lib/wrapper.arch": `plan "模块🏠" { component taken() {} ${statement} }`,
      "lib/leaf.arch": 'plan "m" { component c() {} }',
      "lib/broken.arch": 'plan "m" { room id=a at (0,0) size }',
      "lib/empty.arch": 'plan "m" { let W = 1000 }',
    };
    const world: World = {
      ...makeVirtualWorld(files),
      refusal: (p) => (p === "lib/blocked.arch" ? { code: "E_IMPORT_TOO_LARGE", message: "Too large" } : undefined),
    };
    const ds = compile(root('import "lib/wrapper.arch": *'), { world }).diagnostics;
    expect(ds.map((d) => [d.code, d.file])).toEqual([[code, "lib/wrapper.arch"]]);
    const d = ds[0]!;
    expect(files[d.file!]!.slice(d.span!.start, d.span!.end)).toBe(statement);
  });

  it("a cycle names the statement that closes it", () => {
    const back = 'import "../a.arch": *';
    const b = `plan "b" { ${back} }`;
    const world = makeVirtualWorld({ "a.arch": 'plan "a" { import "sub/b.arch": * }', "sub/b.arch": b });
    const ds = compile(root('import "a.arch": *'), { world }).diagnostics;
    expect(ds.map((d) => [d.code, d.file])).toEqual([["E_IMPORT_CYCLE", "sub/b.arch"]]);
    expect(b.slice(ds[0]!.span!.start, ds[0]!.span!.end)).toBe(back);
  });
});

describe("T4.3 — import in a virtual-FS (browser-like) World", () => {
  it("brings in the named components and renders them", () => {
    const world = makeVirtualWorld({ "furniture.arch": FURNITURE_LIB });
    const { svg, errors } = compile(PLAN, { world, noCache: true });
    expect(errors).toEqual([]);
    // Both components drew: a bed and a sofa each emit several primitives.
    expect(furnPrimCount(svg)).toBeGreaterThan(4);
  });

  it("supports `as` aliasing", () => {
    const world = makeVirtualWorld({ "furniture.arch": FURNITURE_LIB });
    const src = `plan "P" { units mm grid 50 import "furniture.arch": bed as cot  cot(500,500) }`;
    const { svg, errors } = compile(src, { world, noCache: true });
    expect(errors).toEqual([]);
    expect(furnPrimCount(svg)).toBeGreaterThan(0);
  });

  it("supports `*` (import all components)", () => {
    const world = makeVirtualWorld({ "furniture.arch": FURNITURE_LIB });
    const src = `plan "P" { units mm grid 50 import "furniture.arch": *  bed(0,0) sofa(0,2000) }`;
    const { errors } = compile(src, { world, noCache: true });
    expect(errors).toEqual([]);
  });
});

describe("T4.3 — import in a Node (real-fs) World", () => {
  it("imports from examples/lib/*.arch read off disk", () => {
    const world: World = {
      read: (p) => {
        try {
          return readFileSync(resolvePath(examplesDir, p), "utf8");
        } catch {
          return null;
        }
      },
    };
    const src = `plan "P" {
      units mm
      grid 50
      import "lib/furniture.arch": bed, sofa
      import "lib/doors.arch": single
      wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
      bed(300, 300)
      sofa(300, 2000)
      single(2000, 3000, 900)
    }`;
    const { svg, errors } = compile(src, { world, noCache: true });
    expect(errors).toEqual([]);
    expect(furnPrimCount(svg)).toBeGreaterThan(0);
  });

  it("imports plumbing/kitchen fixtures from examples/lib/fixtures.arch", () => {
    const world: World = {
      read: (p) => {
        try {
          return readFileSync(resolvePath(examplesDir, p), "utf8");
        } catch {
          return null;
        }
      },
    };
    const src = `plan "P" {
      units mm
      grid 50
      import "lib/fixtures.arch": wc, basin, shower, kitchen_sink
      wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
      room id=bath at (0,0) size 4000x3000 label "Bath"
      door at (1000,3000) width 900 wall exterior
      shower(200, 200)
      basin(1300, 200)
      wc(2200, 200)
      kitchen_sink(3000, 200)
    }`;
    const { svg, errors } = compile(src, { world, noCache: true });
    expect(errors).toEqual([]);
    // Fixtures draw symbols (polygons), not the empty labelled box.
    expect(svg).toContain("<polygon");
  });
});

describe("T4.3 — diagnostics", () => {
  it("a cyclic import yields E_IMPORT_CYCLE (no hang/throw)", () => {
    const world = makeVirtualWorld({
      "a.arch": `plan "a" { units mm grid 50 import "b.arch": fromB  component fromA(x,y){ furniture bed at (x,y) size 100x100 } }`,
      "b.arch": `plan "b" { units mm grid 50 import "a.arch": fromA  component fromB(x,y){ furniture bed at (x,y) size 100x100 } }`,
    });
    const src = `plan "P" { units mm grid 50 import "a.arch": fromA  fromA(0,0) }`;
    const { diagnostics } = compile(src, { world, noCache: true });
    expect(diagnostics.some((d) => d.code === "E_IMPORT_CYCLE")).toBe(true);
  });

  it("a missing module yields E_IMPORT_NOT_FOUND", () => {
    const world = makeVirtualWorld({});
    const src = `plan "P" { units mm grid 50 import "nope.arch": x  x(0,0) }`;
    const { diagnostics } = compile(src, { world, noCache: true });
    expect(diagnostics.some((d) => d.code === "E_IMPORT_NOT_FOUND")).toBe(true);
  });

  it("an unexported name yields E_IMPORT_NOT_EXPORTED", () => {
    const world = makeVirtualWorld({ "furniture.arch": FURNITURE_LIB });
    const src = `plan "P" { units mm grid 50 import "furniture.arch": missing  room at (0,0) size 4000x3000 }`;
    const { diagnostics } = compile(src, { world, noCache: true });
    expect(diagnostics.some((d) => d.code === "E_IMPORT_NOT_EXPORTED")).toBe(true);
  });

  it("resolves a namespaced @local/...:1.0.0 spec", () => {
    const world = makeVirtualWorld({
      "@local/office-kit/1.0.0/index.arch": `plan "kit" { units mm grid 50 component chair(x,y){ furniture chair at (x,y) size 500x500 label "Chair" } }`,
    });
    const src = `plan "P" { units mm grid 50 import "@local/office-kit:1.0.0": chair  chair(0,0) }`;
    const { svg, errors } = compile(src, { world, noCache: true });
    expect(errors).toEqual([]);
    expect(furnPrimCount(svg)).toBeGreaterThan(0);
  });

  it("an unknown namespace yields a bad-spec diagnostic", () => {
    const world = makeVirtualWorld({});
    const src = `plan "P" { units mm grid 50 import "@remote/x:1.0.0": y  y(0,0) }`;
    const { diagnostics } = compile(src, { world, noCache: true });
    expect(diagnostics.some((d) => d.code === "E_IMPORT_BAD_SPEC")).toBe(true);
  });
});
