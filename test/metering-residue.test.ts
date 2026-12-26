/**
 * What the drawing's meter and two lint loops left unmeasured or repeated (card RM9.135): the joinery
 * classification's cut index is charged for the cells it fills, before it fills them; the split's
 * straight-edge queries and `W_OPENING_OVERLAP`'s move hints do less for the same counts and the same
 * bytes.
 */
import { readFileSync } from "node:fs";
import { describe as suite, expect, it, vi } from "vitest";
import { MAX_JOINERY_WORK, meterDraw } from "../src/draw-meter.js";
import { GridIndex } from "../src/geometry/grid-index.js";
import { compile, lintWithCoverage } from "../src/index.js";
import { resolveAll } from "../src/resolve-full.js";
import { lintWork } from "../src/lint.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY, BUILTIN_RUNTIME } from "../src/registry.js";
import { drawScene } from "../src/scene-build.js";
import { NULL_WORLD } from "../src/world.js";
import { longPile, stackedOnRuns, stackedWindows, wideCuts } from "./helpers/metering-plans.js";
import { sha256 } from "./helpers/digest.js";
import { settleWorkerRpc } from "./helpers/event-loop.js";

const sha = (v: unknown): string => sha256(JSON.stringify(v));

/** One storey of `src` drawn as `compile()` draws it, under a meter whose joinery count starts at `start`. */
const drawn = (src: string, start = 0) => {
  const res = resolveAll(parse(src, BUILTIN_REGISTRY).plan!, BUILTIN_REGISTRY, NULL_WORLD);
  return meterDraw(() => {
    drawScene(res.ir, {}, BUILTIN_RUNTIME, undefined);
  }, [start, 0]);
};

suite("the cut index of the joinery's classification (card RM9.135 (1))", () => {
  // Each of the 40 wide cuts fills 1441 × 11 = 15,851 cells of an index whose cell the 41 narrow ones
  // set, and is charged those past the 160 its four edges are charged as groups.
  const WIDE = 40;
  const CELLS = 15_851;
  const FLOOR = 160;

  it("charges a cut the cells it fills past what its edges are charged", () => {
    // 65,891 before the charge, with the same drawing.
    expect(drawn(wideCuts(WIDE)).used[0]).toBe(65_891 + WIDE * (CELLS - FLOOR));
    expect(sha(compile(wideCuts(WIDE), { noCache: true }).svg)).toBe(
      "91490946808fa26f4b97ef71ef45e190061a273a83e2f97b4e6fa8c84aafb65c", // RM9.510: a free wall end stops on its last point (was 41903b65). RM1.5b: a printed negative half rounds away from zero (was 56ca8e23)
    );
  });

  it("charges it before any cell is filled", () => {
    const insert = vi.spyOn(GridIndex.prototype, "insert");
    try {
      // Room for everything but the cuts' cells: the storey is refused, and no cut was indexed.
      const m = drawn(wideCuts(WIDE), MAX_JOINERY_WORK - 100_000);
      expect(m.signal?.count).toBe(0);
      const cuts = insert.mock.calls.filter(([, item]) => typeof item === "object" && item !== null && "loop" in item);
      expect(cuts).toEqual([]);
      // With the room, every cut is indexed.
      insert.mockClear();
      expect(drawn(wideCuts(WIDE)).signal).toBeUndefined();
      expect(
        insert.mock.calls.filter(([, item]) => typeof item === "object" && item !== null && "loop" in item),
      ).toHaveLength(2 * WIDE + 1);
    } finally {
      insert.mockRestore();
    }
  });

  it("leaves an ordinary plan's count where it was", () => {
    // The corpus's most joinery (`offWall300`, `test/drawing-meter.test.ts`): its cuts fill 12 cells each.
    const offWall300 = [
      'plan "P" {',
      "  units mm",
      "  wall exterior thickness 200 { (0,0) (12000,0) (12000,6000) (0,6000) close }",
      "  for i in 0..300 { window at (3000 + i, 3000) width 900 }",
      "}",
    ].join("\n");
    expect(drawn(offWall300).used.slice(0, 3)).toEqual([2_458_404, 0, 337_396]);
    // The corpus's widest cut, 70 cells: under the floor as well.
    const dense = readFileSync(new URL("./fixtures/dense-office.arch", import.meta.url), "utf8");
    expect(drawn(dense).used.slice(0, 3)).toEqual([15_347, 0, 1_032]);
  }, 60_000);

  it("refuses a storey whose cuts alone would fill 14 million cells", async () => {
    // One compile, 33 s under coverage on the nightly runner (2026-12-25): it cannot yield inside.
    await settleWorkerRpc();
    // 900 wide cuts drew before, filling 14,277,258 cells (0.7 s and 700 MB) that nothing counted.
    const refused = compile(wideCuts(900), { noCache: true }).diagnostics.filter((d) => d.code === "E_DRAWING_LIMIT");
    expect(refused).toHaveLength(1);
  }, 120_000);
});

suite("the split's straight-edge queries (card RM9.135 (2))", () => {
  it("count what they counted and draw what they drew", () => {
    // 60 walls 100 m long over one another: every pair of long faces shares 2,000 cells.
    const src = longPile(60, 100_000);
    expect(drawn(src).used.slice(0, 3)).toEqual([103_228, 0, 144_766]);
    expect(sha(compile(src, { noCache: true }).svg)).toBe(
      "2405de7d4fb5abbe039b50efea2e79f74a051876d8e2afb09d2ad811588b8639", // RM1.5b: a printed negative half rounds away from zero (was accc3fa8)
    );
  });
});

suite("`W_OPENING_OVERLAP` over openings stacked on one run (card RM9.135 (3))", () => {
  // Each digest is `lintWithCoverage()`'s whole answer, taken with this digest on the tree before the
  // change, where every pair searched both openings' moves afresh. The first two run out of their hint
  // allowance part-way (150 windows at one place: 4,071 of the 11,175 warnings carry no move).
  const cases: Array<
    [n: number, step: number, grid: number | undefined, warnings: number, digest: string, runTests: number]
  > = [
    [150, 0, undefined, 11_175, "681b1e4f37c2f54aac81f78f1afe7167d815b92be1e1ba7c4f503a4d362426d2", 24_017], // W_STAIR_DIR_MISMATCH and W_DOOR_ONTO_VOID join the rules list, RM9.552 words a skipped search (was c695be5a).
    [130, 13, 100, 6_782, "ee4097b2bbce7d1ddd74c0c3d79dcd0007e6f8123cf94e574dd3bcb3e22552ad", 17_002], // W_STAIR_DIR_MISMATCH and W_DOOR_ONTO_VOID join the rules list (was 24eaf679).
    [100, 7, undefined, 4_950, "be8baa2a8e2017e4a209e54adbb2d474446ac15fe92eaecb7ba9179b69ec7c30", 10_917], // W_STAIR_DIR_MISMATCH and W_DOOR_ONTO_VOID join the rules list (was 60bf9848).
    [40, 450, undefined, 79, "a7ad6292973431bea612be50bd68cc14071ce26d2d55afcd0dedbac49a412b9e", 1_234], // W_STAIR_DIR_MISMATCH and W_DOOR_ONTO_VOID join the rules list (was d0b69741).
  ];
  for (const [n, step, grid, warnings, digest, runTests] of cases)
    it(`${n} windows ${step} mm apart${grid ? ` on a ${grid} mm grid` : ""} lint to the same bytes`, () => {
      const src = stackedWindows(n, step, grid);
      const r = lintWithCoverage(src);
      expect(r.diagnostics).toHaveLength(warnings);
      expect(sha(r)).toBe(digest);
      expect(lintWork(src).inLineRunTests).toBe(runTests);
    }, 30_000);

  // On a wall drawn as several runs in line, reading an opening's junctions is counted as well, once
  // for every pair it is in: the count taken on the tree before the change, as the digests are.
  const onRuns: Array<[n: number, step: number, parts: number, warnings: number, digest: string, runTests: number]> = [
    [60, 0, 4, 1_770, "34dfef6a850a1fcb09a800a15ad5563ab5c45c0c52510bfb99882e228249d8db", 13_113], // W_STAIR_DIR_MISMATCH and W_DOOR_ONTO_VOID join the rules list (was d108adc7).
    [60, 7, 6, 1_770, "b8e30eb90641b60f0e55707e94e84cf7f73f3d320e3387e29150358351dfb512", 13_133], // W_STAIR_DIR_MISMATCH and W_DOOR_ONTO_VOID join the rules list (was f77fe21f).
    [150, 0, 4, 11_175, "06edf60c63b1223ea5015c047a0846e98a954b6b2d839f40bf7991601a890af2", 58_245], // W_STAIR_DIR_MISMATCH and W_DOOR_ONTO_VOID join the rules list, RM9.552 words a skipped search (was 0c14cdd6).
  ];
  for (const [n, step, parts, warnings, digest, runTests] of onRuns)
    it(`${n} windows ${step} mm apart on a wall of ${parts} runs in line lint to the same bytes and count`, () => {
      const src = stackedOnRuns(n, step, parts);
      const r = lintWithCoverage(src);
      expect(r.diagnostics).toHaveLength(warnings);
      expect(sha(r)).toBe(digest);
      expect(lintWork(src).inLineRunTests).toBe(runTests);
    }, 30_000);

  it("stops handing out moves where a fresh search would have stopped", () => {
    const r = lintWithCoverage(stackedWindows(150, 0));
    const overlaps = r.diagnostics.filter((d) => d.code === "W_OPENING_OVERLAP");
    const bare = overlaps.filter((d) => !d.hints!.some((h) => h.startsWith("Move") || h.startsWith("No position")));
    expect(bare).toHaveLength(4_071);
    // Every warning past the first one refused is bare: the allowance is spent once, not per opening.
    expect(overlaps.indexOf(bare[0]!)).toBe(overlaps.length - bare.length);
  }, 30_000);
});
