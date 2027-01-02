/**
 * `slide both` (card RM9.144, issue #1605, design
 * `docs/plans/product-roadmap/design/two-leaf-sliding-door.md`): a `barn` or `pocket` door parted
 * into two leaves of `width/2`, one parking past each jamb. A `glazed_sliding` door with it (issue
 * #2842) has four panels, the middle two sliding over the outer two: suite 7.
 *
 * The design's acceptance tests in its order: (1) both pairs draw the nodes it lists at `open 0`,
 * `0.5` and `1`, asserted by coordinate; (2) the word on `sliding` or `bifold` is
 * `E_DOOR_KIND_CLAUSE` with its span on `both`; (3) `W_POCKET_RUN` once per short side, naming it;
 * (4) `describe()` has `slide: "both"` and one doorway of the whole width, which the clearance rule
 * reads; (5) a mirrored `place` draws the same marks, in either order (and `mirror y` moves only a barn pair's face);
 * (6) the formatter and Plan JSON round-trip it. The byte-identity law is
 * `slide-both-byte-identity.test.ts`.
 */

import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, format, lint, planFromJson, planToJson } from "../src/index.js";
import { door } from "../src/elements/door.js";
import type { SceneNode } from "../src/scene.js";

/** One straight 8000 mm partition, a room either side, and the door under test on it. */
const plan = (door: string, len = 8000): string =>
  [
    'plan "T" {',
    "  units mm",
    `  wall id=w interior thickness 200 { (0,0) (${len},0) }`,
    `  room id=a at (0,-3000) size ${len}x3000`,
    `  room id=b at (0,0) size ${len}x3000`,
    `  ${door}`,
    "}",
  ].join("\n");

const doorNodes = (src: string): SceneNode[] => {
  const out = compile(src, { annotate: true, noCache: true });
  expect(out.errors, out.errors.join(" | ")).toEqual([]);
  return out.scene!.nodes.filter((n) => n.elementId === "d");
};

/** A stroked polygon's centre along x and its half-length along x (the wall runs along x). */
const along = (n: SceneNode): { c: number; half: number; y: number } => {
  if (n.prim.t !== "polygon") throw new Error("not a polygon");
  const xs = n.prim.pts.map((p) => p.x);
  const ys = n.prim.pts.map((p) => p.y);
  return {
    c: (Math.min(...xs) + Math.max(...xs)) / 2,
    half: (Math.max(...xs) - Math.min(...xs)) / 2,
    y: (Math.min(...ys) + Math.max(...ys)) / 2,
  };
};

const close = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-6);

suite("1. the drawing, by coordinate", () => {
  it.each([0, 0.5, 1])(
    "a barn pair at `open %s`: a track from the centre past each jamb, two panels of 0.55·w",
    (open) => {
      const nodes = doorNodes(plan(`door id=d barn at (4000,0) width 2000 wall w slide both swing in open ${open}`));
      // cover, then per leaf its track and its panel
      expect(nodes.length).toBe(5);
      const [, t1, p1, t2, p2] = nodes;
      for (const t of [t1!, t2!]) {
        expect(t.prim.t).toBe("line");
        expect(t.lineType).toBe("dashed");
      }
      if (t1!.prim.t !== "line" || t2!.prim.t !== "line") return;
      // Each track starts at the centre, so the two dash outward alike: together `at − w` to `at + w`.
      expect([t1!.prim.a.x, t1!.prim.b.x]).toEqual([4000, 2000]);
      expect([t2!.prim.a.x, t2!.prim.b.x]).toEqual([4000, 6000]);
      // Off the face: half the wall, a 10 % gap, half the panel (0.35 t).
      close(Math.abs(t1!.prim.a.y), 100 + 20 + 35);
      const a = along(p1!);
      const b = along(p2!);
      close(a.half, 550);
      close(b.half, 550);
      // The 10 % a panel is longer than its leaf laps the jamb, never the centre line.
      close(a.c, 4000 - (550 + 1000 * open));
      close(b.c, 4000 + (550 + 1000 * open));
      // Both panels hang on the tracks' face.
      close(a.y, t1!.prim.a.y);
      close(b.y, t2!.prim.a.y);
    },
  );

  it.each(["barn", "pocket"])("no closed `%s` leaf crosses the centre line, so paint order hides nothing", (kind) => {
    const leaves = doorNodes(plan(`door id=d ${kind} at (4000,0) width 2000 wall w slide both open 0`))
      .slice(1) // the opening cover
      .filter((n) => n.prim.t === "polygon")
      .map(along);
    expect(leaves.length).toBe(2);
    expect(leaves[0]!.c + leaves[0]!.half).toBeLessThanOrEqual(4000 + 1e-6);
    expect(leaves[1]!.c - leaves[1]!.half).toBeGreaterThanOrEqual(4000 - 1e-6);
  });

  it.each(["barn", "pocket"])("a `%s` pair draws no more nodes than its `drawCost`", (kind) => {
    const nodes = doorNodes(plan(`door id=d ${kind} at (4000,0) width 2000 wall w slide both`));
    const cost = door.drawCost!({ slide: "both" } as unknown as Parameters<NonNullable<typeof door.drawCost>>[0]);
    expect(nodes.length).toBeGreaterThan(0);
    expect(nodes.length).toBeLessThanOrEqual(cost);
  });

  it("`swing` picks the face: `in` and `out` put the pair on opposite faces", () => {
    const y = (sw: string) =>
      along(doorNodes(plan(`door id=d barn at (4000,0) width 2000 wall w slide both swing ${sw}`))[2]!).y;
    close(y("in"), -y("out"));
    expect(Math.abs(y("in"))).toBeGreaterThan(100);
  });

  it.each([0, 0.5, 1])("a pocket pair at `open %s`: a cavity w/2 past each jamb, two leaves of w/2", (open) => {
    const nodes = doorNodes(plan(`door id=d pocket at (4000,0) width 2000 wall w slide both open ${open}`));
    // cover + 4 cavity lines + 2 leaves
    expect(nodes.length).toBe(7);
    const lines = nodes.filter((n) => n.prim.t === "line");
    expect(lines.length).toBe(4);
    const spans = lines
      .map((n) => (n.prim.t === "line" ? [n.prim.a.x, n.prim.b.x].sort((p, q) => p - q).join("-") : ""))
      .sort();
    expect(spans).toEqual(["2000-3000", "2000-3000", "5000-6000", "5000-6000"]);
    for (const n of lines) expect(n.lineType).toBe("dashed");
    // cover, then per leaf its two cavity lines and its leaf
    const leaves = [nodes[3]!, nodes[6]!].map(along);
    // Each leaf w/2 long less the 5 % t inset at each end, centred w/4 + open·w/2 off the centre.
    for (const l of leaves) close(l.half, 500 - 10);
    close(leaves[0]!.c, 4000 - (500 + 1000 * open));
    close(leaves[1]!.c, 4000 + (500 + 1000 * open));
    for (const l of leaves) close(l.y, 0);
  });

  it("a one-leaf barn and pocket still draw as before (the pair is reached only from `both`)", () => {
    expect(doorNodes(plan("door id=d barn at (4000,0) width 2000 wall w slide right")).length).toBe(3);
    expect(doorNodes(plan("door id=d pocket at (4000,0) width 2000 wall w slide right")).length).toBe(4);
  });
});

suite("2. E_DOOR_KIND_CLAUSE at `both`", () => {
  it.each(["sliding", "bifold"])("`%s … slide both` is refused, its span on the word", (kind) => {
    const src = plan(`door id=d ${kind} at (4000,0) width 2000 wall w slide both`);
    const d = compile(src, { noCache: true }).diagnostics.find((x) => x.code === "E_DOOR_KIND_CLAUSE")!;
    expect(d).toBeDefined();
    expect(d.severity).toBe("error");
    expect(src.slice(d.span!.start, d.span!.end)).toBe("both");
    expect(d.hints!.join(" ")).toMatch(/`barn`.*`pocket`.*`glazed_sliding`/);
    expect(d.fixes ?? []).toEqual([]);
  });

  it.each(["barn", "pocket", "glazed_sliding"])("`%s … slide both` is accepted", (kind) => {
    const src = plan(`door id=d ${kind} at (4000,0) width 2000 wall w slide both`);
    expect(compile(src, { noCache: true }).errors).toEqual([]);
  });

  it("`hinged`, `double` and `garage` take no `slide` at all, as before", () => {
    for (const kind of ["double", "garage"]) {
      const src = plan(`door id=d ${kind} at (4000,0) width 2000 wall w slide both`);
      const d = compile(src, { noCache: true }).diagnostics.filter((x) => x.code === "E_DOOR_KIND_CLAUSE");
      expect(d.length, kind).toBe(1);
      expect(d[0]!.message, kind).toMatch(/has no `slide` clause/);
    }
  });
});

suite("3. W_POCKET_RUN on each side", () => {
  const runs = (src: string) => lint(src).filter((d) => d.code === "W_POCKET_RUN");

  it("one short side warns once and names it", () => {
    // Left jamb at 500: 500 mm of wall against 1000 + max(clearance, 50).
    const w = runs(plan("door id=d pocket at (1500,0) width 2000 wall w slide both"));
    expect(w.length).toBe(1);
    expect(w[0]!.message).toMatch(/left leaf/);
    expect(w[0]!.message).toMatch(/only 500 mm/);
    expect(w[0]!.fixes ?? []).toEqual([]);
  });

  it("both sides short warn twice", () => {
    const w = runs(plan("door id=d pocket at (1500,0) width 2000 wall w slide both", 3000));
    expect(w.map((d) => (/left leaf/.test(d.message) ? "left" : "right"))).toEqual(["left", "right"]);
  });

  it("the issue's 2000 mm door in a long wall gives no warning", () => {
    expect(runs(plan("door id=d pocket at (4000,0) width 2000 wall w slide both"))).toEqual([]);
  });
});

suite("4. describe() and the clearance rule", () => {
  it('`slide: "both"` and one doorway of the whole width', () => {
    for (const kind of ["barn", "pocket"]) {
      const doors = describePlan(plan(`door id=d ${kind} at (4000,0) width 2000 wall w slide both`)).doors;
      expect(doors.length).toBe(1);
      expect(doors[0]).toMatchObject({ id: "d", width: 2000, kind, slide: "both", between: ["a", "b"] });
    }
  });

  it("no `slide` key on a one-leaf door, written or not", () => {
    for (const s of ["", " slide left", " slide right"]) {
      const d = describePlan(plan(`door id=d barn at (4000,0) width 2000 wall w${s}`)).doors[0]!;
      expect("slide" in d, s).toBe(false);
    }
  });

  it("W_DOOR_CLEARANCE reads the whole width, as for one leaf", () => {
    const clearance = (s: string) =>
      lint(plan(`door id=d pocket at (4000,0) width 600 wall w slide ${s}`))
        .filter((d) => d.code === "W_DOOR_CLEARANCE")
        .map((d) => d.message);
    expect(clearance("both")).toEqual(clearance("left"));
    expect(clearance("both").join(" ")).toMatch(/600/);
    expect(
      lint(plan("door id=d barn at (4000,0) width 2000 wall w slide both")).some((d) => d.code === "W_DOOR_CLEARANCE"),
    ).toBe(false);
  });
});

suite("5. a mirrored `place` draws the same pair", () => {
  const placed = (door: string, clause: string): string =>
    [
      'plan "T" {',
      "  units mm",
      "  component c() {",
      "    wall id=w interior thickness 200 { (0,0) (8000,0) }",
      "    room id=a at (0,-3000) size 8000x3000",
      "    room id=b at (0,0) size 8000x3000",
      `    ${door}`,
      "  }",
      `  place c() as k ${clause}`,
      "}",
    ].join("\n");
  // As a set: the leaves come in the wall's order and a polygon's corners in its frame's, which the mirror
  // reverses. Nothing overlaps at the centre line (above), so that order shows nothing.
  const marks = (src: string): string[] => {
    const out = compile(src, { noCache: true });
    expect(out.errors).toEqual([]);
    const r = (v: number) => (Math.abs(v) < 1e-6 ? 0 : Math.round(v * 1000) / 1000);
    return out
      .scene!.nodes.filter((n) => n.layer === "doors")
      .map((n) => {
        const pts = n.prim.t === "polygon" ? n.prim.pts : n.prim.t === "line" ? [n.prim.a, n.prim.b] : [];
        return `${n.prim.t}:${pts
          .map((p) => `${r(p.x)},${r(p.y)}`)
          .sort()
          .join(" ")}`;
      })
      .sort();
  };

  it.each(["barn", "pocket"])("`%s` pair: `mirror x` about the door's centre line draws the same marks", (kind) => {
    const door = `door ${kind} at (4000,0) width 2000 wall w slide both swing in open 0.3`.replace(
      kind === "pocket" ? " swing in" : "\u0000",
      "",
    );
    expect(marks(placed(door, "at (8000,0) mirror x"))).toEqual(marks(placed(door, "at (0,0)")));
  });

  it("`mirror y` moves only a barn pair's face", () => {
    const barn = "door barn at (4000,0) width 2000 wall w slide both swing in open 0.3";
    const pocket = "door pocket at (4000,0) width 2000 wall w slide both open 0.3";
    expect(marks(placed(pocket, "at (0,0) mirror y"))).toEqual(marks(placed(pocket, "at (0,0)")));
    expect(marks(placed(barn, "at (0,0) mirror y"))).not.toEqual(marks(placed(barn, "at (0,0)")));
    const flipped = placed(barn.replace("swing in", "swing out"), "at (0,0)");
    expect(marks(placed(barn, "at (0,0) mirror y"))).toEqual(marks(flipped));
  });
});

suite("5b. `describe --facts symmetry`: a pair keeps the axis a one-leaf door breaks", () => {
  // The design's pairing, read as the symmetry fact: a door centred on a wall that splits a
  // symmetric box. A pocket pair is symmetric across the door's centre line and the wall line (D2,
  // as with no door at all); a barn pair is handed only by its face, so it keeps the centre line
  // (D1, axis x); one leaf, parked to one side, keeps neither centre-line axis.
  const full = (door: string) =>
    (
      describePlan(
        [
          'plan "S" {',
          "  units mm",
          "  wall id=w interior thickness 200 { (0,0) (8000,0) }",
          '  room id=a at (0,-3000) size 8000x3000 label "A"',
          '  room id=b at (0,0) size 8000x3000 label "B"',
          `  ${door}`,
          "}",
        ].join("\n"),
        { facts: ["symmetry"] },
      ) as { symmetry?: { layers: { full: unknown } } }
    ).symmetry?.layers.full;

  it("no door, a pocket pair: D2; a barn pair: D1 about the centre line", () => {
    expect(full("")).toMatchObject({ group: "D2", axes: ["x", "y"] });
    expect(full("door pocket on w at 50% width 2000 slide both")).toMatchObject({ group: "D2", axes: ["x", "y"] });
    expect(full("door barn on w at 50% width 2000 slide both swing in")).toMatchObject({ group: "D1", axis: "x" });
  });

  it("one leaf: the centre-line axis is gone", () => {
    expect(full("door pocket on w at 50% width 2000 slide left")).toMatchObject({ group: "D1", axis: "y" });
    expect(full("door barn on w at 50% width 2000 slide left swing in")).toMatchObject({ group: "C1" });
  });
});

suite("6. the formatter and Plan JSON round-trip it", () => {
  const src = plan("door id=d barn at (4000,0) width 2000 wall w slide both swing in open 1");

  it("`arch fmt` keeps `slide both`", () => {
    const out = format(src);
    expect(out).toMatch(/door id=d barn .*slide both/);
    expect(describePlan(out).doors).toEqual(describePlan(src).doors);
  });

  it('Plan JSON carries `slide: "both"` and prints it back', () => {
    const json = planToJson(src).json!;
    expect(json.openings.find((o) => o.id === "d")!.slide).toBe("both");
    const back = planFromJson(json);
    expect(back.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(back.source).toMatch(/slide both/);
    expect(describePlan(back.source!).doors[0]).toMatchObject({ slide: "both", kind: "barn", width: 2000 });
  });
});

suite("7. a `glazed_sliding` pair: four panels, the middle two sliding (issue #2842)", () => {
  /** An exterior box, floor on one face of each wall, and the door on the wall along y = 0 or as `on` says. */
  const box = (clause: string, wall = "(0,0) (8000,0) (8000,4000) (0,4000) close", at = "(4000,0)") =>
    [
      'plan "T" {',
      "  units mm",
      `  wall id=w exterior thickness 200 { ${wall} }`,
      "  room id=a at (0,0) size 8000x4000",
      `  door id=d glazed_sliding at ${at} width 2000 wall w ${clause}`,
      "}",
    ].join("\n");
  /** The stroked glass panels: fixed and moving of the left half, then of the right. */
  const panels = (nodes: SceneNode[]) =>
    nodes.slice(1).filter((n) => n.prim.t === "polygon" && n.prim.pts.length === 4);

  it.each([0, 0.5, 1])("at `open %s`: the outer two stay, the middle two travel", (open) => {
    const nodes = doorNodes(box(`slide both open ${open}`));
    // cover, then per half two panels, the arrow's shaft and its head
    expect(nodes.length).toBe(9);
    const [f1, m1, f2, m2] = panels(nodes).map(along);
    for (const p of [f1!, m1!, f2!, m2!]) close(p.half, 275); // 0.55 of half the width
    close(f1!.c, 3000 + 275);
    close(f2!.c, 5000 - 275);
    close(m1!.c, 4000 - 275 - 450 * open);
    close(m2!.c, 4000 + 275 + 450 * open);
    // The fixed pair on one track, the moving pair on the other, towards the room.
    close(f1!.y, f2!.y);
    close(m1!.y, m2!.y);
    close(f1!.y, -m1!.y);
    expect(m1!.y).toBeGreaterThan(0);
  });

  it("each arrow points away from the centre", () => {
    const shafts = doorNodes(box("slide both")).flatMap((n) => (n.prim.t === "line" ? [n.prim.b.x - n.prim.a.x] : []));
    expect(shafts.length).toBe(2);
    expect(shafts[0]!).toBeLessThan(0);
    expect(shafts[1]!).toBeGreaterThan(0);
  });

  it("closed, no panel crosses the centre line, so paint order hides nothing", () => {
    const [, m1, , m2] = panels(doorNodes(box("slide both open 0"))).map(along);
    close(m1!.c + m1!.half, 4000);
    close(m2!.c - m2!.half, 4000);
  });

  it("the moving pair is on the floor side, whichever way the wall is drawn", () => {
    const y = (src: string) => along(panels(doorNodes(src))[1]!).y;
    const backwards = "(0,0) (0,4000) (8000,4000) (8000,0) close";
    expect(y(box("slide both"))).toBeGreaterThan(0);
    expect(y(box("slide both", backwards))).toBeGreaterThan(0);
    // On the far wall the floor is on the other side.
    expect(y(box("slide both", undefined, "(4000,4000)"))).toBeLessThan(4000);
    expect(y(box("slide both", backwards, "(4000,4000)"))).toBeLessThan(4000);
  });

  it("floor on both faces or on neither: the default face, and no error", () => {
    const d = "door id=d glazed_sliding at (4000,0) width 2000 wall w slide both";
    const neither = `plan "T" {\n  units mm\n  wall id=w exterior thickness 200 { (0,0) (8000,0) }\n  ${d}\n}`;
    const face = (src: string) => Math.sign(along(panels(doorNodes(src))[1]!).y);
    expect(face(neither)).toBe(face(plan(d)));
  });

  it("draws no more nodes than its `drawCost`", () => {
    const cost = door.drawCost!({ slide: "both", doorKind: "glazed_sliding" } as unknown as Parameters<
      NonNullable<typeof door.drawCost>
    >[0]);
    expect(doorNodes(box("slide both")).length).toBe(cost);
  });

  it("a one-way door draws as before, its panels' tracks by `slide`", () => {
    expect(doorNodes(box("slide right")).length).toBe(5);
    expect(doorNodes(box("slide left")).length).toBe(5);
  });

  it("the range check reaches the panels at both jambs", () => {
    const codes = (x: number) =>
      compile(
        `plan "T" {\n  units mm\n  wall id=w exterior thickness 200 { (${x - 3000},0) (${x + 3000},0) }\n  door glazed_sliding at (${x},0) width 2000 wall w slide both\n}`,
        { noCache: true },
      ).errors;
    expect(codes(0)).toEqual([]);
    const reach = door.measures!({
      kind: "door",
      at: { x: 4000, y: 0 },
      width: 2000,
      swing: "in",
      doorKind: "glazed_sliding",
      slide: "both",
      open: 1,
      host: { a: { x: 0, y: 0 }, b: { x: 8000, y: 0 }, thickness: 200 },
    } as unknown as Parameters<NonNullable<typeof door.measures>>[0]).slice(3);
    const xs = reach.filter((_, i) => i % 2 === 0);
    close(Math.min(...xs), 3000);
    close(Math.max(...xs), 5000);
  });

  it("describe() has one doorway and `slide: both`; the clearance rule reads half the width, as one way", () => {
    expect(describePlan(box("slide both")).doors).toMatchObject([
      { id: "d", width: 2000, kind: "glazed_sliding", slide: "both" },
    ]);
    expect("slide" in describePlan(box("slide left")).doors[0]!).toBe(false);
    const clearance = (s: string) =>
      lint(box(`slide ${s}`).replace("width 2000", "width 1200"))
        .filter((d) => d.code === "W_DOOR_CLEARANCE")
        .map((d) => [d.code, /leaves (\d+) mm/.exec(d.message)?.[1]]);
    expect(clearance("both")).toEqual([["W_DOOR_CLEARANCE", "600"]]);
    expect(clearance("both")).toEqual(clearance("left"));
  });

  const placed = (clause: string, open = 0.3): string =>
    [
      'plan "T" {',
      "  units mm",
      "  component c() {",
      "    wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }",
      "    room id=a at (0,0) size 8000x4000",
      `    door glazed_sliding at (4000,0) width 2000 wall w slide both open ${open}`,
      "  }",
      `  place c() as k ${clause}`,
      "}",
    ].join("\n");
  /** Every mark of the door, its points through `f`, in no order. */
  const marks = (src: string, f = (x: number, y: number): [number, number] => [x, y]): string[] => {
    const out = compile(src, { noCache: true });
    expect(out.errors).toEqual([]);
    const r = (v: number) => (Math.abs(v) < 1e-6 ? 0 : Math.round(v * 1000) / 1000);
    return out
      .scene!.nodes.filter((n) => n.layer === "doors")
      .map(({ prim }) => {
        const pts = prim.t === "polygon" ? prim.pts : prim.t === "line" ? [prim.a, prim.b] : [];
        return `${prim.t}:${pts
          .map((p) => f(p.x, p.y).map(r).join(","))
          .sort()
          .join(" ")}`;
      })
      .sort();
  };

  it("has no hand: `mirror x` about its centre line draws the same marks", () => {
    expect(marks(placed("at (8000,0) mirror x"))).toEqual(marks(placed("at (0,0)")));
  });

  it("mirrored across its wall or turned, the moving pair stays on the floor side", () => {
    const plain = placed("at (0,0)");
    expect(marks(placed("at (0,0) mirror y"))).toEqual(marks(plain, (x, y) => [x, -y]));
    expect(marks(placed("at (0,0) rotate 180"))).toEqual(marks(plain, (x, y) => [-x, -y]));
    expect(marks(placed("at (0,0) rotate 90"))).toEqual(marks(plain, (x, y) => [-y, x]));
  });

  it("the symmetry fact keeps the centre line, which one way breaks", () => {
    const full = (s: string) =>
      (describePlan(box(s), { facts: ["symmetry"] }) as { symmetry?: { layers: { full: unknown } } }).symmetry?.layers
        .full;
    expect(full("slide both")).toMatchObject({ axis: "x" });
    expect(full("slide left")).not.toMatchObject({ axis: "x" });
  });

  it("the formatter and Plan JSON keep it, and it draws the same after", () => {
    const src = box("slide both open 0.25");
    expect(format(src)).toMatch(/door id=d glazed_sliding .*slide both/);
    const json = planToJson(src);
    const back = planFromJson(json.json!);
    expect(back.source).toMatch(/slide both/);
    expect(doorNodes(back.source!).map((n) => n.prim)).toEqual(doorNodes(src).map((n) => n.prim));
  });
});
