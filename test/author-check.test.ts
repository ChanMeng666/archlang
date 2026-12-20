/** The extension author check reports each claim as verified only when it saw it, and says why a row was skipped. */
import { expect, it, vi } from "vitest";
import * as host from "../src/index.js";
// @ts-expect-error Plain JavaScript recipe, copied outside the TypeScript project.
import { check, report, samples, styles, table } from "../tools/extend-without-fork/author_check.mjs";
// @ts-expect-error The package root in this recipe aliases to src/index.ts on the unit shards.
import { loadHost } from "../tools/extend-without-fork/installed_proof.mjs";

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
