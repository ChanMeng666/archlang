/**
 * A plan without a pitched `roof polygon` over a whole room of a storey above builds the Scene3D and the Mesh3D it
 * built before card RM9.420, bit for bit (the design's "Byte identity").
 *
 * Every `.arch` file of the repository with more than one storey that builds, SHA-256 of both together with
 * `PIN_TOOL` for the versions. Taken with this test's own digest from `src/` at 8b8982b13, which has none of the card.
 * The plans edited since were taken again from `src/` at 63aee0b12, which has none of it either.
 *
 * RM9.476 (#2262, owner approval 2026-12-24): all old values reproduced on 2076bef92. Only
 * riverside-house, row-houses, both no-void-at-head plans and haus_winders move. The preview
 * raises the bottoms of the tapered treads and records slab depths in place of solid blocks.
 *
 * RM9.288 (approved on PR #2349): the nine examples with such a stair and nine test plans move. A stair's newels and handrail stand inside the
 * opening of the slab above instead of in the slab. Putting back the old railings, those of the voids beside them
 * and their `void-rail-trimmed-at-stair` rows gives the old values.
 *
 * RM9.559 (coordinator's approval, 2026-12-25): only ferry-terminal moves (was 19705f7a). Its quay stair is a dog-leg,
 * whose upper flight now has a balustrade on its inner side: 14 solids. The last post of the void's railing beside that
 * flight's head newel stands 5.5 mm further back, with the lower rail and balusters up to it. Two ledger rows are new,
 * one `stair-balustrade-over-flight` and one `void-rail-trimmed-at-stair`. Taking those four away gives the old value.
 *
 * RM9.547: shared-grid gains one ledger row, `roof-over-no-room`; without it the value is the old one. No node changes.
 * RM8.6c (2026-12-25): riverside-house (was 8e0a727e) and ferry-terminal (was f8aa42e8) move.
 * riverside-house builds what it built: only the ledger row of its passage between the living room and the kitchen
 * differs, `opening-end-bare` in place of `opening-trim-omitted`. In ferry-terminal only the quay stair's railing
 * differs, 65 solids in place of 64: the upper flight's inner handrail begins on a newel. Putting those back gives the old values.
 * RM9.557 (approved in review, 2026-12-25): all old values reproduced on e5718fcbe. Four plans move, each with the same
 * Scene3D: a lawn or planting is no longer laid into the house, so the strip of it past the wall's centreline is cut
 * and it needs no 0.5 mm lift over the slab. Each row says which surfaces.
 * ferry-terminal has both RM8.6c's change and this one: without RM9.557 it gives 0c7894f9. The two share no node and no
 * row: `L1/stair:st_quay:rail` is as RM8.6c alone builds it, `g_east` and `g_west` with their rows as RM9.557 alone does.
 *
 * RM9.558 (coordinator's approval, 2026-12-25): two plans move; 192bbca6c, without the card, still gives the old values.
 * In both the scene, every other node and every other ledger row are equal, and putting back what is named here gives
 * the old value.
 * - main-and-wing (was d8b7d101): the wing's cheek board goes on over the main wall, one solid for two, and the main
 *   wall stops 25 mm short behind it, x 5340 to 5365, at the main roof's underside. `roof:roof_1:cheek` and `wall:main`.
 * - door-onto-roof.clean (was ee3efef7): the roof terrace has a floor slab over the hall. `slab` of L2 gains one solid;
 *   `wall:shell` of L1 stops at 2800 under it out to the middle of the wall, where it went to 3000. The ledger gains
 *   `slab-under-outdoor`, and the wall's `part-stops-under-slab-above` row has the larger plan.
 *
 * RM9.609 (coordinator's approval on #2477, 2026-12-26): library-pavilion moves (was ab6590b4). Its round walls and the
 * walls that end in them are cut at the same points; the code without the change still gives the old value.
 *
 * RM9.934 moves garden-house (was 57cdd473), hillside-villa (was fccedc95), ferry-terminal (was 2ef08b12),
 * riverside-house (was b4dc6fa4), row-houses (was 33933e27). A symbol that draws its own seats is built on the top
 * and the seats the plan draws (`symbolSeating`): a `dining_table` was one top over its chairs' places, and the
 * other seated pieces had their seats beside the drawn places. Only those pieces' nodes and the ledger rows of
 * `dining_table` (height, material) differ from the old values' code.
 *
 * An edited plan: take its value again from the code before the change. An intended change of the mesh: first check
 * that the old code still gives these, name the plans that moved and why, then take them from the new code. A new plan
 * need not be added.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sha256 } from "../../../test/helpers/digest.js";
import { adaptPlan, buildMesh } from "../src/index.js";
import type { Shell } from "../src/mesh/types.js";
import { REPO, WORLD } from "./corpus.js";
import { PIN_TOOL } from "./pins.js";

const BEFORE: Readonly<Record<string, string>> = {
  "examples/garden-house.arch": "7a26d68cd9995872de2751cf415b0db1989c0648d8eb90a7282fa945a05eec2d",
  // RM9.936 (RM-D487, was fb6e8284): hillside-villa's garage is 200 mm short of two bays and says `expect`.
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was f6213747).
  "examples/hillside-villa.arch": "0e8cda9850b37e2c2591c3241515533949f9c091840dcff7330fcce1c504850c", // RM9.520: window_10 moves 28.3 mm onto its arc (was 2e07bd4d)
  "examples/showcase/ferry-terminal.arch": "3ca751269db1a6de8376362dcf7b4d03c2e90e6881798ce24e3f73ef7685a082",
  // RM9.557: lawn_1, lawn_2, lawn_3 and planting_6 stop at the outer face of the walls (was faaa0b0c).
  // RM9.630: parallel jambs on curved doorways (was bb8ae4ce).
  "examples/showcase/library-pavilion.arch": "c5048498e427f8596ec371441b508ba5fe679f0cb3acc9b67ed95f584b0311be",
  "examples/showcase/riverside-house.arch": "ee8110fc4b2e1847be4a8e7eb606d8e896187557fc477ed66b9b89be3e3c64ec", // RM9.949 (was 1b1630a0)
  // RM9.557: each house's lawn_2, and lawn_5 of the two end houses, stop at the outer face of the walls (was 6f0ead33).
  "examples/showcase/row-houses.arch": "32b6851f79eb3ee605be21890065f586255be394e8b67ed78cede7f51c4e7874",
  "examples/townhouse.arch": "9fe59dd9ede69bd61d2cb376aad51546a82c1928e8830055e6289e2ca4f0565f", // RM9.949 (was 58f14737)
  "examples/turning-stair.arch": "12414c13edf46870c23cb7f721647d34ff39f94b82cd48f7d313b2b69c8f9c62",
  "examples/two-storey.arch": "968adf6cbbfd69905b5e19f8eb25b1f2520f901a88ec03a80286c740537ae94b",
  "test/check-set/cross-jurisdiction/uk-stair-pitch.arch":
    "47a30d52b70a1cfdaac99fcb9ea622580992bf339ee2e5c44d8f99c0d65d7842",
  "test/check-set/cross-jurisdiction/uk-stair-pitch.clean.arch":
    "fa5f381294478c344d50dcc73fc9d1f95fe536e4cd13afc699efed6d302e1b4c",
  "test/defect-corpus/circulation-privacy/door-onto-roof.arch":
    "6e457c1272184e33373dd1d50021ce595c51744981271eb76ab6330b5b2e90f5",
  "test/defect-corpus/circulation-privacy/door-onto-roof.clean.arch":
    "05cc5424cb0456f7adde5eabba1d8329f849423aa3c6fa23fa3b39a490c1daca",
  "test/defect-corpus/stair-safety/head-against-wall.arch":
    "c5eb3785e5ee265c3fd112214554baf46dad7109778992626f228cb2eb6de1ac",
  "test/defect-corpus/stair-safety/head-against-wall.clean.arch":
    "0390967ea9c29b3f46c8bbedbc364f5217ca6b3dba7cace8944bfd8a107cabc3",
  "test/defect-corpus/stair-safety/next-flight.arch":
    "c73d0e8791e6e977410845903d958670103bbb4e3faf77e364a15b45583089b8",
  "test/defect-corpus/stair-safety/next-flight.clean.arch":
    "552183e42d373e1ce786147ca95eed7c394683d3da64a3d322ac58faaa0218fc",
  "test/defect-corpus/stair-safety/no-void-at-head.arch":
    "2f66cd36d645e8dd2232b3120a63e2d2c4df463d6254325de6e4cd4e5433751f",
  "test/defect-corpus/stair-safety/no-void-at-head.clean.arch":
    "efe350e6f9bdf4fce0b2ef9a722fb18b3c9ae0a8906cfc91413e41f8a44ba976",
  "test/defect-corpus/stair-safety/riser-too-high.arch":
    "20cd590292a0f05de1de81a5581f5566d7742759406fdf3d4ddacbe7252705d7",
  "test/defect-corpus/stair-safety/riser-too-high.clean.arch":
    "0a188163de78c04e5e2e2059f16ea78985e68ac857ad39493b52e991ff4ae803",
  "test/defect-corpus/stair-safety/shaft-footprint-mismatch.arch":
    "7088d8b27f24d2dc7946ac6a60946f5e5f92a32006dc55d0ddb3fca6e337a191",
  "test/defect-corpus/stair-safety/shaft-footprint-mismatch.clean.arch":
    "051b6c7bfbbb8af3f3f859d1364422b07630c0c9a92f45d430a9f9a83da7563f",
  "test/defect-corpus/stair-safety/stair-too-steep.arch":
    "c9a7876d2ba207b87919610f015f55e20e2f0e2c0bc94a1064ee74c8e3dcf31f",
  "test/defect-corpus/stair-safety/stair-too-steep.clean.arch":
    "7c19165edcbc1c6639ff2fa31418da4d1f7570987f1123caa1d23777218563e9",
  "test/defect-corpus/stair-safety/void-at-stair-head.arch":
    "b8e0457bfb92962be748e6383dc42cf6f3073cbe455bc0960ac2a85f2fab451d",
  "test/defect-corpus/stair-safety/void-at-stair-head.clean.arch":
    "ff2ac3ed17f3f344f6a73cde8b00fd1894b691198d7a52d78098c101ce2fe2ed",
  "test/fixtures/roof-planes/measured-living-room.arch":
    "e67f3d64f629dcf637fc01e06849464faf49eb1afcad02be64fabf7f11a11aea",
  "test/fixtures/section/marks.arch": "ade5c21a8af16b87d09357159131638dadd567b1bc18526825e7d6179f9e5c10",
  "test/fixtures/shared-grid/shared-grid.arch": "af0642db735c3de6c07726841a6fa5563806ac6a88edda39fc6f9758fca65b63",
  "test/fixtures/slab-clear/levels.arch": "d9d6a53ff6c47275a670799ac80e88e37f15f6facdc137035d1594ffc96ce106",
  "test/fixtures/storeys-eaves-overflow.arch": "731dcaec6ac6477fe6b85d854cf6ae6412e4343d09864d6aadb26a515e2ea8f3",
  "test/keep-corpus/paper.arch": "4574c7249a0a4cebb52c244bf3623749adf7b224086cff6a9bafaa9a9e469e9f",
  "test/keep-corpus/widen-after.arch": "97d40b063afb4e2563862476a4502647cc61ea6606bd800bbee0dfe08f35ccaa",
  "test/keep-corpus/widen-before.arch": "13340fc31f897084e093bc19a2920f2231453b7d52966b9beeb50effa477d988",
  "test/main-entrance-fixtures/p5-upper-terrace.arch":
    "ad9bccf803852a163543adafbcd403e54c1b215911fc8618ed30d29e4b3c86be",
  "test/main-entrance-fixtures/q7-basement.arch": "0b701c075103a978a78bed7045e9bee08791bfbac90958e7c08c66f31c850742",
  "test/recovery-corpus/two-storey.arch": "02d1ede204231880a3eaa5d795947a54bcf1d5c641923e6f83c1571a3c53daa2",
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 49d609d6).
  "test/stair-facts-fixtures/haus_winders.arch": "ba68f678eb5ebd4eb89c152d852b1eb3b766679df91823c72ba657d157b081e5",
  "test/taste-corpus/r20-bath-off-the-stack.arch": "0f6acd6c9c6043d608e340c6809d7e8dfbdd88a395e5dd9146cb42e306bbd227",
  "test/taste-corpus/r20-bath-off-the-stack.good.arch":
    "c76cc3c11d453ce2f45cd61a5759a4d8c7246ae3370dbaff17a09da1e6e6ac39",
  // RM8.8d: a window 0.416 mm off its slanted wall's line now cuts it right through (was 65782720; with the cut back at the opening's own point it returns).
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was d7d043c0).
  "test/title-block/h15-215-west-gwinnett.arch": "b75f227407c4112ee9dce2b2bcf12794447f4cbd2cbf08fc4eef1430e4b30843",
  // RM9.557: the lawn `under` is left out over the house; pv and tri, lifted over it, lie 0.5 mm lower (was 098e83a7).
  "packages/archlang-3d/test/fixtures/outdoor/site-edges.arch":
    "1dab5fe664620844d3e47299e6c47d38043a001d2607a3c8f16521fae614f073",
  "packages/archlang-3d/test/fixtures/roofs/gable-attic.arch":
    "a7ef0b32b51e7773d291990d79bac6353194ff4e8908fa5abab1c1a27d7e8f40",
  "packages/archlang-3d/test/fixtures/roofs/main-and-wing.arch":
    "7d9201fdabc18b4948788fbe47c934d44454371385829e894f6fac81599e2689",
  "packages/archlang-3d/test/fixtures/roofs/set-back.arch":
    "f97652959a0953d3e3b5dd9019e955bae62e445efb29f3eac73df72f4a89bc86",
  "packages/archlang-3d/test/fixtures/roofs/veranda.arch":
    "34d23cf7ccaca6533a0e65eb6debab6d168b22b86edca38f4f50c6966fe407fa",
  "packages/archlang-3d/test/fixtures/terrain/slope.arch":
    "9047a00a99976857e655208dfb0dfa9400638890f7a670babda3f9afb2b61793",
};
/** What the same code gave for the plans whose polygon now acts: a rule that never fires would keep these. */
const MOVED: Readonly<Record<string, string>> = {
  "packages/archlang-3d/test/fixtures/roofs/polygon-attic.arch":
    "1fe8cad593dbee0dbdd269294ab200bd6190cefafe5ca646ace5dc75bd862d1a",
  "packages/archlang-3d/test/fixtures/roofs/polygon-terrace.arch":
    "09b04169a7569f110782c6a728be2e37eb7da2d1582793c78be83e14c10b16bb",
  "packages/archlang-3d/test/fixtures/roofs/polygon-wing.arch":
    "d8f0aa0de8b1bb5586e6d3ea4486de7f52e77b45b7ef7826c0b6eed5f8c3c9e6",
};

function build(file: string) {
  const r = adaptPlan(readFileSync(join(REPO, file), "utf8"), { world: WORLD });
  if (!r.ok) throw new Error(`${file}: ${r.refusal.message}`);
  const scene = { ...r.scene, meta: { ...r.scene.meta, tool: PIN_TOOL } };
  const mesh = buildMesh(r.scene);
  return { scene, mesh, digest: sha256(JSON.stringify([scene, mesh])) };
}

/** RM9.558: the solids of main-and-wing's cheek board and main wall before the board went on over the wall. */
const BEFORE_BOARDS: Readonly<Record<string, { at: number; now: number; shells: Shell[] }>> = JSON.parse(
  readFileSync(join(REPO, "packages/archlang-3d/test/fixtures/roofs/main-and-wing.before-rm9558.json"), "utf8"),
);

describe("the storeys of every plan without such a polygon", () => {
  it("are built as they were", () => {
    expect(Object.fromEntries(Object.keys(BEFORE).map((f) => [f, build(f).digest]))).toEqual(BEFORE);
  }, 60_000);

  // RM9.291 (#2344). Restore only the four casing tops and their single ledger row, and RM9.558's three solids.
  // The original full scene + mesh digests also check every other solid, index and material.
  it.each([
    {
      plan: "gable-attic",
      id: "d",
      width: 90,
      proud: 20,
      old: 1066.335,
      tops: [1100000, 1100000, 1084929, 1084929],
      before: "e55cb9162069009efe0ab97f88a65dd0770c2b34dfc3f1a032e365f97381b336",
    },
    {
      plan: "main-and-wing",
      id: "d1",
      width: 56,
      proud: 16,
      old: 1967.867,
      tops: [2007279, 2049478, 2007279, 2049478],
      before: "d7fc2be340c0f34349626aaabc5a7c68eb7e23e7c0ecc060f07a5f4142b8ca5e",
    },
  ])("only the casing of $id changes in $plan", ({ plan, id, width, proud, old, tops, before }) => {
    const { scene, mesh } = build(`packages/archlang-3d/test/fixtures/roofs/${plan}.arch`);
    const casing = mesh.nodes.find((n) => n.key === `L2/door:${id}:casing`)!;
    const floor = scene.levels[0]!.elevation;
    expect(casing.shells.map((s) => Math.max(...s.positions.filter((_, i) => i % 3 === 1)) - floor)).toEqual(tops);
    for (const s of casing.shells) {
      s.positions = s.positions.map((v, i) => (i % 3 === 1 && v > floor ? floor + Math.round(old * 1000) : v));
    }
    if (plan === "main-and-wing")
      for (const [key, { at, now, shells }] of Object.entries(BEFORE_BOARDS))
        mesh.nodes.find((n) => n.key === key)!.shells.splice(at, now, ...shells);
    const row = mesh.assumptions.find((a) => a.id === id && a.field === "casing_mm")!;
    row.value = { width, proud, head: false, legs: [old, old] };
    expect(sha256(JSON.stringify([scene, mesh]))).toBe(before);
  });

  it.each(Object.entries(MOVED))("%s carries the polygon to the attic gable", (file, before) => {
    const { scene, mesh, digest } = build(file);
    expect(digest).not.toBe(before);
    const wing = file.endsWith("polygon-wing.arch");
    const carried = scene.levels[1]?.carried?.filter((c) => c.polygon);
    expect(carried).toMatchObject([{ level: 1, roof: wing ? 1 : 0, drop: 2_600_000 }]);
    expect(mesh.nodes.some((n) => n.key === "L2/roof:roof")).toBe(false);
    // 150 mm below the ridge. The wing rises 2650 mm at 45°, the other gables rise over 4150 mm at 40°.
    const ridge = wing ? 1500 + 2650 : 1300 + 4150 * Math.tan((40 * Math.PI) / 180);
    const wall = mesh.nodes.find((n) => n.key === (wing ? "L2/wall:south" : "L2/wall:east"));
    const z = wall?.shells.flatMap((s) => s.positions.filter((_, k) => k % 3 === 1)) ?? [];
    expect(Math.max(...z) / 1000).toBeCloseTo(ridge - 150, 2);
  });
});
