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
 *
 * RM9.288 (approved on PR #2349): garden-house, hillside-villa, townhouse, turning-stair and two-storey move. A stair's newels and handrail stand inside the
 * opening of the slab above instead of in the slab. Putting back the old railings, those of the voids beside them
 * and their `void-rail-trimmed-at-stair` rows gives the old values.
 *
 * RM9.547: courtyard-family moves. The assumed flat roof is open over its patio; no other node changes.
 * RM8.6c (2026-12-25): relational and two-bed move. A passage named after its two rooms (`open between a and b` with
 * no `id`) has its lining and casing, as one with an `id` had, except at an end where none of its wall is left. Taking
 * those nodes and their ledger rows away, with the old `opening-trim-omitted` rows back, gives the old values.
 * RM9.609 (coordinator's approval on #2477, 2026-12-26): aquarium and hexagon-pavilion move. A round wall and the walls
 * that end in it are cut at the same points, so the slivers up to 2 mm deep between their chords are gone. The code
 * without the change still gives the old values.
 * RM9.617 (coordinator's approval on #2512, 2026-12-26): aquarium moves. A straight wall runs along the rotunda where
 * the door `d_rot_n` stands, and the piece over the door is now cut at the same points as that wall: its outline gains
 * 865 mm², and the straight wall has 100 triangles for 92. The code without the change still gives the old value.
 * RM9.934 moves corner-cafe (was 91e81f0e), courtyard-family (was 2606f472), furnished-flat (was 1ceff6b5),
 * garden-house (was c3177cf2), hillside-villa (was c85de94a), practice-office (was 4ceda5de), relational (was
 * 7e362d0c). A symbol that draws its own seats is built on the top and the seats the plan draws (`symbolSeating`):
 * a `dining_table` was one top over its chairs' places, and the other seated pieces had their seats beside the
 * drawn places. Only those pieces' nodes and the ledger rows of `dining_table` (height, material) differ from the
 * old values' code.
 */
export const NO_GROUND_GLBS: Readonly<Record<string, string>> = {
  "accessible.arch": "dd40ce66d84b073ea86a0c488c074917fae024829975633d49eafd84a5ed51a3",
  // RM9.630: parallel jambs on curved doorways (was 9702bb6b).
  "aquarium.arch": "75a8c1af595da4f47578e062adabf039da704b373ca8b7f4288cc8417699c27d",
  "attached.arch": "532b189b51b5f3c579a764918ada54a68a5f92114cb6a34d3f41a08b634d894d",
  "bungalow.arch": "826f83457593a69f1e4480eb9eca46c7b9963f85891ae4bf247d761c40af7c2f",
  "classroom-block.arch": "1fadc91d41efe3e3abd97f1567c1ab6a1ba9821abae6f97a97ab3ef98ef8c94f", // RM9.510: a free wall end stops on its last point (was 1d249027). RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 2dc8654e)
  "clinic.arch": "3b6bc52dbf1862c33ebe23a82874aa2347c67682f9f65e847003d784a02573d0", // RM9.949 (was a1a61eda)
  "corner-cafe.arch": "477824006fcf52c733c09219bac7fbf230f59f9cc31dbc283e39bda631b8ed3d",
  // RM9.347: courtyard-family bedroom window moved along the wall (was 61ea6b60).
  "courtyard-family.arch": "06571be25d139981781fd2bb173cfd1a0007672f34bd3f56496a35f61a4b2d6e", // RM9.949 (was 7064086f)
  "courtyard-house.arch": "8b326609c7b787bdb0c5639bb1ee503a4b1e11d922f0d0494821936a39cbfffb",
  "furnished-flat.arch": "89e5381d55ef9d7fad14b2d46d27491b0dee2bbea9b7920fe5c783654f4db0fc",
  "gallery-l.arch": "1e2dd5fb5c4decdf00cb876d91ca8baabc3ead09f0af5622f465e5634bd5c388",
  "garden-house.arch": "8e42c66be9febc4280291e0e8b7efd55f0d7af41d25363d1c60c52888024ef7a",
  "garden-loft.arch": "f6b17aa0c5a8ba04df80051749060ef73f1620e1024c9e9326136df566d087e9", // RM9.438: example source edited (was 35df1af3)
  // RM9.630: parallel jambs on curved doorways (was fee83cab).
  "hexagon-pavilion.arch": "084cf55807dd9e3670ae6c1b6420522d6807e4e3140a0911a53002334b55c164", // RM9.949 (was c00a41ea); RM9.609: hexagon-pavilion's east and west partitions run into the drum (was e9cb58d9). RM9.510: a free wall end stops on its last point (was 20ae57d7).
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was a26c693c).
  "hillside-villa.arch": "2452165d923647f465a0ffd9691ab11d3a8c6b6c6fbc7e1b05acc0b246eddf3a",
  "imports.arch": "302dd35e4b6f071c1472946eff0272bf2dbe1dba541bb7774f92d0a1b075c7e8",
  // RM9.347: knob-flat bedroom window moved to the right wall (was f8855f0e).
  "knob-flat.arch": "052038a4d92c6a12106add6c1e41960a9b51d7469a459d84a133eb93dcd82d54",
  "laneway-house.arch": "12ef84dd515e8b0db179943b6f7431f16c28d8aea444d34984d1aa391699d62d",
  // RM9.630: parallel jambs on curved doorways (was db67f3e6).
  "library.arch": "9e097367e90bf49d0c4dae4f0b79df51a118883d3d59123a7b9a782733a158db",
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 94ff41ba).
  "materials.arch": "a766494b3052b344fd585d6ee1d3010f2257c6dcf719676ae651688e0f601ad7", // RM9.424: the corner of two walls is mitred (was 32608081)
  "museum-wing.arch": "a9143e0a7950b7e2fc4fee74c0d7e29ddf2f99ada0f55d4e64802c44d0c9f83c",
  "museum-wings.arch": "895de6b8c64c1783ed8a03ee4a144663bdb9de6c790f0b011b307ad575177c58",
  "museum.arch": "28614f5fd5bd9c86a035eb7f0758fb548cb18e1cc828cf46c9f4ffd0b21e4ee3",
  "one-room.arch": "a179754c8a7e4c39d6b23f35a02a82444a72fa732d7360ac3ca77ee3a024a052",
  "parametric.arch": "9fc9e63fa39fb24101ab2a430201741f36b271515adf65b822d02fd120a78c58",
  "practice-office.arch": "4686b4cf71fe0a2949847abc8ea848968a2e24723aea8d4edc546d3486763f94",
  "relational.arch": "ab4141eeefb11bd1bf152bf673eb21695491ebe14c2e8bd4e70874a6f3bb01aa", // RM8.6c: a passage has its lining and casing (was 1ff31ff0)
  "remodel.arch": "3b06753d01a7a80a7cc81be03bbbb5df4c3179f66ae2ee6ec67aafe9e88a0b5e",
  "sheet-notes.arch": "fd278bf380e40ac22c3d55563b46be5b7d38f9ff4e213ab2a5e980285ea92ff4", // RM9.949 (was 8fb5ebf9)
  "studio.arch": "7a18485af7a7bdd29d138428b5519a8b2b17a4c97ceafc123a822d2f236b1642",
  "terrace-row.arch": "a5112a6c45246c0277e3f973ab62301a143bd0bd1468a6ea04d8393726a8cc1a",
  "themed.arch": "fac44c4b63f2bf89b3cb119d1fe9b481be55a7f3f6fc567e547caa427a3afb80",
  "tiny-house.arch": "38daab5fa05cfa64bed4b554ccbbe4f98445d7b6262cb160334ddeaa68ee99c4", // RM9.438: example source edited (was 5ea8711e)
  "townhouse.arch": "05dd06a6bbdeaadf29842003b09f145536ec2a88708429d02b5e2153472922fc", // RM9.949 (was 3ce046e3)
  "transit-hall.arch": "ed8dbb96bfd2033bd0890b1c7197d2757e98b9a5de0252b5ffd40adfc24a07a1",
  "turning-stair.arch": "d1bb98f3300230584fbe3d8ba6af358e46211de2d710462d7461e552c1fe3f6f",
  "two-bed.arch": "2ada28ed627f99864f9c068e94e731e5460f5a5df27f9c85e2c65fbea1e61dd8", // RM8.6c: a passage has its lining and casing (was cee1fb23)
  "two-storey.arch": "ec981e16f64c866360a43f074c668df83f66d14486ef4b178031a7a1f31090f3", // RM9.438: example source edited (was 93340a48)
  "s1-t-junction": "9e7b6fa9b9dfe6020719fa53137f4af7aa1242e41f725c35f4eb2d92e39a784b",
  "s10-angled-door": "9696edcc9b9347707b9efa4c83eeab4b255f67ba09ca0a31753804ba8dfa029d", // RM9.510: a free wall end stops on its last point (was 4e7e3b95).
  "s11-mixed-thick-low": "c94a990cc85dc2109e3f31072f7fffa34803cbb9fa17d0108a3cc0d6c9d2907e", // RM9.510: a free wall end stops on its last point (was 8b9b2f4d).
  "s2-cross": "69a45d89d0fea16ed9ef86df67419312583c32c338fbf5efd8d1907c04831389", // RM9.510: a free wall end stops on its last point (was 53c80421).
  "s3-y-60deg": "727a27a08f0a2ee1e55aab81cd47118dc2ab84d212bcffe199069e2d0344a9e9", // RM9.510: a free wall end stops on its last point (was 49d836ed).
  "s4-mixed-height": "e89966048224de4570b946583e8a11ff0f834b497256782ac892a70b3f0f2f1a",
  // RM9.630: parallel jambs on curved doorways (was 0378e085).
  "s5-door-on-arc": "529da89146631d74cf85c44d7931cb4c26b2170d4bc4dde74f031a8ed3275fd0",
  "s6-acute-20deg": "d24b30e03b4c44e325475110da02ce2d8bb1842478bd6b83306c918ac26bef45", // RM9.510: a free wall end stops on its last point (was 0ead6b09).
  "s7-collinear-diff-thickness": "cb683583ebcf0899425f0bd151d46f760199f6d667b8ad37afddd287ca1ee5a2", // RM9.510: a free wall end stops on its last point (was 7618b17b).
  "s8-duplicate-overlap": "c60e256e3cf2baf192703d5465b338ba731723b660ed489463197eec2ca25b22", // RM9.510: a free wall end stops on its last point (was 1a0d2cab).
  "s9-sliver-parallel": "b08aad24f42bd639fe03be44032537105e0b9e176bb712bbc14833ae2f56629e",
};

/**
 * The Mesh3D of every plan above and the viewer's ground plane over it (`replayPayload().ground`): the SHA-256
 * of both as JSON (card RM9.432, `test/outdoor-steps.test.ts`). None writes `steps`. Taken
 * with the package's `src/` at d26b029c4, which does not draw them; it moves as `NO_GROUND_GLBS` does.
 *
 * RM9.288 (approved on PR #2349): garden-house, hillside-villa, townhouse, turning-stair and two-storey move. A stair's newels and handrail stand inside the
 * opening of the slab above instead of in the slab. Putting back the old railings, those of the voids beside them
 * and their `void-rail-trimmed-at-stair` rows gives the old values.
 *
 * RM9.547: courtyard-family moves, its assumed flat roof open over the patio, and the ledger says so. library and
 * s1-t-junction gain one ledger row each, `roof-over-no-room`; without it both give the old values.
 * RM8.6c (2026-12-25): knob-flat, relational and two-bed move. A passage named after its two rooms (`open between a
 * and b` with no `id`) has its lining and casing, as one with an `id` had, except at an end where none of its wall is
 * left. Taking those nodes and their ledger rows away, with the old `opening-trim-omitted` rows back, gives the old
 * values. knob-flat builds what it built: none of its passage's wall is left, and only its ledger row differs.
 * RM9.609 (coordinator's approval on #2477, 2026-12-26): aquarium and hexagon-pavilion move. A round wall and the walls
 * that end in it are cut at the same points, so the slivers up to 2 mm deep between their chords are gone. The code
 * without the change still gives the old values.
 * RM9.617 (coordinator's approval on #2512, 2026-12-26): aquarium moves. A straight wall runs along the rotunda where
 * the door `d_rot_n` stands, and the piece over the door is now cut at the same points as that wall: its outline gains
 * 865 mm², and the straight wall has 100 triangles for 92. The code without the change still gives the old value.
 * RM9.934 moves corner-cafe (was ca453331), courtyard-family (was 1287abcb), furnished-flat (was ad2ae3c2),
 * garden-house (was 32123cb0), hillside-villa (was 215e4a91), practice-office (was e1852a30), relational (was
 * dfb07b55). A symbol that draws its own seats is built on the top and the seats the plan draws (`symbolSeating`):
 * a `dining_table` was one top over its chairs' places, and the other seated pieces had their seats beside the
 * drawn places. Only those pieces' nodes and the ledger rows of `dining_table` (height, material) differ from the
 * old values' code.
 */
export const NO_STEPS_MESHES: Readonly<Record<string, string>> = {
  "accessible.arch": "53ba297a17834f9c11d05417d4b91bcaf059adbe89903f29b12915db534814b6",
  // RM9.630: parallel jambs on curved doorways (was bb6335b0).
  "aquarium.arch": "5ce8dfdc1e2a5c667b14c6652e317f684dec6716c056104a11f80944403b9bc0",
  "attached.arch": "dfc566ae8baf876afd41f765f51707fbd9f199aa4707e453a50fd23693488e44",
  "bungalow.arch": "e2519e944c27868f458e35f43f9a216f24ca1b4d8b18e96f49803777ad5e2307",
  "classroom-block.arch": "89316767cd8f5425c847349786c262b38f813973f8aab3954b29bb65f743b6fd", // RM9.510: a free wall end stops on its last point (was aebc1f61). RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 3b0f7446)
  "clinic.arch": "7b59433fc361c2f9b79652e78dc59ae68b0140c438fdbda6fd731243c5d765ae", // RM9.949 (was a7e56a35)
  "corner-cafe.arch": "f40d88235eaccc66c95fb9f8bbaf7f11d26698d19c7ffc470babd03dc33d2a9a",
  // RM9.347: courtyard-family bedroom window moved along the wall (was fbe00635).
  "courtyard-family.arch": "7ce745294c8ec1ab71d594280a79d3a16929ae3717fe6e11c5ed970470b36353", // RM9.949 (was 823dc07b)
  "courtyard-house.arch": "28453e95836c5cccde64b56ed60d17ca624db1dac0862424a35795d950bbab9d",
  "furnished-flat.arch": "498f23ef58ce05821103e8c02f7a43b320342ecf6223e54f9615cf405bebc67b",
  "gallery-l.arch": "cbbee7b11b6c962918aa35d0d76cfe0a0d386c895930ffc1da4f9ac3b5ad71fa",
  "garden-house.arch": "b9b246d2e3cbf8ad7939d22154e1cc61e174aa3368f1bf7a524619d5042967cf",
  "garden-loft.arch": "84dbab25285d05d779fec2dd8d17f25906a8398a2c6d3367faf30a19d9f79bba",
  // RM9.630: parallel jambs on curved doorways (was 13663035).
  "hexagon-pavilion.arch": "1bb9d8c3e60887859ce5c26cd4ffb1c86eadcd8d6973f52d6e40777171713619", // RM9.949 (was 380eb6d8); RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 3a16b4e4). RM9.510: a free wall end stops on its last point (was dd7885d4).
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was c53be16e).
  "hillside-villa.arch": "894511ee91f9d76edd9f98254baf7152193613e6ed8aa8451f29975e63838704",
  "imports.arch": "4f2190f700290bda98d5227f95ee358eb96fb6d3b26ac4126daaabf8ba13dbca",
  // RM9.347: knob-flat bedroom window moved to the right wall (was 8e83d3de).
  "knob-flat.arch": "572ba6e5fb8071da0b95975dd236bc14816470e971863a68d6e5cdc98b5fc2c2", // RM8.6c: a ledger row alone (was b7392222)
  "laneway-house.arch": "e78858b1b5866495f7a0a54ef132c44e3a416768abb0a150f05851c13001e89d",
  // RM9.630: parallel jambs on curved doorways (was 4691e8d5).
  "library.arch": "153d25bc858c9237cda669313e019b34bd069b3185183e46545edd836b4ec43c",
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was f6726d3c).
  "materials.arch": "3582523d534d7560db554962fb5b6343379ec4be6e45621751d8435d5ea36524", // RM9.424: the corner of two walls is mitred (was 7921cee7)
  "museum-wing.arch": "8f34648eacd50c21e9e2152bfb1ca55a3532bdcea15324285c1324f9a603c4ac",
  "museum-wings.arch": "9ccc2f318828ac41ad7cc0db763da44390ae5b893bcb30532ecd9a92c24d4165",
  "museum.arch": "d21a2d5bbfbc67ecf0c48c3061603986f21c61f02d25dc7c1c4d51ba82503fd3",
  "one-room.arch": "d676cbba1460cc52f6b998a8d9234f314f42928f754114d106ed048dc93b5f45",
  "parametric.arch": "5d335059855baab6d8bf5f623e04724892ad5dbb9fdc3c53479644b90def0323",
  "practice-office.arch": "c61cf8fc6922699584430076a4982f284452e0daf0e9a65de3367c9615130c06",
  "relational.arch": "2e0517dff7404c644c6028c777ab1c7096b2a696fd368fbdf5b21d8a260ad976", // RM8.6c: a passage has its lining and casing (was 9d11c6d6)
  "remodel.arch": "ed3c657b58919b14e97e0f3c3d77330f976e98ce4ee4af40dfee95626abec83f",
  "sheet-notes.arch": "0e9a7b31919a9f639e6c98784662ddbb7abc33cb0ece69f1d7386e9c1376ec71", // RM9.949 (was 5abc4e3d)
  "studio.arch": "4bf7c9c425a909b7fba1d5194103768889c04b4da37b02b0e487a7a11de7da5d",
  "terrace-row.arch": "1f00c95aecaee640d4a2d7e8402842698e0de04089c077025aed70b7f4a0fefd",
  "themed.arch": "3ce4a1ed78d282ba29df63ec76cae5342e2ca06e660b3e5d4f0445f846d9de2e",
  "tiny-house.arch": "0caa06baa51bafd26513ba6fbcd40831400c6b8caa9a7f32415607db4ff9ef02",
  "townhouse.arch": "982fd0cabfcdc06b7b31a507a6ea7347e4b8b0e157bbbd4bd7e29382610420d6", // RM9.949 (was f0f46a6c)
  "transit-hall.arch": "b7f52edd310998acb44c74b318d9bc0306dc8009b6cbd4a0bfdb906cad96fca9",
  "turning-stair.arch": "135321e3a9ab6e0a00090f5b20cb13a16d080dfbff2825f6fccc6faf50d0ac58",
  "two-bed.arch": "1f1265d2fb7f71a4d1c25484e408a458caaa5645dc7343396f1ae60d4aa70ba1", // RM8.6c: a passage has its lining and casing (was 00738913)
  "two-storey.arch": "0f9a1048108ef3b6ddb70adb3b81371026d123bb97f8c51126f687a4499cb1d7",
  "s1-t-junction": "50d06dc0ba8c41c7c612f268b3bd85dc617a7fcd0d696b3384c18c39a5f6a436",
  "s10-angled-door": "97c5612ab4e42484512df264e0a7c4b73980aafd62ed779e529af33e4dc70356", // RM9.510: a free wall end stops on its last point (was 0d938f76).
  "s11-mixed-thick-low": "f6f04cf1be8175cb1f0bd28b640004f6e24fd943bcdd716009f4df3974e7ad91", // RM9.510: a free wall end stops on its last point (was 18b13fc4).
  "s2-cross": "accda73ff66820e2909ab69294eae158934cc568f68bfc9a633d1e3f666a5c2b", // RM9.510: a free wall end stops on its last point (was 485d6460).
  "s3-y-60deg": "788596269dff109d8ed0181b2a6341fd95e90b47121ee78e85444ee4d4827c74", // RM9.510: a free wall end stops on its last point (was 52e92a75).
  "s4-mixed-height": "efd90e8fd24cbeea245bda6403208d2c1dd3e1116c9765e58036e3101cbe8c71",
  // RM9.630: parallel jambs on curved doorways (was e9478a27).
  "s5-door-on-arc": "9d4131415ea1451313504b155f42cebd7f28562255c44ad4a457830ae14f381f",
  "s6-acute-20deg": "574a7c647a9502ad52c1397e0f3ff7605cb021b34511e19b14bf417cd5beeeb9", // RM9.510: a free wall end stops on its last point (was d5d235e5).
  "s7-collinear-diff-thickness": "36512bc6b814fa8f2e3614e9e16fefb2f7de220073b916f386602f4082314703", // RM9.510: a free wall end stops on its last point (was 3f991914).
  "s8-duplicate-overlap": "b8931bd5c0827316da6be891d72ff475104726c24e31c3e0a7a2714b68bf545d", // RM9.510: a free wall end stops on its last point (was ebac214b).
  "s9-sliver-parallel": "661d52aae644709c9d27c266dea767286fcaea3b7b9e618f8f2c1c4990b9acd7",
};
