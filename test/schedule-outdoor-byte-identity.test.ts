/**
 * `schedule outdoor` (card RM9.80, ruling RM-D191) is opt-in. Every pin below was measured with
 * allStoreysDigestWithDiagnostics (every page's SVG, `compile().diagnostics`, `describe()`, `lint()`)
 * against `main` at 879997dc9, before the form existed, with imports rooted at each example; the
 * measurement reproduced the `test/opening-size-tags-byte-identity.test.ts` pins row for row. No shipped
 * example writes `schedule outdoor`, so none of them may move.
 *
 * The second law writes `schedule outdoor` into each example and compares it with an equal-length twin
 * that writes spaces: `lint()` and `compile().diagnostics` minus the sheet-fit warnings stay equal, and
 * `describe()` only gains `schedule_outdoor` (on the summary and each level) and, on paper, a sheet-fit
 * verdict (SR-D10: the table's rows count toward the sheet), on exactly the examples `FIT_MOVES` names.
 * Rooms, the room schedule and every total stay put.
 */
import { expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { legendLawRows } from "./helpers/legend-all-law.js";
import { ROOT } from "./helpers/rectilinear-rooms-law.js";

const pins = [
  ["examples/accessible.arch", "90db6dadceeb4c8ebda69435201a449aedb02e64e060f3a18b7c80b3b4cd9789"],
  ["examples/aquarium.arch", "8e8dd80882545c2d777c7dcbc00566e0507fd34142072d75917a60043ee14301"],
  ["examples/attached.arch", "d337c30863b6fa49153709bd8040af20ae9c909454d99f27a3466440d57c505d"],
  // RM9.299: fridge redrawn (was 53c2ffed)
  ["examples/bungalow.arch", "c83dd3aea8038ce0123b32b3c8636ca5d793b426e7d944375b810524881d0643"],
  ["examples/classroom-block.arch", "178dfe46f5ccd9d790f07dab549e1a2c9fabd0dd4347117b882d11f6aef2d5ec"], // RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 99d88f74)
  ["examples/clinic.arch", "f1544fcb815d57b85c8f9d3152404b636cf60bc0787e703d5b4eb1b2f724496e"],
  // RM9.299: fridge redrawn (was d740f0f9)
  ["examples/corner-cafe.arch", "c13be8a595eb01189d90b109d6886256e77087972108b02c8de367f5fe0139ae"],
  // RM9.299: fridge redrawn (was 651f25bc)
  // RM9.299: bunk_bed and crib redrawn (was 0710ea72)
  ["examples/courtyard-family.arch", "b296d002716fce1849ff8f73980ae532f79a06d31f877255e5b4a81a5cee63b8"],
  // RM9.299: fridge redrawn (was 889ec701)
  ["examples/courtyard-house.arch", "b9ef5206f792cf84fac58334e3cb8ec22309318c809ee5b07bf60e5509671442"],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a6c9de10)
  // RM9.299: the bidet redrawn (was 18632c5a)
  // RM9.299: vanity redrawn (was 22ab6bd0)
  ["examples/furnished-flat.arch", "35fe5e2deee006d09d928ba461ee89ae8d5360b9f2b5c5aabf11b8b7f75be8de"],
  ["examples/gallery-l.arch", "18a96064fb9da89162e146ddd18b316cb6db1b548a6eff89f186ba4ae1037bfa"],
  // RM9.133: balcony rail written out on its three free sides, none along the door (was d8193e1c)
  // RM9.299: dryer, fridge redrawn (was 0a246a2e)
  // RM9.299: the bicycle redrawn (was b23e8fb4)
  ["examples/garden-house.arch", "d2e64d738d6b768b9ffe27dd4ae6546ee1753bc4d97cac71137541683c00f68c"],
  // RM9.299: fridge redrawn (was 0e156cc7)
  ["examples/garden-loft.arch", "c3ad3303c3e595f613cc868cfb076628a6511b636c2255375db7ce16deb85965"], // RM9.438: example source edited (was 30e7c6fd)
  ["examples/hexagon-pavilion.arch", "4e8e51f9b0f7436a320f7ae8701829c73c886625ab37c942235eda2cdeb9c3c2"], // RM9.367: remove duplicate φ6000 (was 5e14cae9)
  // RM9.299: dishwasher, dryer, fridge redrawn (was bc081e81)
  ["examples/hillside-villa.arch", "96602d892eb43b05ede4aae195ed151e02c53d60a301d1f572d64884157ac6c4"],
  ["examples/imports.arch", "949341c0b02b21c01e40ff3974bc5209daeb71fb31802ffd63dec43f74ed9dfa"],
  ["examples/knob-flat.arch", "78121ce7f68f9a8fff844f0c369160855971c9e9dec82f60d8195f6ccac71658"],
  // RM9.299: fridge redrawn (was 559e9ffd)
  ["examples/laneway-house.arch", "afbaa2dcc60856e46ea56cb52b7bb12ed113c1ddf7ada559322bf9c4141c9c67"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 280a574d)
  ["examples/lib/doors.arch", "f57eaea084d2e6e62b85b8450ef96675e9f1466bea9aff24e2869f2d6f0c9804"],
  ["examples/lib/fixtures.arch", "57d6c78e2eea8451a9b32a5828f3babb24b0251cc5c3b72675b431be22b3f310"],
  ["examples/lib/furniture.arch", "adf16d60e17d76d76f092f95fb24dab4b7ba5ebaa977ed32bcc3a8eaddc7e05b"],
  // RM9.299: fridge redrawn (was 9814b7cb)
  ["examples/library.arch", "d14896a61e680552837bd3f818930faf57fbe462dd8eef32cb6c68cad0e2e5e4"], // RM9.367: remove duplicate R8000 and φ16000 (was 505c9984)
  ["examples/materials.arch", "f9fc0baaa40f452daae1f2ea0f1add0b9e227466a3ba1cfddde77bb2be90e195"], // RM9.424: the corner of two walls is mitred (was 576019fb); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 84ed2b03)
  ["examples/museum-wing.arch", "4533ff6cff3dab15d558c785314f3b72bccc72a9f49e37b5dcaab815ce5ce6b6"],
  ["examples/museum-wings.arch", "c351a53ad16aae5c3d0031b7e9a559b710494da6f63de63d2e7314a86d14d479"], // RM1.3c: museum-wings' two main leaves are one doorway (was 6ba8e1e8)
  ["examples/museum.arch", "65efe54e8fc184e91b697802cfcb2e493e8af25f78002ee8449dcc2eb3af16b3"],
  ["examples/one-room.arch", "3cb63c1c69dace44f28f1ebe13d7e334743be2234ef787cf2e831a1469cd67a5"],
  ["examples/parametric.arch", "1d1e292f3a2a718c845d8ead56c532293645b6ac5fea15506fba3e5ca8fe1cce"], // RM-D228, RM9.124 (4) B (was 9d5cc323): the example declares `paper A4 landscape`
  // RM9.299: fridge redrawn (was 1d151495)
  ["examples/practice-office.arch", "7af5a92058c6539631c4968a130dcffdb2e868f6ed6b715232d6016729ed4b1f"],
  // RM9.299: fridge redrawn (was 10e13b28)
  ["examples/relational.arch", "f6dc90078ef71c8d069b5730bd012e18ea23f5f7ba09e368c7fe5557e28dbf19"],
  // RM9.299: fridge redrawn (was 793b3090)
  ["examples/remodel.arch", "c040566daf93de50857536ae225c364cf39db157fca1bb2e719474967349f2d7"],
  ["examples/sheet-notes.arch", "4b57206ddc28314545753b20e4a1b560f48de9d4d613d29a90de924b66b34f7f"],
  // RM9.299: dishwasher, fridge redrawn (was fa34161f)
  ["examples/showcase/cafe-bakery.arch", "f3deb3986fbdd561c38aaf6cd5f3ba6e8f0002f95523eef01dbf4e1182d4e7c8"], // RM9.516: a default sill is marked `sill_default` (was 86c46b0f). RM9.438: example source edited (was 15eb6948)
  // RM9.299: condenser, dishwasher, fridge redrawn (was 4eed0e3d)
  // RM9.299: the bidet redrawn (was ce3110e0)
  // RM9.299: vanity redrawn (was 3cb8c464)
  ["examples/showcase/city-apartment.arch", "d4033d00f3cee54ebe63b34bae8cb3b6b59a11df66799a055ff562ea00cef0de"], // RM9.516: a default sill is marked `sill_default` (was cb47d9a5). RM9.438: example source edited (was 34ea0345)
  // RM9.299: dishwasher, fridge redrawn (was 008ddfd0)
  // RM9.299: the bicycle redrawn (was 310ea148)
  // RM9.299: bunk_bed and crib redrawn (was bb73aa8a)
  ["examples/showcase/courtyard-home.arch", "7e95cdd5044f924e1d532bf8495f3ff3967c29ecd445508fcf9cea9152c509df"], // RM9.516: a default sill is marked `sill_default` (was c5ad0b54). RM1.3e: the three doors onto the courtyard the house shuts in are no entrances (was 8c0e12f9). RM9.519: a double door is walked by its free leaf, five `circulation` values; its start door changes, and the kitchen route's extra 100 mm is the room's representative cell moving one along (was 95042c99). RM9.438: example source edited (was 330b8458)
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 91c3a002)
  ["examples/showcase/drafting-sheets.arch", "e219ae57f5687c0d42adfdc42bf476a0f7f78d1c57bd7403b3a0c8bbfc6c0e07"], // RM9.516: a default sill is marked `sill_default` (was b30109ef)
  [
    "examples/showcase/drafting-sheets.blueprint.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was cd4f5362)
    "c5c7c2b40e264b888cf8608c903bedcdb38b8f4383fbf0281ab15950c3a10436", // RM9.516: a default sill is marked `sill_default` (was 7f28799e)
  ],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was fce3b93f)
  ["examples/showcase/drafting-sheets.dark.arch", "5801545b5751999d6e6293ef71b1c962b38bcc13c61e9560148f80505114081a"], // RM9.516: a default sill is marked `sill_default` (was a29729b7)
  [
    "examples/showcase/drafting-sheets.materials.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 6fa2e562)
    "b421ac93eafcd5daa5b860fb927d263fc3bb9cb0f3cf49cbc849b172c4e3b90d", // RM9.516: a default sill is marked `sill_default` (was 54e75c6e)
  ],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 4678d85d)
  ["examples/showcase/drafting-sheets.mono.arch", "514bb1f4741fc4a6b4dadec4e934278cf867499220b4610498106bae5ed1c3b9"], // RM9.516: a default sill is marked `sill_default` (was ca8eedb9)
  [
    "examples/showcase/drafting-sheets.presentation.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 16efdcc4)
    "58c3bc7af9daf9eafd39bd8ce686e0cd57b8198e587cbf34b2331910a1959a86", // RM9.516: a default sill is marked `sill_default` (was df090789)
  ],
  [
    "examples/showcase/drafting-sheets.rendered.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 6aba76a8)
    "886a0e63d0ca70d06748403fb1c5255e004a0effe190fc3e5c49330e6cbc3d27", // RM9.516: a default sill is marked `sill_default` (was 6be1348e)
  ],
  [
    "examples/showcase/drafting-sheets.theme-from.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a749d4c0)
    "fab7ce4ae50bb124c0fdbaf100b0d54324af2c1be533859f02b2f614eb3db920", // RM9.516: a default sill is marked `sill_default` (was 7c4437e9)
  ],
  [
    "examples/showcase/drafting-sheets.theme-override.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was b24128d3)
    "9de93ceba458aadad6f99f12364095817f88ffb3acc3ead69510800849df5f8c", // RM9.516: a default sill is marked `sill_default` (was b87003b5)
  ],
  // RM9.299: fridge redrawn (was ae036a3e)
  ["examples/showcase/ferry-terminal.arch", "f78b325e4dbb6a96c5955b086686be42d7dd92accd7799c4623b4b69c937555b"], // RM9.516: a default sill is marked `sill_default` (was 7d660985)
  ["examples/showcase/first-room.arch", "bbf1c984ff87b61236077b584152d045d54400aed0187bc237b2159056811613"],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 835da8c9)
  ["examples/showcase/garden-cottage.arch", "6daa41ed864cfde5f0cf7beb9f89d534c43f5f5749b75625d53db6534bbdd134"], // RM9.516: a default sill is marked `sill_default` (was f071aba6)
  // RM9.299: fridge redrawn (was 8a2d4f86)
  ["examples/showcase/garden-courtyard.arch", "5845f0d3682e756f0c48a8d9cfb283dbee2e38d79e1c9e9be35c3728323e1b82"],
  // RM9.299: fridge redrawn (was a334e747)
  ["examples/showcase/health-centre.arch", "067cdd63786ca4f7a3cd0696f88e3237a11c9612dcb71e426d3c213f8d8db547"], // RM9.516: a default sill is marked `sill_default` (was 5bcb330a)
  // RM9.133: balcony rail written out on its three free sides, none along the door (was a84c5015)
  // RM9.299: dishwasher, fridge redrawn (was d3cf8af6)
  ["examples/showcase/kit-of-parts.arch", "50de1864dd0a5dbf282c359c2d6ea54ed2a49a55afd6faf4d4a28fd7ffd79eb0"], // RM9.516: a default sill is marked `sill_default` (was 4c4b7093)
  // RM9.133: balcony rail written out on its three free sides, none along the door (was a84c5015)
  // RM9.299: dishwasher, fridge redrawn (was d3cf8af6)
  ["examples/showcase/kit-of-parts.inline.arch", "50de1864dd0a5dbf282c359c2d6ea54ed2a49a55afd6faf4d4a28fd7ffd79eb0"], // RM9.516: a default sill is marked `sill_default` (was 4c4b7093)
  ["examples/showcase/lib/bathrooms.arch", "3a82849517b2be87feaacf26f839adb6cc2a4ce37dc5ce0f48b50fc5be1b2dab"],
  ["examples/showcase/lib/furniture-sets.arch", "55be5f354a09b0b6515210be793da674401a7937cf007072e502e61516a5e0f6"],
  ["examples/showcase/lib/kitchens.arch", "5e2a982bff2bf07b886814c479afddd7eca4ad23d2b138b0381a55bf12ca9165"],
  // RM9.299: fridge redrawn (was ab9bf8a5)
  ["examples/showcase/library-pavilion.arch", "5b1d2ad0761ec492ebc628eadb62dfac9034ddd9f8f681d298e78495ca1ae207"], // RM9.516: a default sill is marked `sill_default` (was fea2963c)
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was df63aca9)
  ["examples/showcase/renovation.arch", "2e17a312a93ac1ae0b3dfd33d1859664a5ad4c2689a15a7e46209dc4dee1faa0"], // RM9.516: a default sill is marked `sill_default` (was 848a7c7d). RM9.438: example source edited (was bb22ad57)
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 27899b44)
  ["examples/showcase/riverside-house.arch", "8568f6eb92a2517dcc15900586d4189195a14fe66f61935a6136ec1b8cfd2417"], // RM9.516: a default sill is marked `sill_default` (was 662f3280)
  // RM9.299: fridge redrawn (was 6294fee6)
  // RM9.299: the bicycle redrawn (was 70350e50)
  ["examples/showcase/row-houses.arch", "5f2ba23ba3c94daf23d7062d6b08f67cf69a3439059980654d6d9dd60d48b192"], // RM9.516: a default sill is marked `sill_default` (was 6d6e8c88). RM1.3e: the garden doors of h2, h3 and h4 open onto fenced-in patios, so are no entrances (was 16d6229c).
  // RM9.299: dishwasher, fridge redrawn (was fc7069f8)
  ["examples/showcase/studio-office.arch", "39cb26beb93a2f3cef14e81fd83243c9771885604072a627d066dfd599daf2d6"], // RM9.516: a default sill is marked `sill_default` (was d1c4d7eb). RM9.469: rack, two pods, one WC moved off columns (was 2254dad0)
  // RM9.299: fridge redrawn (was 596c87df)
  ["examples/studio.arch", "a9b58bb664be21438d87ceebcd84aef9ff13ff1cee874ce0353ee6184ee8dfef"],
  // RM9.299: fridge redrawn (was 84613296)
  ["examples/terrace-row.arch", "bef0c426d1b071eef76833e7e63264383009bd5a018ceeb9e5391ecc5fb9790d"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 590c3bbd)
  ["examples/themed.arch", "37de6948c98db6033c6ab4186d046c7250cbf5d84114f452f95faa4e05fb5ad4"], // RM1.5b: a printed negative half rounds away from zero (was b560bb35)
  // RM9.299: fridge redrawn (was e3b75eb1)
  ["examples/tiny-house.arch", "cf0acbf812c70f2f540f822a962968d2aeca4aaac4aab3a4ff7c6e98f73f495b"], // RM9.438: example source edited (was 2007cec1)
  // RM9.299: fridge redrawn (was a8048bf0)
  ["examples/townhouse.arch", "ce645eaa1baafe8d6b58d8e8c50ac5d2b6ea372462316deb40a731056ab4f453"],
  ["examples/transit-hall.arch", "c806b489447742f5b23c275f574cb3517bf03f9e19a81cedd53f554e50c786de"],
  ["examples/turning-stair.arch", "00bd01aeb6e80a8503aa6a592cbda9ea530b044b7b9fd49a05d444e8a7dff80c"], // RM9.516: a default sill is marked `sill_default` (was 96bc8c1a)
  // RM9.299: fridge redrawn (was faa904f4)
  ["examples/two-bed.arch", "ba94c20998ccb7d7ffc2218b8b1f718b72aa5651a0a4649c17038feb9bf7d473"],
  // RM9.299: fridge redrawn (was b021c696)
  ["examples/two-storey.arch", "02be4d1f4d1ac70eaca541abdeaedf2d5320d1fd085e7fa73e48f9706810898a"], // RM9.516: a default sill is marked `sill_default` (was e40b0696). RM9.438: example source edited (was 626ffd42)
] as const;

/** The sheet-fit warnings: the only diagnostics a drawn table may add (SR-D10). */
const FIT_CODES = new Set(["W_DRAWING_OVERFLOW", "W_SCALE_OVERFLOW"]);

type Json = Record<string, unknown>;

/** A summary with the outdoor rows and the sheet-fit verdicts taken out, level by level. */
function withoutTable(summary: unknown): unknown {
  const s = { ...(summary as Json) };
  delete s.schedule_outdoor;
  const sheet = s.sheet as Json | undefined;
  if (sheet) {
    const { fits: _fits, drawing_fits: _drawn, ...rest } = sheet;
    // An auto-fitted scale may step to make room for the table; an authored one never moves.
    s.sheet = rest.scale_auto === true ? { ...rest, scale_denominator: "auto" } : rest;
  }
  if (Array.isArray(s.diagnostics))
    s.diagnostics = (s.diagnostics as Json[]).filter((d) => !FIT_CODES.has(String(d.code)));
  if (Array.isArray(s.levels)) s.levels = (s.levels as unknown[]).map(withoutTable);
  return s;
}

/**
 * The examples whose sheet fit moves when the table is added: every one of them, exactly. A plan that
 * newly loses (or gains) its fit fails here, so the SR-D10 exception never widens unseen. Measured on
 * this branch: A3 portrait at 1:100 has no room left for garden-cottage's twenty named surfaces.
 *
 * RM9.100 (SR-D10): the sheet fit counts the margin-table row's WIDTH. The drafting-sheets plans and
 * their eight theme twins (A3 portrait, 1:100) already draw rooms, openings and a legend; the
 * OUTDOOR SCHEDULE beside them makes the row 288.5 mm across against the 277 mm the paper holds
 * beside the left margin, and the page comes out 308.5 mm wide against A3's 297 on main and here
 * alike. Main reported `fits: true` with no warning; this reports `W_SCALE_OVERFLOW`.
 */
const FIT_MOVES = new Set([
  "examples/showcase/garden-cottage.arch",
  "examples/showcase/drafting-sheets.arch",
  "examples/showcase/drafting-sheets.blueprint.arch",
  "examples/showcase/drafting-sheets.dark.arch",
  "examples/showcase/drafting-sheets.materials.arch",
  "examples/showcase/drafting-sheets.mono.arch",
  "examples/showcase/drafting-sheets.presentation.arch",
  "examples/showcase/drafting-sheets.rendered.arch",
  "examples/showcase/drafting-sheets.theme-from.arch",
  "examples/showcase/drafting-sheets.theme-override.arch",
]);

/** Every sheet-fit verdict a plan carries: each summary's `fits`, `drawing_fits` and auto scale, and
 *  the fit warnings `compile()` raises. */
function fitVerdicts(summary: unknown, diagnostics: readonly { code?: string; message: string }[]): unknown {
  const sheetOf = (s: Json): unknown => {
    const sheet = s.sheet as Json | undefined;
    return [
      sheet && [sheet.fits, sheet.drawing_fits, sheet.scale_auto === true ? sheet.scale_denominator : null],
      Array.isArray(s.levels) ? (s.levels as Json[]).map(sheetOf) : null,
    ];
  };
  return [
    sheetOf(summary as Json),
    diagnostics.filter((d) => FIT_CODES.has(d.code ?? "")).map((d) => [d.code, d.message]),
  ];
}

const rows = legendLawRows(ROOT);
it("pins every shipped example, including the showcase and imported plans", () => {
  expect(rows.map((row) => row.name)).toEqual(pins.map(([name]) => name));
  for (const name of FIT_MOVES) expect(pins.map(([n]) => n as string)).toContain(name);
});

for (const [i, [name, digest]] of pins.entries()) {
  const { src, dir } = rows[i]!;
  const opts = { world: makeNodeWorld(dir) };
  it(`preserves every page, summary and diagnostic of ${name} without schedule outdoor`, () => {
    expect(allStoreysDigestWithDiagnostics({ compile, describe, lint }, src, opts)).toBe(digest);
  }, 30_000);

  it(`adds only the outdoor rows (and a sheet-fit verdict) to ${name} with schedule outdoor`, () => {
    // Written at the root, so every example takes it. Equal-length twins keep every span comparable.
    const end = src.lastIndexOf("}");
    const twin = (line: string) => `${src.slice(0, end)}\n  ${line}\n${src.slice(end)}`;
    const word = "schedule outdoor";
    const on = twin(word);
    const off = twin(" ".repeat(word.length));
    const compiled = compile(on, opts);
    expect(compiled.errors).toEqual([]);
    const fitFree = (plan: string) => compile(plan, opts).diagnostics.filter((d) => !FIT_CODES.has(d.code ?? ""));
    expect(fitFree(on)).toEqual(fitFree(off));
    expect(lint(on, opts)).toEqual(lint(off, opts));
    const withRows = describe(on, opts);
    expect(withRows.schedule_outdoor).toBeDefined();
    expect(describe(off, opts).schedule_outdoor).toBeUndefined();
    const without = describe(off, opts);
    expect(withoutTable(withRows)).toEqual(withoutTable(without));
    const moved =
      JSON.stringify(fitVerdicts(withRows, compiled.diagnostics)) !==
      JSON.stringify(fitVerdicts(without, compile(off, opts).diagnostics));
    expect(moved, `the sheet fit of ${name} ${moved ? "moved" : "stayed"} with the table`).toBe(FIT_MOVES.has(name));
  }, 30_000);
}
