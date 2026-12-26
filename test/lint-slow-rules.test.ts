/**
 * What `wall-end-short`, `floor-unassigned` and `annotation-overlap` spend on a crowded storey (card
 * RM9.153): each one's work is counted before it is made and grows with what stands near, and what each
 * reports is what a scan of the whole storey reported.
 */
import { resolvePlan } from "../src/resolve-full.js";
import { describe, expect, it } from "vitest";
import type { Point } from "../src/ast.js";
import { boxesMeet, roomRegion } from "../src/analyze/net-area.js";
import { wallFaces } from "../src/analyze/wall-faces.js";
import { faceCover } from "../src/analyze/face-cover.js";
import { drawnEnds, endsOfWall, inDrawnWall } from "../src/analyze/open-shell.js";
import { pointInRoomBox, type RoomBox } from "../src/analyze.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { distPointToWallSegment } from "../src/geometry.js";
import { arcExtremes } from "../src/geometry/arc.js";
import { roomExtent } from "../src/geometry/room-ring.js";
import { RING_READS_PER_STEP } from "../src/geometry/polygon.js";
import { lintWithCoverage } from "../src/index.js";
import { wallEndsOf } from "../src/ir/side-tables.js";
import { buildLintContext, type LintContext } from "../src/lint/context.js";
import { mm } from "../src/lint/measure.js";
import { MAX_LINT_PLAN_STEPS } from "../src/lint/plan-steps.js";
import { pairAllowance } from "../src/lint/storey-allowance.js";
import { payReads } from "../src/lint/storey-steps.js";
import { annotationOverlap, labelTexts, roomFinder } from "../src/lint/rules/annotations.js";
import { around, exteriorRingOpen, faceWork, floorUnassigned, wallEndShort } from "../src/lint/rules/enclosure.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { lintStoreys } from "../src/lint/storeys.js";

const plan = (body: string): string => `plan "P" {\n  units mm\n${body}\n}\n`;

/** The context of the lower of two storeys, with `left` of the plan's total, and what is filed on it. */
function lower(body: string, left = MAX_LINT_PLAN_STEPS): { ctx: LintContext; skips: string[]; spent: () => number } {
  const { ir, levels } = resolvePlan(plan(`level 0 {\n${body}\n}\nlevel 1 { room at (0,0) size 3000x4000 }`));
  const s = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm)[0]!;
  const total = s.building!.planSteps!;
  total.left = left;
  const skips: string[] = [];
  const ctx = buildLintContext(s.ir, DEFAULT_RULESET, LINT_RULES, s.building, (r, _room, cap) =>
    skips.push(cap ? `${r}:${cap}` : r),
  );
  return { ctx, skips, spent: () => left - total.left };
}

describe("W_WALL_END_SHORT looks only at the walls ahead of an end", () => {
  /** The scan the rule made before: every step of every end against every wall near its tip. */
  interface Slit {
    ids: string;
    mm: number;
    onto: string;
  }
  const line = ({ a, b }: { a: Point; b: Point }): string =>
    a.x === b.x && a.y !== b.y
      ? `on the line x ${mm(a.x)}`
      : a.y === b.y && a.x !== b.x
        ? `on the line y ${mm(a.y)}`
        : `from (${mm(a.x)}, ${mm(a.y)}) to (${mm(b.x)}, ${mm(b.y)})`;
  const scanned = (ctx: LintContext): Slit[] => {
    const drawn = drawnEnds(ctx.ir.walls);
    const limit = ctx.rules.wallGapMm!;
    const out: Slit[] = [];
    for (const w of ctx.ir.walls)
      for (const { e, from, seg, which } of endsOfWall(w)) {
        if (w.arcs?.[seg]) continue;
        const len = Math.hypot(e.x - from.x, e.y - from.y);
        const d = { x: (e.x - from.x) / len, y: (e.y - from.y) / len };
        const face = wallEndsOf(w)?.[which === 0 ? "start" : "end"];
        // A free end is drawn on its last point, and a slit still measured from where its cap would stand (RM-D430).
        const tip =
          face && !face.free
            ? { x: (face.plus.x + face.minus.x) / 2, y: (face.plus.y + face.minus.y) / 2 }
            : { x: e.x + (d.x * w.thickness) / 2, y: e.y + (d.y * w.thickness) / 2 };
        const near = ctx.wallSegs.filter(
          (s) => s.wallId !== w.id && !s.arc && distPointToWallSegment(tip, s) <= limit + s.thickness + 1,
        );
        if (near.some((s) => inDrawnWall(tip, s, drawn))) continue;
        for (let g = 1; g <= limit; g++) {
          const p = { x: tip.x + d.x * g, y: tip.y + d.y * g };
          const s = near.find((o) => inDrawnWall(p, o, drawn));
          if (!s) continue;
          out.push({ ids: [w.id, s.wallId].sort().join("|"), mm: g, onto: line(s) });
          break;
        }
      }
    // Two walls ending toward each other are one finding, the first.
    return out.filter((x, i) => out.findIndex((o) => o.ids === x.ids && o.mm === x.mm) === i);
  };

  /** What the rule reports: the two walls it names in its hint, the slit and the line of the wall ahead. */
  const reported = (ctx: LintContext): Slit[] =>
    wallEndShort.check(ctx).map((d) => ({
      ids: [...d.hints!.at(-1)!.matchAll(/"(\w+)"/g)]
        .map((m) => m[1]!)
        .sort()
        .join("|"),
      mm: Number(/ends (\d+) mm short/.exec(d.message)![1]),
      onto:
        /short of an? .*?wall (.*), counting each/.exec(d.message)?.[1] ??
        /short of a partition (.*), counting each/.exec(d.message)![1]!,
    }));

  it("names the first wall of the storey where two are entered at one step", () => {
    const { ir } = resolvePlan(
      plan(`wall id=a partition thickness 100 { (0,0) (1000,0) }
      wall id=b partition thickness 100 { (1150,-500) (1150,500) }
      wall id=c exterior thickness 100 { (1150,-800) (1150,200) }`),
    );
    const ctx = buildLintContext(ir!, DEFAULT_RULESET, LINT_RULES);
    expect(reported(ctx)).toEqual([{ ids: "a|b", mm: 50, onto: "on the line x 1150" }]);
    expect(reported(ctx)).toEqual(scanned(ctx));
  });

  it("finds every slit that scan found, at the same width against the same wall", () => {
    // A seeded sequence: walls at any angle, some meeting at corners, most ending near another.
    let seed = 153;
    const upTo = (n: number): number => {
      seed = (seed * 48271) % 2147483647;
      return seed % n;
    };
    let slits = 0;
    for (let k = 0; k < 150; k++) {
      const walls: string[] = [];
      for (let i = 0; i < 9; i++) {
        const [x, y] = [upTo(1500), upTo(1500)];
        const to = i % 3 === 0 ? [x + 700 - upTo(1400), y + 900] : i % 3 === 1 ? [x, y + 800] : [x + 800, y];
        const bend = i % 4 === 0 ? ` (${to[0]! + 400},${to[1]! + upTo(300)})` : "";
        walls.push(
          `wall id=w${i} partition thickness ${[7, 50, 100, 150][upTo(4)]} { (${x},${y}) (${to.join(",")})${bend} }`,
        );
      }
      // Two ends on one point: a corner, whose outlines are no longer square caps.
      walls.push(
        "wall id=c1 partition thickness 100 { (2000,0) (2000,700) }",
        "wall id=c2 partition thickness 60 { (2000,0) (2600,90) }",
      );
      const { ir } = resolvePlan(plan(walls.join("\n")));
      const ctx = buildLintContext(ir!, DEFAULT_RULESET, LINT_RULES);
      const want = scanned(ctx);
      slits += want.length;
      expect(reported(ctx)).toEqual(want);
    }
    expect(slits).toBeGreaterThan(150);
  }, 30_000);

  it("takes nothing off the plan for a storey of 2,500 walls that stand apart", () => {
    const { ctx, skips, spent } = lower(
      "for i in 0..50 { for j in 0..50 { wall partition thickness 100 { (i*3000,j*3000) (i*3000+2700,j*3000) } } }",
    );
    expect(wallEndShort.check(ctx)).toEqual([]);
    expect([skips, spent()]).toEqual([[], 0]);
  });

  /** One slit of 50 mm, then `n` thin walls side by side; the exterior run beside them stops short of nothing. */
  const crowd = (n: number): string => `
    wall partition thickness 100 { (-9000,0) (-7000,0) }
    wall partition thickness 100 { (-6850,-500) (-6850,500) }
    wall exterior thickness 100 { (-9000,2000) (-5000,2000) (-5000,6000) (-9000,6000) (-9000,2600) }
    room at (-9000,2000) size 4000x4000
    for i in 0..${n} { wall partition thickness 1 { (i*2,0) (i*2,1000+i) } }`;

  it("stops at the step it cannot pay for, keeps the slits found, and says so", () => {
    const whole = lower(crowd(1200));
    const all = wallEndShort.check(whole.ctx);
    expect(all).toHaveLength(1);
    expect(whole.skips).toEqual([]);
    expect(exteriorRingOpen.check(whole.ctx)).toHaveLength(1);
    const spent = whole.spent();
    expect(spent).toBeGreaterThan(1000);

    const exact = lower(crowd(1200), spent);
    expect([wallEndShort.check(exact.ctx).length, exact.skips]).toEqual([1, []]);
    const short = lower(crowd(1200), spent - 1);
    expect(wallEndShort.check(short.ctx)).toEqual(all);
    expect(short.skips).toEqual(["plan-budget"]);
    // The shell's own ends were read before the stop, so its gap is still reported, and nothing is filed for it.
    expect(exteriorRingOpen.check(short.ctx)).toEqual(exteriorRingOpen.check(whole.ctx));
    expect(short.skips).toEqual(["plan-budget"]);
  }, 30_000);

  it("reports no ring open when an end of the shell was not reached, and says so", () => {
    // The shell written after the crowd: the stop comes before it.
    const lines = crowd(1200).trim().split("\n");
    const last = [...lines.slice(0, 2), ...lines.slice(4), ...lines.slice(2, 4)].join("\n");
    const whole = lower(last);
    expect(exteriorRingOpen.check(whole.ctx)).toHaveLength(1);
    const short = lower(last, Math.floor(whole.spent() / 2));
    expect(exteriorRingOpen.check(short.ctx)).toEqual([]);
    expect(short.skips).toEqual(["plan-budget"]);
  }, 30_000);

  it("holds one storey to its own steps, and the coverage report names the cap", () => {
    const { diagnostics, coverage } = lintWithCoverage(plan(crowd(4900)));
    expect(diagnostics.filter((d) => d.code === "W_EXTERIOR_RING_OPEN")).toHaveLength(1);
    expect(diagnostics.filter((d) => d.code === "W_WALL_END_SHORT")).toHaveLength(1);
    const enclosure = coverage!.families.find((f) => f.family === "enclosure")!;
    expect(enclosure.skipped).toContainEqual({
      reason: "enclosure-budget",
      why: "too many point tests to measure",
      cap: "point-tests",
    });
  }, 30_000);
});

describe("W_FLOOR_UNASSIGNED reads a storey's openings and rooms once", () => {
  /** A 9 × 9 block of walled cells, each closed; what stands in them and elsewhere is `more`. */
  const cells = (more: string): string => `for i in 0..9 { for j in 0..9 {
      wall partition thickness 100 { (i*4000,j*4000) (i*4000+3000,j*4000) (i*4000+3000,j*4000+3000) (i*4000,j*4000+3000) close }
      ${more} } }`;

  it("probes each opening once however many faces no room borders", () => {
    const { ctx } = lower(`${cells("")}
      room at (-9000,0) size 3000x3000
      wall partition thickness 100 { (0,-5000) (90000,-5000) }
      for k in 0..400 { window at (1000+k*200,-5000) width 100 }`);
    const before = { ...faceWork(ctx)! };
    expect(floorUnassigned.check(ctx)).toEqual([]);
    const after = faceWork(ctx)!;
    // Two probes an opening, and those of 81 square faces' own edges; once a face was 81 × 800.
    expect(after.probes - before.probes).toBeLessThan(4 * 800);
  });

  it("keeps the faces it judged when the total runs out, and says so", () => {
    const body = `${cells("room at (i*4000,j*4000) size 1200x3000")}
      for k in 0..900 { outdoor deck at (k*10,-5000) size 10x1000 }`;
    const whole = lower(body);
    const all = floorUnassigned.check(whole.ctx);
    expect(all).toHaveLength(81);
    expect(whole.skips).toEqual([]);
    const spent = whole.spent();
    expect(spent).toBeGreaterThan(0);
    const exact = lower(body, spent);
    expect([floorUnassigned.check(exact.ctx), exact.skips]).toEqual([all, []]);
    const short = lower(body, spent - 1);
    const kept = floorUnassigned.check(short.ctx);
    expect(short.skips).toEqual(["plan-budget"]);
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.length).toBeLessThan(81);
    for (const d of kept) expect(all).toContainEqual(d);
  });
});

describe("W_ANNOTATION_OVERLAP names a door once", () => {
  /** How many times the rule walked the storey's rooms for `labels` rooms, each lettered in the swings of 30 doors. */
  const walks = (labels: number): number => {
    const { ir } = resolvePlan(
      plan(`for h in 0..${labels} { room at (0,-4000-h*10) size 9000x8200 label "H{h}" at (4500,-400) }
      wall partition thickness 100 { (0,0) (9000,0) }
      for d in 0..30 { door at (4100+d,0) width 900 hinge left swing out }`),
    );
    const ctx = buildLintContext(ir!, DEFAULT_RULESET, LINT_RULES);
    let n = 0;
    class Counted extends Map<string, RoomBox> {
      override [Symbol.iterator]() {
        n++;
        return super[Symbol.iterator]();
      }
    }
    ctx.roomRects = new Counted(ctx.roomRects);
    n = 0;
    const found = annotationOverlap.check(ctx);
    expect(found).toHaveLength(labels);
    for (const d of found)
      expect(d.message).toContain("printed over the swing of the door on the partition wall at y 0");
    return n;
  };

  it("however many labels stand in its swing", () => {
    const few = walks(4);
    expect(few).toBeGreaterThanOrEqual(30);
    expect(walks(20)).toBe(few);
  });

  /** `near` rooms lettered in the swings of 620 doors, 620 rooms in all, and a bed under one name. */
  const crowded = (near: number, doors: number) => {
    const { ir } = resolvePlan(
      plan(`for h in 0..${near} { room at (0,-4000-h*10) size 9000x8200 label "H{h}" at (4500,-400) }
      for h in 0..${620 - near} { room at (0,-9000-h*5) size 9000x5000 label "F{h}" at (4500,-7000) }
      wall partition thickness 100 { (0,0) (9000,0) }
      for d in 0..${doors} { door at (4100+d,0) width 900 hinge left swing out }`),
    );
    const skips: string[] = [];
    const ctx = buildLintContext(ir!, DEFAULT_RULESET, LINT_RULES, undefined, (r) => skips.push(r));
    return { ctx, skips };
  };

  it("and keeps every finding it measured, however many doors it has to name", () => {
    // 1,240 labels by 620 swings are 770,040 pairs; naming 620 doors reads 384,400 rooms more.
    const { ctx, skips } = crowded(2, 620);
    const found = annotationOverlap.check(ctx);
    expect(skips).toEqual([]);
    expect(found.filter((d) => d.message.includes("the swing of the door"))).toHaveLength(2);
  }, 30_000);

  it("stops measuring walls and swings once their count is spent", () => {
    // 1,240 labels by 900 swings pass the count before any is measured.
    const { ctx, skips } = crowded(2, 900);
    expect(annotationOverlap.check(ctx)).toEqual([]);
    expect(skips).toEqual(["annotation-budget"]);
    // The storey is drawn by now, so what reads a label's pin again is the loop over the labels.
    let pins = 0;
    for (const r of ctx.rooms) {
      const at = r.labelAt;
      Object.defineProperty(r, "labelAt", {
        get: () => {
          pins++;
          return at;
        },
      });
    }
    expect(annotationOverlap.check(ctx)).toEqual([]);
    expect(pins).toBe(0);
  }, 30_000);
});

describe("the reads that went from a scan to a filter answer as the scan did", () => {
  /** Seeded storeys of straight and curved walls and of rectangle, circle, polygon and arc-edged rooms. */
  let seed = 9153;
  const upTo = (n: number): number => {
    seed = (seed * 48271) % 2147483647;
    return seed % n;
  };
  const storey = (): LintContext => {
    const out = ["wall exterior thickness 200 { (0,0) (9000,0) (9000,7000) (0,7000) close }"];
    for (let i = 0; i < 5; i++) {
      const [x, y] = [upTo(8000), upTo(6000)];
      out.push(
        i % 2 === 0
          ? `wall partition thickness ${50 + upTo(150)} { (${x},${y}) (${x + 200 + upTo(3000)},${y + upTo(2000)}) }`
          : `wall partition thickness 100 { (${x},${y}) arc (${x + 500 + upTo(1500)},${y + upTo(900)}) radius 2500 }`,
      );
    }
    // A free-standing partition across the shell, so a storey has more than one walled face.
    out.push(`wall partition thickness 100 { (0,${1500 + upTo(4000)}) (9000,3500) }`);
    for (let i = 0; i < 6; i++) {
      const [x, y] = [upTo(7000), upTo(5000)];
      const w = 500 + upTo(3000);
      out.push(
        [
          `room at (${x},${y}) size ${w}x${500 + upTo(3000)} label "R${i}"`,
          `room circle at (${x + 500},${y + 500}) radius ${w / 2} label "C${i}"`,
          `room polygon (${x},${y}) (${x + w},${y + 100}) (${x + w - 200},${y + 1500}) (${x + 100},${y + 900})`,
          `room polygon (${x},${y}) (${x + w},${y}) arc (${x + w},${y + 1200}) radius ${900 + upTo(900)} (${x},${y + 1200})`,
        ][i % 4]!,
      );
    }
    const { ir, diagnostics } = resolvePlan(plan(out.join("\n")));
    if (!ir) throw new Error(JSON.stringify(diagnostics[0]));
    return buildLintContext(ir, DEFAULT_RULESET, LINT_RULES);
  };
  const storeys = Array.from({ length: 40 }, storey);
  const points = (ctx: LintContext): Point[] => [
    ...ctx.wallSegs.flatMap((s) => [s.a, s.b, { x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 }]),
    ...ctx.wallSegs.flatMap((s) => (s.arc ? arcExtremes(s.arc) : [])),
    ...ctx.rooms.flatMap((r) => [r.at, { x: r.at.x + r.size.w, y: r.at.y + r.size.h }, ...(r.poly ?? [])]),
    ...Array.from({ length: 60 }, () => ({ x: upTo(10_000) - 500, y: upTo(8000) - 500 })),
  ];

  it("the walls and the rooms round a point", () => {
    let hits = 0;
    let curved = 0;
    for (const ctx of storeys) {
      const near = around(ctx, () => {});
      const roomAt = roomFinder(ctx.rooms);
      for (const p of points(ctx)) {
        const walls = ctx.wallSegs.filter((s) => distPointToWallSegment(p, s) <= s.thickness / 2 + 1);
        const rooms = ctx.rooms.filter((r) => pointInRoomBox(p, ctx.roomRects.get(r.id)!));
        expect(near.walls(p)).toEqual(walls);
        expect(near.rooms(p)).toEqual(rooms);
        expect(roomAt(p)).toBe(rooms[0]);
        hits += rooms.length;
        curved += walls.filter((s) => s.arc).length;
      }
    }
    expect(Math.min(hits, curved)).toBeGreaterThan(100);
  }, 30_000);

  it("the cover of a walled face", () => {
    let faces = 0;
    for (const ctx of storeys) {
      const wf = wallFaces(ctx.ir.walls, ctx.rooms, ctx.rooms);
      if (!wf || "refused" in wf) throw new Error("no faces");
      wf.faces.forEach((f, fi) => {
        // The filter before: the built region's own box against the face's.
        const kept = ctx.rooms.map((r, k) => ({ r, k })).filter(({ r }) => boxesMeet(roomRegion(r).box, f.box, 0));
        const want = faceCover(
          wf,
          fi,
          kept.map(({ r }) => r),
        );
        const got = faceCover(wf, fi, ctx.rooms);
        expect(got).toEqual(want && { ...want, bordering: want.bordering.map((i) => kept[i]!.k) });
        for (const r of ctx.rooms) expect(roomExtent(r)).toEqual(roomRegion(r).box);
        faces++;
      });
    }
    expect(faces).toBeGreaterThan(80);
  }, 30_000);

  it("the text a room's label is quoted by", () => {
    const rooms = storeys[0]!.rooms;
    for (let k = 0; k < 200; k++) {
      const labels = Array.from({ length: upTo(12) }, (_, i) => ({
        room: rooms[upTo(rooms.length)]!,
        prim: { value: `t${i}` },
        isName: upTo(2) === 0,
      }));
      const texts = labelTexts(labels);
      for (const { room } of labels)
        expect(texts.get(room)).toBe(
          (labels.find((l) => l.room === room && l.isName) ?? labels.find((l) => l.room === room))!.prim.value,
        );
    }
  });

  it("and the room under a figure is looked up on a count of its own", () => {
    const { rooms } = buildLintContext(
      resolvePlan(plan("room at (0,0) size 3000x3000\nroom at (3000,0) size 3000x3000")).ir!,
      DEFAULT_RULESET,
      LINT_RULES,
    );
    const p = { x: 1000, y: 1000 };
    // Two rooms and four corners.
    expect(roomFinder(rooms, 6)(p)).toBe(rooms[0]);
    expect(roomFinder(rooms, 5)(p)).toBeUndefined();
  });
});

describe("payReads", () => {
  it("carries a part of a step, and stops at the first payment refused", () => {
    const total = { left: 3 };
    const done: number[] = [];
    const pay7 = (n: number) =>
      payReads(pairAllowance(total, 0), (pay) => {
        for (let i = 0; i < n; i++) {
          pay(RING_READS_PER_STEP / 2);
          done.push(i);
        }
      });
    // Six halves are three steps, and a seventh owes no whole one.
    expect(pay7(7)).toBeUndefined();
    expect([total.left, done.length]).toEqual([0, 7]);
    expect(pay7(2)).toBe("plan-budget");
    expect(done.length).toBe(8);
    expect(payReads(pairAllowance(undefined, 0), (pay) => pay((MAX_EVAL_STEPS + 1) * RING_READS_PER_STEP))).toBe(
      "budget",
    );
  });

  it("lets any other error through", () => {
    expect(() =>
      payReads(pairAllowance(undefined), () => {
        throw new RangeError("not a budget");
      }),
    ).toThrow(RangeError);
  });
});
