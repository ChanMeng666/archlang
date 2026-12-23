/**
 * `outdoor … steps down|up <side> risers <n> going <mm> [drop <mm>]` (card RM9.432, discussion #1587): the clause
 * and its plan drawing. Plans that write no `steps` are held by `test/outdoor-steps-byte-identity.test.ts`.
 *
 * Expected values are written by hand from the drawing the discussion asked for: a landing 1200 × 1500 in front of a
 * door, two risers and one tread of 300 to its left.
 */
import { describe as suite, expect, it } from "vitest";
import type { ROutdoor } from "../src/index.js";
import { compile, describe, format, lint, planFromJson, planToJson, resolvePlan } from "../src/index.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { drawUnits } from "../src/draw-budget.js";
import { MAX_STEP_RISERS, stepsBox } from "../src/elements/outdoor-steps.js";
import type { SceneNode } from "../src/scene.js";
import { primBBox } from "../src/label-placement.js";

const plan = (body: string): string => `plan "Steps" {\n${body}\n}\n`;
const HOUSE = `  wall id=w exterior thickness 240 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  room id=hall at (0,0) size 8000x6000 label "Hall" uses hall
  door id=front at (0,1740) width 900 wall w swing outward`;
const LANDING = `outdoor id=e paving at (-1320,990) size 1200x1500 label "Podest"`;
const STEPS = "steps down left risers 2 going 300 drop 340";
const ENTRANCE = plan(`${HOUSE}\n  ${LANDING} ${STEPS}`);

const run = (src: string) => compile(src, { noCache: true });
const codes = (src: string): (string | undefined)[] => run(src).diagnostics.map((d) => d.code);
const steps = (src: string) => describe(src).outdoor?.map((o) => o.steps);
const nodesOf = (src: string): SceneNode[] =>
  compile(src, { noCache: true, annotate: true }).scene!.nodes.filter((n) => n.elementKind === "outdoor");
/** The nodes the clause adds: the surface's nodes with it, less those of the surface without it (label pass apart). */
const added = (surface: string, clause: string): SceneNode[] => {
  const own = nodesOf(plan(`  ${surface}`)).filter((n) => n.layer !== "labels").length;
  return nodesOf(plan(`  ${surface} ${clause}`))
    .filter((n) => n.layer !== "labels")
    .slice(own);
};
const lines = (ns: SceneNode[]) =>
  ns.flatMap((n) => (n.prim.t === "line" ? [{ a: n.prim.a, b: n.prim.b, w: n.lineWeight }] : []));
const word = (ns: SceneNode[]) => ns.flatMap((n) => (n.prim.t === "text" ? [n.prim] : []));

suite("the reporter's entrance", () => {
  it("compiles and lints clean, and reports the steps beside the surface's own area and box", () => {
    expect(codes(ENTRANCE)).toEqual([]);
    expect(lint(ENTRANCE)).toEqual([]);
    expect(describe(ENTRANCE).outdoor).toEqual([
      {
        id: "e",
        kind: "paving",
        label: "Podest",
        area_m2: 1.8,
        bbox: { x: -1320, y: 990, w: 1200, h: 1500 },
        steps: {
          dir: "down",
          side: "left",
          risers: 2,
          treads: 1,
          going: 300,
          bbox: { x: -1620, y: 990, w: 300, h: 1500 },
          drop: 340,
          drop_from: "authored",
          riser: 170,
          foot_level: -340,
        },
      },
    ]);
  });

  it("draws a line at each riser, the flanks, and an arrow out to the last riser", () => {
    const ls = lines(added(LANDING, STEPS));
    expect(ls.slice(0, 4)).toEqual([
      { a: { x: -1320, y: 990 }, b: { x: -1620, y: 990 }, w: "extraThin" },
      { a: { x: -1320, y: 2490 }, b: { x: -1620, y: 2490 }, w: "extraThin" },
      { a: { x: -1320, y: 990 }, b: { x: -1320, y: 2490 }, w: "thin" },
      { a: { x: -1620, y: 990 }, b: { x: -1620, y: 2490 }, w: "thin" },
    ]);
    expect(ls).toHaveLength(7);
    // The arrow's tip is on the last riser, and its three strokes meet there.
    expect(ls[4]!.b).toEqual({ x: -1620, y: 1740 });
    expect([ls[5]!.a, ls[6]!.a]).toEqual([ls[4]!.b, ls[4]!.b]);
  });

  it("prints no height: `drop` moves the report and nothing drawn", () => {
    const without = ENTRANCE.replace(" drop 340", "");
    expect(run(ENTRANCE).svg).toBe(run(without).svg);
    expect(steps(without)![0]).not.toHaveProperty("drop");
  });

  it.each([
    ["the entrance", ENTRANCE],
    [
      "no door, 1:100",
      plan(`  paper A3\n  scale 1:100\n  outdoor paving at (0,0) size 1200x1500 label "Podest" ${STEPS}`),
    ],
    [
      "no door, 1:50",
      plan(`  paper A3\n  scale 1:50\n  outdoor paving at (0,0) size 900x1500 label "Podest" ${STEPS}`),
    ],
  ])("%s: the surface's name keeps off the word, which stands on the surface", (_, src) => {
    const ns = nodesOf(src);
    const dn = ns.find((n) => n.prim.t === "text" && n.layer === "furniture")!;
    expect(dn.prim).toMatchObject({ value: "DN" });
    const b = primBBox(dn.prim)!;
    expect(b.x).toBeGreaterThanOrEqual(describe(src).outdoor![0]!.bbox.x);
    const names = ns.filter((n) => n.layer === "labels" && n.prim.t === "text");
    expect(names).toHaveLength(2);
    for (const n of names) {
      const l = primBBox(n.prim)!;
      expect(l.x + l.w <= b.x || b.x + b.w <= l.x || l.y + l.h <= b.y || b.y + b.h <= l.y).toBe(true);
    }
  });

  it("stops the paving's joints short of the word", () => {
    // One mask hole more than the unlabelled surface without steps, which has none.
    const bare = plan("  outdoor paving at (0,0) size 3000x3000");
    expect(run(bare).svg).not.toContain("<mask");
    expect(run(bare.replace("3000x3000", `3000x3000 ${STEPS}`)).svg).toContain("<mask");
  });
});

suite("the side is the surface's own edge, on the page", () => {
  const box = (side: string, risers = 5): unknown =>
    steps(plan(`  outdoor deck at (1000,2000) size 2400x1500 steps up ${side} risers ${risers} going 250`))![0]!.bbox;

  it("each side, over its full width, one going per tread", () => {
    expect(box("top")).toEqual({ x: 1000, y: 1000, w: 2400, h: 1000 });
    expect(box("bottom")).toEqual({ x: 1000, y: 3500, w: 2400, h: 1000 });
    expect(box("left")).toEqual({ x: 0, y: 2000, w: 1000, h: 1500 });
    expect(box("right")).toEqual({ x: 3400, y: 2000, w: 1000, h: 1500 });
  });

  it("the risers are the edge moved out by whole goings", () => {
    const ls = lines(added("outdoor deck at (1000,2000) size 2400x1500", "steps up top risers 5 going 250"));
    expect(ls.slice(2, 7).map((l) => [l.a.y, l.b.y])).toEqual([2000, 1750, 1500, 1250, 1000].map((y) => [y, y]));
    expect(ls.slice(2, 7).every((l) => l.a.x === 1000 && l.b.x === 3400)).toBe(true);
  });

  it.each([
    ["", "left"],
    ["rotate 90", "top"],
    ["rotate 180", "right"],
    ["rotate 270", "bottom"],
    ["mirror x", "right"],
    ["mirror y", "left"],
    ["rotate 90 mirror x", "bottom"],
    ["rotate 90 mirror y", "top"],
  ])("placed `%s`: the steps turn with the surface", (how, side) => {
    const src = plan(
      `  component c(n) { outdoor paving at (0,0) size 1000x1500 steps down left risers 3 going 300 }\n  place c(1) as p at (9000,9000) ${how}`,
    );
    const o = describe(src).outdoor![0]!;
    const s = o.steps!;
    // Written out by hand rather than read off the compiler's own footprint: outside, touching, as wide as the edge.
    const { x, y, w, h } = o.bbox;
    const want = {
      left: { x: x - 600, y, w: 600, h },
      right: { x: x + w, y, w: 600, h },
      top: { x, y: y - 600, w, h: 600 },
      bottom: { x, y: y + h, w, h: 600 },
    }[s.side];
    expect(s.bbox).toEqual(want);
    expect(s.dir).toBe("down");
    expect([w, h]).toEqual(how.includes("90") || how.includes("270") ? [1500, 1000] : [1000, 1500]);
    expect(s.side).toBe(side);
  });

  it("the arrow is its own mirror image, and the word stands on its line", () => {
    for (const side of ["top", "bottom", "left", "right"]) {
      const ns = added("outdoor deck at (0,0) size 3000x3000", `steps down ${side} risers 4 going 300`);
      const [shaft, one, two] = lines(ns).slice(-3);
      const across = side === "left" || side === "right" ? "y" : "x";
      const along = across === "y" ? "x" : "y";
      expect(shaft!.a[across]).toBe(1500);
      expect(shaft!.b[across]).toBe(1500);
      expect(one!.b[across] - 1500).toBeCloseTo(1500 - two!.b[across], 9);
      expect(one!.b[across]).not.toBe(1500);
      expect(one!.b[along]).toBeCloseTo(two!.b[along], 9);
      expect(word(ns)[0]!.at[across]).toBe(1500);
    }
  });

  it("the word says which way: DN down, UP up", () => {
    const say = (dir: string) =>
      word(added("outdoor deck at (0,0) size 3000x3000", `steps ${dir} top risers 2 going 300`))[0]!.value;
    expect([say("down"), say("up")]).toEqual(["DN", "UP"]);
  });

  it("stands free of any building, and on a surface too shallow for the word", () => {
    for (const [size, risers, going] of [
      ["100x3000", 2, 300],
      ["3000x20", 2, 5],
      ["10x10", 64, 1],
    ] as const) {
      const src = plan(`  outdoor paving at (0,0) size ${size} steps down left risers ${risers} going ${going}`);
      expect(codes(src), size).toEqual([]);
      const shaft = lines(
        added(`outdoor paving at (0,0) size ${size}`, `steps down left risers ${risers} going ${going}`),
      ).at(-3)!;
      expect(shaft.b.x, size).toBeLessThan(shaft.a.x);
    }
  });
});

suite("what the drawing covers", () => {
  const def = BUILTIN_REGISTRY.byKind.get("outdoor")!;
  const el = (clause: string): ROutdoor =>
    resolvePlan(plan(`  outdoor deck at (0,0) size 2000x2000 ${clause}`)).ir!.elements.find(
      (e) => e.kind === "outdoor",
    ) as ROutdoor;

  it("bounds hold the footprint, measures its lengths", () => {
    const o = el("steps down right risers 5 going 300 drop 850");
    expect(stepsBox(o)).toEqual({ x: 2000, y: 0, w: 1200, h: 2000 });
    expect(def.bounds(o)).toContainEqual({ x: 3200, y: 2000 });
    expect(def.measures!(o)).toEqual([1200, 300, 850]);
    expect(def.measures!(el(""))).toEqual([]);
  });

  it("the draw cost is at least what is drawn, up to the most risers", () => {
    for (const n of [2, 3, MAX_STEP_RISERS]) {
      const clause = `label "T" steps down right risers ${n} going 300`;
      expect(nodesOf(plan(`  outdoor deck at (0,0) size 2000x2000 ${clause}`)).length).toBeLessThanOrEqual(
        def.drawCost!(el(clause)),
      );
      expect(added("outdoor deck at (0,0) size 2000x2000", `steps down right risers ${n} going 300`)).toHaveLength(
        n + 7,
      );
    }
  });

  it("the drawing budget refuses a flood of steps before they are drawn", () => {
    const r = run(
      plan(`  for i in 0..4900 { outdoor deck at (i * 1000,0) size 2000x2000 steps down top risers 64 going 300 }`),
    );
    expect(drawUnits(el("steps down top risers 64 going 300"), BUILTIN_REGISTRY)).toBeGreaterThan(64);
    expect(r.diagnostics.filter((d) => d.severity === "error").map((d) => d.code)).toEqual(["E_DRAWING_LIMIT"]);
    expect(r.svg).toBe("");
  });

  it("a length past the model's range is refused, wherever it comes in", () => {
    for (const c of ["going 1000000000000", "going 300 drop 1000000000000"])
      expect(codes(plan(`  outdoor deck at (0,0) size 2000x2000 steps down top risers 2 ${c}`)), c).toContain(
        "E_OUT_OF_RANGE",
      );
  });
});

suite("E_OUTDOOR_STEPS: refused at the clause, and the surface stays", () => {
  const refused = (surface: string, clause: string, why: RegExp): void => {
    const src = plan(`  outdoor id=g ${surface} ${clause}`);
    const errs = run(src).diagnostics.filter((d) => d.severity === "error");
    expect(
      errs.map((d) => d.code),
      clause,
    ).toEqual(["E_OUTDOOR_STEPS"]);
    expect(src.slice(errs[0]!.span!.start, errs[0]!.span!.end)).toBe(clause);
    expect(errs[0]!.message).toMatch(why);
  };
  const RECT = "paving at (0,0) size 2000x2000";

  it.each([
    [RECT, "steps down left risers 1 going 300", /kerb/],
    [RECT, "steps down left risers 0 going 300", /whole number from 2 to 64/],
    [RECT, "steps down left risers 65 going 300", /found 65/],
    [RECT, "steps down left risers 2.5 going 300", /found 2\.5/],
    [RECT, "steps down left risers 3 going 0", /`going`.*positive/],
    [RECT, "steps down left risers 3 going -300", /`going`.*positive/],
    [RECT, "steps down left risers 3 going 300 drop -340", /`down` already says/],
    [RECT, "steps up left risers 3 going 300 drop 0", /`up` already says/],
    ["water at (0,0) size 2000x2000", "steps down left risers 2 going 300", /a `water` carries no `steps`/],
    ["paving polygon (0,0) (3000,0) (3000,3000)", "steps down left risers 2 going 300", /`polygon` has no such side/],
  ])("%s %s", refused);

  it("a balcony is told to be a deck", () => {
    const src = plan(
      `${HOUSE}\n  outdoor balcony at (2000,-1620) size 3000x1500 rail none steps down top risers 2 going 300`,
    );
    const errs = run(src).diagnostics.filter((d) => d.severity === "error");
    expect(errs.map((d) => d.code)).toEqual(["E_OUTDOOR_STEPS"]);
    expect(errs[0]!.message).toContain("`deck`");
  });

  it("2 and 64 risers are inside the range", () => {
    for (const n of [2, 64]) expect(codes(plan(`  outdoor ${RECT} steps down left risers ${n} going 300`))).toEqual([]);
  });

  it("the fix it names clears it", () => {
    expect(codes(plan(`  outdoor ${RECT} steps down left risers 1 going 300`))).toContain("E_OUTDOOR_STEPS");
    expect(codes(plan(`  outdoor ${RECT} steps down left risers 2 going 300`))).toEqual([]);
  });
});

suite("reading the clause", () => {
  const RECT = "outdoor deck at (0,0) size 2000x2000";

  it("in any order among the surface's clauses, and with a computed value", () => {
    const a = steps(plan(`  let n = 3\n  ${RECT} label "T" steps down top risers n going 100 * 3`));
    expect(steps(plan(`  outdoor deck at (0,0) steps down top risers 3 going 300 size 2000x2000 label "T"`))).toEqual(
      a,
    );
  });

  it("twice on one surface is a duplicate", () => {
    const c = "steps down top risers 2 going 300";
    expect(codes(plan(`  ${RECT} ${c} ${c}`))).toEqual(["E_DUP_CLAUSE"]);
  });

  it.each([
    ["steps", ["down", "up"]],
    ["steps left risers 2 going 300", ["down", "up"]],
    ["steps down risers 2 going 300", ["top", "bottom", "left", "right"]],
    ["steps down left going 300", ["risers"]],
    ["steps down left risers 2", ["going"]],
    ["steps down left risers 2 drop 340", ["going"]],
  ])("`%s` is one parse error on that line", (clause, expected) => {
    const src = plan(`  ${RECT} ${clause}\n  room id=r at (0,5000) size 3000x3000`);
    const errs = run(src).diagnostics.filter((d) => d.severity === "error");
    expect(errs.map((d) => d.code)).toEqual(["E_PARSE"]);
    for (const w of expected) expect(errs[0]!.message, clause).toMatch(new RegExp(`[\`(|]${w}[\`)|]`));
    const line = src.slice(0, errs[0]!.span!.start).split("\n").length;
    expect(line, clause).toBe(2);
  });

  it.each([
    ["risers (2) going 300", "`risers 2`, not `risers (2)`"],
    ["risers = 2 going 300", "`risers 2`, not `risers = 2`"],
    ["risers 2 going (300)", "`going 300`, not `going (300)`"],
    ["risers 2 going 300 drop (340)", "`drop 340`, not `drop (340)`"],
    ["risers 2 going 300 drop = 340", "`drop 340`, not `drop = 340`, or put your own `drop` on the next line"],
  ])("`%s` is told how the value is written, and the words it names compile", (tail, says) => {
    const errs = run(plan(`  ${RECT} steps down left ${tail}`)).diagnostics.filter((d) => d.severity === "error");
    expect(errs.map((d) => d.code)).toEqual(["E_PARSE"]);
    expect(errs[0]!.message).toContain(says);
    expect(codes(plan(`  ${RECT} steps down left ${tail.replace(/= |[()]/g, "")}`))).toEqual([]);
  });

  it("is a clause only on the surface's own line", () => {
    expect(codes(plan(`  ${RECT}\n  steps down left risers 2 going 300`))).toContain("E_PARSE");
    // A component or a binding of that name on the next line stays what it was.
    expect(codes(plan(`  component steps(n) { }\n  ${RECT}\n  steps(1)`))).toEqual([]);
    expect(codes(plan(`  let drop = 1\n  ${RECT} steps down left risers 2 going 300\n  drop = 2`))).toEqual([
      "W_REASSIGN_DEPRECATED",
    ]);
  });
});

suite("the readers of the clause", () => {
  it("format() keeps it, and is idempotent", () => {
    const out = format(ENTRANCE);
    expect(out).toContain(`label "Podest" ${STEPS}`);
    expect(format(out)).toBe(out);
    expect(run(out).svg).toBe(run(ENTRANCE).svg);
  });

  it("Plan JSON carries it both ways", () => {
    const json = planToJson(ENTRANCE).json!;
    expect(json.outdoor![0]!.steps).toEqual({ dir: "down", side: "left", risers: 2, going: 300, drop: 340 });
    const back = planFromJson(json);
    expect(back.diagnostics).toEqual([]);
    expect(back.source).toContain(STEPS);
    expect(steps(back.source!)).toEqual(steps(ENTRANCE));
    const bad = structuredClone(json) as unknown as { outdoor: { steps: Record<string, unknown> }[] };
    bad.outdoor[0]!.steps = { dir: "in", side: "left", risers: "2", going: 300 };
    expect(planFromJson(bad as never).diagnostics).toHaveLength(2);
    bad.outdoor[0]!.steps = { dir: "down", side: "left", risers: 2, going: 300, dropp: 340 };
    expect(
      planFromJson(bad as never)
        .diagnostics.map((d) => d.message)
        .join(),
    ).toMatch(/steps\/dropp.*unknown key/);
  });

  it("the overlap lint reads the footprint, and moving the steps clears it", () => {
    const at = (side: string): string =>
      plan(`${HOUSE}\n  outdoor id=e paving at (-1320,990) size 1200x1500 steps down ${side} risers 4 going 300`);
    const hits = lint(at("right")).filter((d) => d.code === "W_OUTDOOR_OVERLAPS_ROOM");
    expect(hits).toHaveLength(1);
    expect(hits[0]!.message).toMatch(/^The steps of .* overlap the floor of/);
    // The steps' area is in no total, so the message does not say it is counted twice.
    expect(hits[0]!.message).not.toContain("twice");
    expect(hits[0]!.hints!.join()).toContain("The surface whose steps these are is `e`");
    expect(lint(at("left"))).toEqual([]);
    expect(lint(at("top"))).toEqual([]);
  });

  it("the report rounds a computed length", () => {
    const s = steps(
      plan("  outdoor deck at (0,0) size 2000x2000 steps down left risers 4 going 1000 / 3 drop 1000 / 7"),
    )![0]!;
    expect([s.going, s.drop, s.bbox.x, s.bbox.w]).toEqual([333.33, 142.857, -1000, 1000]);
  });

  it("the symmetry fact sees steps that are not symmetric", () => {
    const both = (right: string): string =>
      plan(
        `  room id=r at (0,0) size 4000x4000\n  outdoor deck at (-1000,0) size 1000x4000 steps down left risers 2 going 300\n  outdoor deck at (4000,0) size 1000x4000 steps ${right}`,
      );
    const sym = (src: string): string => JSON.stringify(describe(src, { facts: ["symmetry"] }).symmetry);
    expect(sym(both("down right risers 2 going 300"))).not.toBe(sym(both("down right risers 3 going 300")));
    expect(sym(both("down right risers 2 going 300"))).not.toBe(sym(both("up right risers 2 going 300")));
  });

  it("on another storey, and under a later surface", () => {
    const src = plan(`  level 0 {\n  ${LANDING}\n  }\n  level 1 {\n  ${LANDING} ${STEPS}\n  }`);
    expect(codes(src)).toEqual([]);
    expect(run(src).pages!.map((p) => p.svg.includes(">DN<"))).toEqual([false, true]);
    // Painter's order: the lawn written after the entrance is drawn over the steps, as over any surface.
    const ns = nodesOf(plan(`  ${LANDING} ${STEPS}\n  outdoor lawn at (-5000,0) size 6000x5000`));
    expect(ns.findIndex((n) => n.elementId === "e" && n.prim.t === "line")).toBeLessThan(
      ns.findIndex((n) => n.elementId !== "e"),
    );
  });
});
