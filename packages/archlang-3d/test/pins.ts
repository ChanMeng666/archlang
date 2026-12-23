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
 * The GLBs of every test-corpus plan that builds (the shipped examples and the stress plans; none
 * writes `site { ground }`), as one SHA-256 over the lines `<name> <GLB SHA-256>\n`, in the corpus's
 * order, written with `PIN_GENERATOR` (card RM9.427, `test/site-ground.test.ts`).
 *
 * Taken from `main` at 32e676491, which has none of that card: its own code built and wrote them, on
 * Node 18, 20, 22 and 24 on Linux, all four alike. It moves with any mesh, any example, or the writer:
 * then take it again from the code before the change, and say here what moved it.
 */
export const NO_GROUND_GLBS = {
  plans: 49,
  sha256: "8977f66613f2a9d76e5b6b122dd7ead144c45c5f6c9bfe6bf76fc1b8b3a445bf",
} as const;
