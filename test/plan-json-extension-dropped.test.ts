/** AF28: a plugin's own element kind is reported on `dropped` (`extension`), never lost silently; a plan without one is unchanged. */

import { describe, expect, it } from "vitest";
import { planToJson } from "../src/index.js";
import { BUILTIN_REGISTRY, type ElementDef, type ParseCtx, registerElement, type ResolveCtx } from "../src/registry.js";

/**
 * Plan JSON has a row for every built-in kind or reports it (`test/plan-json-dropped.test.ts`), but
 * a plugin's kind (`opts.plugins`) has no `KIND_FACETS` row, so `resolvedToJson` writes nothing for
 * it. The export says so: one `extension` row per plugin kind, its `text` the keyword, its `ids`
 * the elements, per storey. The document itself is the one the plan without them makes.
 */

/** The `test/plugins.test.ts` tree, with an optional written id (`tree id=t1 (x,y) r n`). */
function treePlugin(): ElementDef {
  return registerElement({
    kind: "tree",
    keyword: "tree",
    parse(ctx: ParseCtx) {
      const kw = ctx.eatKeyword("tree");
      const id = ctx.parseIdOpt();
      const at = ctx.parsePoint();
      ctx.eatKeyword("r");
      return { kind: "tree", id, at, r: ctx.parseExpr(), line: kw.line } as any;
    },
    idPrefix: () => "tree",
    resolve(node: any, ctx: ResolveCtx) {
      return {
        kind: "tree",
        id: ctx.id,
        at: ctx.snapPt(ctx.evalPt(node.at)),
        r: ctx.snap(ctx.evaluate(node.r)),
      } as any;
    },
    bounds(r: any) {
      return [
        { x: r.at.x - r.r, y: r.at.y - r.r },
        { x: r.at.x + r.r, y: r.at.y + r.r },
      ];
    },
    render: () => [],
  });
}

const TREE = treePlugin();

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
});
