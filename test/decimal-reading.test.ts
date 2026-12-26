/**
 * A plan refused in doubles is read again as exact decimals (card RM9.616, `src/decimal-reading.ts`).
 *
 * `x - w + w` is not always `x` in doubles, so a chain of rooms of decimal sizes placed `left-of` or `above`
 * one another ends a step off the edge it stands against. Everything that compares edges has to agree that this
 * is one line: the tiling, a shared run, a door's wall, the walls round a `clear` room.
 *
 * The oracle is the same plan ten times as large. Its lengths are whole numbers, whose sums are exact: the plan
 * must give the errors that one gives, and its walls a tenth as far along.
 */

import { describe as suite, expect, it } from "vitest";
import {
  clearCache,
  compile,
  createRegistry,
  describe as describePlan,
  lint,
  planFromJson,
  planToJson,
  registerElement,
} from "../src/index.js";
import type { ParseCtx, ResolveCtx } from "../src/index.js";
import { isDecimal } from "../src/decimal-reading.js";
import { resolveAll } from "../src/resolve-full.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { parse } from "../src/parser.js";
import { rng } from "./helpers/order-shuffle.js";

const DIRS = {
  left: {
    rel: "left-of",
    back: "right-of",
    sides: ["below", "above"],
    far: ["left", "right"],
    cross: ["bottom", "top"],
  },
  right: {
    rel: "right-of",
    back: "left-of",
    sides: ["below", "above"],
    far: ["right", "left"],
    cross: ["bottom", "top"],
  },
  up: { rel: "above", back: "below", sides: ["right-of", "left-of"], far: ["top", "bottom"], cross: ["right", "left"] },
  down: {
    rel: "below",
    back: "above",
    sides: ["right-of", "left-of"],
    far: ["bottom", "top"],
    cross: ["right", "left"],
  },
} as const;
type Dir = keyof typeof DIRS;

/** One plan's numbers, in tenths of a millimetre: whole, so `k` 10 writes them exactly. */
interface Spec {
  dir: Dir;
  strip: boolean;
  origin: [number, number];
  sizes: number[];
  cross: number;
  /** The depth of the rooms on the two sides of the chain. */
  side: [number, number];
}

/** A length in tenths, at scale 1 or 10. */
const len = (v: number, k: 1 | 10): string => (k === 10 ? String(v) : String(v / 10));

/** The chain, then a room on each side of the last one, and one beside each that lies along the last but one. */
function roomsOf(s: Spec, k: 1 | 10, clear = false): { rooms: string[]; ids: string[] } {
  const d = DIRS[s.dir];
  const flat = s.dir === "left" || s.dir === "right";
  const size = (along: number, across: number): string =>
    flat ? `${len(along, k)}x${len(across, k)}` : `${len(across, k)}x${len(along, k)}`;
  const n = s.sizes.length;
  const at = `(${len(s.origin[0], k)},${len(s.origin[1], k)})`;
  const chain = s.strip
    ? [
        `strip ${s.dir} at ${at} gap 0 ${flat ? "height" : "width"} ${len(s.cross, k)} {\n${s.sizes
          .map((v, i) => `room id=r${i} size ${len(v, k)}`)
          .join("\n")}\n}`,
      ]
    : s.sizes.map((v, i) =>
        clear && i === n - 1
          ? // The last room by its clear size: an exterior wall on three edges, a partition on the fourth.
            `room id=r${i} ${d.rel} r${i - 1} clear ${size(v - 150 * k01(k), s.cross - 200 * k01(k))}`
          : `room id=r${i} ${i === 0 ? `at ${at}` : `${d.rel} r${i - 1}`} size ${size(v, s.cross)}`,
      );
  const last = s.sizes[n - 1]!;
  const before = s.sizes[n - 2]!;
  const sides = clear
    ? []
    : s.side.flatMap((depth, i) => [
        `room id=c${i} ${d.sides[i]} r${n - 1} size ${size(last, depth)}`,
        `room id=d${i} ${d.back} c${i} size ${size(before, depth)}`,
      ]);
  return {
    rooms: [...chain, ...sides],
    ids: [...s.sizes.map((_, i) => `r${i}`), ...(clear ? [] : ["c0", "d0", "c1", "d1"])],
  };
}
/** The walls are ten times as thick in the large plan, and a `clear` size is worked from them. */
const k01 = (_k: 1 | 10): number => 10;

const plan = (...lines: string[]): string => `plan "p" {\n${lines.join("\n")}\n}\n`;
const errors = (src: string): string[] =>
  compile(src, { noCache: true })
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => d.code ?? "");
/** Every wall of the plan: its id and points, in tenths rounded off the noise. */
const walls = (src: string, k: 1 | 10): string[] => {
  const { levels } = resolveAll(parse(src).plan!);
  return levels.flatMap(({ ir }) =>
    ir.walls.map(
      (w) => `${w.id} ${w.points.map((p) => [p.x, p.y].map((v) => Math.round((v * 10) / k) + 0).join(",")).join(" ")}`,
    ),
  );
};
const doors = (src: string, k: 1 | 10): string[] =>
  resolveAll(parse(src).plan!).levels.flatMap(({ ir }) =>
    ir.elements.flatMap((e) =>
      e.kind === "door"
        ? [`${e.id} ${[e.at.x, e.at.y].map((v) => Math.round((v * 10) / k) + 0).join(",")} ${e.host?.wallId}`]
        : [],
    ),
  );

const T = (mm: number, k: 1 | 10): string => String(mm * k);
const WFR = (k: 1 | 10): string => `walls from rooms exterior ${T(200, k)} partition ${T(100, k)}`;

/** Each way of reading the edges, as the lines that follow the rooms. */
const READERS: Record<string, (s: Spec, k: 1 | 10, ids: string[]) => string[]> = {
  "walls from rooms, and doors on and between": (s, k) => {
    const n = s.sizes.length;
    const d = DIRS[s.dir];
    return [
      WFR(k),
      `door id=x0 between c0 and d0 at center width ${T(700, k)}`,
      `door id=x1 between r${n - 1} and c1 at center width ${T(700, k)}`,
      `door id=x2 between r${n - 1} and r${n - 2} at center width ${T(700, k)}`,
      `door id=x3 on c0.${d.far[0]} at center width ${T(700, k)}`,
      `door id=x4 on c1.${d.cross[1]} at center width ${T(700, k)}`,
      `window id=x5 on d0.${d.cross[0]} at ${T(700, k)} from d0.${d.far[1]} width ${T(400, k)}`,
    ];
  },
  "a wall between each pair": (s, k) => {
    const n = s.sizes.length;
    return [
      `wall id=w0 partition thickness ${T(100, k)} between c0 and d0`,
      `wall id=w1 partition thickness ${T(100, k)} between c1 and d1`,
      `wall id=w2 partition thickness ${T(100, k)} between r${n - 1} and c0`,
      `wall id=w3 partition thickness ${T(100, k)} between r${n - 2} and d1`,
      `wall id=w4 partition thickness ${T(100, k)} between r${n - 1} and r${n - 2}`,
      `door id=x0 between c0 and d0 at center width ${T(700, k)}`,
    ];
  },
  "a wall around them": (_s, k, ids) => [`wall id=w exterior thickness ${T(200, k)} around [${ids.join(" ")}]`],
};

function specs(count: number, seed: number): Spec[] {
  const rand = rng(seed);
  const size = (): number =>
    rand() < 0.5 ? Math.round(18_000 + rand() * 40_000) : 4096 * (5 + Math.floor(rand() * 10));
  return Array.from({ length: count }, (_, i) => ({
    dir: (["left", "right", "up", "down"] as const)[i % 4]!,
    strip: i % 8 >= 4,
    origin: [Math.round(rand() * 200_000 - 100_000), Math.round(rand() * 200_000 - 100_000)],
    sizes: Array.from({ length: 2 + Math.floor(rand() * 5) }, size),
    cross: size(),
    side: [size(), size()],
  }));
}

/** How many edges of the source's own arithmetic, in doubles, are no decimal: what the second reading is for. */
const noisy = (s: Spec): number => {
  let n = 0;
  for (const axis of s.dir === "left" || s.dir === "right" ? [0] : [1]) {
    let at = s.origin[axis]! / 10;
    for (const v of s.sizes) {
      const w = v / 10;
      const next = s.dir === "left" || s.dir === "up" ? at - w : at + w;
      if (!isDecimal(next) || !isDecimal(Math.min(at, next) + w)) n++;
      at = next;
    }
  }
  return n;
};

suite("rooms on every side of a chain of decimal sizes, against the plan ten times as large", () => {
  for (const [name, lines] of Object.entries(READERS))
    it(`${name}: as placed, in a component turned and mirrored, and back from Plan JSON`, () => {
      const missed: Record<string, number> = {};
      for (const [i, s] of specs(96, 595).entries()) {
        const body = (t: Spec, k: 1 | 10): string[] => {
          const { rooms, ids } = roomsOf(t, k);
          return [...rooms, ...lines(t, k, ids)];
        };
        const [one, ten] = [body(s, 1), body(s, 10)];
        const src = plan(...one);
        const big = plan(...ten);
        expect(errors(big), big).toEqual([]);
        expect(errors(src), src).toEqual([]);
        expect(walls(src, 1)).toEqual(walls(big, 10));
        expect(doors(src, 1)).toEqual(doors(big, 10));
        if (noisy(s) > 0) missed[s.dir] = (missed[s.dir] ?? 0) + 1;

        const out = planToJson(src);
        const back = planFromJson(out.json!).source!;
        expect(errors(back), back).toEqual([]);
        expect(compile(back).svg).toBe(compile(src).svg);

        const frame = ["", " rotate 90", " rotate 180 mirror x", " rotate 270 mirror y"][(i >> 2) % 4]!;
        // A component holds no `strip`: there the same rooms are written one against the next.
        const unit = { ...s, strip: false };
        const placed = (inner: string[], at: string): string =>
          plan(`component u() {\n${inner.join("\n")}\n}`, `place u() as a at ${at}${frame}`);
        const put = placed(body(unit, 1), "(1234.7,-987.3)");
        expect(errors(put), put).toEqual([]);
        expect(walls(put, 1)).toEqual(walls(placed(body(unit, 10), "(12347,-9873)"), 10));
      }
      // Not vacuous: the noise is there, to the left and above at the least.
      expect(missed.left, JSON.stringify(missed)).toBeGreaterThan(8);
      expect(missed.up, JSON.stringify(missed)).toBeGreaterThan(8);
    }, 60_000);

  it("a root wall and door between two rooms of a placed component", () => {
    let missed = 0;
    for (const [i, s] of specs(96, 77).entries()) {
      const frame = ["", " rotate 90", " rotate 180 mirror x", " rotate 270 mirror y"][(i >> 2) % 4]!;
      const n = s.sizes.length;
      const src = (k: 1 | 10): string =>
        plan(
          `component u() {\n${roomsOf({ ...s, strip: false }, k).rooms.join("\n")}\n}`,
          `place u() as a at (${len(12347, k)},${len(-9873, k)})${frame}`,
          `wall id=w partition thickness ${T(100, k)} between a.r${n - 2} and a.r${n - 1}`,
          `wall id=v partition thickness ${T(100, k)} between a.c0 and a.d0`,
          `door id=x between a.r${n - 2} and a.r${n - 1} at center width ${T(700, k)}`,
        );
      expect(errors(src(1)), src(1)).toEqual([]);
      expect(walls(src(1), 1)).toEqual(walls(src(10), 10));
      if (noisy(s) > 0) missed++;
    }
    expect(missed).toBeGreaterThan(30);
  }, 60_000);

  it("the last room written by its clear size, in every direction", () => {
    let count = 0;
    for (const s of specs(96, 41)) {
      if (s.strip) continue;
      const src = (k: 1 | 10): string => plan(...roomsOf(s, k, true).rooms, WFR(k));
      expect(errors(src(10)), src(10)).toEqual([]);
      expect(errors(src(1)), src(1)).toEqual([]);
      expect(walls(src(1), 1)).toEqual(walls(src(10), 10));
      const back = planFromJson(planToJson(src(1)).json!).source!;
      expect(errors(back), back).toEqual([]);
      count++;
    }
    expect(count).toBeGreaterThan(40);
  }, 60_000);
});

suite("the plans of the review", () => {
  const chain = [
    "room id=r0 at (-5734.4,0) size 5734.4x3000",
    "room id=r1 left-of r0 size 1638.4x3000",
    "room id=r2 left-of r1 size 819.2x3000",
  ];
  const r3 = "room id=r3 left-of r2 size 2000x3000";
  it("compile: a room beside the one below, `walls from rooms` and its way back, a `clear` room", () => {
    const beside = ["room id=c below r3 size 2000x3000", "room id=d right-of c size 3000x3000"];
    const wfr = "walls from rooms exterior 200 partition 100";
    const cases = [
      plan(...chain, r3, ...beside, "wall partition thickness 100 between c and d"),
      plan(
        ...chain,
        r3,
        ...beside,
        "wall partition thickness 100 between c and d",
        "door between c and d at center width 800",
      ),
      plan(...chain, r3, "room id=c below r3 size 2000x3000", "room id=d right-of c size 819.2x3000", wfr),
      plan(...chain, r3, wfr),
      plan(...chain, "room id=r3 left-of r2 clear 1850x2800", wfr),
      plan(
        `component u() {\n${[...chain, r3].join("\n")}\n}`,
        "place u() as u at (0,0)",
        "wall partition thickness 100 between u.r2 and u.r3",
      ),
    ];
    for (const src of cases) {
      expect(errors(src), src).toEqual([]);
      const out = planToJson(src);
      const back = planFromJson(out.json!).source!;
      expect(errors(back), back).toEqual([]);
      expect(compile(back).svg).toBe(compile(src).svg);
      expect(lint(back).map((d) => d.code)).toEqual(lint(src).map((d) => d.code));
    }
  });

  it("a wall drawn by hand on the noisy edge takes the derived one's place", () => {
    const src = plan(
      ...chain,
      r3,
      "wall id=h partition thickness 100 { (r3.right, r3.top) (r3.right, r3.bottom) }",
      "walls from rooms exterior 200 partition 100",
    );
    expect(errors(src)).toEqual([]);
    const rows = describePlan(src).derived_walls!;
    expect(rows.find((r) => r.name === "r2|r3")?.dropped?.map((x) => x.by)).toEqual(["h"]);
    expect(walls(src, 1).filter((w) => w.startsWith("r2|r3"))).toEqual([]);
  });

  it("a courtyard whose cover is written on the noisy edges is covered, and a gap past noise is not", () => {
    // r2 is left out of the ring's floor: the `outdoor` stands on r3's right and r1's left edge.
    const src = (dx: number): string =>
      plan(
        ...chain,
        r3,
        "room id=t at (-10192,-2000) size 10192x2000",
        "room id=b at (-10192,3000) size 10192x2000",
        `outdoor id=o lawn at (${-8192 + dx},0) size ${819.2 - dx}x3000`,
        "walls from rooms exterior 200 partition 100 { except r2 }",
      );
    expect(errors(src(0))).toEqual([]);
    expect(errors(src(0.01))).toEqual(["E_ROOMS_NOT_TILING"]);
  });
});

suite("decimal sizes on a fractional grid", () => {
  it("tile in every direction: a snapped position misses a sum by the same noise", () => {
    let missed = 0;
    for (const s of specs(96, 13)) {
      const body = (t: Spec, k: 1 | 10): string[] => [...roomsOf(t, k).rooms, WFR(k)];
      const src = plan("grid 0.1", ...body(s, 1));
      expect(errors(src), src).toEqual([]);
      expect(walls(src, 1)).toEqual(walls(plan(...body(s, 10)), 10));
      if (noisy(s) > 0) missed++;
    }
    expect(missed).toBeGreaterThan(30);
  }, 60_000);
});

suite("no tolerance, and nothing `main` accepts is lost", () => {
  const WALLS = "walls from rooms exterior 200 partition 100";
  const two = (x: string): string =>
    plan("room id=a at (0,0) size 3000x3000", `room id=b at (${x},0) size 3000x3000`, WALLS);

  it("two edges a millionth apart are two edges, and so are two closer than that", () => {
    expect(errors(two("3000"))).toEqual([]);
    expect(errors(two("3000.000001"))).toEqual(["E_ROOMS_NOT_TILING"]);
    expect(errors(two("2999.999999"))).toEqual(["E_ROOMS_OVERLAP"]);
    // No whole count of millionths: the plan is read in doubles alone, and refused as it always was.
    expect(errors(two("3000.0000004"))).toEqual(["E_ROOMS_NOT_TILING"]);
    expect(errors(two("3000.000000001"))).toEqual(["E_ROOMS_NOT_TILING"]);
  });

  it("a number with no decimal reading leaves the plan to the doubles", () => {
    const left = (w: string): string =>
      plan(
        `let w = ${w}`,
        "room id=a at (0,0) size 5734.4x3000",
        "room id=b left-of a size 1638.4x3000",
        "room id=c left-of b size 819.2x3000",
        "room id=d left-of c size 2000x3000",
        "room id=e right-of a size w x 3000",
        WALLS,
      );
    expect(errors(left("1200.5"))).toEqual([]);
    expect(errors(left("3601.5 / 3"))).toEqual([]);
    expect(errors(left("1000 / 3"))).toEqual(["E_ROOMS_NOT_TILING"]);
    expect(errors(left("0.1234567 * 10000"))).toEqual(["E_ROOMS_NOT_TILING"]);
    expect(errors(left("sqrt(2) * 1000"))).toEqual(["E_ROOMS_NOT_TILING"]);
  });

  it("thirds, products and sums that tile in doubles still do, drawn where the doubles put them", () => {
    let kept = 0;
    for (let t = 7000; t <= 14_000; t += 500)
      for (const n of [3, 6, 7, 9, 11, 13]) {
        const src = plan(
          `let w = ${t}/${n}`,
          "room id=a at (0,0) size w x 3000",
          "room id=b right-of a size w x 3000",
          "room id=c at (2*w,0) size w x 3000",
          WALLS,
        );
        expect(errors(src), src).toEqual([]);
        expect(describePlan(src).rooms.map((r) => r.bbox.x)).toEqual([0, t / n, 2 * (t / n)]);
        kept++;
      }
    expect(kept).toBe(90);
  });

  it("a room whose left wall stands on a sum backs a fixture (the plan the shared key refused)", () => {
    const top = ["5734.4", "1638.4", "819.2", "2000"].map(
      (w, i) => `room id=t${i} ${i === 0 ? "at (0,0)" : `right-of t${i - 1}`} size ${w}x3000`,
    );
    const src = plan(
      ...top,
      "room id=k below t0 size 10192x3000",
      "room id=b0 below k size 8192x3000",
      "room id=b1 right-of b0 size 2000x3000",
      WALLS,
      "furniture wc against b1.left offset 1500",
    );
    expect(errors(src)).toEqual([]);
  });

  it("`segment containing` and `against` find the wall on an edge that is a sum", () => {
    let summed = 0;
    for (const s of specs(80, 7)) {
      const [a, b] = [s.sizes[0]!, s.sizes[1]!];
      const src = plan(
        `room id=a at (0,0) size ${a / 10}x3000`,
        `room id=b right-of a size ${b / 10}x3000`,
        `wall id=e exterior thickness 200 { (0,0) (${(a + b) / 10},0) (${(a + b) / 10},3000) (0,3000) close }`,
        "furniture wc against wall e segment containing b.right offset 1500 side left",
        "door id=d on b.right at center width 800",
      );
      expect(errors(src), src).toEqual([]);
      if (a / 10 + b / 10 !== (a + b) / 10) summed++;
    }
    expect(summed).toBeGreaterThan(5);
  });

  it("a plan refused either way is told the exact reason, not the noise", () => {
    // The row below ends 50 mm short of the row above's inner edge: a run no partition fits on.
    const src = plan(
      "room id=a at (0,0) size 5734.4x3000",
      "room id=b left-of a size 1638.4x3000",
      "room id=c left-of b size 819.2x3000",
      "room id=d left-of c size 2000x3000",
      "room id=e below a size 5684.4x3000",
      "room id=f right-of e size 50x3000",
      WALLS,
    );
    const said = compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
    expect(said.map((d) => d.code)).toEqual(["E_PARTITION_TOO_SHORT"]);
    expect(said[0]!.message).toContain("a run of 50 mm");
  });

  it("the storeys of a building are read the same way", () => {
    const floor = [
      "room id=a at (0,0) size 5734.4x3000",
      "room id=b left-of a size 1638.4x3000",
      "room id=c left-of b size 819.2x3000",
      "room id=d left-of c size 2000x3000",
      WALLS,
    ];
    const src = plan(`level 1 {\n${floor.join("\n")}\n}`, `level 2 {\n${floor.join("\n")}\n}`);
    expect(errors(plan(...floor))).toEqual([]);
    expect(errors(src)).toEqual([]);
    const { levels } = resolveAll(parse(src).plan!);
    expect(levels.map((l) => l.ir.walls.length)).toEqual([4, 4]);
  });

  it("the two readings share one step budget, and a plan with an error of its own keeps it", () => {
    const chain = [
      "room id=a at (0,0) size 5734.4x3000",
      "room id=b left-of a size 1638.4x3000",
      "room id=c left-of b size 819.2x3000",
      "room id=d left-of c size 2000x3000",
      WALLS,
    ];
    const loop = (n: number): string => `let k = 0\nfor i in 0..${n} { k = k + 1 }`;
    const spent = (src: string): number => evaluationSteps(resolveAll(parse(src).plan!));
    expect(spent(plan(loop(1000), ...chain))).toBeGreaterThan(2 * spent(plan(loop(1000))));
    expect(errors(plan(...chain, "door id=x between a and zz at center width 800"))).toEqual(["E_UNKNOWN_REF"]);
  });
});

const WFR1 = "walls from rooms exterior 200 partition 100";
/** `x` along the direction and `y` across it, as the plan writes a point or a size. */
const pt = (d: Dir, x: string, y: string): string => (d === "left" || d === "right" ? `(${x},${y})` : `(${y},${x})`);
const sz = (d: Dir, w: number | string, h: number | string): string =>
  d === "left" || d === "right" ? `size ${w}x${h}` : `size ${h}x${w}`;
const back = (d: Dir): boolean => d === "left" || d === "up";
/** Four rooms in a row, the first ending or starting on 0. */
const row = (d: Dir, last = 2000): string[] => [
  `room id=r0 at ${pt(d, back(d) ? "-5734.4" : "0", "0")} ${sz(d, 5734.4, 3000)}`,
  `room id=r1 ${DIRS[d].rel} r0 ${sz(d, 1638.4, 3000)}`,
  `room id=r2 ${DIRS[d].rel} r1 ${sz(d, 819.2, 3000)}`,
  `room id=r3 ${DIRS[d].rel} r2 ${sz(d, last, 3000)}`,
];

suite("review round 1: the second reading is exact, whole and its own", () => {
  for (const d of ["left", "right", "up", "down"] as const) {
    it(`${d}: a completed second reading stands, though it has more errors`, () => {
      const clauses = "open between r0 and r1 width 9000\nopen between r1 and r2 width 9000";
      expect(errors(plan(...row(d), `${WFR1} {\n${clauses}\n}`))).toEqual([
        "E_WALL_BETWEEN_WIDTH",
        "E_WALL_BETWEEN_WIDTH",
      ]);
    });

    it(`${d}: a statement may read a room's centre`, () => {
      const at = pt(d, `r3.${d === "left" || d === "right" ? "cx" : "cy"} - 1000`, "500");
      const src = plan(
        ...row(d, 3000.4),
        WFR1,
        `furniture bed at ${at} size ${pt(d, "1500", "2000").slice(1, -1).replace(",", "x")}`,
      );
      expect(errors(src), src).toEqual([]);
    });

    it(`${d}: the centre of an odd count is no decimal: read, it gives the reading up; unread, it does not`, () => {
      const cut = back(d);
      const word = d === "left" || d === "right" ? "cx" : "cy";
      const odd = row(d, 3000.000001);
      expect(errors(plan(...odd, WFR1))).toEqual([]);
      const read = errors(plan(...odd, WFR1, `furniture bed at ${pt(d, `r3.${word}`, "500")} size 900x900`));
      expect(read).toEqual(cut ? ["E_ROOMS_OVERLAP"] : []);
    });

    it(`${d}: a room centred half a millionth into another overlaps it`, () => {
      const [near, far] = back(d) ? ["-3000", "-6000"] : ["0", "3000"];
      const cross = d === "left" || d === "right" ? "below" : "right-of";
      // Both sizes as text: 3000.000001 - 2000 in doubles is 1000.0000009999999, which gives the reading up.
      const src = (w: string, half: string): string =>
        plan(
          `room id=a at ${pt(d, near, "0")} ${sz(d, 3000, w)}`,
          `room id=b at ${pt(d, far, "0")} ${sz(d, 3000, half)}`,
          `room id=c ${DIRS[d].rel} a align ${d === "left" || d === "right" ? "middle" : "center"} ${sz(d, 3000, 1000)}`,
          `room id=d ${cross} c ${sz(d, 3000, 1000)}`,
          WFR1,
        );
      const [touch, into] = [src("3000", "1000"), src("3000.000001", "1000.000001")];
      expect(errors(touch), touch).toEqual([]);
      expect(errors(into), into).toEqual(["E_ROOMS_OVERLAP"]);
    });
  }

  it("a plan a plugin compiles inside the second reading is read as it is anywhere else", () => {
    const inner = plan(...row("right"), WFR1);
    clearCache();
    const alone = JSON.stringify(describePlan(inner));
    clearCache();
    const seen: string[] = [];
    const probe = registerElement({
      kind: "probe",
      keyword: "probe",
      parse: (ctx: ParseCtx) => ({ kind: "probe", id: "", line: ctx.eatKeyword("probe").line }) as never,
      idPrefix: () => "probe",
      resolve(_node: unknown, ctx: ResolveCtx) {
        // Cold each time, or the second reading would only find what the first left in the memo.
        clearCache();
        compile(inner);
        seen.push(JSON.stringify(describePlan(inner)));
        // The outer reading is back when the nested one is done.
        return { kind: "probe", id: ctx.id, at: ctx.snapPt({ x: 0.1 + 0.2, y: 0 }) } as never;
      },
      bounds: () => [],
      render: () => [],
    } as never);
    const outer = resolveAll(
      parse(plan(...row("left"), WFR1, "probe"), createRegistry([probe])).plan!,
      createRegistry([probe]),
    );
    expect(outer.diagnostics.filter((x) => x.severity === "error")).toEqual([]);
    expect(
      outer.ir.elements.map((e) => (e.kind as string) === "probe" && (e as never as { at: { x: number } }).at.x),
    ).toContain(0.3);
    expect(seen).toEqual([alone, alone]);
    // The memo holds what the nested compile left in it.
    expect(JSON.stringify(describePlan(inner))).toBe(alone);
    expect(describePlan(inner).rooms[2]!.bbox.x).toBe(5734.4 + 1638.4);
  });

  it("noise on the edge of a courtyard's `outdoor` or `void` alone starts the second reading", () => {
    for (const cover of ["outdoor id=o lawn", "void id=o"]) {
      const src = plan(
        "room id=n at (0,0) size 10000x3000",
        "room id=s at (0,6000) size 10000x3000",
        "room id=w at (0,3000) size 5734.4x3000",
        "room id=e at (7372.8,3000) size 2627.2x3000",
        `${cover} at (5734.4,3000) size 1638.4x3000`,
        WFR1,
      );
      expect(5734.4 + 1638.4).not.toBe(7372.8);
      expect(errors(src), src).toEqual([]);
    }
  });

  it("a building's second reading counts on from everything the first spent, its root keeps included", () => {
    const src = (d: Dir, keeps: number): string => {
      const floor = [...row(d), WFR1].join("\n");
      const keep = Array.from({ length: keeps }, (_, i) => `keep stacked r${i} on levels 1 2`);
      return plan(`level 1 {\n${floor}\n}`, `level 2 {\n${floor}\n}`, ...keep);
    };
    const spent = (d: Dir, keeps: number): number => evaluationSteps(resolveAll(parse(src(d, keeps)).plan!));
    expect(errors(src("left", 2)), src("left", 2)).toEqual([]);
    const once = spent("right", 2) - spent("right", 1);
    expect(once).toBeGreaterThan(0);
    expect(spent("left", 2) - spent("left", 1)).toBe(2 * once);
  });

  it("a second reading that crosses the step limit is dropped, and the first stands", () => {
    const loop = `let k = 0\nfor i in 0..99999 { k = ${Array.from({ length: 8 }, () => "1").join(" + ")} }`;
    const src = plan(loop, ...row("left"), WFR1);
    expect(errors(src)).toEqual(["E_ROOMS_NOT_TILING"]);
    const spent = evaluationSteps(resolveAll(parse(src).plan!));
    expect(spent).toBeGreaterThan(MAX_EVAL_STEPS / 2);
    expect(spent).toBeLessThan(MAX_EVAL_STEPS);
  }, 30_000);

  it("the arithmetic of a second reading is decimal, in a comparison too", () => {
    const src = (d: Dir): string =>
      plan(...row(d), WFR1, "if 0.1 + 0.2 == 0.3 {\nroom id=x at (0,20000) size 3000x3000\n}");
    // Right compiles in doubles, where the sum is not 0.3; left is refused there, and read again.
    expect(describePlan(src("right")).rooms.length).toBe(4);
    expect(errors(src("left"))).toEqual(["E_ROOMS_NOT_TILING"]);
    expect(compile(src("left"), { noCache: true }).diagnostics[0]!.message).toContain('"x"');
  });
});
