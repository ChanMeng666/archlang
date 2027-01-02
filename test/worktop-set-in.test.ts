/**
 * A sink or a hob set into a worktop drawn from its back line (RM9.1116, #2836): step 4 of
 * `docs/plans/product-roadmap/design/worktop-back-line.md`. It does not overlap the worktop, its front is the worktop's,
 * and the worktop is drawn under it whichever line comes first.
 */
import { describe as group, expect, it } from "vitest";
import { compile, describe, lint, repair } from "../src/index.js";

const U = "furniture worktop id=u back (0,2500) (0,0) (3700,0) (3700,2500) depth 600";
const SINK = "furniture kitchen_sink id=s at (1500,0) size 800x600";
const plan = (...lines: string[]): string =>
  `plan "K" {\n  units mm\n  wall id=w exterior thickness 200 { (-100,-100) (3800,-100) (3800,4100) (-100,4100) close }\n  room id=k at (0,0) size 3700x4000 uses kitchen\n  ${lines.join("\n  ")}\n}\n`;
const found = (source: string, code: string): string[] => {
  expect(compile(source).errors).toEqual([]);
  return lint(source).flatMap((d) => (d.code === code ? [d.message] : []));
};
const overlaps = (...lines: string[]): string[] => found(plan(...lines), "W_FURNITURE_OVERLAP");

/** One in each segment, a corner square, both edges of a segment, and a piece that fills less than the depth. */
const SET: readonly (readonly [string, string])[] = [
  ["the top segment", SINK],
  ["the left arm", "furniture hob id=s at (0,1200) size 600x600 rotate 270"],
  ["the right arm", "furniture hob id=s at (3100,1200) size 600x600 rotate 90"],
  ["the open end of an arm", "furniture hob id=s at (3100,1900) size 600x600 rotate 90"],
  ["a corner square, facing down", "furniture sink id=s at (0,0) size 600x600"],
  ["the same square, facing along the arm's way", "furniture sink id=s at (0,0) size 600x600 rotate 270"],
  ["less deep than the worktop", "furniture cooktop id=s at (1500,50) size 600x500"],
  ["a stove", "furniture stove id=s at (1500,0) size 600x600 rotate 360"],
];

group("is set in", () => {
  it.each(SET)("%s, in either order of the lines", (_, piece) => {
    expect(overlaps(U, piece)).toEqual([]);
    expect(overlaps(piece, U)).toEqual([]);
    // The same floor as an outline, or the same piece in a rectangle, is no worktop with a back line.
    const poly =
      "furniture worktop id=u polygon (0,2500) (0,0) (3700,0) (3700,2500) (3100,2500) (3100,600) (600,600) (600,2500)";
    expect(overlaps(poly, piece)).toHaveLength(1);
  });

  it("a worktop of one segment, on each side of its line, and a counter", () => {
    for (const line of ["back (1000,0) (3000,0) depth 600", "back (3000,0) (1000,0) depth 600 side right"]) {
      expect(overlaps(`furniture counter ${line}`, SINK)).toEqual([]);
      expect(overlaps(`furniture worktop ${line}`, `${SINK} rotate 180`)).toHaveLength(1);
    }
    expect(overlaps("furniture worktop at (1000,0) size 2000x600", SINK)).toHaveLength(1);
  });

  it("in a component placed under every turn and mirror, in inches too", () => {
    const body = `component c() {\n ${U}\n ${SET.slice(0, 3)
      .map(([, piece], i) => piece.replace("id=s", `id=s${i}`))
      .join("\n ")} }`;
    for (const turn of [0, 90, 180, 270])
      for (const mirror of ["", " mirror x", " mirror y"]) {
        const source = `plan "K" {\n  units mm\n  ${body}\n  place c() as p at (0,0) rotate ${turn}${mirror}\n}\n`;
        expect(describe(source).furniture, source).toHaveLength(4);
        expect(found(source, "W_FURNITURE_OVERLAP"), `${turn}${mirror}`).toEqual([]);
      }
    expect(
      overlaps(
        "furniture worktop back (0in,8ft) (0in,0in) (12ft,0in) depth 25in",
        "furniture kitchen_sink at (5ft,1in) size 33in x 22in",
      ),
    ).toEqual([]);
  });
});

group("is not set in, and still warns", () => {
  it.each([
    ["turned another way", "furniture hob at (1500,0) size 600x600 rotate 90"],
    ["with its back to the front", `${SINK} rotate 180`],
    ["over the front edge by a millimetre", "furniture kitchen_sink at (1500,1) size 800x600"],
    ["over the open end", "furniture hob at (3100,1901) size 600x600 rotate 90"],
    ["across the inner corner", "furniture kitchen_sink at (100,100) size 800x700"],
    ["a fridge", "furniture fridge at (1500,0) size 600x600"],
    ["a dishwasher", "furniture dishwasher at (1500,0) size 600x600"],
    ["a basin", "furniture basin at (1500,0) size 600x450"],
    ["an outline", "furniture hob polygon (1500,0) (2100,0) (2100,600) (1500,600)"],
  ])("%s", (_, piece) => {
    expect(overlaps(U, piece)).toHaveLength(1);
    expect(overlaps(piece, U)).toHaveLength(1);
  });

  it("two pieces in one place on the worktop, each other alone", () => {
    expect(overlaps(U, SINK, "furniture hob id=h at (1700,0) size 600x600")).toEqual([
      'Furniture "hob" overlaps "kitchen_sink".',
    ]);
  });
});

group("the front", () => {
  const chair = (gap: number) => `furniture chair id=c at (1700,${600 + gap}) size 450x450`;
  const shallow = "furniture kitchen_sink id=s at (1500,50) size 800x450";

  it("is the worktop's: the catalogue depth is measured from there, however far in the sink stands", () => {
    const clearance = (...lines: string[]) =>
      found(plan(U, ...lines), "W_FURN_CLEARANCE").filter((m) => m.includes("kitchen_sink"));
    for (const sink of [SINK, shallow]) {
      expect(clearance(sink, chair(550))).toEqual([]);
      expect(clearance(sink, chair(500))[0]).toContain("leaves 500 mm (50 mm short)");
      expect(clearance(sink)).toEqual([]);
    }
  });

  it("is where `clear front` starts, and the worktop is not in it", () => {
    const measured = (sink: string, ...more: string[]) =>
      describe(plan(U, `${sink} clear front 900`, ...more)).furniture!.find((f) => f.id === "s")!.clear;
    for (const sink of [SINK, shallow]) {
      expect(measured(sink)).toEqual({ front: { declared: 900, measured: 900 } });
      expect(measured(sink, chair(700))).toEqual({ front: { declared: 900, measured: 700 } });
      expect(found(plan(U, `${sink} clear front 900`, chair(700)), "W_FURN_CLEAR_FRONT")[0]).toContain("leaves 700 mm");
    }
    const arm = "furniture hob id=s at (50,1200) size 500x600 rotate 270 clear front 900";
    expect(describe(plan(U, arm)).furniture![1]!.clear).toEqual({ front: { declared: 900, measured: 900 } });
  });

  it("following the hint removes the warning", () => {
    const source = plan(U, shallow, chair(300));
    const said = lint(source).find((d) => d.code === "W_FURN_CLEARANCE" && d.message.includes("kitchen_sink"))!;
    const by = Number(/Move "chair" (\d+) mm further/.exec(said.hints![0]!)![1]);
    expect(by).toBe(250);
    expect(found(plan(U, shallow, chair(300 + by)), "W_FURN_CLEARANCE")).toEqual([]);
    expect(found(plan(U, shallow, chair(300 + by - 2)), "W_FURN_CLEARANCE")).not.toEqual([]);
  });
});

group("the drawing", () => {
  const sheet = (...lines: string[]): string => compile(plan(...lines)).svg;
  it("has the worktop under the sink whichever line comes first, and under each of two", () => {
    const hob = "furniture hob id=h at (0,1200) size 600x600 rotate 270";
    expect(sheet(SINK, hob, U)).toBe(sheet(U, SINK, hob));
    expect(sheet(SINK, U, hob)).toBe(sheet(U, SINK, hob));
  });

  it("leaves the order of every other plan alone", () => {
    const fridge = "furniture fridge id=f at (1500,0) size 600x600";
    expect(sheet(fridge, U)).not.toBe(sheet(U, fridge));
    const beside = ["furniture kitchen_sink id=s at (1500,1500) size 800x600", U];
    expect(sheet(...beside)).not.toBe(sheet(...beside.reverse()));
  });

  it("puts a rug under both", () => {
    const rug = "furniture rug id=r at (100,0) size 3000x3000";
    expect(sheet(SINK, U, rug)).toBe(sheet(rug, U, SINK));
  });
});

group("repair", () => {
  const at = (source: string) => /kitchen_sink id=s at \(([^)]*)\)/.exec(repair(source).source)?.[1];
  it("leaves a sink set into the worktop where it is, in either order", () => {
    for (const lines of [
      [U, SINK],
      [SINK, U],
    ])
      expect(repair(plan(...lines)).changes).toEqual([]);
  });

  it("moves a sink along the worktop, off what it meets there", () => {
    const hob = "furniture hob id=h at (1400,0) size 600x600";
    expect(at(plan(U, hob, SINK))?.replace(" ", "")).toBe("2000,0");
    expect(found(repair(plan(U, hob, SINK)).source, "W_FURNITURE_OVERLAP")).toEqual([]);
  });

  it("does not pull a hob off a worktop that stands free, and says why", () => {
    const source = plan(
      "furniture worktop id=u back (1500,2500) (1500,0) (3700,0) depth 600",
      "furniture hob id=h at (1500,1500) size 600x600 rotate 270",
    );
    expect(found(source, "W_FIXTURE_FLOATING")).toHaveLength(1);
    const r = repair(source);
    expect(r.changes).toEqual([]);
    expect(r.unresolved.map((u) => u.reason).join()).toContain("set into a worktop and not against a wall");
  });
});
