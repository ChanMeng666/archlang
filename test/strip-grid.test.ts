/** RM9.562 — a `strip` on a `grid`: each room stands against the snapped edge of the one before. */

import { resolve } from "../src/resolve-full.js";
import { describe, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { parse } from "../src/parser.js";
import { snapToGrid } from "../src/num-format.js";
import type { RRoom } from "../src/ir.js";

const resolved = (src: string) => resolve(parse(src).plan!);
const roomsOf = (src: string): RRoom[] => resolved(src).ir.elements.filter((e): e is RRoom => e.kind === "room");
/** `+ 0` folds a snapped `-0` into `0`: a strip adds to its origin, a written `at (-40,0)` does not. */
const geom = (src: string) => roomsOf(src).map((r) => [r.id, r.at.x + 0, r.at.y + 0, r.size.w, r.size.h]);
/** `describe()` but for `freedom`, which says how a room was WRITTEN (`strip`, `relational`, `absolute`). */
const facts = (src: string): string => {
  const { freedom: _written, ...rest } = describePlan(src) as unknown as Record<string, unknown>;
  return JSON.stringify(rest);
};
/** `lint()` without the spans, which follow the bytes of the source and not the plan. */
const findings = (src: string): string =>
  JSON.stringify(lint(src).map((d) => [d.severity, d.code, d.message, d.hints]));
const codes = (src: string): string[] => compile(src, { noCache: true }).diagnostics.map((d) => d.code ?? "");

/** mulberry32: a fixed seed, so the same 300 plans every run. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Dir = "right" | "left" | "down" | "up";
const REL: Record<Dir, string> = { right: "right-of", left: "left-of", down: "below", up: "above" };

interface Case {
  grid: number;
  dir: Dir;
  ox: number;
  oy: number;
  gap: number;
  cross: number;
  rooms: Array<{ main: number; cross?: number }>;
}

/** The compiler's own snap rule (`resolveBody`, `src/ir.ts`), for the one corner the test must write. */
const snapTo = (g: number) => (v: number) => snapToGrid(v, g);

function stripSrc(c: Case, tail = ""): string {
  const horiz = c.dir === "right" || c.dir === "left";
  const rooms = c.rooms
    .map((r, i) => `    room id=r${i} size ${r.main}${r.cross !== undefined ? `x${r.cross}` : ""} label "R${i}"`)
    .join("\n");
  return `plan "P" {\n${c.grid > 0 ? `  grid ${c.grid}\n` : ""}  strip ${c.dir} at (${c.ox},${c.oy}) gap ${c.gap} ${horiz ? "height" : "width"} ${c.cross} {\n${rooms}\n  }\n${tail}}`;
}

/** The same rooms written one by one: the first `at` the origin, each later one against the one before. */
function relationalSrc(c: Case, tail = ""): string {
  const horiz = c.dir === "right" || c.dir === "left";
  const snap = snapTo(c.grid);
  const wh = (r: { main: number; cross?: number }) => {
    const cross = r.cross ?? c.cross;
    return horiz ? { w: r.main, h: cross } : { w: cross, h: r.main };
  };
  const lines = c.rooms.map((r, i) => {
    const { w, h } = wh(r);
    if (i > 0) return `  room id=r${i} ${REL[c.dir]} r${i - 1} gap ${c.gap} size ${w}x${h} label "R${i}"`;
    // `left`/`up` end ON the snapped origin, as `left-of`/`above` an edge there would.
    const x = c.dir === "left" ? snap(c.ox) - snap(w) : c.ox;
    const y = c.dir === "up" ? snap(c.oy) - snap(h) : c.oy;
    return `  room id=r0 at (${x},${y}) size ${w}x${h} label "R0"`;
  });
  return `plan "P" {\n${c.grid > 0 ? `  grid ${c.grid}\n` : ""}${lines.join("\n")}\n${tail}}`;
}

/** The closed form a strip had before RM9.562: the running sum of the written extents. */
function runningSumSrc(c: Case, tail = ""): string {
  const horiz = c.dir === "right" || c.dir === "left";
  let offset = 0;
  const lines = c.rooms.map((r, i) => {
    const cross = r.cross ?? c.cross;
    const w = horiz ? r.main : cross;
    const h = horiz ? cross : r.main;
    const x = c.dir === "right" ? c.ox + offset : c.dir === "left" ? c.ox - offset - r.main : c.ox;
    const y = c.dir === "down" ? c.oy + offset : c.dir === "up" ? c.oy - offset - r.main : c.oy;
    offset += r.main + c.gap;
    return `  room id=r${i} at (${x},${y}) size ${w}x${h} label "R${i}"`;
  });
  return `plan "P" {\n${c.grid > 0 ? `  grid ${c.grid}\n` : ""}${lines.join("\n")}\n${tail}}`;
}

const DIRS: readonly Dir[] = ["right", "left", "down", "up"];
const GRIDS = [0, 1, 50, 100, 300, 600] as const;

function randomCase(next: () => number, onGrid: boolean): Case {
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)]!;
  const grid = pick(GRIDS);
  const step = onGrid ? grid || 1 : 10;
  const len = (lo: number, hi: number) => Math.round((lo + next() * (hi - lo)) / step) * step || step;
  const coord = () => Math.round((next() * 8000 - 4000) / step) * step || 0;
  return {
    grid,
    dir: pick(DIRS),
    ox: coord(),
    oy: coord(),
    gap: next() < 0.5 ? 0 : len(0, 400),
    cross: len(2400, 4800),
    rooms: Array.from({ length: 1 + Math.floor(next() * 5) }, () => ({
      main: len(900, 4200),
      ...(next() < 0.2 ? { cross: len(2400, 4800) } : {}),
    })),
  };
}

describe("RM9.562 — a strip on a grid", () => {
  const strip = (dir: Dir, size: number, tail = "") => `plan "strip" {
  grid 100
  strip ${dir} at (0,0) gap 0 height 3000 {
    room id=a size ${size} label "Bath" uses bath
    room id=b size ${size} label "Store" uses storage
    room id=c size ${size} label "WC" uses wc
  }
${tail}}`;
  const WALLS = "  walls from rooms exterior 200 partition 100\n";

  it("rooms that snap down still meet (no E_ROOMS_NOT_TILING)", () => {
    expect(geom(strip("right", 1840))).toEqual([
      ["a", 0, 0, 1800, 3000],
      ["b", 1800, 0, 1800, 3000],
      ["c", 3600, 0, 1800, 3000],
    ]);
    expect(codes(strip("right", 1840, WALLS)).filter((c) => c.startsWith("E_"))).toEqual([]);
  });

  it("rooms that snap up do not overlap", () => {
    expect(geom(strip("right", 1860))).toEqual([
      ["a", 0, 0, 1900, 3000],
      ["b", 1900, 0, 1900, 3000],
      ["c", 3800, 0, 1900, 3000],
    ]);
    const cs = codes(strip("right", 1860, WALLS));
    expect(cs).not.toContain("E_ROOMS_OVERLAP");
    expect(cs).not.toContain("W_ROOM_OVERLAP");
  });

  it("`left` and `up` end on the origin, never past it", () => {
    expect(geom(strip("left", 1850))).toEqual([
      ["a", -1900, 0, 1900, 3000],
      ["b", -3800, 0, 1900, 3000],
      ["c", -5700, 0, 1900, 3000],
    ]);
    expect(codes(strip("left", 1850))).not.toContain("W_ROOM_OVERLAP");
    const up = `plan "P" {\n  grid 100\n  strip up at (0,0) gap 0 width 3000 {\n    room id=a size 1850\n    room id=b size 1850\n  }\n}`;
    expect(geom(up)).toEqual([
      ["a", 0, -1900, 3000, 1900],
      ["b", 0, -3800, 3000, 1900],
    ]);
  });

  it("a `left` strip from a negative half step ends on the origin as it snaps: away from zero", () => {
    // -150 on `grid 100` is -200 (a half away from zero; it was -100 while a half went toward +∞),
    // and `a`, 1800 wide, ends on it.
    const src = `plan "P" {\n  grid 100\n  strip left at (-150,0) gap 0 height 3000 {\n    room id=a size 1800\n    room id=b size 1850\n  }\n}`;
    expect(geom(src)).toEqual([
      ["a", -2000, 0, 1800, 3000],
      ["b", -3900, 0, 1900, 3000],
    ]);
    const c: Case = {
      grid: 100,
      dir: "left",
      ox: -150,
      oy: 0,
      gap: 0,
      cross: 3000,
      rooms: [{ main: 1800 }, { main: 1850 }],
    };
    expect(geom(stripSrc(c))).toEqual(geom(relationalSrc(c)));
  });

  it("an off-grid origin and gap snap as a relational room's do", () => {
    const src = `plan "P" {\n  grid 100\n  strip right at (40,-60) gap 130 height 3000 {\n    room id=a size 1840\n    room id=b size 1860\n    room id=c size 2000\n  }\n}`;
    // a: at snap(40,-60) = (0,-100), 1800 wide. b: snap(1800+130) = 1900, 1900 wide. c: snap(3800+130) = 3900.
    expect(geom(src)).toEqual([
      ["a", 0, -100, 1800, 3000],
      ["b", 1900, -100, 1900, 3000],
      ["c", 3900, -100, 2000, 3000],
    ]);
  });

  it("a strip stays plan-level only: inside a `level` it is still E_STRIP_NEST, so no storey case exists", () => {
    const src = `plan "P" {\n  grid 100\n  level 0 "G" {\n    strip down at (0,0) gap 0 width 4000 {\n      room id=a size 2840\n    }\n  }\n}`;
    expect(codes(src)).toContain("E_STRIP_NEST");
  });

  it("300 random strips equal their rooms written `right-of`/`left-of`/`below`/`above` one another", () => {
    const next = rng(9562);
    let offGrid = 0;
    for (let i = 0; i < 300; i++) {
      const c = randomCase(next, false);
      const s = stripSrc(c);
      const r = relationalSrc(c);
      expect(geom(s), s).toEqual(geom(r));
      // The drawing too: same rooms, same order, same labels.
      expect(compile(s, { noCache: true }).svg, s).toBe(compile(r, { noCache: true }).svg);
      if (JSON.stringify(geom(s)) !== JSON.stringify(geom(runningSumSrc(c)))) offGrid++;
    }
    // The sweep is not vacuous: a large share of these plans drew differently before the card.
    expect(offGrid).toBeGreaterThan(60);
  }, 60_000);

  it("with `gap 0` consecutive rooms share an edge exactly, on any grid", () => {
    const next = rng(562);
    for (let i = 0; i < 300; i++) {
      const c = { ...randomCase(next, false), gap: 0 };
      const rooms = roomsOf(stripSrc(c));
      for (let k = 1; k < rooms.length; k++) {
        const a = rooms[k - 1]!;
        const b = rooms[k]!;
        const meet = {
          right: [a.at.x + a.size.w, b.at.x],
          left: [b.at.x + b.size.w, a.at.x],
          down: [a.at.y + a.size.h, b.at.y],
          up: [b.at.y + b.size.h, a.at.y],
        }[c.dir];
        expect(meet[0], stripSrc(c)).toBe(meet[1]);
      }
    }
  });

  it("a strip in whole millimetres, every number on the grid, is byte-identical to the running sum it was", () => {
    const next = rng(1562);
    for (let i = 0; i < 300; i++) {
      const c = randomCase(next, true);
      const s = stripSrc(c);
      const m = runningSumSrc(c);
      expect(geom(s), s).toEqual(geom(m));
      const a = compile(s, { noCache: true });
      const b = compile(m, { noCache: true });
      expect(a.svg, s).toBe(b.svg);
      expect(
        a.diagnostics.map((d) => d.code),
        s,
      ).toEqual(b.diagnostics.map((d) => d.code));
      expect(facts(s), s).toBe(facts(m));
      expect(findings(s), s).toBe(findings(m));
    }
  }, 30_000);

  it("a snapped origin of -0 is the same room as a written one (the sweep's comparison folds the sign)", () => {
    const c: Case = { grid: 100, dir: "right", ox: -40, oy: 0, gap: 0, cross: 3000, rooms: [{ main: 1800 }] };
    expect(geom(stripSrc(c))).toEqual(geom(relationalSrc(c)));
    expect(compile(stripSrc(c), { noCache: true }).svg).toBe(compile(relationalSrc(c), { noCache: true }).svg);
    expect(facts(stripSrc(c))).toBe(facts(runningSumSrc(c)));
  });

  it("without a grid, fractions add in a relational room's order: the last digit may differ from the old sum", () => {
    // 0.1 + 0.2 + 0.3 is 0.6000000000000001 added room by room, and was 0.6 as origin + (0.2 + 0.3).
    const c: Case = {
      grid: 0,
      dir: "right",
      ox: 0.1,
      oy: 0,
      gap: 0,
      cross: 3000,
      rooms: [{ main: 0.2 }, { main: 0.3 }, { main: 1000 }],
    };
    const s = stripSrc(c);
    const r = relationalSrc(c);
    expect(roomsOf(s).map((x) => x.at.x)).toEqual([0.1, 0.1 + 0.2, 0.1 + 0.2 + 0.3]);
    expect(roomsOf(runningSumSrc(c)).map((x) => x.at.x)[2]).toBe(0.6);
    // The drawing prints three decimals, so its bytes are the old ones; `describe()` prints the number whole.
    expect(compile(s, { noCache: true }).svg).toBe(compile(runningSumSrc(c), { noCache: true }).svg);
    expect(compile(s, { noCache: true }).svg).toBe(compile(r, { noCache: true }).svg);
    expect(facts(s)).toBe(facts(r).replaceAll('"placement":"relational"', '"placement":"strip"'));
    expect(facts(s)).not.toBe(facts(runningSumSrc(c)));
  });
});
