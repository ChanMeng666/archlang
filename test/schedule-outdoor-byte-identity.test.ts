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
  ["examples/bungalow.arch", "53c2ffed366332f69c35ab73885e48153140e87ffd92bb8355e76999e5f68955"],
  ["examples/classroom-block.arch", "99d88f74540cba67bbc81b2a83c1583ea776eddfc8fdf94ef695ffbe836d536c"],
  ["examples/clinic.arch", "f1544fcb815d57b85c8f9d3152404b636cf60bc0787e703d5b4eb1b2f724496e"],
  ["examples/corner-cafe.arch", "d740f0f9e85fc3b2f0fb70d3a272f0024c4a9c1c2aa177b2670fa740886bcca5"],
  // RM9.299: bunk_bed and crib redrawn (was 0710ea72)
  ["examples/courtyard-family.arch", "651f25bcc5d51363fecfc53abe81c1439f5eed8311700ef03cabeef3ce12fc86"],
  ["examples/courtyard-house.arch", "889ec701d81f90d3fad9089c7377599cd7ececf05dc69c370b524a52a7775bd4"],
  // RM9.299: the bidet redrawn (was 18632c5a)
  // RM9.299: vanity redrawn (was 22ab6bd0)
  ["examples/furnished-flat.arch", "a6c9de10cf823ac8362c6ec4129556787d6b171da153db9bb42a56296c0867cd"],
  ["examples/gallery-l.arch", "18a96064fb9da89162e146ddd18b316cb6db1b548a6eff89f186ba4ae1037bfa"],
  // RM9.133: balcony rail written out on its three free sides, none along the door (was d8193e1c)
  // RM9.299: the bicycle redrawn (was b23e8fb4)
  ["examples/garden-house.arch", "0a246a2eebd367cd5d6a70affe9a0e044f35c7868491f32519ba454f21534490"],
  ["examples/garden-loft.arch", "0e156cc7ab88b8f6b0643e0dae1b7370dd2fc5eb7241ed361b3a088ca57a2507"],
  ["examples/hexagon-pavilion.arch", "5e14cae9d49296087e534749c1c5af2058ab88f0e5807c9837a508f2c0955112"],
  ["examples/hillside-villa.arch", "bc081e81d20e024212d58801a2f53f6234771cb06ede97aa14b0b1fb683c21cc"],
  ["examples/imports.arch", "949341c0b02b21c01e40ff3974bc5209daeb71fb31802ffd63dec43f74ed9dfa"],
  ["examples/knob-flat.arch", "78121ce7f68f9a8fff844f0c369160855971c9e9dec82f60d8195f6ccac71658"],
  ["examples/laneway-house.arch", "559e9ffd8a3c9003ad6a9e422039d1daf55a4d1b02736288bff05ec743cbcadf"],
  ["examples/lib/doors.arch", "f57eaea084d2e6e62b85b8450ef96675e9f1466bea9aff24e2869f2d6f0c9804"],
  ["examples/lib/fixtures.arch", "57d6c78e2eea8451a9b32a5828f3babb24b0251cc5c3b72675b431be22b3f310"],
  ["examples/lib/furniture.arch", "adf16d60e17d76d76f092f95fb24dab4b7ba5ebaa977ed32bcc3a8eaddc7e05b"],
  ["examples/library.arch", "9814b7cb482b99dd793435a825d88a11aebb5f92070a24827a0220335454d5a9"],
  ["examples/materials.arch", "576019fb694e0f1179d86e7df05040471fe1d5b69063690a9b4c546ebc52245e"],
  ["examples/museum-wing.arch", "4533ff6cff3dab15d558c785314f3b72bccc72a9f49e37b5dcaab815ce5ce6b6"],
  ["examples/museum-wings.arch", "6ba8e1e8ad2ef611284a39f7948f23ec877b64d7281c7b5a52c7032eef3c6820"],
  ["examples/museum.arch", "65efe54e8fc184e91b697802cfcb2e493e8af25f78002ee8449dcc2eb3af16b3"],
  ["examples/one-room.arch", "3cb63c1c69dace44f28f1ebe13d7e334743be2234ef787cf2e831a1469cd67a5"],
  ["examples/parametric.arch", "1d1e292f3a2a718c845d8ead56c532293645b6ac5fea15506fba3e5ca8fe1cce"], // RM-D228, RM9.124 (4) B (was 9d5cc323): the example declares `paper A4 landscape`
  ["examples/practice-office.arch", "1d1514958941fa6f43cf4b963bf34a4f6d4a111eb64563d2049d221f2f8b1a9b"],
  ["examples/relational.arch", "10e13b286448968092a9b5d55407c40026b9c1c2eb0365d875818d9442bb4d1b"],
  ["examples/remodel.arch", "793b30901ac8d35a4aea4be5db314ae59e55dc8ee97badf0b36e657f0ff37263"],
  ["examples/sheet-notes.arch", "4b57206ddc28314545753b20e4a1b560f48de9d4d613d29a90de924b66b34f7f"],
  ["examples/showcase/cafe-bakery.arch", "fa34161fe761a6a0b1e942a8301d5f50b8b182b8154ba3423d40f21381b99a30"],
  // RM9.299: the bidet redrawn (was ce3110e0)
  // RM9.299: vanity redrawn (was 3cb8c464)
  ["examples/showcase/city-apartment.arch", "4eed0e3d002b4d1497adf29a66962764aecc9637dcdea5904543eeb731e122eb"],
  // RM9.299: the bicycle redrawn (was 310ea148)
  // RM9.299: bicycle, bunk_bed and crib redrawn (was bb73aa8a)
  ["examples/showcase/courtyard-home.arch", "008ddfd0c3beba194e1b386e480a28e86ac844bd346d5801abc1ca5ef0cdb700"],
  ["examples/showcase/drafting-sheets.arch", "91c3a002f4b6042b31c5bb58267716e4bda0465b80c053bb73b5021ac6baeff6"],
  [
    "examples/showcase/drafting-sheets.blueprint.arch",
    "cd4f536220d6be290724d20a5b7ff775fb2590471ad02dc9fc62288180ba97ee",
  ],
  ["examples/showcase/drafting-sheets.dark.arch", "fce3b93f7bd94fd6612cc9187f2ac9e98fc1f374ced0ee7e4e6dd37643e751c1"],
  [
    "examples/showcase/drafting-sheets.materials.arch",
    "6fa2e562a87275fe61ace08f84b31ef19f814c7e068a5e4236369d313c9f88a8",
  ],
  ["examples/showcase/drafting-sheets.mono.arch", "4678d85d12454567991bdc1b416b25e26c9b2d5f76ab12bf8beb223434c6c5b0"],
  [
    "examples/showcase/drafting-sheets.presentation.arch",
    "16efdcc42a66197d967b4ad4d0ae99212385850b204f9950b6b9c659444a74f3",
  ],
  [
    "examples/showcase/drafting-sheets.rendered.arch",
    "6aba76a8083c6d77d3980c16c0f2eaeec6a30f859127a64e1972e92778e09de7",
  ],
  [
    "examples/showcase/drafting-sheets.theme-from.arch",
    "a749d4c01a35b65e2747faa582b7059f4034ef33542258890513d6477b8faef3",
  ],
  [
    "examples/showcase/drafting-sheets.theme-override.arch",
    "b24128d3093a0ed5ba3cea10ea7f1dadeecbbced0cb5f9129ace6d887643518e",
  ],
  ["examples/showcase/ferry-terminal.arch", "ae036a3e96bee6a530dceb73e810b288977ea9bb255dfbe660f26f6f9c66e24a"],
  ["examples/showcase/first-room.arch", "bbf1c984ff87b61236077b584152d045d54400aed0187bc237b2159056811613"],
  ["examples/showcase/garden-cottage.arch", "835da8c926c1e2d96fb0fba8be12be3dc25625c1315991f41f6675c17d85a850"],
  ["examples/showcase/garden-courtyard.arch", "8a2d4f86fdf14e43f5c6158502290eceade68e45e4f94b7dc12144b6563eabd5"],
  ["examples/showcase/health-centre.arch", "a334e747f58093c1a23fe6cb05f7914d5040a0a2cf81289ef4c18ecb9693377b"],
  // RM9.133: balcony rail written out on its three free sides, none along the door (was a84c5015)
  ["examples/showcase/kit-of-parts.arch", "d3cf8af675fec913d90a8e1ea1d55d8b360a3cf79647e45d8636751ee01060d5"],
  // RM9.133: balcony rail written out on its three free sides, none along the door (was a84c5015)
  ["examples/showcase/kit-of-parts.inline.arch", "d3cf8af675fec913d90a8e1ea1d55d8b360a3cf79647e45d8636751ee01060d5"],
  ["examples/showcase/lib/bathrooms.arch", "3a82849517b2be87feaacf26f839adb6cc2a4ce37dc5ce0f48b50fc5be1b2dab"],
  ["examples/showcase/lib/furniture-sets.arch", "55be5f354a09b0b6515210be793da674401a7937cf007072e502e61516a5e0f6"],
  ["examples/showcase/lib/kitchens.arch", "5e2a982bff2bf07b886814c479afddd7eca4ad23d2b138b0381a55bf12ca9165"],
  ["examples/showcase/library-pavilion.arch", "ab9bf8a5d79e959f65a2224ad821cf3c091d743c903f57f834e62ce2637b3977"],
  ["examples/showcase/renovation.arch", "df63aca9a68d82c3c8fe38b70129ff51336426377c257d35db6e6caaea983921"],
  ["examples/showcase/riverside-house.arch", "27899b44490e45b1bfcd3c72c5032f3454b788dfd53c60bae6ef52c0ed905730"],
  // RM9.299: the bicycle redrawn (was 70350e50)
  ["examples/showcase/row-houses.arch", "6294fee6d321a061bcc4bd48f56e2cc4a24cb518d061c1e4f306415cc285245c"],
  ["examples/showcase/studio-office.arch", "fc7069f8493409826108d44bbf527f0e1d33c8269bd96a2ed81c564e75246ab2"],
  ["examples/studio.arch", "596c87df4052fe0519e99e4ec105ccc0ef61f2be285ce72784e1682bd29c8880"],
  ["examples/terrace-row.arch", "84613296fca0f75f043bb610ed8f976dc75b6ba8269570b93a74409b5ce92122"],
  ["examples/themed.arch", "b560bb35c21655923abdad5a3425836533c0341919ed3a1939bc538f9ebb60d1"],
  ["examples/tiny-house.arch", "e3b75eb111d8187b085840c8188e5170f07dcc0a339af2da92bff5fd14990fdf"],
  ["examples/townhouse.arch", "a8048bf0fa3e83c4f95c7272d106d2a80ed72610ac6b1da4ff9be2e58d10078d"],
  ["examples/transit-hall.arch", "c806b489447742f5b23c275f574cb3517bf03f9e19a81cedd53f554e50c786de"],
  ["examples/turning-stair.arch", "96bc8c1a796d342ba4815ffec3efe494ac9bef300ccfa4f80a2815d994ebe4af"],
  ["examples/two-bed.arch", "faa904f4f51d7e3ffe0e29e3d4fa8a01cd613a77c7e7966d6fe7a1447014ae8e"],
  ["examples/two-storey.arch", "b021c696cf39acdfaac49040d3144fd084f046d9424446d28725e80e2a6dc766"],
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
