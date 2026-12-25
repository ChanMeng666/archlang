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
const contactChars = (cs: DependsFacts["elements"][number]["contacts"]): number =>
  (cs ?? []).reduce((n, c) => n + JSON.stringify(c).length + 1, 0);
const listed = (f: DependsFacts): number =>
  rowsOf(f).reduce(
    (n, r) => n + chars(r.on) + chars(r.params) + ("axes" in r ? chars(r.axes) + contactChars(r.contacts) : 0),
    0,
  );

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

suite("the lists beside the rows are bounded too", () => {
  const long = (k: number, i: number): string => `n${i}_${"x".repeat(k)}`;

  it("contacts: rooms with long ids that many walls lie on", { timeout: 30_000 }, () => {
    const src = `plan "c" {\n  units mm\n${seq(64, (i) => `  room id=${long(1000, i)} at (${i * 1000},0) size 1000x3000\n`)}  for i in 0..1000 { wall partition thickness 100 { (0,0) (64000,0) } }\n}\n`;
    const f = facts(src);
    const walls = f.elements.filter((e) => e.kind === "wall");
    expect(f.omitted).toBe("budget");
    expect(listed(f)).toBeLessThanOrEqual(MAX_EVAL_STEPS);
    expect(JSON.stringify(f).length).toBeLessThan(2 * MAX_EVAL_STEPS);
    // A row has all its contacts or says it has none of its lists.
    for (const w of walls) expect(w.contacts?.length ?? 0).toBe(w.omitted ? 0 : 64);
    expect(walls.some((w) => w.omitted)).toBe(true);
    expect(walls.some((w) => !w.omitted)).toBe(true);
  });

  it("`constrains`: a thousand keeps on a wall that reads many names", { timeout: 30_000 }, () => {
    const src = `plan "k" {\n  units mm\n${seq(1000, (i) => `  let ${long(50, i)} = 0\n`)}  wall partition id=z thickness 100 { (max(${Array.from({ length: 1000 }, (_, i) => long(50, i)).join(", ")}), 0) (0, 1000) }\n  for i in 0..999 { keep fixed z at 0 }\n}\n`;
    const f = facts(src);
    const keeps = f.keeps!;
    expect(keeps.length).toBeGreaterThan(900);
    const full = keeps.filter((k) => !k.constrains_omitted);
    const left = keeps.filter((k) => k.constrains_omitted);
    expect(full.length).toBeGreaterThan(0);
    expect(left.length).toBeGreaterThan(0);
    for (const k of full) expect(k.constrains).toHaveLength(1000);
    for (const k of left) expect(k).toMatchObject({ constrains: [], constrains_omitted: "budget" });
    expect(keeps.some((k) => k.locked)).toBe(false);
    expect(listed(f) + keeps.reduce((n, k) => n + chars(k.constrains), 0)).toBeLessThanOrEqual(MAX_EVAL_STEPS);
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

  it("every derived wall is changed, held or unknown, and none is both held and unknown", {
    timeout: 30_000,
  }, () => {
    const n = 700;
    const r = impact(cut(n), cut(n, 4400));
    // The room is taller, so what is derived from it is changed, held or unknown: no piece is silent.
    const said = new Set([...r.changed, ...r.held].filter((x) => x.derived).map((x) => x.name));
    for (const u of r.unknown!) said.add(u.id);
    expect(said.size).toBe(n);
    const names = new Set(r.unknown!.map((u) => u.id));
    const both = r.held.filter((h) => names.has(h.name));
    expect(both).toEqual([]);
  });

  it("a chain that stops at an omitted row says so", { timeout: 30_000 }, () => {
    // The largest name grows, so every wall that reads the names moves, listed or not. The keep on `z`
    // goes, as `z` is slanted after.
    const plan = repeated.replace("  keep fixed z at 7000\n", "");
    const r = impact(plan, plan.replace("a_long_enough_name_7 = 0", "a_long_enough_name_7 = 500"));
    const omitted = new Set(r.unknown!.map((u) => u.id));
    const walls = r.changed.filter((c) => c.kind === "wall");
    expect(walls.some((c) => omitted.has(c.id!))).toBe(true);
    expect(walls.some((c) => !omitted.has(c.id!))).toBe(true);
    for (const c of walls) {
      if (omitted.has(c.id!)) expect(c, c.name).toMatchObject({ root: "unexplained", why: [], unread: "budget" });
      else {
        expect(c.root, c.name).toBe("let");
        expect(c.unread, c.name).toBeUndefined();
      }
    }
    expect(r.summary).toContain("    why: its dependencies were not listed (step budget exhausted)");
  });

  it("listed before and omitted after is unknown; omitted before and listed after is not", { timeout: 30_000 }, () => {
    // `few` pieces fit; more cuts further along the same edge make every list longer.
    const few = cut(700).replace(/size \d+x/, "size 480400x");
    const many = cut(1200).replace(/size \d+x/, "size 480400x");
    const listedIn = (src: string) =>
      new Set(
        facts(src)
          .derived_walls.filter((w) => !w.omitted)
          .map((w) => w.name),
      );
    const [a, b] = [listedIn(few), listedIn(many)];
    const onlyFew = [...a].filter((x) => !b.has(x)).length;
    expect(onlyFew).toBeGreaterThan(0);
    const omittedMany = facts(many).derived_walls.length - b.size;
    const grown = impact(few, many).unknown!;
    expect(grown.filter((u) => u.side === "after")).toHaveLength(omittedMany);
    const shrunk = impact(many, few).unknown!;
    const total = facts(few).derived_walls.length - a.size;
    expect(shrunk.filter((u) => u.side === "after")).toHaveLength(total);
    // On the before side only the pieces that are gone: a piece the after side lists is not here.
    const gone = facts(many).derived_walls.length - facts(few).derived_walls.length;
    expect(shrunk.filter((u) => u.side === "before").length).toBeLessThanOrEqual(gone);
  });

  it("an upper storey whose lists run out, as `describe` omits them", { timeout: 30_000 }, () => {
    const two = (h: number): string =>
      `plan "two" {\n  units mm\n  level 1 {\n${cutStorey(480)}  }\n  level 2 {\n${cutStorey(480, h)}  }\n}\n`;
    const after = two(4400);
    const upper = describe(after, { facts: ["depends"] }).levels![1]!.depends!;
    const left = upper.derived_walls.filter((w) => w.omitted).length;
    expect(left).toBeGreaterThan(0);
    const r = impact(two(4000), after);
    expect(r.unknown).toBeUndefined();
    const [level] = r.other_storeys!;
    expect(level!.level).toBe(2);
    expect(level!.unknown).toHaveLength(left);
    for (const u of level!.unknown!) expect(u).toMatchObject({ reason: "budget", derived: true, side: "after" });
    expect(JSON.stringify(level!.unknown)).not.toContain("~");
    expect(r.summary).toContain(`Unknown dependencies on level 2 (${left}):`);
  });

  it("two plans whose lowest storeys differ: a storey read twice is charged once", { timeout: 30_000 }, () => {
    // Level 1 is the before side's lowest, and is compared again as level 1 of the after side.
    const before = `plan "p" {\n  units mm\n  level 1 {\n${cutStorey(480)}  }\n}\n`;
    const after = `plan "p" {\n  units mm\n  level 0 {\n    room id=b at (0,0) size 3000x3000\n  }\n  level 1 {\n${cutStorey(480, 4400)}  }\n}\n`;
    const [level] = impact(before, after).other_storeys!;
    expect(level!.level).toBe(1);
    expect(level!.unknown).toBeUndefined();
  });

  it("`contacts_omitted` where a before-side wall lost its contacts, on the lowest storey and above", {
    timeout: 30_000,
  }, () => {
    const storey = (walls: number, depth: number): string =>
      `${seq(64, (i) => `    room id=n${i}_${"x".repeat(1000)} at (${i * 1000},0) size 1000x${depth}\n`)}    for i in 0..${walls} { wall partition thickness 100 { (0,0) (64000,0) } }\n`;
    const two = (walls: number, depth: number): string =>
      `plan "c" {\n  units mm\n  level 1 {\n${storey(walls, depth)}  }\n  level 2 {\n${storey(walls, depth)}  }\n}\n`;
    const line = "step budget exhausted; held may be incomplete)";
    const r = impact(two(90, 3000), two(90, 3500));
    expect(r.contacts_omitted).toBe("budget");
    expect(r.other_storeys!.map((s) => [s.level, s.contacts_omitted])).toEqual([[2, "budget"]]);
    expect(r.summary.filter((l) => l.includes(line))).toHaveLength(2);
    const few = impact(two(10, 3000), two(10, 3500));
    expect(few.contacts_omitted).toBeUndefined();
    expect(few.other_storeys!.map((s) => s.contacts_omitted)).toEqual([undefined]);
    expect(few.summary.some((l) => l.includes(line))).toBe(false);
  });

  it("a plan inside the budget has no `unknown`", () => {
    expect(impact(cut(100), cut(100, 4400)).unknown).toBeUndefined();
  });
});
