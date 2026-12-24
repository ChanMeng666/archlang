/**
 * The size of `describe --facts depends` (card RM9.506). Every piece an authored wall cuts a derived
 * run into lists the same rooms and the same cutting walls, and every element of a loop body the same
 * names, so the rows repeated their lists: 2,498 cuts printed 6.2 million ids. Each list is charged to
 * the step budget before it is made, one step per character printed; a row it cannot pay for says so,
 * and `impact` and the keep facts read such a row as unknown, never as one that depends on nothing.
 */
import { describe as suite, expect, it } from "vitest";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { type DependsFacts, describe, impact } from "../src/index.js";

const seq = (n: number, f: (i: number) => string): string => Array.from({ length: n }, (_, i) => f(i)).join("");

/** A room whose top edge `n` authored walls stand on, so the derived ring is cut into `n` pieces. */
const cutStorey = (n: number, height = 4000): string =>
  `  walls from rooms exterior 200 partition 100\n  room id=a at (0,0) size ${n * 400 + 400}x${height}\n${seq(
    n,
    (i) => `  wall exterior thickness 200 { (${i * 400 + 200},0) (${i * 400 + 300},0) }\n`,
  )}`;
const cut = (n: number, height?: number): string => `plan "cut" {\n  units mm\n${cutStorey(n, height)}}\n`;

const NAMES = 200;
const sameNames = `max(${Array.from({ length: NAMES }, (_, i) => `a_long_enough_name_${i}`).join(", ")})`;
/** 2,500 walls that each read the same 200 names, then a wall that reads them too, and a roof. */
const repeated = `plan "loop" {
  units mm
${seq(NAMES, (i) => `  let a_long_enough_name_${i} = 0\n`)}  for i in 0..2500 { wall partition thickness 100 { (${sameNames} + i * 500, 0) (i * 500, 1000) } }
  wall exterior id=ring thickness 200 { (0,5000) (9000,5000) (9000,9000) (0,9000) close }
  let W = 7000
  wall partition id=z thickness 100 { (W + ${sameNames}, 5000) (W, 9000) }
  room id=r at (0,5000) size 9000x4000
  roof overhang 500 wall ring
  keep fixed r.left at 0
  keep fixed z at 7000
}
`;

const facts = (src: string): DependsFacts => {
  const s = describe(src, { facts: ["depends"] });
  expect(s.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return s.depends!;
};
const rowsOf = (f: DependsFacts) => [...f.elements, ...f.derived_walls];
/** The characters a list prints: what its row is charged. */
const chars = (xs: readonly string[]): number => xs.reduce((n, x) => n + x.length + 3, 0);
const listed = (f: DependsFacts): number =>
  rowsOf(f).reduce((n, r) => n + chars(r.on) + chars(r.params) + ("axes" in r ? chars(r.axes) : 0), 0);

suite("the depends lists are bounded", () => {
  it("a run cut into many pieces: the lists stay in the budget and the rest are named", { timeout: 30_000 }, () => {
    const n = 1249;
    const f = facts(cut(n));
    expect(f.omitted).toBe("budget");
    expect(f.derived_walls).toHaveLength(n);
    const full = f.derived_walls.filter((r) => !r.omitted);
    const left = f.derived_walls.filter((r) => r.omitted);
    expect(full.length).toBeGreaterThan(0);
    expect(left.length).toBeGreaterThan(0);
    // A listed row is whole: the room and every cutting wall, never a shortened list.
    for (const r of full) expect(r.on).toHaveLength(n + 1);
    for (const r of left) expect(r).toEqual({ name: r.name, on: [], params: [], omitted: "budget" });
    // The budget is spent, not merely respected: one more row would not have fitted.
    expect(listed(f)).toBeLessThanOrEqual(MAX_EVAL_STEPS);
    expect(listed(f) + chars(full[0]!.on)).toBeGreaterThan(MAX_EVAL_STEPS);
    expect(JSON.stringify(f).length).toBeLessThan(2 * MAX_EVAL_STEPS);
  });

  it("a plan inside the budget has no `omitted`, and lists every piece in full", () => {
    const n = 200;
    const f = facts(cut(n));
    expect(JSON.stringify(f)).not.toContain("omitted");
    expect(f.derived_walls).toHaveLength(n);
    for (const r of f.derived_walls) expect(r.on).toHaveLength(n + 1);
  });

  it("the storeys share one budget, in level order", { timeout: 30_000 }, () => {
    const s = describe(
      `plan "two" {\n  units mm\n  level 1 {\n${cutStorey(480)}  }\n  level 2 {\n${cutStorey(480)}  }\n}\n`,
      {
        facts: ["depends"],
      },
    );
    const [low, high] = s.levels!.map((l) => l.depends!);
    expect(low!.omitted).toBeUndefined();
    expect(high!.omitted).toBe("budget");
    expect(listed(low!) + listed(high!)).toBeLessThanOrEqual(MAX_EVAL_STEPS);
    expect(s.depends).toEqual(low);
  });

  it("a loop's walls: a roof keeps its host, and a keep never claims to be locked", { timeout: 30_000 }, () => {
    const f = facts(repeated);
    expect(f.omitted).toBe("budget");
    expect(listed(f)).toBeLessThanOrEqual(MAX_EVAL_STEPS);
    expect(f.elements.find((r) => r.id === "z")).toEqual({
      id: "z",
      kind: "wall",
      on: [],
      params: [],
      axes: [],
      omitted: "budget",
    });
    expect(f.elements.find((r) => r.kind === "roof")!.hostWallId).toBe("ring");
    const [room, wall] = f.keeps!;
    expect(room).toMatchObject({ constrains: [], locked: true });
    expect(room!.constrains_omitted).toBeUndefined();
    expect(wall!.constrains_omitted).toBe("budget");
    expect(wall!.locked).toBeUndefined();
  });
});

suite("impact reads an omitted row as unknown", () => {
  it("names each derived wall whose list was left out, by its phrase", { timeout: 30_000 }, () => {
    const r = impact(cut(700), cut(700, 4400));
    expect(r.ok).toBe(true);
    const left = facts(cut(700, 4400)).derived_walls.filter((x) => x.omitted);
    expect(left.length).toBeGreaterThan(0);
    const unknown = r.unknown!.filter((u) => u.side === "after");
    expect(unknown).toHaveLength(left.length);
    for (const u of unknown) {
      expect(u).toMatchObject({ kind: "wall", reason: "budget", derived: true });
      expect(u.id).toContain("exterior wall derived from the rooms");
    }
    expect(JSON.stringify(r.unknown)).not.toContain("~");
    expect(r.summary.join("\n")).toContain("not listed (step budget exhausted), so what it depends on is unknown");
  });

  it("an element whose names were left out is unknown, not silently unchanged", { timeout: 30_000 }, () => {
    // The largest of the names stays 0, so no wall moves.
    const r = impact(repeated, repeated.replace("a_long_enough_name_7 = 0", "a_long_enough_name_7 = -5"));
    expect(r.ok).toBe(true);
    expect(r.lets.map((l) => l.name)).toContain("a_long_enough_name_7");
    // The walls listed are held by the changed name; those left out are unknown. None is neither.
    const said = new Set([...r.held, ...r.unknown!].map((x) => x.id));
    const walls = facts(repeated).elements.filter((e) => e.kind === "wall" && e.id !== "ring");
    expect(walls.filter((w) => !said.has(w.id))).toEqual([]);
    expect(r.unknown!.find((u) => u.id === "z")).toEqual({ id: "z", kind: "wall", reason: "budget", side: "after" });
    expect(r.held.some((h) => h.id === "z")).toBe(false);
  });

  it("a plan inside the budget has no `unknown`", () => {
    expect(impact(cut(100), cut(100, 4400)).unknown).toBeUndefined();
  });
});
