/**
 * arch transform --scale: the result is compared with the plan storey by storey before anything is
 * written, and what a first review found scaled wrongly is refused or scaled rightly (card RM9.7).
 */

import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { BUILTIN_REGISTRY, buildManifest, resolvePlan } from "../src/index.js";
import { scaleSource } from "../src/cli/transform.js";
import { COMPARED_KINDS, compareScaled, NOT_COMPARED, WIDER } from "../src/cli/transform-check.js";
import { runArch } from "./helpers/cli.js";
import { yieldToEventLoop } from "./helpers/event-loop.js";
import { mkTmp } from "./helpers/tmp.js";

let dir: string;
let file: string;
beforeEach(() => {
  dir = mkTmp("arch-transform-check-");
  file = join(dir, "plan.arch");
});

const plan = (body: string, settings = ""): string => `plan "T" {\n  units mm\n${settings}${body}\n}\n`;
const run = async (source: string, ...args: string[]): Promise<{ status: number; out: Record<string, any> }> => {
  writeFileSync(file, source);
  const r = await runArch(["transform", file, "--dry-run", "--json", ...args]);
  return { status: r.status ?? -1, out: r.stdout ? JSON.parse(r.stdout) : {} };
};
/** Every room of every storey: `level/id` to its box. */
const rooms = (source: string): Map<string, { x: number; y: number; w: number; h: number }> => {
  const r = resolvePlan(source);
  const storeys = r.levels.length > 0 ? r.levels.map((l) => ({ n: l.level, ir: l.ir })) : [{ n: 0, ir: r.ir! }];
  const out = new Map<string, { x: number; y: number; w: number; h: number }>();
  for (const { n, ir } of storeys)
    for (const e of ir.elements)
      if (e.kind === "room") out.set(`${n}/${e.id}`, { x: e.at.x, y: e.at.y, w: e.size.w, h: e.size.h });
  return out;
};
/** The largest distance of a room's edge from the old edge times `k`. */
const worstEdge = (before: string, after: string, k: number): number => {
  const [a, b] = [rooms(before), rooms(after)];
  expect([...b.keys()]).toEqual([...a.keys()]);
  let worst = 0;
  for (const [id, box] of a) {
    const now = b.get(id)!;
    for (const [was, is] of [
      [box.x, now.x],
      [box.y, now.y],
      [box.x + box.w, now.x + now.w],
      [box.y + box.h, now.y + now.h],
    ])
      worst = Math.max(worst, Math.abs(is! - was! * k));
  }
  return worst;
};

/**
 * A comparison of its own, with none of the command's numbers: where each opening's middle, each piece
 * of furniture, each wall's points, each axis and each dimension's ends are, on every storey, against the
 * old ones times `k`. Returns what is out of place.
 */
type Loose = any;
const outOfPlace = (before: string, after: string, k: number): string[] => {
  const storeys = (source: string): Loose[] => {
    const r = resolvePlan(source);
    return r.levels.length > 0 ? r.levels.map((l) => l.ir) : [r.ir];
  };
  const [was, now] = [storeys(before), storeys(after)];
  const bad: string[] = [];
  was.forEach((ir, n) => {
    const grid: number = ir.grid;
    const half = grid > 0 ? grid / 2 : 0.5;
    let thickest = 0;
    for (const w of ir.walls) thickest = Math.max(thickest, w.thickness);
    /** A statement that writes a number off the grid had its place moved onto it by the compiler. */
    const allowed = (el: Loose): number => {
      const text = el.span ? before.slice(el.span.start, el.span.end) : "";
      const off = grid > 0 && [...text.matchAll(/\d+(\.\d+)?/g)].some((m) => Number(m[0]) % grid !== 0);
      return off ? half * (1 + k) : half;
    };
    const check = (who: string, a: number, b: number, tol: number): void => {
      if (Math.abs(b - a * k) > tol + 1e-6) bad.push(`${who}: ${b} is not ${a} × ${k} within ${tol}`);
    };
    const lists: Array<[Loose[], Loose[]]> = [
      [ir.elements, now[n].elements],
      [ir.walls, now[n].walls],
    ];
    for (const [a, b] of lists)
      a.forEach((el: Loose, i: number) => {
        const to = b[i];
        const who = `${el.kind} ${el.id}`;
        if (el.kind === "door" || el.kind === "window" || el.kind === "opening") {
          if (el._corner) return;
          check(`${who} middle x`, el.at.x, to.at.x, allowed(el));
          check(`${who} middle y`, el.at.y, to.at.y, allowed(el));
        } else if (el.kind === "furniture" && el._placement === "absolute") {
          check(`${who} x`, el.at.x, to.at.x, allowed(el));
          check(`${who} y`, el.at.y, to.at.y, allowed(el));
        } else if (el.kind === "furniture" && el._placement === "against-wall") {
          // Along its wall its middle scales; across it, it keeps its distance: one of the two must scale.
          const [cx, cy] = [el.at.x + el.size.w / 2, el.at.y + el.size.h / 2];
          const [dx, dy] = [to.at.x + to.size.w / 2 - cx * k, to.at.y + to.size.h / 2 - cy * k];
          if (Math.min(Math.abs(dx), Math.abs(dy)) > allowed(el) + 1e-6) bad.push(`${who}: middle off by ${dx}, ${dy}`);
        } else if (el.kind === "wall") {
          el.points.forEach((p: Loose, j: number) => {
            check(`${who} point ${j} x`, p.x, to.points[j].x, half);
            check(`${who} point ${j} y`, p.y, to.points[j].y, half);
          });
        } else if (el.kind === "dim") {
          const tol = half + (Math.abs(1 - k) * thickest) / 2;
          for (const end of ["from", "to"]) {
            check(`${who} ${end} x`, el[end].x, to[end].x, tol);
            check(`${who} ${end} y`, el[end].y, to[end].y, tol);
          }
        }
      });
    (ir.axes ?? []).forEach((axis: Loose, i: number) => {
      check(`axis ${axis.label}`, axis.pos, now[n].axes[i].pos, half);
    });
  });
  return bad;
};

describe("arch transform --scale: a count is never taken for a length", () => {
  it("refuses a bare number times a name when nothing says which is the length", async () => {
    const { status, out } = await run(
      plan("  let BAYS = 5\n  room id=a at (0,0) size (1200 * BAYS) x 6000"),
      "--scale",
      "0.9",
    );
    expect([status, out.reason, out.wrote]).toEqual([2, "ambiguous-product", false]);
    expect(out.line).toBe(4);
  });

  it("scales the number when the name is known to be a count, and the name when it is known to be a length", () => {
    const counted = scaleSource(
      plan(
        "  let BAYS = 5\n  for i in 0..BAYS {\n    room at (i * 1200, 0) size 1200x6000\n  }\n  room at (0, 7000) size (1200 * BAYS) x 6000",
      ),
      "0.5",
    );
    expect(counted.ok && counted.source).toContain("let BAYS = 5\n");
    expect(counted.ok && counted.source).toContain("size (600 * BAYS) x 3000");
    const length = scaleSource(plan("  let W = 3000\n  room at (W, 0) size (2 * W) x 6000"), "0.5");
    expect(length.ok && length.source).toContain("let W = 1500\n  room at (W, 0) size (2 * W) x 3000");
  });
});

describe("arch transform --scale: rooms that met still meet", () => {
  const meet = (source: string): void => {
    const a = [...rooms(source).values()];
    for (let i = 1; i < a.length; i++) expect(a[i]!.x).toBe(a[i - 1]!.x + a[i - 1]!.w);
  };
  for (const [name, body] of [
    [
      "three rooms in a row by coordinates",
      "  room id=a at (0,0) size 1500x3000\n  room id=b at (1500,0) size 1500x3000\n  room id=c at (3000,0) size 1500x3000",
    ],
    [
      "a size written with spaces",
      "  room id=a at (0,0) size 1500 x 3000\n  room id=b at (1500,0) size 1500 x 3000\n  room id=c at (3000,0) size 1500 x 3000",
    ],
    [
      "a chain of right-of",
      "  room id=a at (0,0) size 1500x3000\n  room id=b right-of a size 1500x3000\n  room id=c right-of b size 1500 x 3000",
    ],
  ] as const)
    it(`${name}, on a 100 mm grid at 0.9`, async () => {
      const source = plan(body, "  grid 100\n");
      const { status, out } = await run(source, "--scale", "0.9");
      expect([name, status, out.reason]).toEqual([name, 0, undefined]);
      meet(out.source);
      expect(worstEdge(source, out.source, 0.9)).toBeLessThanOrEqual(50);
      expect(out.geometry.max_error_mm).toBeLessThanOrEqual(50);
      expect(out.geometry.tolerance_mm).toBe(50);
    });

  it("refuses one rounded `let` that every room of a row is sized by, naming the room and the distance", async () => {
    const source = plan(
      "  let M = 600\n  room id=a at (0,0) size M x M\n  room id=b right-of a size M x M\n  room id=c right-of b size M x M",
      "  grid 100\n",
    );
    const { status, out } = await run(source, "--scale", "0.9");
    expect([status, out.reason, out.wrote]).toEqual([2, "not-uniform", false]);
    expect(out.error).toMatch(/room "[bc]"/);
    expect(out.error).toMatch(/\d+ mm/);
  });

  it("lays out a strip's rooms by where each one ends", async () => {
    const source = plan(
      "  strip right at (0,0) gap 0 height 4000 {\n    room id=a size 1500\n    room id=b size 1500\n    room id=c size 1500\n  }",
      "  grid 100\n",
    );
    const { status, out } = await run(source, "--scale", "0.9");
    expect([status, out.reason]).toEqual([0, undefined]);
    meet(out.source);
    expect(worstEdge(source, out.source, 0.9)).toBeLessThanOrEqual(50);
  });
});

describe("arch transform --scale: names are read in their own scope", () => {
  it("keeps a number passed for one component's parameter apart from a length passed for another's of the same name", async () => {
    const source = plan(
      '  component unit(n) {\n    room id=r at (0,0) size 3000x3000 label "Unit {n}"\n  }\n  component bay(n) {\n    room id=r at (0,0) size n x 2000\n  }\n  place unit(7) as u at (0,0)\n  place bay(3000) as b at (5000,0)',
    );
    const { status, out } = await run(source, "--scale", "0.5");
    expect([status, out.reason]).toEqual([0, undefined]);
    expect(out.source).toContain("place unit(7) as u at (0,0)\n  place bay(1500) as b at (2500,0)");
  });

  it("reads the `x` of a size and the `x`/`y` of axes as words, never as names", () => {
    const r = scaleSource(
      plan(
        "  let x = 2\n  let y = 3\n  let A = 3000\n  let B = 2000\n  for i in 0..x {\n    room at (i * 4000, 0) size A x B\n  }\n  for j in 0..y {\n    column at (j * 4000, 5000) size 300x300\n  }\n  axes {\n    x at 0\n    y at 4000\n  }",
      ),
      "0.5",
    );
    if (!r.ok) throw new Error(`${r.reason}: ${r.error}`);
    expect(r.source).toContain("let x = 2\n  let y = 3\n  let A = 1500\n  let B = 1000\n");
    expect(r.source).toContain("x at 0\n    y at 2000\n");
  });
});

describe("arch transform --scale: stairs and the openings over them", () => {
  const examples = join(__dirname, "..", "examples");
  it("moves a stair of flights as one piece, by where its first piece goes", async () => {
    const { status, out } = await run(readFileSync(join(examples, "turning-stair.arch"), "utf8"), "--scale", "2");
    expect([status, out.reason]).toEqual([0, undefined]);
    // The pieces keep their sizes and their places in the stair, and the void over them goes with them.
    expect(out.source).toContain(
      "flight at (5260,2200) size 1000x1540\n      landing at (5260,1200) size 1000x1000\n      flight at (3730,1200) size 1530x1000",
    );
    expect(out.source).toContain(
      "void id=well polygon (3730,1200) (6260,1200) (6260,3740) (5260,3740) (5260,2200) (3730,2200)",
    );
  });

  it("moves a stair's pieces by one step when the plan shrinks, and rounds its first corner alone", () => {
    const r = scaleSource(
      plan(
        "  room id=hall at (0,0) size 8000x8000\n  stair id=s dir up width 1000 {\n    flight at (2630,1100) size 1000x1540\n    landing at (2630,100) size 1000x1000\n    flight at (1100,100) size 1530x1000\n  }",
        "  grid 10\n",
      ),
      "0.9",
    );
    if (!r.ok) throw new Error(`${r.reason}: ${r.error}`);
    // 2630 × 0.9 = 2367 → 2370 on the grid, a step of -260; 1100 × 0.9 = 990, a step of -110.
    expect(r.source).toContain(
      "flight at (2370,990) size 1000x1540\n    landing at (2370,-10) size 1000x1000\n    flight at (840,-10) size 1530x1000",
    );
  });

  it("refuses a stair's piece placed by an expression", () => {
    const r = scaleSource(
      plan(
        "  let X = 1000\n  stair id=s dir up width 1000 {\n    flight at (X,1100) size 1000x1540\n    landing at (X,100) size 1000x1000\n  }",
      ),
      "0.5",
    );
    expect(r.ok ? "ok" : [r.reason, r.line]).toEqual(["unsupported", 5]);
  });

  it("leaves the void over a stair at the stair's size", async () => {
    const { status, out } = await run(readFileSync(join(examples, "two-storey.arch"), "utf8"), "--scale", "2");
    expect([status, out.reason]).toEqual([0, undefined]);
    expect(out.source).toContain("stair id=stair at (200,2000) size 900x3250 dir down");
    expect(out.source).toContain("void id=gallery at (200,2000) size 900x3250");
  });

  it("refuses a void over a stair that is not the stair's size, by name", async () => {
    const source = plan(
      "  room id=hall at (0,0) size 6000x6000\n  stair id=s at (1000,1000) size 1000x3000 dir down\n  void id=well at (1000,1000) size 2000x3000",
    );
    const { status, out } = await run(source, "--scale", "0.5");
    expect([status, out.reason, out.wrote]).toEqual([2, "stair-void", false]);
    expect(out.error).toContain('"well"');
    expect(out.error).toContain('"s"');
  });
});

describe("arch transform --scale: the text around the numbers", () => {
  const body =
    '  # 客厅在西侧\n  room id=a at (0,0) size 3000x4000 label "客厅 3000 宽"\n  room id=b right-of a size 2000 x 4000 label "卧室"';
  it("keeps CRLF line ends, a byte order mark and Chinese text, and counts columns as the lexer does", async () => {
    for (const [name, source] of [
      ["crlf", plan(body).replaceAll("\n", "\r\n")],
      ["bom", `\uFEFF${plan(body)}`],
    ] as const) {
      const { status, out } = await run(source, "--scale", "0.5");
      expect([name, status, out.reason]).toEqual([name, 0, undefined]);
      const mask = (text: string): string => text.replaceAll(/\d+(?:\.\d+)?/g, "#");
      expect([name, mask(out.source)]).toEqual([name, mask(source)]);
      expect(out.source).toContain('size 1500x2000 label "客厅 3000 宽"');
      expect(out.changes[0]).toEqual({ line: 4, col: 27, from: "3000", to: "1500" });
    }
  });

  it("lists the texts that hold a number, which it never rewrites", async () => {
    const { out } = await run(plan(body), "--scale", "0.5");
    expect(out.texts).toEqual([{ line: 4, col: 43, text: '"客厅 3000 宽"' }]);
  });

  it("reads `.5` and `.5m` as metric", () => {
    const r = scaleSource(plan("  room at (0,0) size 4m x .5m\n  room at (0, 1000) size 1000 x .5"), "0.5");
    if (!r.ok) throw new Error(`${r.reason}: ${r.error}`);
    expect(r.source).toContain("size 2m x 0.25m");
    expect(r.source).toContain("at (0, 500) size 500 x 0.3");
  });
});

describe("arch transform --scale: off-grid coordinates", () => {
  const column = (x: string, y: string) => plan(`  grid 100 column id=c at (${x},${y}) size 200x200`);

  it("uses millimetres and the sign of each literal independently", () => {
    for (const x of ["140", "140mm", "14cm", "0.14m", "-140", "-0.14m"]) {
      const before = column(x, "-100mm");
      const draft = scaleSource(before, "2");
      expect(draft.ok, x).toBe(true);
      if (!draft.ok) throw new Error(draft.error);
      expect(compareScaled(before, draft.source, 2), x).toMatchObject({
        ok: true,
        max_error_mm: 100,
        tolerance_mm: 50,
        off_grid_tolerance_mm: 150,
      });
    }
    // The other coordinate is on the grid. Deliberately move it one full grid step too far.
    expect(compareScaled(column("140mm", "-100"), column("280", "-300"), 2)).toMatchObject({
      ok: false,
      reason: "not-uniform",
      error: expect.stringContaining("at y = -300"),
    });
    expect(compareScaled(column("100", "-140"), column("300", "-280"), 2)).toMatchObject({
      ok: false,
      reason: "not-uniform",
      error: expect.stringContaining("at x = 300"),
    });
  });

  it("never mistakes part of an expression for the coordinate beside a literal", () => {
    const before = column("min(140,100)", "-14cm");
    expect(compareScaled(before, column("200", "-280"), 2)).toMatchObject({ ok: true, max_error_mm: 100 });
    expect(compareScaled(before, column("300", "-280"), 2)).toMatchObject({ ok: false, reason: "not-uniform" });
    expect(compareScaled(column("140mm", "140 - 40"), column("280", "200"), 2)).toMatchObject({ ok: true });
  });

  it("uses each evaluated distance along a wall before grid snapping", async () => {
    for (const end of [1, 2]) {
      const src = plan(
        `  grid 100 wall id=w exterior thickness 200 { (0,0) (4000,0) } for i in 0..${end} { window on w at 1140 + i * 1000 width 800 }`,
      );
      const { status, out } = await run(src, "--scale", "2");
      expect(status, out.error).toBe(0);
      expect(out.geometry).toMatchObject({ max_error_mm: 100, off_grid_tolerance_mm: 150 });
      const windows = resolvePlan(out.source).ir!.elements.filter((e) => e.kind === "window");
      expect(windows.map((w) => w.at.x)).toEqual([2300, 4300].slice(0, end));
    }
  });

  it("keeps separate allowances for two instances of the same window statement", () => {
    const pair = (length: number, x: number, step: number) =>
      plan(
        `  grid 100 wall id=w exterior thickness 200 { (0,0) (${length},0) } for i in 0..2 { window on w at ${x} + i * ${step} width 800 }`,
      );
    const before = pair(4000, 1140, 1060);
    // Only the first value (1140) is off grid. The second is exactly 2200.
    expect(compareScaled(before, pair(8000, 2280, 2120), 2)).toMatchObject({ ok: true, max_error_mm: 100 });
    expect(compareScaled(before, pair(8000, 2280, 2220), 2)).toMatchObject({
      ok: false,
      reason: "not-uniform",
      error: expect.stringContaining("at x = 4500"),
    });
  });

  it("gives no extra allowance when the whole sum lands on the grid", () => {
    const at = (length: number, position: string) =>
      plan(`  grid 100 wall id=w exterior thickness 200 { (0,0) (${length},0) } window on w at ${position} width 800`);
    expect(compareScaled(at(4000, "1140 + 60"), at(8000, "2500"), 2)).toMatchObject({
      ok: false,
      reason: "not-uniform",
      error: expect.stringContaining("at x = 2500"),
    });
    expect(compareScaled(at(4000, "1100 + 40"), at(8000, "2280"), 2)).toMatchObject({ ok: true, max_error_mm: 100 });
  });

  it("checks where a percentage lands on its wall, not the digits before the percent sign", () => {
    const onWall = (length: number, at: string) =>
      plan(`  grid 100 wall id=w exterior thickness 200 { (0,0) (${length},0) } window id=d on w at ${at} width 800`);
    // 28% of 4100 is 1148. The two snapped positions are 1100 and 2300.
    expect(compareScaled(onWall(4100, "28%"), onWall(8200, "28%"), 2)).toMatchObject({ ok: true, max_error_mm: 100 });
    // 25% of 4000 is exactly 1000. A move to 2100 instead of 2000 is a real error.
    expect(compareScaled(onWall(4000, "25%"), onWall(8000, "26.25%"), 2)).toMatchObject({
      ok: false,
      reason: "not-uniform",
      error: expect.stringContaining("at x = 2100"),
    });
    expect(compareScaled(onWall(4000, "1140mm from end"), onWall(8000, "2280mm from end"), 2)).toMatchObject({
      ok: true,
      max_error_mm: 100,
    });
  });

  it.each(["door", "window", "opening"])("accepts both point and distance placements of a %s", async (kind) => {
    for (const at of ["at (1140,0)", "at (1.14m,0)", "on w at 114cm"]) {
      const body = `  grid 100 wall id=w exterior thickness 200 { (0,0) (4000,0) } ${kind} id=d ${at} width 800`;
      const { status, out } = await run(plan(body), "--scale", "2");
      expect(status, at).toBe(0);
      expect(out.geometry).toMatchObject({ max_error_mm: 100, off_grid_tolerance_mm: 150 });
      expect(out.source).toContain(
        at === "on w at 114cm" ? "on w at 228cm" : at.includes("m") ? "(2.28m,0)" : "(2280,0)",
      );
    }
  });
});

describe("arch transform --scale: the factor", () => {
  for (const bad of ["1e1", "0x2", "+2", "1.", "0.9mm"])
    it(`refuses --scale ${bad}`, async () => {
      const { status } = await run(plan("  room at (0,0) size 3000x3000"), "--scale", bad);
      expect(status).toBe(3);
    });

  it("says how long a factor may be", async () => {
    writeFileSync(file, plan("  room at (0,0) size 3000x3000"));
    const r = await runArch(["transform", file, "--dry-run", "--scale", "0.9000000000001"]);
    expect(r.status).toBe(3);
    expect(r.stderr).toMatch(/at most \d+ digits/);
  });

  it("reads the factor as written", async () => {
    const { status, out } = await run(plan("  room at (0,0) size 3000x3000"), "--scale", "0.50");
    expect([status, out.scale]).toEqual([0, "0.50"]);
  });
});

describe("arch transform --scale: what the second review found written wrongly", () => {
  const hall = "  room id=a at (0,0) size 9000x4000\n  wall id=s exterior thickness 200 { (0,0) (9000,0) }";

  it("refuses openings on a wall whose rounded stride carries them off their places", async () => {
    const { status, out } = await run(
      plan(`${hall}\n  for i in 0..5 {\n    window on s at i * 1500 + 1000 width 900\n  }`, "  grid 100\n"),
      "--scale",
      "0.9",
    );
    expect([status, out.reason, out.wrote]).toEqual([2, "not-uniform", false]);
    expect(out.error).toMatch(/window "window_\d"/);
  });

  it("refuses furniture against a wall whose rounded stride carries it off its place", async () => {
    const { status, out } = await run(
      plan(
        `${hall}\n  for i in 0..5 {\n    furniture desk against wall s offset i * 1500 + 1000 size 1200x600 in a\n  }`,
        "  grid 100\n",
      ),
      "--scale",
      "0.9",
    );
    expect([status, out.reason, out.wrote]).toEqual([2, "not-uniform", false]);
    expect(out.error).toMatch(/furniture "desk_\d"/);
  });

  for (const name of ["offset", "gap", "side", "length", "radius", "width"])
    it(`scales a \`let\` named \`${name}\`, read right after a clause word that takes a value`, async () => {
      const source = plan(`  let ${name} = 1500\n${hall}\n  door id=d on s at ${name} from start width 900`);
      const { status, out } = await run(source, "--scale", "2");
      expect([name, status, out.reason]).toEqual([name, 0, undefined]);
      expect(out.source).toContain(`let ${name} = 3000\n`);
      expect(out.source).toContain(`at ${name} from start width 900`);
    });

  it("keeps a storey's own `let` apart from another storey's of the same name", async () => {
    const source = plan(
      '  level 1 "G" {\n    let n = 7\n    room id=a at (0,0) size 4000x3000 label "Unit {n}"\n  }\n  level 2 "F" {\n    let n = 3000\n    room id=b at (0,0) size n x 3000\n  }',
    );
    const { status, out } = await run(source, "--scale", "2");
    expect([status, out.reason]).toEqual([0, undefined]);
    expect(out.source).toContain('let n = 7\n    room id=a at (0,0) size 8000x6000 label "Unit {n}"');
    expect(out.source).toContain("let n = 6000\n    room id=b at (0,0) size n x 6000");
  });

  it("keeps a loop's and a branch's own `let` apart from the plan's", () => {
    const r = scaleSource(
      plan(
        '  let n = 7\n  room id=a at (0,0) size 4000x3000 label "Unit {n}"\n  for i in 0..2 {\n    let n = 3000\n    room at (i * 5000, 4000) size n x 3000\n  }\n  if true {\n    let n = 2000\n    room at (0, 8000) size n x 3000\n  }',
      ),
      "2",
    );
    if (!r.ok) throw new Error(`${r.reason}: ${r.error}`);
    expect(r.source).toContain("let n = 7\n");
    expect(r.source).toContain("let n = 6000\n    room at (i * 10000, 8000) size n x 6000");
    expect(r.source).toContain("let n = 4000\n    room at (0, 16000) size n x 6000");
  });

  it("refuses a result whose label would read differently", async () => {
    const { status, out } = await run(
      plan('  let W = 3000\n  room id=a at (0,0) size W x 3000 label "{W} wide"'),
      "--scale",
      "2",
    );
    expect([status, out.reason, out.wrote]).toEqual([2, "fixed-changed", false]);
    expect(out.error).toContain('room "a"');
    expect(out.error).toContain("label");
  });

  it("keeps a room's walls and its door on the room, smaller and larger", async () => {
    const source = plan(
      "  room id=a at (0,0) size 4000x3000\n  wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }\n  door id=d at (2000,0) width 900 wall w",
      "  grid 50\n",
    );
    for (const [k, w, h] of [
      ["0.5", 2000, 1500],
      ["2", 8000, 6000],
    ] as const) {
      const { status, out } = await run(source, "--scale", k);
      expect([k, status, out.reason]).toEqual([k, 0, undefined]);
      const ir = resolvePlan(out.source).ir!;
      const room = ir.elements.find((el) => el.kind === "room")!;
      const wall = ir.walls.find((el) => el.id === "w")!;
      const door = ir.elements.find((el) => el.kind === "door")!;
      expect([k, room.kind === "room" && [room.at, room.size]]).toEqual([
        k,
        [
          { x: 0, y: 0 },
          { w, h },
        ],
      ]);
      // The wall still runs along the room's four edges, and the door is still in the middle of the top one.
      expect([k, wall.points]).toEqual([
        k,
        [
          { x: 0, y: 0 },
          { x: w, y: 0 },
          { x: w, y: h },
          { x: 0, y: h },
        ],
      ]);
      expect([k, door.kind === "door" && [door.at, door.width]]).toEqual([k, [{ x: w / 2, y: 0 }, 900]]);
    }
  });

  it("refuses axes and a dimension that a rounded `let` carries off the building", async () => {
    const body = "  let M = 1500\n  room id=a at (0,0) size 6000x4000\n";
    for (const [what, line] of [
      ["axis", "  axes { x at 0, M, M * 2, M * 3, M * 4 }"],
      ["dim", "  room id=b at (0,5000) size M x 3000\n  dim (0,0)->(M * 4,0)"],
    ] as const) {
      const { status, out } = await run(plan(body + line, "  grid 100\n"), "--scale", "0.9");
      expect([what, status, out.reason, out.wrote]).toEqual([what, 2, "not-uniform", false]);
      expect(out.error).toContain(what);
      expect(out.error).toMatch(what === "axis" ? /100 mm from 2700 mm/ : /200 mm from 5400 mm/);
    }
  });

  it("compares a round room by its four extreme points", async () => {
    const source = plan("  room id=a circle at (3000,3000) radius 2000\n  room id=b at (6000,0) size 3000x3000");
    const { status, out } = await run(source, "--scale", "2");
    expect([status, out.reason]).toEqual([0, undefined]);
    expect(out.source).toContain("circle at (6000,6000) radius 4000");
    // On a 500 mm grid the centre lands on 2500 and the radius on 2000: its near side is 400 mm from 900.
    const coarse = await run(plan("  room id=a circle at (3000,3000) radius 2000", "  grid 500\n"), "--scale", "0.9");
    expect([coarse.status, coarse.out.reason]).toEqual([2, "not-uniform"]);
  });

  it("reads a name a `keep` reads as a value that stays", async () => {
    const guarded = plan(
      "  let CLEAR = 1200\n  room id=hall at (0,0) size CLEAR x 5000 uses hall\n  keep min clear hall CLEAR",
    );
    const { status, out } = await run(guarded, "--scale", "0.9");
    expect([status, out.reason, out.wrote]).toEqual([2, "mixed-use", false]);
    const alone = scaleSource(
      plan("  let CLEAR = 1200\n  room id=hall at (0,0) size 2000x5000 uses hall\n  keep min clear hall CLEAR"),
      "0.9",
    );
    expect(alone.ok && alone.source).toContain("let CLEAR = 1200\n");
    expect(alone.ok && alone.lets.fixed).toEqual(["CLEAR"]);
  });

  it("lists the rewritten numbers nothing compared: a component never placed, a branch never taken", async () => {
    const source = plan(
      "  component unit(w) {\n    room id=r at (0,0) size w x 3000\n    wall id=p partition thickness 100 { (0,0) (1000,0) }\n  }\n  room id=a at (0,0) size 4000x3000\n  if false {\n    room id=z at (9000,0) size 2000x2000\n  }",
    );
    const { status, out } = await run(source, "--scale", "2");
    expect([status, out.reason]).toEqual([0, undefined]);
    expect(out.unchecked.map((c: { line: number; from: string }) => `${c.line}:${c.from}`)).toEqual([
      "4:3000",
      "5:1000",
      "9:9000",
      "9:2000",
      "9:2000",
    ]);
  });

  it("finds the stair under a void on the storey below, not two storeys down", async () => {
    const source = plan(
      '  level 1 "A" {\n    room id=a at (0,0) size 8000x6000\n    stair id=s1 at (1000,1000) size 1000x3000 dir up\n  }\n  level 2 "B" {\n    room id=b at (0,0) size 8000x6000\n    stair id=s2 at (3000,1000) size 1000x3000 dir up\n    void id=v1 at (1000,1000) size 1000x3000\n  }\n  level 3 "C" {\n    room id=c at (0,0) size 8000x6000\n    void id=v2 at (3000,1000) size 1000x3000\n    void id=v3 at (500,500) size 2000x4000\n  }',
    );
    const { status, out } = await run(source, "--scale", "2");
    expect([status, out.reason]).toEqual([0, undefined]);
    expect(out.source).toContain("void id=v1 at (2000,2000) size 1000x3000");
    expect(out.source).toContain("void id=v2 at (6000,2000) size 1000x3000");
    // Over the stair two storeys down there is floor in between: this void is an opening like any other.
    expect(out.source).toContain("void id=v3 at (1000,1000) size 4000x8000");
  });

  it("says what it allowed and what it did not compare", async () => {
    const { out } = await run(
      plan(`${hall}\n  furniture bed in a anchor top-right flush`, "  grid 100\n"),
      "--scale",
      "2",
    );
    expect(out.geometry.tolerance_mm).toBe(50);
    expect(out.geometry.not_compared.map((n: { what: string }) => n.what)).toContain(
      "furniture placed in a room by an anchor",
    );
    for (const n of out.geometry.not_compared) expect(n.why.length).toBeGreaterThan(10);
  });
});

describe("arch transform --scale: two rooms of one depth that come to share a strip (RM9.964 F3)", () => {
  const ring = (x0: number, y0: number, x1: number, y1: number, rev: boolean, extra: boolean): string => {
    const points = [[x0, y0], ...(extra ? [[x0 + 1000, y0]] : []), [x1, y0], [x1, y1], [x0, y1]];
    return `polygon ${(rev ? points.reverse() : points).map(([x, y]) => `(${x},${y})`).join(" ")}`;
  };
  /** A ends at 6001 and B starts at `b`; `flip` swaps the axes. */
  const pair = (b: number, flip: boolean, poly?: { rev: boolean; extra: boolean }): string => {
    const box = (x: number, w: number, r: string): string => {
      const [at, size] = flip ? [`(0,${x})`, `6000x${w}`] : [`(${x},0)`, `${w}x6000`];
      const end = Math.round((x + w) * 10) / 10;
      if (!poly) return `  room id=${r} at ${at} size ${size}`;
      return `  room id=${r} ${flip ? ring(0, x, 6000, end, poly.rev, poly.extra) : ring(x, 0, end, 6000, poly.rev, poly.extra)}`;
    };
    return plan(`${box(0, 6001, "a")}\n${box(b, 6000, "b")}`);
  };

  it("is refused, whichever way the rooms lie and their outlines are written", async () => {
    for (const flip of [false, true])
      for (const poly of [
        undefined,
        { rev: false, extra: false },
        { rev: true, extra: false },
        { rev: false, extra: true },
      ]) {
        const { status, out } = await run(pair(6001.1, flip, poly), "--scale", "0.5");
        expect([flip, poly, status, out.ok, out.reason]).toEqual([flip, poly, 2, false, "new-overlap"]);
        expect(out.error).toContain('room "a" and room "b" did not overlap and would');
      }
  });

  it("is not seen where the rooms only meet, or stay apart", async () => {
    for (const flip of [false, true]) {
      expect((await run(pair(6001, flip), "--scale", "2")).out.ok).toBe(true);
      expect((await run(pair(6001, flip), "--scale", "0.5")).out.ok).toBe(true);
      expect((await run(pair(6003.1, flip), "--scale", "0.5")).out.ok).toBe(true);
    }
  });

  it("is no reason to refuse rooms that shared the strip before", async () => {
    expect((await run(pair(5000, false), "--scale", "0.5")).out.ok).toBe(true);
  });
});

describe("arch transform --scale: what stands off what scales (RM9.964 F4)", () => {
  const walled = (dim: string, thickness = 200): string =>
    plan(`  wall exterior thickness ${thickness} { (0,0) (4000,0) (4000,3000) (0,3000) close }\n  ${dim}`);
  const faces = "dim faces (0,0)->(4000,0) offset 300";

  it("reports how far the ends of `dim faces` are off, in JSON and on stderr", async () => {
    for (const [thickness, k] of [
      [200, 2],
      [300, 2],
      [200, 0.5],
    ] as const) {
      // The face is half a thickness out on both sides of the scaling, so it is off by that times |1 - k|.
      const off = (thickness / 2) * Math.abs(1 - k);
      const source = walled(faces, thickness);
      const { out } = await run(source, "--scale", String(k));
      expect(out.geometry).toMatchObject({
        max_error_mm: 0,
        tolerance_mm: 0.5,
        wider: [
          { what: "a dimension placed by what it measures", count: 1, max_error_mm: off, tolerance_mm: off + 0.5 },
        ],
      });
      const r = await runArch(["transform", file, "--dry-run", "--scale", String(k)]);
      expect(r.stderr).toContain("every coordinate but those below within 0 mm");
      expect(r.stderr).toContain(`farther off: a dimension placed by what it measures (1), up to ${off} mm`);
    }
  });

  it("allows `dim clear` the same: it ends on the inner faces", async () => {
    const { status, out } = await run(walled(faces.replace("faces", "clear")), "--scale", "2");
    expect([status, out.reason]).toEqual([0, undefined]);
    expect(out.geometry.wider).toMatchObject([{ count: 1, max_error_mm: 100, tolerance_mm: 100.5 }]);
  });

  it("gives one verdict whatever stands between `dim` and `faces`", async () => {
    const [bare, noted] = [walled(faces), walled(faces.replace(" faces", " # face note\n  faces"))];
    const [a, b] = [await run(bare, "--scale", "2"), await run(noted, "--scale", "2")];
    expect([b.status, b.out.reason]).toEqual([0, undefined]);
    expect(b.out.geometry).toEqual(a.out.geometry);
  });

  it("says nothing of it where every coordinate is within the tolerance", async () => {
    const { out } = await run(walled("dim (0,0)->(4000,0) offset 300"), "--scale", "2");
    expect(out.geometry.wider).toEqual([]);
    const r = await runArch(["transform", file, "--dry-run", "--scale", "2"]);
    expect(r.stderr).toContain("every coordinate within 0 mm");
  });
});

describe("arch transform --scale: what is compiled is not listed as uncompiled (RM9.964 F8)", () => {
  const cell = "  component cell(x) { room at (x,0) size 2000x2000 }\n";
  const unchecked = async (body: string): Promise<string[]> => {
    const { status, out } = await run(plan(cell + body), "--scale", "2");
    expect([body, status, out.reason]).toEqual([body, 0, undefined]);
    return out.unchecked.map((c: { from: string }) => c.from);
  };

  it("leaves out the arguments of a component called in a branch, a loop or another component that runs", async () => {
    for (const body of [
      "  if true { cell(500) }",
      "  if true { place cell(500) as u at (100,0) }",
      "  for i in 0..1 { cell(500 + i * 3000) }",
      "  component two(y) { cell(y) cell(y + 4000) }\n  if true { two(500) }",
      '  level 1 "A" { if true { cell(500) } }\n  level 2 "B" { cell(700) }',
    ])
      expect(await unchecked(body), body).toEqual([]);
  });

  it("still lists them where the branch is not taken or the loop never turns", async () => {
    expect(await unchecked("  if false { cell(500) } else { cell(700) }")).toEqual(["500"]);
    expect(await unchecked("  cell(0)\n  for i in [] { cell(900) }")).toEqual(["900"]);
    expect(await unchecked("  component two(y) { cell(y + 4000) }\n  cell(300)\n  if false { two(500) }")).toEqual([
      "4000",
      "500",
    ]);
  });
});

describe("arch transform --scale: the comparison refuses what it does not know", () => {
  it("has a row for every kind of element the compiler resolves", () => {
    const kinds = [...BUILTIN_REGISTRY.byKind.keys()].sort();
    expect(kinds.length).toBeGreaterThan(15);
    expect(kinds.filter((kind) => !COMPARED_KINDS.includes(kind))).toEqual([]);
  });

  it("names in the command's help everything it does not compare", () => {
    const help = buildManifest("0").commands.find((c) => c.name === "transform")!.output!;
    for (const { what } of [...NOT_COMPARED, ...Object.values(WIDER)]) expect(help).toContain(what);
  });

  it("refuses a field it has no rule for, by name", () => {
    const a = plan("  room id=a at (0,0) size 4000x3000");
    const b = plan("  room id=a at (0,0) size 8000x6000");
    expect(compareScaled(a, b, 2, { extraField: ["room", "mystery", 7] })).toMatchObject({
      ok: false,
      reason: "unregistered",
    });
    expect(compareScaled(a, b, 2)).toMatchObject({ ok: true });
  });
});

describe("arch transform --scale over the examples, through the whole command", () => {
  const dirOf = join(__dirname, "..", "examples");
  const files = readdirSync(dirOf)
    .filter((f) => f.endsWith(".arch"))
    .sort();

  for (const k of ["0.9", "2"] as const)
    it(`× ${k}: every accepted example compiles and every storey's rooms are the old ones times ${k}`, {
      timeout: 120_000,
    }, async () => {
      const refused: Record<string, string> = {};
      let accepted = 0;
      for (const f of files) {
        await yieldToEventLoop();
        const path = join(dirOf, f);
        const source = readFileSync(path, "utf8");
        const r = await runArch(["transform", path, "--dry-run", "--json", "--scale", k]);
        const out = JSON.parse(r.stdout);
        if (r.status !== 0) {
          expect([f, r.status, out.wrote]).toEqual([f, 2, false]);
          refused[f] = out.reason;
          continue;
        }
        accepted++;
        expect([f, resolvePlan(out.source).diagnostics.filter((d) => d.severity === "error")]).toEqual([f, []]);
        const tolerance = out.geometry.tolerance_mm;
        expect([f, worstEdge(source, out.source, Number(k)) <= tolerance + 1e-6]).toEqual([f, true]);
        expect([f, outOfPlace(source, out.source, Number(k))]).toEqual([f, []]);
        expect([f, out.geometry.max_error_mm <= out.geometry.off_grid_tolerance_mm]).toEqual([f, true]);
        expect(readFileSync(path, "utf8")).toBe(source);
      }
      expect({ accepted, refused }).toEqual(EXPECTED[k]);
    });
});

/**
 * What the examples do at each factor: how many scale, and why each of the others is refused.
 * `not-uniform` at 0.9 is a rounded number (a stride, a `let`, an offset along a wall) that carries
 * something more than half the grid from its place; `compile-error` is a door or a stair of a size that
 * stays no longer fitting; `fixed-changed` is a text that prints a length, or an arc whose angles moved.
 */
const EXPECTED: Record<"0.9" | "2", { accepted: number; refused: Record<string, string> }> = {
  "0.9": {
    accepted: 15,
    refused: {
      "classroom-block.arch": "not-uniform",
      "clinic.arch": "not-uniform",
      "corner-cafe.arch": "not-uniform",
      "courtyard-house.arch": "not-uniform",
      "furnished-flat.arch": "not-uniform",
      "garden-house.arch": "not-uniform",
      "hillside-villa.arch": "not-uniform",
      "museum.arch": "not-uniform",
      "practice-office.arch": "not-uniform",
      "terrace-row.arch": "not-uniform",
      "townhouse.arch": "not-uniform",
      "transit-hall.arch": "not-uniform",
      "two-storey.arch": "not-uniform",
      "library.arch": "fixed-changed",
      "parametric.arch": "fixed-changed",
      "courtyard-family.arch": "compile-error",
      "relational.arch": "compile-error",
      "remodel.arch": "compile-error",
      "turning-stair.arch": "compile-error",
      "two-bed.arch": "compile-error",
      "imports.arch": "imports",
      "museum-wings.arch": "imports",
      // `inset` (a size that stays) is written with a room's edge (a coordinate).
      "laneway-house.arch": "mixed-use",
    },
  },
  "2": {
    accepted: 26,
    refused: {
      // A dimension written half a wall's thickness off an edge: the thickness stays, so its end is not the old one times 2.
      "clinic.arch": "not-uniform",
      "parametric.arch": "not-uniform",
      "tiny-house.arch": "not-uniform",
      // Furniture of a component, placed by an edge or in a mirrored copy; an opening as long as its wall.
      "hillside-villa.arch": "not-uniform",
      "relational.arch": "not-uniform",
      "terrace-row.arch": "not-uniform",
      "courtyard-family.arch": "compile-error",
      "courtyard-house.arch": "compile-error",
      "materials.arch": "compile-error",
      "imports.arch": "imports",
      "museum-wings.arch": "imports",
      "laneway-house.arch": "mixed-use",
    },
  },
};
