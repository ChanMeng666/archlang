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
 * An edited plan: take its value again from the code before the change. An intended change of the mesh: first check
 * that the old code still gives these, name the plans that moved and why, then take them from the new code. A new plan
 * need not be added.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sha256 } from "../../../test/helpers/digest.js";
import { adaptPlan, buildMesh } from "../src/index.js";
import { REPO, WORLD } from "./corpus.js";
import { PIN_TOOL } from "./pins.js";

const BEFORE: Readonly<Record<string, string>> = {
  "examples/garden-house.arch": "6958e6fbaf1926946ffcff9565359af0a8f6e28c3dc0bede14273e2d4a2bc7f6",
  "examples/hillside-villa.arch": "5faf6954fe5c0b277c1fd4095fcf74bcd8ff6bc02f50eea850fd956e4c0668fb",
  "examples/showcase/ferry-terminal.arch": "c384d74ee929dba311083066708d8d064e6db9c8c88fa2291bd72d81b69cdab0",
  "examples/showcase/library-pavilion.arch": "5c8fa6563e3e2fe3dab4428117195d61d6a17f6260e7f7224f706743c2708737",
  "examples/showcase/riverside-house.arch": "65ad8471d76aad2ef5503b6381174dac084cf6f20183508657660e5a15932b5b",
  "examples/showcase/row-houses.arch": "9cfc8b942ce19e5cf1695be1a669b508af3bf60bb910e05b0d55dc1aecaa0420",
  "examples/townhouse.arch": "5663672ebd32c36f5f0eccc032fa5996f523ae7130c4307a620989becd5a1393",
  "examples/turning-stair.arch": "8da1da96857b35c12500b2dbe2eb961f6262f4bf7cc09682605fbe736fae4984",
  "examples/two-storey.arch": "8bbbd0f34dcd5dc6ba84aa8c4f13d0408f85ff8bb8ae27ad019f1a15d46ebe2c",
  "test/check-set/cross-jurisdiction/uk-stair-pitch.arch":
    "47a30d52b70a1cfdaac99fcb9ea622580992bf339ee2e5c44d8f99c0d65d7842",
  "test/check-set/cross-jurisdiction/uk-stair-pitch.clean.arch":
    "fa5f381294478c344d50dcc73fc9d1f95fe536e4cd13afc699efed6d302e1b4c",
  "test/defect-corpus/circulation-privacy/door-onto-roof.arch":
    "6e457c1272184e33373dd1d50021ce595c51744981271eb76ab6330b5b2e90f5",
  "test/defect-corpus/circulation-privacy/door-onto-roof.clean.arch":
    "ee3efef717191b8524ed83cf5fd1820a73df1e395ac95bc9b0ff517e0b011931",
  "test/defect-corpus/stair-safety/head-against-wall.arch":
    "c5eb3785e5ee265c3fd112214554baf46dad7109778992626f228cb2eb6de1ac",
  "test/defect-corpus/stair-safety/head-against-wall.clean.arch":
    "0390967ea9c29b3f46c8bbedbc364f5217ca6b3dba7cace8944bfd8a107cabc3",
  "test/defect-corpus/stair-safety/next-flight.arch":
    "294845a98df80f1fa1bfd656cc0db84e163891cf08d1df90fc6662bffb2e9952",
  "test/defect-corpus/stair-safety/next-flight.clean.arch":
    "3a888e30f1488b75f2f7610916b89044848423d251372133e6cf24a9c7d078e8",
  "test/defect-corpus/stair-safety/no-void-at-head.arch":
    "2f66cd36d645e8dd2232b3120a63e2d2c4df463d6254325de6e4cd4e5433751f",
  "test/defect-corpus/stair-safety/no-void-at-head.clean.arch":
    "375c6ada295a1b4d7067374c4b84ef406041cf7784a98dad9c051c44db05320c",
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
    "895fd092edf3d59b5178f009bee322690763f24b2d70d241cb2d9baf1582b579",
  "test/fixtures/roof-planes/measured-living-room.arch":
    "e67f3d64f629dcf637fc01e06849464faf49eb1afcad02be64fabf7f11a11aea",
  "test/fixtures/section/marks.arch": "ade5c21a8af16b87d09357159131638dadd567b1bc18526825e7d6179f9e5c10",
  "test/fixtures/shared-grid/shared-grid.arch": "f9a86cf4f61102d5717a7c2a2ab267ac8b8a79ad12c9ee927b072f9f6a32f3aa",
  "test/fixtures/slab-clear/levels.arch": "d9d6a53ff6c47275a670799ac80e88e37f15f6facdc137035d1594ffc96ce106",
  "test/fixtures/storeys-eaves-overflow.arch": "9e3394065304e90b2b0800cfdf541123da1ce79b4a447fecf2588d9c760cb57b",
  "test/keep-corpus/paper.arch": "4574c7249a0a4cebb52c244bf3623749adf7b224086cff6a9bafaa9a9e469e9f",
  "test/keep-corpus/widen-after.arch": "97d40b063afb4e2563862476a4502647cc61ea6606bd800bbee0dfe08f35ccaa",
  "test/keep-corpus/widen-before.arch": "13340fc31f897084e093bc19a2920f2231453b7d52966b9beeb50effa477d988",
  "test/main-entrance-fixtures/p5-upper-terrace.arch":
    "b57a7728e52fd2d3f0e3a89e6c039995c2db3bf33856af05f1c93e016b47b8b6",
  "test/main-entrance-fixtures/q7-basement.arch": "0b701c075103a978a78bed7045e9bee08791bfbac90958e7c08c66f31c850742",
  "test/recovery-corpus/two-storey.arch": "02d1ede204231880a3eaa5d795947a54bcf1d5c641923e6f83c1571a3c53daa2",
  "test/stair-facts-fixtures/haus_winders.arch": "49d609d645cf262f32ccafd2a939d366184e1e476ab5369c222ddb7e82119e8d",
  "test/taste-corpus/r20-bath-off-the-stack.arch": "9572ef94cccc166a088992f49bb507ec9a8e88fc734c868e8e8775810d005451",
  "test/taste-corpus/r20-bath-off-the-stack.good.arch":
    "f02159bc9d93ff0c04c47f5a529e2ee63ce90138b6e7f9722ed85b70f0df1204",
  "test/title-block/h15-215-west-gwinnett.arch": "56bae054af43fb6e227970c88529bb06be08ba6793f15716323429ecd1e2b52e",
  "packages/archlang-3d/test/fixtures/outdoor/site-edges.arch":
    "098e83a7127fc2d78b1971cf6b38f617bf634ce57b3bda497954aed6ccb016f9",
  "packages/archlang-3d/test/fixtures/roofs/gable-attic.arch":
    "a7ef0b32b51e7773d291990d79bac6353194ff4e8908fa5abab1c1a27d7e8f40",
  "packages/archlang-3d/test/fixtures/roofs/main-and-wing.arch":
    "d8b7d1013c3da8779315087bb05bb659d3cf71461a782cbe67bd8a1d17fe0f37",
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

describe("the storeys of every plan without such a polygon", () => {
  it("are built as they were", () => {
    expect(Object.fromEntries(Object.keys(BEFORE).map((f) => [f, build(f).digest]))).toEqual(BEFORE);
  }, 60_000);

  // RM9.291 (#2344). Restore only the four casing tops and their single ledger row.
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
