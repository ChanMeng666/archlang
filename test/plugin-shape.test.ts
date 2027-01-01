/**
 * `E_PLUGIN_SHAPE` (card RM9.287, ruling RM-D331): a plugin result that names a built-in kind
 * without the fields the core reads for it is refused at the statement, as a `Diagnostic`, and left
 * out of the plan; `compile`, `lint`, `describe` and `impact` no longer throw a `TypeError` on it.
 *
 * Both ends are pinned: every built-in result over the examples passes the check (so the default
 * output cannot move, and the check never runs on a built-in `resolve` anyway), and a shapeless
 * plugin result is refused for each of the fifteen kinds. The table the check reads
 * (`PLUGIN_SHAPES`, `src/plugin-shape-check.ts`) is held to the resolved types by the TypeScript checker,
 * and so is that of the four kinds RM9.311 added (`MEASURED_SHAPES`). What a refusal leaves behind
 * for the rest of the plan is `test/plugin-refusal.test.ts`.
 */

import { resolvePlan } from "../src/resolve-full.js";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import ts from "typescript";
import { describe as suite, expect, it } from "vitest";
import {
  compile,
  describe as describePlan,
  impact,
  lint,
  registerElement,
  type ElementDef,
  type ParseCtx,
  type ResolveCtx,
} from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { MEASURED_SHAPES, PLUGIN_SHAPES, pluginShapeGaps } from "../src/plugin-shape-check.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { isPluginElement } from "../src/ir/side-tables.js";
import { REPO_ROOT, walkFiles } from "./helpers/corpus.js";

/** Each checked kind's resolved type in `src/ir/types.ts`. */
const TYPE_OF: Readonly<Record<string, string>> = {
  wall: "RWall",
  walls: "RWallsFromRooms",
  room: "RRoom",
  door: "RDoor",
  window: "RWindow",
  opening: "ROpening",
  furniture: "RFurniture",
  stair: "RStair",
  roof: "RRoof",
  void: "RVoid",
  outdoor: "ROutdoor",
  fence: "RFence",
  section: "RSection",
  elevator: "RElevator",
  escalator: "REscalator",
};

/** The same for the four kinds RM9.311 added. */
const MEASURED_TYPE_OF: Readonly<Record<string, string>> = {
  column: "RColumn",
  dim: "RDim",
  route: "RRoute",
  roof_window: "RRoofWindow",
};

/** The smallest import-free shipped plan that writes each kind's statement. */
const PLAN_OF: Readonly<Record<string, string>> = {
  wall: "examples/one-room.arch",
  walls: "examples/showcase/first-room.arch",
  room: "examples/one-room.arch",
  door: "examples/one-room.arch",
  window: "examples/one-room.arch",
  opening: "examples/accessible.arch",
  furniture: "examples/showcase/first-room.arch",
  stair: "examples/turning-stair.arch",
  roof: "examples/turning-stair.arch",
  void: "examples/turning-stair.arch",
  outdoor: "examples/showcase/garden-courtyard.arch",
  fence: "examples/showcase/drafting-sheets.arch",
  section: "examples/showcase/riverside-house.arch",
  elevator: "examples/transit-hall.arch",
  escalator: "examples/transit-hall.arch",
};

const KINDS = Object.keys(PLUGIN_SHAPES);
const free = (): void => {};
const read = (f: string): string => readFileSync(join(REPO_ROOT, f), "utf8");
const worldOf = (f: string) => makeNodeWorld(dirname(join(REPO_ROOT, f)));

/** `kind` replaced by a plugin whose `resolve` returns only what every element has. */
const shapeless = (kind: string): ElementDef => {
  const def = BUILTIN_REGISTRY.byKind.get(kind)!;
  return registerElement({
    ...def,
    resolve: (node: any, ctx: ResolveCtx) => ({ kind, id: ctx.id, span: node.span }) as any,
  });
};

suite("E_PLUGIN_SHAPE: the shape table", () => {
  it("checks exactly the fifteen kinds of the card", () => {
    expect(KINDS).toEqual(Object.keys(TYPE_OF));
    expect(Object.keys(MEASURED_SHAPES)).toEqual(Object.keys(MEASURED_TYPE_OF));
  });

  it("names, per kind, exactly the fields its resolved type declares required", () => {
    const file = join(REPO_ROOT, "src/ir/types.ts");
    const program = ts.createProgram([file], { strict: true, target: ts.ScriptTarget.ES2022, noEmit: true });
    const checker = program.getTypeChecker();
    const exports = checker.getExportsOfModule(checker.getSymbolAtLocation(program.getSourceFile(file)!)!);
    const tables = { ...PLUGIN_SHAPES, ...MEASURED_SHAPES };
    for (const [kind, name] of Object.entries({ ...TYPE_OF, ...MEASURED_TYPE_OF })) {
      const symbol = exports.find((s) => s.name === name);
      expect(symbol, name).toBeDefined();
      const required = checker
        .getDeclaredTypeOfSymbol(symbol!)
        .getProperties()
        .filter((p) => !(p.flags & ts.SymbolFlags.Optional) && p.name !== "kind")
        .map((p) => p.name)
        .sort();
      expect(Object.keys(tables[kind]!).sort(), name).toEqual(required);
    }
  }, 120_000);
});

suite("E_PLUGIN_SHAPE: every built-in result passes", () => {
  it("over every shipped plan and fixture, on every storey, derived walls and openings included", () => {
    const seen = new Set<string>();
    const failed: string[] = [];
    const files = [...walkFiles(join(REPO_ROOT, "examples")), ...walkFiles(join(REPO_ROOT, "test/fixtures"))];
    const plans = files.map((f) => ({
      name: f.slice(REPO_ROOT.length + 1).replace(/\\/g, "/"),
      source: readFileSync(f, "utf8"),
      world: makeNodeWorld(dirname(f)),
    }));
    // No shipped plan writes the last two kinds, so they are written here.
    const written = `plan "P" {
  units mm
  room id=a at (0,0) size 4000x3000
  walls from rooms exterior 200 partition 100
  roof overhang 400 ridge x pitch 37 eaves 2800
  roof_window at (1000,1000) width 500 length 500
  route ped (0,0) (1000,0) (1000,2000)
}`;
    plans.push({ name: "written here", source: written, world: makeNodeWorld(REPO_ROOT) });
    for (const { name, source, world } of plans) {
      const r = resolvePlan(source, { world });
      const irs = [...(r.ir ? [r.ir] : []), ...r.levels.map((l) => l.ir)];
      for (const ir of irs) {
        for (const el of [...ir.elements, ...ir.walls]) {
          if (!Object.hasOwn(PLUGIN_SHAPES, el.kind) && !Object.hasOwn(MEASURED_SHAPES, el.kind)) continue;
          seen.add(el.kind);
          const gaps = pluginShapeGaps(el, el.kind, free, () => true);
          if (gaps !== null) failed.push(`${name} ${el.kind} ${el.id}: ${gaps.map((g) => g.field).join(", ")}`);
        }
      }
    }
    expect(failed).toEqual([]);
    // Not vacuous: every checked kind was met.
    expect([...seen].sort()).toEqual([...KINDS, ...Object.keys(MEASURED_SHAPES)].sort());
  }, 120_000);

  it("a plugin that keeps the built-in `resolve` behind its own draws byte for byte as the core", () => {
    const src = read("examples/one-room.arch");
    for (const kind of ["wall", "room", "door", "window"]) {
      const def = BUILTIN_REGISTRY.byKind.get(kind)!;
      const own = registerElement({ ...def, resolve: (n: any, ctx: ResolveCtx) => def.resolve(n, ctx) });
      const out = compile(src, { plugins: [own], noCache: true });
      expect(
        out.diagnostics.map((d) => d.code),
        kind,
      ).not.toContain("E_PLUGIN_SHAPE");
      expect(out.svg, kind).toBe(compile(src, { noCache: true }).svg);
    }
  }, 60_000);
});

suite("E_PLUGIN_SHAPE: a shapeless plugin result is refused, never thrown on", () => {
  for (const kind of Object.keys(PLAN_OF)) {
    it(`\`${kind}\` (${PLAN_OF[kind]})`, () => {
      const f = PLAN_OF[kind]!;
      const src = read(f);
      const world = worldOf(f);
      const plugins = [shapeless(kind)];
      const out = compile(src, { plugins, world, noCache: true });
      const refused = out.diagnostics.filter((d) => d.code === "E_PLUGIN_SHAPE");
      expect(refused.length, "at least one statement of the kind").toBeGreaterThan(0);
      const keyword = kind === "walls" ? "walls from rooms" : BUILTIN_REGISTRY.byKind.get(kind)!.keyword;
      for (const d of refused) {
        expect(d.severity).toBe("error");
        // At the statement itself.
        expect(src.slice(d.span!.start, d.span!.end).trimStart().startsWith(keyword), d.message).toBe(true);
        expect(d.message).toContain(`to ${/^[aeiou]/.test(kind) ? "an" : "a"} \`${kind}\``);
        // It names every field the table asks for (the result holds none).
        for (const field of Object.keys(PLUGIN_SHAPES[kind]!).filter((x) => x !== "id"))
          expect(d.message).toContain(`\`${field}\``);
      }
      // Nothing downstream reads the refused element: no channel throws.
      expect(() => lint(src, { plugins, world })).not.toThrow();
      expect(() => describePlan(src, { plugins, world })).not.toThrow();
      expect(() => describePlan(src, { plugins, world, facts: ["depends"] })).not.toThrow();
      expect(() => impact(src, src, { plugins, world })).not.toThrow();
    }, 60_000);
  }

  it("on one-room.arch a refused wall or room is the only report: what stands on the wall follows it", () => {
    // `examples/one-room.arch`: a door and a window on the shell wall, furniture at fixed points.
    // Nothing there names the room (one that does: `test/plugin-refusal.test.ts`).
    const src = read("examples/one-room.arch");
    for (const [kind, head] of [
      ["wall", "wall id=shell"],
      ["room", "room id=r_main"],
    ] as const) {
      const out = compile(src, { plugins: [shapeless(kind)], noCache: true });
      expect(
        out.diagnostics.map((d) => [d.code, src.slice(d.span!.start, d.span!.start + head.length)]),
        kind,
      ).toEqual([["E_PLUGIN_SHAPE", head]]);
    }
  }, 60_000);

  it("inside a nested `place`, refused once per instance and never thrown on", () => {
    const nested = `plan "P" {
  units mm
  component inner() {
    room id=r at (0,0) size 3000x3000
    wall id=w exterior thickness 200 { (0,0) (3000,0) }
  }
  component outer() {
    place inner() as i at (0,0)
  }
  place outer() as o at (0,0)
}`;
    for (const kind of ["room", "wall"]) {
      const plugins = [shapeless(kind)];
      const codes = compile(nested, { plugins, noCache: true }).diagnostics.map((d) => d.code);
      expect(
        codes.filter((c) => c === "E_PLUGIN_SHAPE"),
        kind,
      ).toEqual(["E_PLUGIN_SHAPE"]);
      expect(() => lint(nested, { plugins })).not.toThrow();
      expect(() => describePlan(nested, { plugins, facts: ["depends"] })).not.toThrow();
      expect(() => impact(nested, nested, { plugins })).not.toThrow();
    }
  }, 60_000);

  /** A `furniture` replaced by a round one (`furniture at (x,y) r <n>`), resolving `extra` beside its point. */
  const roundPiece = (extra: (r: number) => object): ElementDef =>
    registerElement({
      ...BUILTIN_REGISTRY.byKind.get("furniture")!,
      parse(ctx: ParseCtx) {
        const kw = ctx.eatKeyword("furniture");
        ctx.eatKeyword("at");
        const at = ctx.parsePoint();
        ctx.eatKeyword("r");
        return { kind: "furniture", id: "", at, r: ctx.parseExpr(), line: kw.line } as any;
      },
      resolve(node: any, ctx: ResolveCtx) {
        const r = ctx.snap(ctx.evaluate(node.r));
        return {
          kind: "furniture",
          id: ctx.id,
          at: ctx.snapPt(ctx.evalPt(node.at)),
          ...extra(r),
          span: node.span,
        } as any;
      },
    });
  const ROOM = `plan "P" {
  units mm
  room id=a at (0,0) size 4000x3000 label "R"
  furniture at (1000,1000) r 400
}`;

  it("names only what is missing, and the plan's other findings stand", () => {
    const out = compile(ROOM, { plugins: [roundPiece(() => ({ category: "table" }))], noCache: true });
    expect(out.diagnostics.map((d) => [d.code, d.message])).toEqual([
      [
        "E_PLUGIN_SHAPE",
        "A plugin resolved this statement to a `furniture` without the fields the core reads for one: `size` (a size `{ w, h }` of numbers) is missing or holds the wrong kind of value. The element is left out of the plan",
      ],
    ]);
    // `lint()` and `impact()` threw a TypeError here before (src/analyze/rooms.ts).
    expect(() => lint(ROOM, { plugins: [roundPiece(() => ({ category: "table" }))] })).not.toThrow();
    expect(() => impact(ROOM, ROOM, { plugins: [roundPiece(() => ({ category: "table" }))] })).not.toThrow();
  });

  it("a field of the wrong kind is refused like a missing one", () => {
    const out = compile(ROOM, {
      plugins: [roundPiece((r) => ({ category: "table", size: { w: `${2 * r}`, h: 2 * r } }))],
      noCache: true,
    });
    expect(out.diagnostics.map((d) => d.code)).toEqual(["E_PLUGIN_SHAPE"]);
  });

  it("the whole shape passes, and the piece is drawn", () => {
    const whole = roundPiece((r) => ({ category: "table", size: { w: 2 * r, h: 2 * r } }));
    const out = compile(ROOM, { plugins: [whole], noCache: true });
    expect(out.diagnostics.map((d) => d.code)).not.toContain("E_PLUGIN_SHAPE");
    expect(lint(ROOM, { plugins: [whole] }).map((d) => d.code)).not.toContain("E_PLUGIN_SHAPE");
  });

  it("a new plugin kind that stands for a built-in kind is held to it too", () => {
    const tree = (resolve: (node: any, ctx: ResolveCtx) => object): ElementDef =>
      registerElement({
        kind: "tree",
        keyword: "tree",
        parse(ctx: ParseCtx) {
          const kw = ctx.eatKeyword("tree");
          const at = ctx.parsePoint();
          return { kind: "tree", id: "", at, line: kw.line } as any;
        },
        idPrefix: () => "tree",
        resolve: resolve as any,
        bounds: (r: any) => [r.at, r.at],
        render: () => [],
      });
    const src = ROOM.replace("furniture at (1000,1000) r 400", "tree (1000,1000)");
    const asWall = tree((node, ctx) => ({
      kind: "wall",
      id: ctx.id,
      at: ctx.snapPt(ctx.evalPt(node.at)),
      span: node.span,
    }));
    const out = compile(src, { plugins: [asWall], noCache: true });
    expect(out.diagnostics.map((d) => d.code)).toEqual(["E_PLUGIN_SHAPE"]);
    expect(out.diagnostics[0]!.message).toContain("to a `wall`");
    // Standing for a `column`, whole, passes (one without its `size`: `test/plugin-refusal.test.ts`).
    const asColumn = tree((node, ctx) => ({
      kind: "column",
      id: ctx.id,
      at: ctx.snapPt(ctx.evalPt(node.at)),
      size: { w: 300, h: 300 },
      span: node.span,
    }));
    expect(compile(src, { plugins: [asColumn], noCache: true }).diagnostics.map((d) => d.code)).not.toContain(
      "E_PLUGIN_SHAPE",
    );
  });
});

suite("RM9.287 review residues: the `_plugin` mark", () => {
  const tree = (extra: Partial<ElementDef>): ElementDef =>
    registerElement({
      kind: "tree",
      keyword: "tree",
      parse(ctx: ParseCtx) {
        const kw = ctx.eatKeyword("tree");
        const at = ctx.parsePoint();
        return { kind: "tree", id: "", at, line: kw.line } as any;
      },
      idPrefix: () => "tree",
      // A `column`, spanless: no statement can be found for it.
      resolve: (node: any, ctx: ResolveCtx) =>
        ({ kind: "column", id: ctx.id, at: ctx.snapPt(ctx.evalPt(node.at)), size: { w: 300, h: 300 } }) as any,
      bounds: (r: any) => [r.at, { x: r.at.x + 300, y: r.at.y + 300 }],
      render: () => [],
      ...extra,
    } as ElementDef);
  const BASE = `plan "P" {
  units mm
  room id=a at (0,0) size 4000x3000 label "R"
  tree (1000,1000)
}`;

  it("a frozen result is the plugin's own object, listed beside the IR: unknown, not an empty row", () => {
    const mine = new WeakSet<object>();
    const frozen = tree({
      resolve: (node: any, ctx: ResolveCtx) => {
        const r = Object.freeze({
          kind: "column",
          id: ctx.id,
          at: ctx.snapPt(ctx.evalPt(node.at)),
          size: { w: 300, h: 300 },
        });
        mine.add(r);
        return r as any;
      },
    });
    const facts = describePlan(BASE, { plugins: [frozen], facts: ["depends"] }).depends!;
    expect(facts.elements.map((e) => e.id)).not.toContain("tree_1");
    expect(facts.unknown).toEqual([{ id: "tree_1", kind: "column", reason: "no-statement" }]);
    // Never copied: the element in the plan is the object the plugin returned, unwritten.
    const el = resolvePlan(BASE, { plugins: [frozen] }).ir!.elements.find((e) => e.kind === "column")!;
    expect(mine.has(el)).toBe(true);
    expect(isPluginElement(el)).toBe(true);
    expect(Object.hasOwn(el, "_plugin")).toBe(false);
  });

  it("what a plugin's own `transform` builds anew keeps the mark", () => {
    const fresh = tree({
      transform: (el: any, t: any) => ({ kind: "column", id: el.id, at: t.point(el.at), size: el.size }) as any,
    });
    const src = `plan "P" {
  units mm
  component c() {
    room id=r at (0,0) size 3000x3000
    tree (1000,1000)
  }
  place c() as g at (5000,0)
}`;
    const placed = resolvePlan(src, { plugins: [fresh] }).ir!.elements.find((e) => e.kind === "column")!;
    expect(placed._instance).toBe("g");
    expect(placed._plugin).toBe(true);
  });
});
