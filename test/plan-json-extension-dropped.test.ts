/** AF28: a plugin's own element kind is reported on `dropped` (`extension`), never lost silently; a plan without one is unchanged. */

import { describe, expect, it } from "vitest";
import { planToJson } from "../src/index.js";
import { droppedNotes } from "../src/cli/serialize.js";
import { BUILTIN_REGISTRY, type ElementDef, type ParseCtx, type ResolveCtx } from "../src/registry.js";
import { registerElement } from "../src/registry-register.js";

/**
 * Plan JSON has a row for every built-in kind or reports it (`test/plan-json-dropped.test.ts`), but
 * a plugin's kind (`opts.plugins`) has no `KIND_FACETS` row, so `resolvedToJson` writes nothing for
 * it. The export says so: one `extension` row per plugin kind, its `text` the keyword, its `ids`
 * the elements, per storey. The document itself is the one the plan without them makes.
 */

/**
 * The `test/plugins.test.ts` tree, with an optional written id (`<keyword> id=t1 (x,y) r n`) and a
 * `transform`, so it can sit in a placed component. `kind` and `keyword` may differ.
 */
function plugin(kind: string, keyword: string): ElementDef {
  return registerElement({
    kind,
    keyword,
    parse(ctx: ParseCtx) {
      const kw = ctx.eatKeyword(keyword);
      const id = ctx.parseIdOpt();
      const at = ctx.parsePoint();
      ctx.eatKeyword("r");
      return { kind, id, at, r: ctx.parseExpr(), line: kw.line } as any;
    },
    idPrefix: () => kind,
    resolve(node: any, ctx: ResolveCtx) {
      return { kind, id: ctx.id, at: ctx.snapPt(ctx.evalPt(node.at)), r: ctx.snap(ctx.evaluate(node.r)) } as any;
    },
    transform: (el: any, t) => ({ ...el, id: t.id, at: t.point(el.at) }),
    bounds(r: any) {
      return [
        { x: r.at.x - r.r, y: r.at.y - r.r },
        { x: r.at.x + r.r, y: r.at.y + r.r },
      ];
    },
    render: () => [],
  });
}

const TREE = plugin("tree", "tree");
/** A second plugin kind whose keyword is not its kind. */
const SHRUB = plugin("shrub", "bush");

const BODY = [
  "wall id=a exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }",
  'room id=r at (0,0) size 4000x3000 label "Hall"',
  "furniture id=b bed at (500,500) size 1000x2000",
  "stair id=s at (5000,0) size 1000x3000 dir up",
];
const plan = (...extra: string[]): string => `plan "p" {\n  units mm\n  ${[...BODY, ...extra].join("\n  ")}\n}\n`;

describe("a plugin kind is reported, not lost", () => {
  it("without a plugin element, the plugin changes nothing", () => {
    const src = plan();
    expect(planToJson(src, { plugins: [TREE] })).toEqual(planToJson(src));
  });

  it("with and without trees are told apart; the other rows and the document stay", () => {
    const without = planToJson(plan());
    const withTrees = planToJson(plan("tree (1000,1000) r 400", "tree (2000,1000) r 400"), { plugins: [TREE] });
    expect(withTrees.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(withTrees.dropped).toEqual([
      ...without.dropped!,
      { clause: "extension", count: 2, ids: ["tree_1", "tree_2"], text: "tree" },
    ]);
    // Not folded into `furniture` or any other row: the document is the tree-less plan's.
    expect(withTrees.json).toEqual(without.json);
  });

  it("a tree with a written id is named by it, and each tree counts once", () => {
    const r = planToJson(plan("tree id=t1 (1000,1000) r 400", "tree (2000,1000) r 300"), { plugins: [TREE] });
    expect(r.dropped!.filter((d) => d.clause === "extension")).toEqual([
      { clause: "extension", count: 2, ids: ["t1", "tree_2"], text: "tree" },
    ]);
  });

  it("a multi-storey plan reports each storey's trees on that storey, once", () => {
    const src = [
      'plan "p" {',
      "  units mm",
      '  level 0 { room id=r0 at (0,0) size 4000x3000 label "A"',
      "    tree (1000,1000) r 400 }",
      '  level 1 { room id=r1 at (0,0) size 4000x3000 label "B"',
      "    tree id=t1 (1000,1000) r 400",
      "    tree (2000,1000) r 300 }",
      "}",
    ].join("\n");
    const rows = planToJson(src, { plugins: [TREE] }).dropped!.filter((d) => d.clause === "extension");
    expect(rows).toEqual([
      { clause: "extension", count: 1, ids: ["tree_1"], text: "tree", level: 0 },
      { clause: "extension", count: 2, ids: ["t1", "tree_2"], text: "tree", level: 1 },
    ]);
  });

  it("an unprojected kind is named by the plan's own registry, not the built-in one (RM6.1d item 6)", () => {
    const builtin = BUILTIN_REGISTRY.byKind.get("section")!;
    const renamed = registerElement({ ...builtin, nameOf: (e: any) => `mark ${e.name}` });
    const src = plan("section A (0,1500)->(4000,1500) look north");
    const row = (plugins?: ElementDef[]) =>
      planToJson(src, plugins ? { plugins } : {}).dropped!.find((d) => d.clause === "section");
    expect(row()).toEqual({ clause: "section", count: 1, ids: ["A"] });
    expect(row([renamed])).toEqual({ clause: "section", count: 1, ids: ["mark A"] });
  });
  it("each plugin kind has its own row, its `text` the keyword the source writes", () => {
    const r = planToJson(plan("tree (1000,1000) r 400", "bush id=s1 (2000,1000) r 200", "bush (3000,1000) r 200"), {
      plugins: [TREE, SHRUB],
    });
    expect(r.dropped!.filter((d) => d.clause === "extension")).toEqual([
      { clause: "extension", count: 1, ids: ["tree_1"], text: "tree" },
      { clause: "extension", count: 2, ids: ["s1", "shrub_2"], text: "bush" },
    ]);
  });

  it("a component placed twice reports each instance's element once, and no `place` row: the instances are carried", () => {
    const src = plan(
      "component bay() { tree id=t (0,0) r 300\n    bush (500,0) r 200 }",
      "place bay() as a at (5000,4000)",
      "place bay() as b at (7000,4000)",
    );
    const rows = planToJson(src, { plugins: [TREE, SHRUB] }).dropped!;
    expect(rows.filter((d) => d.clause === "extension" || d.clause === "place")).toEqual([
      { clause: "extension", count: 2, ids: ["a.t", "b.t"], text: "tree" },
      { clause: "extension", count: 2, ids: ["a.shrub_1", "b.shrub_1"], text: "bush" },
    ]);
  });

  it("a loop's trees count once per pass", () => {
    const rows = planToJson(plan("for i in 0..3 { tree (500 + i*1000, 3500) r 300 }"), { plugins: [TREE] }).dropped!;
    expect(rows.filter((d) => d.clause === "extension")).toEqual([
      { clause: "extension", count: 3, ids: ["tree_1", "tree_2", "tree_3"], text: "tree" },
    ]);
  });

  it("a tree at plan level on a multi-storey plan is refused (E_LEVEL_MIX)", () => {
    const src = [
      'plan "p" {',
      "  units mm",
      "  tree (100,100) r 300",
      "  level 0 { room id=r0 at (0,0) size 4000x3000 }",
      "  level 1 { room id=r1 at (0,0) size 4000x3000 }",
      "}",
    ].join("\n");
    const r = planToJson(src, { plugins: [TREE] });
    expect([r.json === undefined, r.diagnostics.map((d) => d.code)]).toEqual([true, ["E_LEVEL_MIX"]]);
  });
});

describe("the CLI note for `extension` (API-only today: the CLI loads no plugins)", () => {
  it("qualifies repeated ids across storeys, including a basement, and still shows at most five", () => {
    const src = [
      'plan "Garden" {',
      ...[-1, 2].map(
        (level) =>
          `  level ${level} {\n    tree id=oak (500,500) r 200\n    for i in 0..2 { bush (i*500,0) r 100 }\n  }`,
      ),
      "}",
    ].join("\n");
    const result = planToJson(src, { plugins: [TREE, SHRUB] });
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const rows = result.dropped!.filter((d) => d.clause === "extension");
    expect(droppedNotes(rows)[0]).toContain("L-1/oak, L-1/shrub_1, L-1/shrub_2, L2/oak, L2/shrub_1 and 1 more (");
    expect(droppedNotes(rows.filter((r) => r.level === 2))[0]).toContain(": oak, shrub_1, shrub_2 (");
    expect(rows.map((r) => r.ids)).toEqual([["oak"], ["shrub_1", "shrub_2"], ["oak"], ["shrub_1", "shrub_2"]]);
  });

  it("says each keyword once, with the count and ids summed over the storeys", () => {
    const notes = droppedNotes([
      { clause: "extension", count: 1, ids: ["tree_1"], text: "tree", level: 0 },
      { clause: "extension", count: 2, ids: ["t1", "tree_2"], text: "tree", level: 1 },
      { clause: "extension", count: 1, ids: ["s1"], text: "bush", level: 1 },
    ]);
    expect(notes).toEqual([
      "note: Plan JSON carries no plugin elements; this export leaves out 4 plugin elements (`tree`, `bush`): L0/tree_1, L1/t1, L1/tree_2, L1/s1 (the .arch source still holds them)",
    ]);
  });
});
