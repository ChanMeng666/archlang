/**
 * Wall `status` drawn (preview-and-remodel B3b). The semantics are `wall-status.test.ts`; the
 * byte-identity law for plans that write no status is `wall-status-byte-identity.test.ts`.
 *
 * - **A demolished wall is drawn dashed, beneath the fabric that stays.** `toScene` lowers the
 *   `status demolish` walls in a call of their own, with no hatches, as one dashed outline on the
 *   `wallFill` pass ahead of the standing walls' poché (which stops the dashes at a standing
 *   wall's face); the standing walls are lowered as the plan after the demolition has them.
 * - **The sheet measures the plan after the demolition.** The drawn `schedule rooms` NET AREA and
 *   TOTAL are `describe().schedule`'s, and `--overlay circulation` walks across a demolished run.
 * - **A new wall is drawn solid in the wall pen (card SR7.32)**, whatever its material, beside the
 *   existing walls' lighter hatched poché: one fill of its own in the standing walls' joinery call.
 *   Where it meets an existing wall of its thickness the joint goes by geometry (`remodelJoints`):
 *   at a square T the wall that runs through owns the junction, in line each wall draws its own
 *   length; the two fills tile the solid under one outline, with no seam.
 * - **The legend adds a `demolished` row only when a wall is demolished, and a `new` row only when
 *   one is new**; a new wall's material is in no hatch list, since it is not drawn.
 * - **The DXF files a demolished wall on `A-WALL-DEMO` and a new one on `A-WALL-NEWW`** (hatched with
 *   its own material, `SOLID` for none or poché), through `classifyWallSet`, declaring each only when
 *   an entity lands on it.
 * - **`examples/remodel.arch` is pinned**: its SVG, DXF, `describe()` and `lint()` by SHA-256.
 *
 * Re-measured for SR.15 (a wrapped room name keeps the spaces its break removed, each run in a
 * `<tspan font-size="0" xml:space="preserve">` between its lines): the rows of plans that draw a
 * wrapped name moved, SVG only. Strip those separators from the branch's SVG and this body
 * reproduces every old digest (`test/byte-identity-baseline.ts`, § SR.15); `describe()`, `lint()`,
 * the diagnostics and the steps did not move.
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { resolvePlan } from "../src/resolve-full.js";
import { sha256 as sha } from "./helpers/digest.js";
import { dxfDeclaredLayers } from "./helpers/dxf.js";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint, toDxf } from "../src/index.js";
import { dxfPatternName } from "../src/export/hatch-facts.js";
import { drawnView, type RFurniture, type ROutdoor, type RRoom } from "../src/ir.js";
import type { Scene } from "../src/scene.js";
import { legendRowCount, planTableRows, scheduleRowCount } from "../src/sheet-tables.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const REMODEL = readFileSync(join(ROOT, "examples", "remodel.arch"), "utf8");

const plan = (head: string, body: string) => `plan "p" {\n  units mm\n  grid 1\n${head}${body}\n}\n`;
const SHELL = `  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }`;
const ROOMS = `  room id=a at (0,0) size 4000x5000 label "Bedroom" uses bedroom
  room id=b at (4000,0) size 4000x5000 label "Study" uses office
  door id=d1 at (2000,5000) width 900 wall exterior`;
const PART = `  wall id=part partition thickness 100 status demolish { (4000,0) (4000,5000) }`;
const DEMOLISHED = (head = "") => plan(head, `${SHELL}\n${PART}\n${ROOMS}`);
const STANDING = (head = "") => DEMOLISHED(head).replace(" status demolish", "");
const FRESH = (head = "") => DEMOLISHED(head).replace(" status demolish", " status new");

/** The wall nodes of a scene: pass, primitive, line type. */
const wallNodes = (sc: Scene) =>
  sc.nodes
    .filter((n) => n.layer === "wallFill" || n.layer === "wallFace")
    .map((n) => ({ layer: n.layer, prim: n.prim, lineType: n.lineType }));

/** A DXF's group-code pairs. */
function pairs(dxf: string): Array<[number, string]> {
  const l = dxf.split("\n");
  const out: Array<[number, string]> = [];
  for (let i = 0; i + 1 < l.length; i += 2) out.push([Number(l[i]!.trim()), l[i + 1]!]);
  return out;
}

/** The names the LAYER table declares (less the format's own `0`). */
const declaredLayers = (dxf: string): string[] => dxfDeclaredLayers(dxf);

/** Each entity of the ENTITIES section: its type, layer and linetype. */
function entities(dxf: string): Array<{ type: string; layer: string; ltype?: string }> {
  const p = pairs(dxf);
  const start = p.findIndex(([c, v]) => c === 2 && v === "ENTITIES");
  const out: Array<{ type: string; layer: string; ltype?: string }> = [];
  for (let i = start + 1; i < p.length; i++) {
    const [c, v] = p[i]!;
    if (c === 0 && v === "ENDSEC") break;
    if (c === 0) out.push({ type: v, layer: "" });
    else if (c === 8 && out.length > 0) out[out.length - 1]!.layer = v;
    else if (c === 6 && out.length > 0) out[out.length - 1]!.ltype = v;
  }
  return out;
}

suite("a demolished wall is drawn dashed, beneath the standing walls", () => {
  it("one dashed outline on the poché pass, ahead of the standing walls, with no poché of its own", () => {
    const sc = compile(DEMOLISHED()).scene!;
    const walls = wallNodes(sc);
    const dashed = walls.filter((n) => n.lineType === "dashed");
    expect(dashed).toHaveLength(1);
    expect(dashed[0]!.layer).toBe("wallFill");
    expect(dashed[0]!.prim.t).not.toBe("hatch");
    // First among the wall nodes, so the poché painted after it covers it inside a standing wall.
    expect(walls[0]!.lineType).toBe("dashed");
    // Its outline is the demolished wall's band alone: the partition's four sides, square-capped
    // half its thickness past each end.
    const prim = dashed[0]!.prim;
    expect(prim.t).toBe("region");
    if (prim.t !== "region") return;
    expect(prim.loops).toHaveLength(1);
    const key = (p: { x: number; y: number }) => `${p.x},${p.y}`;
    expect(prim.loops[0]!.map(key).sort()).toEqual(["3950,-50", "3950,5050", "4050,-50", "4050,5050"]);
  });

  it("the paint is the wall pen, dashed in the SVG", () => {
    const svg = compile(DEMOLISHED()).svg;
    const path = svg.split("\n").find((l) => l.includes("stroke-dasharray") && l.includes('fill="none"'));
    expect(path).toBeDefined();
    expect(compile(STANDING()).svg).not.toContain("stroke-dasharray");
  });
});

/** The signed area of a fill region's loops (holes run the other way, so they subtract). */
const regionArea = (region: { x: number; y: number }[][]): number =>
  region.reduce((sum, loop) => {
    let a = 0;
    for (let i = 0; i < loop.length; i++) {
      const p = loop[i]!;
      const q = loop[(i + 1) % loop.length]!;
      a += p.x * q.y - q.x * p.y;
    }
    return sum + a / 2;
  }, 0);

/** A wall fill node's region (a `hatch` primitive). */
const fillRegion = (n: { prim: Scene["nodes"][number]["prim"] }) => {
  if (n.prim.t !== "hatch") throw new Error(`a wall fill is a hatch, not a ${n.prim.t}`);
  return n.prim.region;
};

suite("a new wall is drawn solid in the wall pen (SR7.32)", () => {
  it("its fill is one solid region in the wall pen, after the existing walls' poché, under one outline", () => {
    const sc = compile(FRESH()).scene!;
    const walls = wallNodes(sc);
    expect(walls.map((n) => n.layer)).toEqual(["wallFill", "wallFill", "wallFace"]);
    const [poche, fresh] = sc.nodes.filter((n) => n.layer === "wallFill");
    expect(poche!.paint.fill).toBe("url(#poche)");
    expect(fresh!.paint).toEqual({ fill: sc.theme.wallStroke, fillRule: "nonzero" });
    expect(fresh!.prim).toMatchObject({ t: "hatch", material: "none", scale: 1, angle: 0 });
    // The partition's own band, stopped at the shell's inner faces (the 200 mm shell is thicker).
    const xs = fillRegion(fresh!)
      .flat()
      .map((p) => p.x);
    const ys = fillRegion(fresh!)
      .flat()
      .map((p) => p.y);
    expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]).toEqual([3950, 4050, 100, 4900]);
    // The outline is the one a wall with no status draws, and the two fills tile its solid: no
    // seam, nothing painted twice.
    const standing = compile(STANDING()).scene!;
    expect(walls.filter((n) => n.layer === "wallFace")).toEqual(
      wallNodes(standing).filter((n) => n.layer === "wallFace"),
    );
    const area = (s: Scene) =>
      s.nodes.filter((n) => n.layer === "wallFill").reduce((a, n) => a + Math.abs(regionArea(fillRegion(n))), 0);
    expect(area(sc)).toBeCloseTo(area(standing), 6);
  });

  it("the pen follows the theme: black in `mono`, where the existing walls are white with black hatching", () => {
    const sc = compile(FRESH("  theme mono\n")).scene!;
    const fills = sc.nodes.filter((n) => n.layer === "wallFill");
    expect(fills.map((n) => n.paint.fill)).toEqual(["url(#poche)", "#000000"]);
    expect(compile(FRESH("  theme mono\n")).svg).toMatch(/<pattern id="poche"[^>]*><rect [^>]*fill="#ffffff"\/>/);
  });

  /** Which fill paints `p`: `new` (the wall pen), a hatch's material, or `none` (even-odd over each fill's loops). */
  const fillAt = (sc: Scene, p: { x: number; y: number }): string => {
    const inside = (loop: { x: number; y: number }[]) => {
      let c = false;
      for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
        const a = loop[i]!;
        const b = loop[j]!;
        if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
      }
      return c;
    };
    const hit = sc.nodes.filter(
      (n) => n.layer === "wallFill" && n.prim.t === "hatch" && fillRegion(n).filter(inside).length % 2 === 1,
    );
    expect(hit.length).toBeLessThanOrEqual(1);
    const n = hit[0];
    if (n?.prim.t !== "hatch") return "none";
    return n.paint.fill === sc.theme.wallStroke ? "new" : n.prim.material;
  };
  const newFillXs = (sc: Scene) =>
    sc.nodes
      .filter((n) => n.layer === "wallFill" && n.paint.fill === sc.theme.wallStroke)
      .flatMap((n) => fillRegion(n).flat())
      .map((p) => p.x);
  const SHELL_RING = "  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }";
  const outlineOf = (sc: Scene) => wallNodes(sc).filter((n) => n.layer === "wallFace");
  /** Both statement orders of `a` and `b` inside the shell: the joint must not depend on which is written first. */
  const bothOrders = (a: string, b: string) => [
    plan("", `${a}\n${SHELL_RING}\n${b}`),
    plan("", `${b}\n${SHELL_RING}\n${a}`),
  ];

  it("cuts both ends of a two-point remodel run even with close on either wall", () => {
    for (const other of ["(4000,0) (4000,5000)", "(4000,2500) (8000,2500)"]) {
      const fresh = "  wall id=fresh partition thickness 100 status new { (0,2500) (4000,2500) }";
      const part = `  wall id=part partition thickness 100 { ${other} }`;
      for (const src of bothOrders(fresh, part)) {
        const closed = src
          .replace(fresh, fresh.replace(" }", " close }"))
          .replace(part, part.replace(" }", " close }"));
        expect(compile(closed).svg).toEqual(compile(src).svg);
      }
    }
  });

  it("at a T, the wall that runs through owns the junction: a new wall ending in an existing one stops at its face", () => {
    for (const src of bothOrders(
      "  wall id=fresh partition thickness 100 status new { (0,2500) (4000,2500) }",
      "  wall id=part partition thickness 100 { (4000,0) (4000,5000) }",
    )) {
      const sc = compile(src).scene!;
      // From the shell's inner face (x 100) to the partition's near face (x 3950).
      expect([Math.min(...newFillXs(sc)), Math.max(...newFillXs(sc))]).toEqual([100, 3950]);
      expect(fillAt(sc, { x: 4000, y: 2500 })).toBe("poche");
      expect(fillAt(sc, { x: 3940, y: 2500 })).toBe("new");
      expect(outlineOf(sc)).toEqual(outlineOf(compile(src.replace(" status new", "")).scene!));
    }
  });

  it("at a T, the wall that runs through owns the junction: an existing wall ending in a new one stops at its face", () => {
    // The review's repro: the existing stub's hatch must not cut across the solid new wall.
    for (const src of bothOrders(
      "  wall id=fresh partition thickness 100 status new { (4000,0) (4000,5000) }",
      "  wall id=stub partition thickness 100 { (0,2500) (4000,2500) }",
    )) {
      const sc = compile(src).scene!;
      const fresh = sc.nodes.filter((n) => n.layer === "wallFill" && n.paint.fill === sc.theme.wallStroke);
      expect(fresh).toHaveLength(1);
      expect(fillRegion(fresh[0]!)).toHaveLength(1); // one loop: whole across the T
      expect(fillAt(sc, { x: 4000, y: 2500 })).toBe("new");
      expect(fillAt(sc, { x: 3960, y: 2500 })).toBe("new");
      expect(fillAt(sc, { x: 3940, y: 2500 })).toBe("poche");
      expect(outlineOf(sc)).toEqual(outlineOf(compile(src.replace(" status new", "")).scene!));
    }
  });

  it("at an in-line joint, each wall draws exactly its own length (an infill in an existing run)", () => {
    const run = (status: string) =>
      plan(
        "",
        `${SHELL_RING}
  wall id=a partition thickness 100 { (0,2500) (3000,2500) }
  wall id=infill partition thickness 100${status} { (3000,2500) (5000,2500) }
  wall id=b partition thickness 100 { (5000,2500) (8000,2500) }`,
      );
    const sc = compile(run(" status new")).scene!;
    expect([Math.min(...newFillXs(sc)), Math.max(...newFillXs(sc))]).toEqual([3000, 5000]);
    expect(fillAt(sc, { x: 2990, y: 2500 })).toBe("poche");
    expect(fillAt(sc, { x: 3010, y: 2500 })).toBe("new");
    expect(fillAt(sc, { x: 4990, y: 2500 })).toBe("new");
    expect(fillAt(sc, { x: 5010, y: 2500 })).toBe("poche");
    expect(outlineOf(sc)).toEqual(outlineOf(compile(run("")).scene!));
  });

  it("a T at any angle but a right angle is not cut: the outline and the fill area are the plain plan's", () => {
    // Review round 2 (M1): cutting the ending wall back by its thickness stays inside the through
    // wall only at 90°; at 45° the round-1 cut left a 20.71 mm triangle white (690342.712 mm² of fill
    // against 691200.577). Such a joint keeps the joinery's tie-break, which draws the same solid.
    const area = (sc: Scene) =>
      sc.nodes
        .filter((n) => n.layer === "wallFill" && n.prim.t === "hatch")
        .reduce((a, n) => a + Math.abs(regionArea(fillRegion(n))), 0);
    const angled = (end: string, status: string) =>
      plan(
        "",
        `  wall id=old partition thickness 100 { (0,0) (4000,0) }
  wall id=fresh partition thickness 100${status} { (2000,0) ${end} }`,
      );
    const ends = {
      "45 (the review's probe)": "(4000,2000)",
      "30": "(3732.051,1000)",
      "60": "(3000,1732.051)",
      "89": "(2034.905,1999.695)",
    };
    for (const [deg, end] of Object.entries(ends)) {
      const fresh = compile(angled(end, " status new")).scene!;
      const plain = compile(angled(end, "")).scene!;
      expect(outlineOf(fresh), deg).toEqual(outlineOf(plain));
      expect(area(fresh), deg).toBeCloseTo(area(plain), 6);
      expect(area(fresh), deg).toBeGreaterThan(0);
    }
    // ...and at 90° the T is cut, with the same outline and area all the same.
    const square = compile(angled("(2000,2000)", " status new")).scene!;
    expect(outlineOf(square)).toEqual(outlineOf(compile(angled("(2000,2000)", "")).scene!));
    expect(area(square)).toBeCloseTo(area(compile(angled("(2000,2000)", "")).scene!), 6);
    expect(fillAt(square, { x: 2000, y: 0 })).toBe("poche");
  });

  it("renovation's blocked-up door is drawn its own 800 mm, from jamb to jamb", () => {
    const reno = readFileSync(join(ROOT, "examples", "showcase", "renovation.arch"), "utf8");
    const sc = compile(reno).pages![0]!.scene;
    const loops = sc.nodes
      .filter((n) => n.layer === "wallFill" && n.paint.fill === sc.theme.wallStroke)
      .flatMap((n) => fillRegion(n));
    const infill = loops.filter((l) => l.every((p) => p.y >= 3850 && p.y <= 3950));
    expect(infill).toHaveLength(1);
    const xs = infill[0]!.map((p) => p.x);
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([7350, 8150]);
  });

  it("a new wall's material draws nothing: it is in no hatch list and has no legend row", () => {
    const src = FRESH("  legend\n").replace(
      "partition thickness 100 status new",
      "partition thickness 100 material brick status new",
    );
    expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(compile(src).scene!.hatches.map((h) => h.material)).toEqual(["poche"]);
    expect(compile(src).svg).not.toContain("hatch-brick");
  });

  it("the DXF keeps a new wall's material on A-WALL-NEWW: its hatch for a written material, SOLID for none or poché", () => {
    const hatchesOn = (src: string) => {
      const out: string[] = [];
      let layer = "";
      let pattern = "";
      let inHatch = false;
      for (const [c, v] of pairs(toDxf(compile(src).scene!))) {
        if (c === 0) {
          if (inHatch && layer === "A-WALL-NEWW") out.push(pattern);
          inHatch = v === "HATCH";
          layer = "";
          pattern = "";
        } else if (inHatch && c === 8) layer = v;
        else if (inHatch && c === 2) pattern = v;
      }
      return out;
    };
    expect(hatchesOn(FRESH())).toEqual(["SOLID"]);
    expect(hatchesOn(FRESH().replace("status new", "material none status new"))).toEqual(["SOLID"]);
    expect(hatchesOn(FRESH().replace("status new", "material brick status new"))).toEqual(["ANSI32"]);
    // Two new walls of two materials: one hatch each, the drawing still one solid fill.
    const two = plan(
      "",
      `${SHELL}\n  wall id=n1 partition thickness 100 material brick status new { (4000,0) (4000,5000) }\n  wall id=n2 partition thickness 100 material concrete status new { (0,2500) (3950,2500) }`,
    );
    expect(hatchesOn(two).sort()).toEqual(["ANSI32", dxfPatternName("concrete")].sort());
    expect(compile(two).scene!.nodes.filter((n) => n.layer === "wallFill").length).toBe(2);
  });

  it("the `new` and `demolished` swatches are drawn in the styled wall pen", () => {
    const src = plan(
      '  legend\n  style wall { stroke: "#cc0000" }\n',
      `${SHELL}\n${PART}\n  wall id=fresh partition thickness 100 status new { (0,2500) (4000,2500) }\n${ROOMS}`,
    );
    const sc = compile(src).scene!;
    expect(sc.nodes.filter((n) => n.layer === "wallFill" && n.prim.t === "hatch").map((n) => n.paint.fill)).toContain(
      "#cc0000",
    );
    const swatches = sc.nodes.filter((n) => n.layer === "annotations");
    expect(swatches.some((n) => n.lineType === "dashed" && n.paint.stroke === "#cc0000")).toBe(true);
    expect(swatches.some((n) => n.prim.t === "hatch" && n.prim.material === "none" && n.paint.fill === "#cc0000")).toBe(
      true,
    );
    // Without the style no entry carries a pen: the swatches are the theme's wall pen.
    const plain = compile(src.replace('  style wall { stroke: "#cc0000" }\n', "")).scene!;
    expect(plain.chrome!.tables!.legend!.entries.some((e) => e.pen !== undefined)).toBe(false);
  });

  it("a plan that writes no `status new` keeps its walls' nodes, in the order it always drew them", () => {
    const sc = compile(STANDING()).scene!;
    expect(wallNodes(sc).map((n) => n.layer)).toEqual(["wallFill", "wallFace"]);
    expect(sc.nodes.some((n) => n.layer === "wallFill" && n.paint.fill === sc.theme.wallStroke)).toBe(false);
  });
});

suite("the sheet measures the plan after the demolition", () => {
  it("the drawn room schedule is describe().schedule, row for row and in its TOTAL", () => {
    for (const src of [DEMOLISHED("  schedule rooms\n"), REMODEL]) {
      const d = describePlan(src);
      const sc = compile(src).scene!;
      const table = sc.chrome!.tables!.schedule!;
      expect(table.rows.map((r) => r.net_area_m2)).toEqual(d.schedule!.map((r) => r.net_area_m2));
      expect(table.rows.map((r) => r.area_m2)).toEqual(d.schedule!.map((r) => r.area_m2));
      expect(table.net_total_m2).toBe(d.totals.net_floor_area_m2);
      expect(table.total_m2).toBe(d.totals.floor_area_m2);
    }
  });

  it("`--overlay circulation` walks across the demolished run, as describe() does", () => {
    const overlay = (src: string) => {
      const plain = compile(src).scene!.nodes.length;
      return compile(src, { overlays: ["circulation"] }).scene!.nodes.slice(plain);
    };
    // describe() measures a walk to both rooms; with the wall standing the study has no door route.
    expect(describePlan(DEMOLISHED()).circulation?.rooms.map((r) => r.roomId)).toEqual(["a", "b"]);
    const demolished = overlay(DEMOLISHED());
    const standing = overlay(STANDING());
    expect(demolished.length).toBeGreaterThan(standing.length);
    // A walk segment reaches into the study (x > 4000), which no segment does with the wall up.
    const intoStudy = (ns: typeof demolished) =>
      ns.some((n) => n.prim.t === "line" && Math.max(n.prim.a.x, n.prim.b.x) > 4100);
    expect(intoStudy(demolished)).toBe(true);
    expect(intoStudy(standing)).toBe(false);
  });
});

suite("the legend's `demolished` row", () => {
  const entries = (src: string) =>
    compile(src).scene!.chrome!.tables!.legend!.entries.map((e) => `${e.kind}:${e.name}`);

  it("appears only when a wall is demolished, after the materials; a `new` row only when a wall is new", () => {
    expect(entries(DEMOLISHED("  legend\n"))).toEqual(["material:poche", "demolished:demolished"]);
    expect(entries(STANDING("  legend\n"))).toEqual(["material:poche"]);
    expect(entries(FRESH("  legend\n"))).toEqual(["material:poche", "new:new"]);
    const both = plan(
      "  legend\n",
      `${SHELL}\n${PART}\n  wall id=fresh partition thickness 100 status new { (0,2500) (4000,2500) }\n${ROOMS}`,
    );
    expect(entries(both)).toEqual(["material:poche", "demolished:demolished", "new:new"]);
  });

  it("the `new` row's swatch is solid in the wall pen, as the wall is drawn", () => {
    const sc = compile(FRESH("  legend\n")).scene!;
    const swatch = sc.nodes.filter(
      (n) => n.layer === "annotations" && n.prim.t === "hatch" && n.paint.fill === sc.theme.wallStroke,
    );
    expect(swatch).toHaveLength(1);
    expect(swatch[0]!.prim).toMatchObject({ t: "hatch", material: "none" });
  });

  it("draws a dashed swatch in the wall pen", () => {
    const sc = compile(DEMOLISHED("  legend\n")).scene!;
    const swatch = sc.nodes.filter((n) => n.layer === "annotations" && n.lineType === "dashed");
    expect(swatch).toHaveLength(1);
    expect(swatch[0]!.paint).toMatchObject({ fill: "none", stroke: sc.theme.wallStroke });
  });

  it("a demolished wall's material is in no hatch list: it draws no poché", () => {
    const src = DEMOLISHED("  legend\n").replace(
      "partition thickness 100 status demolish",
      "partition thickness 100 material concrete status demolish",
    );
    expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(compile(src).scene!.hatches.map((h) => h.material)).toEqual(["poche"]);
    expect(entries(src)).toEqual(["material:poche", "demolished:demolished"]);
  });

  it("the sheet fit reserves the rows the sheet draws", () => {
    for (const src of [DEMOLISHED("  legend\n  schedule rooms\n"), FRESH("  legend\n"), REMODEL]) {
      const ir = drawnView(resolvePlan(src).ir!);
      const tables = compile(src).scene!.chrome!.tables!;
      const drawn = Math.max(
        tables.schedule ? scheduleRowCount(tables.schedule) : 0,
        tables.legend ? legendRowCount(tables.legend.entries.length) : 0,
      );
      expect(
        planTableRows({
          schedule: ir.schedule,
          legend: ir.legend,
          rooms: ir.elements.filter((e): e is RRoom => e.kind === "room"),
          zones: ir.zones,
          walls: ir.walls,
          furniture: ir.elements.filter((e): e is RFurniture => e.kind === "furniture"),
          outdoor: ir.elements.filter((e): e is ROutdoor => e.kind === "outdoor"),
        }),
      ).toBe(drawn);
    }
  });
});

suite("DXF: the remodel wall layers", () => {
  it("files the demolished wall on A-WALL-DEMO (dashed) and a new one on A-WALL-NEWW", () => {
    const src = plan(
      "",
      `${SHELL}\n${PART}\n  wall id=fresh partition thickness 100 status new { (0,2500) (4000,2500) }\n${ROOMS}`,
    );
    const dxf = toDxf(compile(src).scene!);
    const es = entities(dxf);
    const demo = es.filter((e) => e.layer === "A-WALL-DEMO");
    expect(demo.length).toBeGreaterThan(0);
    expect(demo.every((e) => e.ltype === "DASHED" && e.type !== "HATCH")).toBe(true);
    expect(es.filter((e) => e.layer === "A-WALL-NEWW").map((e) => e.type)).toContain("HATCH");
    // The new wall's fill is a SOLID hatch (SR7.32): its pattern name on the layer is SOLID, not ANSI31.
    const hatches: Array<{ layer: string; pattern: string }> = [];
    let inHatch = false;
    for (const [c, v] of pairs(dxf)) {
      if (c === 0) {
        inHatch = v === "HATCH";
        if (inHatch) hatches.push({ layer: "", pattern: "" });
      } else if (inHatch && c === 8) hatches[hatches.length - 1]!.layer = v;
      else if (inHatch && c === 2) hatches[hatches.length - 1]!.pattern = v;
    }
    const fresh = hatches.filter((h) => h.layer === "A-WALL-NEWW");
    expect(fresh.length).toBeGreaterThan(0);
    expect(fresh.every((h) => h.pattern === "SOLID")).toBe(true);
    expect(es.some((e) => e.layer === "A-WALL")).toBe(false);
    const declared = declaredLayers(dxf);
    expect(declared).toContain("A-WALL-DEMO");
    expect(declared).toContain("A-WALL-NEWW");
    expect(declared).not.toContain("A-WALL");
  });

  it("a demolished wall coincident with a new one: each outline goes to its own layer (red-team round 1)", () => {
    // The two sets join to byte-equal outlines; only the line type tells the nodes apart.
    const src = plan(
      "",
      `  wall id=old partition thickness 100 status demolish { (0,0) (4000,0) }
  wall id=fresh partition thickness 100 status new { (0,0) (4000,0) }`,
    );
    const sc = compile(src).scene!;
    const prims = wallNodes(sc).filter((n) => n.prim.t !== "hatch");
    expect(prims).toHaveLength(2);
    expect(prims[0]!.prim).toEqual(prims[1]!.prim);
    const dxf = toDxf(sc);
    const es = entities(dxf);
    const demo = es.filter((e) => e.layer === "A-WALL-DEMO");
    expect(demo.length).toBeGreaterThan(0);
    expect(demo.every((e) => e.ltype === "DASHED")).toBe(true);
    expect(es.filter((e) => e.layer === "A-WALL-NEWW").every((e) => e.ltype === undefined)).toBe(true);
    expect(es.some((e) => e.layer === "A-WALL")).toBe(false);
    expect(declaredLayers(dxf)).toContain("A-WALL-DEMO");
    expect(declaredLayers(dxf)).toContain("A-WALL-NEWW");
  });

  it("an `existing` wall stays where a wall with no status is, and no status layer is declared without one", () => {
    const existing = toDxf(compile(DEMOLISHED().replace(" status demolish", " status existing")).scene!);
    expect(existing).toBe(toDxf(compile(STANDING()).scene!));
    expect(declaredLayers(existing)).not.toContain("A-WALL-DEMO");
    expect(declaredLayers(existing)).not.toContain("A-WALL-NEWW");
  });
});

suite("examples/remodel.arch", () => {
  it("compiles, warns only about its paperless scale, and writes two demolished partitions and one new one", () => {
    expect(compile(REMODEL).diagnostics).toEqual([]);
    expect(lint(REMODEL).map((d) => d.code)).toEqual(["W_SCALE_WITHOUT_PAPER"]);
    expect(describePlan(REMODEL).wall_status?.counts).toEqual({ existing: 5, demolish: 2, new: 1 });
  });

  // Pinned when the example was written (B3b). A move is a finding to explain, never a re-pin.
  // #367 moved svg and dxf: "Utility" is pinned clear of the swing; describe() and lint() held.
  // #401 moved describe alone: its `between` doors report `centreline_at`, see ./byte-identity-baseline.ts.
  // Backlog U.13 moved dxf alone, on purpose: its doors, windows and furniture became blocks, and
  // `dxfFlat`, the same Scene written with no blocks, is the digest `dxf` held before (837b1718…).
  // RM9.41 changed the SVG's SCALE value from 1:100 to NOT TO SCALE and added one lint warning.
  it("pins its SVG, DXF, describe() and lint()", () => {
    const r = compile(REMODEL, { noCache: true });
    expect({
      svg: sha(r.svg),
      dxf: sha(toDxf(r.scene!)),
      dxfFlat: sha(toDxf({ ...r.scene! })),
      describe: sha(JSON.stringify(describePlan(REMODEL))),
      lint: sha(JSON.stringify(lint(REMODEL))),
    }).toEqual(PINS);
  });
});

const PINS = {
  svg: "2c6efb7b68d19d7aa1ae6d4d072cd4cc246fbfe3e36d2fe71a04f746804af05e", // RM9.299: fridge redrawn (was 9ce20ea9). net room stamps and basis note (was 25c9abd8); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was ccb1cc31); SR7.32 (was 5d334642); SR.15 (was 65b37f01); CV13 (was 70df86ff): example source edited (chairs added); CV11-examples (was 44f515fc): example source edited (hob landings added)
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was ef382dc7).
  dxf: "5531fc154ae153768e929f7b0e2c24bb03561a78a4098ca97c8133c690ec2d6d", // RM9.641: omit window masks and retain ARC angles (was a3043957). RM4.2 (J18): a cased opening is a block; with its blocks taken off it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 744f06ea); RM9.536: no line across a doorway; extents and view; with that undone it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 9bc9c03d); RM9.299: fridge redrawn (was cf7d1b1c); RM9.45: net stamps and updated note (was 9916cc73); one DXF room-area note (was 9f2cbeae); RM4.3f: the reserved blocks' BLOCK and ENDBLK moved to layer `0`; with that undone it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 6270602d); RM4.3b: each pattern HATCH carries its definition lines, its own lineweight (370) and the SVG's scale (41); with each HATCH's 370 removed, 41 set back to 1, 52 to 0 and 78 to 0 without its lines (every hatch here is scale 1, angle 0) it is the previous digest (was 58f597dc); RM4.3d: a complete AutoCAD 2000 file; with its handles, owners, subclass markers and the added tables, rows, sections and `$HANDSEED` removed (table counts recounted) it is the previous digest (was 89d4596e); RM4.3 follow-up: the HEADER gains `$LWDISPLAY` 1; without that pair it is the previous digest (was f433b52e); RM4.3: each of the 21 `LAYER` records gains its lineweight (group 370); with those pairs stripped it is the old digest (was c9e8668b); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 13bfda10); SR7.32 (was 6451c7e8); CV13 (was e2aeaa84): example source edited (chairs added); CV11-examples (was 8971ef03): example source edited (hob landings added)
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 3ad3854a).
  dxfFlat: "7e318a3ebfb16e73e2c929ec94bee8dad60bc9fe68866a9018f71ccc868d1571", // RM9.641: omit window masks and retain ARC angles (was c26d82c6). RM9.536: no line across a doorway; extents and view; with that undone it is the previous digest (`test/dxf-pin-projection.test.ts`) (was c7871e4e); RM9.299: fridge redrawn (was d334ca9f); RM9.45: net stamps and updated note (was 694adcf0); one DXF room-area note (was 71eb6ba3); RM4.3f: the reserved blocks' BLOCK and ENDBLK moved to layer `0`; with that undone it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 4cc31ae7); RM4.3b: as `dxf` (was 0f8b26fa); RM4.3d: as `dxf` (was b40df4f2); RM4.3 follow-up: the HEADER gains `$LWDISPLAY` 1; without that pair it is the previous digest (was 62bf0050); RM4.3: each of the 21 `LAYER` records gains its lineweight (group 370); with those pairs stripped it is the old digest (was c0c7a033); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 78bcc65b); SR7.32 (was 2de548e2); CV13 (was 837b1718): example source edited (chairs added); CV11-examples (was be2f52f6): example source edited (hob landings added)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 3d3ce0a8).
  describe: "c99cc65c7b9ea95f17f18235893bd26b9d7c800b1e2120c92480b370ccaed06b", // CV13 (was d266e4f6): example source edited (chairs added); CV11-examples (was 08560cbb): example source edited (hob landings added)
  lint: "d8a8e94d1a850dc9a838dc8b44e8e411e20149e2543f8d4e12e975eb77f49175", // RM9.41 (was 4f53cda1): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)
};
