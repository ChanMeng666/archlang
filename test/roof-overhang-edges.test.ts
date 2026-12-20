/** Wall-derived hips, measured at the wall faces and on the finished floor. */
import { describe, expect, it } from "vitest";
import { compile, describe as describePlan, format, makeVirtualWorld, resolvePlan, type RRoof } from "../src/index.js";

const box = "(0,0) (9000,0) (9000,7000) (0,7000)";
const ell = "(0,0) (9000,0) (9000,3000) (4500,3000) (4500,7000) (0,7000)";
const hip = "edges eave eave eave eave";
const plan = (
  form = hip,
  ring = box,
  room = "at (0,0) size 9000x7000",
  thickness = 400,
  overhang = 400,
  tail = "37 eaves 1250 ceiling 1340 flat 2240",
) => `plan "Hip" {
  units mm
  wall id=s exterior thickness ${thickness} { ${ring} close }
  room id=attic ${room} label "Bedroom" uses bedroom
  roof overhang ${overhang} wall s ${form} pitch ${tail}
}
`;

function roof(src: string, world = makeVirtualWorld({})) {
  const result = resolvePlan(src, { world });
  expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return result.ir!.elements.find((e): e is RRoof => e.kind === "roof")!;
}
function facts(src: string) {
  const d = describePlan(src, { facts: ["headroom", "woflv"] });
  expect(d.ok).toBe(true);
  expect(d.headroom!.rooms[0]!.omitted).toBeUndefined();
  return [d.headroom!, d.woflv!] as const;
}

describe("overhang edges", () => {
  // The first two start along x, the others along y. Cover both windings and a new first corner.
  it.each([
    [box, "at (0,0) size 9000x7000", 400, 400, "37 eaves 1250 ceiling 1340 flat 2240", "x", "y"],
    [
      "(5700,4800) (-300,4800) (-300,0) (5700,0)",
      "at (-300,0) size 6000x4800",
      200,
      250,
      "45 eaves 900 ceiling 800 slope 3/4 flat 2000",
      "x",
      "y",
    ],
    ["(0,0) (0,7000) (9000,7000) (9000,0)", "at (0,0) size 9000x7000", 300, 960, "33 ceiling 650", "y", "x"],
    [
      "(8100,-100) (8100,5800) (0,5800) (0,-100)",
      "at (0,-100) size 8100x5900",
      280,
      100,
      "40 eaves 850 ceiling 700 slope 1/2",
      "y",
      "x",
    ],
  ] as const)("opposite eaves match the exact gable patches and both facts on %s", (ring, room, t, h, tail, a, b) => {
    const read = (form: string) => {
      const src = plan(form, ring, room, t, h, tail);
      return [roof(src).surfaces, ...facts(src)];
    };
    expect(read("edges eave verge eave verge")).toStrictEqual(read(`ridge ${a}`));
    expect(read("edges verge eave verge eave")).toStrictEqual(read(`ridge ${b}`));
  });

  it("takes the eaves at the outside and the knee at the inside of the clockwise ring", () => {
    const src = plan();
    const { surfaces, hips } = roof(src);
    const outside = surfaces!.filter((s) => s.kind === "roof");
    expect(outside).toHaveLength(4);
    expect(outside[0]!.datum).toEqual({
      z: 1250,
      line: [
        { x: -200, y: -200 },
        { x: 9200, y: -200 },
      ],
    });
    expect(outside[0]!.ridge).toEqual([
      { x: 3500, y: 3500 },
      { x: 5500, y: 3500 },
    ]);
    // 1250 + 3700 tan(37°) at the ridge, 1250 - 400 tan(37°) at the drip.
    expect(Math.max(...outside[0]!.z)).toBeCloseTo(4038.15, 2);
    expect(Math.min(...outside[0]!.z)).toBeCloseTo(948.58, 2);
    const knee = surfaces!.find((s) => s.source === "inner-face")!;
    expect(knee.datum).toEqual({
      z: 1340,
      line: [
        { x: 200, y: 200 },
        { x: 8800, y: 200 },
      ],
    });
    expect(knee.z).toEqual([1340, 1340, 2240, 2240]);
    expect(hips).toHaveLength(5);
    const drawn = compile(src).scene!.nodes.filter((n) => n.layerName === "A-ROOF" && n.prim.t === "line");
    expect(drawn).toHaveLength(5);
    expect(drawn.every((n) => n.lineType === "dashed" && n.lineWeight === "thin")).toBe(true);

    // Inside 8.6 × 6.6. At 2 m subtract 0.660 / tan(37°) = 0.875849582 m on each side.
    // 6.848301 × 4.848301 = 33.202623. Half the remaining 23.557377 counts too.
    const [head, woflv] = facts(src);
    expect(head.rooms[0]).toMatchObject({
      floor_m2: 56.76,
      bands: { from_2_m2: 33.2, from_1_to_2_m2: 23.56, under_1_m2: 0 },
    });
    expect(woflv.totals.counted_m2).toBe(44.98);
    expect(head.rooms[0]!.lines).toHaveLength(4);
    expect(head.rooms[0]!.lines).toContainEqual({
      threshold_mm: 2000,
      from: { x: 1075.85, y: 1075.85 },
      to: { x: 7924.15, y: 1075.85 },
    });
    expect(facts(src.replace("400 wall s", "850"))).toEqual([head, woflv]);
    expect(
      roof(
        src.replace(
          "400 wall s edges eave eave eave eave pitch 37 eaves 1250 ceiling 1340 flat 2240",
          "600 edges eave eave eave eave pitch 30",
        ),
      ).hips,
    ).toHaveLength(5);
  });

  it("draws the same contours at the collar and across the slopes, cut by a void", () => {
    const src = plan().replace("1340 flat 2240", "800 slope 3/4 flat 2000");
    expect(format(src)).toContain("ceiling 800 slope 3 / 4 flat 2000");
    const lines = facts(src)[0].rooms[0]!.lines!;
    expect(lines).toHaveLength(8);
    expect(lines).toEqual(facts(src.replace(" flat 2000", ""))[0].rooms[0]!.lines);
    const cut = src.replace("  roof", "  void at (4000,1500) size 1000x600\n  roof");
    const [head] = facts(cut);
    expect(head.rooms[0]!.lines).toHaveLength(9);
    expect(head.rooms[0]!.lines).toContainEqual({
      threshold_mm: 2000,
      from: { x: 1800, y: 1800 },
      to: { x: 4000, y: 1800 },
    });
    const nodes = compile(cut, { overlays: ["headroom"] }).scene!.nodes;
    expect(nodes.filter((n) => n.layerName === "A-CLNG-HGHT" && n.prim.t === "line")).toHaveLength(9);
  });

  it("clips to each triangular patch and measures diagonal slopes", () => {
    const src = plan(
      hip,
      "(4500,-1000) (9000,3500) (4500,8000) (0,3500)",
      "at (2500,1500) size 4000x4000",
      400,
      400,
      "45 eaves 1250 ceiling 800",
    );
    // The 4 m square loses four right triangles with legs 0.4√2 − 0.5 and 1.4√2 − 0.5 m.
    const [head] = facts(src);
    expect(head.rooms[0]).toMatchObject({
      floor_m2: 16,
      bands: { from_2_m2: 11.62, from_1_to_2_m2: 4.37, under_1_m2: 0.01 },
    });
    expect(head.rooms[0]!.lines).toContainEqual({
      threshold_mm: 2000,
      from: { x: 2500, y: 2979.9 },
      to: { x: 3979.9, y: 1500 },
    });
  });

  it("keeps each word on its wall segment after a mirror and quarter turn", () => {
    const world = makeVirtualWorld({ "m.arch": plan("edges verge eave wall verge") });
    const r = roof(
      'plan "P" {\n units mm\n import "m.arch" as m\n place m() as h at (10000,10000) rotate 90 mirror x\n}',
      world,
    );
    expect(r.edges).toEqual(["verge", "eave", "wall", "verge"]);
    expect(r.ring.slice(1, 3)).toEqual([
      { x: 10600, y: 400 },
      { x: 2400, y: 400 },
    ]);
    expect(r.surfaces![0]!.datum.line).toEqual([
      { x: 10200, y: 800 },
      { x: 2800, y: 800 },
    ]);
    expect(r.surfaces![1]!.datum.line).toEqual([
      { x: 9800, y: 1200 },
      { x: 3200, y: 1200 },
    ]);
  });

  it("follows an L with verges and counts straight wall splits", () => {
    const src = plan("edges eave wall wall wall wall verge", ell, `polygon ${ell}`);
    // Two arms 8.6 × 2.6 and 4.1 × 4.0. The low strip spans the full 8.6 m.
    expect(facts(src)[0].rooms[0]).toMatchObject({
      floor_m2: 38.76,
      bands: { from_2_m2: 31.23, from_1_to_2_m2: 7.53, under_1_m2: 0 },
    });
    const split = plan(hip + " eave", box.replace("(9000,0)", "(3000,0) (9000,0)"));
    expect(roof(split).edges).toHaveLength(5);
    expect(facts(split)).toEqual(facts(plan()));
  });

  it("distinguishes hips sharing a line from two roofs covering the same floor", () => {
    const src = plan().replace("  roof", "  roof overhang 300 wall s ridge x pitch 40 ceiling 900\n  roof");
    expect(describePlan(src, { facts: ["headroom"] }).headroom!.rooms).toEqual([
      { id: "attic", omitted: "overlapping-ceilings" },
    ]);
  });

  it.each([
    ["91", "E_ROOF_PITCH", "91"],
    ["37 eaves 1250 ceiling 1800", "E_ROOF_CEILING", "ceiling 1800"],
    ["37 eaves 1250 ceiling 1300 slope 2", "E_ROOF_CEILING", "slope 2"],
    ["37 eaves 1250 ceiling 1200 flat 7000", "E_ROOF_CEILING", "flat 7000"],
  ])("keeps the pitch and lining checks at the offending clause for %s", (tail, code, clause) => {
    const src = plan().replace(/pitch .*/, `pitch ${tail}`);
    const errors = compile(src).diagnostics.filter((d) => d.severity === "error");
    expect(errors.map((d) => d.code)).toEqual([code]);
    const span = errors[0]!.span!;
    expect(src.slice(span.start, span.end)).toBe(clause);
  });

  it.each([
    [box, "edges", "E_ROOF_EDGES"],
    [box, "edges eave wall eave", "E_ROOF_EDGES"],
    [box, "edges verge wall wall verge", "E_ROOF_EDGES"],
    [ell, hip + " eave eave", "E_ROOF_EDGES"],
    [ell, "edges eave verge eave wall wall wall", "E_ROOF_EDGES"],
    [box.replace("(9000,0)", "(3000,0) (9000,0)"), "edges eave wall eave eave eave", "E_ROOF_EDGES"],
    [box.replace("(9000,0)", "arc (9000,0) radius 6000"), hip, "E_ROOF_CURVED"],
  ])("refuses %s %s with a source span", (ring, words, code) => {
    const src = plan(words, ring);
    const errors = compile(src).diagnostics.filter((d) => d.severity === "error");
    expect(errors.map((d) => d.code)).toEqual([code]);
    const span = errors[0]!.span!;
    expect(src.slice(span.start, span.end)).toBe(
      code === "E_ROOF_EDGES" ? words : src.trim().split("\n").at(-2)!.trim(),
    );
  });
});
