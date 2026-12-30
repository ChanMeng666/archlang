/**
 * What a refused plugin result (`E_PLUGIN_SHAPE`) leaves behind for the rest of the plan (card
 * RM9.311): one report per statement and fault, however many instances repeat it; a statement naming
 * the refused room follows that report instead of calling the room unknown; an ancestor's `keep`
 * knows the id; a second malformed element that read the short wall list still has its own report;
 * an array or a host is read to its entries' fields; `column`, `dim`, `route` and `roof_window` are
 * checked without refusing a plugin that measures its own shape; and an element the plugin froze is
 * carried through a zone, an instance and an opening's registration. Every case is run through each
 * public channel, none of which may throw.
 */
import { resolvePlan, resolveAll } from "../src/resolve-full.js";
import { describe as suite, expect, it } from "vitest";
import {
  compile,
  describe as describePlan,
  impact,
  lint,
  planToJson,
  registerElement,
  type Diagnostic,
  type ElementDef,
  type ParseCtx,
  type ResolveCtx,
} from "../src/index.js";
import { compileDrawing } from "../src/compile-drawing.js";
import { compileWithoutErrorCard } from "../src/compile-memo.js";
import { compileWithWalks } from "../src/compile-walks.js";
import { link } from "../src/import.js";
import { clearResolveCache } from "../src/ir.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { isPluginElement } from "../src/ir/side-tables.js";
import { parse } from "../src/parser.js";
import { pluginShapeGaps } from "../src/plugin-shape-check.js";
import { BUILTIN_REGISTRY, createRegistry } from "../src/registry.js";
import { NULL_WORLD } from "../src/world.js";

const def = (kind: string): ElementDef => BUILTIN_REGISTRY.byKind.get(kind)!;
const plan = (body: string): string => `plan "P" {\n  units mm\n${body}\n}`;

/** `kind` replaced by a plugin that returns only what every element has, for the ids `only` names. */
const shapeless = (kind: string, only?: string, extra: Partial<ElementDef> = {}): ElementDef =>
  registerElement({
    ...def(kind),
    resolve: (node: any, ctx: ResolveCtx) =>
      only === undefined || ctx.id === only
        ? ({ kind, id: ctx.id, span: node.span } as any)
        : def(kind).resolve(node, ctx),
    ...extra,
  });

/** `kind` resolved by the built-in, then changed by `edit`. */
const altered = (kind: string, edit: (r: any) => any, extra: Partial<ElementDef> = {}): ElementDef =>
  registerElement({ ...def(kind), resolve: (n: any, ctx: ResolveCtx) => edit(def(kind).resolve(n, ctx)), ...extra });

const FACTS = ["depends", "quantities", "clearances", "symmetry", "headroom", "woflv"] as const;

/** The compile diagnostics of `src`, after every other channel has read the plan without throwing. */
const run = (src: string, plugins: ElementDef[]): Diagnostic[] => {
  expect(() => lint(src, { plugins })).not.toThrow();
  expect(() => describePlan(src, { plugins, facts: [...FACTS] })).not.toThrow();
  expect(() => impact(src, src, { plugins })).not.toThrow();
  expect(() => planToJson(src, { plugins })).not.toThrow();
  return compile(src, { plugins, noCache: true }).diagnostics;
};
const errors = (src: string, plugins: ElementDef[]): (string | undefined)[] =>
  run(src, plugins)
    .filter((d) => d.severity === "error")
    .map((d) => d.code);
/** The same with the warnings: a refusal must bring no follow-on of either kind. */
const reports = (src: string, plugins: ElementDef[]): (string | undefined)[] => run(src, plugins).map((d) => d.code);

suite("the playground's compile takes no plugins (RM9.598)", () => {
  const SRC = plan("  room id=a at (0,0) size 3000x3000\n  column id=k at (100,100) size 300x300");

  // It carries no checks of a plugin's results, so it must never read one: a malformed element there would
  // throw, or draw unchecked.
  it.each([
    ["compileDrawing", compileDrawing],
    ["compileWithoutErrorCard", compileWithoutErrorCard],
    ["compileWithWalks", compileWithWalks],
  ] as const)("%s resolves with the built-ins, whatever plugins it is handed", (_, entry) => {
    let asked = 0;
    const plugins = [
      altered("room", (r) => {
        asked++;
        return { kind: r.kind, id: r.id };
      }),
    ];
    expect(compile(SRC, { plugins, noCache: true }).diagnostics.map((d) => d.code)).toContain("E_PLUGIN_SHAPE");
    expect(asked, "the plugin is live").toBeGreaterThan(0);
    asked = 0;
    const got = entry(SRC, { plugins, noCache: true });
    expect(asked).toBe(0);
    expect(got.errors).toEqual([]);
    expect(got.svg).toBe(compile(SRC, { noCache: true }).svg);
    // And memoised: the answer is the plain compile's, never kept for one that has plugins.
    entry(SRC, { plugins });
    expect(compile(SRC, { plugins }).errors.length).toBeGreaterThan(0);
  });

  it("the checks reach every storey of a building, its paper probe included", () => {
    const tower = `plan "T" {\n  units mm\n  paper A3 landscape\n  level 0 { room id=a at (0,0) size 3000x3000 }\n  level 1 { room id=b at (0,0) size 3000x3000 }\n}`;
    for (const only of ["a", "b"]) expect(errors(tower, [shapeless("room", only)]), only).toContain("E_PLUGIN_SHAPE");
  });
});

suite("a refused room is refused, never unknown", () => {
  const ROOMS = `  room id=a at (0,0) size 3000x3000\n  room id=c at (3000,0) size 3000x3000\n`;
  const NAMING: Record<string, string> = {
    "furniture in": "  furniture bed in a centered size 1000x1000",
    "furniture at … in": "  furniture bed at (0,0) size 1000x1000 in a",
    "wall between": "  wall id=w partition thickness 100 between a and c",
    "wall around": "  wall id=w exterior thickness 100 around [a]",
    datum: "  column at (a.right,0) size 300x300",
    "window on an edge": "  walls from rooms exterior 200 partition 100\n  window on a.top width 900",
    except: "  walls from rooms exterior 200 partition 100 { except a }",
    "dim diameter": "  dim diameter a",
  };
  for (const [name, line] of Object.entries(NAMING)) {
    it(name, () => {
      const src = plan(ROOMS + line);
      const diags = run(src, [shapeless("room", "a")]);
      expect(diags.map((d) => d.code)).toEqual(["E_PLUGIN_SHAPE"]);
      // A room really unknown is still reported.
      const typo = src.replace(line, line.replace(/\ba\b(?!t )/g, "zz"));
      expect(typo).not.toBe(src);
      expect(errors(typo, []).length).toBeGreaterThan(0);
    });
  }

  it("a room placed against it, and a room placed against that one, add no report", () => {
    const src = plan(`${ROOMS}  room id=b right-of a size 2000x2000\n  room id=d below b size 2000x2000`);
    expect(reports(src, [shapeless("room", "a")])).toEqual(["E_PLUGIN_SHAPE"]);
    // The same from inside an instance, whose rooms are placed in its own frame.
    const placed = plan(`  component k() {\n${ROOMS}    room id=b right-of a size 2000x2000\n  }
  place k() as g at (0,0) rotate 90`);
    expect(reports(placed, [shapeless("room", "a")])).toEqual(["E_PLUGIN_SHAPE"]);
    // A cycle beside it is still its own error.
    const cycle = `${src.slice(0, -1)}  room id=x right-of y size 10x10\n  room id=y right-of x size 10x10\n}`;
    expect(errors(cycle, [shapeless("room", "a")])).toContain("E_LAYOUT_CYCLE");
  });

  it("named from an ancestor, through two levels, turned and mirrored", () => {
    for (const how of ["", " rotate 90", " mirror x", " rotate 270 mirror y"]) {
      const src = plan(`  component inner() {
    room id=r at (0,0) size 3000x3000
  }
  component outer() {
    place inner() as j at (0,0)${how}
    furniture bed in j.r centered size 1000x1000
  }
  place outer() as g at (0,0)${how}
  furniture bed in g.j.r centered size 1000x1000
  column at (g.j.r.right,0) size 300x300`);
      expect(
        errors(src, []).filter((c) => c === "E_PARSE"),
        how,
      ).toEqual([]);
      expect(reports(src, [shapeless("room")]), how).toEqual(["E_PLUGIN_SHAPE"]);
    }
  });

  it("carries a refused room id to its ancestors when the inherited transform fails", () => {
    const src = plan(`  component inner() {
    room id=r at (0,0) size 3000x3000
  }
  component outer() {
    place inner() as j at (0,0) mirror x
    furniture bed in j.r centered size 1000x1000
  }
  place outer() as g at (0,0) rotate 90
  column at (g.j.r.right,0) size 300x300`);
    // A replacement with its own boards data cannot inherit the built-in transform.
    const plugin = altered("room", (r) => ({ ...r, boards: {} }), { transform: undefined });
    expect(reports(src, [plugin])).toEqual(["E_INSTANCE_NO_TRANSFORM"]);
    expect(errors(src.replace("g.j.r.right", "g.j.typo.right"), [plugin]).length).toBeGreaterThan(1);
    expect(errors(src, [])).toEqual([]);
  });

  it("on each storey of a multi-storey plan, one report per storey", () => {
    const level = (n: number): string => `  level ${n} {
    room id=a at (0,0) size 3000x3000
    furniture bed in a centered size 1000x1000
  }`;
    const codes = reports(plan(`${level(0)}\n${level(1)}`), [shapeless("room")]);
    expect(codes).toEqual(["E_PLUGIN_SHAPE", "E_PLUGIN_SHAPE"]);
  });

  it("a `keep` in an ancestor is told the room could not be placed, not that its id was never written", () => {
    const src = plan(`  component k() {
    room id=r at (0,0) size 3000x3000
  }
  place k() as g at (0,0)
  keep align g.r.left g.r.right`);
    const diags = run(src, [shapeless("room")]);
    expect(diags.map((d) => d.code)).toEqual(["E_PLUGIN_SHAPE", "E_KEEP_TARGET"]);
    expect(diags.find((d) => d.code === "E_KEEP_TARGET")!.message).toBe(
      "This keep names an element that could not be placed",
    );
    // An id nobody wrote is still said to be one.
    const typo = run(src.replaceAll("g.r.", "g.q."), [shapeless("room")]).find((d) => d.code === "E_KEEP_TARGET")!;
    expect(typo.message).not.toContain("could not be placed");
  });

  it("a plan left empty by a refusal is not called empty as well; one that is empty still is", () => {
    const one = plan("  room id=a at (0,0) size 3000x3000");
    expect(reports(one, [shapeless("room")])).toEqual(["E_PLUGIN_SHAPE"]);
    expect(reports(plan("  column at (0,0) size 300x300"), [shapeless("column")])).toEqual(["E_PLUGIN_SHAPE"]);
    expect(reports(plan(""), [shapeless("room")])).toEqual(["W_EMPTY_PLAN"]);
  });
});

/** The steps the whole resolution of `src` spends. */
const stepsOf = (src: string): number => {
  clearResolveCache();
  const linked = link(parse(src, BUILTIN_REGISTRY).plan!, NULL_WORLD, BUILTIN_REGISTRY);
  return evaluationSteps(resolveAll(linked.plan, BUILTIN_REGISTRY, NULL_WORLD));
};

suite("a plan without a plugin keeps every report and every step", () => {
  // The codes and the counts are those of the compiler before RM9.311.
  it("a piece in a room that is out of range and placed against a wrong one is still measured", () => {
    const src = plan(`  room id=a at (nope,0) size 3000x3000
  room id=b right-of a size 40000000x3000
  furniture bed at (0,0) size 0x500 in b`);
    expect(errors(src, [])).toEqual(["E_UNKNOWN_REF", "E_FURN_SIZE", "E_OUT_OF_RANGE"]);
    expect(stepsOf(src)).toBe(387);
    // So is it when an unrelated plugin element is refused beside it.
    const beside = `${src.slice(0, -1)}  elevator at (9000,0) size 1500x1500\n}`;
    expect(errors(beside, [shapeless("elevator")]).sort()).toEqual([
      "E_FURN_SIZE",
      "E_OUT_OF_RANGE",
      "E_PLUGIN_SHAPE",
      "E_UNKNOWN_REF",
    ]);
  });

  it("a chain of rooms behind a wrong one", () => {
    const src = plan(`  room id=a at (nope,0) size 3000x3000
  room id=b right-of a size 3000x3000
  room id=c right-of b size 3000x3000
  furniture bed in c centered size 500x500`);
    expect(errors(src, [])).toEqual(["E_UNKNOWN_REF"]);
    expect(stepsOf(src)).toBe(413);
  });
});

suite("a refused element that is no room is not taken for one", () => {
  const LIFT = "  room id=r at (0,0) size 3000x3000\n  elevator id=lift at (0,0) size 1500x1500\n";
  // Each names the lift where only a room, a wall or a roof can stand: wrong with or without the plugin.
  for (const line of [
    "furniture bed at (0,0) size 500x500 in lift",
    "furniture bed at (0,0) size 0x500 in lift",
    "furniture bed in lift centered size 500x500",
    "furniture bed against wall lift at 50% size 500x500",
    "room id=q right-of lift size 100x100",
    "wall partition thickness 100 between r and lift",
    "wall exterior thickness 100 around [lift]",
    "dim diameter lift",
    "column at (lift.right,0) size 300x300",
    "door on lift at 50% width 900",
    "roof_window at (0,0) width 500 length 500 roof lift",
  ])
    it(line, () => {
      const src = plan(`${LIFT}  ${line}`);
      const own = errors(src, []);
      expect(own.length).toBeGreaterThan(0);
      expect(errors(src, [shapeless("elevator")]).sort()).toEqual([...own, "E_PLUGIN_SHAPE"].sort());
    });

  it("a piece facing the refused element follows its report", () => {
    const src = plan(`${LIFT}  furniture bed at (100,2000) size 500x500 facing lift`);
    expect(reports(src, [shapeless("elevator")])).toEqual(["E_PLUGIN_SHAPE"]);
  });
});

suite("one report per statement and fault", () => {
  const placed = (n: number): string =>
    plan(
      `  component k() {\n    room id=r at (0,0) size 3000x3000\n  }\n${Array.from({ length: n }, (_, i) => `  place k() as g${i} at (${i * 4000},0)`).join("\n")}`,
    );

  it("ten instances report once, and the message counts the other nine", () => {
    const shape = (n: number): string[] =>
      run(placed(n), [shapeless("room")])
        .filter((d) => d.code === "E_PLUGIN_SHAPE")
        .map((d) => d.message);
    expect(shape(1)).toHaveLength(1);
    expect(shape(1)[0]).not.toContain("The same goes for");
    expect(shape(2)[0]!.endsWith(". The same goes for 1 more element of this statement")).toBe(true);
    expect(shape(10)).toHaveLength(1);
    expect(shape(10)[0]!.endsWith(". The same goes for 9 more elements of this statement")).toBe(true);
  });

  it("two statements, or two faults of one statement, keep a report each", () => {
    const two = plan("  room id=a at (0,0) size 3000x3000\n  room id=b at (3000,0) size 3000x3000");
    expect(errors(two, [shapeless("room")])).toEqual(["E_PLUGIN_SHAPE", "E_PLUGIN_SHAPE"]);
    // The first instance lacks `size`, the second `at`.
    let n = 0;
    const plugin = altered("room", (r) => {
      const { at, size, ...rest } = r;
      return n++ % 2 === 0 ? { ...rest, at } : { ...rest, size };
    });
    const out = compile(placed(2), { plugins: [plugin], noCache: true }).diagnostics;
    expect(out.filter((d) => d.code === "E_PLUGIN_SHAPE")).toHaveLength(2);
  });

  it("a second malformed element that read the walls after a refused one has its own report", () => {
    const src = plan(`  wall id=w exterior thickness 200 { (0,0) (4000,0) }
  door on w at 50% width 900
  furniture bed at (100,100) size 1000x1000`);
    const reader = registerElement({
      ...def("furniture"),
      resolve: (n: any, ctx: ResolveCtx) => {
        void ctx.walls.length;
        return { kind: "furniture", id: ctx.id, span: n.span } as any;
      },
    });
    const diags = run(src, [shapeless("wall"), reader]).filter((d) => d.severity === "error");
    expect(diags.map((d) => [d.code, /to a `(\w+)`/.exec(d.message)?.[1]])).toEqual([
      ["E_PLUGIN_SHAPE", "wall"],
      ["E_PLUGIN_SHAPE", "furniture"],
    ]);
    // One that read a value already reported as an error (AF3) follows that report, as before.
    const poisoned = src.replace("at (100,100)", "at (nope,100)");
    const evaluating = registerElement({
      ...def("furniture"),
      resolve: (n: any, ctx: ResolveCtx) => {
        ctx.evalPt(n.at);
        return reader.resolve(n, ctx);
      },
    });
    expect(errors(poisoned, [evaluating])).toEqual(["E_UNKNOWN_REF"]);
  });

  it("a malformed plugin column that read a refused room's datum has its own report at every depth", () => {
    const column = registerElement({
      ...def("column"),
      resolve: (n: any, ctx: ResolveCtx) => {
        ctx.evalPt(n.at);
        return { kind: "column", id: ctx.id, span: n.span } as any;
      },
    });
    // Read off the refused room itself, and off a room placed against it.
    for (const room of ["a", "b"]) {
      const ROOMS = "room id=a at (0,0) size 3000x3000\n  room id=b right-of a size 3000x3000";
      const inner = `  component inner() {\n  ${ROOMS}\n  }\n`;
      const read = (path: string): string => `  column at (${path}${room}.right,0) size 300x300`;
      const depths = [
        `  ${ROOMS}\n${read("")}`,
        `${inner}  place inner() as j at (0,0) rotate 90\n${read("j.")}`,
        `${inner}  component outer() {\n    place inner() as j at (0,0) mirror x\n${read("j.")}\n  }
  place outer() as g at (0,0)`,
      ];
      for (const [i, body] of depths.entries())
        expect(reports(plan(body), [shapeless("room", "a"), column]), `${room}, depth ${i}`).toEqual([
          "E_PLUGIN_SHAPE",
          "E_PLUGIN_SHAPE",
        ]);
    }
  });
});

suite("an array or a host is read to its entries' fields", () => {
  const WALL = plan("  wall id=w exterior thickness 200 { (0,0) (4000,0) }\n  door on w at 50% width 900");
  const DERIVED = plan(`  room id=a at (0,0) size 3000x3000
  room id=b at (3000,0) size 3000x3000
  walls from rooms exterior 200 partition 100`);
  const gap = (src: string, plugin: ElementDef): string => {
    const found = run(src, [plugin]).filter((d) => d.code === "E_PLUGIN_SHAPE");
    expect(found).toHaveLength(1);
    return found[0]!.message;
  };

  it("names the entry and the field inside it", () => {
    expect(
      gap(
        WALL,
        altered("wall", (r) => ({ ...r, openings: [null] })),
      ),
    ).toContain("`openings[0]` (an object)");
    expect(
      gap(
        WALL,
        altered("wall", (r) => ({ ...r, openings: [{}] })),
      ),
    ).toContain("`openings[0].at`");
    expect(
      gap(
        WALL,
        altered("door", (r) => ({ ...r, host: {} })),
      ),
    ).toContain("`host.a`");
    for (const field of ["_derivedWalls", "_derivedRows", "_derivedOpenings"])
      expect(
        gap(
          DERIVED,
          altered("walls", (r) => ({ ...r, [field]: [{}] })),
        ),
        field,
      ).toContain(`\`${field}[0].`);
    // Two levels down: a derived wall's own openings.
    const deep = altered("walls", (r) => ({
      ...r,
      _derivedWalls: r._derivedWalls.map((w: any, i: number) => (i === 1 ? { ...w, openings: [{ at: 0 }] } : w)),
    }));
    expect(gap(DERIVED, deep)).toContain("`_derivedWalls[1].openings[0].at`");
  });

  it("an empty array, a `null` host and the built-in's own results pass", () => {
    const resolved = resolvePlan(DERIVED, {}).ir!.elements.find((e) => e.kind === "walls")!;
    expect(pluginShapeGaps(resolved, "walls", () => {})).toBeNull();
    for (const [src, kind] of [
      [WALL, "wall"],
      [WALL, "door"],
      [DERIVED, "walls"],
    ] as const)
      expect(errors(src, [altered(kind, (r) => ({ ...r }))]), kind).toEqual([]);
  });

  it("pays the step meter for every entry it reads", () => {
    const wall = { ...(resolvePlan(WALL, {}).ir!.walls[0] as object) } as any;
    const cost = (n: number): number => {
      let steps = 0;
      const openings = Array.from({ length: n }, () => ({ at: { x: 0, y: 0 }, width: 1 }));
      expect(pluginShapeGaps({ ...wall, openings }, "wall", (k) => (steps += k))).toBeNull();
      return steps;
    };
    expect(cost(101) - cost(100)).toBeGreaterThanOrEqual(1);
    expect(cost(200) - cost(100)).toBe(cost(100) - cost(0));
  });
});

suite("`column`, `dim`, `route` and `roof_window`", () => {
  const HOUSE = (line: string): string =>
    plan(`  axes {
    x at 150
  }
  room id=a at (0,0) size 4000x3000 label "Bedroom"
  walls from rooms exterior 200 partition 100
  window id=c1 on a.top at corner a.left width 900
  window id=c2 on a.left at corner a.top width 900
  roof overhang 400 ridge x pitch 37 eaves 2800
${line}`);
  const LINE: Record<string, string> = {
    column: "  column id=x at (2000,1500) size 300x300",
    dim: "  dim (0,0) -> (1000,0) offset 300",
    route: '  route id=x ped (0,0) (1000,0) label "L"',
    roof_window: "  roof_window id=x at (1000,1000) width 500 length 500",
  };
  /** A def that measures and draws its own shape. */
  const OWN: Partial<ElementDef> = { bounds: () => [{ x: 0, y: 0 }], measures: () => [], render: () => [] };

  for (const kind of Object.keys(LINE)) {
    it(`a shapeless \`${kind}\` the built-in measures is refused, and a whole one is not`, () => {
      const src = HOUSE(LINE[kind]!);
      const shape = (p: ElementDef): (string | undefined)[] => errors(src, [p]).filter((c) => c === "E_PLUGIN_SHAPE");
      expect(shape(shapeless(kind))).toEqual(["E_PLUGIN_SHAPE"]);
      expect(shape(altered(kind, (r) => ({ ...r })))).toEqual([]);
    });
  }

  it("a plugin with its own `bounds` may resolve a column to a shape of its own; no fact reads a box off it", () => {
    const round = shapeless("column", undefined, OWN);
    const src = HOUSE(`${LINE.column}\n  keep on axis 1 x`);
    expect(run(src, [round]).filter((d) => d.code === "E_PLUGIN_SHAPE")).toEqual([]);
    expect(run(src, [round]).find((d) => d.code === "E_KEEP_MEASURE")!.message).toBe(
      "This column has no rectangle, so it has no centre to hold",
    );
    // The plan document has no row for it, and says so rather than losing it.
    const json = planToJson(HOUSE(LINE.column!), { plugins: [round] }) as any;
    expect(JSON.stringify(json)).not.toContain('"columns"');
    expect(JSON.stringify(json.dropped)).toContain('{"clause":"extension","count":1,"ids":["x"],"text":"column"}');
  });

  it("a dim, a route's points and a roof window are read by the facts, so their own `bounds` does not excuse them", () => {
    for (const kind of ["dim", "route", "roof_window"])
      expect(errors(HOUSE(LINE[kind]!), [shapeless(kind, undefined, OWN)]), kind).toContain("E_PLUGIN_SHAPE");
    // A route's kind is only the built-in drawing's (a plugin beacon on `route` leaves it out).
    const beacon = altered("route", ({ routeKind: _, ...r }) => r, OWN);
    expect(errors(HOUSE(LINE.route!), [beacon])).not.toContain("E_PLUGIN_SHAPE");
  });

  it("a route kind off the list is refused where the built-in draws it", () => {
    const bogus = altered("route", (r) => ({ ...r, routeKind: "bogus" }));
    const src = HOUSE(`  show route ped\n${LINE.route}`);
    expect(run(src, [bogus]).find((d) => d.code === "E_PLUGIN_SHAPE")!.message).toContain("`routeKind`");
  });
});

it("rejects words outside the resolved vocabularies without closing free-form fields", () => {
  for (const [kind, field] of [
    ["wall", "material"],
    ["door", "hinge"],
    ["door", "swing"],
    ["stair", "dir"],
    ["escalator", "dir"],
    ["section", "look"],
    ["fence", "style"],
    ["outdoor", "surface"],
  ] as const) {
    const gaps = pluginShapeGaps({ kind, id: "a", [field]: "sideways" }, kind, () => {});
    const fields = gaps?.map((g) => g.field);
    expect(fields, kind).toContain(field);
  }
  const src = plan("  wall id=w exterior thickness 200 { (0,0) (4000,0) }\n  door on w at 50% width 900");
  expect(errors(src, [altered("door", (r) => ({ ...r, hinge: "sideways" }))])).toEqual(["E_PLUGIN_SHAPE"]);
  expect(errors(src, [altered("wall", (r) => ({ ...r, material: "custom" }))])).toContain("E_PLUGIN_SHAPE");
  expect(errors(src, [altered("wall", (r) => ({ ...r, category: "custom" }))])).toEqual([]);
});

suite("an element the plugin froze is carried like any other", () => {
  const thing = (make: (id: string, at: any, span: any) => any, extra: Partial<ElementDef> = {}): ElementDef =>
    registerElement({
      kind: "thing",
      keyword: "thing",
      parse(ctx: ParseCtx) {
        const kw = ctx.eatKeyword("thing");
        return { kind: "thing", id: "", at: ctx.parsePoint(), line: kw.line } as any;
      },
      idPrefix: () => "thing",
      resolve: (n: any, ctx: ResolveCtx) => make(ctx.id, ctx.snapPt(ctx.evalPt(n.at)), n.span),
      bounds: (r: any) => [r.at, { x: r.at.x + 300, y: r.at.y + 300 }],
      render: () => [],
      ...extra,
    } as ElementDef);
  const ZONED = plan("  zone z {\n    thing (0,0)\n  }");
  const PLACED = plan(
    "  component k() {\n    zone z {\n      thing (0,0)\n    }\n  }\n  place k() as g at (1000,0) rotate 90",
  );

  it("derives each column once, after the room is placed, in root and instance coordinates", () => {
    const body = "    room id=a at (0,0) size 3000x3000\n    room id=b right-of a size 3000x3000";
    const calls: string[] = [];
    const plugin = altered("room", (r) => r, {
      yieldsElements: (r: any) => {
        calls.push(r.id);
        return [{ kind: "column", id: r.id + "_post", at: { ...r.at }, size: { w: 100, h: 100 } }];
      },
    });
    const src = plan(body + "\n  component pair() {\n" + body + "\n  }\n  place pair() as g at (8000,1000)");
    const ir = resolvePlan(src, { plugins: [plugin] }).ir!;
    expect(calls.sort()).toEqual(["a", "b", "g.a", "g.b"]);
    expect(ir.elements.find((e) => e.id === "b_post")).toMatchObject({ at: { x: 3000, y: 0 } });
    expect(ir.elements.find((e) => e.id === "g.b_post")).toMatchObject({ at: { x: 11000, y: 1000 } });
  });

  it("reads a settled field when deriving a child from a new kind", () => {
    const plugin = thing((id, at) => ({ kind: "thing", id, at }), {
      settle: (e: any) => {
        e.anchor = { x: 1200, y: 700 };
      },
      transform: (e: any, t) => ({ ...e, id: t.id, at: t.point(e.at), anchor: t.point(e.anchor) }),
      yieldsElements: (e: any) => [
        { kind: "column", id: "post", at: { x: e.anchor.x, y: e.anchor.y }, size: { w: 100, h: 100 } },
      ],
    });
    for (const src of [ZONED, PLACED]) {
      const ir = resolvePlan(src, { plugins: [plugin] }).ir!;
      const parent = ir.elements.find((e) => (e.kind as string) === "thing") as any;
      expect(parent.anchor).toEqual(src === ZONED ? { x: 1200, y: 700 } : { x: 300, y: 1200 });
      expect(ir.elements.find((e) => e.id === "post")).toMatchObject({ at: parent.anchor });
    }
  });

  for (const hook of ["yieldsWalls", "yieldsElements"] as const) {
    it(`treats a nullish ${hook} result as an empty list, at the root and after placement`, () => {
      const withList = (list: unknown) =>
        thing((id, at) => ({ kind: "thing", id, at }), {
          transform: (e, t) => ({ ...e, id: t.id }),
          [hook]: () => list,
        });
      for (const src of [ZONED, PLACED]) {
        const empty = run(src, [withList([])]);
        for (const value of [undefined, null]) expect(run(src, [withList(value)])).toEqual(empty);
      }
    });
  }

  it("checks the results of extension hooks before a consumer can read them", () => {
    const make = (id: string, at: any) => ({ kind: "thing", id, at });
    for (const hook of ["yieldsWalls", "yieldsElements"] as const) {
      for (const bad of [false, {}, [null], [{ kind: "wall", id: "w" }], new Array(1)]) {
        const plugin = thing(make, { [hook]: () => bad });
        const diags = run(ZONED, [plugin]);
        expect(diags.map((d) => d.code)).toEqual(["E_PLUGIN_SHAPE"]);
        expect(diags[0]!.message).toContain(hook);
      }
      expect(errors(ZONED, [thing(make, { [hook]: () => [] })])).toEqual([]);
    }
    const child = { kind: "route", id: "a", points: new Array(1), routeKind: "ped" };
    expect(errors(ZONED, [thing(make, { yieldsElements: () => [child as any] })])).toEqual(["E_PLUGIN_SHAPE"]);
    const alias = thing((id, at) => ({ kind: "column", id, at, size: { w: 300, h: 300 } }), {
      yieldsWalls: () => [null as any],
    });
    expect(errors(ZONED, [alias])).toEqual(["E_PLUGIN_SHAPE"]);
  });

  it("drops a wall and its hosted door when the final child list is invalid", () => {
    const src = plan("  wall id=w exterior thickness 200 { (0,0) (4000,0) }\n  door on w at 50% width 900");
    const plugin = altered("wall", (r) => r, { yieldsElements: () => [null as any] });
    expect(reports(src, [plugin])).toEqual(["E_PLUGIN_SHAPE"]);
    // The public resolver withholds the IR on any error. Inspect the surviving entries directly.
    const registry = createRegistry([plugin]);
    const linked = link(parse(src, registry).plan!, NULL_WORLD, registry);
    const { ir } = resolveAll(linked.plan, registry, NULL_WORLD);
    expect(ir.walls).toEqual([]);
    expect(ir.elements).toEqual([]);
  });

  it("checks an alias's derived walls only after the alias has settled", () => {
    const alias = thing((id, at) => ({ kind: "column", id, at, size: { w: 300, h: 300 } }), {
      settle: (el: any) => {
        el.anchor = el.at;
      },
      yieldsWalls: (el: any) => {
        // Reading a field set by settle used to throw here.
        const x = el.anchor.x;
        return x === 0 ? [] : [null as any];
      },
    });
    expect(errors(ZONED, [alias])).toEqual([]);
    expect(errors(ZONED.replace("(0,0)", "(100,0)"), [alias])).toEqual(["E_PLUGIN_SHAPE"]);
    expect(errors(PLACED, [alias])).toEqual([]);
  });

  it("allows a returned kind's hook to read an alias settled against the whole group", () => {
    const alias = thing((id, at) => ({ kind: "column", id, at, size: { w: 300, h: 300 } }), {
      settle: (el: any, own) => {
        el.anchor = (own[1] as any).at;
      },
    });
    const column = altered("column", (r) => r, {
      yieldsWalls: (el: any) => (el.anchor.x === 700 ? [] : [null as any]),
    });
    const src = plan("  thing (0,0)\n  thing (700,0)");
    expect(errors(src, [alias, column])).toEqual([]);
    expect(errors(src.replace("700", "800"), [alias, column])).toEqual(["E_PLUGIN_SHAPE", "E_PLUGIN_SHAPE"]);
  });

  it("keeps a door hosted on the wall yielded by a settled alias", () => {
    const wall = resolvePlan(plan("  wall id=w partition thickness 100 { (0,0) (3000,0) }")).ir!.walls[0]!;
    const alias = thing((id, at) => ({ kind: "column", id, at, size: { w: 300, h: 300 } }), {
      settle: (el: any) => {
        el.run = wall;
      },
      yieldsWalls: (el: any) => [{ ...el.run, points: el.run.points }],
    });
    const src = plan("  thing (0,0)\n  door on w at 50% width 900");
    expect(errors(src, [alias])).toEqual([]);
    expect(resolvePlan(src, { plugins: [alias] }).ir!.walls.map((w) => w.id)).toEqual(["w"]);
  });

  it("settles an alias against later furniture and reports only from the complete group", () => {
    const alias = thing((id, at) => ({ kind: "column", id, at, size: { w: 300, h: 300 } }), {
      settle(el: any, own, diag) {
        const target = own.find((x) => x.id === "bed1");
        if (!target) diag({ severity: "error", code: "E_PLUGIN_SHAPE", message: "Missing bed" });
        el.target = target?.id;
        el.visits = (el.visits ?? 0) + 1;
      },
      yieldsWalls: () => [],
    });
    const src = plan("  thing (0,0)\n  furniture bed id=bed1 at (700,0) size 1000x2000");
    const result = resolvePlan(src, { plugins: [alias] });
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.ir!.elements[0]).toMatchObject({ target: "bed1", visits: 1 });
    expect(errors(ZONED, [alias])).toEqual(["E_PLUGIN_SHAPE"]);
  });

  it("binds settlement to the definition while preparing and finishing an alias", () => {
    const alias = thing((id, at) => ({ kind: "column", id, at, size: { w: 300, h: 300 } }), {
      settle(el: any) {
        el.provider = this.kind;
      },
      yieldsWalls: (el: any) => (el.provider === "thing" ? [] : [null as any]),
    });
    expect(errors(ZONED, [alias])).toEqual([]);
    expect(resolvePlan(ZONED, { plugins: [alias] }).ir!.elements[0]).toMatchObject({ provider: "thing" });
  });

  it("shares the wall preparation list across a full storey of aliases", () => {
    const lists = new Set<readonly unknown[]>();
    const alias = thing((id, at) => ({ kind: "column", id, at, size: { w: 300, h: 300 } }), {
      settle: (el: any, own) => {
        lists.add(own);
        el.anchor = own[0]?.id;
      },
      yieldsWalls: () => [],
    });
    const src = plan("  thing (0,0)\n".repeat(5000));
    expect(compile(src, { plugins: [alias] }).diagnostics.map((d) => d.code)).toEqual([]);
    expect([...lists].map((list) => list.length)).toEqual([0, 5000]);
  }, 30_000);

  it("keeps a room refused only in a relative frame known by name in each ancestor", () => {
    const src = plan(`  component leaf() {
    room id=r at (0,0) size 3000x3000
  }
  component pair() {
    place leaf() as inner at (0,0) mirror x
    furniture bed in inner.r centered size 1000x1000
  }
  place pair() as outer at (1000,0) rotate 90
  furniture bed in outer.inner.r centered size 1000x1000`);
    const room = def("room");
    const plugin = altered("room", (r) => r, {
      transform: (el, t) => (t.id === "inner.r" ? (null as any) : room.transform!(el, t)),
    });
    expect(errors(src, [plugin])).toEqual(["E_PLUGIN_SHAPE"]);
    // The final sweep can silence follow-on diagnostics. Check the names
    // before that sweep, as plugins see them when they resolve a reference.
    const seen = new Set<string>();
    const reader = altered("furniture", (r) => r, {
      resolve(node: any, ctx) {
        const room = ctx.rooms.find((r) => r.id === node.room);
        if (room?._unplaced && room._errorValue) seen.add(room.id);
        return def("furniture").resolve(node, ctx);
      },
    });
    resolvePlan(src, { plugins: [plugin, reader] });
    expect([...seen]).toEqual(["inner.r", "outer.inner.r"]);
  });

  it("leaves no plan wall when a descendant is refused only in the relative frame", () => {
    const src = plan(`  component leaf() {
    wall id=w partition thickness 100 { (0,0) (3000,0) }
  }
  component pair() {
    place leaf() as inner at (0,0)
    wall id=other partition thickness 100 { (0,900) (3000,900) }
  }
  place pair() as outer at (1000,0) rotate 90`);
    const plugin = altered("wall", (r) => r, {
      transform: (el: any, t) =>
        t.id === "inner.w" ? (null as any) : { ...el, id: t.id, points: el.points.map(t.point) },
    });
    expect(errors(src, [plugin])).toEqual(["E_PLUGIN_SHAPE"]);
    const registry = createRegistry([plugin]);
    const linked = link(parse(src, registry).plan!, NULL_WORLD, registry);
    const { ir } = resolveAll(linked.plan, registry, NULL_WORLD);
    expect(ir.elements.map((e) => e.id)).toEqual(["outer.other"]);
    expect(ir.walls.map((w) => w.id)).toEqual(["outer.other"]);
    const named = src
      .replace("    wall id=other", "    door on inner.w at 50% width 900\n    wall id=other")
      .replace("rotate 90", "rotate 90\n  door on outer.inner.w at 50% width 900");
    const seen = new Set<string>();
    const reader = altered("door", (r) => r, {
      resolve(node: any, ctx) {
        if (ctx.unplacedWall?.(node.attach.wall)) seen.add(node.attach.wall);
        return def("door").resolve(node, ctx);
      },
    });
    resolvePlan(named, { plugins: [plugin, reader] });
    expect([...seen]).toEqual(["inner.w", "outer.inner.w"]);
  });

  it("checks a transform and the walls derived from a placed element", () => {
    const make = (id: string, at: any) => ({ kind: "thing", id, at });
    for (const bad of [null, "none", {}, { kind: "room", id: "r" }, { kind: "missing", id: "r" }]) {
      const plugin = thing(make, { transform: () => bad as any });
      expect(errors(PLACED, [plugin])).toEqual(["E_PLUGIN_SHAPE"]);
    }
    const placedWalls = thing(make, {
      transform: (el, t) => ({ ...el, id: t.id }),
      yieldsWalls: (el) => (el._instance ? [null as any] : []),
    });
    expect(errors(PLACED, [placedWalls])).toEqual(["E_PLUGIN_SHAPE"]);
  });

  it("walks a full list under the step meter and catches a malformed last child", () => {
    const plugin = thing((id, at) => ({ kind: "thing", id, at }), {
      yieldsElements: () => {
        const list = new Array(1_249_900).fill({ kind: "room", id: "a", at: { x: 0, y: 0 }, size: { w: 1, h: 1 } });
        list[list.length - 1] = null;
        return list;
      },
    });
    const out = compile(ZONED, { plugins: [plugin] });
    expect(out.diagnostics.map((d) => d.code)).toEqual(["E_PLUGIN_SHAPE"]);
    expect(out.diagnostics[0]!.message).toContain("yieldsElements[1249899]");
  }, 30000);

  it("charges the returned list before walking it", () => {
    const plugin = thing((id, at) => ({ kind: "thing", id, at }), {
      yieldsElements: () => new Array(5_000_001),
    });
    expect(compile(ZONED, { plugins: [plugin] }).diagnostics.map((d) => d.code)).toEqual(["E_STEP_LIMIT"]);
  }, 30000);

  it("in a zone, and in a zone of a turned instance, as each kind the core writes on", () => {
    for (const kind of ["column", "furniture", "room"]) {
      const frozen = thing((id, at, span) =>
        Object.freeze({ kind, id, at, size: { w: 300, h: 300 }, category: "table", span }),
      );
      for (const src of [ZONED, PLACED]) {
        expect(errors(src, [frozen]), kind).toEqual([]);
        const el = resolvePlan(src, { plugins: [frozen] }).ir!.elements.find((e) => e.kind === kind)!;
        expect(el._zone, kind).toBeDefined();
        expect(isPluginElement(el), kind).toBe(true);
      }
    }
  });

  it("a frozen result of a plugin's own `transform` is stamped with its instance", () => {
    const own = thing((id, at, span) => ({ kind: "thing", id, at, span }), {
      transform: (e: any, t: any) => Object.freeze({ ...e, at: t.point(e.at) }) as any,
    });
    expect(errors(PLACED, [own])).toEqual([]);
    const el = resolvePlan(PLACED, { plugins: [own] }).ir!.elements.find((e) => (e.kind as string) === "thing")!;
    expect(el._instance).toBe("g");
  });

  it("an opening registers on a frozen wall, authored or derived, and the plugin's object is untouched", () => {
    const originals: any[] = [];
    const freeze = (w: any): any => {
      Object.freeze(w.openings);
      originals.push(w);
      return Object.freeze(w);
    };
    const authored = plan("  wall id=w exterior thickness 200 { (0,0) (4000,0) }\n  door on w at 50% width 900");
    const derived = plan(`  zone z {
    room id=a at (0,0) size 3000x3000
    walls from rooms exterior 200 partition 100
    window on a.top at 1050 from start width 900
  }`);
    for (const [src, plugin] of [
      [authored, altered("wall", freeze)],
      [
        derived,
        altered("walls", (r) => {
          r._derivedWalls.forEach(freeze);
          return Object.freeze(r);
        }),
      ],
    ] as const) {
      const plain = resolvePlan(src, {}).ir!;
      expect(errors(src, [plugin])).toEqual([]);
      const ir = resolvePlan(src, { plugins: [plugin] }).ir!;
      const holes = (walls: readonly any[]): number => walls.reduce((n, w) => n + w.openings.length, 0);
      expect(holes(plain.walls)).toBe(1);
      expect(holes(ir.walls)).toBe(1);
      expect(holes(originals)).toBe(0);
      expect(compile(src, { plugins: [plugin], noCache: true }).svg).toBe(compile(src, { noCache: true }).svg);
    }
  });

  it("a frozen door beside its wall's line stands on it as a copy, and the plugin's object is untouched (RM9.520)", () => {
    const src = plan("  wall id=w exterior thickness 200 { (0,0) (4000,0) }\n  door id=n at (2000,90) width 900");
    for (const kind of ["door", "window", "opening"]) {
      const own: any[] = [];
      const plugin = altered(kind, (d) => {
        own.push(d);
        return Object.freeze(d);
      });
      const text = src.replace("door id", `${kind} id`);
      expect(errors(text, [plugin]), kind).toEqual([]);
      const ir = resolvePlan(text, { plugins: [plugin] }).ir!;
      const el = ir.elements.find((e) => e.id === "n") as any;
      expect([el.at, el._written], kind).toEqual([
        { x: 2000, y: 0 },
        { x: 2000, y: 90 },
      ]);
      expect(isPluginElement(el), kind).toBe(true);
      expect(
        ir.walls[0]!.openings.map((o) => o.at),
        kind,
      ).toEqual([{ x: 2000, y: 0 }]);
      expect(
        own.map((d) => [d.at, "_written" in d]),
        kind,
      ).toEqual(own.map(() => [{ x: 2000, y: 90 }, false]));
      expect(compile(text, { plugins: [plugin], noCache: true }).svg).toBe(compile(text, { noCache: true }).svg);
    }
  });

  /** `kind` frozen by a plugin that finds its own object again, in a `WeakMap`, when it measures and draws. */
  const remembering = (kind: string): ElementDef => {
    const mine = new WeakMap<object, true>();
    const own = (r: any): any => {
      if (!mine.has(r)) throw new Error(`not the ${kind} the plugin resolved`);
      return r;
    };
    const d = def(kind);
    return registerElement({
      ...d,
      resolve: (n: any, ctx: ResolveCtx) => {
        const r = Object.freeze(d.resolve(n, ctx));
        mine.set(r, true);
        return r;
      },
      bounds: (r: any) => d.bounds!(own(r)),
      render: (r: any, ctx: any) => d.render(own(r), ctx),
    });
  };
  const PAIR = `  room id=a at (0,0) size 3000x3000
  room id=b at (3000,0) size 3000x3000
  walls from rooms exterior 200 partition 100
`;

  it("stays the plugin's own object where the core writes nothing on it", () => {
    for (const [kind, body] of [
      ["outdoor", "  outdoor lawn at (0,0) size 3000x3000"],
      ["door", `${PAIR}  door on a.top at center width 900`],
      ["window", `${PAIR}  window on a.top width 900`],
      ["window", `${PAIR}  window on a.top at corner a.left width 900\n  window on a.left at corner a.top width 900`],
      ["opening", `${PAIR}  opening on a.top at center width 900`],
      ["column", "  column id=c at (0,0) size 300x300"],
    ] as const)
      expect(errors(plan(body), [remembering(kind)]), body).toEqual([]);
  });

  it("keeps the plugin's frozen room-edge door on a straight wall", () => {
    let original: unknown;
    const plugin = altered("door", (d) => {
      original = Object.freeze(d);
      return original;
    });
    const result = resolvePlan(plan(`${PAIR}  door on a.top at center width 900`), { plugins: [plugin] });
    expect(result.diagnostics).toEqual([]);
    const door = result.ir!.elements.find((e) => e.kind === "door");
    expect(door).toBeDefined();
    expect(door).toBe(original);
    expect(Object.isFrozen(door)).toBe(true);
  });

  it("draws a frozen door from the cut jambs at a curve-to-straight joint", () => {
    // The plugin supplies its own placement, so the core has no placement stamp to add.
    const plugin = altered("door", (d) => Object.freeze({ ...d, _placement: "relational" }));
    const arcs = (door: string) => {
      const src = plan(`  wall id=w exterior thickness 200 { (-1000,1000) arc (0,0) radius 1000 cw (4000,0) }
  ${door} at (0,0) width 1200 wall w`);
      const out = compile(src, { plugins: [plugin], noCache: true });
      expect(out.errors).toEqual([]);
      return out.scene!.nodes.filter((n) => n.layer === "doors" && n.prim.t === "arc");
    };
    // At x = -600 the curve reaches y = 1000 - sqrt(1000² - 600²). The other jamb is on y = 0.
    const left = { x: expect.closeTo(-600, 7), y: expect.closeTo(200, 7) };
    const right = { x: expect.closeTo(600, 7), y: expect.closeTo(0, 7) };
    expect(arcs("door")).toMatchObject([{ prim: { center: left, end: right } }]);
    expect(arcs("door double")).toMatchObject([{ prim: { center: left } }, { prim: { center: right } }]);
  });

  it("is copied where the core does write: an authored id, a rail read off the derived walls", () => {
    const frozen = (kind: string): ElementDef => altered(kind, (r) => Object.freeze(r));
    const lawn = plan("  outdoor id=yard lawn at (0,0) size 3000x3000");
    expect(errors(lawn, [frozen("outdoor")])).toEqual([]);
    const ir = resolvePlan(lawn, { plugins: [frozen("outdoor")] }).ir!;
    expect((ir.elements[0] as any)._idAuthored).toBe(true);
    const balcony = plan(`${PAIR}  outdoor balcony at (0,3100) size 3000x1500`);
    const rail = (plugins: ElementDef[]): unknown =>
      (resolvePlan(balcony, { plugins }).ir!.elements.find((e) => e.kind === "outdoor") as any).rail;
    expect(errors(balcony, [frozen("outdoor")])).toEqual([]);
    expect(rail([frozen("outdoor")])).toEqual(rail([]));
  });

  it("a frozen derived wall stays the plugin's own object until an opening or a stamp needs a copy", () => {
    let mine: any[] = [];
    const plugin = altered("walls", (r) => {
      for (const w of r._derivedWalls) Object.freeze(Object.freeze(w).openings);
      mine = r._derivedWalls;
      return r;
    });
    const walls = (body: string): readonly unknown[] => resolvePlan(plan(body), { plugins: [plugin] }).ir!.walls;
    const kept = (body: string): number => walls(body).filter((w) => mine.includes(w)).length;
    expect(kept(PAIR)).toBe(mine.length);
    expect(kept(`${PAIR}  door between a and b at center width 900`)).toBe(mine.length - 1);
    expect(kept(`  zone z {\n${PAIR}  }`)).toBe(0);
    // A frozen list on a wall left open is replaced on the wall itself.
    const open = altered("wall", (r) => ({ ...r, openings: Object.freeze([]) }));
    const src = plan("  wall id=w exterior thickness 200 { (0,0) (4000,0) }\n  door on w at 50% width 900");
    expect(errors(src, [open])).toEqual([]);
    expect(resolvePlan(src, { plugins: [open] }).ir!.walls[0]!.openings).toHaveLength(1);
  });
});
