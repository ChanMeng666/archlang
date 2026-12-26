/** T4.5 — stage memo: lex; T4.5 — stage memo: parse; T4.5 — stage memo: resolve; T4.5 — memos are transparent (determinism intact). */

import { resolve, resolveAll, resolveAllUnmemoised } from "../src/resolve-full.js";
import { describe, expect, it } from "vitest";
import { compile, clearCache, createRegistry, BUILTIN_REGISTRY, registerElement } from "../src/index.js";
import type { ElementDef } from "../src/index.js";
import { section } from "../src/elements/section.js";
import { lex } from "../src/lexer.js";
import { parse } from "../src/parser.js";
import { repairErrors } from "../src/repair-check.js";
import { levelPlanMemoSize } from "../src/ir.js";
import { NULL_WORLD } from "../src/world.js";

const SRC = `plan "P" { units mm grid 50 room id=r at (0,0) size 4000x3000 label "R" }`;

describe("T4.5 — stage memo: lex", () => {
  it("returns the same tokens object for repeated source", () => {
    clearCache();
    const a = lex(SRC);
    const b = lex(SRC);
    expect(a).toBe(b);
  });
  it("different source → different object", () => {
    expect(lex(SRC)).not.toBe(lex(SRC + " "));
  });
});

describe("T4.5 — stage memo: parse", () => {
  it("returns the same AST for repeated (source, registry)", () => {
    clearCache();
    const a = parse(SRC);
    const b = parse(SRC);
    expect(a).toBe(b);
  });

  it("changing the registry busts the parse memo (no cross-plugin bleed)", () => {
    clearCache();
    const tree = registerElement({
      kind: "tree",
      keyword: "tree",
      parse: (c) => ({ kind: "tree", id: "", line: c.eatKeyword("tree").line }) as never,
      idPrefix: () => "tree",
      resolve: (_n, c) => ({ kind: "tree", id: c.id }) as never,
      bounds: () => [],
      render: () => [],
    } as ElementDef);
    const withBuiltins = parse(SRC, BUILTIN_REGISTRY);
    const withPlugin = parse(SRC, createRegistry([tree]));
    expect(withBuiltins).not.toBe(withPlugin); // distinct registry identity → distinct memo entry
  });

  it("clearCache() drops the parse memo (fresh object after)", () => {
    const a = parse(SRC);
    clearCache();
    const b = parse(SRC);
    expect(a).not.toBe(b);
  });
});

describe("T4.5 — stage memo: resolve", () => {
  it("returns the same IR for the same AST object", () => {
    clearCache();
    const { plan } = parse(SRC);
    const a = resolve(plan!);
    const b = resolve(plan!);
    expect(a).toBe(b);
  });
});

describe("T4.5 — memos are transparent (determinism intact)", () => {
  it("repair trials preserve cached tokens, parses and both kinds of resolution", () => {
    clearCache();
    const multi = 'plan "Floors" { paper A3 level 0 { room at (0,0) size 4000x3000 } }';
    const tokens = lex(SRC);
    const parsed = parse(SRC);
    const single = resolve(parsed.plan!);
    const floors = parse(multi);
    const building = resolveAll(floors.plan!);
    for (let i = 0; i < 40; i++) {
      expect(repairErrors(SRC.replace('"P"', `"P${i}"`)).errors).toEqual([]);
      const trial = multi.replace('"Floors" {', `"Floors${i}" { import "lib.arch": box`);
      const world = { read: () => `plan "Lib${i}" { component box() { room at (0,0) size 4000x3000 } }` };
      expect(repairErrors(trial, world).errors).toEqual([]);
    }
    expect(lex(SRC)).toBe(tokens);
    expect(parse(SRC)).toBe(parsed);
    expect(resolve(parsed.plan!)).toBe(single);
    expect(parse(multi)).toBe(floors);
    expect(resolveAll(floors.plan!)).toBe(building);
  });

  it("an unresolved storey is built alike with and without the memos, and a trial leaves them intact (RM9.94)", () => {
    clearCache();
    // The lowest storey crosses the step budget in the shared-sheet probe, so the two above are unresolved.
    const over = `plan "Over" {
  paper A3
  level 0 {
    for i in 0..3000 { for j in 0..3000 { let k = i + j } }
    room at (0,0) size 4000x3000
  }
  level 1 { room at (0,0) size 4000x3000 }
  level 2 { room at (0,0) size 4000x3000 }
}`;
    const { plan } = parse(over);
    const building = resolveAll(plan!);
    expect(building.diagnostics.map((d) => d.code)).toContain("E_STEP_LIMIT");
    expect(building.levels.slice(1).map((l) => l.ir.elements)).toEqual([[], []]);
    // The memo holds the one storey plan that was evaluated (level 0's sheet probe); the two
    // unresolved storeys build theirs uncached, so they add none.
    expect(levelPlanMemoSize()).toBe(1);
    const trial = resolveAllUnmemoised(plan!, BUILTIN_REGISTRY, NULL_WORLD);
    expect(trial.levels.map((l) => l.ir)).toEqual(building.levels.map((l) => l.ir));
    expect(trial.levels[1]!.ir).not.toBe(building.levels[1]!.ir);
    // A trial of another parse adds nothing either.
    resolveAllUnmemoised(parse(over.replace('"Over"', '"Over trial"')).plan!, BUILTIN_REGISTRY, NULL_WORLD);
    expect(levelPlanMemoSize()).toBe(1);
    expect(resolveAll(plan!)).toBe(building);
  }, 30_000);

  it("a storey's plan is memoised per registry (RM6.1d item 5)", () => {
    clearCache();
    // One parse resolved under two registries. The built-in `section` is the lowest storey's alone; the
    // replacement is not plan-level only, so there every storey draws the mark.
    const src = `plan "Two" {
  section A (0,-1000)->(0,4000) look east
  level 1 { room at (0,0) size 4000x3000 }
  level 2 { room at (0,0) size 4000x3000 }
}`;
    const { planLevelOnly: _planLevelOnly, ...everywhere } = section;
    const own = createRegistry([everywhere as ElementDef]);
    const { plan } = parse(src);
    const marks = (registry: typeof own): number[] =>
      resolveAll(plan!, registry).levels.map((l) => l.ir.elements.filter((e) => e.kind === "section").length);
    expect(marks(BUILTIN_REGISTRY)).toEqual([1, 0]);
    expect(marks(own)).toEqual([1, 1]);
    clearCache();
    expect(marks(own)).toEqual([1, 1]);
    expect(marks(BUILTIN_REGISTRY)).toEqual([1, 0]);
  });

  it("compile output is byte-identical with memos warm", () => {
    clearCache();
    const a = compile(SRC, { noCache: true });
    const b = compile(SRC, { noCache: true });
    expect(a.svg).toBe(b.svg);
  });
});
