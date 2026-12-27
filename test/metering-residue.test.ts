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
    // RM9.347 adds W_BED_HEAD_AT_WINDOW to layers only. Diagnostics and work stay the same (was 681b1e4f).
    [150, 0, undefined, 11_175, "83c2a0ca63d4a10942cd55a40c15e913b429e6a661be6d19f5ed685e4941ccf2", 24_017], // W_STAIR_DIR_MISMATCH and W_DOOR_ONTO_VOID join the rules list, RM9.552 words a skipped search (was c695be5a).
    // RM9.347 adds W_BED_HEAD_AT_WINDOW to layers only. Diagnostics and work stay the same (was ee4097b2).
    [130, 13, 100, 6_782, "579e0816554bb83887cac19aeec2e2c8e79877d40b6573cad632081e9185f974", 17_002], // W_STAIR_DIR_MISMATCH and W_DOOR_ONTO_VOID join the rules list (was 24eaf679).
    // RM9.347 adds W_BED_HEAD_AT_WINDOW to layers only. Diagnostics and work stay the same (was be8baa2a).
    [100, 7, undefined, 4_950, "10e14101632c5ccdd54c93394eda57109018e651dad31e954ed5fe7284c48e69", 10_917], // W_STAIR_DIR_MISMATCH and W_DOOR_ONTO_VOID join the rules list (was 60bf9848).
    // RM9.347 adds W_BED_HEAD_AT_WINDOW to layers only. Diagnostics and work stay the same (was a7ad6292).
    [40, 450, undefined, 79, "ee10daf3366d9b5fa6b1ec9d60271c5017e11a2591331938b0393e3d45a94846", 1_234], // W_STAIR_DIR_MISMATCH and W_DOOR_ONTO_VOID join the rules list (was d0b69741).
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
    // RM9.347 adds W_BED_HEAD_AT_WINDOW to layers only. Diagnostics and work stay the same (was 34dfef6a).
    [60, 0, 4, 1_770, "bbea0d752c03b09af1e960434bc445284dd28af294adabfb9b59f6f28a885a4d", 13_113], // W_STAIR_DIR_MISMATCH and W_DOOR_ONTO_VOID join the rules list (was d108adc7).
    // RM9.347 adds W_BED_HEAD_AT_WINDOW to layers only. Diagnostics and work stay the same (was b8e30eb9).
    [60, 7, 6, 1_770, "3ca96401a874250dece66cfa0b59406195bd570b17e77116214d0640f22631bb", 13_133], // W_STAIR_DIR_MISMATCH and W_DOOR_ONTO_VOID join the rules list (was f77fe21f).
    // RM9.347 adds W_BED_HEAD_AT_WINDOW to layers only. Diagnostics and work stay the same (was 06edf60c).
    [150, 0, 4, 11_175, "c03fa0eb4cb7577e1e4bd532add14cf7fbafd1b91b46eeed21f762e8d3133c14", 58_245], // W_STAIR_DIR_MISMATCH and W_DOOR_ONTO_VOID join the rules list, RM9.552 words a skipped search (was 0c14cdd6).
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
