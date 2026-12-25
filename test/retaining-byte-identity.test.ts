/**
 * `wall … retaining left|right` (BW15.4, issue #1106): the byte-identity law (design
 * `docs/plans/product-roadmap/design/terrain-and-retaining.md` § 5, law 1).
 *
 * A plan that does not write the clause renders, describes and lints exactly as before it existed,
 * with the same `compile().diagnostics` (the clause is read by the parser, and `retaining` is a word
 * plans already use as a name). The digests below are the whole agent-facing payload
 * ({@link allStoreysDigestWithDiagnostics}: every storey's SVG, `describe()` and `lint()`, plus
 * `compile().diagnostics`), **measured against `src/` at `193c39d0b`** (the main this branch starts
 * from), before any source change, by this suite's own digest body
 * (`test/helpers/byte-identity-digest.ts`) and rows ({@link retainingLawRows}). Cross-check that the
 * body is the sanctioned one: the row for `examples/accessible.arch` is character for character the
 * one `site-datum-byte-identity.test.ts` carries, and so is the site-datum table's `no-street` row.
 *
 * The rows are the corpus (`examples/`, `test/fixtures/`, gerontec's house), this card's own inline
 * plans, and every `plan "…"` source the `test/tables/*.ts` modules export (304 rows in all).
 *
 * The sweep was proved able to fail before it was trusted: with `describe()` planted to report an
 * empty `retaining` list on every storey, 257 of the 304 rows went red. The other 47 describe nothing
 * to plant into: three `import` a module, which this body compiles without a world, and the rest
 * are the tables' refusal rows, which stop at a parse or resolve error. After the change, before this
 * plant, all 304 rows matched.
 *
 * Why the rows hold: `retaining` is read only after a wall's head clauses, where no plan could write
 * it before; the `describe()` key appears only on a storey whose wall writes it; nothing is evaluated,
 * so no step is charged, and nothing is drawn.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { RETAINING_INLINE_ROWS, retainingLawRows } from "./tables/retaining-plans.js";

const API: CompilerApi = { compile, describe: describePlan, lint };
const ROWS = new Map(retainingLawRows().map((r) => [r.name, r.src]));

/** Does a source write the clause? Read off the parse: any wall node, at any depth, carrying it. */
const writesTheClause = (src: string): boolean => {
  const seen = new Set<unknown>();
  const walk = (v: unknown): boolean => {
    if (v === null || typeof v !== "object" || seen.has(v)) return false;
    seen.add(v);
    if ((v as { kind?: unknown }).kind === "wall" && "retaining" in v) return true;
    return Object.values(v).some(walk);
  };
  return walk(parse(src, BUILTIN_REGISTRY).plan);
};

/** Measured at `193c39d0b` (see the header). */
const BASELINE: [string, string][] = [
  ["examples/accessible.arch", "90db6dadceeb4c8ebda69435201a449aedb02e64e060f3a18b7c80b3b4cd9789"],
  ["examples/aquarium.arch", "8e8dd80882545c2d777c7dcbc00566e0507fd34142072d75917a60043ee14301"],
  ["examples/attached.arch", "d337c30863b6fa49153709bd8040af20ae9c909454d99f27a3466440d57c505d"],
  // RM9.299: fridge redrawn (was 53c2ffed)
  ["examples/bungalow.arch", "c83dd3aea8038ce0123b32b3c8636ca5d793b426e7d944375b810524881d0643"],
  ["examples/classroom-block.arch", "178dfe46f5ccd9d790f07dab549e1a2c9fabd0dd4347117b882d11f6aef2d5ec"], // RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 99d88f74)
  ["examples/clinic.arch", "f1544fcb815d57b85c8f9d3152404b636cf60bc0787e703d5b4eb1b2f724496e"],
  // RM9.299: fridge redrawn (was d740f0f9)
  ["examples/corner-cafe.arch", "c13be8a595eb01189d90b109d6886256e77087972108b02c8de367f5fe0139ae"],
  ["examples/courtyard-family.arch", "b296d002716fce1849ff8f73980ae532f79a06d31f877255e5b4a81a5cee63b8"], // RM9.299: fridge redrawn (was 651f25bc). RM9.299: bunk_bed and crib redrawn (was 0710ea72)
  // RM9.299: fridge redrawn (was 889ec701)
  ["examples/courtyard-house.arch", "b9ef5206f792cf84fac58334e3cb8ec22309318c809ee5b07bf60e5509671442"],
  // RM9.299: the bidet redrawn (was 18632c5a)
  ["examples/furnished-flat.arch", "35fe5e2deee006d09d928ba461ee89ae8d5360b9f2b5c5aabf11b8b7f75be8de"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a6c9de10). RM9.299: vanity redrawn (was 22ab6bd0)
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
  ["examples/imports.arch", "bd045b4503d79af0349bec0876a4daba760c16995ae7cb24008f4381079c3fa9"],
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
  ["examples/museum-wings.arch", "c6dbf64c3a35e4021c173e5a10e875cb9abdc6319bb2d1cd297bdde36a6a3794"],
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
  // RM9.299: the bidet redrawn (was ce3110e0)
  ["examples/showcase/city-apartment.arch", "d4033d00f3cee54ebe63b34bae8cb3b6b59a11df66799a055ff562ea00cef0de"], // RM9.516: a default sill is marked `sill_default` (was cb47d9a5). RM9.438: example source edited (was 34ea0345). RM9.299: condenser, dishwasher, fridge redrawn (was 4eed0e3d). RM9.299: vanity redrawn (was 3cb8c464)
  // RM9.299: the bicycle redrawn (was 310ea148)
  ["examples/showcase/courtyard-home.arch", "7e95cdd5044f924e1d532bf8495f3ff3967c29ecd445508fcf9cea9152c509df"], // RM9.516: a default sill is marked `sill_default` (was c5ad0b54). RM1.3e: the three doors onto the courtyard the house shuts in are no entrances (was 8c0e12f9). RM9.519: a double door is walked by its free leaf, five `circulation` values; its start door changes, and the kitchen route's extra 100 mm is the room's representative cell moving one along (was 95042c99). RM9.438: example source edited (was 330b8458). RM9.299: dishwasher, fridge redrawn (was 008ddfd0). RM9.299: bunk_bed and crib redrawn (was bb73aa8a)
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
  ["examples/showcase/kit-of-parts.arch", "fa24218d2719a00f5c887083c2813f625b31a4e15363201547ad3ef1488fb785"],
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
  ["test/fixtures/axes-grid.arch", "a5707603286515132e9d1bdc2fd68d8e371a79cc3886324c4eb08fbb107bd0d3"],
  ["test/fixtures/chain30.arch", "1fcb35a67ad17035f6b2f02b2fe4508af217fde6dcc08bc04a9d5bfd69bc94f5"],
  [
    "test/fixtures/corner-window/corner-window.arch",
    "8c3c7fa9edf09e09cad0782d369e48640a74129fe90a848785c0a45bc2b12cfb", // RM9.516: a default sill is marked `sill_default` (was 134a5edb)
  ],
  ["test/fixtures/dense-bays.arch", "a480ceb01c4bbc11e70294fb23aee21882985e8c1b669c0fae1d814c7f7eae94"], // RM1.5b: a printed negative half rounds away from zero (was a4a7b007)
  // RM9.299: fridge redrawn (was 25edd3ce)
  ["test/fixtures/dense-office.arch", "e13a79fe567db37046aeb1459bf6a10d463573e0e4e5e9a903c857c1480765a4"],
  ["test/fixtures/diff-a.arch", "4fe9279ce5da8a45169e71793bfb6c14068dafca84e41bed7d95321cb2f6f702"],
  ["test/fixtures/diff-b.arch", "8b352d9814ec1434d329b6d8c5dc1a5882c3bef22180bbca9975c8a44fc049e6"],
  ["test/fixtures/diff-circ-a.arch", "bc43392433c02b2d05e3b50f423a493071bd0f8c1788bd19ca10d8d897bc2ef3"],
  ["test/fixtures/diff-circ-b.arch", "18c3cf510f585a3ad7a8187ad0510f3c98b87410b14e98d9d4dd35b04924eeb9"],
  ["test/fixtures/gaps/gaps.arch", "b42feceb3890f3743475638b1b0a182ba05e2542b722bf158ea7ad165530aa54"],
  ["test/fixtures/lock-before.arch", "d79c1bbb7cfba5015694247f6792edb60d2482538d410e45f15f17cb1218761f"],
  ["test/fixtures/lock-partition-moved.arch", "6470c8ca56441c5fe55f7b0bc4fdce4ce2da48d8cffe23ed66b38dc0b2f44930"],
  ["test/fixtures/lock-window-moved.arch", "4a3b7f0a004e6ab484ee669708f2a64c3f6e07a8bd4928ef472243987684b9a8"],
  ["test/fixtures/off-path-bypass.arch", "87237fb8fe363b1467e96bb3e2b038f60449b2631fb885718b9a1e0f0600e0da"], // RM9.551: lint hints name a change that was tried (was 204118fc). RM9.552: door hints offer only what fits (was f934032f).
  // RM9.72's acceptance fixtures (declared roof planes), new files: measured by this digest body on the
  // card's branch, since no earlier `src/` parses their plane clauses. No existing row moved.
  ["test/fixtures/roof-planes/entry-canopy.arch", "7e02a0b4300c5317c2d5c71cc98f2517190ede7692dba9d206997e8b6504f810"],
  ["test/fixtures/roof-planes/gable-room.arch", "4bc73e0e392d3bf36fb76d4455a40d9db85197c9af46c30cba60948d29315675"],
  [
    "test/fixtures/roof-planes/measured-living-room.arch",
    "f4b33de36ea8de4365b0f539911e24aefb43d8e735828a632251e4c239dc0a96", // RM9.516: a default sill is marked `sill_default` (was 5fda283e)
  ], // RM9.210, taken on the card's branch; no existing row moved
  ["test/fixtures/schedule-sheet.arch", "821338154783c54020a76c14e5379bf272ea9083ae1c4bdb461421879595a899"],
  ["test/fixtures/section/marks.arch", "41c9abd32fe47810e156cbb8d921ee9d1681095643e8b9feb3f56f2fbf8f4b1f"], // RM9.516: a default sill is marked `sill_default` (was 2d8efdce)
  ["test/fixtures/shared-grid/shared-grid.arch", "26c58f07943d2a8c94f9bd245d7d6663d7dbd1f419ceeab4830a2c0fac6fc53c"],
  ["test/fixtures/sheet-text/sheet-text.arch", "f62dd4525ab22f1bfd83d854b8ff8de590509c6ea03df85466269091e29fe07e"], // RM1.5b: a printed negative half rounds away from zero (was 31fdd59a)
  ["test/fixtures/slab-clear/levels.arch", "301bede0c0e5a782c2e66b59ec2681d580cf28a638106470b6b2befe860f715a"], // RM1.5b: a printed negative half rounds away from zero (was 86961eef)
  ["test/fixtures/slab-clear/single.arch", "065fe3fdf04851b6813c11db93514a2f56c323f96fb8aa9d28487897c69e9ee5"],
  ["test/fixtures/star30.arch", "e7e9ea55219ba15cfdf493c37e53ad1020ca1cfb24e390be276d7b4b18c39447"],
  // RM9.299: fridge redrawn (was 770d2088)
  ["test/fixtures/storeys-eaves-overflow.arch", "69b622b36dbb5221eaa58ddf67a7cdd39fb96916c75720aa4fcb4ed281bc68c2"], // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was 3302ed71). RM9.438: lint gains W_FURN_CLEARANCE (was 9cf9db2b)
  ["test/fixtures/wall-closure/annex-garage.arch", "a33e369c4a64942c6b9de8069ae6290b2f4c56dff99ffe53331ea747c9ab1492"], // RM1.5b: a printed negative half rounds away from zero (was 5654674b)
  ["test/fixtures/wall-closure/annex-porch.arch", "667548115b384b2a44b4e1358f175cadb0d34068c90e63de22f5e5bea9add30d"],
  [
    "test/fixtures/wall-closure/not-boundary-wall.arch",
    "af70c2f171a8e8f7b8b1f3f3b2cf3ccaafc18c7461a6b839891cdef397a95d53",
  ],
  ["test/fixtures/wall-closure/not-fence.arch", "692d41643167f965d0a9a9c755a23e49c12f2565e07a5992c4e0bb6ae686cc90"],
  [
    "test/fixtures/wall-closure/not-free-standing.arch",
    "b70325de47ac21807e11a59169cc72d5763337e47aa628ee136e2d21f1d85a58",
  ],
  [
    "test/fixtures/wall-closure/not-garden-wall.arch",
    "ca3f8787dce1efca5f6ace3fdaec1b5f39e3194bf7b7d2bbc75b9c9a423436f3",
  ],
  ["test/fixtures/wall-closure/not-parapet.arch", "6ffdfe76d8f3b348764a6aa6ec44528a54e030f4f7ba1f29e42421c9240ab49a"], // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was 09a267a1)
  [
    "test/fixtures/wall-closure/not-roof-terrace.arch",
    "8aee8021dc7a51d673ec2d4a187fab097502300f512bc631709856c7ba8f98b3", // RM1.5b: a printed negative half rounds away from zero (was 1e494d56)
  ],
  ["test/fixtures/wall-closure/open-ring.arch", "374e2a82ba103c693877d8a07105888032a228901993004b01709efa65764785"],
  ["test/fixtures/window-kinds/window-kinds.arch", "c94fbf76343d73984f5e64c9719791e59e2fb5d0c09967e4d677569cf9d54e74"], // RM9.516: a default sill is marked `sill_default` (was 3aed9e39)
  ["test/fixtures/zones-levels.arch", "21c4b504af358718519aea5578a13c3a441ea218c01732f688c8cafff5059d1c"],
  ["test/fixtures/zones-wings.arch", "765e742eb1654f83f553e480944b676eca5a4ca9e758d683bdeb68deb125a2ed"],
  ["test/stair-facts-fixtures/haus_winders.arch", "28ef220e806cd3f2f040892fbcbc14136b2059c56c59c84d4676cf8491ef60a4"], // RM9.516: a default sill is marked `sill_default` (was 472f0eff). RM9.568: a stair drawn `up` on its last stop is reported, so lint gains W_STAIR_DIR_MISMATCH (was c3d281ef)
  ["inline:retaining-words-as-names", "6932234f59c0307335266330d1ea907517ed4e576637793c16393b0bf283f77c"],
  ["inline:retaining-other-head-clauses", "73a7f5352b2b6d6eabc5cb633a8d02577b42fa0c4c89db229b3cd0874a0b0f90"], // RM1.5b: a printed negative half rounds away from zero (was f75455e2)
  ["inline:retaining-pairwise-walls", "743490bde0ac12c2683b5e691e8628f3d6ec4d3df5b019ab8ba6214edbf3fe1c"],
  ["inline:retaining-mirrored-component", "d51ca0acf3bdda76d06bf1f9d638ba1a3ad75bb89b227cabb3197e2d304788fe"],
  [
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:issue-hybrid]",
    "003aa83ad23fc80edd1db9fe108ec57de155a9c5a11d1175db0ee804ea805d06",
  ],
  [
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:typed-walls]",
    "e824ff960798eb7cf695cb7ccdbb5a1f63a7622d79eb9c27b0cb27c764dcd848",
  ],
  [
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:except-slanted]",
    "4f919d38018e7ca1433d802f79ccd8031c27afb8c5da1eab189e5860d72e05cf",
  ],
  [
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:clauses]",
    "2578deefd23d40ae1980c3d6c4eefb94e94d8096694e1be01e9530aaa58e0bb3",
  ],
  [
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:door-beside-excepted-L]",
    "8e970d70e8e94b23f126dfed4a21cbd0370c8287f5b31829901e62cd33853077",
  ],
  [
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:door-positions]",
    "4b213c7dd9ef4217ffb785572d901c5364d50093c785c6439f741339671ec991", // RM9.552: door hints offer only what fits (was eb8270d5).
  ],
  [
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:door-refusals]",
    "05c53e9aad6a01848c5e726121f148d899dc288ea14b39545d46882742809bab",
  ],
  ["table:arc-openings-plans#BAY", "de5ce4aec8964ac8e0b33ff7707e7a064c6761811ab56d82fbb10b2b861df455"],
  [
    "table:arc-openings-plans#STRAIGHT_ROWS[inline:every-window-kind-straight]",
    "40e0587f7a18a72335138062404a6a06683e470582f0f25f4b791ba64f8f6611", // RM1.5b: a printed negative half rounds away from zero (was 137492fc)
  ],
  [
    "table:arc-openings-plans#STRAIGHT_ROWS[inline:oblique-wall]",
    // RM8.8d: three openings off their slanted walls' lines now cut them right through (was 473d24ba; with the cut back at the opening's own point it returns).
    "a3e1005888352a5e83bd57258b1995454fcd5c398da7ab1ba2a1a68d14b3418c", // RM9.520: three openings on slanted walls move up to 24 mm onto their lines (was bf6fe941)
  ],
  [
    "table:arc-openings-plans#STRAIGHT_ROWS[inline:corner-window]",
    "99cd4bdf4374d924901c0244458c8bffa6aacc15b6fc97c813bd6e992b933da0",
  ],
  [
    "table:arc-openings-plans#STRAIGHT_ROWS[inline:straight-runs-of-a-curved-wall]",
    "7ddbd45baaa9a3e8d779454a4f1c8bcf8c092167aa25e3b618d04485f22210e3",
  ],
  ["table:corner-window-plans#ABSOLUTE", "4de8d34bb497a03596031ff657623b0ec2a737dabe330d6cbcbe68824b36b47c"],
  ["table:corner-window-plans#CORNER", "9bb9b3c1cb2c6e0f93678a623a6315dba2474dd3be6eaf6ab02b328ddc2d89f6"],
  [
    "table:corner-window-plans#CORNER_INLINE_ROWS[inline:windows-on-edges]",
    "63fecb73cab2da232f62f9fafc7af1d79a3e8a48d5859be9f00d4e55b889a2ab", // RM9.516: a default sill is marked `sill_default` (was 23b036ad)
  ],
  [
    "table:corner-window-plans#CORNER_INLINE_ROWS[inline:windows-at-the-junction]",
    "00bc4f56683f7fff3490b55a8308724282e27e5d1f08e0f21957c2a50e2a7e4b",
  ],
  [
    "table:corner-window-plans#CORNER_INLINE_ROWS[inline:the-word-corner]",
    "6efe9225409ff77e1bc1083bf8e4c9e05f476239ba1dbef27de98edeee070a1d",
  ],
  [
    "table:corner-window-plans#CORNER_INLINE_ROWS[inline:open-whole-and-narrow]",
    "23cb4be263ba5f0760407228d6d96388778e3a8adccc2157e4a6750223250031",
  ],
  [
    "table:corner-window-plans#CORNER_INLINE_ROWS[inline:opening-between]",
    "2432fad95be97aa74af3faf05d9f9dc2a6b3b24b9d13c414c4395e7e328d599a",
  ],
  [
    "table:corner-window-plans#CORNER_INLINE_ROWS[inline:windows-through-a-frame]",
    "d69b38ef719ca5fa5014e0d3500d4c05018fafd03decfcc53c00072a6b5f25fe",
  ],
  [
    "table:datum-ground-plans#DATUM_GROUND_INLINE_ROWS[inline:datum-ground-words-as-names]",
    "61fa01b7ed0b34ea69f69cf8e6721d6db04d0ae2cfff6e57ab78022e7e827eca", // RM1.5b: a printed negative half rounds away from zero (was d205d049)
  ],
  [
    "table:datum-ground-plans#DATUM_GROUND_INLINE_ROWS[inline:datum-words-in-storeys]",
    "228066bbc3822382b9a5cb3449650faa0ebc87507d75fae8c943a69cb61afdee", // RM1.5b: a printed negative half rounds away from zero (was 6bb5f5cf)
  ],
  [
    "table:datum-ground-plans#DATUM_GROUND_INLINE_ROWS[inline:site-and-heights-without-the-forms]",
    "e30e92ada691e721016bf3428bb9e613b6ee85486aefc47ce0c43eeb8373f350",
  ],
  [
    "table:floor-materials-plans#FLOOR_MATERIALS_INLINE_ROWS[inline:floor-words-as-names]",
    "b1b72b0e380b4deca30d7a8d186398f65e3ba4b4dd821d0fc99a6790ac5686ab", // RM1.5b: a printed negative half rounds away from zero (was a325f8f5)
  ],
  [
    "table:floor-materials-plans#FLOOR_MATERIALS_INLINE_ROWS[inline:floor-old-words-rendered]",
    "2a4f7f04446519312a69fc92ed5f6d21fb598b7f867649d3d57386668dc598e9",
  ],
  [
    "table:floor-materials-plans#FLOOR_MATERIALS_INLINE_ROWS[inline:outdoor-old-kinds-rendered]",
    "7faef8d7e6177ccc68d667f44eb477543b247b4692c8c85adb2a01b75bbe5a7e",
  ],
  [
    "table:furniture-relations-plans#FURNITURE_RELATION_PLANS[0][1]",
    "8a6fcfe02c0cec3ba33b94df3eceeb7122db7d50bf5a9c3a81252debc3d08478", // RM9.552: door hints offer only what fits (was cfd8b96d).
  ],
  [
    "table:furniture-relations-plans#FURNITURE_RELATION_PLANS[1][1]",
    "4e4a06a1e7a0027ac900ef92ec041d554f8ed3ff3d6514c9503d8b1e1748e7cc",
  ],
  [
    "table:furniture-relations-plans#FURNITURE_RELATION_PLANS[2][1]",
    "71e57f41005df9efcc9fe08a65801dd59b3b8545e573795ca7a725ad8c1bd403",
  ],
  [
    "table:furniture-relations-plans#FURNITURE_RELATION_PLANS[3][1]",
    "77a135b355d61ee48ed2f265c7dbb99da75edcb9ab381ead6c615e4cf8facd39",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-word-as-names]",
    "981f4e24f7f425181859de1f43d2adfc3fa149f7f790170ef4b615e8d32df1d3", // RM1.5b: a printed negative half rounds away from zero (was 7cebac34)
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-on-the-next-line]",
    "ca80d76b345552b153459e7fe27162d1b4e45cf38fb04347618124ec3929b325",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-reassigned]",
    "e52d819727d8ab76e059ab5fd544c88a8c58186088c60a3b46d44ebbe80c28fa",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-near-miss-0]",
    "61ea7c3b9731afbcfbe13ac4b3cf823912c68e57d79a9c553d402f7dca05a5ee",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-near-miss-1]",
    "6c4989eadc511f032741debf5ae04cdc8465cbc5a0c37ef59c382b18557dcf9f",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-near-miss-2]",
    "817493ffbe786e673553f91240749e2925069d15247889fdfd920aa23643c6ae", // RM9.146 (was 30961256): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 30961256
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-near-miss-3]",
    "895112e16898fe3b1db7fbeea5c7434992d42d01e340f830518bccd7b5efb153",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-near-miss-4]",
    "f5e7868e4bbbaecc9baef425d816871454c34f0ad2cc63326100f653e51725c9",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-near-miss-5]",
    "03d8f0177594c28e9021b7359f964e7fde1f98d1b42ea179fc5f026671319939",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:mirror-word-as-names]",
    "3578e860cd8b74ca6fce0ee0908985aeb2dd6d2a13d567335f2f86f1d9a103b7", // RM1.5b: a printed negative half rounds away from zero (was f4ec3412)
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:mirror-on-the-next-line]",
    "1ffaebadefaa8822cf0d694bce68a1d1fea5d1728a01a9f256536633da650a37",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:mirror-macro]",
    "d94f91a6ef8209e50f9aa8fab4153539716472caaad48e60a1112da26febf8cc", // RM1.5b: a printed negative half rounds away from zero (was 4148c1d6)
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:mirror-place]",
    "56f97dfa22b6cd4db3bf3447492d270e7f2316e37a32792214d7089de0055966",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:floor-word-as-names]",
    "8375e3bd882db0586cc0545927c3ebcd65c39e227f195cf6eeb4df8d4dcc8a02", // RM1.5b: a printed negative half rounds away from zero (was 41a56193)
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:floor-builtin]",
    "938471d43fda794bcf3cc5dfae15e8be6a3074a7a7c897070155c463e48da632",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:floor-on-the-next-line]",
    "6ab2ec5b3d4d4f1c8d86e0e318526fdd1eb07b68dee0447aab54a72b253fcaab", // RM1.5b: a printed negative half rounds away from zero (was 34066543)
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:floor-macro]",
    "cd98efbe07fc34530192b23c44d55ff7c60f78b9f28bcc3ef1e047c11f6db997",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hatch-list]",
    "407b6237b8aecbb110404d6e69f04b6250cb9dd017f48377dc77843d9f78b8ce",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:overlap-past-the-grid]",
    "c78cc29240264624be579ec776c50da50ea0b7835388ad2698a076ce4ce18436",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:overlap-no-grid]",
    "0cac1acc5e24b45201264f82c7832209bc281e2640e94f93d2dbd228f29785d8",
  ],
  ["table:open-crossing-plans#FLUSH[0][1]", "bffb256807fdc9a0caefbb3a0e97b06cf8a8f5370866886304f4b564b1f2a086"], // RM1.5b: a printed negative half rounds away from zero (was 14258416)
  ["table:open-crossing-plans#FLUSH[1][1]", "fef44f61a7838e96e3290ccaa7364f1d3a17f0cfdabb7efa8fbab59dcf621f8e"], // RM1.5b: a printed negative half rounds away from zero (was 6896813e)
  ["table:open-crossing-plans#FLUSH[2][1]", "5eed2bbde34a0aa7f43c975b11ef069b4bf12b20826ebc88c3ae627c2c9ee8fa"], // RM1.5b: a printed negative half rounds away from zero (was 80e13c24)
  ["table:open-crossing-plans#FLUSH[3][1]", "35ded6ff075bc39243892397bc60d7ab5a09d6749c0fff7de384f63f808df045"], // RM1.5b: a printed negative half rounds away from zero (was 988cb740)
  ["table:open-crossing-plans#FLUSH[4][1]", "b03cbb1f21e0f44f9760e95a2e8ea730591b4c77e67500dca2f47a471785af7c"], // RM1.5b: a printed negative half rounds away from zero (was 71950ae5)
  ["table:open-crossing-plans#FLUSH[5][1]", "ef024196bf888891648bf7def50eebda64d1f2c4b91162df4c4096c09fa4af26"], // RM1.5b: a printed negative half rounds away from zero (was 289fe606)
  ["table:open-crossing-plans#FLUSH[6][1]", "6c3214687736d6ade97b4e36592b7dff1785e0454adb7bad883addee13299077"], // RM1.5b: a printed negative half rounds away from zero (was 81ad1ea4)
  ["table:open-crossing-plans#FLUSH[7][1]", "d9333969b9455fc4c3a0b56562598e6a306d3da8e557c4297566cff219e95551"], // RM1.5b: a printed negative half rounds away from zero (was 42c63bf6)
  ["table:open-crossing-plans#FLUSH[8][1]", "00f3924d9a501582296810203c0fb61801a6bfe3f86b651f048a843dd2c0fe78"], // RM1.5b: a printed negative half rounds away from zero (was 6c9d81ac). RM9.528: what lights a room, stair arrivals and slides that fit (was 16bdace7).
  ["table:open-crossing-plans#FLUSH[9][1]", "bbc9fb26cb28ed6d006903d82251e030dcaef98c6aeab255056bc704325f4187"], // RM1.5b: a printed negative half rounds away from zero (was fc21293c)
  ["table:open-crossing-plans#FLUSH[10][1]", "3eeb04b40c12f47fbdb5107061314a2f2dd40720c78fb6716c5be9b6cddf8b56"], // RM1.5b: a printed negative half rounds away from zero (was a820031b)
  ["table:open-crossing-plans#FOUR_OPEN", "29cce44e8241dc0ed22ab19e76f7e9a384d94cc325d8b8e767c6d7c4d1d3d9c7"], // RM1.5b: a printed negative half rounds away from zero (was bc56b344)
  ["table:open-crossing-plans#FOUR_OPEN_PLACED", "07e4ceae0fe9efb89e79fc3de97952de57feb92e8b58158a8f9a5bec8296e138"],
  ["table:open-crossing-plans#NIB.whole", "beeff1271656086e26bd480a452842f794b4f5af2b4931e2aeaaee78770f344f"], // RM1.5b: a printed negative half rounds away from zero (was 60bd86b5)
  ["table:open-crossing-plans#NIB.wholeWritten", "beeff1271656086e26bd480a452842f794b4f5af2b4931e2aeaaee78770f344f"], // RM1.5b: a printed negative half rounds away from zero (was 60bd86b5)
  ["table:open-crossing-plans#NIB.narrower", "23f56a8d98643ccd2f4cac2f5cfa1dfa09fb8c84cd8eea177f42ba37cf968293"],
  ["table:open-crossing-plans#NIB.closed", "7f10eb9d7f700523b46a683ed2952666a829249373a244f2abe038d2562a1a9f"],
  ["table:open-crossing-plans#NIB.pastTheEdge", "93c25ed9069c75bf7edcba9fa81783a792790129e6032c3c5693cbb8f80c11a0"],
  ["table:open-crossing-plans#NIB.byPoint", "07c9ee2a8ee17f40d3a6c8866c6d8f8e93fea771da5b4f12e691d03b89d40f8b"], // RM1.5b: a printed negative half rounds away from zero (was 0c449518)
  ["table:open-crossing-plans#NIB.byPointNarrower", "b02693d84169ab729c62627cf765e0d757bd515c7471b50b228a1a6bd5134e4a"], // RM1.5b: a printed negative half rounds away from zero (was 27c2b55b)
  ["table:open-crossing-plans#NIB.acrossLine", "ec609e1d5f4f335143e67011b0ccfb2923d4013f007bf2a14293d3fbcb516d58"], // RM1.5b: a printed negative half rounds away from zero (was 0009c3b5)
  [
    "table:open-crossing-plans#NIB.acrossLineNarrower",
    "a9f6b94436e23b95717699be198a1e1d20742616ea87e9b9444af3f22bb4d2aa", // RM1.5b: a printed negative half rounds away from zero (was 59fb6044)
  ],
  ["table:open-crossing-plans#NIB_HOSTS.under", "fca6e87a7a169738c5f229a53484a57199574cf53261a9fdcf914ceba4e7c360"], // RM1.5b: a printed negative half rounds away from zero (was e00f44de)
  [
    "table:open-crossing-plans#NIB_HOSTS.underNarrower",
    "d11c86aac016c9ff1613fc2a243d94e7dcaa42596de926db1987d87941aa2109",
  ],
  [
    "table:open-crossing-plans#NIB_HOSTS.stemAtFreeEnd",
    "69900e8e55bf459092d87ab9200d203e4a8eb5479c0bd03f87f3b24d5d2fd684",
  ],
  ["table:open-crossing-plans#NIB_HOSTS.stemClear", "649772d006e9e624174d44bb206d3ba80892e8820aca9c7850b02ffdd89000b8"], // RM1.5b: a printed negative half rounds away from zero (was 029f7e27)
  [
    "table:open-crossing-plans#NIB_HOSTS.stemFromFreeEnd",
    "b8288503d9379bbec2e0d37c628f4be42b22ec8bbf6df91493db78a435b6c8c1",
  ],
  ["table:open-crossing-plans#NIB_HOSTS.underOpen", "c44ce562526dca2736f37bfdf6e118e935f648454aac16f6e6307a179c1e69ad"],
  [
    "table:open-crossing-plans#NIB_HOSTS.stemByPoint",
    "29aa344964d0624bf96bd816d54269a4c2941516f02d5ca8e19cd07e3960cac4", // RM1.5b: a printed negative half rounds away from zero (was c7ecd874)
  ],
  [
    "table:open-crossing-plans#NIB_HOSTS.stemByPointOver",
    "6902100bd619356463e62e89af855626d965acd5d81f3c587ac5baa129b0bb08", // RM1.5b: a printed negative half rounds away from zero (was e4ed167e)
  ],
  [
    "table:open-crossing-plans#NIB_HOSTS.stemAtWall",
    "37245de2b4c49fc59cb906adcc9fa789756e27f03bf20827026a6af8672df81b",
  ],
  ["table:open-crossing-plans#NIB_PLACED", "624d3b9d2e2d290da81089bcc79a1d2c4bc25fb1eccc5bffeb3f3a534477c033"],
  ["table:open-crossing-plans#THREE_OPEN_PLACED", "69b5e929d557bae1e72c0132dedcd1cfee3acb274abc3fd9676263ac780ef05e"],
  ["table:open-crossing-plans#UNMOVED[0][1]", "07f4e9ce1f438cbc28fe7ee4c2601478eb009fc887461f0c44cd1c3c23a6587d"], // RM1.5b: a printed negative half rounds away from zero (was b4146a07)
  ["table:open-crossing-plans#UNMOVED[1][1]", "895e3622e66e58ee236874420b204ed33fffed81ae7d840ead4c6712ed61384c"], // RM1.5b: a printed negative half rounds away from zero (was a1572b7c)
  ["table:open-crossing-plans#UNMOVED[2][1]", "9192f25e6b3ab5937355e08ac8f06d7b1d6105145eaceafcdd37a70e67f427ae"], // RM1.5b: a printed negative half rounds away from zero (was 04f029b7)
  ["table:open-crossing-plans#UNMOVED[3][1]", "6c25dec9adbf580f15a0dc9d573c97538769cf95b8554ab588634b92cfbc8b6e"], // RM1.5b: a printed negative half rounds away from zero (was deed2d88)
  ["table:open-crossing-plans#UNMOVED[4][1]", "13e05b860f4e241d2c6fdabaff908f92bf75e24da12c5660eff3b1e63e85d385"], // RM1.5b: a printed negative half rounds away from zero (was 1522a3c6)
  ["table:open-crossing-plans#UNMOVED[5][1]", "dc8fa7a93803ee963c5087a1c07504da6635258caf2038048019b9d047abaa1d"], // RM1.5b: a printed negative half rounds away from zero (was c968edb7)
  ["table:open-crossing-plans#UNMOVED[6][1]", "ac787b2b56216e970c7635acf809e2ea48edc5eaaea11f777a286c5d30c663d8"], // RM1.5b: a printed negative half rounds away from zero (was ed94d0de)
  [
    "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[0][1]",
    "5a459091d9b8624114c34e6a609219cc8ad6f8eea03a35588ad4e411885b085b", // RM9.516: a default sill is marked `sill_default` (was aaf83a11)
  ],
  [
    "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[1][1]",
    "41c48aa4bcc4b1f20e1dda4dae0984af00445c498fce6364f5d798a2f1a54f71",
  ],
  [
    "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[2][1]",
    "1950813ad5caae9b1b7c570c0932da158a195716d348ff7db32c143ea6c68d93",
  ],
  [
    "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[3][1]",
    "fc34cc55838967e0e99c39f8e25b2052d8da695850210f45a59f9a38cd2b8637",
  ],
  [
    "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[4][1]",
    "e5805a121584cd6724a2f357c5a3322c2fee3c6c6cb838bfe3a794cd356930fe", // RM1.5b: a printed negative half rounds away from zero (was 85cfe718)
  ],
  [
    "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[5][1]",
    "6c8ac9bf441b747bfc7f34df2b3e60b0f3ff3b56f13115d5dee3a663b9eabb3b",
  ],
  ["table:rectilinear-rooms-plans#COMB_PLAN", "b3673593302c05e9ade8c6e4cd0b00563334b5ce48bbbce775218f9354ab0ba3"],
  [
    "table:rectilinear-rooms-plans#INTERLOCKED_PLAN",
    "b229bafbf59ca1fb429b448f0c313e3bc4808cc1ba1a3cb186a504814a913f29",
  ],
  ["table:rectilinear-rooms-plans#ISSUE_PLAN", "b022b21048e56b8de7e49f0482b051f1361763a61e23a05be570265e9c8c3b02"],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[1][1]",
    "d323196be6030a93395a8cce964ce95f7960f705d14400fbff0b2bf081544258",
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[2][1]",
    "871ef7c50078f983ae4e062e3f6115eba21efbb4e8e4001516dfbcd1cd9aedf2",
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[3][1]",
    "b623ece8b2ca1e495c79dd5289d9b080cb91fba7ffc603140f2d609731a8e0af",
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[6][1]",
    "0584db965c549a34be56449a3e1d6e54998a3136709d61b2e6c0f8cf78b37115",
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[7][1]",
    "a991e5e39886fa73f387777c5dbbc6afe2c2281982e178c1b7a4dd00aa8de6a8",
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[8][1]",
    "9fbfaa6bf5824ffe443c21c8613dade5768ffcde2913a058e2673c11c9fb38c2",
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[9][1]",
    "1f96bdf04bb7acec002f3bf23fcd67fcd07f43fcdd0eb5b7c1686f79ef3afb18",
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[10][1]",
    "c47717416d0954cf16695be25f768d4e9d6220cc142c33bf62b6e20b408a30eb",
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[11][1]",
    "66e6d9cee8eb634ae69cbf03a0d57350f74027fcd655011288a76919779808fe",
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[12][1]",
    "2d9267520b700e62da1ffa63c00a852ac940023f643fe711ad42ff552abf54a4",
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[13][1]",
    "6b47e52878435a1a25fadf9f6b5f9ac57f65feca6d9d1abc2d1fa756dc9cd351",
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[14][1]",
    "019ccebb2d4684de2ddaeede8579428d6fc1d644a0d5c6ed2297b06424db1cdc",
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[15][1]",
    "fe4e9bf7f409b9f59e6102d73397258c5220682df813ad745692c269324879c8", // RM9.551: lint hints name a change that was tried (was 5fd35cfc)
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[16][1]",
    "a11a43b6519fd0688b40f1b6aa4b2ce3ba292c77e35ae341811a24e8e706154c",
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[17][1]",
    "25f8cf57005e99c18df0bf56cb7c448cdeeb47cb29976c3ec539e39770a3ca46",
  ],
  [
    "table:segment-select-plans#SEGMENT_SELECT_PLANS[0][1]",
    "f9511d53104e4783997f4e03db2e2f9c6800d329444a4cfe4db4697f7d407109",
  ],
  [
    "table:segment-select-plans#SEGMENT_SELECT_PLANS[1][1]",
    "95bc7ec52d5f6995e860a4b31542a9cd5df5d76a60b89338378d818306d6e4f5",
  ],
  [
    "table:segment-select-plans#SEGMENT_SELECT_PLANS[2][1]",
    "a71971af60f942c362a99e5e4f9d1b72215023aa8a94774a804a5f7b0d30ecf3",
  ],
  [
    "table:segment-select-plans#SEGMENT_SELECT_PLANS[3][1]",
    "9f94f33a0c92def567773ba6f9457662b40fe8e9b2815c709fe9057a3f8f7ad7",
  ],
  [
    "table:segment-select-plans#SEGMENT_SELECT_PLANS[4][1]",
    "6018d8a035d705bb75fcc144f5aa378b64074eefe2f9c9e11e98389eca14ecee",
  ],
  [
    "table:segment-select-plans#SEGMENT_SELECT_PLANS[5][1]",
    "bdfa0c557e5c3653610eee94b8f9f9c1983a262b0f91b31ea86e1a7f4708e741",
  ],
  [
    "table:setting-repeated-plans#SETTING_REPEATED_INLINE_ROWS[inline:every-setting-once]",
    "70496488c3153bd5982e9be5770077e4b146b760676c63302e9bf01cea4ec705",
  ],
  [
    "table:setting-repeated-plans#SETTING_REPEATED_INLINE_ROWS[inline:datum-and-theme-from-once]",
    "ffd6838397e46cf3c96b41cb00a4fc55f9d3839b9f962646bb3e41b219b5e799",
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-the-word-as-a-name]",
    "e281fe670e21173f4800e7c2f8305faaa5f22f78fa57d57bc2c0e6634c84ad1d",
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-a-room-named-axis]",
    "6683b15ddf327a6b87f756c3cfd78aa956238b5ccd1334fbb6bd2a09ee15aa5d",
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-at-axis-the-binding]",
    "37a680123c7ea03942d990e10ea8c0ebb339b7a403d8e12193633b58bf725566",
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-at-axis-the-datum]",
    "75cbbbc1436ac3118237fddee426f4e8b6033a79e3c138362860c3d9ac0c4008",
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-at-axis-unknown]",
    "c09d342b5e6bb79f781ac07402304a4a4f66abbe61476998fc05fee88d91e755",
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-keep-on-a-wall]",
    "49e43a79241a523443875421b5c9dd88c2c8b41868a4ae0cb7ec68f75157c0d3",
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-keep-a-column-aligned]",
    "f2dd345fa40070956a4b7f2b7851c1ffb5231c96959340dc7fe081e1755d907a",
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-keep-a-column-fixed]",
    "58bdb72df6b9d6d6a67f2aad369a9782a339d87d8aba96176350687a75726ff7",
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-keep-a-room]",
    "08b1f3688de5403c68c9c31b5944a0a6d9d47623d460def3a570ed7883311044",
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-keep-unknown-label]",
    "314f8a53b552adfcd12243fbad0c58efb7be004a2a0fe974bb36b37911e591ae",
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-two-storeys]",
    "113f7ed9d6ab254f925252060ab5586ceca468c032e158149061a8120af5c0c0",
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-two-storeys-one-value]",
    "f4fa99537518ae6fce12d8a70d1a39002bc34facef432a91207f2628accb48da",
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-a-placed-wall]",
    "c4f48e50c9b0273b4ae6eba8dd01359108e022d6e51190456dbfafd293e8b02e",
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-a-datum-too-early]",
    "10e183379b2156015cb8edf4742c947db6fed2a865207dbb300b649dafb292cc",
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-a-datum-in-a-function]",
    "095db4b5ee5ada4892e5d2f88e1d125ce3744af166b335f43335cd2c0134624c",
  ],
  [
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-word-as-names]",
    "c582884f66f018cafd8b2d6ee47bd58662a8ea69b6e0dc7e6045b8cf109723d7", // RM1.5b: a printed negative half rounds away from zero (was 749ee56d)
  ],
  [
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-macro]",
    "0998cfc75f7d36ecc385b1ea14dc50f420603296846137400918ae035576b986",
  ],
  [
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:every-table]",
    "826eb9e51823a72f6361abf649b5e0e4ba582a0d08fc6f63ace5e2f45f14ef88", // RM1.5b: a printed negative half rounds away from zero (was 99c9d3fc). RM9.528: what lights a room, stair arrivals and slides that fit (was 9921c9d0).
  ],
  [
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:fractional-sites]",
    "0fc1746dde0a70298204775ab0612a858e88793d9eabe7b192d217fe5ef32320", // RM1.5b: a printed negative half rounds away from zero (was a1f46a10)
  ],
  [
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:curve-call-outs]",
    "dde11a9e239ff895560fff89e5a078e14b0815bac041eac28f5d368a5eeb8f2c",
  ],
  [
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-0]",
    "69b501aab6cc09962d3c4a5a04be01f2e2812f9e696ff891d1107321c08fc5ee", // RM9.146 (was 3fe51ab3): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 3fe51ab3
  ],
  [
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-1]",
    "69b501aab6cc09962d3c4a5a04be01f2e2812f9e696ff891d1107321c08fc5ee", // RM9.146 (was 3fe51ab3): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 3fe51ab3
  ],
  [
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-2]",
    "69b501aab6cc09962d3c4a5a04be01f2e2812f9e696ff891d1107321c08fc5ee", // RM9.146 (was 3fe51ab3): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 3fe51ab3
  ],
  [
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-3]",
    "69b501aab6cc09962d3c4a5a04be01f2e2812f9e696ff891d1107321c08fc5ee", // RM9.146 (was 3fe51ab3): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 3fe51ab3
  ],
  [
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-4]",
    "69b501aab6cc09962d3c4a5a04be01f2e2812f9e696ff891d1107321c08fc5ee", // RM9.146 (was 3fe51ab3): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 3fe51ab3
  ],
  [
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-in-a-level-0]",
    "f7523cfea413edd4d4815493eae3d600d86b0d687c443c61f8e0725b8af103a6",
  ],
  [
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-in-a-level-1]",
    "f7523cfea413edd4d4815493eae3d600d86b0d687c443c61f8e0725b8af103a6",
  ],
  [
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-in-a-level-2]",
    "f7523cfea413edd4d4815493eae3d600d86b0d687c443c61f8e0725b8af103a6",
  ],
  [
    "table:site-datum-plans#SITE_DATUM_INLINE_ROWS[inline:site-datum-words-as-names]",
    "44a1da9d0dfec716b79a4f2261b0a893a43a6ebd4f62cb757cf024633f92f2e1",
  ],
  [
    "table:site-datum-plans#SITE_DATUM_INLINE_ROWS[inline:site-datum-level-and-ground]",
    "591559a784a2ca9b99743a1282a7e970931a81b5ea2ec70742da87525f5b384c",
  ],
  [
    "table:site-datum-plans#SITE_DATUM_INLINE_ROWS[inline:site-datum-no-street]",
    "9e75af4cd194f7b490ecc719cfe578cc3be3237ee82451cbdda7aa46f1682624",
  ],
  [
    "table:site-street-optional-plans#SITE_STREET_INLINE_ROWS[inline:site-street-rule-fires]",
    "8a60d0e831f390d2e2096558de7c7f8ed700c601387d1351920d1f186a76fc38",
  ],
  [
    "table:site-street-optional-plans#SITE_STREET_INLINE_ROWS[inline:site-street-south-turned]",
    "a872a51cdc5be41ab22223161eb509aa09042e89e205073a17153ac6b257aa4c",
  ],
  [
    "table:site-street-optional-plans#SITE_STREET_INLINE_ROWS[inline:site-every-field-storeys]",
    "02fb42580a3499e5c26752155e81bfb663ce2cadcee401b1c9c3a0e0dd9fff3f", // RM9.516: a default sill is marked `sill_default` (was 20a89a29)
  ],
  [
    "table:slab-clear-plans#SLAB_CLEAR_INLINE_ROWS[inline:slab-clear-words-as-names]",
    "bf86abda2519a03a52593de4e505b0e41b449a96d66639420bd0075666ed820e", // RM1.5b: a printed negative half rounds away from zero (was 3889d762)
  ],
  [
    "table:slab-clear-plans#SLAB_CLEAR_INLINE_ROWS[inline:section-words-as-names]",
    "fbe876c4acc31619031cc3a92e1c215d52a07aef9b89d77c0a348682a76817e9", // RM1.5b: a printed negative half rounds away from zero (was 9b0749f3)
  ],
  [
    "table:slab-clear-plans#SLAB_CLEAR_INLINE_ROWS[inline:slab-clear-macro-after-height]",
    "616424875e1d2648814fe1239fb884611ed0b24ef7f243e36fd0f063297f6fd8", // RM1.5b: a printed negative half rounds away from zero (was 3cb2d742)
  ],
  [
    "table:slab-clear-plans#SLAB_CLEAR_INLINE_ROWS[inline:slab-clear-storeys-without]",
    "00eb0874bf5de5abed7cb052b2dd77be7dd9035ab21b3dc5dc97c686e845c23c",
  ],
  [
    "table:swing-building-plans#SWING_BUILDING_PLANS[0][1]",
    "96b2a18dc12769130e33a0855b192125c18492ceaa39328dd823970b8892728b",
  ],
  [
    "table:swing-building-plans#SWING_BUILDING_PLANS[1][1]",
    "068dbff2b254a7ef274b2d1e1873055b8df390c5fab75d6380c681551a104b8e",
  ],
  [
    "table:swing-building-plans#SWING_BUILDING_PLANS[2][1]",
    "23816bbd8d527c6b7a93e654eb3be4519ecef9be4af4f3813d168bcb867efddc",
  ],
  [
    "table:swing-building-plans#SWING_BUILDING_PLANS[3][1]",
    "d34aaae101a5d8580a39da1b98284b935634ec7a741343f3201d6028f2a85770",
  ],
  [
    "table:swing-building-plans#SWING_BUILDING_PLANS[4][1]",
    "a14230c50f68d18b48bbfd7da23af589cd7bee8ca38babb2c7c6b0102716fea2",
  ],
  [
    "table:swing-building-plans#SWING_BUILDING_PLANS[5][1]",
    "0f71f9060ab451219f69b2a31f60843dc40207d5c9790e62decc6138635fd493",
  ],
  [
    "table:void-rail-plans#VOID_INLINE_ROWS[inline:void-rectangles]",
    "4bcedc16f0e0e26405b03b5b7b2ab27c7aaa16d98e39675250fe081bd1340409", // RM1.5a: the on-void hint quotes the gap from its room (was f1ea90d6)
  ],
  [
    "table:void-rail-plans#VOID_INLINE_ROWS[inline:void-placed]",
    "ea2e65fdd926b5026f71b932336c40046b3791ce6966bf5152c37388e0d9174c",
  ],
  [
    "table:void-rail-plans#VOID_INLINE_ROWS[inline:void-in-tiling]",
    "b9c8c691cb5e798f03b7f8c387b38e87d33310f1aafcd412384498197a0f3d05",
  ],
  [
    "table:void-rail-plans#VOID_INLINE_ROWS[inline:balcony-rails]",
    "573f5069c6048aa2a6b796efccaa9ce39511c538bd7f44b67532a9b32e4de922",
  ],
  [
    "table:void-rail-plans#VOID_INLINE_ROWS[inline:void-words-as-names]",
    "b189147259943d83fa34402f3cea1187c6b9d06ac7dc5d311d78565e64c003a4", // RM1.5b: a printed negative half rounds away from zero (was 48878edb)
  ],
  [
    "table:void-rail-plans#VOID_INLINE_ROWS[inline:void-refusals]",
    "83cfb06c5aae4f7c37f58f904f13fc9a32106429e210f7eebed9352ea4e920a5",
  ],
  [
    "table:void-rail-plans#VOID_INLINE_ROWS[inline:outdoor-polygon-and-rail-refusals]",
    "f48cc5a1ac02668717a03efb4b537476fe72a46b7ff98d27284f7c0fbd77b8be",
  ],
  [
    "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[0][1]",
    "5e70fe39e6f6bfadd98baeeb0174be65957618ad9ff7452dee55a273f4e39fca", // RM9.516: a default sill is marked `sill_default` (was 46c756a3)
  ],
  [
    "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[1][1]",
    "05373d683345e5dc0b40ad2afaf19c4be131f65de6f85a315389a332b7285e42", // RM1.5b: a printed negative half rounds away from zero (was 8447853a)
  ],
  [
    "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[2][1]",
    "5925f798c6b5cca4a7b1e83b64cb24ad6e810dc132092cc6a16e2e0ec368c3dc", // RM9.516: a default sill is marked `sill_default` (was d27f327f)
  ],
  [
    "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[3][1]",
    "c510a75dafd9df600fdaa9059b22ac936c842be5e19670ce2d2d0507f7de9773",
  ],
  [
    "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[4][1]",
    "19be71b6986c26a793ae53b2d297e0530eb0b51021b94959ba822a2e08694236", // RM1.5b: a printed negative half rounds away from zero (was ce08de4a)
  ],
  [
    "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[5][1]",
    "1f4fb408b16b085005e80e9768e4f6b1c4e13e13eb8041750d808a7b622e6328",
  ],
  [
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[4][1]",
    "aeafac70a36cb08ce88d4c572ea62b597fce1042665d4614093f0548f5155f3a",
  ],
  [
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[5][1]",
    "da6c3145943064039eba93b0c6a74e2612f7ce28b016eef26229098545e50685", // RM1.5b: a printed negative half rounds away from zero (was 74854dc0)
  ],
  [
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[6][1]",
    "17eedb146dc273ddda2bd2375317b8e43696e9be6d3188feb5b9072d7fafee19",
  ],
  [
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[7][1]",
    "b0b5c7d301aff3e4f37033aa7613141f302086b0037d47d1fc5cfefef53ae17c",
  ],
  [
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[8][1]",
    "5175630e99b1863600e2ab57f5b803c7ea953d08e7d5264b52612b31b87c8052",
  ],
  [
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[9][1]",
    "b2be562feb989354def3e52968d1bc32d18935408f30a63729c3c3e0887ec406",
  ],
  [
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[10][1]",
    "5459983fe56184cb0fccbbca3d7b5c514dae4ccb6f62b1a01c76e11457d0f9bf",
  ],
  [
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[11][1]",
    "aee3665ae847bcdc99ab5244e9425e608f31ddbf31146c108f5d4fc43efd623b",
  ],
  [
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[12][1]",
    "2ee033192ebca84b6e8d593937ed348915530b2805b38f8d339ad7a5a6d6fe02",
  ],
  [
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:window-words-as-names]",
    "97dde6bdba175a9b679a0eb43d37e74da5ee3feab0d9192ef0a2fedf1b33421c",
  ],
  [
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:window-every-path]",
    "20dbf8eb3192ccf784e55f5c925d54590016fd22ffc54ab7aaa7d62f49098697", // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was cd0df5da)
  ],
  [
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:window-placed-and-curved]",
    "acfa7f432f8cce5fa53dd7dfec7af3fc0ac02da9342cd47fd47b197da3fabce9",
  ],
  [
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:door-every-older-kind]",
    "362a4ed6f2401752ff182965c7148dd217dd5e6077d760dc44bc7c487359747b", // RM1.5b: a printed negative half rounds away from zero (was ad29ef7a)
  ],
  [
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:door-sliding-mirrored]",
    "daa4259a5cedf9b05ae215ffc30a465b25abe93744910ff8f5827ec750822837",
  ],
  [
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:balcony-windows]",
    "99e4f6929bfee10da73bbe122f19a14e9f1eec72bd5b36502f60859bce444276", // RM9.516: a default sill is marked `sill_default` (was 6a398546)
  ],
  [
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:door-narrow-and-double]",
    "f80c0df7b466b1b77453314477f5117987de2129f2c098361fce5c75856c68a0", // RM1.5b: a printed negative half rounds away from zero (was 0114fea3)
  ],
  [
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:window-refusals]",
    "6888bdcf69aa234687897aa16ba5a5ef71882e2fc179cb0a55cf21c361135eea",
  ],
  [
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:window-parse-refusal]",
    "a6a1cc4a65be485a7f2a29bf4b6884faf90d37e0c8689ba5c5c0a85d8685e949",
  ],
];

suite("`wall … retaining` — the byte-identity law", () => {
  it.each(BASELINE)(
    "%s: the payload is the one measured before the clause existed",
    (row, digest) => {
      const src = ROWS.get(row);
      expect(src).toBeDefined();
      expect(writesTheClause(src!)).toBe(false);
      expect(allStoreysDigestWithDiagnostics(API, src!)).toBe(digest);
    },
    30_000,
  );

  it("every row has a digest, and every digest a row", () => {
    const pinned = new Set(BASELINE.map(([row]) => row));
    expect([...ROWS.keys()].filter((row) => !pinned.has(row))).toEqual([]);
    expect([...pinned].filter((row) => !ROWS.has(row))).toEqual([]);
    expect(RETAINING_INLINE_ROWS.every((r) => pinned.has(r.name))).toBe(true);
  });
});
