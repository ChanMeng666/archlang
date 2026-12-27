/**
 * PS3.9 and RM3.1 — Plan JSON for a placed component.
 *
 * A storey that places an instance carries `components` (each body as one instance resolved it, in
 * LOCAL names and coordinates) and `instances` (the `place` frames), and marks every flattened
 * instance row with `instance`. `planJsonToArch` prints a `component` per body and a `place` per
 * instance, where its marked rows stand among the root rows, and skips the marked rows. PS3.9 built
 * the record for a component that derives its walls; RM3.1 carries every placed storey and prints
 * each `place` in its position. A payload with no `place` is unchanged.
 *
 * The law: JSON → arch compiles to the same SVG and `describe()`, the same `lint()` but for the
 * spans the printed source moved, and JSON → arch → JSON is stable, wherever the `place`s stand
 * among grouped root statements. The exhaustive form of it is `test/plan-json-place.test.ts`.
 */
import Ajv2020 from "ajv/dist/2020.js";
import { FURNITURE_ANCHORS, REL_DIRS } from "../src/ast.js";
import { resolvePlan } from "../src/resolve-full.js";
import { sha256 as sha } from "./helpers/digest.js";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint, makeVirtualWorld } from "../src/index.js";
import {
  PLAN_JSON_SCHEMA,
  planFromJson,
  planJsonToArch,
  planToJson,
  resolvedToJson,
  type PlanJson,
} from "../src/plan-json.js";
import { NULL_WORLD } from "../src/world.js";
import { planJsonArtifact } from "../src/cli/serialize.js";
import { flattened } from "./helpers/plan-json-flat.js";

const UNIT = `  component unit() {
    room id=liv at (0,0) size 5000x4000 label "Living" uses living
    room id=kit at (5000,0) size 3000x4000 label "Kitchen" uses kitchen
    room id=bed at (0,4000) size 5000x3000 label "Bed" uses bedroom
    walls from rooms exterior 200 partition 100 { open between liv and kit }
    door id=d between liv and bed at 800 from start width 900 swing in
    door id=f on bed.bottom at 1000 from start width 900 swing inward
    furniture id=tv tv_unit against liv.top offset 2000
    furniture id=sofa sofa at (1400,2600) size 2200x900 facing tv
  }
`;
const ROOT = `  room id=lobby at (0,8000) size 6000x2000 label "Lobby" uses hall
  wall id=lw exterior thickness 200 { (0,8000) (6000,8000) (6000,10000) (0,10000) close }
`;
const PLACES = `  place unit() as west at (0,0)
  place unit() as east at (20000,0) rotate 90 mirror x
`;
const plan = (body: string): string => `plan "Twin units" {\n  units mm\n${body}}\n`;
/** The law's form: root statements, then the component, then the `place`s. */
const TWINS = plan(ROOT + UNIT + PLACES);

const noSpans = (src: string): unknown => lint(src).map(({ span: _s, fixes: _f, relatedSpans: _r, ...d }) => d);
const facts = (src: string) => ({
  svg: sha(compile(src).svg ?? ""),
  describe: sha(JSON.stringify(describe(src))),
  lint: noSpans(src),
});
const json = (src: string): PlanJson => {
  const r = planToJson(src);
  expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return r.json!;
};
const arch = (j: unknown): string => {
  const r = planJsonToArch(j);
  expect(r.diagnostics).toEqual([]);
  return r.source!;
};

suite("PS3.9 — a placed component that derives its walls round-trips through Plan JSON", () => {
  it("compiles back to the same SVG, describe() and lint(), and JSON → arch → JSON is stable", {
    timeout: 60_000,
  }, () => {
    expect(compile(TWINS).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const payload = json(TWINS);
    const source = arch(payload);
    expect(facts(source)).toEqual(facts(TWINS));
    expect(json(source)).toEqual(payload);
    // what it printed: the root rows, one parameterless component, two places
    expect(source).toContain(
      "  component unit() {\n    walls from rooms exterior 200 partition 100 { open between liv and kit }\n",
    );
    expect(source).toContain(
      "  place unit() as west at (0,0)\n  place unit() as east at (20000,0) rotate 90 mirror x\n",
    );
    expect(source).not.toContain("west.");
    // planFromJson takes the same road
    expect(planFromJson(payload).diagnostics).toEqual([]);
  });

  it("carries the body's statements as written, in local names, and never its derived walls", () => {
    const { components, instances } = json(TWINS);
    expect(instances).toEqual([
      { name: "west", component: "unit", at: { x: 0, y: 0 } },
      {
        name: "east",
        component: "unit",
        at: { x: 20000, y: 0 },
        rotate: 90,
        mirror: "x",
      },
    ]);
    expect(components?.map((c) => c.name)).toEqual(["unit"]);
    const body = components![0]!.body;
    expect(body.rooms.map((r) => r.id)).toEqual(["liv", "kit", "bed"]);
    expect(body.walls).toEqual([]);
    expect(body.walls_from_rooms).toEqual({
      exterior: 200,
      partition: 100,
      open: [{ between: ["liv", "kit"] }],
    });
    // the derived opening is the clause, never a row
    expect(body.openings.map((o) => o.id)).toEqual(["d", "f"]);
    expect(body.openings[0]!.relation).toEqual({
      between: ["liv", "bed"],
      at: "800 from start",
    });
    expect(body.openings[1]!.relation).toEqual({
      edge: "bed.bottom",
      at: "1000 from start",
    });
    expect(body.openings[1]!.swing_building).toBe("inward");
    expect(body.furniture.map((f) => [f.id, f.against_edge, f.facing])).toEqual([
      ["tv", "liv.top", undefined],
      ["sofa", undefined, "tv"],
    ]);
    // a body is local: no row of it names an instance or carries a frame's reflection
    for (const rows of [body.rooms, body.openings, body.furniture])
      for (const r of rows as unknown as Array<Record<string, unknown>>) {
        expect(r.instance).toBeUndefined();
        expect(r.mirror).toBeUndefined();
      }
  });

  it("keeps the flattened rows for a geometry reader: the ungated projection's rows, plus `instance`", () => {
    const payload = json(TWINS);
    const ungated = resolvedToJson(resolvePlan(TWINS).ir!);
    const unmark = (rows: unknown[] | undefined) =>
      (rows ?? []).map((r) => {
        const { instance: _i, ...rest } = r as Record<string, unknown>;
        return rest;
      });
    for (const key of ["rooms", "walls", "openings", "furniture"] as const)
      expect(unmark(payload[key])).toEqual(ungated[key]);
    expect(payload.edges).toEqual(ungated.edges);
    expect(payload.input_graph).toEqual(ungated.input_graph);
    // only the instance rows are marked, each by its own instance
    expect(payload.rooms.map((r) => [r.id, r.instance])).toEqual([
      ["lobby", undefined],
      ["west.liv", "west"],
      ["west.kit", "west"],
      ["west.bed", "west"],
      ["east.liv", "east"],
      ["east.kit", "east"],
      ["east.bed", "east"],
    ]);
    expect(payload.walls.map((w) => [w.id, w.instance])).toEqual([["lw", undefined]]);
    // a reflected instance's flattened rows keep `mirror: true`; skipped on input, never refused
    expect(payload.furniture.filter((f) => f.instance === "east").every((f) => f.mirror === true)).toBe(true);
  });

  it("prints an arg-taking component parameterless: the body is the resolved instance", () => {
    const src = plan(
      ROOT +
        '  component box(w) {\n    room id=a at (0,0) size w x 3000 label "A" uses living\n    room id=b at (w,0) size 3000x3000 label "B" uses kitchen\n    walls from rooms exterior 200 partition 100\n  }\n' +
        "  place box(4000) as p at (10000,0)\n  place box(4000) as q at (20000,0) mirror y\n",
    );
    expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const source = arch(json(src));
    expect(source).toContain(
      "  component box() {\n    walls from rooms exterior 200 partition 100\n    room id=a at (0,0) size 4000x3000",
    );
    expect(facts(source)).toEqual(facts(src));
  });

  it("a plan that places before its root statements comes back in that order (RM3.1, PS3.13)", () => {
    // This was the LIMIT pin: every `place` printed after the root rows, so this plan came back in
    // the grouped order, its rooms drawn in another order within their layer.
    const early = plan(UNIT + PLACES + ROOT);
    const source = arch(json(early));
    expect(source).toContain("  place unit() as east at (20000,0) rotate 90 mirror x\n  room id=lobby ");
    expect(facts(source)).toEqual(facts(early));
    expect(json(source)).toEqual(json(early));
    // The two orders are two drawings, and each comes back as itself.
    expect(facts(early).svg).not.toBe(facts(TWINS).svg);
    expect(json(early).rooms.map((r) => r.id)[0]).toBe("west.liv");
    expect(json(source).rooms.map((r) => r.id)[0]).toBe("west.liv");
    // A `place` between two root statements stays between them.
    const [west, east] = PLACES.split("\n") as [string, string];
    const between = plan(`${UNIT}${west}\n${ROOT}${east}\n`);
    const back = arch(json(between));
    expect(back.indexOf("place unit() as west")).toBeLessThan(back.indexOf("room id=lobby"));
    expect(back.indexOf("room id=lobby")).toBeLessThan(back.indexOf("place unit() as east"));
    expect(facts(back)).toEqual(facts(between));
  });
});

suite("PS3.9 — the schema declares every key the payload writes", () => {
  type S = { properties?: Record<string, S>; items?: S; $ref?: string };
  const root = PLAN_JSON_SCHEMA as unknown as S;
  const deref = (s: S): S => (s.$ref ? root.properties![s.$ref.replace("#/properties/", "")]! : s);
  const within = (value: unknown, schema: S, path: string): void => {
    const s = deref(schema);
    if (Array.isArray(value)) for (const [i, v] of value.entries()) within(v, s.items ?? {}, `${path}/${i}`);
    else if (value !== null && typeof value === "object" && s.properties)
      for (const [k, v] of Object.entries(value)) {
        expect(Object.keys(s.properties), `${path}/${k}`).toContain(k);
        within(v, s.properties[k]!, `${path}/${k}`);
      }
  };
  it("components, instances, bodies and the `instance` markers", () => {
    within(json(TWINS), root, "");
  });
});

suite("RM3.1 — every placed storey carries its components; a payload with no `place` is unchanged", () => {
  it("a placed plan whose components draw their walls carries them, and its flattened rows are the ungated ones", () => {
    const src = plan(
      '  component c() {\n    wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }\n    room id=r at (0,0) size 4000x3000 label "Room"\n  }\n  place c() as a at (4000,0)\n',
    );
    const j = json(src);
    expect(j.instances).toEqual([{ name: "a", component: "c", at: { x: 4000, y: 0 } }]);
    expect(j.components?.map((c) => [c.name, c.body.walls.map((w) => w.id), c.body.rooms.map((r) => r.id)])).toEqual([
      ["c", ["w"], ["r"]],
    ]);
    expect(j.walls.map((w) => [w.id, w.instance])).toEqual([["a.w", "a"]]);
    expect(flattened(j)).toEqual(resolvedToJson(resolvePlan(src).ir!));
    expect(planToJson(src).dropped).toBeUndefined();
    expect(facts(arch(j))).toEqual(facts(src));
  });

  it("a plan with no `place` carries no components, a root `walls from rooms` or not", () => {
    const j = json(plan("  room id=a at (0,0) size 4000x3000\n  walls from rooms exterior 200 partition 100\n"));
    expect("components" in j || "instances" in j).toBe(false);
    expect(j.walls_from_rooms).toEqual({ exterior: 200, partition: 100 });
    // A component that is declared and never placed draws nothing, and is not carried.
    const unplaced = plan(
      "  component c() {\n    room id=r at (0,0) size 4000x3000\n  }\n  room id=a at (0,0) size 4000x3000\n",
    );
    expect(json(unplaced)).toEqual(resolvedToJson(resolvePlan(unplaced).ir!));
    expect("components" in json(unplaced)).toBe(false);
  });
});

suite("RM3.1 — a component placed with different arguments is carried as `variants`", () => {
  const BOX =
    "  component box(w) {\n    room id=a at (0,0) size w x 3000\n    walls from rooms exterior 200 partition 100\n  }\n";
  const src = plan(
    `${ROOT}${BOX}  place box(4000) as p at (0,0)\n  place box(5000) as q at (10000,0)\n  place box(4000) as r at (20000,0)\n`,
  );

  it("one record per component, each instance naming the body it resolved to", () => {
    const { components, instances } = json(src);
    expect(components?.map((c) => [c.name, c.body.rooms[0]!.width, c.variants?.map((b) => b.rooms[0]!.width)])).toEqual(
      [["box", 4000, [5000]]],
    );
    expect(instances?.map((p) => [p.name, p.component, p.variant])).toEqual([
      ["p", "box", undefined],
      ["q", "box", 1],
      ["r", "box", undefined],
    ]);
  });

  it("comes back as one component that selects a body, the same drawing and facts, and says so", () => {
    expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const source = arch(json(src));
    expect(source).toContain("  component box(variant) {\n    if variant < 1 {\n");
    expect(source).toContain(
      "    if variant >= 1 {\n      walls from rooms exterior 200 partition 100\n      room id=a at (0,0) size 5000x3000\n    }\n",
    );
    expect(source).toContain(
      "  place box(0) as p at (0,0)\n  place box(1) as q at (10000,0)\n  place box(0) as r at (20000,0)\n",
    );
    expect(facts(source)).toEqual(facts(src));
    expect(json(source)).toEqual(json(src));
    // Every instance keeps the component's name, which `describe().instances` reports.
    expect((describe(source).instances ?? []).map((p) => p.component)).toEqual(["box", "box", "box"]);
    // Reported: the parameters do not come back, and a rule that reads whether two elements are
    // ONE statement's reads two bodies' statements.
    expect(planToJson(src).dropped).toEqual([{ clause: "component arguments", count: 3, ids: ["p", "q", "r"] }]);
    expect(planToJson(source).dropped).toEqual(planToJson(src).dropped);
  });

  it("what the report is for: two bodies' `dim`s are two statements to `W_DIM_OVERLAP`", () => {
    // Two instances of one `dim` statement are never held against each other; printed as two
    // bodies they are two statements, and the rule reads them.
    const dims = plan(
      "  component c(w) {\n    wall id=k exterior thickness 200 { (0,0) (w,0) (w,3000) (0,3000) close }\n    dim (0,3400)->(w,3400) offset 300\n  }\n  place c(4000) as a at (6000,0)\n  place c(5000) as b at (12000,0) mirror x\n",
    );
    const overlap = (s: string): number => lint(s).filter((d) => d.code === "W_DIM_OVERLAP").length;
    expect(overlap(dims)).toBe(0);
    expect(overlap(arch(json(dims)))).toBe(1);
    expect(compile(arch(json(dims))).svg).toBe(compile(dims).svg);
    expect(planToJson(dims).dropped?.map((d) => d.clause)).toContain("component arguments");
  });
});

suite("PS3.9 — E_JSON_DERIVED_IN_INSTANCE, for the two shapes the record cannot carry", () => {
  const refused = (src: string, world = NULL_WORLD) => {
    expect(compile(src, { world }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const r = planToJson(src, { world });
    expect(r.json).toBeUndefined();
    const d = r.diagnostics.filter((x) => x.code === "E_JSON_DERIVED_IN_INSTANCE");
    expect(d).toHaveLength(1);
    return d[0]!;
  };
  const DERIVES = "    room id=a at (0,0) size 4000x3000\n    walls from rooms exterior 200 partition 100\n";

  it("(a) a nested place: one level of instances", () => {
    const src = plan(
      `  component inner() {\n${DERIVES}  }\n  component outer() {\n    place inner() as i at (0,0)\n  }\n  place outer() as o at (0,0)\n`,
    );
    const d = refused(src);
    expect(d.message).toContain('"o.i"');
    expect(d.message).toContain('nests a `place` ("o.i")');
    expect(src.slice(d.span!.start, d.span!.end)).toBe("walls from rooms exterior 200 partition 100");
    // `compile -f json` reports it as a user-source error, not an internal failure
    const art = planJsonArtifact(src, NULL_WORLD, "all", [], []);
    expect(art.error).toBeUndefined();
    expect(art.diagnostics.map((x) => x.code)).toEqual(["E_JSON_DERIVED_IN_INSTANCE"]);
  });

  it("(b) a component that comes in through an import", () => {
    const world = makeVirtualWorld({
      "lib.arch": `plan "lib" {\n  units mm\n  component unit() {\n${DERIVES}  }\n}\n`,
    });
    const src = `plan "p" {\n  units mm\n  import "lib.arch": unit\n  place unit() as west at (0,0)\n}\n`;
    const d = refused(src, world);
    expect(d.message).toContain('component "unit" comes in through an `import`');
    expect(d.file).toBe("lib.arch");
  });
});

suite("RM3.1 — the same two shapes without derived walls stay flattened, and `dropped` says `place`", () => {
  const DRAWN =
    "    wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }\n    room id=a at (0,0) size 4000x3000\n";
  const flat = (src: string, world = NULL_WORLD, ids: string[]): void => {
    const r = planToJson(src, { world });
    expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect("components" in r.json! || "instances" in r.json!).toBe(false);
    expect(r.json!.rooms.every((x) => !("instance" in x))).toBe(true);
    expect(r.dropped).toEqual([{ clause: "place", count: ids.length, ids }]);
    // The flattened rows hold the whole drawing; the way back refuses their dotted ids by path.
    const back = planFromJson(r.json);
    expect(back.source).toBeUndefined();
    expect(back.diagnostics.every((d) => d.code === "E_JSON_SCHEMA" && /\/id: /.test(d.message))).toBe(true);
  };

  it("a nested place", () => {
    flat(
      plan(
        `  component inner() {\n${DRAWN}  }\n  component outer() {\n    place inner() as i at (0,0)\n  }\n  place outer() as o at (0,0)\n`,
      ),
      NULL_WORLD,
      ["o.i"],
    );
  });

  it("an imported component", () => {
    const world = makeVirtualWorld({ "lib.arch": `plan "lib" {\n  units mm\n  component unit() {\n${DRAWN}  }\n}\n` });
    flat(`plan "p" {\n  units mm\n  import "lib.arch": unit\n  place unit() as west at (0,0)\n}\n`, world, ["west"]);
  });
});

suite("placed frames and their geometry (RM9.648)", () => {
  const leaf = "component c() { room id=r at (0,0) size 1000x1000 }\n";
  const wrapper = (direct: string) => leaf + `component w() { place c() as q at (100,0)${direct} }\n`;
  const place = "place w() as p at (0,0) rotate 90";
  const parent = { name: "p", component: "w", at: { x: 0, y: 0 }, rotate: 90 };
  const child = { name: "p.q", component: "c", at: { x: 0, y: 100 }, rotate: 90 };

  // Whole planToJson results measured on 6b7a5e543. Geometry still follows the
  // first direct element, including the order of the flattened place losses.
  it.each([
    ["", ["p.q", "m.q"], "291ead70986025189983c4879b24d4d5d3d9597927537d3cd4b2354624185ac0"],
    [
      " room id=t at (2000,0) size 1000x1000",
      ["p.q", "p", "m.q", "m"],
      "efd6fee9b452bcce973a6a2de94e5f3958683e3dd47423d36b4834b14b15c8df",
    ],
  ] as const)("lists the parent before its child with direct content %j", (direct, ids, digest) => {
    const src = `plan "p" {\n${wrapper(direct)}${place}\nplace w() as m at (6000,0) mirror x\n}`;
    const summary = describe(src, { facts: ["provenance"] });
    expect(summary.ok).toBe(true);
    expect(summary.instances).toEqual([
      parent,
      child,
      { name: "m", component: "w", at: { x: 6000, y: 0 }, rotate: 0, mirror: "x" },
      { name: "m.q", component: "c", at: { x: 5900, y: 0 }, rotate: 0, mirror: "x" },
    ]);
    expect(summary.provenance?.instances?.map((i) => [i.name, i.how])).toEqual([
      ["p", "literal"],
      ["p.q", "literal"],
      ["m", "literal"],
      ["m.q", "literal"],
    ]);
    const out = planToJson(src);
    expect(out.json?.rooms.map((r) => r.id)).toEqual(direct ? ["p.q.r", "p.t", "m.q.r", "m.t"] : ["p.q.r", "m.q.r"]);
    expect(out.dropped).toEqual([{ clause: "place", count: ids.length, ids }]);
    expect(sha(JSON.stringify(out))).toBe(digest);
    // Nested, dotted ids still cannot be declared by the reader.
    const back = planFromJson(out.json);
    expect(back.source).toBeUndefined();
    expect(back.diagnostics.map((d) => d.code)).toEqual(ids.map(() => "E_JSON_SCHEMA"));
  });

  it("starts a fresh list for the same aliases upstairs", () => {
    const s = describe(plan(wrapper("") + `level 1 { ${place} } level 2 { place w() as p at (1000,0) }`));
    expect(s.ok).toBe(true);
    expect(s.levels?.map((l) => l.instances)).toEqual([
      [parent, child],
      [
        { ...parent, at: { x: 1000, y: 0 }, rotate: 0 },
        { ...child, at: { x: 1100, y: 0 }, rotate: 0 },
      ],
    ]);
  });

  it("charges repeated component names even when every placed body is empty", () => {
    const name = "c".repeat(60_000);
    const src = (n: number) =>
      plan(
        `component ${name}() {}\ncomponent w() { place ${name}() as q at (0,0) }\n` +
          Array.from({ length: n }, (_, i) => `place w() as p${i} at (0,0)\n`).join(""),
      );
    expect(describe(src(80)).instances).toHaveLength(160);
    expect(compile(src(84)).diagnostics.map((d) => d.code)).toContain("E_STEP_LIMIT");
  }, 30_000);

  it("an empty first placement leaves the drawable sibling in the document", () => {
    const src = `plan "p" {\n${leaf}component blank() {}\nplace blank() as skip at (0,0)\nplace c() as a at (2000,0)\n\n}`;
    const out = planToJson(src);
    expect(sha(JSON.stringify(out))).toBe("d6d156eb458700dbe8636920732c3cac62eadbe2b02756ab73f5e2a37f3fb07d");
    expect(out.dropped).toEqual([{ clause: "place", count: 1, ids: ["skip"] }]);
    expect(out.json?.instances?.map((p) => p.name)).toEqual(["a"]);
    const back = arch(out.json);
    const original = describe(src);
    expect(original.instances?.map((p) => p.name)).toEqual(["skip", "a"]);
    expect(describe(back)).toEqual({
      ...original,
      instances: original.instances!.slice(1),
      zones: original.zones!.slice(1),
    });
    expect(compile(src).svg).toBeDefined();
    expect(compile(back).svg).toBe(compile(src).svg);
    expect(noSpans(back)).toEqual(noSpans(src));
  });
});

suite("PS3.9 — validating `components` and `instances` on input", () => {
  const payload = (): Record<string, unknown> => JSON.parse(JSON.stringify(json(TWINS))) as Record<string, unknown>;
  const codesAt = (j: unknown): string[] =>
    planJsonToArch(j).diagnostics.map((d) => `${d.code} ${d.message.replace(/^plan JSON (\S*):.*$/, "$1")}`);

  const valid = new Ajv2020({ strict: false }).compile(PLAN_JSON_SCHEMA);
  const empty = { rooms: [], walls: [], furniture: [], openings: [] };
  const root = { ...empty, plan: "p", rooms: [{ id: "r", x: 0, y: 0, width: 4500, height: 3500 }] };
  const instance = { component: "unit", name: "a", at: { x: 5000, y: 0 } };
  const wall = {
    points: [
      { x: 0, y: 0 },
      { x: 4000, y: 0 },
    ],
  };
  const bed = { category: "bed", x: 100, y: 150 };
  const good = { ...empty, furniture: [bed] };
  const door = (fields: object) => ({
    ...empty,
    walls: [wall],
    openings: [{ kind: "door", width: 900, x: 2000, y: 0, ...fields }],
  });
  const lift = (lift_high: unknown) => door({ door_kind: "garage", head: 2100, lift: "high", lift_high });

  it.each([
    ["open", door({ open: 0 }), true, "E_DOOR_KIND_CLAUSE"],
    ["slide", door({ slide: "left" }), true, "E_DOOR_KIND_CLAUSE"],
    ["hinged", door({ door_kind: "hinged", open: 0 }), true, "E_DOOR_KIND_CLAUSE"],
    ["wall category", { ...empty, walls: [{ ...wall, category: "id" }] }, true, "E_PARSE"],
    [
      "fixture category",
      { ...empty, furniture: [{ ...bed, category: "id", width: 1000, height: 1200 }] },
      true,
      "E_PARSE",
    ],
    ["low lift", lift(0), false, "E_DOOR_LIFT"],
    ["high lift", lift(100001), false, "E_DOOR_LIFT"],
    ["rotation", { ...empty, furniture: [{ ...bed, rotate: 45 }] }, false, "E_FURN_ROTATE"],
  ] as const)("leaves %s to the compiler only when the body is placed", (_name, body, schemaAccepts, code) => {
    const bad = { name: "unit", body };
    const other = { name: "other", body: good };
    const alternate = { name: "unit", body: good, variants: [body] };
    const second = { ...instance, variant: 1 };
    const bare = compile(arch(root)).svg;
    const placed = compile(arch({ ...root, components: [{ name: "unit", body: good }], instances: [instance] })).svg;
    expect(bare).toContain("<svg");
    expect(placed).toContain("<svg");
    expect(placed).not.toBe(bare);
    for (const [doc, svg] of [
      [{ ...root, components: [bad], instances: [] }, bare],
      [{ ...root, components: [bad, other], instances: [{ ...instance, component: "other" }] }, placed],
      [{ ...root, components: [alternate], instances: [instance] }, placed],
      [{ ...root, components: [{ ...bad, variants: [good] }], instances: [second] }, placed],
    ] as const) {
      expect(valid(doc)).toBe(schemaAccepts);
      const read = planFromJson(doc);
      expect(read.diagnostics).toEqual([]);
      expect(compile(read.source!).svg).toBe(svg);
    }
    for (const doc of [
      { ...root, components: [bad], instances: [instance] },
      { ...root, components: [alternate], instances: [instance, { ...second, name: "b" }] },
    ]) {
      expect(valid(doc)).toBe(schemaAccepts);
      const drawn = compile(arch(doc));
      expect(drawn.diagnostics.filter((d) => d.severity === "error").map((d) => d.code)).toContain(code);
    }
  });

  it("still validates the types of fields in unplaced components", () => {
    for (const [body, path] of [
      [door({ open: "0" }), "openings/0/open"],
      [door({ slide: 1 }), "openings/0/slide"],
      [lift("1"), "openings/0/lift_high"],
      [{ ...empty, walls: [{ ...wall, category: 42 }] }, "walls/0/category"],
      [{ ...empty, furniture: [{ ...bed, rotate: "45" }] }, "furniture/0/rotate"],
    ] as const) {
      const doc = { ...root, components: [{ name: "unit", body }], instances: [] };
      expect(valid(doc)).toBe(false);
      expect(codesAt(doc)).toEqual([`E_JSON_SCHEMA /components/0/body/${path}`]);
    }
  });

  const compounds = [...REL_DIRS, ...FURNITURE_ANCHORS].filter((word) => word.includes("-"));

  it.each(compounds)("reads %s as both a component and an instance name", (word) => {
    for (const [component, name] of [
      [word, "west"],
      ["unit", word],
    ] as const) {
      const src = plan(
        `  component ${component}() { room id=r at (0,0) size 4000x3000 label "客厅" }\n` +
          `  place ${component}() as ${name} at (0,0)\n  place ${component}() as east at (9000,0) rotate 90 mirror x\n`,
      );
      const doc = json(src);
      expect(valid(doc)).toBe(true);
      expect(doc.rooms[0]).toMatchObject({ id: `${name}.r`, instance: name });
      const source = arch(doc);
      expect(source).toContain(`place ${component}() as ${name} at (0,0)`);
      expect(compile(source).errors).toEqual([]);
      expect(compile(source).svg).toBe(compile(src).svg);
    }
  });

  it.each(["a-b", "a.b"])("checks the word shape of %s beyond the schema's string type", (name) => {
    for (const key of ["components", "instances"]) {
      const doc = payload();
      (doc[key] as { name: string }[])[0]!.name = name;
      expect(valid(doc)).toBe(true);
      expect(codesAt(doc)).toContain(`E_JSON_SCHEMA /${key}/0/name`);
      expect(planJsonToArch(doc).source).toBeUndefined();
    }
  });

  it("refuses each malformed record by its JSON path", () => {
    const p1 = payload();
    delete p1.instances;
    expect(codesAt(p1)).toContain("E_JSON_SCHEMA /components");
    const p2 = payload();
    (p2.instances as Array<Record<string, unknown>>)[0]!.component = "nope";
    expect(codesAt(p2)).toContain("E_JSON_SCHEMA /instances/0/component");
    const p3 = payload();
    (p3.instances as Array<Record<string, unknown>>)[1]!.name = "west";
    expect(codesAt(p3)).toContain("E_JSON_SCHEMA /instances/1/name");
    const p4 = payload();
    (p4.instances as Array<Record<string, unknown>>)[0]!.name = "o.i";
    expect(codesAt(p4)).toContain("E_JSON_SCHEMA /instances/0/name");
    const p5 = payload();
    (p5.instances as Array<Record<string, unknown>>)[0]!.rotate = 45;
    expect(codesAt(p5)).toContain("E_JSON_SCHEMA /instances/0/rotate");
    const p6 = payload();
    (p6.rooms as Array<Record<string, unknown>>)[1]!.instance = "north";
    expect(codesAt(p6)).toContain("E_JSON_SCHEMA /rooms/1/instance");
    const p7 = payload();
    const body = (
      p7.components as Array<{
        body: { rooms: Array<Record<string, unknown>> };
      }>
    )[0]!.body;
    body.rooms[0]!.instance = "west";
    expect(codesAt(p7)).toContain("E_JSON_SCHEMA /components/0/body/rooms/0/instance");
    const p8 = payload();
    (p8.components as Array<{ body: Record<string, unknown> }>)[0]!.body.walls_from_rooms = {
      exterior: 0,
      partition: 100,
    };
    expect(codesAt(p8)).toContain("E_JSON_SCHEMA /components/0/body/walls_from_rooms/exterior");
    // a marked row without any `instances` names nothing
    const p9 = payload();
    delete p9.components;
    delete p9.instances;
    expect(codesAt(p9)).toContain("E_JSON_SCHEMA /rooms/1/instance");
    // a body missing an array the schema requires
    const p10 = payload();
    delete (p10.components as Array<{ body: Record<string, unknown> }>)[0]!.body.furniture;
    expect(codesAt(p10)).toContain("E_JSON_SCHEMA /components/0/body/furniture");
    // names the lexer cannot read are refused with a path, never by the parser
    const p11 = payload();
    (p11.instances as Array<Record<string, unknown>>)[0]!.name = "west-wing";
    expect(codesAt(p11)).toContain("E_JSON_SCHEMA /instances/0/name");
    const p12 = payload();
    (p12.components as Array<Record<string, unknown>>)[0]!.name = "my-unit";
    expect(codesAt(p12)).toContain("E_JSON_SCHEMA /components/0/name");
    // `variant` counts the component's `variants` from 1; a body there is held to the body's shape
    const p13 = payload();
    (p13.instances as Array<Record<string, unknown>>)[0]!.variant = 1;
    expect(codesAt(p13)).toContain("E_JSON_SCHEMA /instances/0/variant");
    const p14 = payload();
    const unit = (p14.components as Array<Record<string, unknown>>)[0]!;
    unit.variants = [unit.body, {}];
    (p14.instances as Array<Record<string, unknown>>)[0]!.variant = 0;
    (p14.instances as Array<Record<string, unknown>>)[1]!.variant = 3;
    expect(codesAt(p14)).toEqual(
      expect.arrayContaining([
        "E_JSON_SCHEMA /components/0/variants/1/rooms",
        "E_JSON_SCHEMA /instances/0/variant",
        "E_JSON_SCHEMA /instances/1/variant",
      ]),
    );
    const p15 = payload();
    (p15.components as Array<Record<string, unknown>>)[0]!.variants = {};
    expect(codesAt(p15)).toContain("E_JSON_SCHEMA /components/0/variants");
  });

  it("refuses a root row marked by mistake: its id is not in the instance (S1)", () => {
    const p = payload();
    const rooms = p.rooms as Array<Record<string, unknown>>;
    expect(rooms[0]!.id).toBe("lobby");
    rooms[0]!.instance = "west";
    const r = planJsonToArch(p);
    expect(r.source).toBeUndefined();
    expect(r.diagnostics.map((d) => d.code)).toEqual(["E_JSON_SCHEMA"]);
    expect(r.diagnostics[0]!.message).toContain("/rooms/0/instance");
    // every marked kind with an id is checked, not only rooms
    for (const key of ["walls", "openings", "furniture"] as const) {
      const q = payload();
      const row = (q[key] as Array<Record<string, unknown>>).find((x) => x.instance === undefined) ?? {
        ...(q[key] as Array<Record<string, unknown>>)[0],
        id: "root_one",
      };
      const list = q[key] as Array<Record<string, unknown>>;
      if (!list.includes(row)) list.push(row);
      row.instance = "east";
      expect(codesAt(q).some((c) => c.startsWith(`E_JSON_SCHEMA /${key}/`) && c.endsWith("/instance"))).toBe(true);
    }
  });

  it("ignores an edit to a flattened row: it is regenerated from its component", () => {
    const p = payload();
    const row = (p.rooms as Array<Record<string, unknown>>).find((r) => r.id === "west.liv")!;
    row.x = 99999;
    row.label = "Moved";
    expect(planJsonToArch(p).diagnostics).toEqual([]);
    expect(arch(p)).toBe(arch(json(TWINS)));
  });

  it("a body row's `mirror: true` prints as the piece's own clause", () => {
    const p = payload();
    const body = (
      p.components as Array<{
        body: { furniture: Array<Record<string, unknown>> };
      }>
    )[0]!.body;
    body.furniture[0]!.mirror = true;
    const back = planJsonToArch(p);
    expect(back.diagnostics.map((d) => d.code)).not.toContain("E_JSON_MIRROR");
    expect(back.source).toContain(" mirror");
  });

  it("still refuses the scripting keys it cannot carry", () => {
    for (const k of ["imports", "let", "for", "if", "component"])
      expect(codesAt({ ...payload(), [k]: [] })).toContain(`E_JSON_SCHEMA /${k}`);
  });
});
