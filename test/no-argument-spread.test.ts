/**
 * A list of any length is never passed as call arguments (card RM9.508).
 *
 * `Math.min(...ring)` throws a `RangeError` once the ring is past the engine's argument limit, and a
 * plan may never make the compiler throw. `src/many.ts` has the forms that read a list item by item.
 * The first part holds them to the built-ins' results; the second drives a plan that threw; the last
 * reads every call in `src/` and refuses a spread argument, but for the callees named below, whose
 * parameters fix how many items there are.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint, toDxf } from "../src/index.js";
import { maxOf, minOf, pushAll, spliceAll } from "../src/many.js";

const LONG = 300_000;

suite("src/many.ts", () => {
  it("minOf and maxOf give what Math.min and Math.max give, `-0`, NaN and an empty list included", () => {
    for (const xs of [[], [3], [2, -1, 7], [0, -0], [-0, 0], [1, NaN, 2], [Infinity, -Infinity]]) {
      expect(Object.is(minOf(xs), Math.min(...xs)), `min ${xs}`).toBe(true);
      expect(Object.is(maxOf(xs), Math.max(...xs)), `max ${xs}`).toBe(true);
    }
  });

  it("pushAll and spliceAll give what push and splice give", () => {
    const own = [1, 2, 3];
    pushAll(own, own);
    expect(own).toEqual([1, 2, 3, 1, 2, 3]);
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

suite("no call in src/ spreads a list into its arguments", () => {
  /** Callees whose parameters fix the count: a box's four sides, a pair of ends, one message's parts, the catalogue's families. */
  const FIXED = new Set(["clipToBox", "summarizeStorey", "diag", "open", "segment", "Object.assign"]);

  const spreads = (name: string, text: string): string[] => {
    const file = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true);
    const out: string[] = [];
    const visit = (node: ts.Node): void => {
      if ((ts.isCallExpression(node) || ts.isNewExpression(node)) && node.arguments?.some(ts.isSpreadElement)) {
        const callee = node.expression.getText();
        const line = file.getLineAndCharacterOfPosition(node.getStart()).line + 1;
        if (!FIXED.has(callee)) out.push(`${name}:${line} ${callee}`);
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

  it("sees the forms it refuses", () => {
    expect(spreads("a.ts", "Math.min(...xs);\nout.push(1, ...f(ys));\nnew Set(...zs);\nclipToBox(r, ...box);")).toEqual(
      ["a.ts:1 Math.min", "a.ts:2 out.push", "a.ts:3 Set"],
    );
    // An array or object literal, and a parameter, take a list of any length.
    expect(spreads("a.ts", "f([...xs], { ...o });\nconst g = (...a: number[]) => a;")).toEqual([]);
  });
});
