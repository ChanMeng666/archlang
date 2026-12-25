/** Wall-derived hips, measured at the wall faces and on the finished floor. */
import { describe, expect, it } from "vitest";
import {
  carriedRoofs,
  compile,
  describe as describePlan,
  format,
  lint,
  makeVirtualWorld,
  type Point,
  resolvePlan,
  type RRoof,
  type RRoom,
} from "../src/index.js";
import { measureHeadroom } from "../src/analyze/headroom.js";
import { ERROR_CATALOG } from "../src/error-catalog.js";
import { fmt2 } from "../src/num-format.js";
import { headroomLayer } from "../src/overlays/headroom.js";
import { symbolExtent, textBox } from "../src/text-layout.js";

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

describe("a lower hip and a gable over the same attic", () => {
  const attic = (form: string, extra = "", room = "at (0,0) size 9000x7000", second = "") => `plan "Upper" {
    units mm
    level 1 "G" height 2570 {
      wall id=s exterior thickness 400 { ${box} close }
      roof overhang 400 wall s ${form} pitch 37 eaves 1250 ceiling 1340
      ${second}
    }
    level 2 "A" height 2400 {
      room id=attic ${room} uses bedroom
      ${extra}
    }
  }`;
  const outline = "roof polygon (-400,-400) (9400,-400) (9400,7400) (-400,7400)";
  const arc = "wall id=c partition thickness 100 { (1000,1000)\n arc (3000,1000) radius 1500 }";
  const second = "roof overhang 300 wall s ridge x pitch 35 eaves 1500 ceiling 1400";
  const refused = "roof-not-carried";

  it.each([
    ["plain", attic(hip), undefined, refused],
    ["away", attic(hip, "", "at (20000,0) size 3000x3000"), "no-lining", "no-lining"],
    ["outline", attic(hip, outline), "roof-outline", refused],
    ["round", attic(hip, "", "circle at (4500,3500) radius 1500"), "curved-room", "curved-room"],
    ["arc", attic(hip, arc), "curved-wall", refused],
    ["two roofs", attic(hip, "", undefined, second), "overlapping-ceilings", refused],
  ] as const)("%s reports the reason and warns only under a roof", (_, src, gable, hipped) => {
    for (const [s, reason] of [
      [src.replace(hip, "ridge x"), gable],
      [src, hipped],
    ] as const) {
      const upper = describePlan(s, { facts: ["headroom", "woflv"] }).levels![1]!;
      expect(upper.headroom!.rooms[0]!.omitted).toBe(reason);
      const warnings = compile(s, { overlays: ["headroom"] }).diagnostics.filter(
        (d) => d.code === "W_HEADROOM_NOT_DRAWN",
      );
      if (!reason || reason === "no-lining") {
        expect(warnings).toHaveLength(0);
        continue;
      }
      expect(warnings).toHaveLength(1);
      expect(warnings[0]!.hints![0]).toContain(reason);
      if (s === src) expect(warnings[0]!.relatedSpans![0]!.span.start).toBe(s.indexOf("roof overhang"));
      if (s.includes(outline)) expect(upper.woflv!.rooms[0]!.withheld_by).toEqual([reason]);
    }
  });

  it.each(["ridge x", hip])("keeps warning after the meter is spent under %s", { timeout: 30_000 }, (form) => {
    const src = attic(form);
    const [low, high] = resolvePlan(src).levels.map((l) => l.ir);
    const room = high!.elements.find((e): e is RRoom => e.kind === "room")!;
    const poly = [
      ...Array.from({ length: 12001 }, (_, i) => ({ x: (9000 * i) / 12000, y: i % 2 ? 2000 : 1900 })),
      { x: 9000, y: 5000 },
      { x: 0, y: 5000 },
    ];
    const rooms = [
      { ...room, poly },
      { ...room, id: "after" },
      { ...room, id: "away", at: { x: 40000, y: 0 } },
    ];
    const plans = [low!, { ...high!, elements: rooms }];
    expect(measureHeadroom(plans)[1]!.map((m) => m.omitted)).toEqual(["budget", "budget", "budget"]);
    const warnings = headroomLayer(
      plans.map((ir) => ({ ir })),
      undefined,
    ).diagnostics;
    expect(warnings).toHaveLength(2);
    expect(warnings[1]!.hints![0]).toContain("after");
    if (form === hip)
      for (const w of warnings) expect(w.relatedSpans![0]!.span.start).toBe(src.indexOf("roof overhang"));
  });

  it.each(["ridge x", hip])("checks range only after a surface can be carried from %s", (form) => {
    // A source coordinate this far out would be rejected before measurement. Translate the resolved floor.
    const [low, high] = resolvePlan(attic(form)).levels.map((l) => l.ir);
    const move = (p: Point) => ({ ...p, x: p.x + 40000000 });
    const room = high!.elements.find((e): e is RRoom => e.kind === "room")!;
    const roof = low!.elements.find((e): e is RRoof => e.kind === "roof")!;
    const walls = low!.walls.map((w) => ({ ...w, points: w.points.map(move) }));
    const surfaces = roof.surfaces!.map((s) => ({ ...s, ring: s.ring.map(move) }));
    const plans = [
      { ...low!, walls, elements: [...walls, { ...roof, ring: roof.ring.map(move), surfaces }] },
      { ...high!, elements: [{ ...room, at: move(room.at) }] },
    ];
    expect(measureHeadroom(plans)[1]![0]!.omitted).toBe(form === hip ? refused : "out-of-range");
    expect(
      headroomLayer(
        plans.map((ir) => ({ ir })),
        undefined,
      ).diagnostics,
    ).toHaveLength(1);
  });

  it("draws the edge gable's ridge upstairs without doubling the downstairs hip", () => {
    const ridges = (form: string) =>
      compile(attic(form), { overlays: ["headroom"] }).pages!.map((p) =>
        p.scene.nodes.filter((n) => n.overlay && n.layerName === "A-ROOF" && n.prim.t === "line").map((n) => n.prim),
      );
    const edge = ridges("edges eave verge eave verge");
    expect(edge[0]).toEqual([]);
    // No wall is drawn upstairs, so it runs the whole room, x 0 to 9000, but for the area.
    const area = compile(attic("edges eave verge eave verge")).pages![1]!.scene.nodes.find(
      (n) => n.prim.t === "text" && n.prim.value === "63.0 m²",
    )!.prim;
    if (area.t !== "text") throw new Error(area.t);
    const { minX, maxX } = textBox(area, symbolExtent(area).w).box;
    expect(edge[1]).toEqual([
      { t: "line", a: { x: 0, y: 3500 }, b: { x: minX, y: 3500 } },
      { t: "line", a: { x: maxX, y: 3500 }, b: { x: 9000, y: 3500 } },
    ]);
    expect(edge[1]).toEqual(ridges("ridge x")[1]);
  });
});

describe("overhang edges", () => {
  const line = (threshold_mm: number, x: number, y: number, x1: number, y1 = y) => ({
    threshold_mm,
    from: { x, y },
    to: { x: x1, y: y1 },
  });

  it("draws a whole contour through the arms of a T and another exactly on the cut across its stem", () => {
    const tee = "(0,0) (9000,0) (9000,3000) (6000,3000) (6000,7000) (3000,7000) (3000,3000) (0,3000)";
    const src = plan(
      "edges eave wall wall wall wall wall wall wall",
      tee,
      `polygon ${tee}`,
      400,
      400,
      "37 eaves 1250 ceiling 700 slope 1/2",
    );
    for (const collar of ["", " flat 2000"]) {
      const s = src.replace("1/2", "1/2" + collar);
      expect(facts(s)[0].rooms[0]).toMatchObject({
        bands: { from_2_m2: 10.4, from_1_to_2_m2: 17.2, under_1_m2: 5.16 },
        lines: [line(1000, 200, 800, 8800), line(2000, 3200, 2800, 5800)],
      });
      const nodes = compile(s, { overlays: ["headroom"] }).scene!.nodes;
      const drawn = nodes.flatMap(({ layerName, prim }) =>
        layerName === "A-CLNG-HGHT" && prim.t === "line" ? [[prim.a.x, prim.a.y, prim.b.x, prim.b.y]] : [],
      );
      // The 1.00 m line is one stroke. The 2.00 m line runs through the room's area figure and is broken there and
      // nowhere else (RM9.201): the two pieces and the figure's width are the whole line, end to end.
      const across = nodes.flatMap(({ prim }) => {
        if (prim.t !== "text") return [];
        const { box: ink } = textBox(prim, symbolExtent(prim).w);
        const crossed = [800, 2800].some((y) => ink.minY < y && y < ink.maxY);
        return crossed ? [{ value: prim.value, from: ink.minX, to: ink.maxX }] : [];
      });
      expect(across.map((t) => t.value)).toEqual(["32.8 m²"]);
      const { from, to } = across[0]!;
      expect(from).toBeGreaterThan(3200);
      expect(to).toBeLessThan(5800);
      const whole = [
        [200, 800, 8800, 800],
        [3200, 2800, from, 2800],
        [to, 2800, 5800, 2800],
      ];
      expect(drawn).toHaveLength(whole.length);
      for (const [i, v] of whole.flat().entries()) expect(drawn.flat()[i]).toBeCloseTo(v, 6);
    }
    const gap = src.replace("  roof", "  void at (5000,600) size 400x400\n  roof");
    expect(facts(gap)[0].rooms[0]!.lines).toEqual([
      line(1000, 200, 800, 5000),
      line(1000, 5400, 800, 8800),
      line(2000, 3200, 2800, 5800),
    ]);
    const notch = "(0,0) (9000,0) (9000,7000) (6000,7000) (6000,2200) (3000,2200) (3000,7000) (0,7000)";
    const u = src.replaceAll(tee, notch);
    expect(facts(u)[0].rooms[0]!.lines).toEqual([
      line(1000, 200, 800, 8800),
      line(2000, 200, 2800, 2800),
      line(2000, 6200, 2800, 8800),
    ]);
  });

  // The 8.6 by 6.6 m floor shrinks on the eave sides only. For a knee at 0.5 m
  // and a 1:2 rise the setbacks are 1 and 3 m. At 0.8 m and 3:4 they are 4/15 and 1.6 m.
  it.each([
    [hip, "500 slope 1/2", 1000, 3000],
    [hip, "800 slope 3/4 flat 2000", 800 / 3, 1600],
    ["edges eave verge eave wall", "500 slope 1/2", 1000, 3000],
  ] as const)("measures nested rectangles independently for %s %s", (form, knee, one, two) => {
    const [h, w] = facts(plan(form, box, undefined, 400, 400, "45 eaves 1250 ceiling " + knee));
    const round = (v: number) => Math.round(v * 100) / 100;
    const area = (d: number) => ((8600 - (form === hip ? 2 * d : 0)) * (6600 - 2 * d)) / 1e6;
    const contour = (t: number, d: number) => {
      const [a, b, c] = [round(200 + d), round(8800 - d), round(6800 - d)];
      return form === hip
        ? [line(t, a, a, b), line(t, a, a, a, c), line(t, a, c, b), line(t, b, a, b, c)]
        : [line(t, 200, a, 8800), line(t, 200, c, 8800)];
    };
    const bands = {
      from_2_m2: round(area(two)),
      from_1_to_2_m2: round(area(one) - area(two)),
      under_1_m2: round(area(0) - area(one)),
    };
    expect(h.rooms[0]!.lines).toEqual([...contour(1000, one), ...contour(2000, two)]);
    expect(h.rooms[0]!.bands).toEqual(bands);
    expect(w.totals).toEqual({ ...bands, counted_m2: round((area(one) + area(two)) / 2) });
  });

  it("keeps split oblique walls on one plane, including decimal coordinates", () => {
    for (const [start, middle, end] of [
      ["(4500,-1000)", "(6750,1250)", "(9000,3500) (4500,8000) (0,3500)"],
      ["(0.1,0.2)", "(1500.2,500.3)", "(6000.5,2000.6) (2000.5,14000.6) (-3999.9,12000.2)"],
      ["(0,0)", "(2500,1000)", "(10000,4000) (8000,9000) (-2000,5000)"],
    ] as const) {
      const whole = roof(plan(hip, start + " " + end));
      const split = roof(plan(hip + " eave", [start, middle, end].join(" ")));
      expect(split.surfaces).toEqual(whole.surfaces);
      expect(split.hips).toEqual(whole.hips);
      if (start !== "(4500,-1000)") expect(split.surfaces!.filter((s) => s.ridge)).toHaveLength(2);
    }
    const dent = plan(hip + " eave", "(0,0) (5000,1) (10000,0) (10000,7000) (0,7000)");
    expect(compile(dent).diagnostics.find((d) => d.code === "E_ROOF_EDGES")?.message).toContain("valley");
  });

  // A notch in one eave, turned by (a,b) and scaled by its length.
  const recess = (a: number, b: number, end: string, step = 0) => {
    const ring = [
      [0, 0],
      [1200, 0],
      [1200, 600],
      [2400, 600],
      [2400, step],
      [3600, step],
      [3600, 2800],
      [0, 2800],
    ] as const;
    const points = ring.map(([x, y]) => `(${+(x * a - y * b).toFixed(10)},${+(x * b + y * a).toFixed(10)})`);
    return plan(
      `edges eave wall wall wall eave ${end} eave ${end}`,
      points.join(" "),
      undefined,
      400,
      400,
      "30 eaves 1500 ceiling 1200",
    );
  };

  it.each(["verge", "eave"])("turns the recessed roof and its lining intact with %s ends", (end) => {
    const length = ([a, b]: [Point, Point]) => fmt2(Math.hypot(a.x - b.x, a.y - b.y));
    const lengths = (r: RRoof) => ({
      faces: r
        .surfaces!.map(
          ({ kind, ring }) =>
            kind +
            " " +
            ring
              .map((p, i) => length([p, ring[(i + 1) % ring.length]!]))
              .sort()
              .join("/"),
        )
        .sort(),
      hips: r.hips!.map(length).sort(),
      ridges: r.surfaces!.flatMap((s) => (s.ridge ? [length(s.ridge)] : [])).sort(),
    });
    for (const [a, b] of [
      [2, 1],
      [1, 2],
      [-2, 1],
      [12, 5],
    ] as const) {
      const straight = roof(recess(Math.hypot(a, b), 0, end));
      expect(straight.surfaces!.filter((s) => s.kind === "roof")).toHaveLength(end === "verge" ? 2 : 4);
      expect(straight.hips).toHaveLength(end === "verge" ? 1 : 5);
      expect(lengths(roof(recess(a, b, end)))).toEqual(lengths(straight));
    }
  });

  it("distinguishes a millimetre either side of the common oblique eave", () => {
    // A 3-4-5 turn makes a 0.2 step exactly 1 mm normal to the eave.
    const message = (step: number) =>
      compile(recess(4, 3, "verge", step)).diagnostics.find((d) => d.code === "E_ROOF_EDGES")?.message;
    expect(message(-0.2)).toContain("eave 4 partly behind the line of eave 0");
    expect(message(0.2)).toContain("eave 0 partly behind the line of eave 4");
  });

  it("explains how to count the closing wall segment on an overhang", () => {
    const src = plan(hip + " eave", box + " (0,0)");
    const code = compile(src).diagnostics.find((d) => d.code === "E_ROOF_EDGES")!.code!;
    expect(ERROR_CATALOG[code]!.cause).toContain("roof overhang");
    expect(ERROR_CATALOG[code]!.cause).toContain("one word per nonzero wall segment");
    expect(ERROR_CATALOG[code]!.cause).toContain("repeated closing point takes no word");
  });

  it("counts the closing segment once and checks a polygon's pitch before its word count", () => {
    const repeated = plan(hip, box + " (0,0)");
    expect(roof(repeated).surfaces).toEqual(roof(plan()).surfaces);
    const bad = `plan "Pitch" {\n units mm\n roof polygon ${box} edges eave pitch 99\n}`;
    expect(compile(bad).diagnostics.map((d) => d.code)).toEqual(["E_ROOF_PITCH"]);
  });

  it("explains a hip over the attic without carrying its bounding box", () => {
    const src = `plan "Levels" {
      units mm
      level 1 "G" height 2570 {
        wall id=s exterior thickness 400 { ${box} close }
        roof overhang 400 wall s ${hip} pitch 37 eaves 1250 ceiling 1340
      }
      level 2 "A" height 2400 {
        room id=attic at (0,0) size 9000x7000 uses bedroom
        room id=away at (10000,0) size 3000x3000 uses bedroom
      }
    }`;
    const upper = (s: string) => describePlan(s, { facts: ["headroom", "woflv"] }).levels![1]!;
    expect(carriedRoofs(resolvePlan(src).levels.map((l) => l.ir))).toEqual([]);
    expect(upper(src).headroom!.rooms).toEqual([
      { id: "attic", omitted: "roof-not-carried" },
      { id: "away", omitted: "no-lining" },
    ]);
    expect(upper(src).woflv!.rooms[0]).toMatchObject({ withheld: "coverage", withheld_by: ["roof-not-carried"] });
    const drawn = compile(src, { overlays: ["headroom", "woflv"] });
    const warnings = drawn.diagnostics.filter((d) => d.code === "W_HEADROOM_NOT_DRAWN");
    expect(warnings).toHaveLength(1);
    expect(warnings[0]!.hints?.[0]).toContain("roof-not-carried");
    expect(warnings[0]!.relatedSpans?.[0]?.span.start).toBe(src.indexOf("roof overhang"));
    expect(drawn.pages![1]!.scene.nodes.some((n) => n.layerName === "A-AREA-WOFL")).toBe(false);
    for (const s of [src.replace("2570", "5500"), src.replace(" height 2570", "")])
      expect(upper(s).headroom!.rooms[0]!.omitted).toBe("no-lining");
    expect(upper(src.replace(hip, "edges eave verge eave wall")).headroom!.rooms[0]!.bands).toBeDefined();
  });

  it("checks a window head against the hip lining and the exterior plane", () => {
    const src = plan(hip, box, undefined, 400, 400, "45 eaves 1250 ceiling 500 slope 1/2");
    const codes = (head: number) =>
      lint(src.replace("  roof", `  window id=v at (4500,0) width 1000 sill 300 head ${head}\n  roof`))
        .filter((d) => d.code?.startsWith("W_OPENING_ABOVE"))
        .map((d) => d.code);
    expect(codes(500)).toEqual([]);
    expect(codes(800)).toEqual(["W_OPENING_ABOVE_LINING"]);
    expect(codes(2000)).toEqual(["W_OPENING_ABOVE_LINING", "W_OPENING_ABOVE_ROOF"]);
  });

  it("charges the second envelope for the lining", () => {
    const ring = Array.from({ length: 350 }, (_, i) => {
      const a = (2 * Math.PI * i) / 350;
      return `(${Math.round(50000 * Math.cos(a))},${Math.round(50000 * Math.sin(a))})`;
    }).join(" ");
    const src = plan("edges " + "eave ".repeat(350), ring, undefined, 400, 400, "15 eaves 1250");
    expect(compile(src).errors).toEqual([]);
    expect(compile(src.replace("1250", "1250 ceiling 900")).diagnostics.map((d) => d.code)).toEqual(["E_STEP_LIMIT"]);
  }, 30_000);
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
      lines: [line(2000, 200, 1075.85, 8800)],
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

it("an unwritten chimney under a hip lining stops at the lowest lining over it, on either axis", () => {
  // 600 × 600 mm outside, 0.36 m². The least height is at its corner nearest the eaves: from the inner
  // face 200 mm in, 1340 + 200 · tan 37° = 1490.7 mm, short of WoFlV's 1500; 300 mm in, 1566.1 mm.
  const withFlue = (x: number, y: number) =>
    plan().replace(
      "  roof",
      `  wall id=ch partition thickness 100 { (${x},${y}) (${x + 500},${y}) (${x + 500},${y + 500}) (${x},${y + 500}) close }\n  roof`,
    );
  for (const [x, y] of [
    [450, 3250],
    [4250, 450],
  ] as const) {
    const [h, w] = facts(withFlue(x, y));
    expect(h.rooms[0]).toMatchObject({ floor_m2: 56.4, bands: { from_2_m2: 33.2, from_1_to_2_m2: 23.2 } });
    expect(w.rooms[0]).toMatchObject({ withheld: "deduction", withheld_by: ["ch"] });
  }
  // In the corner both faces stand 300 mm in: half weight, 44.98 - 0.18.
  expect(facts(withFlue(550, 550))[1].rooms[0]).toMatchObject({ counted_m2: 44.8 });
  // Under the collar: full weight, 44.98 - 0.36.
  expect(facts(withFlue(4250, 3250))[1].rooms[0]).toMatchObject({ counted_m2: 44.62 });
});
