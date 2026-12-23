/**
 * Pins read by more than one place: `test/glb.test.ts` and `scripts/prove-pack.ts`, which compares
 * the installed tarball's bytes with them.
 *
 * `PIN_GENERATOR` is the `asset.generator` the laneway digest is taken with: fixed, so a version bump
 * leaves the pin alone and a moved digest always means moved geometry or a changed writer. A real GLB
 * names the package's version (`GLB_GENERATOR`; `test/glb.test.ts` says so).
 */
export const PIN_VERSION = "0.0.0";
export const PIN_GENERATOR = `archlang-3d ${PIN_VERSION}`;
/** A Scene3D's `meta.tool` as a pin hashes it: both versions `PIN_VERSION`, so a bump of either moves no pin. */
export const PIN_TOOL = { archlang3d: PIN_VERSION, archlang: PIN_VERSION } as const;

/**
 * RM9.316 on 2a1f0a0b4. Previous SHA-256
 * 2b7c1f6f567cd46f33ac063e1a91d213c62fadec74af50a343ae52d4ce71be84
 * New SHA-256
 * 12ef84dd515e8b0db179943b6f7431f16c28d8aea444d34984d1aa391699d62d
 * Both chair stretchers move inwards. The mattress of bed_8 and
 * both chair seats shade their level caps as a single plane. Restoring the two
 * chairs' shells and main's normal weights reproduces the original GLB.
 *
 * laneway-house's GLB, SHA-256, written with `PIN_GENERATOR`. Taken on Windows / Node 24 at the commit
 * that adds the GLB writer (card A4); it moves with the Mesh3D (`LANEWAY_MESH_SHA256` in
 * `mesh.test.ts`) or the writer, and only with a reason recorded in the commit.
 *
 * Moved by card A2b (was bef25c7b…) with the Mesh3D alone: T0 furniture and the split wall bodies.
 * The writer's one change (a `wall:demolish` material) writes nothing for a plan without one.
 *
 * Moved by visual-assets cards V1–V3 (was 4bcbf8e0…) with the Mesh3D (the refined T0 furniture)
 * and the writer: a T0 piece's node now holds one primitive per material slot, material
 * `fixture:<slot>` from the shared palette (`src/materials.ts`). A node without slotted shells is
 * written as before: laneway's GLB with its furniture nodes removed hashes to 5d21c0d4… before and
 * after. 47 264 → 110 528 bytes.
 *
 * Moved by visual-assets cards V5/V6, red-team round 1 S3 on PR #461 (was d0c91a31…) with the
 * Mesh3D alone: the stove's oven door is now an `appliance` part with a dark `screen` window (the
 * core's `stove` material, V-D2), so its node gains an `appliance` primitive. With that stove edit
 * undone the GLB hashes to d0c91a31… exactly; the writer is unchanged.
 *
 * Moved by visual-assets card V9 (was 0b934378…) with the Mesh3D (each floor's `extras.finish`)
 * and the writer: every building material reads the one palette the viewer reads
 * (`KIND_PALETTE`, `FINISH_PALETTE`, `materials.ts`) instead of the writer's own massing colours,
 * a floor is written in `floor:<finish>` (laneway: `floor:timber`, `floor:tile`) and a window's
 * frame and glass in `window:frame` and `window:glass` (translucent, as the viewer draws it)
 * instead of one `window`. The binary chunk (every vertex and index) is byte-identical; only the
 * JSON's materials, the primitives' material indices and the three floor nodes' extras moved.
 * 111 908 → 112 436 bytes.
 *
 * Moved by product-roadmap card RM8.6 (was fe9df0cb…) with the Mesh3D: the 20 trim nodes of its
 * doors and windows (`lining`, `casing`; `reveal`, `sill`, `board`), and the three materials they
 * add (`window:reveal`, `window:sill`, `window:board`; a door's trim is written in its `door` oak).
 * The writer names a part's own material only where the shared palette has one
 * (`bodyMaterialName`); with the 20 nodes taken out of the Mesh3D the GLB hashes to fe9df0cb…
 * exactly. 112 436 → 137 844 bytes.
 *
 * Moved by RM9.6 CV13 split (PR #996, ruling RM-D73): the example source was edited, laneway-house gains
 * two chairs at its table (`chair_13`, `chair_14`) (was 73182a46…) with the Mesh3D alone: two `furniture:chair_*` nodes; the
 * writer is unchanged. Its table is named `t_dining` (was the auto id `table_6`), so the chairs can
 * face it. With those two nodes and the chair's two ledger rows taken out of the Mesh3D and the table's
 * id put back, the GLB hashes to 73182a46… exactly.
 *
 * Moved by RM9.6 CV11-examples (was 4ed1ffaa…) with the Mesh3D alone: the example source was edited
 * so the stove has a worktop abutting each side; a new `furniture:counter_15` node, and the stove
 * and sink nodes moved along the run. The writer is unchanged: the base source reproduces 4ed1ffaa…
 * exactly on this tree.
 *
 * RM8.12 (was fe3207f7…): the bed, sofa, two chairs, table and wardrobe change the vertex
 * and index data. The writer and PIN_GENERATOR are unchanged. Restoring the six previous
 * sets of shells reproduces the old GLB, including the header and material bindings.
 * Round 1 (was 3782713d…): the two pillows return to 120 mm and the four sofa feet
 * extend into the arms. Only their vertices move from 2bab91f9f. The generator stays fixed.
 * RM8.13 (was 9c6d4c75…): the new WC, basin and tray sections and the four stone
 * bevels move the vertex and index buffers. With those seven shell arrays from
 * f100a6fd5 the same writer and PIN_GENERATOR recover the old bytes.
 * RM8.14 (was 8bf4585ae131cc804a61014a2b6d14c507c633713dc31867312341e692af42f8):
 * NORMAL and crease vertices, shared accessors, local furniture coordinates with node translations,
 * and new wall, floor and fixture colours. Mesh3D is byte-identical. Writing it with the writer
 * and palette from 71772438c and the same PIN_GENERATOR recovers the previous digest.
 * RM8.14 review 1 (was 96177f35737a08b6f11e1719d0f076a4b83dd2b713c51d1e668a380dd5911e75):
 * area-weighted corner normals and the revised wall, timber and tile colours change the GLB.
 * The main digest above still reproduces from these shells with the main writer and palette.
 */
export const LANEWAY_GLB_SHA256 = "12ef84dd515e8b0db179943b6f7431f16c28d8aea444d34984d1aa391699d62d";

/**
 * The GLB of every test-corpus plan that builds (the shipped examples and the stress plans; none
 * writes `site { ground }`), SHA-256 by plan name, written with `PIN_GENERATOR` (card RM9.427,
 * `test/site-ground.test.ts`).
 *
 * Taken from `main` at 32e676491, which has none of that card: its own code built and wrote them, on
 * Node 18, 20, 22 and 24 on Linux, all four alike.
 *
 * A new or edited example: take it again from the code before the change. An intended mesh or writer
 * change: first check that the old code still gives this value, name the plans that moved and why, then
 * take it from the new code.
 */
export const NO_GROUND_GLBS: Readonly<Record<string, string>> = {
  "accessible.arch": "dd40ce66d84b073ea86a0c488c074917fae024829975633d49eafd84a5ed51a3",
  "aquarium.arch": "f103f1d7d81c56ca18e4ed10857be27feb251f3bd464fe7cc63244c700f06b4b",
  "attached.arch": "532b189b51b5f3c579a764918ada54a68a5f92114cb6a34d3f41a08b634d894d",
  "bungalow.arch": "826f83457593a69f1e4480eb9eca46c7b9963f85891ae4bf247d761c40af7c2f",
  "classroom-block.arch": "2dc8654e520081f8ae480c544fd1bfadfe70b3e7f7af306cbb603069bbacbd57",
  "clinic.arch": "a1a61eda7454e74c416b859e334c5ff1e78e52d05a5012357edd48ee9d0ca108",
  "corner-cafe.arch": "91e81f0e8f0a5b890e64a53988e9f007e776b8146d899d1e0e877174e1fa5a42",
  "courtyard-family.arch": "0be04e29fd8f1c4da96fd9fdbb62193630c65ea2cc81f37f68fabf7ff6dcdc5f",
  "courtyard-house.arch": "8b326609c7b787bdb0c5639bb1ee503a4b1e11d922f0d0494821936a39cbfffb",
  "furnished-flat.arch": "1ceff6b5164f3798e4309ffb3c767a2401da7ce26f243677bbb1ea64f3b714b2",
  "gallery-l.arch": "1e2dd5fb5c4decdf00cb876d91ca8baabc3ead09f0af5622f465e5634bd5c388",
  "garden-house.arch": "d9b4a7202721fb9dcf25eb258233d3a6df5ba4b534212f06194db88e2277b885",
  "garden-loft.arch": "f6b17aa0c5a8ba04df80051749060ef73f1620e1024c9e9326136df566d087e9", // RM9.438: example source edited (was 35df1af3)
  "hexagon-pavilion.arch": "20ae57d761cfda0ddf6aa6e9e5ed0a79198c2f5748f09a334a9192e29819c064",
  "hillside-villa.arch": "58c8321bea3880fb85048a76024b5e69b3a5844a76426011866e146adf0fb306",
  "imports.arch": "302dd35e4b6f071c1472946eff0272bf2dbe1dba541bb7774f92d0a1b075c7e8",
  "knob-flat.arch": "f8855f0e7088d2e1bc895cfb9ef6094faa8da1f87f0f4dbea970f772c641c2a0",
  "laneway-house.arch": "12ef84dd515e8b0db179943b6f7431f16c28d8aea444d34984d1aa391699d62d",
  "library.arch": "db67f3e659a180cee99d2e37617ab3f3227322f8b6ed67ace62326c0d3040c4d",
  "materials.arch": "3260808167ecfcf019b2a3999a8da1ae9348aef8c9a84d494d566515aa06904a",
  "museum-wing.arch": "a9143e0a7950b7e2fc4fee74c0d7e29ddf2f99ada0f55d4e64802c44d0c9f83c",
  "museum-wings.arch": "895de6b8c64c1783ed8a03ee4a144663bdb9de6c790f0b011b307ad575177c58",
  "museum.arch": "28614f5fd5bd9c86a035eb7f0758fb548cb18e1cc828cf46c9f4ffd0b21e4ee3",
  "one-room.arch": "a179754c8a7e4c39d6b23f35a02a82444a72fa732d7360ac3ca77ee3a024a052",
  "parametric.arch": "9fc9e63fa39fb24101ab2a430201741f36b271515adf65b822d02fd120a78c58",
  "practice-office.arch": "4ceda5de140c5c2495f6f9bfe8fb8ce34f7c24ae0530bcdad49cf6d1ace848e7",
  "relational.arch": "1ff31ff08621408ce7eaaca1bb6f1e478b800590d76a412f674f0358a2f240aa",
  "remodel.arch": "3b06753d01a7a80a7cc81be03bbbb5df4c3179f66ae2ee6ec67aafe9e88a0b5e",
  "sheet-notes.arch": "8fb5ebf9aca6be8b8dbe9433b64633539026ed11e169ed5eff7132aaefdc1b0d",
  "studio.arch": "7a18485af7a7bdd29d138428b5519a8b2b17a4c97ceafc123a822d2f236b1642",
  "terrace-row.arch": "a5112a6c45246c0277e3f973ab62301a143bd0bd1468a6ea04d8393726a8cc1a",
  "themed.arch": "fac44c4b63f2bf89b3cb119d1fe9b481be55a7f3f6fc567e547caa427a3afb80",
  "tiny-house.arch": "38daab5fa05cfa64bed4b554ccbbe4f98445d7b6262cb160334ddeaa68ee99c4", // RM9.438: example source edited (was 5ea8711e)
  "townhouse.arch": "44d64bb6f1e82caee7391f768d43b6a3a0b87404a61509175f100e47f956eeec",
  "transit-hall.arch": "ed8dbb96bfd2033bd0890b1c7197d2757e98b9a5de0252b5ffd40adfc24a07a1",
  "turning-stair.arch": "5b843d6aa80467c667afeb6cd05371d2571a6943333809c77c8aaba3d6afd900",
  "two-bed.arch": "cee1fb239eba4dc3cd9a6fa56be56f5f753d933749678317586cfa99d0f139bb",
  "two-storey.arch": "15c1b539c1ae96715efccd4f954e892374102f712c01fa423c39564a2f5f8243", // RM9.438: example source edited (was 93340a48)
  "s1-t-junction": "9e7b6fa9b9dfe6020719fa53137f4af7aa1242e41f725c35f4eb2d92e39a784b",
  "s10-angled-door": "4e7e3b954ec425d08df3256a27ac724c70d048ea23d4f7096d686e798d1bbfac",
  "s11-mixed-thick-low": "8b9b2f4da49bc2faab3fe6242e83f52f202a084673f18eab6ebc47185dfdee99",
  "s2-cross": "53c8042168de13260e2f0a08086cc61ec4c83cec39b0dad308eeafaa41d749d4",
  "s3-y-60deg": "49d836ed6ee7bd2f5cb08db19bfeb17f864e91004e30916cd1709cc46a520c37",
  "s4-mixed-height": "e89966048224de4570b946583e8a11ff0f834b497256782ac892a70b3f0f2f1a",
  "s5-door-on-arc": "0378e085cb1d29bbcdbd722639817259bf7eb494a0185845304ad3bb153f83bf",
  "s6-acute-20deg": "0ead6b0924938d71c1c0cc97e1543583fce0a35f083e298370157cc9b437e176",
  "s7-collinear-diff-thickness": "7618b17b645a99d16d6f36e5a29ec20c5f473afdc2a7c16dc9df3e9cbbe94906",
  "s8-duplicate-overlap": "1a0d2cab9f86fcf70f917c66bbd31c87bdf6bd08239caac45835e26a47d6ea66",
  "s9-sliver-parallel": "b08aad24f42bd639fe03be44032537105e0b9e176bb712bbc14833ae2f56629e",
};
