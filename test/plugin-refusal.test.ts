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
import { describe as suite, expect, it } from "vitest";
import { resolvePlan } from "../src/analyze.js";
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
import { isPluginElement } from "../src/ir/side-tables.js";
import { pluginShapeGaps } from "../src/plugin-shape.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";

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
      expect(diags.filter((d) => d.severity === "error").map((d) => d.code)).toEqual(["E_PLUGIN_SHAPE"]);
      // A room really unknown is still reported.
      const typo = src.replace(line, line.replace(/\ba\b(?!t )/g, "zz"));
      expect(typo).not.toBe(src);
      expect(errors(typo, []).length).toBeGreaterThan(0);
    });
  }

  it("a room placed against it, and a room placed against that one, add no report", () => {
    const src = plan(`${ROOMS}  room id=b right-of a size 2000x2000\n  room id=d below b size 2000x2000`);
    expect(errors(src, [shapeless("room", "a")])).toEqual(["E_PLUGIN_SHAPE"]);
    // The same from inside an instance, whose rooms are placed in its own frame.
    const placed = plan(`  component k() {\n${ROOMS}    room id=b right-of a size 2000x2000\n  }
  place k() as g at (0,0) rotate 90`);
    expect(errors(placed, [shapeless("room", "a")])).toEqual(["E_PLUGIN_SHAPE"]);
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
      expect(errors(src, [shapeless("room")]), how).toEqual(["E_PLUGIN_SHAPE"]);
    }
  });

  it("on each storey of a multi-storey plan, one report per storey", () => {
    const level = (n: number): string => `  level ${n} {
    room id=a at (0,0) size 3000x3000
    furniture bed in a centered size 1000x1000
  }`;
    const codes = errors(plan(`${level(0)}\n${level(1)}`), [shapeless("room")]);
    expect(codes).toEqual(["E_PLUGIN_SHAPE", "E_PLUGIN_SHAPE"]);
  });

  it("a `keep` in an ancestor is told the room could not be placed, not that its id was never written", () => {
    const src = plan(`  component k() {
    room id=r at (0,0) size 3000x3000
  }
  place k() as g at (0,0)
  keep align g.r.left g.r.right`);
    const diags = run(src, [shapeless("room")]);
    expect(diags.filter((d) => d.severity === "error").map((d) => d.code)).toEqual(["E_PLUGIN_SHAPE", "E_KEEP_TARGET"]);
    expect(diags.find((d) => d.code === "E_KEEP_TARGET")!.message).toBe(
      "This keep names an element that could not be placed",
    );
    // An id nobody wrote is still said to be one.
    const typo = run(src.replaceAll("g.r.", "g.q."), [shapeless("room")]).find((d) => d.code === "E_KEEP_TARGET")!;
    expect(typo.message).not.toContain("could not be placed");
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
});
