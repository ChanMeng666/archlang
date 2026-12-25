/** A wall that comes out sets neither the sheet's building nor where an `open between` ends, and its dashes stay on the paper (RM9.571). */

import { describe, expect, it } from "vitest";
import { compile, describe as describePlan } from "../src/index.js";
import type { ResolvedPlan } from "../src/ir.js";
import { resolve } from "../src/resolve-full.js";
import { parse } from "../src/parser.js";
import type { Scene } from "../src/scene.js";

const D = "status demolish";

describe("the sheet fits the walls that stay, and still holds the ones that come out", () => {
  /** A `w` × `h` house on A3 landscape; `gone` is drawn over it. */
  const house = (w: number, h: number, gone: string, scale = "", dims = "dims auto all"): string => `plan "S" {
  units mm
  paper A3 landscape
  ${scale}
  ${gone}
  wall id=e exterior thickness 200 { (0,0) (${w},0) (${w},${h}) (0,${h}) close }
  room id=liv at (0,0) size ${w}x${h} uses living
  door id=front on e at 900 width 900 swing into liv
  ${dims}
}`;
  const shell = (w: number, h: number): string =>
    `wall id=o exterior thickness 400 ${D} { (0,0) (${w},0) (${w},${h}) (0,${h}) close }`;
  /** A 400 wing reaching `by` past one side. */
  const wing = (w: number, h: number, side: string, by: number): string => {
    const at = {
      right: `(${w},0) (${w + by},0) (${w + by},${h}) (${w},${h})`,
      left: `(0,0) (${-by},0) (${-by},${h}) (0,${h})`,
      top: `(0,0) (0,${-by}) (${w},${-by}) (${w},0)`,
      bottom: `(0,${h}) (0,${h + by}) (${w},${h + by}) (${w},${h})`,
    }[side]!;
    return `wall id=p exterior thickness 400 ${D} { ${at} }`;
  };
  const run = (src: string) => {
    const out = compile(src, { noCache: true });
    expect(out.errors).toEqual([]);
    const codes = out.diagnostics
      .map((x) => x.code)
      .filter((c) => c === "W_SCALE_OVERFLOW" || c === "W_DRAWING_OVERFLOW");
    return { page: out.scene as Scene, sheet: describePlan(src).sheet!, codes, out };
  };

  it("an old 400 shell round the new 200 one does not coarsen the scale, nor warn at a written one", () => {
    // 18450 + 200 fits A3 at 1:50 beside its chains; 18450 + 400 with the chains past it does not.
    const src = house(18450, 5000, shell(18450, 5000));
    const { page, sheet, codes } = run(src);
    expect(sheet).toEqual(run(house(18450, 5000, "")).sheet);
    expect(sheet.scale_denominator).toBe(50);
    expect([page.width, page.height, page.sheet!.grown]).toEqual([21000, 14850, false]);
    expect(codes).toEqual([]);
    expect(run(house(18450, 5000, shell(18450, 5000), "scale 1:50")).codes).toEqual([]);
    // The control: one that stays is the building's.
    const stays = shell(18450, 5000).replace(D, "status existing");
    expect(run(house(18450, 5000, stays)).sheet.scale_denominator).toBe(100);
  });

  it("a wing that comes out coarsens an auto-fitted scale until its dashes are on the paper", () => {
    const src = house(16000, 5000, wing(16000, 5000, "right", 8000));
    expect(run(house(16000, 5000, "")).sheet.scale_denominator).toBe(50);
    const { page, sheet, codes } = run(src);
    expect(sheet.scale_denominator).toBe(100);
    expect(page.sheet!.grown).toBe(false);
    expect(codes).toEqual([]);
  });

  it("at a written scale the building fits and the drawing does not", () => {
    const { page, sheet, codes } = run(house(16000, 5000, wing(16000, 5000, "right", 8000), "scale 1:50"));
    expect(sheet).toMatchObject({ fits: true, drawing_fits: false });
    expect(codes).toEqual(["W_DRAWING_OVERFLOW"]);
    // Nothing is clipped: the page grew to hold the dashes.
    expect(page.sheet!.grown).toBe(true);
  });

  it("past the coarsest scale the building's fit is still told apart from the drawing's", () => {
    const { sheet, codes } = run(house(16000, 5000, wing(16000, 5000, "right", 400000)));
    expect(sheet).toMatchObject({ scale_denominator: 500, fits: true, drawing_fits: false });
    expect(codes).toEqual(["W_DRAWING_OVERFLOW"]);
  });

  for (const side of ["right", "left", "top", "bottom"])
    it(`no auto-fitted page grows for a wing on the ${side}, on either side of each threshold`, () => {
      const across = side === "right" || side === "left";
      const seen = new Set<number>();
      for (const dims of ["dims auto all", "dims auto overall", ""])
        for (let k = 0; k < 12; k++)
          for (const by of [300, 900, 3000]) {
            const [w, h] = across ? [17000 + 150 * k, 5000] : [9000, 9000 + 300 * k];
            const { page, sheet, codes } = run(house(w, h, wing(w, h, side, by), "", dims));
            seen.add(sheet.scale_denominator);
            expect([w, h, by, dims, page.sheet!.grown, codes]).toEqual([w, h, by, dims, false, []]);
          }
      // The sweep crosses a threshold, so both answers were tested.
      expect([...seen].sort((a, b) => a - b)).toEqual([50, 100]);
    }, 30_000);

  it("a storey above whose wing comes out counts for the building's one sheet", () => {
    const src = (gone: string): string => `plan "S" {
  units mm
  paper A3 landscape
  dims auto all
  level 1 { wall exterior thickness 200 { (0,0) (16000,0) (16000,5000) (0,5000) close }
    room id=a at (0,0) size 16000x5000 }
  level 2 { ${gone}
    wall exterior thickness 200 { (0,0) (16000,0) (16000,5000) (0,5000) close }
    room id=b at (0,0) size 16000x5000 }
}`;
    const denom = (s: string): number => describePlan(s).sheet!.scale_denominator;
    expect(denom(src(""))).toBe(50);
    expect(denom(src(wing(16000, 5000, "right", 600)))).toBe(50);
    expect(denom(src(wing(16000, 5000, "right", 8000)))).toBe(100);
    expect(compile(src(wing(16000, 5000, "right", 8000)), { noCache: true }).diagnostics).toEqual([]);
  });

  it("a plan whose every wall comes out has no building, and its dashes stay on the paper", () => {
    const { page, sheet } = run(`plan "S" { units mm
  paper A3 landscape
  ${shell(30000, 5000)} }`);
    expect(sheet).toMatchObject({ scale_denominator: 100, fits: true });
    expect(page.sheet!.grown).toBe(false);
    const over = run(`plan "S" { units mm
  paper A3 landscape
  scale 1:50
  ${shell(30000, 5000)} }`);
    expect(over.codes).toEqual(["W_DRAWING_OVERFLOW"]);
    expect(over.out.diagnostics.map((d) => d.message).join()).toContain("no room and no wall that stays");
  });

  it("ground that fitted only at the scale the demolished shell forced is now reported", () => {
    // The building alone picks 1:50, as it does with the old shell deleted, and the lawn overruns there.
    const lawn = "outdoor lawn at (0,5200) size 18450x9000";
    const at = (gone: string) => run(house(18450, 5000, gone, "", `dims auto all\n  ${lawn}`));
    expect(at(shell(18450, 5000)).codes).toEqual(["W_DRAWING_OVERFLOW"]);
    expect(at("").codes).toEqual(["W_DRAWING_OVERFLOW"]);
    expect(at(shell(18450, 5000).replace(D, "status existing")).codes).toEqual([]);
  });
});

describe("an `open between` ends at the walls that stay", () => {
  const openings = (src: string): { at: { x: number; y: number }; width: number }[] => {
    const { ir, diagnostics } = resolve(parse(src).plan!);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    // Read off the walls as drawn: a statement that comes out keeps its gap there and has no opening element.
    return ((ir as ResolvedPlan).drawn?.walls ?? ir.walls).flatMap((w) =>
      w.openings.map((o) => ({ at: o.at, width: o.width })),
    );
  };
  /** Rooms sharing the edge x = 4000 from y 0 to 3000, met at its foot (0) and head (3000) by `walls`. */
  const plan = (walls: string, clause = "open between a and b", status = ""): string => `plan "O" {
  units mm
  room id=a at (0,0) size 4000x3000
  room id=b at (4000,0) size 3000x3000
  room id=c at (0,3000) size 7000x2000
  walls from rooms exterior 200 partition 100 ${status} { ${clause} }
  ${walls}
}`;
  const head = (status: string): string => `wall id=w partition thickness 300 ${status} { (0,3000) (7000,3000) }`;
  const both = (status: string): string =>
    `${head(status)}\n  wall id=v partition thickness 300 ${status} { (4000,0) (7000,0) }`;

  const placed = (walls: string, at: string): string => {
    const [first, ...rest] = plan(walls).trimEnd().split("\n");
    const body = rest.slice(1, -1).join("\n");
    return `${first}\n  units mm\n  component flat() {\n${body}\n  }\n  place flat() as p at ${at}\n}`;
  };
  /** Where the head (4000,3000) of the 7000 × 5000 plan lands, read off the freed opening's far jamb. */
  const turned = (how: string): { x: number; y: number } => {
    const [o] = openings(placed(head(D), `(0,0) ${how}`));
    // The opening runs along y before the turn, so its head jamb is half its width past its centre.
    return how === "mirror x" ? { x: o!.at.x, y: o!.at.y + o!.width / 2 } : { x: o!.at.x - o!.width / 2, y: o!.at.y };
  };

  it("a 300 wall coming out gives the run back to the walls that stay", () => {
    expect(openings(plan(head("")))).toEqual([{ at: { x: 4000, y: 1475 }, width: 2750 }]);
    expect(openings(plan(head("status existing")))).toEqual(openings(plan(head(""))));
    expect(openings(plan(head("status new")))).toEqual(openings(plan(head(""))));
    // The foot is met by the exterior's 200; the head by nothing that stays.
    expect(openings(plan(head(D)))).toEqual([{ at: { x: 4000, y: 1550 }, width: 2900 }]);
  });

  it("a thinner wall that stays on the same line is the one it ends at", () => {
    const stays = "wall id=n partition thickness 120 status new { (0,3000) (7000,3000) }";
    expect(openings(plan(`${head(D)}\n  ${stays}`))).toEqual(openings(plan(stays)));
  });

  it("both ends, a turned and mirrored component, and a written width", () => {
    const [free] = openings(plan(both(D)));
    expect(free!.width).toBe(2900);
    expect(openings(plan(both(D), "open between a and b width 2900"))).toHaveLength(1);
    for (const at of ["(0,0) rotate 90", "(0,0) mirror x"])
      expect(openings(placed(head(D), at)).map((o) => o.width)).toEqual([2900]);
  });

  it("walls that all come out keep the gap they have today", () => {
    expect(openings(plan(head(D), undefined, D))).toEqual(openings(plan(head(""))));
  });

  describe("no stub of wall is left standing at a freed end", () => {
    type XY = { x: number; y: number };
    /** The wall layers' prims with a corner within 90 mm of `at` (half the 100 partition, and its square cap). */
    const wallAt = (src: string, at: XY): string[] => {
      const out = compile(src, { noCache: true });
      expect(out.errors).toEqual([]);
      const cornersOf = (v: unknown): XY[] => {
        if (v === null || typeof v !== "object") return [];
        const p = v as Partial<XY>;
        const own = typeof p.x === "number" && typeof p.y === "number" ? [p as XY] : [];
        return [...own, ...Object.values(v).flatMap(cornersOf)];
      };
      return (out.scene as Scene).nodes.flatMap((n) =>
        (n.layer === "wallFill" || n.layer === "wallFace") &&
        cornersOf(n.prim).some((p) => Math.abs(p.x - at.x) <= 90 && Math.abs(p.y - at.y) <= 90)
          ? [n.layer]
          : [],
      );
    };
    const HEAD = { x: 4000, y: 3000 };
    const foot = `wall id=w exterior thickness 300 ${D} { (0,0) (7000,0) }`;

    it("where a partition comes out, and where the exterior wall does", () => {
      expect(wallAt(plan(head(D)), HEAD)).toEqual([]);
      expect(wallAt(plan(foot), { x: 4000, y: 0 })).toEqual([]);
    });

    it("turned and mirrored", () => {
      expect(wallAt(placed(head(D), "(0,0) rotate 90"), turned("rotate 90"))).toEqual([]);
      expect(wallAt(placed(head(D), "(0,0) mirror x"), turned("mirror x"))).toEqual([]);
    });

    it("the controls: a `width` leaves its piers, and a wall still meeting the end keeps the corner", () => {
      expect(wallAt(plan(head(D), "open between a and b width 2000"), HEAD)).not.toEqual([]);
      const half = `wall id=w partition thickness 300 ${D} { (4000,3000) (7000,3000) }`;
      expect(wallAt(plan(half), HEAD)).not.toEqual([]);
    });
  });
});
