/**
 * The fronts of a piece drawn from its back line (RM9.1115, #2836): the strips `clear front` measures, and the rules that
 * ask for a front or a back. The numbers are those of `docs/plans/product-roadmap/design/worktop-back-line.md`.
 */
import { describe as group, expect, it } from "vitest";
import { compile, describe, lint, repair, type Diagnostic } from "../src/index.js";
import { frontStrips, stripRect } from "../src/furniture-relation.js";
import { resolvePlan } from "../src/resolve-full.js";
import type { RFurniture } from "../src/ir.js";

const ROOM = (w = 5000, h = 4000): string =>
  `wall id=w exterior thickness 200 { (0,0) (${w},0) (${w},${h}) (0,${h}) close }\n room id=k at (0,0) size ${w}x${h} label "Kitchen" uses kitchen\n`;
const plan = (body: string, room = ROOM()): string => `plan "P" {\n units mm\n ${room} ${body}\n}`;
const L = "furniture worktop back (100,2700) (100,100) (3700,100) depth 600";
const U = "furniture worktop back (100,2500) (100,100) (2200,100) (2200,2500) depth 600";
/** The findings about furniture. */
const found = (source: string): Diagnostic[] => {
  expect(compile(source).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return lint(source).filter((d) => /FURN|FIXTURE|SEAT/.test(d.code ?? ""));
};
const codes = (source: string): string[] => found(source).map((d) => d.code!);
const piece = (source: string): RFurniture =>
  resolvePlan(source, {}).ir!.elements.find((e): e is RFurniture => e.kind === "furniture")!;
const measured = (source: string): (number | undefined)[] =>
  describe(source).furniture![0]!.fronts!.map((f) => f.measured);

group("the strips of `clear front`", () => {
  it.each([
    ["an L worktop", "(100,2700) (100,100) (3700,100) depth 600", 1000, ["700,700 1000x2000", "700,700 3000x1000"]],
    [
      "a corner sofa's shape",
      "(100,1700) (100,100) (2700,100) depth 900",
      400,
      ["1000,1000 400x700", "1000,1000 1700x400"],
    ],
    [
      "a U-shaped kitchen",
      "(100,2500) (100,100) (3700,100) (3700,2500) depth 600",
      1000,
      ["700,700 1000x1800", "700,700 2400x1000", "2100,700 1000x1800"],
    ],
    [
      "the narrower U",
      "(100,2500) (100,100) (3100,100) (3100,2500) depth 600",
      1000,
      ["700,700 1000x1800", "700,700 1800x1000", "1500,700 1000x1800"],
    ],
  ])("%s", (_, written, depth, strips) => {
    const source = plan(`furniture hutch back ${written} clear front ${depth}`, "");
    expect(
      frontStrips(piece(source), depth)
        .map(stripRect)
        .map((r) => `${r.x},${r.y} ${r.w}x${r.h}`),
    ).toEqual(strips);
    expect(measured(source)).toEqual(strips.map(() => depth));
    expect(found(source)).toEqual([]);
  });

  it("measures between the two arms: 900 and 1000 mm", () => {
    const [d, ...more] = found(plan(`${U} clear front 1000`));
    expect(more).toEqual([]);
    expect(d).toMatchObject({
      code: "W_FURN_CLEAR_FRONT",
      message:
        "The worktop in Kitchen needs 1000 mm clear in front, but its own opposite arm leaves 900 mm (100 mm short).",
    });
    expect(d!.hints![0]).toContain("stand 100 mm further apart");
    expect(measured(plan(`${U} clear front 1000`))).toEqual([900, 1000, 900]);
    expect(describe(plan(`${U} clear front 1000`)).furniture![0]!.clear).toEqual({
      front: { declared: 1000, measured: 900 },
    });
    // The hint followed, at this depth and at another.
    for (const [depth, x] of [
      [1000, 2300],
      [1500, 2800],
    ])
      expect(codes(plan(`${U.replaceAll("2200,", `${x},`)} clear front ${depth}`))).toEqual([]);
    expect(codes(plan(`${U} clear front 900`))).toEqual([]);
    // Without a written depth the two arms are as two worktops that face each other.
    expect(codes(plan(U.replaceAll("2200,", "1700,")))).toEqual([]);
  });

  it("reports a chair in the inner corner once, at the shorter depth, and none in the corner outside a bend", () => {
    const inner = found(plan(`${L} clear front 1000\n furniture chair id=c at (900,1100) size 450x450`));
    expect(inner.map((d) => d.code)).toEqual(["W_FURN_CLEAR_FRONT"]);
    expect(inner[0]!.message).toContain("but the chair leaves 200 mm (800 mm short)");
    expect(inner[0]!.hints).toContain("The depth is measured from its first front (the one that faces right).");
    // A Z bends the other way at (1700,1700): the floor off that corner is in front of neither segment.
    const Z =
      "furniture hutch back (1000,1000) (2000,1000) (2000,2000) (3500,2000) depth 400 side right clear front 500";
    const outer = (at: string): string[] => codes(plan(`${Z}\n furniture chair at ${at} size 300x300`, ""));
    expect(outer("(2450,250)")).toEqual([]);
    expect(outer("(1500,200)")).toEqual(["W_FURN_CLEAR_FRONT"]);
  });

  it("lets in an allowed kind, and counts a wall, a column and a door's swing", () => {
    const at = "furniture chair at (900,1100) size 450x450";
    expect(codes(plan(`${L} clear front 1000 allow chair\n ${at}`))).not.toContain("W_FURN_CLEAR_FRONT");
    const near = (body: string): string => found(plan(`${L} clear front 1000\n ${body}`))[0]?.message ?? "";
    expect(near("column at (2000,1300) size 300x300")).toContain("a column leaves 600 mm");
    expect(near("wall partition thickness 100 { (1500,1500) (1500,3900) }")).toContain("wall leaves 750 mm");
    const door =
      "wall id=p partition thickness 100 { (1800,1900) (4900,1900) }\n door on p at 1000 width 900 hinge left swing in";
    expect([door, door.replace("swing in", "swing out")].map(near).join()).toMatch(/door's swing leaves 300 mm/);
  });

  it("is measured the same in each of the eight turns", () => {
    for (const turn of ["", "rotate 90", "rotate 180", "rotate 270"])
      for (const mirror of ["", "mirror x"]) {
        const d = describe(
          `plan "P" {\n units mm\n component k() { ${U} clear front 1000\n furniture chair at (900,900) size 450x450 }\n place k() as a at (9000,9000) ${turn} ${mirror}\n}`,
        ).furniture![0]!;
        expect(
          d.fronts!.map((f) => f.measured),
          turn + mirror,
        ).toEqual([200, 200, 250]);
      }
  });
});

group("the other rules", () => {
  it("asks the catalogue's depth of every front, and gives one warning, for the least", () => {
    const sofa = (at: string): string => `furniture sofa at ${at} size 1800x800`;
    const [d, ...more] = found(plan(`${L}\n ${sofa("(900,1050)")}`));
    expect(more).toEqual([]);
    expect(d).toMatchObject({
      code: "W_FURN_CLEARANCE",
      message: 'Fixture "worktop" needs 550 mm of clear space in front but "sofa" leaves 200 mm (350 mm short).',
    });
    expect(d!.hints!.join(" ")).toContain(
      "so that its first front (the one that faces right) has 550 mm of free floor",
    );
    expect(d!.hints![0]).toBe(
      'Move "sofa" 350 mm further from the first front (the one that faces right) of "worktop".',
    );
    expect(d!.hints!.join(" ")).not.toMatch(/rotate|wall run/);
    // The hints followed: what is then left is the other front's, and then nothing.
    const [next] = found(plan(`${L}\n ${sofa("(1250,1050)")}`));
    expect(next!.hints![0]).toBe(
      'Move "sofa" 200 mm further from the second front (the one that faces down the page) of "worktop".',
    );
    expect(codes(plan(`${L}\n ${sofa("(1250,1250)")}`))).toEqual([]);
    // The empty corner of the box is floor in front of the piece, never the piece.
    expect(codes(plan(`${L}\n furniture chair at (2500,2500) size 450x450`))).toEqual([]);
  });

  it("is against a wall where one segment is, so that a peninsula is", () => {
    const peninsula = "furniture worktop back (1700,2700) (1700,100) (3700,100) depth 600";
    expect(codes(plan(peninsula))).toEqual([]);
    const [d, ...more] = found(plan("furniture worktop back (1700,2700) (1700,1700) (3700,1700) depth 600"));
    expect(more).toEqual([]);
    expect(d!.code).toBe("W_FIXTURE_FLOATING");
    expect(d!.hints![0]).toContain("Run a segment of its `back` along a wall");
  });

  it("finds a line drawn along the front, and its hint clears it", () => {
    for (const back of [
      "back (700,2700) (700,700) (3700,700) depth 600 side right",
      "back (3700,700) (100,700) depth 600",
      "back (1000,3300) (4300,3300) (4300,1000) depth 600",
    ]) {
      const [d, ...more] = found(plan(`furniture worktop ${back}`));
      expect(more, back).toEqual([]);
      expect(d!.code, back).toBe("W_FIXTURE_BACK_TO_ROOM");
      expect(d!.fixes, back).toBeUndefined();
      const again = d!.hints![0]!.match(/`(back [^`]*)`/)![1]!;
      const source = plan(`furniture worktop ${again}`);
      expect(codes(source), again).toEqual([]);
      const ring = (s: string): unknown => {
        const { at, size, poly } = piece(s);
        return poly ? [...poly].sort((p, q) => p.x - q.x || p.y - q.y) : [at, size];
      };
      expect(ring(source), again).toEqual(ring(plan(`furniture worktop ${back}`)));
    }
  });

  it("quotes no points for a line that a loop or a component draws", () => {
    const loop = "for i in 0..2 { furniture worktop back (i*2000+1500,700) (i*2000+100,700) depth 600 }";
    const own = "furniture worktop back (1500,700) (100,700) depth 600";
    const hints = (body: string): string[] => found(plan(body)).map((d) => `${d.code}: ${d.hints![0]}`);
    const generic =
      "W_FIXTURE_BACK_TO_ROOM: Run its `back` along the wall you mean it to back onto, with `side` for the side it stands on.";
    expect(hints(loop)).toEqual([generic, generic]);
    const twice = `component c() { ${own} }\n place c() as a at (0,0)\n place c() as b at (2000,0)`;
    expect(hints(twice)).toEqual([generic, generic]);
    const bent =
      "for i in 0..2 { furniture worktop back (i*2400+700,1700) (i*2400+700,700) (i*2400+1700,700) depth 600 side right }";
    expect(hints(bent)[0]).toBe(generic);
    expect(hints(own)[0]).toContain("`back (1500,100) (100,100) depth 600 side right`");
  });

  it("offers a piece in a wall no clause it cannot take", () => {
    for (const back of ["(0,2700) (0,100) (3700,100)", "(700,0) (3700,0)"]) {
      const d = found(plan(`furniture worktop back ${back} depth 600`)).find(
        (x) => x.code === "W_FURNITURE_WALL_COLLISION",
      )!;
      expect(d.hints![0]).toContain("Move the points of its `back`");
      expect(d.hints!.join(" ")).not.toMatch(/against wall|size|rotate/);
    }
  });

  it("is left where it is by `repair`, which says what to rewrite", () => {
    for (const back of ["(0,2700) (0,100) (3700,100)", "(700,0) (3700,0)"]) {
      const source = plan(`furniture worktop back ${back} depth 600`);
      const out = repair(source);
      expect(out.source).toBe(source);
      expect(out.unresolved.map((u) => u.reason).join()).toContain("rewrite the points of its `back`");
    }
    const beside = plan(`${L}\n furniture fridge at (3600,100) size 600x600`);
    const out = repair(beside);
    expect(out.source).toContain(L);
    expect(out.changes.map((c) => c.id)).toEqual(["fridge#2"]);
  });
});
