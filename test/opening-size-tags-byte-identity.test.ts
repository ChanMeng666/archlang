/**
 * Width tags are opt-in. The pins were measured with allStoreysDigestWithDiagnostics
 * against git archive 61072a221 (before the contributor's feature), with imports rooted
 * at each example. Each row covers every page, describe, lint and compile diagnostics.
 */
import { expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { legendLawRows } from "./helpers/legend-all-law.js";
import { ROOT } from "./helpers/rectilinear-rooms-law.js";

const pins = [
  ["examples/accessible.arch", "5f69fe78d45db6b096e3e7f4c44bfcdb537c4201d06fee8780e813112869f20c"],
  ["examples/aquarium.arch", "0d4ae229f5ad16397ba93dc0aa90d6fb0a7eab0cec0253bd43e619c3292e08b2"],
  ["examples/attached.arch", "07995653257dff5785f4fe210e3c4f6f9d6fc35165be2e5ae34df364079029dc"],
  ["examples/bungalow.arch", "852b984b3529a954fac698b22d66e70309182f98bc6ece734dfa91e1d31afd59"],
  ["examples/classroom-block.arch", "aea6fc4e8e7c69c56c38c7994422a859d3acb3ad66eba885a0a3684698aace96"],
  ["examples/clinic.arch", "2a9eaea40616d99a71edc74ac5e3c5c4fce7409215299aa28ef2b06bf88cd5b7"],
  ["examples/corner-cafe.arch", "e9cd949298b818eb91313d283d80691e1f6d9fda4fd8250af0737e126794bb1a"],
  ["examples/courtyard-family.arch", "501313705907b9180cabd8eb1663fc738ab660a03471979d58a9f1a90a2442d8"],
  ["examples/courtyard-house.arch", "764dd817c315d3a0907d6b7c66d64dafcca0cc24e1cdadac424b772a359ce197"],
  ["examples/furnished-flat.arch", "4a8ce457e99e684bea8e6aa9f8e5aabf58236bfa324d26aaec88bad75eee62bd"],
  ["examples/gallery-l.arch", "f3d86da1d7aed260f386efa6ca98b440c89ee7b2b84b0d0937401c72d7bb113e"],
  ["examples/garden-house.arch", "1314f10ef759a854c55bee02e731f042284e9fdcc5fab051a480f7e18673308b"],
  ["examples/garden-loft.arch", "3e3be92482637bf2568d5c6986e992601a05532ae0aaa2962aff494343cf8a44"],
  ["examples/hexagon-pavilion.arch", "710beb6b4ec6ee8b1f816dc9aa0e11d2d5748ee2ea3d5e7ec4f5cf8863d2b2fc"],
  ["examples/hillside-villa.arch", "90afea4acc2adb67cee66ef8399f994e6bf58cd933a7132b4e8bbf5a0f8875f3"],
  ["examples/imports.arch", "5a91a38272c39323c0677c610e301c16e7c353a3aa746acfb4dbf2662f4b61fc"],
  ["examples/knob-flat.arch", "8d632bdf6842f39ba4b4a83c1f842fae1425b33bee154ca1d80e81da5de70c13"],
  ["examples/laneway-house.arch", "967ae840baad704b82377f7b9df43f6213843946b4e80b024523b594db1c028c"],
  ["examples/lib/doors.arch", "f57eaea084d2e6e62b85b8450ef96675e9f1466bea9aff24e2869f2d6f0c9804"],
  ["examples/lib/fixtures.arch", "57d6c78e2eea8451a9b32a5828f3babb24b0251cc5c3b72675b431be22b3f310"],
  ["examples/lib/furniture.arch", "adf16d60e17d76d76f092f95fb24dab4b7ba5ebaa977ed32bcc3a8eaddc7e05b"],
  ["examples/library.arch", "1715ba3d752193969f90fa80889c1096dfdd2867041ce8938cfdcfb77e85f601"],
  ["examples/materials.arch", "1c5101454d0b44dd5f7e6ca1ce948dafb90d31924dfd0cb4ba90ca69f5872f50"],
  ["examples/museum-wing.arch", "add9b13a425ec75dd2b88c4eba087465228822c37321b3d1952db6f0795ef6c7"],
  ["examples/museum-wings.arch", "4acccb8ead0234e18186574c23a4c795d32c6a8f819fc67a983cebea337b8b29"],
  ["examples/museum.arch", "bf1d425c9bf21d6ddb3e4757f53a1820f186cca67c3300c0a6ce8eb6b4e73713"],
  ["examples/one-room.arch", "8c47e263f778993d69c2f85d07a24b3a62c0b96d9f17ccb5cd9ebf2af6fa0120"],
  ["examples/parametric.arch", "8fe64d766bd54fe07f8d70616d90323ad82e0cb7e48c58fcb72c32ab7f35ccaf"],
  ["examples/practice-office.arch", "c6d08be2802b2b9b4b43b78c44c0b4770f7a2904b2fb6839f241292f4ea5b072"],
  ["examples/relational.arch", "28d82677ca80c63c5c886ed7f4f24405fa89c5aec6b602b0b1390e6b5d7781e8"],
  ["examples/remodel.arch", "42e944e1ecaaa4904cb3c2ce87c148ff84c3bb8f4c338d8de9fa4c7e66279b96"],
  ["examples/sheet-notes.arch", "a269821bf0a7a5da04e17b1294235417eaac4c9f5102beb2aee8e5e816bf6acb"],
  ["examples/showcase/cafe-bakery.arch", "dae2e3af20812a89450e16c39609cc977675b5f7f8080bef14ff9d633fd6ed88"],
  ["examples/showcase/city-apartment.arch", "f71e0122a35abbb6441ee5b4b59d15910e1a577ba4f3aba90970f6908f712194"],
  ["examples/showcase/courtyard-home.arch", "3ba4f14fe5f057133b65e4195966a99738646b745ca2ab681befb8ea8af6817a"],
  ["examples/showcase/drafting-sheets.arch", "0a602fe6bf1e868b39a2c300bf62e4c8c00e7b9c3197581b06a8e6dff7e32232"],
  [
    "examples/showcase/drafting-sheets.blueprint.arch",
    "1f4a71b32736406715614f7e80a899de2563aa66c0a665ffe2e393c3f899e946",
  ],
  ["examples/showcase/drafting-sheets.dark.arch", "d916c49f0a43afb38af38bf3efcd7a2d2eb940c52f95c9d49afa365652931706"],
  [
    "examples/showcase/drafting-sheets.materials.arch",
    "bcb4553f5c0903d5555bdd52233f2e647a82ddbcad6054d369fd85eeff13cccf",
  ],
  ["examples/showcase/drafting-sheets.mono.arch", "37ad37e0edf594f794cf462edbdb0e0e4425a0dbb474521ce65e4ac8d957b3ae"],
  [
    "examples/showcase/drafting-sheets.presentation.arch",
    "e3190045b252d2413a6c424ecc4530dffab9fcd14e1c59541c8a09ff0c0cacc6",
  ],
  [
    "examples/showcase/drafting-sheets.rendered.arch",
    "07ff37d4e1679193f97c4efc40365b66971cc16048b35df5701ce0f40a47f890",
  ],
  [
    "examples/showcase/drafting-sheets.theme-from.arch",
    "2db768ab6175c1590117e5d0f73b1a9825c0b8191fe8601435f5dfb687362a92",
  ],
  [
    "examples/showcase/drafting-sheets.theme-override.arch",
    "aa1655d8d26cd73a8efcb870b75c961eeda8f6f39aa688667188ccc712bee85c",
  ],
  ["examples/showcase/ferry-terminal.arch", "4907f8d67dae0f58d1e441fcca521cf00ffc0d56cb6098ef574a8dbcfd5dd7e0"],
  ["examples/showcase/first-room.arch", "848f4163ab9c5f0cf3cd8b66f0a038004ce8fbb1c5e3c0d1d8df89a25e1661c1"],
  ["examples/showcase/garden-cottage.arch", "cc477f1c264a50f84c6b4584fef224c58e8d0bdc04b2f5c4ffa8b70a2ddbc575"],
  ["examples/showcase/garden-courtyard.arch", "1907b70bc719cc56f7ec83f4d3ee10a721cbe7a9dfc0014e09428da5de4cb0f5"],
  ["examples/showcase/health-centre.arch", "85f3462404eef98bde8f7f60e99383260b5b90c751c799fe3442bef0f7c14212"],
  ["examples/showcase/kit-of-parts.arch", "043613a09b88f3350929eb94ca94ac5992a049ed4e1fc6edf6329c563c5371b6"],
  ["examples/showcase/kit-of-parts.inline.arch", "043613a09b88f3350929eb94ca94ac5992a049ed4e1fc6edf6329c563c5371b6"],
  ["examples/showcase/lib/bathrooms.arch", "3a82849517b2be87feaacf26f839adb6cc2a4ce37dc5ce0f48b50fc5be1b2dab"],
  ["examples/showcase/lib/furniture-sets.arch", "55be5f354a09b0b6515210be793da674401a7937cf007072e502e61516a5e0f6"],
  ["examples/showcase/lib/kitchens.arch", "5e2a982bff2bf07b886814c479afddd7eca4ad23d2b138b0381a55bf12ca9165"],
  ["examples/showcase/library-pavilion.arch", "bb81252a3d1e7a3e2e1a505f1982d4d83655240e70b06000a108332480a6fd01"],
  ["examples/showcase/renovation.arch", "a907341f53fc4ab0066ea35e151bc271c23085424def8fae8b31061a13a62878"],
  ["examples/showcase/riverside-house.arch", "fa8e125971881dc594cb7a7770da9983ead82832777588689722fadddf792c18"],
  ["examples/showcase/row-houses.arch", "be73bb4f03c380d97226f3b92248dbeb4cd48ff3053e93263176afb4652db659"],
  ["examples/showcase/studio-office.arch", "40aac189913bdb4f2b0c4d1d3d06e1571a9772b100b6cb991579d82329924d09"],
  ["examples/studio.arch", "92e5f9d00f7be49783216559e7eeab5afcfa45a7e9ff627536d1165032fb0dfd"],
  ["examples/terrace-row.arch", "fa5792f32b7fce327dca317c0d470b52bc6f084a9e5f68905f73561b7079ce16"],
  ["examples/themed.arch", "cd70df9bc17b3e5a9e40cf8fad8379242677ce17b162cc409cdb5a017423c42b"],
  ["examples/tiny-house.arch", "23afd6e93616ad749ebb5684eca931c5e739df5b826865ecc3f6c2e0ec6387a0"],
  ["examples/townhouse.arch", "1de04443ea0bf0a5d0c931f9266cd7eda397b69a2d51b6ada26a5a5416769c82"],
  ["examples/transit-hall.arch", "649e39d370d434467bee6f23ad8c7fc0bef578d44081f18d96ec82ed2532c5be"],
  ["examples/turning-stair.arch", "547f1250d36f3a1cc96a0a50d6ae54f42cd5de602c3f99c71492ebd7c849ec6c"],
  ["examples/two-bed.arch", "9c7b7d3e2d472ba4a06b09b7f3c30a44f60155bfe40a741fd835ecaeafb18d0f"],
  ["examples/two-storey.arch", "9eb43412365c3a3871cb9ed9f86f0b790ff8f2f6bd59e9c98963f3df1d486f40"],
] as const;

const rows = legendLawRows(ROOT);
it("pins every shipped example, including the showcase and imported plans", () => {
  expect(rows.map((row) => row.name)).toEqual(pins.map(([name]) => name));
});

for (const [i, [name, digest]] of pins.entries()) {
  const { src, dir } = rows[i]!;
  const opts = { world: makeNodeWorld(dir) };
  it(`preserves every page, summary and diagnostic of ${name} without sizes`, () => {
    expect(allStoreysDigestWithDiagnostics({ compile, describe, lint }, src, opts)).toBe(digest);
  });

  it(`keeps describe and lint equal with plain and sized schedules in ${name}`, () => {
    // Add at the root even when the example has no schedule. Equal-length twins leave
    // every source span comparable, including in multi-storey and imported plans.
    const end = src.lastIndexOf("}");
    const twin = (suffix: string) => src.slice(0, end) + "\n  schedule openings" + suffix + "\n" + src.slice(end);
    const plain = twin("      ");
    const sized = twin(" sizes");
    expect(compile(sized, opts).errors).toEqual([]);
    expect(describe(sized, opts)).toEqual(describe(plain, opts));
    expect(lint(sized, opts)).toEqual(lint(plain, opts));
  });
}
