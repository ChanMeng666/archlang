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
import { DECIDED } from "./tables/stage-decisions.js";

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
  // RM9.347 adds W_BED_HEAD_AT_WINDOW and AF12b adds W_EXPECT_UNFULFILLED.
  // Each changes only the layer map for these plans. Keep both parents'
  // digests and the original common report, all measured from one lint run.
  const decided = Object.values(DECIDED).flat().sort();
  function expectPreviousReports(
    report: ReturnType<typeof lintWithCoverage>,
    mainDigest: string,
    branchDigest: string,
    commonDigest: string,
  ): void {
    const { W_EXPECT_UNFULFILLED, W_BED_HEAD_AT_WINDOW, ...common } = report.layers;
    expect(W_EXPECT_UNFULFILLED).toBe("drafting");
    expect(W_BED_HEAD_AT_WINDOW).toBe("validity");
    expect(Object.keys(report.layers).sort()).toEqual(decided);
    const { W_EXPECT_UNFULFILLED: _expect, ...main } = report.layers;
    const { W_BED_HEAD_AT_WINDOW: _bed, ...branch } = report.layers;
    expect(Object.keys(main).sort()).toEqual(decided.filter((code) => code !== "W_EXPECT_UNFULFILLED"));
    expect(sha({ ...report, layers: main })).toBe(mainDigest);
    expect(sha({ ...report, layers: branch })).toBe(branchDigest);
    expect(sha({ ...report, layers: common })).toBe(commonDigest);
  }

  // The first two cases run out of their hint allowance part-way (150 windows
  // at one place: 4,071 of the 11,175 warnings carry no move).
  const cases: Array<
    [
      n: number,
      step: number,
      grid: number | undefined,
      warnings: number,
      digest: string,
      mainDigest: string,
      branchDigest: string,
      commonDigest: string,
      runTests: number,
    ]
  > = [
    [
      150,
      0,
      undefined,
      11_175,
      "e4edf782e81c59ffd322e0798f875a901d7b2d05a8b215ea40775923bb5fd7ed",
      "a5c63e31e45dd34a1865d01db182a8c7d257b96cc913b4e43cad1e2ee6ba1b6a",
      "1806e71cb1f12a305e67a3e412d217c19f053aa84da57085306f7756f22c993b",
      "406b8da4d2ae49e5947d7e5570ab7c440c41d139f4dbaa8fe0c9f2baca0ecd91",
      24_017,
    ], // #2693: passage-step lint codes join the rules list (was cee3e0f5). W_STAIR_DIR_MISMATCH and W_DOOR_ONTO_VOID join the rules list, RM9.552 words a skipped search (was c695be5a).
    [
      130,
      13,
      100,
      6_782,
      "d010d7293ea47927fd71be5a760ccf660674969c6f1e5ff7192f148d10da22e2",
      "17917040e966b3b1dff614916315fb46701a3bc2de1bef52c942a2d23baa9398",
      "a417642948e397093ed867eb33288f99ce9e9e74c32fb50fe070df0cb678cfc3",
      "158042d6c89cebc933e0373ca64f3ac6356ad5d21cd3785fc8938f40e8af22c0",
      17_002,
    ], // #2693: passage-step lint codes join the rules list (was 53a9d541). W_STAIR_DIR_MISMATCH and W_DOOR_ONTO_VOID join the rules list (was 24eaf679).
    [
      100,
      7,
      undefined,
      4_950,
      "3afe45de8057083158fae0b99d823566fea6fd17ebcce8184cafd1c111d55c83",
      "b07ba811130d6f4a34129bf455cb8e4c58b2a4bb2a68ef7441c4bfc5c962a860",
      "3129d23b8f904c3299335460d34aef61252a961c56757ce5fbf357e83491a380",
      "2525d828f5feafeb86a28769c739acda7f0b4483556cdce526f9cf4d596b6595",
      10_917,
    ], // #2693: passage-step lint codes join the rules list (was 47492208). W_STAIR_DIR_MISMATCH and W_DOOR_ONTO_VOID join the rules list (was 60bf9848).
    [
      40,
      450,
      undefined,
      79,
      "68e0028d50362a3bee193940a5d170c5d7f04079ecefeec1b31992901c34abcb",
      "a62e15415775053386f869ed12eaf811fc6cb7d223d46f68f33348171487d0bf",
      "4e03024c04c1e3e2cbd45ee59892c46274605e31fbe4799951c8184a3ec99b58",
      "d788c43c0689ee507554949400025330a3e13765085edb6d8b43418111197b48",
      1_234,
    ], // #2693: passage-step lint codes join the rules list (was 0754a458). W_STAIR_DIR_MISMATCH and W_DOOR_ONTO_VOID join the rules list (was d0b69741).
  ];
  for (const [n, step, grid, warnings, digest, mainDigest, branchDigest, commonDigest, runTests] of cases)
    it(`${n} windows ${step} mm apart${grid ? ` on a ${grid} mm grid` : ""} lint to the same bytes`, () => {
      const src = stackedWindows(n, step, grid);
      const r = lintWithCoverage(src);
      expect(r.diagnostics).toHaveLength(warnings);
      expect(sha(r)).toBe(digest);
      expectPreviousReports(r, mainDigest, branchDigest, commonDigest);
      expect(lintWork(src).inLineRunTests).toBe(runTests);
    }, 30_000);

  // On a wall drawn as several runs in line, reading an opening's junctions is counted as well, once
  // for every pair it is in: the count taken on the tree before the change, as the digests are.
  const onRuns: Array<
    [
      n: number,
      step: number,
      parts: number,
      warnings: number,
      digest: string,
      mainDigest: string,
      branchDigest: string,
      commonDigest: string,
      runTests: number,
    ]
  > = [
    [
      60,
      0,
      4,
      1_770,
      "73fe7410b1835e01ce68efc7b4582f732b35e0d389c0a3d98e75061e64a82a4c",
      "e7cc7efdf3a02f9642788306deed59a11234444941bd4a9062c8284039f0f356",
      "98ed5f833c95eba233530bca3d2eb41cfb5ff9460a84bbb769b4fc57866de902",
      "7fd9d9c978cd40561b2d766887a40720e6c276aa5c85f14ff1f4de585d9e2dc8",
      13_113,
    ], // #2693: passage-step lint codes join the rules list (was 4de3a828). W_STAIR_DIR_MISMATCH and W_DOOR_ONTO_VOID join the rules list (was d108adc7).
    [
      60,
      7,
      6,
      1_770,
      "110732e7cf955c258bdd606d927e3c1e479e36bdb78bdef7fedae1091b0d7c9c",
      "312ff512fa4bc1392f926a21a5da26f7ed6006eed4b6e0862e7021e567315381",
      "e9a2330da52f0ae7e5d975b5c48d2a54386e81ccbbdf09c39b90fcf87a733f3c",
      "07c438af319718dc5ebf8e70464199a642ff13ca64c246f74eb160a282abaf2f",
      13_133,
    ], // #2693: passage-step lint codes join the rules list (was b2bd6e65). W_STAIR_DIR_MISMATCH and W_DOOR_ONTO_VOID join the rules list (was f77fe21f).
    [
      150,
      0,
      4,
      11_175,
      "fc449d07034de3a98c92c116e5ab8b2986e5861613fc053aba505693a4023085",
      "a8fbad1e0faaa8110e07638926d023f2ac6d772da2456a70bb960475864a33e5",
      "c2bfd82077bf167207097be81c5c1fdd46fce6f94bffe9dee61f02f064fba16f",
      "ab3c8c4368a86fb33cdc1dd1a6799e1e18ac600bbf8af9e888f9a0be2c1fe5d8",
      58_245,
    ], // #2693: passage-step lint codes join the rules list (was 31e7e120). W_STAIR_DIR_MISMATCH and W_DOOR_ONTO_VOID join the rules list, RM9.552 words a skipped search (was 0c14cdd6).
  ];
  for (const [n, step, parts, warnings, digest, mainDigest, branchDigest, commonDigest, runTests] of onRuns)
    it(`${n} windows ${step} mm apart on a wall of ${parts} runs in line lint to the same bytes and count`, () => {
      const src = stackedOnRuns(n, step, parts);
      const r = lintWithCoverage(src);
      expect(r.diagnostics).toHaveLength(warnings);
      expect(sha(r)).toBe(digest);
      expectPreviousReports(r, mainDigest, branchDigest, commonDigest);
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
