/**
 * RM9.1046: on a plan of several storeys `lint()` reads the sides of a storey's passages as far as `describe()` does.
 * The readings of every storey are paid for first; what a rule reads again with a door wider comes out of the rest.
 */
import { describe as suite, expect, it } from "vitest";
import { buildDoorAccessGraph } from "../src/analyze/access-graph.js";
import { arrivalAccess, entranceInputs } from "../src/analyze/entrance.js";
import { computeCirculation, type NavStats } from "../src/analyze/circulation.js";
import { MAX_PASSAGE_READS, passagePay, passagePinches, type PassageWork } from "../src/analyze/passage-sides.js";
import { roomBox } from "../src/analyze.js";
import { describe, lintWithCoverage } from "../src/index.js";
import { buildLintContext } from "../src/lint/context.js";
import type { RDoor } from "../src/ir.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { walkOf } from "../src/lint/standing-columns.js";
import { lintWork } from "../src/lint.js";
import { resolvePlan } from "../src/resolve-full.js";

/** The eight ways a plan can lie on its grid, as the two columns of the turn. */
const EIGHT: Array<readonly [number, number, number, number]> = [
  [1, 0, 0, 1],
  [0, 1, -1, 0],
  [-1, 0, 0, -1],
  [0, -1, 1, 0],
  [-1, 0, 0, 1],
  [0, -1, -1, 0],
  [1, 0, 0, -1],
  [0, 1, 1, 0],
];
type Lie = (typeof EIGHT)[number];
/** Where a square piece stands, by its middle. */
type Square = (x: number, y: number, side: number) => string;

/** A storey 30 m by 12 m: a hall with `stubs` short walls in it, and a bedroom behind a door `width` wide. */
function storey(
  stubs: number,
  width: number,
  lie: Lie = EIGHT[0]!,
  more: (square: Square) => string = () => "",
): string {
  const point = (x: number | string, y: number | string, off = 0): string => {
    const [a, b, c, d] = lie;
    const on = (p: number, q: number): string => `50000 + ${p} * (${x}) + ${q} * (${y})`;
    return `(${on(a, c)} - ${off}, ${on(b, d)} - ${off})`;
  };
  const ring = (y0: number, y1: number): string =>
    [point(0, y0), point(30000, y0), point(30000, y1), point(0, y1)].join(" ");
  return `
    wall id=ext exterior thickness 200 { ${ring(0, 12000)} close }
    wall id=p partition thickness 100 { ${point(0, 8000)} ${point(30000, 8000)} }
    room id=corr polygon ${ring(0, 8000)} uses hall
    room id=bed polygon ${ring(8000, 12000)} uses bedroom
    door id=front on ext at 1000 width 1000
    door id=inner on p at 29000 width ${width}
    for i in 0..${stubs} { wall partition thickness 60 { ${point("2000 + (i % 50) * 500", "1500 + floor(i / 50) * 400")} ${point("2200 + (i % 50) * 500", "1700 + floor(i / 50) * 400")} } }
    ${more((x, y, side) => `at ${point(x, y, side / 2)} size ${side}x${side}`)}`;
}

/** Short walls enough that two storeys are read within the count, and neither a third nor one of them again. */
const STUBS = 700;

/** The storeys as written, each with its level. */
const building = (...levels: Array<readonly [number, string]>): string =>
  `plan "Tower" {\n  units mm\n${levels.map(([n, body]) => `  level ${n} "L${n}" {${body}\n  }`).join("\n")}\n}`;

/** The levels whose passages went unread, in `describe()` and in `lint()`, and whether a hint went unchecked. */
function unread(src: string) {
  const facts = describe(src);
  const { coverage } = lintWithCoverage(src);
  const skipped = coverage!.families.find((f) => f.family === "circulation")!.skipped ?? [];
  const on = (reason: string): number[] => skipped.filter((s) => s.reason === reason).flatMap((s) => s.levels ?? []);
  return {
    describe: facts.levels!.filter((l) => l.circulation!.sides_omitted).map((l) => l.level),
    lint: on("plan-budget"),
    hints: on("hint-budget"),
  };
}

/** What `describe()` reads of the passages of a plan of one storey: its own model, its own count. */
function readsOfDescribe(src: string): number {
  const { ir } = resolvePlan(src, {});
  const ctx = buildLintContext(ir!, DEFAULT_RULESET, LINT_RULES);
  const graph = buildDoorAccessGraph(ctx.rooms, ctx.doors, DEFAULT_RULESET.tolMm, undefined, ctx.openings);
  const access = arrivalAccess(graph, entranceInputs(ir!, new Map(ctx.rooms.map((r) => [r.id, roomBox(r)]))));
  const stats: NavStats = { navCells: 0 };
  computeCirculation(
    ctx.rooms,
    ir!.walls,
    ctx.doors,
    ctx.openings,
    walkOf(ctx).solids,
    access,
    DEFAULT_RULESET.tolMm,
    undefined,
    [],
    [],
    [],
    { stats },
  );
  return stats.passageReads ?? 0;
}
const readsOfLint = (src: string): number => (lintWork(src) as NavStats).passageReads ?? 0;

suite("RM9.1046: one reading of the passages of every storey", () => {
  it("reads an upper storey in lint where describe does, though a door below is too narrow", {
    timeout: 30_000,
  }, () => {
    const [narrow, wide] = [storey(STUBS, 650), storey(STUBS, 1000)];
    const both = { describe: [], lint: [], hints: [1] };
    expect(unread(building([1, narrow], [2, wide]))).toEqual(both);
    // The storeys are read lowest first, whichever is written first.
    expect(unread(building([2, wide], [1, narrow]))).toEqual(both);
  });

  it("stops at the same storey in both where the plan is past the count", { timeout: 30_000 }, () => {
    const all = [1, 2, 3].map((n) => [n, storey(STUBS, n === 1 ? 650 : 1000)] as const);
    expect(unread(building(...all))).toMatchObject({ describe: [3], lint: [3] });
  });

  const LIES: Array<[string, Lie[]]> = [
    ["turned", EIGHT.slice(1, 4)],
    ["mirrored", EIGHT.slice(4)],
  ];
  it.each(LIES)("does so on a plan %s", { timeout: 30_000 }, (_, lies) => {
    for (const lie of lies) {
      const src = building([1, storey(STUBS, 650, lie)], [2, storey(STUBS, 1000, lie)]);
      const { coverage, diagnostics } = lintWithCoverage(src);
      const { skipped } = coverage!.families.find((f) => f.family === "circulation")!;
      expect([lie, skipped?.map((s) => s.reason)]).toEqual([lie, ["hint-budget"]]);
      expect(diagnostics.filter((d) => d.code === "W_PATH_TOO_NARROW").map((d) => d.level)).toEqual([1]);
    }
  });

  const columns = (square: Square): string =>
    [3000, 9000, 15000].map((x) => `column ${square(x, 4000, 300)}`).join("\n");

  /** What stands on the storey beside its short walls. */
  const PLANS: Array<[string, (square: Square) => string]> = [
    ["with nothing more", () => ""],
    ["with columns", columns],
    // The walk starts at the front door; the other door from outside is the widest of the storey.
    [
      "with a wider way in beside the front door",
      (square) => `door id=patio on ext at 59000 width 2400\n${columns(square)}`,
    ],
    // The front door is closed, so the walk is measured again with the furniture and the columns out.
    ["that furniture closes", (square) => `${columns(square)}\nfurniture cabinet ${square(1100, 1050, 1800)}`],
  ];
  it.each(PLANS)("reads as much in lint as in describe, in every lie, on a plan %s", { timeout: 30_000 }, (_, more) => {
    const reads = EIGHT.map((lie) => {
      const src = `plan "One" {\n  units mm\n${storey(20, 1000, lie, more)}\n}`;
      return [readsOfDescribe(src), readsOfLint(src)];
    });
    const [[first]] = reads as [[number]];
    expect(first).toBeGreaterThan(1000);
    expect(reads).toEqual(EIGHT.map(() => [first, first]));
  });

  it("pays for no line again to measure the walk with the furniture and the columns out", () => {
    const [, [, open], , [, closed]] = PLANS as [unknown, (typeof PLANS)[number], unknown, (typeof PLANS)[number]];
    const reads = [open, closed].map((more) => {
      const src = `plan "One" {\n  units mm\n${storey(20, 1000, undefined, more)}\n}`;
      return [describe(src).circulation!.blocked, readsOfDescribe(src), readsOfLint(src)];
    });
    // The cabinet closes the front door, so the second plan is walked twice; furniture is no side of a passage.
    expect(reads[0]![0]).toBeUndefined();
    expect(reads[1]![0]).toBeDefined();
    expect(reads[1]!.slice(1)).toEqual(reads[0]!.slice(1));
  });

  it("finds the same lines between the walls whether the columns are read with them or not", () => {
    const { ir } = resolvePlan(`plan "One" {\n  units mm\n${storey(20, 1000, undefined, columns)}\n}`, {});
    const posts = [3000, 9000, 15000].map((x) => ({ x: x + 49850, y: 53850, w: 300, h: 300 }));
    const read = (columns: typeof posts) =>
      passagePinches(
        [{ box: { x: 50000, y: 50000, w: 30000, h: 8000 }, widest: 2400 }],
        ir!.walls,
        ir!.elements.filter((e): e is RDoor => e.kind === "door"),
        columns,
        () => true,
      )![0]!;
    const all = read(posts);
    const walls = all.filter((l) => l.sides.every((s) => s.column === undefined));
    expect(walls.length).toBeGreaterThan(20);
    expect(all.length).toBeGreaterThan(walls.length);
    expect(read([])).toEqual(walls);
  });

  it("keeps the count", { timeout: 30_000 }, () => {
    expect(MAX_PASSAGE_READS).toBe(3_000_000);
    // Both storeys as they are drawn fit in it; the first again with its door wider does not, and that spends it.
    const [narrow, wide] = [storey(STUBS, 650), storey(STUBS, 1000)];
    const drawn = [narrow, wide].map((s) => readsOfDescribe(`plan "One" {\n  units mm\n${s}\n}`));
    expect(drawn[0]! + drawn[1]!).toBeLessThan(3_000_000);
    expect(readsOfLint(building([1, narrow], [2, wide]))).toBe(3_000_000);
    // What does not fit is refused, and so is everything after it.
    const work: PassageWork = {};
    const pay = passagePay(work);
    expect([pay(2_999_990), pay(10), pay(1), pay(0)]).toEqual([true, true, false, true]);
    const spent: PassageWork = {};
    const payPast = passagePay(spent);
    expect([payPast(2_999_990), payPast(11), payPast(1)]).toEqual([true, false, false]);
    expect([work.passageReads, spent.passageReads]).toEqual([3_000_000, 3_000_000]);
  });

  it("holds a room with its own door from outside to the lines its own, wider doorway lets through", () => {
    // The garden door is 840 clear (7550 to 8450) and the column by it leaves 690 to its far jamb. Every doorway the
    // walk from the street passes is 660 clear, and that walk reads no line longer.
    const plan = (x: number): string => `plan "P" {
      units mm
      north up
      site { street west }
      wall id=ext exterior thickness 200 { (0,0) (12000,0) (12000,5000) (0,5000) close }
      wall id=p partition thickness 100 { (4000,0) (4000,5000) }
      room id=liv at (0,0) size 4000x5000 label "Living" uses living
      room id=gal at (4000,0) size 8000x5000 label "Gallery" uses hall
      door id=front on ext at 33000 width 720
      door id=in at (4000,3200) width 720 wall p
      door id=garden at (8000,0) width 900 wall ext swing out
      column id=c at (${x},110) size 200x200
    }`;
    for (const src of [plan(7560), plan(8240)]) {
      const read = describe(src).circulation!.rooms.map((r) => [r.roomId, r.bottleneckClearWidthMm]);
      expect(read).toEqual([
        ["liv", 660],
        ["gal", 690],
      ]);
      const said = lintWithCoverage(src).diagnostics.filter((d) => d.code === "W_PATH_TOO_NARROW");
      expect(said.map((d) => / to (".+?" squeezes to \d+ mm)/.exec(d.message)?.[1])).toEqual([
        '"Living" squeezes to 660 mm',
        '"Gallery" squeezes to 690 mm',
      ]);
    }
  });
});
