/** The extension author check reports each claim as verified only when it saw it, and says why a row was skipped. */
import { expect, it, vi } from "vitest";
import * as host from "../src/index.js";
// @ts-expect-error Plain JavaScript recipe, copied outside the TypeScript project.
import { check, report, samples, styles, table } from "../tools/extend-without-fork/author_check.mjs";
// @ts-expect-error The package root in this recipe aliases to src/index.ts on the unit shards.
import { loadHost } from "../tools/extend-without-fork/installed_proof.mjs";
// @ts-expect-error The same alias.
import { surveyMarker } from "../tools/extend-without-fork/survey_marker.mjs";
// @ts-expect-error The same copyable JS recipes.
import { marker, negatives, rectangle, runCases } from "../tools/extend-without-fork/symbol_cases.mjs";

const [desk, tree] = samples;
type Row = { check: string; status: string; actual?: unknown };
const get = (rows: Row[], name: string) => {
  const row = rows.find((r) => r.check === name);
  if (!row) throw new Error("Missing check " + name);
  return row;
};
function edit(text: string, from: string, to: string) {
  expect(text.split(from)).toHaveLength(2);
  const changed = text.replace(from, to);
  expect(changed).not.toBe(text);
  return changed;
}

it("prints the same observations it serializes, including the actual wall paint and missing hatch", async () => {
  const api = await loadHost();
  const data = report(api, { version: "local", resolved: "unit" });
  expect(table(JSON.parse(JSON.stringify(data)))).toBe(table(data));
  expect(table(data)).toContain("tree | lint | lint | true | true | verified | [] | []");
  expect(data.pairs[1]).toMatchObject({
    version: tree.version,
    host: tree.host,
    licence: tree.licence,
    uninstall: tree.uninstall,
    success: tree.success,
    refusal: tree.refusal,
  });
  expect(styles(api)).toMatchObject([
    { check: "theme", status: "verified", actual: [[], false, true] },
    {
      check: "fill",
      available: true,
      declared: true,
      status: "not supported",
      actual: [["W_UNKNOWN_MATERIAL"], false, false],
    },
  ]);
  for (const sample of samples) {
    const rows = check(api, sample);
    for (const name of [
      "registration",
      "compile",
      "parse",
      "refusal",
      "lint",
      "draw",
      "edit",
      "transform",
      "SVG",
      "DXF",
      "lock",
      "projection loss",
      "omit plugin",
    ]) {
      expect(get(rows, name), name).toMatchObject({ status: "verified" });
    }
  }
  expect(get(check(api, desk), "reads")).toMatchObject({
    declared: false,
    status: "not supported",
    actual: "reads-undeclared",
  });
}, 15000);

it("never lints a refusal, and distinguishes a missing lint function from zero findings", () => {
  const lint = vi.fn(host.lint);
  const broken = { ...desk, success: edit(desk.success, "wide 1400", "wide 0") };
  const rows = check({ ...host, lint }, broken);
  expect(get(rows, "compile").actual).toEqual(["DESKPAD_SIZE"]);
  expect(get(rows, "lint").status).toBe("not run");
  expect(get(rows, "lint")).not.toHaveProperty("actual");
  expect(lint).not.toHaveBeenCalled();
  expect(get(check({ ...host, lint: undefined }, desk), "lint")).toMatchObject({
    available: false,
    status: "not supported",
  });
  expect(get(check({ ...host, lint }, desk), "lint").actual).toEqual([]);
  expect(lint).toHaveBeenCalledTimes(1);
}, 15000);

it("a dependency row the step budget left without its lists is not observed, never an empty answer", () => {
  const omitting = {
    ...host,
    describe: (...a: Parameters<typeof host.describe>) => {
      const s = host.describe(...a);
      for (const row of s.depends?.elements ?? [])
        if (row.id === rectangle.id) Object.assign(row, { on: [], params: [], axes: [], omitted: "budget" });
      return s;
    },
  };
  const step = (api: object) => get(runCases(api, [rectangle]).results[0].rows, "reads");
  expect(step(host)).toMatchObject({ status: "verified", actual: ["P"] });
  const row = step(omitting);
  expect(row).toMatchObject({ reason: "dependency lists omitted (budget) for " + rectangle.id });
  expect(row.status).not.toBe("verified");
  expect(row).not.toHaveProperty("actual");
}, 15000);

it("rejects a missing transform and measures the placed outlines independently", () => {
  for (const [sample, points] of [
    [desk, "3000,1200 3000,2600 2300,2600 2300,1200"],
    [tree, "19000,200 19300,500 19000,800 18700,500"],
  ]) {
    expect(sample.element.transform).toBeTypeOf("function");
    const broken = { ...sample, element: { ...sample.element, transform: undefined } };
    expect(get(check(host, broken), "transform")).toMatchObject({
      declared: false,
      status: "failed",
      actual: ["E_INSTANCE_NO_TRANSFORM"],
    });
    expect(get(check(host, sample), "transform")).toMatchObject({ status: "verified", actual: [points] });
  }
}, 15000);

it("detects a missing P even with valid reads and a working lock", () => {
  expect(edit(tree.success, "P = 400", "P = 500")).toBe(tree.edit);
  const element = { ...tree.element, reads: (n: { at: { x: unknown; y: unknown } }) => ({ exprs: [n.at.x, n.at.y] }) };
  const rows = check(host, { ...tree, element });
  expect(get(rows, "draw").actual).toEqual(["1000,600 1400,1000 1000,1400 600,1000"]);
  expect(get(rows, "edit").actual).toEqual(["1000,500 1500,1000 1000,1500 500,1000"]);
  expect(get(rows, "lock").status).toBe("verified");
  expect(get(rows, "reads")).toMatchObject({ declared: true, status: "failed", actual: [] });
  expect(get(check(host, tree), "reads")).toMatchObject({ status: "verified", actual: ["P"] });
}, 15000);

it("does not mistake a matching auto id for a checked lock", () => {
  const unnamed = (s: string) => edit(s, " id=tree_1", "");
  const rows = check(host, { ...tree, success: unnamed(tree.success), edit: unnamed(tree.edit) });
  expect(get(rows, "parse").actual).toEqual(["tree", "tree_1"]);
  expect(get(rows, "lock")).toMatchObject({ status: "failed", actual: [["E_LOCK_UNNAMED"], ["E_LOCK_UNNAMED"]] });
  expect(get(check(host, tree), "lock")).toMatchObject({
    status: "verified",
    actual: [[], ["E_LOCKED_ELEMENT_CHANGED"]],
  });
}, 15000);

it("detects a missing SVG polygon, a broken DXF edge and a silent projection separately", () => {
  const compile = (...args: Parameters<typeof host.compile>) => {
    const r = host.compile(...args);
    // Only the plain compile the SVG row reads. The drawing rows compile with annotate.
    if (args[0] !== desk.success || !args[1]?.plugins || args[1].annotate) return r;
    const polygon = r.svg.match(/<polygon points="600,800 2000,800 2000,1500 600,1500"[^>]*>/)?.[0];
    if (!polygon) throw new Error("No desk to remove");
    return { ...r, svg: edit(r.svg, polygon, "") };
  };
  const lost = check({ ...host, compile }, desk);
  expect(get(lost, "draw").status).toBe("verified");
  expect(get(lost, "SVG")).toMatchObject({ status: "failed", actual: "missing outline" });
  const toDxf = (scene: host.Scene) =>
    edit(
      host.toDxf(scene).replaceAll("\r", ""),
      "\n10\n600\n20\n-1500\n11\n600\n21\n-800\n",
      "\n10\n600\n20\n-1500\n11\n600\n21\n-900\n",
    );
  const damaged = check({ ...host, toDxf }, desk);
  expect(get(damaged, "SVG").status).toBe("verified");
  expect(get(damaged, "DXF").actual).toContain("600,1500>600,900");
  expect(get(damaged, "DXF").status).toBe("failed");
  const planToJson = (...args: Parameters<typeof host.planToJson>) => ({ ...host.planToJson(...args), dropped: [] });
  const silent = check({ ...host, planToJson }, desk);
  expect(get(silent, "projection loss")).toMatchObject({ status: "failed", actual: ["same document", "unreported"] });
  const restored = check(host, desk);
  expect(get(restored, "DXF").actual).toContain("600,1500>600,800");
  expect(get(restored, "projection loss")).toMatchObject({ status: "verified", actual: ["same document", "mine"] });
}, 15000);

it("checks both orders before dispatch, including the fixed slot of a built-in and an intentional wrapper", () => {
  const room = host.createRegistry().byKeyword.get("room")!;
  for (const prior of [room, desk.element]) {
    expect(prior.keyword).not.toBe(tree.element.keyword);
    const clash = { ...tree.element, keyword: prior.keyword };
    for (const reverse of [false, true]) {
      const order = (e: host.ElementDef) => (reverse ? [e, prior] : [prior, e]);
      const bad = check(host, { ...tree, element: clash, plugins: order(clash) });
      const selected = prior === room || !reverse ? "tree" : prior.kind;
      expect(get(bad, "registration")).toMatchObject({
        status: "failed",
        actual: expect.arrayContaining([expect.stringContaining("selected " + selected)]),
      });
      expect(get(bad, "compile").status).toBe("not run");
      const fixed = check(host, { ...tree, plugins: order(tree.element) });
      expect(get(fixed, "registration").status).toBe("verified");
      expect(get(fixed, "draw").status).toBe("verified");
    }
    const wrapper = { ...prior, render: vi.fn(prior.render) };
    const plugins = prior === room ? [wrapper] : [prior, wrapper];
    const sample = { ...desk, element: wrapper, plugins };
    expect(get(check(host, sample), "registration").status).toBe("failed");
    expect(get(check(host, { ...sample, replaces: prior }), "replacement").status).toBe("verified");
    expect(host.createRegistry(plugins).byKeyword.get(prior.keyword)).toBe(wrapper);
    if (prior === room) host.compile('plan "R" { units mm room at (0,0) size 4000x3000 }', { plugins });
    expect(wrapper.render).toHaveBeenCalled();
  }
}, 15000);

it("fails the drawing rows when the element draws something it cannot measure", () => {
  const render = desk.element.render;
  const element = {
    ...desk.element,
    render: (e: { points: { x: number; y: number }[] }, ctx: unknown) => [
      ...render(e, ctx),
      { layer: "furniture", prim: { t: "line", a: e.points[0], b: e.points[2] }, paint: { stroke: "#000", width: 10 } },
    ],
  };
  const rows = check(host, { ...desk, element });
  for (const name of ["draw", "transform", "edit"]) {
    expect(get(rows, name), name).toMatchObject({
      status: "failed",
      actual: expect.arrayContaining(["unmeasured furniture line"]),
    });
  }
  expect(get(check(host, desk), "draw").actual).toEqual([desk.points]);
}, 15000);

it("does not credit transform when the placement leaves the outline in place", () => {
  const still = { ...desk, placed: desk.success, turned: desk.points };
  expect(get(check(host, still), "transform")).toMatchObject({ status: "not run" });
}, 15000);

it("fails the drawing rows when the element derives walls or elements it cannot measure", () => {
  for (const hook of ["yieldsWalls", "yieldsElements"]) {
    const rows = check(host, { ...desk, element: { ...desk.element, [hook]: () => [] } });
    expect(get(rows, "draw"), hook).toMatchObject({
      status: "failed",
      actual: expect.arrayContaining(["unmeasured " + hook]),
    });
  }
}, 15000);

const probe = (body: string) => `plan "Probe" { units mm ${body} }`;

it("does not credit the SVG row with the same outline drawn by another element", () => {
  // A room under the desk, corner for corner, draws the same polygon.
  const room = "room id=under at (600,800) size 1400x700";
  const both = { ...desk, success: edit(desk.success, "units mm", "units mm " + room), plain: probe(room) };
  expect(get(check(host, both), "SVG").status).toBe("verified");
  const withoutDesk = (svg: string) => {
    const tag = svg.match(/<polygon (?:data-[^>]*data-arch-id="mine"[^>]*|points="[^"]*" fill="none")[^>]*>/)?.[0];
    if (!tag) throw new Error("No desk to remove");
    return edit(svg, tag, "");
  };
  // The desk goes from the plain SVG alone, then from the annotated one too. The room's outline stays.
  for (const [everywhere, actual] of [
    [false, "missing outline"],
    [true, "drawn by another element"],
  ] as const) {
    const compile = (...args: Parameters<typeof host.compile>) => {
      const r = host.compile(...args);
      if (args[0] !== both.success || !args[1]?.plugins || (args[1].annotate && !everywhere)) return r;
      const svg = withoutDesk(r.svg);
      expect(svg).toContain(`points="${desk.points}"`);
      return { ...r, svg };
    };
    expect(get(check({ ...host, compile }, both), "SVG")).toMatchObject({ status: "failed", actual });
  }
}, 15000);

it("the lock row counts only a change of the locked element itself", () => {
  const impactWith = (change: (v: object) => object) => (before: string, after: string, opts: object) => {
    const r = host.impact(before, after, opts);
    return { ...r, lock: { ...r.lock!, violations: r.lock!.violations.map(change) } };
  };
  const row = (change: (v: object) => object) => get(check({ ...host, impact: impactWith(change) }, desk), "lock");
  expect(row((v) => v)).toMatchObject({ status: "verified", actual: [[], ["E_LOCKED_ELEMENT_CHANGED"]] });
  // Gone or new is not an edit, and neither is a violation on another element, though the code is the same.
  for (const wrong of [{ change: "vanished" }, { change: "appeared" }, { id: "other" }, { kind: "tree" }]) {
    expect(
      row((v) => ({ ...v, ...wrong })),
      JSON.stringify(wrong),
    ).toMatchObject({
      status: "failed",
      actual: [[], [expect.objectContaining(wrong)]],
    });
  }
}, 15000);

it("compares every name an element reads, in any order", () => {
  const two = (r: number) => probe(`let X = 1000 let P = ${r} tree id=tree_1 (X,1000) r P`);
  const sample = { ...tree, success: two(400), edit: two(500), plain: probe("let X = 1000 let P = 400") };
  for (const param of [
    ["P", "X"],
    ["X", "P"],
  ])
    expect(get(check(host, { ...sample, param }), "reads")).toMatchObject({ status: "verified", actual: ["P", "X"] });
  for (const param of ["P", ["P"], ["P", "X", "Y"]])
    expect(get(check(host, { ...sample, param }), "reads").status, String(param)).toBe("failed");
}, 15000);

it("accepts one refusal reported twice, and still fails on another error beside it", () => {
  const refusing = (codes: string[]) => ({
    ...desk,
    element: {
      ...desk.element,
      resolve(node: any, ctx: host.ResolveCtx) {
        const e = desk.element.resolve(node, { ...ctx, diag: () => {} });
        if (e.w <= 0)
          for (const code of codes) ctx.diag({ severity: "error", code, message: "Refused", span: node.span } as any);
        return e;
      },
    },
  });
  expect(get(check(host, refusing(["DESKPAD_SIZE", "DESKPAD_SIZE"])), "refusal").status).toBe("verified");
  for (const codes of [["DESKPAD_SIZE", "E_OTHER"], ["E_OTHER"], []])
    expect(get(check(host, refusing(codes)), "refusal").status, codes.join()).toBe("failed");
}, 15000);

it("a deliberate replacement of a built-in kind passes the omit and projection rows", () => {
  const room = host.createRegistry().byKeyword.get("room")!;
  const element = {
    ...room,
    render: (e: any) => {
      const { x, y } = e.at;
      const { w, h } = e.size;
      const pts = [
        { x, y },
        { x: x + w, y },
        { x: x + w, y: y + h },
        { x, y: y + h },
      ];
      return [{ layer: "furniture", prim: { t: "polygon", pts }, paint: { fill: "none", stroke: "#000", width: 10 } }];
    },
  };
  const r = (w: number) => `room id=r at (0,0) size ${w}x3000`;
  const sample = {
    ...desk,
    element,
    replaces: room,
    id: "r",
    success: probe(r(4000)),
    edit: probe(r(5000)),
    points: "0,0 4000,0 4000,3000 0,3000",
    moved: "0,0 5000,0 5000,3000 0,3000",
    placed: probe(`component c() { ${r(4000)} } place c() as a at (5000,0)`),
    turned: "5000,0 9000,0 9000,3000 5000,3000",
  };
  const rows = check(host, sample);
  for (const name of ["replacement", "draw", "transform", "edit", "reads", "lock", "SVG", "DXF"])
    expect(get(rows, name), name).toMatchObject({ status: "verified" });
  expect(get(rows, "omit plugin")).toMatchObject({ status: "verified", actual: ["built-in", []] });
  expect(get(rows, "projection loss")).toMatchObject({ status: "verified", actual: ["in the document", "r"] });
  // A document without the room, or a registry that keeps the plugin, fails them.
  const planToJson = (_: string, o: object) => host.planToJson(probe(""), o);
  expect(get(check({ ...host, planToJson }, sample), "projection loss").status).toBe("failed");
  // The id only as a key, or as another field's text, is not the element.
  for (const [id, label] of [
    ["x", ""],
    ["Hall", ' label "Hall"'],
  ]) {
    const named = (text: string) => text.replaceAll("id=r", `id=${id}`);
    const own = {
      ...sample,
      id,
      success: named(sample.success),
      edit: named(sample.edit),
      placed: named(sample.placed),
    };
    const other = probe(`room id=q at (0,0) size 4000x3000${label}`);
    const lost = (_: string, o: object) => host.planToJson(other, o);
    expect(get(check(host, own), "projection loss").status, id).toBe("verified");
    expect(get(check({ ...host, planToJson: lost }, own), "projection loss"), id).toMatchObject({
      status: "failed",
      actual: ["missing", id],
    });
  }
  let kept: host.ElementDef[] = [];
  const createRegistry = (plugins?: host.ElementDef[]) => {
    if (plugins) kept = plugins;
    return host.createRegistry(plugins ?? kept);
  };
  const sticky = check({ ...host, createRegistry }, sample);
  expect(sticky.find((x: Row) => x.check === "omit plugin").status).not.toBe("verified");
}, 15000);

it("measures the survey marker's cross, line by line", () => {
  const marker = (at: string, r: number) => `marker (${at}) r ${r}`;
  const sample = {
    ...desk,
    element: surveyMarker,
    id: "marker_1",
    success: probe(marker("1000,1000", 200)),
    refusal: probe(marker("1000,1000", 0)),
    error: "MARKER_R",
    points: ["1000,800 1200,1000 1000,1200 800,1000", "1000,800 1000,1200", "1200,1000 800,1000"],
    edit: probe(marker("1000,1000", 300)),
    moved: ["1000,700 1300,1000 1000,1300 700,1000", "1000,700 1000,1300", "1300,1000 700,1000"],
    placed: probe(`component pin() { ${marker("0,0", 200)} } place pin() as a at (5000,0) rotate 90`),
    // `transform` carries the marker's centre alone, so a quarter turn starts at the same corner.
    turned: ["5000,-200 5200,0 5000,200 4800,0", "5000,-200 5000,200", "5200,0 4800,0"],
  };
  const rows = check(host, sample);
  for (const name of [
    "compile",
    "refusal",
    "draw",
    "transform",
    "edit",
    "SVG",
    "DXF",
    "projection loss",
    "omit plugin",
  ])
    expect(get(rows, name), name).toMatchObject({ status: "verified" });
  // Each line counts: one moved end, one line too few, or no lines listed at all.
  const wrong = [sample.points[0]!, "1000,800 1000,1300", sample.points[2]!];
  for (const points of [wrong, sample.points.slice(0, 2), sample.points[0]!])
    expect(get(check(host, { ...sample, points }), "draw").status, String(points)).toBe("failed");
  expect(get(check(host, { ...sample, points: wrong }), "SVG")).toMatchObject({
    status: "failed",
    actual: [sample.points[0], "missing outline", sample.points[2]],
  });
}, 15000);

// The old compile + lock signal alone is identical for all four definitions.
// AF39 can compare names on the original plan. The new cases also ask what
// explains this specific edit, and re-read the facts after it.
it("separates four declarations for the same width edit, even with a checked lock", () => {
  const cases = [rectangle, ...negatives];
  for (const sample of cases) {
    expect(edit(sample.success, "P = 1.4m", "P = 1.6m")).toBe(sample.edit);
    const previous = check(host, { ...sample, param: "P", changedParam: undefined });
    for (const name of ["registration", "compile", "lock"])
      expect(get(previous, name).status, sample.name + " " + name).toBe("verified");
    expect(previous.some((row: Row) => row.check === "explanation")).toBe(false);
  }
  const report = runCases(host, cases);
  expect(report.ok).toBe(false);
  const observations = [
    ["width", true, "verified", ["P"]],
    ["undeclared", false, "not supported", "reads-undeclared"],
    ["omitted", false, "failed", []],
    ["malformed", false, "failed", "reads-invalid"],
  ] as const;
  for (const [i, [name, ok, status, actual]] of observations.entries()) {
    const result = report.results[i];
    expect(result).toMatchObject({ name, kind: "deskpad", id: "mine", ok });
    const { rows } = result;
    expect(get(rows, "draw")).toMatchObject({ status: "verified", actual: ["600,800 2000,800 2000,1500 600,1500"] });
    expect(get(rows, "edit")).toMatchObject({ status: "verified", actual: ["600,800 2200,800 2200,1500 600,1500"] });
    for (const step of ["reads", "reads after edit"])
      expect(get(rows, step)).toMatchObject({ declared: name !== "undeclared", expected: ["P"], status, actual });
    expect(get(rows, "lock")).toMatchObject({ status: "verified", actual: [[], ["E_LOCKED_ELEMENT_CHANGED"]] });
    expect(get(rows, "explanation")).toMatchObject({
      status: ok ? "verified" : "failed",
      expected: { root: "let", why: [["param", "P"]] },
      actual: ok ? { root: "let", why: [["param", "P"]] } : { root: "unexplained", why: [] },
    });
  }
}, 15000);

function oneCase(sample: object, api: object = host) {
  return runCases(api, [sample]).results[0];
}

it("keeps exact scene vertices and compares a polygon and line at each export's precision", () => {
  const element = {
    ...marker.element,
    render(e: { at: { x: number } }) {
      const marks = marker.element.render(e);
      // The top point is also the start of the cross. Both coordinates are exact half ties in DXF, and a
      // printed half goes away from zero (RM1.5b), y negative in DXF: 300.03125 prints 300.0313.
      const tip = marks[0].prim.pts[0];
      tip.x += 0.15625;
      tip.y += 0.03125;
      return marks;
    },
  };
  const sample = {
    ...marker,
    element,
    points: ["1000.15625,300.03125 1200,500 1000,700 800,500", "1000.15625,300.03125 1000,700", "1200,500 800,500"],
    turned: ["4000.15625,300.03125 4200,500 4000,700 3800,500", "4000.15625,300.03125 4000,700", "4200,500 3800,500"],
  };
  const { rows, ok } = oneCase(sample);
  expect(get(rows, "draw").actual).toEqual(sample.points);
  expect(get(rows, "SVG")).toMatchObject({
    status: "verified",
    actual: ["1000.16,300.03 1200,500 1000,700 800,500", "1000.16,300.03 1000,700", "1200,500 800,500"],
  });
  expect(get(rows, "DXF").actual).toContain("1000.1563,300.0313>1000,700");
  expect(ok).toBe(true);
  const wrong = (tip: string) =>
    oneCase({ ...sample, points: sample.points.map((s: string) => s.replace("300.03125", tip)) });
  // A half prints with the number above it, so that one is hidden by the precision and the one below is not.
  const hidden = wrong("300.03126");
  expect(get(hidden.rows, "draw").status).toBe("failed");
  expect(get(hidden.rows, "SVG").status).toBe("verified");
  expect(get(hidden.rows, "DXF").status).toBe("verified");
  expect(hidden.ok).toBe(false);
  const fine = wrong("300.03124");
  expect(get(fine.rows, "SVG").status).toBe("verified");
  expect(get(fine.rows, "DXF").status).toBe("failed");
  expect(get(wrong("300.04").rows, "SVG").status).toBe("failed");
}, 15000);

it("checks both sides and the impact chain independently of the lock", () => {
  const describe = (...args: Parameters<typeof host.describe>) => {
    const r = host.describe(...args);
    if (args[0] !== rectangle.edit) return r;
    return { ...r, depends: { elements: [{ kind: "deskpad", id: "mine", params: [] }] } };
  };
  const impact = (...args: Parameters<typeof host.impact>) => {
    const r = host.impact(...args);
    return { ...r, changed: r.changed.map((c) => ({ ...c, why: [{ via: "param", name: "Q" }] })) };
  };
  const api = { ...host, describe, impact };
  const before = check(api, { ...rectangle, changedParam: undefined, param: "P" });
  expect(before.every((row: Row) => row.status === "verified")).toBe(true);
  const { ok, rows } = oneCase(rectangle, api);
  expect(ok).toBe(false);
  for (const name of ["reads", "lock"]) expect(get(rows, name).status).toBe("verified");
  expect(get(rows, "reads after edit")).toMatchObject({ status: "failed", actual: [] });
  expect(get(rows, "explanation")).toMatchObject({ status: "failed", actual: { why: [["param", "Q"]] } });

  const noLock = vi.fn((...args: Parameters<typeof host.impact>) => ({ ...host.impact(...args), lock: undefined }));
  const unlocked = oneCase(rectangle, { ...host, impact: noLock });
  expect(get(unlocked.rows, "lock").status).toBe("not supported");
  expect(get(unlocked.rows, "explanation").status).toBe("verified");
  expect(noLock).toHaveBeenCalledTimes(2);
}, 15000);

it("counts the survey cross and compares extents in the original, placed and edited frames", () => {
  const short = { ...marker, element: { ...marker.element, drawCost: () => 2 } };
  const narrow = {
    ...rectangle,
    element: {
      ...rectangle.element,
      bounds: (e: any) =>
        e.w > 1400
          ? [
              { x: 600, y: 800 },
              { x: 2199, y: 1500 },
            ]
          : rectangle.element.bounds(e),
    },
  };
  for (const sample of [short, narrow]) {
    const old = check(host, sample);
    for (const name of ["compile", "draw", "transform", "SVG", "DXF"])
      expect(get(old, name).status, name).toBe("verified");
    expect(old.some((row: Row) => row.check.endsWith("bounds") || row.check.endsWith("drawCost"))).toBe(false);
  }
  const bad = oneCase(short);
  expect(bad.ok).toBe(false);
  for (const name of ["drawCost", "transform drawCost"])
    expect(get(bad.rows, name)).toMatchObject({ status: "failed", expected: 3, actual: 2 });
  const miss = oneCase(narrow);
  expect(miss.ok).toBe(false);
  expect(get(miss.rows, "bounds").status).toBe("verified");
  expect(get(miss.rows, "edit bounds")).toMatchObject({
    status: "failed",
    actual: { right: 2199 },
    expected: { right: 2200 },
  });
  const good = oneCase(marker);
  expect(good.ok).toBe(true);
  expect(good.omitted).toMatchObject({
    checks: ["edit", "edit object", "edit bounds", "edit drawCost", "reads", "reads after edit", "lock", "explanation"],
    status: "not run",
  });
  expect(get(good.rows, "drawCost")).toMatchObject({ status: "verified", actual: 3, expected: 3 });
  expect(get(good.rows, "transform bounds").actual).toEqual({ left: 3800, right: 4200, top: 300, bottom: 700 });
  expect(get(oneCase(rectangle).rows, "transform bounds").actual).toEqual({
    left: 2300,
    right: 3000,
    top: 1200,
    bottom: 2600,
  });
  const generous = {
    ...marker.element,
    bounds: () => [
      { x: 0, y: 0 },
      { x: 5000, y: 1000 },
    ],
    drawCost: () => 4,
  };
  expect(oneCase({ ...marker, element: generous }).ok).toBe(true);
}, 15000);

it("locates every refusal after a Chinese prefix, even if the diagnostic code is right", () => {
  for (const sample of [marker, rectangle]) {
    const start = sample.refusal.indexOf(sample.refusedText);
    const end = start + sample.refusedText.length;
    const bytes = Buffer.byteLength(sample.refusal.slice(0, start));
    expect(bytes).toBeGreaterThan(start);
    const compile = (...args: Parameters<typeof host.compile>) => {
      const r = host.compile(...args);
      if (args[0] !== sample.refusal) return r;
      return { ...r, diagnostics: r.diagnostics.map((d) => ({ ...d, span: { start: bytes, end } })) };
    };
    const api = { ...host, compile };
    expect(get(check(api, sample), "refusal")).toMatchObject({ status: "verified", actual: [sample.error] });
    expect(get(oneCase(sample, api).rows, "location").status).toBe("failed");
    expect(get(oneCase(sample).rows, "location")).toMatchObject({
      status: "verified",
      actual: [[start, end, sample.refusedText]],
    });
  }
}, 15000);

it("distinguishes a bad unit or transformation from an invalid input that never ran lint", () => {
  const swapped = {
    ...rectangle.element,
    transform: (e: any, t: any) => {
      const placed = rectangle.element.transform(e, t);
      return { ...placed, points: placed.points.map(({ x, y }: { x: number; y: number }) => ({ x: y, y: x })) };
    },
  };
  for (const element of [swapped, { ...marker.element, transform: undefined }]) {
    const sample = { ...(element === swapped ? rectangle : marker), element };
    expect(get(check(host, sample), "draw").status).toBe("verified");
    const { rows } = oneCase(sample);
    expect(get(rows, "transform")).toMatchObject({
      status: "failed",
      actual: element === swapped ? ["1200,3000 2600,3000 2600,2300 1200,2300"] : ["E_INSTANCE_NO_TRANSFORM"],
    });
    expect(get(rows, "transform bounds")).toMatchObject({ status: "not run", reason: expect.any(String) });
  }
  const scaled = { ...rectangle, success: edit(rectangle.success, "1.4m", "14cm") };
  expect(get(check(host, scaled), "compile").status).toBe("verified");
  expect(get(oneCase(scaled).rows, "draw").status).toBe("failed");
  const lint = vi.fn(host.lint);
  const failed = oneCase({ ...rectangle, success: rectangle.refusal }, { ...host, lint });
  expect(get(failed.rows, "compile")).toMatchObject({ status: "failed", actual: ["DESKPAD_SIZE"] });
  expect(get(failed.rows, "lint")).toMatchObject({ status: "not run", reason: "success plan did not compile" });
  expect(lint).not.toHaveBeenCalled();
  expect(get(oneCase(rectangle, { ...host, lint }).rows, "lint")).toMatchObject({ status: "verified", actual: [] });
}, 15000);

it("does not explain an edit using the same outline tagged with another id", () => {
  const compile = (...args: Parameters<typeof host.compile>) => {
    const r = host.compile(...args);
    if (args[0] !== rectangle.edit || !args[1]?.annotate || !r.scene) return r;
    const nodes = r.scene.nodes.map((n) => (n.elementId === "mine" ? { ...n, elementId: "other" } : n));
    return { ...r, scene: { ...r.scene, nodes } };
  };
  const api = { ...host, compile };
  expect(get(check(api, rectangle), "edit").status).toBe("verified");
  const { rows, ok } = oneCase(rectangle, api);
  expect(ok).toBe(false);
  expect(get(rows, "edit object")).toMatchObject({ actual: "other", expected: "mine", status: "failed" });
  for (const name of ["edit bounds", "edit drawCost", "lock", "explanation"])
    expect(get(rows, name).status, name).toBe("not run");
}, 15000);

it("reports unmeasurable marks without mistaking a copied description for vertices", () => {
  const element = {
    ...marker.element,
    render: (e: any) => [{ layer: "furniture", prim: { t: "circle", center: e.at, r: e.r }, paint: { fill: "#000" } }],
  };
  const circle = { ...marker, element };
  const reason = "unmeasured furniture circle";
  const copied = { ...circle, points: reason };
  expect(get(check(host, circle), "draw")).toMatchObject({ status: "failed", actual: [reason] });
  expect(get(check(host, copied), "draw").status).toBe("verified");
  const report = runCases(host, [circle, copied, rectangle]);
  expect(report.ok).toBe(false);
  for (const { rows, ok } of report.results.slice(0, 2)) {
    expect(ok).toBe(false);
    for (const step of ["draw", "transform"])
      expect(get(rows, step)).toMatchObject({ status: "not supported", reason });
    for (const step of ["bounds", "drawCost", "SVG", "DXF"]) expect(get(rows, step).status, step).toBe("not run");
  }
  expect(report.results[2].ok).toBe(true);
}, 15000);

it("unions additional reads with the edited name and still catches an omitted P", () => {
  const bind = (s: string) => edit(edit(s, "let P", "let X = 60cm let P"), "(60cm,", "(X,");
  const sample = {
    ...rectangle,
    success: bind(rectangle.success),
    edit: bind(rectangle.edit),
    plain: edit(rectangle.plain, "let P", "let X = 60cm let P"),
  };
  // Checking only the extra name reverses the verdict for both definitions.
  const omitted = negatives.find((c: { name: string }) => c.name === "omitted").element;
  const old = { ...sample, changedParam: undefined, param: ["X"] };
  expect(get(check(host, old), "reads").status).toBe("failed");
  expect(get(check(host, { ...old, element: omitted }), "reads").status).toBe("verified");
  for (const param of ["X", ["X"], ["P", "X"]]) {
    const good = oneCase({ ...sample, param });
    const bad = oneCase({ ...sample, param, element: omitted });
    expect(good.ok).toBe(true);
    expect(bad.ok).toBe(false);
    for (const step of ["reads", "reads after edit"]) {
      expect(get(good.rows, step)).toMatchObject({ status: "verified", expected: ["P", "X"], actual: ["P", "X"] });
      expect(get(bad.rows, step)).toMatchObject({ status: "failed", expected: ["P", "X"], actual: ["X"] });
    }
    expect(get(bad.rows, "lock").status).toBe("verified");
    expect(get(bad.rows, "explanation").status).toBe("failed");
  }
}, 15000);

it("isolates malformed cases and keeps the other results readable as JSON", () => {
  const broken = { ...rectangle, name: "bad points", points: [42] };
  expect(() => check(host, broken)).toThrow();
  const circular: unknown[] = [];
  circular.push(circular);
  const cases = [marker, broken, { ...rectangle, name: "cycle", lint: circular }, null, rectangle];
  const report = JSON.parse(JSON.stringify(runCases(host, cases)));
  expect(report.ok).toBe(false);
  expect(report.results[0]).toMatchObject({ name: "survey", ok: true });
  for (const [i, name] of ["bad points", "cycle", "case 4"].entries()) {
    expect(report.results[i + 1]).toMatchObject({
      name,
      ok: false,
      rows: [{ check: "case", status: "failed", reason: expect.any(String) }],
    });
  }
  expect(get(report.results[4].rows, "explanation").status).toBe("verified");
}, 15000);

it("can require an automatic id's lock refusal without skipping reads or accepting a missing id", () => {
  const sample = {
    ...marker,
    element: { ...marker.element, reads: (n: any) => ({ exprs: [n.at.x, n.at.y, n.r] }) },
    success: probe("let P = 200 marker (1000,500) r P"),
    edit: probe("let P = 300 marker (1000,500) r P"),
    plain: probe("let P = 200"),
    moved: ["1000,200 1300,500 1000,800 700,500", "1000,200 1000,800", "1300,500 700,500"],
    changedParam: "P",
  };
  const required = oneCase(sample);
  expect(required.ok).toBe(false);
  expect(get(required.rows, "reads").status).toBe("verified");
  expect(get(required.rows, "lock").status).toBe("failed");
  const automatic = { ...sample, expectUnnamedLock: true };
  const result = oneCase(automatic);
  expect(result.ok).toBe(true);
  for (const step of ["reads", "reads after edit", "explanation", "lock refusal"])
    expect(get(result.rows, step).status, step).toBe("verified");
  expect(get(result.rows, "lock refusal").actual).toEqual([["E_LOCK_UNNAMED"], ["E_LOCK_UNNAMED"]]);
  const impact = (...args: Parameters<typeof host.impact>) => {
    const r = host.impact(...args);
    return { ...r, lock: { ...r.lock!, refused: r.lock!.refused.map((f) => ({ ...f, after: undefined })) } };
  };
  expect(get(oneCase(automatic, { ...host, impact }).rows, "lock refusal").status).toBe("failed");
  expect(get(oneCase({ ...rectangle, expectUnnamedLock: true }).rows, "lock refusal").status).toBe("failed");
}, 15000);

it("reports absent facts, unchecked locks and unmeasurable samples without guessing", () => {
  const api = { ...host, describe: () => ({ ok: true, depends: { elements: [] } }), impact: () => ({ ok: true }) };
  const result = oneCase(rectangle, api);
  expect(result.ok).toBe(false);
  for (const name of ["reads", "reads after edit", "lock", "explanation"]) {
    const row = get(result.rows, name);
    expect(row).toMatchObject({ status: "not supported", reason: expect.any(String) });
    expect(row).not.toHaveProperty("actual");
  }
  const undeclared = oneCase({ ...marker, element: { ...marker.element, drawCost: undefined } });
  expect(get(undeclared.rows, "drawCost")).toMatchObject({ status: "not supported", reason: "no declared drawCost" });
  const resolvePlan = (...args: Parameters<typeof host.resolvePlan>) => ({
    ...host.resolvePlan(...args),
    levels: [{}, {}],
  });
  const multi = oneCase(rectangle, { ...host, resolvePlan });
  expect(get(multi.rows, "bounds")).toMatchObject({ status: "not run", reason: expect.any(String) });
  expect(get(multi.rows, "drawCost")).not.toHaveProperty("actual");
  expect(get(multi.rows, "reads")).toMatchObject({ status: "not run", reason: "no verified geometry change" });
  const cases = runCases(host, [{ ...rectangle, points: undefined }, rectangle]);
  expect(cases.results[0].ok).toBe(false);
  expect(get(cases.results[0].rows, "draw")).toMatchObject({ status: "not run", reason: "no expected vertices" });
  expect(cases.results[1].ok).toBe(true);
  expect(runCases(host, []).ok).toBe(false);
}, 15000);
