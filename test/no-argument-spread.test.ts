/**
 * A list of any length is never passed as call arguments (card RM9.508).
 *
 * `Math.min(...ring)` throws a `RangeError` once the ring is past the engine's argument limit, and a
 * plan may never make the compiler throw. `src/many.ts` has the forms that read a list item by item.
 * The first part holds them to the built-ins' results; the second drives a plan that threw; the last
 * reads every call in `src/` and refuses a spread argument, but for the callees named below, whose
 * parameters fix how many items there are. The 3D package cannot import `src/many.ts`, which the core does not export:
 * it has a copy, held to the same results and read by the same guard (card RM9.523).
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe as suite, expect, it } from "vitest";
import * as many3d from "../packages/archlang-3d/src/many.js";
import { compile, describe, lint, toDxf } from "../src/index.js";
import { maxOf, minOf, pushAll, spliceAll } from "../src/many.js";

const LONG = 300_000;

suite("src/many.ts", () => {
  it("minOf and maxOf give what Math.min and Math.max give, `-0`, NaN and an empty list included", () => {
    for (const xs of [[], [3], [2, -1, 7], [0, -0], [-0, 0], [1, NaN, 2], [Infinity, -Infinity]]) {
      expect(Object.is(minOf(xs), Math.min(...xs)), `min ${xs}`).toBe(true);
      expect(Object.is(maxOf(xs), Math.max(...xs)), `max ${xs}`).toBe(true);
      expect(Object.is(many3d.minOf(xs), Math.min(...xs)), `3D min ${xs}`).toBe(true);
      expect(Object.is(many3d.maxOf(xs), Math.max(...xs)), `3D max ${xs}`).toBe(true);
    }
  });

  it("pushAll and spliceAll give what push and splice give", () => {
    const own = [1, 2, 3];
    pushAll(own, own);
    expect(own).toEqual([1, 2, 3, 1, 2, 3]);
    const own3d = [1, 2, 3];
    many3d.pushAll(own3d, own3d);
    expect(own3d).toEqual(own);
    for (const at of [0, 2, 5, 9, -2]) {
      for (const remove of [0, 1, 9]) {
        const [a, b] = [
          [0, 1, 2, 3, 4],
          [0, 1, 2, 3, 4],
        ];
        a.splice(at, remove, 7, 8);
        spliceAll(b, at, remove, [7, 8]);
        expect(b, `${at} ${remove}`).toEqual(a);
      }
    }
  });

  it("take a list longer than any engine's argument limit", () => {
    const xs = Array.from({ length: LONG }, (_, i) => i);
    expect([minOf(xs), maxOf(xs)]).toEqual([0, LONG - 1]);
    const out = [-1, -2];
    spliceAll(out, 1, 0, xs);
    expect([out.length, out[1], out[LONG + 1]]).toEqual([LONG + 2, 0, -2]);
    expect([many3d.minOf(xs), many3d.maxOf(xs)]).toEqual([0, LONG - 1]);
    const out3d = [-1];
    many3d.pushAll(out3d, xs);
    expect([out3d.length, out3d[LONG]]).toEqual([LONG + 1, LONG - 1]);
  });
});

suite("a plan with a very long list", () => {
  /** A room with `n` points along its top edge. */
  const room = (n: number): string => {
    const top = Array.from({ length: n - 2 }, (_, x) => `(${x},0)`).join(" ");
    return `plan "Long" {\n  units mm\n  grid 0\n  room id=r polygon ${top} (${n - 3},2000) (0,2000)\n}\n`;
  };

  it("describes, lints, compiles and exports a room of 299,997 points", { timeout: 30_000 }, () => {
    const n = 299_997;
    const src = room(n);
    const d = describe(src);
    expect(d.diagnostics.filter((x) => x.severity === "error")).toEqual([]);
    expect(d.rooms[0]!.area_m2).toBeCloseTo(((n - 3) * 2000) / 1e6, 1);
    expect(() => lint(src)).not.toThrow();
    const c = compile(src);
    expect(c.errors).toEqual([]);
    expect(() => toDxf(c.scene!)).not.toThrow();
  });
});

suite("the drawing put back over a curved wall's openings", () => {
  it("moves no node that follows them", () => {
    const N = 200;
    // One quarter circle of radius 60 m with 200 openings, then fences whose posts stand after them in the Scene.
    const openings = Array.from({ length: N }, (_, i) => `  opening on w at ${1000 + i * 450} width 60`);
    const fences = Array.from(
      { length: 40 },
      (_, i) => `  fence post { (0,${70_000 + i * 100}) (60000,${70_000 + i * 100}) }`,
    );
    const src = `plan "Arc" {\n  units mm\n  wall id=w exterior thickness 200 { (60000,0) arc (0,60000) radius 60000 cw }\n${[...openings, ...fences].join("\n")}\n}\n`;
    const splice = Array.prototype.splice;
    let moved = 0;
    Array.prototype.splice = function (this: unknown[], ...args: Parameters<typeof splice>) {
      const out = splice.apply(this, args);
      moved += out.length;
      return out;
    } as typeof splice;
    try {
      const { scene, errors } = compile(src);
      expect(errors).toEqual([]);
      expect(scene!.nodes.length).toBeGreaterThan(5 * N);
      // Once per opening, the tail would come to N times the nodes after them.
      expect(moved).toBeLessThan(scene!.nodes.length);
    } finally {
      Array.prototype.splice = splice;
    }
  });
});

suite("no call in src/ or in the 3D package spreads a list into its arguments", () => {
  const PACKAGE = "packages/archlang-3d/src";
  /**
   * The same for the 3D package: a point, a pair of points, a span, or a direction, each a tuple type; and the
   * buttons and nodes of the replay's own toolbar.
   */
  const FIXED_3D = new Set([
    "mesh/extrude.ts Math.hypot",
    "mesh/flat-roof.ts strip",
    "mesh/proud.ts Math.hypot",
    "mesh/roof.ts cross",
    "mesh/roof.ts off",
    "mesh/slab.ts crossing",
    "mesh/slab.ts dot",
    "mesh/slab.ts Math.hypot",
    "mesh/stair.ts solidAt",
    "replay/inspection.ts Vector3",
    "replay/mount.ts key.position.set",
    "replay/mount.ts fill.position.set",
    "replay/mount.ts Vector3",
    "replay/mount.ts persp.position.set",
    "replay/mount.ts c.cursor.set",
    "replay/mount.ts c.target.set",
    "replay/strip-dom.ts el.replaceChildren",
    "replay/view-dom.ts pop.append",
    "replay/view-dom.ts bar.append",
    "replay/wall-lines.ts Math.hypot",
    "roofplan/draw.ts sideOf",
    "roofplan/draw.ts heightAt",
    "roofplan/plan.ts heightAt",
    "roofplan/plan.ts paramOf",
    "roofplan/plan.ts subtract",
    "scene3d/roof.ts onSeam",
    "section/sloped.ts spread",
  ]);

  /** File and callee, where the count is fixed: by the callee's own parameters, or by what the file passes. */
  const FIXED = new Set([
    // A box's four sides.
    "analyze/carried-roof.ts clipToBox",
    "analyze/headroom.ts clipToBox",
    "analyze/stair-headroom.ts clipToBox",
    "lint/ring-by-roof.ts clipToBox",
    // A wrapper handing on its own parameters.
    "describe.ts summarizeStorey",
    // One refusal's code, text and span.
    "elements/roof.ts diag",
    // The two ends of a gap, and of a ridge piece.
    "lint/rules/enclosure.ts open",
    "overlays/ridge-line.ts segment",
    // The catalogue's families, a list written in the source.
    "error-catalog.ts Object.assign",
  ]);

  const spreads = (name: string, text: string, fixed: ReadonlySet<string> = FIXED): string[] => {
    const file = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true);
    const out: string[] = [];
    /** `f.apply(self, list)` and `Reflect.apply(f, self, list)` pass the list as arguments too. */
    const applies = (node: ts.CallExpression | ts.NewExpression): boolean =>
      (ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text === "apply" : false) &&
      (node.arguments?.length ?? 0) > 1;
    const visit = (node: ts.Node): void => {
      if (
        (ts.isCallExpression(node) || ts.isNewExpression(node)) &&
        (node.arguments?.some(ts.isSpreadElement) || applies(node))
      ) {
        const callee = node.expression.getText();
        const line = file.getLineAndCharacterOfPosition(node.getStart()).line + 1;
        if (!fixed.has(`${name} ${callee}`)) out.push(`${name}:${line} ${callee}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
    return out;
  };

  it("finds none (use minOf, maxOf, pushAll or spliceAll of src/many.ts)", { timeout: 30_000 }, () => {
    const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(300);
    expect(files.flatMap((f) => spreads(f.replaceAll("\\", "/"), readFileSync(join("src", f), "utf8")))).toEqual([]);
  });

  it("finds none in the 3D package (use its own src/many.ts)", { timeout: 30_000 }, () => {
    const files = readdirSync(PACKAGE, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(100);
    expect(
      files.flatMap((f) => spreads(f.replaceAll("\\", "/"), readFileSync(join(PACKAGE, f), "utf8"), FIXED_3D)),
    ).toEqual([]);
  });

  it("sees the forms it refuses", () => {
    const refused = [
      "Math.min(...xs);",
      "out.push(1, ...f(ys));",
      "new Set(...zs);",
      "Math.max.apply(null, xs);",
      "Reflect.apply(Math.max, null, xs);",
      // Named above for other files only.
      "Object.assign({}, ...xs);",
      "clipToBox(r, ...box);",
    ];
    expect(spreads("a.ts", refused.join("\n"))).toEqual([
      "a.ts:1 Math.min",
      "a.ts:2 out.push",
      "a.ts:3 Set",
      "a.ts:4 Math.max.apply",
      "a.ts:5 Reflect.apply",
      "a.ts:6 Object.assign",
      "a.ts:7 clipToBox",
    ]);
    expect(spreads("lint/ring-by-roof.ts", "clipToBox(r, ...box);")).toEqual([]);
    // An array or object literal, and a parameter, take a list of any length.
    expect(spreads("a.ts", "f([...xs], { ...o });\nconst g = (...a: number[]) => a;\nplugin.apply(plan);")).toEqual([]);
  });

  it("names no exception that is gone", () => {
    for (const [root, rows] of [
      ["src", FIXED],
      [PACKAGE, FIXED_3D],
    ] as const)
      for (const row of rows) {
        const [file, callee] = row.split(" ") as [string, string];
        const calls = spreads(file, readFileSync(join(root, file), "utf8"), new Set());
        expect(
          calls.some((c) => c.endsWith(` ${callee}`)),
          row,
        ).toBe(true);
      }
  });
});
