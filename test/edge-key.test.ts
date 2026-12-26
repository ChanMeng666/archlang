/**
 * Edges a sum left within float noise of each other are one line (card RM9.595, `src/edge-key.ts`).
 *
 * `x - w + w` is not always `x` in doubles, so a chain of rooms of decimal sizes placed `left-of` or
 * `above` one another ends a step off the edge it stands against. Every reader that compares edges has to
 * agree that this is one line: the tiling, a shared run, a door's wall, the walls round a `clear` room.
 *
 * The oracle is the same plan ten times as large. Its lengths are whole numbers, whose sums are exact, so it
 * has no noise to forgive: the plan must give the errors that one gives, and its walls a tenth as far along.
 */

import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint, planFromJson, planToJson } from "../src/index.js";
import { EDGE_NOISE_MM, lineKey, overlapsAlong, ownLine, sameEdge } from "../src/edge-key.js";
import { resolveAll } from "../src/resolve-full.js";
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

/** How many of a plan's rooms have a far edge that a neighbour misses by noise. */
const noisy = (src: string): number => {
  const rooms = describePlan(src).rooms.map((r) => r.bbox);
  const near = rooms.flatMap((r) => [r.x, r.y]);
  return rooms.flatMap((r) => [r.x + r.w, r.y + r.h]).filter((v) => near.some((u) => u !== v && sameEdge(u, v))).length;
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
        if (noisy(src) > 0) missed[s.dir] = (missed[s.dir] ?? 0) + 1;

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
      if (noisy(src(1)) > 0) missed++;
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
      if (noisy(src) > 0) missed++;
    }
    expect(missed).toBeGreaterThan(30);
  }, 60_000);
});

suite("the tolerance is noise, and nothing more", () => {
  it("rooms a hundredth of a millimetre apart, or into each other, are refused as before", () => {
    const src = (x: number): string =>
      plan(
        "room id=a at (0,0) size 3000x3000",
        `room id=b at (${x},0) size 3000x3000`,
        "walls from rooms exterior 200 partition 100",
      );
    expect(errors(src(3000.01))).toEqual(["E_ROOMS_NOT_TILING"]);
    expect(errors(src(2999.99))).toEqual(["E_ROOMS_OVERLAP"]);
    expect(errors(src(3000 + 2 * EDGE_NOISE_MM))).toEqual(["E_ROOMS_NOT_TILING"]);
    expect(errors(src(3000 + EDGE_NOISE_MM / 2))).toEqual([]);
  });

  it("two rooms that touch at a corner, off by noise, share no edge", () => {
    for (const y of [3000, 3000 - 1e-9, 3000 + 1e-9]) {
      const src = plan(
        "room id=a at (0,0) size 3000x3000",
        `room id=b at (3000,${y}) size 3000x3000`,
        "wall partition thickness 100 between a and b",
      );
      expect(errors(src)).toEqual(["E_WALL_BETWEEN_NOT_ADJACENT"]);
    }
  });

  it("a key changes nothing where no two values are that close, and never chains values past the tolerance", () => {
    const plain = lineKey([0, 3000, 6000.5], [3000, 6000.5]);
    expect(plain).toBe(ownLine);
    for (const v of [0, 3000, 6000.5, 1500, -7]) expect(plain(v)).toBe(v);
    // By the stored position, not the sum, whichever is less.
    expect(lineKey([10], [10 - 1e-9])(10 - 1e-9)).toBe(10);
    expect(lineKey([10], [10 + 1e-9])(10 + 1e-9)).toBe(10);
    // The pass that looks for a pair finds one on either side of any cell's edge, at any size.
    const rand = rng(3);
    for (let i = 0; i < 2000; i++) {
      const v = (rand() - 0.5) * 2 * 10 ** (1 + Math.floor(rand() * 6));
      const u = v + (rand() - 0.5) * 1.9 * EDGE_NOISE_MM;
      expect(lineKey([v, v + 500], [u])(u)).toBe(v);
      expect(lineKey([v], [v + 3 * EDGE_NOISE_MM])).toBe(ownLine);
    }
    // Steps of 0.4 of the tolerance: a line spans no more than the tolerance, so they are not all one.
    const steps = Array.from({ length: 50 }, (_, i) => i * 0.4 * EDGE_NOISE_MM);
    const key = lineKey(steps, []);
    expect(new Set(steps.map(key)).size).toBeGreaterThan(10);
    for (const v of steps) expect(sameEdge(key(v), v)).toBe(true);
    expect(overlapsAlong(0, 10, 10 - 1e-9, 20)).toBe(false);
    expect(overlapsAlong(0, 10, 9.99, 20)).toBe(true);
  });
});
