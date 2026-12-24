/**
 * A flat roof's written height, `roof … eaves <mm>` with no pitch (card RM9.464, RM-D416): the clause, its refusals,
 * and that it is data. `RRoof.eaves` is the only thing it adds: no plane, no drawing, no measurement.
 */
import { describe as suite, expect, it } from "vitest";
import { diffPlans } from "../src/diff.js";
import { format } from "../src/format.js";
import { impact } from "../src/impact.js";
import { compile, describe as describePlan, lint, makeVirtualWorld, resolvePlan } from "../src/index.js";
import type { RRoof } from "../src/ir.js";

const RING = "wall id=garage exterior thickness 300 height 4000 { (0,0) (6000,0) (6000,5000) (0,5000) close }";
const POLY = "roof polygon (150,150) (5850,150) (5850,4850) (150,4850)";
const garage = (roof: string, before = "") =>
  `plan "Garage" {\n  units mm\n${before}  ${RING}\n  room id=g at (0,0) size 6000x5000 label "Garage" uses garage\n  door id=d on garage at 1500 width 1000\n  ${roof}\n}\n`;
const roofs = (src: string, opts = {}): RRoof[] =>
  (resolvePlan(src, opts).ir?.elements ?? []).filter((e): e is RRoof => e.kind === "roof");
const errors = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "error");
const at = (src: string, d: { span?: { start: number; end: number } }) => src.slice(d.span!.start, d.span!.end);

suite("a flat roof's height", () => {
  it.each([
    [`${POLY} eaves 3700`, 3700],
    ["roof overhang 500 eaves 3700", 3700],
    ["roof overhang 500 wall garage eaves 3000 + 700 status existing", 3700],
    [`${POLY} eaves 0.5`, 0.5],
    [`${POLY} eaves 100000`, 100000],
  ])("%s: the top, and no planes", (roof, eaves) => {
    const src = garage(roof);
    expect(errors(src)).toEqual([]);
    const [r] = roofs(src);
    expect(r?.eaves).toBe(eaves);
    expect(r?.surfaces).toBeUndefined();
    expect(r?.status).toBe(roof.includes("status") ? "existing" : undefined);
    const once = format(src);
    expect(once).toContain(`eaves ${roof.includes("+") ? "3000 + 700" : eaves}`);
    expect(format(once)).toBe(once);
    expect(roofs(once)[0]?.eaves).toBe(eaves);
  });

  it("draws, describes and lints as the roof without it", () => {
    for (const outline of [POLY, "roof overhang 500"]) {
      const [bare, high] = [garage(outline), garage(`${outline} eaves 3700`)];
      expect(roofs(bare)[0]).not.toHaveProperty("eaves");
      expect(compile(high).svg).toBe(compile(bare).svg);
      expect(describePlan(high)).toEqual(describePlan(bare));
      expect(lint(high)).toEqual(lint(bare));
    }
  });

  it.each(["0", "-5", "100001", "1 / 0"])("eaves %s is refused at the clause, with no fix", (v) => {
    const src = garage(`${POLY} eaves ${v}`);
    const [d, ...rest] = errors(src);
    expect(rest).toEqual([]);
    expect(at(src, d!)).toContain(v === "1 / 0" ? "1 / 0" : `eaves ${v}`);
    expect(d!.code).toBe(v === "1 / 0" ? "E_DIV_ZERO" : "E_HEIGHT_RANGE");
    expect(d!.fixes).toBeUndefined();
  });

  it.each(["ceiling 2400", "flat 2400", "slope 1/2", "pitch 1", "eaves 3000", "rise up pitch 1", "ridge x pitch 9"])(
    "`%s` after it is refused, and the message says where it goes",
    (tail) => {
      const src = garage(`${POLY} eaves 3700 ${tail}`);
      const [d] = errors(src);
      expect(d).toMatchObject({ code: "E_PARSE", message: expect.stringContaining("a flat roof's height") });
      expect(at(src, d!)).toBe(tail.split(" ")[0]);
    },
  );

  it("a `wall <id>` after it is told its place; a wall statement on the line is still one", () => {
    const says = (roof: string) => errors(garage(roof))[0]?.message;
    expect(says("roof overhang 500 eaves 3700 wall garage")).toContain("roof overhang <mm> wall <id> eaves <mm>");
    expect(says("roof overhang 500 wall garage eaves 3700 wall garage")).toContain("written once, before `eaves`");
    expect(says(`${POLY} eaves 3700 wall garage`)).toContain("a `roof polygon` takes no `wall`");
    const next = "wall id=p partition thickness 100 { (3000,0) (3000,5000) }";
    for (const roof of [`${POLY} eaves 3700 ${next}`, `${POLY} eaves 3700\n  ${next}`])
      expect(errors(garage(roof))).toEqual([]);
  });

  it("a `verge` after it keeps its own message", () => {
    expect(errors(garage(`${POLY} eaves 3700 verge 200`))[0]?.message).toContain("takes no `verge`");
  });

  it("is a clause on the roof's line alone, and never before `=` or `(`", () => {
    expect(errors(garage(`${POLY}\n  eaves 3700`))[0]?.message).toContain('Unknown statement "eaves"');
    const set = garage(`${POLY}\n  eaves = 5`, "  let eaves = 1\n");
    expect(errors(set)).toEqual([]);
    expect(roofs(set)[0]).not.toHaveProperty("eaves");
    expect(roofs(garage(`${POLY} eaves eaves`, "  let eaves = 3700\n"))[0]?.eaves).toBe(3700);
    const [call] = errors(garage(`${POLY} eaves (3700)`));
    expect(call).toMatchObject({ code: "E_UNKNOWN_COMPONENT" });
    expect(call?.hints?.join()).toContain("also a roof clause");
  });

  it("each storey's is its own, and a placed plan keeps it, turned and mirrored", () => {
    const two = `plan "Two" {\n  units mm\n  level 1 height 2600 {\n  ${RING}\n  ${POLY} eaves 2500\n  }\n  level 2 height 2700 {\n  ${RING}\n  ${POLY} eaves 3300\n  }\n}\n`;
    expect(
      resolvePlan(two).levels.map((l) => l.ir.elements.flatMap((e) => (e.kind === "roof" ? [(e as RRoof).eaves] : []))),
    ).toEqual([[2500], [3300]]);
    const world = makeVirtualWorld({ "g.arch": garage(`${POLY} eaves 3700`) });
    for (const how of ["", " rotate 90", " mirror x", " rotate 270 mirror y"]) {
      const src = `plan "P" {\n  units mm\n  import "g.arch" as g\n  place g() as h at (1000,2000)${how}\n}\n`;
      const [r, ...rest] = roofs(src, { world });
      expect(rest).toEqual([]);
      expect(r?.eaves).toBe(3700);
      expect(r?.surfaces).toBeUndefined();
    }
  });
});

suite("diffPlans and impact read it", () => {
  const change = (a: string, b: string) => diffPlans(garage(a), garage(b)).roofs;

  it("a changed, added or dropped height is `changed`, and the two directions mirror each other", () => {
    const row = { id: "roof_1", change: "changed" };
    expect(change(`${POLY} eaves 3700`, `${POLY} eaves 3500`)).toEqual([
      { ...row, eavesBeforeMm: 3700, eavesAfterMm: 3500 },
    ]);
    expect(change(POLY, `${POLY} eaves 3500`)).toEqual([{ ...row, eavesAfterMm: 3500 }]);
    expect(change(`${POLY} eaves 3500`, POLY)).toEqual([{ ...row, eavesBeforeMm: 3500 }]);
    expect(change(`${POLY} eaves 3700`, `${POLY} eaves 3700`)).toEqual([]);
    expect(change(POLY, POLY)).toEqual([]);
  });

  it("against a pitched roof the flat side has its height alone", () => {
    const flat = `${POLY} eaves 3700`;
    const [mono] = change(flat, `${POLY} rise up pitch 1 eaves 3700`);
    expect(mono).toEqual({
      id: "roof_1",
      change: "changed",
      fallsAfterDeg: [180],
      pitchAfterDeg: 1,
      eavesBeforeMm: 3700,
      eavesAfterMm: 3700,
      ridgeAfterMm: 3782.04,
    });
    const [sided] = change(`${POLY} ridge x pitch 20 eaves 3000 up pitch 10`, flat);
    expect(sided).toMatchObject({ change: "changed", eavesAfterMm: 3700, sidesBefore: [{}, {}] });
    expect(sided).not.toHaveProperty("eavesBeforeMm");
    expect(sided).not.toHaveProperty("sidesAfter");
    expect(sided).not.toHaveProperty("ridgeAfterMm");
  });

  it("a moved roof keeps its pair by its height, and an added or removed one names it", () => {
    const beside = (x: number, h: number) =>
      `roof polygon (${x},0) (${x + 2000},0) (${x + 2000},2000) (${x},2000) eaves ${h}`;
    expect(change(beside(9000, 2400), beside(12000, 2400))).toEqual([
      { id: "roof_1", change: "moved", offset: { dx: 3000, dy: 0 } },
    ]);
    expect(
      change(beside(9000, 2400), beside(12000, 2500))?.map((r) => [r.change, r.eavesBeforeMm, r.eavesAfterMm]),
    ).toEqual([
      ["removed", 2400, undefined],
      ["added", undefined, 2500],
    ]);
  });

  it("impact says it in words, and finds the `let` behind it", () => {
    const h = (v: number) => garage(`${POLY} eaves H`, `  let H = ${v}\n`);
    const r = impact(h(3700), h(3500));
    expect(r.changed).toMatchObject([{ id: "roof_1", kind: "roof", detail: "eaves 3700 mm → 3500 mm" }]);
    expect(JSON.stringify(r.changed[0])).toContain("H");
    const set = impact(garage(POLY), garage(`${POLY} eaves 3500`));
    expect(set.changed).toMatchObject([{ detail: "eaves none → 3500 mm" }]);
  });
});
