import { readFileSync } from "node:fs";
import { compile } from "archlang";
import { describe, expect, it, vi } from "vitest";
import { resolveLines, resolvePage } from "../src/wall-paths.js";

function paths(body: string, level: number | null = null) {
  const source = `plan "Walls" { units mm\n${body}\n}`;
  expect(compile(source).errors).toEqual([]);
  return resolvePage({ source, level });
}

describe("drawn wall bodies and authored coordinates (RM9.756)", () => {
  it("takes aussenflur to the outside face, with the 30 mm discrepancy still visible (#2607)", () => {
    const source = readFileSync(new URL("./wall-2607.arch", import.meta.url), "utf8");
    expect(compile(source).errors).toEqual([]);
    const walls = resolvePage({ source, level: 1 });
    expect(walls).toHaveLength(7);
    const [top, right, , , , bath] = walls;
    expect(top).toMatchObject({
      body: "M0 0L7520 0L7520 720L0 720L0 0Z",
      d: "M360 360L7160 360",
      dots: "M360 360h0M7160 360h0",
    });
    expect(right.dots).toBe("M7190 330h0M7190 7670h0");
    // Its first end abuts the inside face. Its other end is free.
    expect(bath).toMatchObject({
      body: "M4520 2900L4520 720L4730 720L4730 2900L4520 2900Z",
      d: "M4625 720L4625 2900",
      dots: "M4625 720h0M4625 2900h0",
    });
    const aligned = source
      .replaceAll("7.52m -36cm", "7.52m -33cm")
      .replace(", 33cm)", ", 36cm)")
      .replace("8m -33cm", "8m -36cm");
    expect(compile(aligned).errors).toEqual([]);
    const [a, b] = resolvePage({ source: aligned, level: 1 });
    expect(a.body).toBe("M0 0L7520 0L7520 720L0 720L0 0Z");
    expect(a.dots).toBe("M360 360h0M7190 360h0");
    expect(b.dots).toBe("M7190 360h0M7190 7640h0");
  });

  it("retains just the end that touches, even at the exact sum of the two cap lengths", () => {
    const pair = (x: number) =>
      paths(`wall exterior thickness 200 { (0,0) (2000,0) }
        wall partition thickness 100 { (${x},0) (5000,0) }`);
    expect(pair(2150).map((w) => w.body)).toEqual([
      "M0 -100L2100 -100L2100 100L0 100L0 -100Z",
      "M2100 -50L5000 -50L5000 50L2100 50L2100 -50Z",
    ]);
    expect(pair(2151).map((w) => w.body)).toEqual([
      "M0 -100L2000 -100L2000 100L0 100L0 -100Z",
      "M2151 -50L5000 -50L5000 50L2151 50L2151 -50Z",
    ]);
  });

  it("rotates and mirrors the mitre of two distinct walls with their placements", () => {
    const [a, , b] = paths(`component angle() {
      wall exterior thickness 200 { (0,0) (2000,0) }
      wall exterior thickness 200 { (2000,0) (500,2000) }
    }
    place angle() as a at (0,0) rotate 90
    place angle() as b at (9000,0) mirror x`);
    // A 3:4:5 return puts the two tips 200 mm either side of the vertex,
    // twice the reach of a square cap.
    expect(a.span).toBe(b.span);
    expect(a.body).toBe("M-100 0L100 0L100 2200L-100 1800L-100 0Z");
    expect(a.dots).toBe("M0 0h0M0 2000h0");
    expect(b.body).toBe("M6800 -100L9000 -100L9000 100L7200 100L6800 -100Z");
    expect(b.dots).toBe("M9000 0h0M7000 0h0");
  });

  it("keeps the radial free face and the joined tangent cap of a semicircle", () => {
    const [arc] = paths(`wall exterior thickness 200 { (0,0) arc (2000,0) radius 1000 cw }
      wall partition thickness 100 { (2000,0) (2000,2000) }`);
    expect(arc.body).toBe("M-100 0A1100 1100 0 0 1 2100 0L2100 100L1900 100L1900 0A900 900 0 0 0 100 0L-100 0Z");
    expect(arc.dots).toBe("M0 0h0M2000 0h0");
  });

  it("draws both circles of a ring with opposite winding and marks the seam once", () => {
    const [ring] = paths("wall exterior thickness 200 { (0,0) arc (2000,0) radius 1000 cw arc (0,0) radius 1000 cw }");
    expect(ring.body).toBe(
      "M-100 0A1100 1100 0 0 1 2100 0A1100 1100 0 0 1 -100 0ZM100 0A900 900 0 0 0 1900 0A900 900 0 0 0 100 0Z",
    );
    expect(ring.dots).toBe("M0 0h0M2000 0h0");
  });

  it("marks a collinear vertex even when the faces run straight through it", () => {
    const [wall] = paths("wall exterior thickness 200 { (0,0) (1000,0) (3000,0) (3000,2000) (0,2000) close }");
    expect(wall.dots).toBe("M0 0h0M1000 0h0M3000 0h0M3000 2000h0M0 2000h0");
    expect(wall.body).not.toContain("1000 ");
  });

  it("separates the standing free end and the dashed cap that reaches into it", () => {
    const [standing, gone] = paths(`wall exterior thickness 200 { (0,0) (2000,0) }
      wall partition thickness 200 status demolish { (2000,0) (2000,2000) }`);
    expect(standing.body).toBe("M0 -100L2000 -100L2000 100L0 100L0 -100Z");
    expect(gone.demolish).toBe(true);
    expect(gone.body).toBe("M1900 -100L2100 -100L2100 2000L1900 2000L1900 -100Z");
  });

  it("carries a cap kept only for the storey below into an upper-storey lookup", () => {
    const upper = paths(
      `level 1 { wall exterior thickness 200 { (0,0) (3000,0) } }
      level 2 { wall partition thickness 100 { (2000,0) (4000,0) } }`,
      2,
    );
    expect(upper).toHaveLength(1);
    expect(upper[0].body).toBe("M1950 -50L4000 -50L4000 50L1950 50L1950 -50Z");
  });

  it("uses the thicker fill at a crossing, breaking equal-thickness ties in source order", () => {
    const crossing = (thickness: number) =>
      paths(`wall partition thickness 100 { (0,0) (5000,0) }
        wall exterior thickness ${thickness} material brick { (2500,-900) (2500,900) }`);
    const [thin, thick] = crossing(200);
    expect(thin.body).toBe("M0 -50L2400 -50L2400 50L0 50L0 -50ZM2600 -50L5000 -50L5000 50L2600 50L2600 -50Z");
    expect(thick.body).toBe("M2400 -900L2600 -900L2600 900L2400 900L2400 -900Z");
    expect(crossing(100)[0].body).toBe("M0 -50L5000 -50L5000 50L0 50L0 -50Z");
  });

  it("leaves a window out of the body and keeps the authored line continuous", () => {
    const [wall] = paths(`wall partition thickness 200 { (0,0) (4000,0) }
      window at (2000,0) width 800 wall partition`);
    expect(wall.body).toBe("M0 -100L1600 -100L1600 100L0 100L0 -100ZM2400 -100L4000 -100L4000 100L2400 100L2400 -100Z");
    expect(wall.d).toBe("M0 0L4000 0");
    expect(wall.dots).toBe("M0 0h0M4000 0h0");
  });
});

// The two remodels from wall-status.test.ts and wall-status-drawing.test.ts.
// Keep source coordinates in the assertions even when the joint cuts the fill.
describe("ownership in the remodel drawing", () => {
  const shell = "wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }";
  const part = "wall id=part partition thickness 100 { (4000,0) (4000,5000) }";
  const fresh = "wall id=fresh partition thickness 100 status new { (0,2500) (4000,2500) }";
  const door = (width: number) => `${shell}
    wall id=part partition thickness 100 status demolish { (4000,0) (4000,5000) }
    wall id=fresh partition thickness 100 status new { (4000,0) (4000,5000) }
    room id=a at (0,0) size 4000x5000 label "Bedroom" uses bedroom
    room id=b at (4000,0) size 4000x5000 label "Study" uses office
    door id=d1 at (2000,5000) width 900 wall exterior
    door id=d2 at (4000,2500) width ${width}`;

  function byWall(body: string) {
    const source = `plan "p" { units mm grid 1\n${body}\n}`;
    const result = compile(source);
    expect(result.errors).toEqual([]);
    const marks = resolvePage({ source, level: null });
    expect(marks).toHaveLength(3);
    const walls = new Map(
      marks.map((wall) => {
        const [start, end] = wall.span.split(":").map(Number);
        const id = source.slice(start, end).match(/id=(\w+)/)?.[1];
        expect(id).toBeTruthy();
        return [id, wall] as const;
      }),
    );
    expect([...walls.keys()].sort()).toEqual(["fresh", "part", "shell"]);
    return { walls, scene: result.scene! };
  }

  it("returns lines before joining and never calls joinWallSet in the page fallback", async () => {
    const job = { source: `plan "p" { units mm grid 1\n${door(800)}\n}`, level: null };
    const join = vi.spyOn(await import("archlang"), "joinWallSet");
    try {
      const lines = resolveLines(job);
      expect(lines).toHaveLength(3);
      expect(lines.every((w) => w.body === undefined)).toBe(true);
      expect(join).not.toHaveBeenCalled();
      const progress = vi.fn((partial) => {
        expect(partial).toEqual(lines);
        expect(join).not.toHaveBeenCalled();
      });
      const full = resolvePage(job, progress);
      expect(progress).toHaveBeenCalledOnce();
      expect(join).toHaveBeenCalledTimes(2);
      expect(full.every((w) => w.body)).toBe(true);
    } finally {
      join.mockRestore();
    }
  });

  it("cuts a re-hosted door out of the standing and dashed walls separately", () => {
    const { walls } = byWall(door(800));
    expect(walls.get("fresh")).toMatchObject({
      body: "M3950 100L4050 100L4050 2100L3950 2100L3950 100ZM3950 2900L4050 2900L4050 4900L3950 4900L3950 2900Z",
      d: "M4000 0L4000 5000",
    });
    expect(walls.get("part")).toMatchObject({
      body: "M3950 -50L4050 -50L4050 2100L3950 2100L3950 -50ZM3950 2900L4050 2900L4050 5050L3950 5050L3950 2900Z",
      demolish: true,
    });
  });

  it("gives the square T to part in both orders while the source line still ends at x=4000", () => {
    for (const body of [
      [fresh, shell, part],
      [part, shell, fresh],
    ]) {
      const { walls } = byWall(body.join("\n"));
      expect(walls.get("fresh")).toMatchObject({
        body: "M100 2450L3950 2450L3950 2550L100 2550L100 2450Z",
        dots: "M0 2500h0M4000 2500h0",
      });
      expect(walls.get("part")?.body).toBe("M3950 100L4050 100L4050 4900L3950 4900L3950 100Z");
    }
  });

  it("matches each wall's own scene loops, including a changed door width and an in-line joint", () => {
    // Distinct materials let the compiled scene identify each individual wall.
    // These straight fixtures should match vertex for vertex, including holes.
    const horizontal = part.replace("(4000,0) (4000,5000)", "(4000,2500) (8000,2500)");
    for (const body of [
      door(800),
      door(600),
      ...[part, horizontal].flatMap((run) => [[fresh, shell, run].join("\n"), [run, shell, fresh].join("\n")]),
    ]) {
      const { walls, scene } = byWall(body.replace("thickness 200", "thickness 200 material brick"));
      const checked: string[] = [];
      for (const { layer, prim, lineType } of scene.nodes) {
        if (layer !== "wallFill") continue;
        const id =
          prim.t === "hatch" && prim.material === "brick"
            ? "shell"
            : prim.t === "hatch" && prim.material === "none"
              ? "fresh"
              : "part";
        const loops = prim.t === "hatch" ? prim.region : prim.t === "region" ? prim.loops : [];
        expect(loops.length).toBeGreaterThan(0);
        const expected = loops
          .map((loop) => {
            const points = [...loop, loop[0]].map(({ x, y }) => `${x} ${y}`);
            return `M${points.join("L")}Z`;
          })
          .join("");
        expect(walls.get(id)?.body, id).toBe(expected);
        expect(!!walls.get(id)?.demolish).toBe(lineType === "dashed");
        checked.push(id);
      }
      expect(checked.sort()).toEqual(["fresh", "part", "shell"]);
    }
  });
});
