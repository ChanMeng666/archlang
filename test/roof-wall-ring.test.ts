/** Ordered roof supports (RM9.202a). The example sweep shares the four-part pins in roof-status-byte-identity. */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import {
  compile,
  completion,
  describe,
  format,
  impact,
  lint,
  makeVirtualWorld,
  planToJson,
  registerElement,
  rename,
  resolvePlan,
  roofValleys,
  type RRoof,
} from "../src/index.js";
import { WHOLE } from "./corpus-digests/whole.js";
import { allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { isRidge } from "./helpers/roof-storeys-law.js";
import { MEASURED_LIVING_ROOM_SPLIT as split } from "./tables/measured-living-room-split.js";
import { THREE_STAIRS } from "./tables/stair-under-roof-plans.js";
import { planeOf, zAt } from "../src/geometry/roof-plane.js";
import { wingEnds } from "../src/analyze/roof-valleys.js";
import { dependsFacts, indexStatements, listSteps } from "../src/analyze/depends.js";
import { provenanceFacts, indexProvenance } from "../src/analyze/placement-written.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { wall } from "../src/elements/wall.js";
import { offsetSupport } from "../src/elements/roof-body.js";

const digest = (s: string) => allStoreysDigestWithDiagnostics({ compile, describe, lint }, s);
const mixed = `wall id=wn exterior thickness 400 { (0,0) (4485,0) }
wall id=we exterior thickness 415 { (4485,0) (4485,7540) }
wall id=ws exterior thickness 420 { (4485,7540) (0,7540) }
wall id=ww exterior thickness 400 { (0,7540) (0,0) }`;
const rectangle = (
  [x, y, right, bottom]: [number, number, number, number],
  [n, e, s, w]: [number, number, number, number],
) => `wall id=wn exterior thickness ${n} { (${x},${y}) (${right},${y}) }
wall id=we exterior thickness ${e} { (${right},${y}) (${right},${bottom}) }
wall id=ws exterior thickness ${s} { (${right},${bottom}) (${x},${bottom}) }
wall id=ww exterior thickness ${w} { (${x},${bottom}) (${x},${y}) }`;
const ids = ["wn", "we", "ws", "ww"];
const select = "wall (wn,we,ws,ww)";
const over = `roof overhang 400 ${select}`;
const polygon = "roof polygon (-600,-600) (5092.5,-600) (5092.5,8150) (-600,8150)";
const pitch = "rise up pitch 37 eaves 1250 ceiling 1340 flat 2240";
const plan = (body: string) => `plan "Listed" { units mm\n${body}\n}`;
const source = (tail = pitch, walls = mixed) => plan(`${walls}\n${over} ${tail}`);
const single = "wall id=ring exterior thickness 420 { (0,0) (4485,0) (4485,7540) (0,7540) close }";
const court = "wall id=court exterior thickness 200 { (1000,2000) (3000,2000) (3000,4000) (1000,4000) close }";
const uniform = (s: string) =>
  s.replaceAll("thickness 400", "thickness 420").replaceAll("thickness 415", "thickness 420");
function resolved(s: string, world = makeVirtualWorld({})) {
  const r = resolvePlan(s, { world });
  expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return r;
}
function roof(s: string, world = makeVirtualWorld({})) {
  return resolved(s, world).ir!.elements.find((e): e is RRoof => e.kind === "roof")!;
}
const surface = ({ ring, surfaces, hips }: RRoof) => JSON.stringify({ ring, surfaces, hips });
const code = (s: string) =>
  compile(s)
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => d.code);

// Measured with src/ archived from e3d43f617 before adding the selector. These include compile diagnostics.
const legacy = (wall: string, tail: string) => `plan "Legacy" { units mm\n${wall}\nroof overhang 400${tail}\n}`;
const openWall = "wall id=w exterior thickness 400 { (0,0) (4485,0) }";
it.each([" wall ring", "", "\nwall ring", "\n" + openWall])("preserves the closed ring followed by %s", (tail) => {
  expect(digest(legacy(single, tail))).toBe("faa297113897ba4b2be86e6a6023e188eac974f17d8d6d88492a432f9812fce7");
});

it("keeps the inferred courtyard and the legacy error payloads", () => {
  expect(digest(legacy(openWall + "\n" + court, ""))).toBe(
    "41451f3b51800bee9da200ec7a4a46b981d3915f03dbb451000d46343f3aeb74",
  );
  expect(digest(legacy(openWall, " wall w"))).toBe("612b4982eae2066c66a94d403c2cc40309a78285cc81c63b316ca72a91ab39f9");
  expect(digest(legacy(openWall, ""))).toBe("a925ce714aef064ba7ca12d73e06fafbf4b6e3fa4fb5bc664e3ea9e26cb28b90");
  expect(digest(legacy(single, " wall missing"))).toBe(
    "d2ca09f551fe036e0fbe7e5225869cd3d070dd0df4e2b43ea66577d0a9492da3",
  );
  expect(digest(legacy(single, " wall"))).toBe("feaea1c7acfc37714ff638a1b84ad359808b97e1cce8e124a20bc8e520dcaae2");
});

const measured = "test/fixtures/roof-planes/measured-living-room.arch";
const base = readFileSync(measured, "utf8");

// Padding the old spelling also gives the original WHOLE row on d459309bc.
it.each(["wall $1  ", "wall ($1)"])("preserves the two-storey digest with %s", (selector) => {
  expect(digest(base.replace(/wall (ring[12])/g, selector))).toBe(WHOLE.of(measured));
});

it("keeps the measured openings on both storeys and matches the 420 mm planes byte for byte", () => {
  const geometry = (s: string) =>
    resolved(s).levels.map((l) => surface(l.ir.elements.find((e): e is RRoof => e.kind === "roof")!));
  const expected = geometry(base);
  expect(expected).toHaveLength(2);
  expect(geometry(uniform(split))).toEqual(expected);
  const facts = describe(split, { facts: ["depends", "headroom"] });
  expect(facts.ok).toBe(true);
  for (const i of [1, 2]) {
    const rows = facts.levels![i - 1]!.depends!.elements;
    expect(rows.find((e) => e.kind === "roof")?.hostWallIds).toEqual(ids.map((id) => id + i));
    expect(rows.find((e) => e.id === "w" + i)?.hostWallId).toBe("ww" + i);
    expect(rows.find((e) => e.id === "d" + i)?.hostWallId).toBe("we" + i);
  }
  expect(facts.levels![0]!.headroom!.rooms[0]!.lines).toContainEqual(
    expect.objectContaining({
      threshold_mm: 2000,
      from: expect.objectContaining({ y: 6454.15 }),
    }),
  );
});

it("uses all four measured widths for the outline, bearing and lining", () => {
  const r = roof(source());
  const xy = (p: { x: number; y: number }) => [p.x, p.y];
  expect(r.ring.map(xy)).toEqual([
    [-600, -600],
    [5092.5, -600],
    [5092.5, 8150],
    [-600, 8150],
  ]);
  expect(offsetSupport(r._wallRing!).map(xy)).toEqual([
    [-200, -200],
    [4692.5, -200],
    [4692.5, 7750],
    [-200, 7750],
  ]);
  expect(offsetSupport(r._wallRing!, 0, true).map(xy)).toEqual([
    [200, 200],
    [4277.5, 200],
    [4277.5, 7330],
    [200, 7330],
  ]);
  const [outer, inner] = r.surfaces!;
  expect(zAt(planeOf(outer!)!, { x: 1200, y: 7750 })).toBeCloseTo(1250, 8);
  expect(zAt(planeOf(inner!)!, { x: 1200, y: 7330 })).toBeCloseTo(1340, 8);
  expect(inner!.ring[0]!.y).toBeCloseTo(6135.66, 2);
  const longer = roof(source().replace("overhang 400", "overhang 450"));
  expect(longer.ring[1]!.x).toBe(5142.5);
  expect(longer.surfaces!.map((s) => s.datum)).toEqual(r.surfaces!.map((s) => s.datum));
  const wider = roof(source().replace("415", "420"));
  expect(wider.ring[1]!.x).toBe(5095);
  expect(wider.surfaces![1]!.ring[1]!.x).toBe(4275);
  const g = roof(source("ridge x pitch 37 eaves 1250 ceiling 1340"));
  expect(g.surfaces![0]!.ridge![0].y).toBe(3775);
  expect(g.surfaces![2]!.ridge![0].y).toBe(3765);
  expect(roof(source("ridge x pitch 37").replace("400 wall (", "400 verge 250 wall (")).ring[1]).toEqual({
    x: 4942.5,
    y: -600,
  });
});

it.each(["", "ridge x pitch 37 eaves 1250 ceiling 1340", "edges eave eave eave eave pitch 30 ceiling 900", pitch])(
  "matches a single ring, also after isometries: %s",
  (tail) => {
    const a = uniform(source(tail)),
      b = source(tail, single).replace(select, "wall ring");
    const expected = surface(roof(b));
    expect(surface(roof(a))).toBe(expected);
    expect(surface(roof(a.replace("(4485,0) (4485,7540)", "(4485,7540) (4485,0)")))).toBe(expected);
    for (const turn of ["rotate 90", "mirror x", "rotate 90 mirror y"]) {
      const placed = (s: string) =>
        roof(plan(`import "m.arch" as m\nplace m() as h at (10000,10000) ${turn}`), makeVirtualWorld({ "m.arch": s }));
      const instance = placed(a);
      expect(surface(instance)).toBe(surface(placed(b)));
      expect(instance._wallRing!.ids).toEqual(ids.map((id) => "h." + id));
    }
  },
);

it("matches the polygon payload on the same walls, even with a court, an extra vertex, a branch and a window", () => {
  const extra = `\n${court}\nwall id=spur exterior thickness 240 { (0,0) (-2000,0) }\nwindow on we at 1500 width 900`;
  for (const walls of [
    mixed,
    mixed + extra,
    mixed.replace("(0,0) (4485", "(0,0) (2000,0) (4485"),
    mixed.replace("(0,7540) (0,0)", "(0,0) (0,7540)"),
  ]) {
    const list = source("", walls).replace(over, over.padEnd(polygon.length)),
      direct = list.replace(over.padEnd(polygon.length), polygon);
    expect(code(list)).toEqual([]);
    expect(code(direct)).toEqual([]);
    expect(digest(list)).toBe(digest(direct));
  }
});

it("preserves traversal, including a reversed first wall and collinear edge words", () => {
  const two = plan(`wall id=a exterior thickness 400 { (0,0) (4485,0) (4485,7540) }
wall id=b exterior thickness 415 { (0,0) (0,7540) (4485,7540) }
roof overhang 400 wall (a,b)`);
  expect(roof(two)._wallRing!.segments.map((s) => s.reversed)).toEqual([false, false, true, true]);
  const s = source("edges eave eave eave eave eave pitch 37", mixed.replace("(0,0) (4485", "(0,0) (2250,0) (4485"));
  expect(roof(s).ring).toHaveLength(5);
  expect(code(s.replace("eave eave", "eave"))).toContain("E_ROOF_EDGES");
  expect(code(s.replace("eave eave", "eave verge"))).toContain("E_ROOF_EDGES");
  expect(roof(source().replace("(0,0) (4485,0)", "(4485,0) (0,0)"))._wallRing!.segments[0]!.reversed).toBe(true);
});

it("points at the join, never bridges a gap or silently takes the court", () => {
  const broken = source(pitch, mixed + "\n" + court).replace("(0,7540) (0,0)", "(0,7540) (0,1)");
  expect(code(broken.replace("units mm", "units mm grid 5"))).toEqual([]);
  expect(code(broken.replace("units mm", "units mm grid 1"))).toContain("E_ROOF_WALL");
  const d = compile(broken).diagnostics.find((d) => d.code === "E_ROOF_WALL")!;
  expect(d.message).toMatch(/ww.*wn.*\(0,1\).*\(0,0\).*endpoint.*order/);
  expect(broken.slice(d.span!.start, d.span!.end)).toBe("wn");
  expect(code(broken.replace("(0,1)", "(0,0)"))).toEqual([]);
  expect(code(broken.replace("units mm", "units mm\ngrid 5"))).toEqual([]);
  for (const list of ["(wn,ws,ww)", "(wn,we,ws,missing)", "(wn,we,ws,wn)", "(wn,ws,we,ww)", "(wn)", "(wn,we,ws,court)"])
    expect(code(broken.replace("(wn,we,ws,ww)", list))).toContain("E_ROOF_WALL");
  for (const list of ["()", "(wn,)", "(wn,we) wall ww", "wn wall (we,ww)"])
    expect(code(source().replace("(wn,we,ws,ww)", list))).toContain("E_PARSE");
  expect(code(source().replace("we exterior", "we partition"))).toContain("E_ROOF_WALL");
  expect(code(source().replace("415 {", "415 status demolish {"))).toContain("E_ROOF_WALL");
  expect(code(source().replace("overhang 400", "overhang 0"))).toContain("E_ROOF_OVERHANG");
  expect(code(source().replace("(4485,0) }", "arc (4485,0) radius 5000 }"))).toContain("E_ROOF_CURVED");
});

it("rejects a step, spike, crossing, self-touch, disconnected circuit and swallowed recess", () => {
  const path = (p: string, q: string, t = 400) =>
    plan(`wall id=a exterior thickness 400 { ${p} }
wall id=b exterior thickness ${t} { ${q} }
roof overhang 400 wall (a,b)`);
  const end = "(4000,0) (4000,5000) (0,5000) (0,0)";
  const step = path("(0,0) (2000,0)", "(2000,0) " + end, 415);
  expect(compile(step).diagnostics.find((d) => d.code === "E_ROOF_WALL")?.message).toContain("straight");
  expect(code(step.replace("415", "400"))).toEqual([]);
  for (const s of [
    path("(0,0) (5000,0) (4000,0)", end),
    path("(0,0) (4000,5000) (4000,0)", "(4000,0) (0,5000) (0,0)"),
    path("(0,0) (2000,0) (4000,0)", "(4000,0) (4000,5000) (2000,0) (0,5000) (0,0)"),
    path("(0,0) (4000,0)", "(5000,0) (5000,5000) (6000,5000)"),
  ])
    expect(code(s)).toContain("E_ROOF_WALL");
  expect(code(path("(0,0) (1000,0) (1000,3000) (2000,3000) (2000,0) (4000,0)", end))).toContain(
    "E_ROOF_SELF_INTERSECT",
  );
});

it("keeps the last host in analysis, placement, editing and loss reporting", () => {
  const s = source();
  const facts = describe(s, { facts: ["depends", "provenance"] });
  const dep = facts.depends!.elements.find((e) => e.kind === "roof")!;
  expect(dep.on).toEqual([...ids].sort());
  expect(dep.hostWallIds).toEqual(ids);
  expect(dep.hostWallId).toBeUndefined();
  const placement = facts.provenance!.elements.find((e) => e.kind === "roof")!;
  expect(placement.to).toEqual(ids);
  expect(placement.hostWallIds).toEqual(ids);
  expect(placement.hostWallId).toBeUndefined();
  expect(
    impact(s, s.replace("ww exterior thickness 400", "ww exterior thickness 430")).changed.find(
      (e) => e.kind === "roof",
    )?.why,
  ).toEqual([{ via: "host", name: "ww", change: "rethickened" }]);
  expect(planToJson(s).dropped).toContainEqual({ clause: "roof", count: 1, ids: ["roof_1"] });
  expect(format(s)).toContain("wall (wn, we, ws, ww)");
  expect(surface(roof(format(s)))).toBe(surface(roof(s)));
  expect(completion(s, s.lastIndexOf("ww")).map((o) => o.label)).toContain("ww");
  const edits = rename(s, s.lastIndexOf("ww"), "westWall")!;
  expect(edits).toHaveLength(2);
  const edited = edits
    .sort((a, b) => b.span.start - a.span.start)
    .reduce((text, { span, newText }) => text.slice(0, span.start) + newText + text.slice(span.end), s);
  expect(surface(roof(edited))).toBe(surface(roof(s)));
  expect(roof(edited)._wallRing?.ids[3]).toBe("westWall");
});

it("offers only wall ids at the scalar selector and throughout a wrapped roof list", () => {
  for (const tail of ["wall ", "wall (", "wall (wn,", "\nwall (wn,\n", "wall (wn,we,w"]) {
    const s = plan(`${mixed} roof overhang 400 ${tail}`);
    expect(completion(s, s.lastIndexOf("\n")).map((o) => o.label)).toEqual(ids);
  }
});

it("keeps a parenthesised singleton in the single host field of both reports", () => {
  const s = source("", single).replace(select, "wall (ring)");
  const facts = describe(s, { facts: ["depends", "provenance"] });
  expect(facts.ok).toBe(true);
  for (const rows of [facts.depends!.elements, facts.provenance!.elements]) {
    const host = rows.find((e) => e.kind === "roof")!;
    expect(host.hostWallId).toBe("ring");
    expect(host.hostWallIds).toBeUndefined();
  }
});

it("reports the refused last wall once and still reports an unrelated missing host", () => {
  const plugin = registerElement({
    ...wall,
    resolve(node, ctx) {
      const result = wall.resolve(node, ctx);
      if (ctx.id === "ww") Reflect.deleteProperty(result, "points");
      return result;
    },
  });
  const errors = (s: string) => compile(s, { plugins: [plugin] }).diagnostics.filter((d) => d.severity === "error");
  const s = source("");
  expect(code(s)).toEqual([]);
  expect(errors(s).map((d) => d.code)).toEqual(["E_PLUGIN_SHAPE"]);
  const unrelated = errors(s.replace("ws,ww)", "ws,ghost)"));
  expect(unrelated.map((d) => d.code)).toEqual(["E_PLUGIN_SHAPE", "E_ROOF_WALL"]);
  expect(unrelated[1]!.message).toContain('Wall "ghost"');
});

it("reserves every host before optional dependency and placement detail", () => {
  const { plan, ir } = resolved(source(""));
  const index = indexStatements(plan!);
  const steps = MAX_EVAL_STEPS - listSteps(ids);
  const deps = dependsFacts(ir!, index, { steps });
  const placement = provenanceFacts(ir!, indexProvenance(plan!, index), { steps, indexed: "paid" });
  expect(deps.elements.find((e) => e.kind === "roof")).toMatchObject({ omitted: "budget", on: [], hostWallIds: ids });
  expect(placement.elements.find((e) => e.kind === "roof")).toMatchObject({ omitted: "budget", hostWallIds: ids });
});

it("resolves two independently placed circuits by qualified id", () => {
  const s = plan(`component part() {\n${mixed}\n}
place part() as left at (0,0)
place part() as right at (10000,0) rotate 90 mirror x
roof overhang 400 wall (left.wn,left.we,left.ws,left.ww)
roof overhang 400 wall (right.wn,right.we,right.ws,right.ww)`);
  const roofs = resolved(s).ir!.elements.filter((e): e is RRoof => e.kind === "roof");
  expect(roofs.map((r) => r._wallRing!.ids)).toEqual(["left", "right"].map((name) => ids.map((id) => name + "." + id)));
  expect(code(s.replace("right.ww)", "left.ww)"))).toContain("E_ROOF_WALL");
});

it("uses the local face for the ceiling limit, dormer depth and opening warnings", () => {
  const east = source("rise left pitch 45 eaves 1000 ceiling 1415");
  expect(code(east)).toEqual([]);
  expect(code(east.replace("1415", "1416"))).toContain("E_ROOF_CEILING");
  const dormer = source("ridge x pitch 45 eaves 1200 dormer down 500 2500 eaves 1540 pitch 10");
  expect(code(dormer)).toContain("E_ROOF_DORMER");
  expect(code(dormer.replace("1540", "1550"))).toEqual([]);
  const win = source("ridge y pitch 45 eaves 1250 ceiling 1300", mixed + "\nwindow on ww at 2500 width 1000 head 2000");
  const warnings = (s: string) =>
    lint(s)
      .map((d) => d.code)
      .filter((c) => c === "W_OPENING_ABOVE_LINING" || c === "W_OPENING_ABOVE_ROOF");
  expect(warnings(win).sort()).toEqual(["W_OPENING_ABOVE_LINING", "W_OPENING_ABOVE_ROOF"]);
  const lower = win.replace("head 2000", "head 1200");
  expect(code(lower)).toEqual([]);
  expect(warnings(lower)).toEqual([]);
});

it.each(["ridge x", "edges eave eave eave eave"])("limits the lining by the thinner eave of %s", (form) => {
  for (const north of [200, 420]) {
    const walls = rectangle([0, 0, 4485, 7540], [north, 420, north === 200 ? 420 : 200, 420]);
    // At 45 degrees the plane gains the wall thickness from the outer to the inner face.
    const s = source(`${form} pitch 45 eaves 1000 ceiling 1200`, walls);
    expect(code(s)).toEqual([]);
    expect(code(s.replace("1200", "1201"))).toEqual(["E_ROOF_CEILING"]);
  }
});

it("measures a partition opening under a wing that runs into a listed main roof", () => {
  const s = plan(`${rectangle([0, 0, 10000, 7000], [200, 420, 420, 420])}
wall id=wing exterior thickness 200 { (2000,-5000) (8000,-5000) (8000,0) (2000,0) close }
wall id=part partition thickness 100 height 5000 { (3000,500) (7000,500) }
door id=d on part at 2000 width 1000 head 3601
${over} ridge x pitch 45 eaves 1000
roof overhang 400 wall wing ridge y pitch 45 eaves 1000`);
  expect(roofValleys(resolved(s).ir!).meetings).toHaveLength(1);
  // Jambs at x = 4500 and 5500. The wing reaches 1000 + (4500 - 1900) = 3600
  // at each, above the main plane at 1000 + (500 + 100) = 1600.
  const above = (text: string) => lint(text).filter((d) => d.code === "W_OPENING_ABOVE_ROOF");
  const warnings = above(s);
  expect(warnings).toHaveLength(1);
  expect(warnings[0]!.message).toContain("3600 mm at (4500, 500)");
  expect(warnings[0]!.hints?.[0]).toContain("head 3600");
  const clear = s.replace("head 3601", "head 3600");
  expect(code(clear)).toEqual([]);
  expect(above(clear)).toEqual([]);
});

it("keeps the lined floor inside an enclosure around the entire listed bearing", () => {
  const walls = rectangle([0, 0, 4000, 3000], [200, 420, 420, 420]);
  const s = source(
    "rise up pitch 45 eaves 2200 ceiling 2100",
    `${walls}
wall id=fence partition thickness 100 { (-500,-500) (4500,-500) (4500,3500) (-500,3500) close }
room id=r at (-3000,-3000) size 10000x9000 label "Hall"`,
  );
  expect(code(s)).toEqual([]);
  // Inside the walls: (4000 - 210 - 210) * (3000 - 100 - 210) = 9.6302 m², all above 2 m.
  expect(describe(s, { facts: ["headroom"] }).headroom!.rooms[0]).toMatchObject({
    floor_m2: 9.63,
    bands: { from_2_m2: 9.63, from_1_to_2_m2: 0, under_1_m2: 0 },
  });
});

it("tests the wing's reach over a stair with the thickness at its gable end", () => {
  const stair = (end: number) => {
    const s = plan(`wall id=shell exterior thickness 300 { (0,0) (9000,0) (9000,8000) (0,8000) close }
stair id=s at (4000,1150) size 1000x3300 dir down
${rectangle([2000, -5000, 7000, end], [420, 420, 200, 420])}
roof overhang 500 wall shell edges eave eave eave eave pitch 45 eaves 900 ceiling 700
roof overhang 500 ${select} ridge y pitch 45 eaves 2500 ceiling 2300`);
    expect(code(s)).toEqual([]);
    return describe(s, { facts: ["stairs"] }).stairs![0]!;
  };
  // Main outline at -650. From the wing lining at -900 the gap is 250, beyond
  // the south wall's 200. Main lining over the stair: 700 + (1150 - 150) = 1700.
  expect(stair(-800).under_roof).toEqual({ roof_level: 0, head_mm: 1700, flight_mm: 1700 });
  // At -750 the south outer face reaches -650 and the higher wing may run in.
  expect(stair(-750).under_roof).toEqual({ omitted: "partly-uncovered" });
});

it("clips the upper garage panel at the actual west face of the lower roof", () => {
  const s = plan(`level 1 height 3000 {
${rectangle([0, 0, 5310, 8760], [420, 420, 420, 200])}
${over} ridge y pitch 45 eaves 5000 }
level 2 height 3000 {
wall id=shell exterior thickness 240 { (-500,0) (5310,0) (5310,8760) (-500,8760) close }
room id=g at (-500,0) size 5810x8760 label "Hall"
door garage id=gate at (1650,0) width 3500 wall shell lift standard head 1500 }`);
  const lift = (text: string) => {
    expect(code(text)).toEqual([]);
    return describe(text).levels![1]!.doors[0]!.lift!;
  };
  // 1650 - 3500/2 = -100, exactly the west face. 5000 - 3000 - 1500 = 500.
  expect(lift(s).headroom_mm).toBe(500);
  expect(lift(s.replace("1650", "1649")).headroom_omitted).toBe("partly-covered");
});

it("distinguishes the whole support from one shared wall or a matching polygon", () => {
  const g = source("ridge x pitch 45 eaves 1200 ceiling 1300");
  const other =
    "wall id=aa exterior thickness 200 { (4485,0) (4485,3100) (0,3100) (0,0) }\nroof overhang 410 wall (wn,aa) ridge x pitch 42 eaves 1500";
  for (const [extra, conflict] of [
    [other, false],
    [`${over} ridge x pitch 37 eaves 1600`, true],
  ] as const) {
    const s = g.replace(over, extra + "\n" + over);
    expect(code(s)).toEqual([]);
    expect(lint(s).some((d) => d.code === "W_ROOF_CONFLICT")).toBe(conflict);
  }
  const s = source("");
  expect(impact(s, s.replace(over, polygon)).changed.find((e) => e.kind === "roof")?.detail).toBe(
    "no longer follows a wall",
  );
});

it("bounds repeated selectors and a long missing id", () => {
  for (const names of [Array(8000).fill("wn").join(","), "wn," + "a".repeat(60000)]) {
    const errors = compile(source().replace("wn,we,ws,ww", names)).diagnostics;
    expect(errors.map((d) => d.code)).toContain("E_ROOF_WALL");
    expect(JSON.stringify(errors).length).toBeLessThan(1500);
  }
});

it("carries the roof over the upper stairs and uses the last wall for a ridge cut", () => {
  const stairs = THREE_STAIRS.replace(
    /wall id=main[^\n]+/,
    mixed.replaceAll("4485", "9000").replaceAll("7540", "7000").replaceAll("415", "400").replaceAll("420", "400"),
  )
    .replace("on main at 30500", "on ww at 5500")
    .replace("on main at 12500", "on we at 3500")
    .replace("wall main", select);
  const levels = describe(stairs, { facts: ["stairs", "headroom"] }).levels!;
  expect(levels[1]!.stairs!.find((s) => s.id === "c")!.under_roof).toMatchObject({
    past_line: true,
    past_mm: 407.612,
    roof_level: 2,
  });
  expect(levels[1]!.stairs!.find((s) => s.id === "b")!.under_roof).toMatchObject({ head_at_most_mm: 229.28 });
  expect(lint(stairs).map((d) => d.code)).toContain("W_STAIR_PAST_ROOF");
  const g = source("ridge x pitch 37 eaves 1250 ceiling 1340", mixed + "\n" + court);
  const ridges = compile(g, { overlays: ["headroom"] })
    .scene!.nodes.filter(isRidge)
    .map((n) => n.prim);
  expect(ridges).toContainEqual(expect.objectContaining({ a: { x: 200, y: 3775 }, b: { x: 4277.5, y: 3775 } }));
});

it("uses both gable walls over the garage door on the upper storey", () => {
  const hall = mixed
    .replaceAll("4485", "5310")
    .replaceAll("7540", "8760")
    .replaceAll(/thickness \d+/g, "thickness 240");
  const upper = `wall id=shell exterior thickness 240 { (0,0) (5310,0) (5310,8760) (0,8760) close }
room id=g at (0,0) size 5310x8760 label "Hall"
door garage id=gate at (2655,0) width 3500 wall shell lift standard head 1500`;
  const house = plan(`level 1 height 3000 { ${hall}\n${over} ridge y pitch 45 eaves 4000 }
level 2 height 3000 { ${upper} }`);
  // 4000 + (2655 - 1750 + 120) - 3000 - 1500 = 525 at either jamb.
  expect(describe(house).levels![1]!.doors[0]!.lift?.headroom_mm).toBe(525);
  expect(describe(house.replace("eaves 4000", "eaves 4000 ceiling 3900")).levels![1]!.doors[0]!.lift?.headroom_mm).toBe(
    185,
  );
});

it("keeps the attic gap when different floor lines claim the same circuit in another order", () => {
  const lower = mixed
    .replaceAll("4485", "7500")
    .replaceAll("7540", "8500")
    .replaceAll(/thickness \d+/g, "thickness 200");
  const attic = (extra: string) =>
    plan(`level 1 height 2570 slab 250 {
    ${lower}
    room id=z at (0,0) size 7500x8500
    ${over} rise up pitch 37 eaves 1250
    ${extra}
  }
  level 2 height 2100 {
    wall exterior thickness 400 { (0,1) (0,6701) }
    wall exterior thickness 400 { (0,7601) (0,8500) }
    wall exterior thickness 400 { (7000,0) (7000,6800) }
    wall exterior thickness 400 { (0,0) (7500,0) }
    room id=a at (0,0) size 7000x6848 label "a" uses storage
  }`);
  const gaps = (extra: string) => {
    const s = attic(extra);
    expect(code(s)).toEqual([]);
    return lint(s).filter((d) => d.code === "W_EXTERIOR_RING_OPEN");
  };
  expect(gaps("")).toHaveLength(0);
  expect(gaps("roof overhang 400 wall (ws,we,wn,ww) rise up pitch 30 eaves 1250")).toHaveLength(1);
});

it("joins a wing at its listed end, not at the first wall", () => {
  const wing = rectangle([0, 0, 5600, 4400], [200, 420, 415, 420]);
  const s = plan(`wall id=main exterior thickness 420 { (-5900,4400) (5600,4400) (5600,11940) (-5900,11940) close }
${wing}
roof overhang 400 wall main ridge x pitch 37 eaves 1250
roof overhang 350 ${select} ridge y pitch 22 eaves 2600`);
  const ir = resolved(s).ir!;
  expect(roofValleys(ir).meetings).toHaveLength(1);
  const roofs = ir.elements.filter((e): e is RRoof => e.kind === "roof");
  const { alone } = wingEnds(roofs, ir.walls);
  // The shared run is the south wall, 415 / 2 = 207.5 mm each side.
  expect(alone).toMatchObject([
    {
      band: [
        { x: 5600, y: 4400 },
        { x: 0, y: 4400 },
      ],
      half: 207.5,
    },
  ]);
});
