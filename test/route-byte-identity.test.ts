/**
 * The `route` law (RM9.79): a plan that writes no `route` and no `show route` is byte-identical.
 *
 * The pins were measured with `allStoreysDigestWithDiagnostics` against a `git archive` of 879997dc9
 * (main before the form existed), imports rooted at each example, by this very digest body: every
 * page's SVG, `describe()`, `lint()` and `compile().diagnostics`. The same rows stand in
 * `test/opening-size-tags-byte-identity.test.ts`, measured by the same body, which cross-checks them.
 *
 * The second test per example is the toggle law: `show route` is a drawing switch, so a plan with a
 * route has the same `describe()` and `lint()` whether its kind is shown or not. The twins are of
 * equal length (the `show` line against as many spaces), so every span compares. A multi-storey plan
 * takes no route beside its levels (that is `E_LEVEL_MIX`): the route goes into its first `level`'s
 * body, and the plan-level `show` line draws it on that storey.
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
  ["examples/bungalow.arch", "74620c545e85d83162eb16713710c5516f83a2b275b249cdeaacfc80747baac6"],
  ["examples/classroom-block.arch", "99d88f74540cba67bbc81b2a83c1583ea776eddfc8fdf94ef695ffbe836d536c"],
  ["examples/clinic.arch", "f1544fcb815d57b85c8f9d3152404b636cf60bc0787e703d5b4eb1b2f724496e"],
  // RM9.299: fridge redrawn (was d740f0f9)
  ["examples/corner-cafe.arch", "ca1a6ee3e6a1beb8d88e700dd635ab41689497fcf4eff2edc4949071911d5f71"],
  // RM9.299: fridge redrawn (was 651f25bc)
  ["examples/courtyard-family.arch", "7c34ad4e47f4b9bf021ea03d0b25441ebff5f80468999234890fd67a274ee37a"],
  // RM9.299: fridge redrawn (was 889ec701)
  ["examples/courtyard-house.arch", "9840a280a2ece094387e604e4fe385b575b35df2b2b5ff6f23a86bf1cd8e02fc"],
  // RM9.299: the bidet redrawn (was 18632c5a)
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a6c9de10)
  ["examples/furnished-flat.arch", "7eadaa66429c67211b9fe24af3f0a359db92d20d475e6f3ebec85e8778de7a4d"],
  ["examples/gallery-l.arch", "18a96064fb9da89162e146ddd18b316cb6db1b548a6eff89f186ba4ae1037bfa"],
  // RM9.133: balcony rail written out on its three free sides, none along the door (was d8193e1c)
  // RM9.299: dryer, fridge redrawn (was 0a246a2e)
  ["examples/garden-house.arch", "41e20047c334790a04009d775ae2076855320b7734fc3d65ad3e3db386fbef99"],
  // RM9.299: fridge redrawn (was 0e156cc7)
  ["examples/garden-loft.arch", "2cf235b34651dca64b98116e9df3f1e5db4c5084cbda640f40c058e4496900c6"],
  ["examples/hexagon-pavilion.arch", "5e14cae9d49296087e534749c1c5af2058ab88f0e5807c9837a508f2c0955112"],
  // RM9.299: dishwasher, dryer, fridge redrawn (was bc081e81)
  ["examples/hillside-villa.arch", "6dc652dc8a2515f6516f911fe75e5d46abd2e1e49daa46cd1943b1ef6d58ddbc"],
  ["examples/imports.arch", "949341c0b02b21c01e40ff3974bc5209daeb71fb31802ffd63dec43f74ed9dfa"],
  ["examples/knob-flat.arch", "78121ce7f68f9a8fff844f0c369160855971c9e9dec82f60d8195f6ccac71658"],
  // RM9.299: fridge redrawn (was 559e9ffd)
  ["examples/laneway-house.arch", "a7cb1cc66ccb05bb57f0b95eece448098c8bd4a155645d37dec1c294136284c1"],
  ["examples/lib/doors.arch", "f57eaea084d2e6e62b85b8450ef96675e9f1466bea9aff24e2869f2d6f0c9804"],
  ["examples/lib/fixtures.arch", "57d6c78e2eea8451a9b32a5828f3babb24b0251cc5c3b72675b431be22b3f310"],
  ["examples/lib/furniture.arch", "adf16d60e17d76d76f092f95fb24dab4b7ba5ebaa977ed32bcc3a8eaddc7e05b"],
  // RM9.299: fridge redrawn (was 9814b7cb)
  ["examples/library.arch", "34c64562f0dcd4d155a4268d1f233739e09eb0d4d0024b1979fdbe6e24770d18"],
  ["examples/materials.arch", "576019fb694e0f1179d86e7df05040471fe1d5b69063690a9b4c546ebc52245e"],
  ["examples/museum-wing.arch", "4533ff6cff3dab15d558c785314f3b72bccc72a9f49e37b5dcaab815ce5ce6b6"],
  ["examples/museum-wings.arch", "6ba8e1e8ad2ef611284a39f7948f23ec877b64d7281c7b5a52c7032eef3c6820"],
  ["examples/museum.arch", "65efe54e8fc184e91b697802cfcb2e493e8af25f78002ee8449dcc2eb3af16b3"],
  ["examples/one-room.arch", "3cb63c1c69dace44f28f1ebe13d7e334743be2234ef787cf2e831a1469cd67a5"],
  ["examples/parametric.arch", "1d1e292f3a2a718c845d8ead56c532293645b6ac5fea15506fba3e5ca8fe1cce"], // RM-D228, RM9.124 (4) B (was 9d5cc323): the example declares `paper A4 landscape`
  // RM9.299: fridge redrawn (was 1d151495)
  ["examples/practice-office.arch", "969d4e08d91de42461268d3934dd21d97d53e4da23ce180ae13a5aeebd4bbfe1"],
  // RM9.299: fridge redrawn (was 10e13b28)
  ["examples/relational.arch", "8085351d02c115dd9bff18f4f8502c92a4b4951a9851b1ef6e7571c0e3bb0bb8"],
  // RM9.299: fridge redrawn (was 793b3090)
  ["examples/remodel.arch", "fac277e72f19acbd0b3d59ed874d78b0c310461e11d4bc67c903bc82c5cd55bd"],
  ["examples/sheet-notes.arch", "4b57206ddc28314545753b20e4a1b560f48de9d4d613d29a90de924b66b34f7f"],
  // RM9.299: dishwasher, fridge redrawn (was fa34161f)
  ["examples/showcase/cafe-bakery.arch", "8592a5a3ca10d5aa9d445a4520a40a9cdb7a9b0ef8bf46765170ebaac408ccc4"],
  // RM9.299: the bidet redrawn (was ce3110e0)
  // RM9.299: condenser, dishwasher, fridge redrawn (was 4eed0e3d)
  ["examples/showcase/city-apartment.arch", "eabe758de389d519e08047000a10c7d856da3dc298ad99e1d1aa2f3aeb52ae24"],
  // RM9.299: the bicycle redrawn (was 310ea148)
  // RM9.299: dishwasher, fridge redrawn (was 008ddfd0)
  ["examples/showcase/courtyard-home.arch", "1b7f40fed71c32b12c17fdf4b63572cc6c87327a8cf0994db8e2599958e0b6c1"],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 91c3a002)
  ["examples/showcase/drafting-sheets.arch", "3be508ad994050d6e4b3efd97480bd69e53692e76cd0cc3e1128e3765010da86"],
  [
    "examples/showcase/drafting-sheets.blueprint.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was cd4f5362)
    "b9a2f03cc4f617e366d2ddd39ac91306a2dbd536a47231944f15da980116d524",
  ],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was fce3b93f)
  ["examples/showcase/drafting-sheets.dark.arch", "353c68e0f4f8f8587200be648c4c55aee0d36df10c28868dfd77db46f1c583f7"],
  [
    "examples/showcase/drafting-sheets.materials.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 6fa2e562)
    "1650545b6ad38d32c2034d8869d6ab723b6886262d2fc27d0b49ba25683d0320",
  ],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 4678d85d)
  ["examples/showcase/drafting-sheets.mono.arch", "f29d333642d1043ff8a2e627c6cf7f336d42f196b9072d6b8dd914d534d01e0d"],
  [
    "examples/showcase/drafting-sheets.presentation.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 16efdcc4)
    "f4cb9681fef061650fa91fc7fda430b8878727c2eeb9dd6c595c4de7f263376e",
  ],
  [
    "examples/showcase/drafting-sheets.rendered.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 6aba76a8)
    "f11c6058107534a8958011c016d7428a0d4fceef6dd5213acace9ff2625d2b61",
  ],
  [
    "examples/showcase/drafting-sheets.theme-from.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a749d4c0)
    "95eef44f25018f16ee2c55cfabcd3ef0387312b2de40366eb8d93317c48ff9cc",
  ],
  [
    "examples/showcase/drafting-sheets.theme-override.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was b24128d3)
    "c09f80466f5c4d589eefe5ee17c2d3bc059aa27b7d50ad4be21e270ec4d7e680",
  ],
  // RM9.299: fridge redrawn (was ae036a3e)
  ["examples/showcase/ferry-terminal.arch", "0e99d28ed081da764f32dad8e6ba9fbcedb10d6259a26ab8663781d0db680175"],
  ["examples/showcase/first-room.arch", "bbf1c984ff87b61236077b584152d045d54400aed0187bc237b2159056811613"],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 835da8c9)
  ["examples/showcase/garden-cottage.arch", "65311e906eb8084731e0aea6284f6039420f121320e76c4775f7c05e33ca63ad"],
  // RM9.299: fridge redrawn (was 8a2d4f86)
  ["examples/showcase/garden-courtyard.arch", "91405479819bae4313ee2f7c388bbea458cd0c26d1c0236e5894ca6f72cfc5ce"],
  // RM9.299: fridge redrawn (was a334e747)
  ["examples/showcase/health-centre.arch", "a6a6fef61486e811ea40246012b5982fcccd7ec9ff1f4a9845656bb2a4ed67d3"],
  // RM9.133: balcony rail written out on its three free sides, none along the door (was a84c5015)
  // RM9.299: dishwasher, fridge redrawn (was d3cf8af6)
  ["examples/showcase/kit-of-parts.arch", "a598c01b0f19e30d5d99a62170de4a7fa2827e5e9af11f6765c0c17180600a4a"],
  // RM9.133: balcony rail written out on its three free sides, none along the door (was a84c5015)
  // RM9.299: dishwasher, fridge redrawn (was d3cf8af6)
  ["examples/showcase/kit-of-parts.inline.arch", "a598c01b0f19e30d5d99a62170de4a7fa2827e5e9af11f6765c0c17180600a4a"],
  ["examples/showcase/lib/bathrooms.arch", "3a82849517b2be87feaacf26f839adb6cc2a4ce37dc5ce0f48b50fc5be1b2dab"],
  ["examples/showcase/lib/furniture-sets.arch", "55be5f354a09b0b6515210be793da674401a7937cf007072e502e61516a5e0f6"],
  ["examples/showcase/lib/kitchens.arch", "5e2a982bff2bf07b886814c479afddd7eca4ad23d2b138b0381a55bf12ca9165"],
  // RM9.299: fridge redrawn (was ab9bf8a5)
  ["examples/showcase/library-pavilion.arch", "c0419d323f9de6edfe2e96f4006fafe28a9538635ed8a8f36f7fa5ceb6192442"],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was df63aca9)
  ["examples/showcase/renovation.arch", "797ae4734fe8a8c8d126217f5afef01c389798cdd702235b05b538f1075958ca"],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 27899b44)
  ["examples/showcase/riverside-house.arch", "015741a5677c716333495bd5822dc391a55bf415b63a0d550b51c7f5cf0bdc0a"],
  // RM9.299: fridge redrawn (was 6294fee6)
  ["examples/showcase/row-houses.arch", "ecbb7668fa010cbf7702eaa885b5dcde996854b4f7a338a0b01bea90b34b6751"],
  // RM9.299: dishwasher, fridge redrawn (was fc7069f8)
  ["examples/showcase/studio-office.arch", "4e2e679085af4807e74a48d438907952911c549aed9d979bdb9e617d273305b7"],
  // RM9.299: fridge redrawn (was 596c87df)
  ["examples/studio.arch", "7bc2926e4482446ecd1ef5783f8deda7ea52410eec6bc03f1aae51e475214d32"],
  // RM9.299: fridge redrawn (was 84613296)
  ["examples/terrace-row.arch", "0a2531e80ee107436320eb5c37528bb425e688cc24d0fe57e8e0a53588aabc02"],
  ["examples/themed.arch", "b560bb35c21655923abdad5a3425836533c0341919ed3a1939bc538f9ebb60d1"],
  // RM9.299: fridge redrawn (was e3b75eb1)
  ["examples/tiny-house.arch", "bfd6d2bab48a153ed4e99eef9c0682ac94ab802462f2f9a14e9e1ae41438f6ca"],
  // RM9.299: fridge redrawn (was a8048bf0)
  ["examples/townhouse.arch", "c6ae5285d75c0cf1d0dc01948d1a6366ae30e78ca6a65899c9e95b62233a2008"],
  ["examples/transit-hall.arch", "c806b489447742f5b23c275f574cb3517bf03f9e19a81cedd53f554e50c786de"],
  ["examples/turning-stair.arch", "96bc8c1a796d342ba4815ffec3efe494ac9bef300ccfa4f80a2815d994ebe4af"],
  // RM9.299: fridge redrawn (was faa904f4)
  ["examples/two-bed.arch", "cd328d47e6d878e97474634be8a058c2a682e233fc613c850cd7dc88045d396a"],
  // RM9.299: fridge redrawn (was b021c696)
  ["examples/two-storey.arch", "ac8a080d6391e1275c27e14b4ce2e7a74672cf938f07b48932b6c1b60b36d8f7"],
] as const;

const rows = legendLawRows(ROOT);
it("pins every shipped example, including the showcase and imported plans", () => {
  expect(rows.map((row) => row.name)).toEqual(pins.map(([name]) => name));
});

/** A route of every segment shape the drawing has: two runs and a label. */
const ROUTE = '\n  route id=zz_route ped (0,0) (1000,0) (1000,1000) label "Way"';
const SHOW = "show route ped";

for (const [i, [name, digest]] of pins.entries()) {
  const { src, dir } = rows[i]!;
  const opts = { world: makeNodeWorld(dir) };
  it(`preserves every page, summary and diagnostic of ${name} without a route`, () => {
    expect(allStoreysDigestWithDiagnostics({ compile, describe, lint }, src, opts)).toBe(digest);
  }, 30_000);

  it(`keeps describe and lint equal with a route shown and hidden in ${name}`, () => {
    const level = /^[ \t]*level[ \t]+-?\d[^\n{]*\{/m.exec(src);
    const withRoute = level
      ? `${src.slice(0, level.index + level[0].length)}${ROUTE}${src.slice(level.index + level[0].length)}`
      : `${src.slice(0, src.lastIndexOf("}"))}${ROUTE}${src.slice(src.lastIndexOf("}"))}`;
    const end = withRoute.lastIndexOf("}");
    const twin = (line: string) => `${withRoute.slice(0, end)}\n  ${line}\n${withRoute.slice(end)}`;
    const shown = twin(SHOW);
    const hidden = twin(" ".repeat(SHOW.length));
    expect(compile(shown, opts).errors).toEqual([]);
    expect(compile(hidden, opts).errors).toEqual([]);
    // Not vacuous: the route is in the plan, and shown it draws.
    const pages = (src: string) => {
      const o = compile(src, opts);
      return o.pages ? o.pages.map((p) => p.scene) : [o.scene!];
    };
    const routeNodes = (src: string) =>
      pages(src).flatMap((s) => s.nodes.filter((n) => n.layerName === "L-SITE-PEDS")).length;
    expect(routeNodes(shown)).toBeGreaterThan(0);
    expect(routeNodes(hidden)).toBe(0);
    expect(describe(shown, opts)).toEqual(describe(hidden, opts));
    expect(lint(shown, opts)).toEqual(lint(hidden, opts));
  }, 30_000);
}
