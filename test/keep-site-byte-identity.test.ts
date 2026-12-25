/**
 * `keep site setback | coverage | far` (ADR 0038; RM9.9): the weak byte-identity law.
 *
 * A plan that writes none of the three forms renders, describes and lints exactly as before, with
 * the same `compile().diagnostics`. The digests below are the whole agent-facing payload
 * ({@link allStoreysDigestWithDiagnostics}: every storey's SVG, `describe()` and `lint()`, plus
 * `compile().diagnostics`), **measured against `src/` at `8fc0d42c4`** (the `main` this branch
 * starts from; measured again at `e5718fcbe`, the `main` merged in before review, and once more there after the first review round, each time with the same rows), that tree extracted by `git archive` and handed this suite's own digest body
 * (`test/helpers/byte-identity-digest.ts`), never a rebuilt working tree. The rows are every plan
 * of `examples/` and of `test/keep-corpus/`: the second because the change is in the keep
 * pipeline (a keep's default grade is now read per form, a root keep of a storey plan is sorted
 * into the plan's pass, and the results are merged in source order), so the plans that already
 * write keeps are the ones it could move. None moved.
 *
 * The sweep was proved able to fail before it was trusted: with the default grade planted as
 * `advisory` for every form, the keep-corpus rows whose hard keeps are broken went red (their
 * `W_KEEP_VIOLATED` and `grade` moved).
 *
 * Why the rows hold: the parser reaches the new branch only on `keep site`, which was a parse
 * error; every other keep takes the path it took, and a plan with no site keep never calls
 * `evaluateSiteKeeps`.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { isSiteKeep } from "../src/keep.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { keepNodes } from "./helpers/keep-harness.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };
const DIRS = ["examples", "test/keep-corpus"];

/** Measured at `8fc0d42c4` (see the header). */
const BASELINE: [string, string][] = [
  ["examples/accessible.arch", "90db6dadceeb4c8ebda69435201a449aedb02e64e060f3a18b7c80b3b4cd9789"],
  ["examples/aquarium.arch", "8e8dd80882545c2d777c7dcbc00566e0507fd34142072d75917a60043ee14301"],
  ["examples/attached.arch", "d337c30863b6fa49153709bd8040af20ae9c909454d99f27a3466440d57c505d"],
  ["examples/bungalow.arch", "c83dd3aea8038ce0123b32b3c8636ca5d793b426e7d944375b810524881d0643"],
  ["examples/classroom-block.arch", "178dfe46f5ccd9d790f07dab549e1a2c9fabd0dd4347117b882d11f6aef2d5ec"], // RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 99d88f74)
  ["examples/clinic.arch", "f1544fcb815d57b85c8f9d3152404b636cf60bc0787e703d5b4eb1b2f724496e"],
  ["examples/corner-cafe.arch", "c13be8a595eb01189d90b109d6886256e77087972108b02c8de367f5fe0139ae"],
  ["examples/courtyard-family.arch", "b296d002716fce1849ff8f73980ae532f79a06d31f877255e5b4a81a5cee63b8"],
  ["examples/courtyard-house.arch", "b9ef5206f792cf84fac58334e3cb8ec22309318c809ee5b07bf60e5509671442"],
  ["examples/furnished-flat.arch", "35fe5e2deee006d09d928ba461ee89ae8d5360b9f2b5c5aabf11b8b7f75be8de"],
  ["examples/gallery-l.arch", "18a96064fb9da89162e146ddd18b316cb6db1b548a6eff89f186ba4ae1037bfa"],
  ["examples/garden-house.arch", "d2e64d738d6b768b9ffe27dd4ae6546ee1753bc4d97cac71137541683c00f68c"],
  ["examples/garden-loft.arch", "c3ad3303c3e595f613cc868cfb076628a6511b636c2255375db7ce16deb85965"],
  ["examples/hexagon-pavilion.arch", "4e8e51f9b0f7436a320f7ae8701829c73c886625ab37c942235eda2cdeb9c3c2"],
  ["examples/hillside-villa.arch", "96602d892eb43b05ede4aae195ed151e02c53d60a301d1f572d64884157ac6c4"],
  ["examples/imports.arch", "bd045b4503d79af0349bec0876a4daba760c16995ae7cb24008f4381079c3fa9"],
  ["examples/knob-flat.arch", "78121ce7f68f9a8fff844f0c369160855971c9e9dec82f60d8195f6ccac71658"],
  ["examples/laneway-house.arch", "afbaa2dcc60856e46ea56cb52b7bb12ed113c1ddf7ada559322bf9c4141c9c67"], // RM1.5b: a printed negative half rounds away from zero (was 280a574d)
  ["examples/library.arch", "d14896a61e680552837bd3f818930faf57fbe462dd8eef32cb6c68cad0e2e5e4"],
  ["examples/materials.arch", "f9fc0baaa40f452daae1f2ea0f1add0b9e227466a3ba1cfddde77bb2be90e195"],
  ["examples/museum-wing.arch", "4533ff6cff3dab15d558c785314f3b72bccc72a9f49e37b5dcaab815ce5ce6b6"],
  ["examples/museum-wings.arch", "c6dbf64c3a35e4021c173e5a10e875cb9abdc6319bb2d1cd297bdde36a6a3794"],
  ["examples/museum.arch", "65efe54e8fc184e91b697802cfcb2e493e8af25f78002ee8449dcc2eb3af16b3"],
  ["examples/one-room.arch", "3cb63c1c69dace44f28f1ebe13d7e334743be2234ef787cf2e831a1469cd67a5"],
  ["examples/parametric.arch", "1d1e292f3a2a718c845d8ead56c532293645b6ac5fea15506fba3e5ca8fe1cce"],
  ["examples/practice-office.arch", "7af5a92058c6539631c4968a130dcffdb2e868f6ed6b715232d6016729ed4b1f"],
  ["examples/relational.arch", "f6dc90078ef71c8d069b5730bd012e18ea23f5f7ba09e368c7fe5557e28dbf19"],
  ["examples/remodel.arch", "c040566daf93de50857536ae225c364cf39db157fca1bb2e719474967349f2d7"],
  ["examples/sheet-notes.arch", "4b57206ddc28314545753b20e4a1b560f48de9d4d613d29a90de924b66b34f7f"],
  ["examples/studio.arch", "a9b58bb664be21438d87ceebcd84aef9ff13ff1cee874ce0353ee6184ee8dfef"],
  ["examples/terrace-row.arch", "bef0c426d1b071eef76833e7e63264383009bd5a018ceeb9e5391ecc5fb9790d"], // RM1.5b: a printed negative half rounds away from zero (was 590c3bbd)
  ["examples/themed.arch", "37de6948c98db6033c6ab4186d046c7250cbf5d84114f452f95faa4e05fb5ad4"], // RM1.5b: a printed negative half rounds away from zero (was b560bb35)
  ["examples/tiny-house.arch", "cf0acbf812c70f2f540f822a962968d2aeca4aaac4aab3a4ff7c6e98f73f495b"],
  ["examples/townhouse.arch", "ce645eaa1baafe8d6b58d8e8c50ac5d2b6ea372462316deb40a731056ab4f453"],
  ["examples/transit-hall.arch", "c806b489447742f5b23c275f574cb3517bf03f9e19a81cedd53f554e50c786de"],
  ["examples/turning-stair.arch", "00bd01aeb6e80a8503aa6a592cbda9ea530b044b7b9fd49a05d444e8a7dff80c"], // RM9.516: a default sill is marked `sill_default` (was 96bc8c1a)
  ["examples/two-bed.arch", "ba94c20998ccb7d7ffc2218b8b1f718b72aa5651a0a4649c17038feb9bf7d473"],
  ["examples/two-storey.arch", "02be4d1f4d1ac70eaca541abdeaedf2d5320d1fd085e7fa73e48f9706810898a"], // RM9.516: a default sill is marked `sill_default` (was e40b0696)
  ["test/keep-corpus/align-equal.arch", "ca75d51c61d1979894e301f62c898c477dec0182c9a87a306ab248d4ff65513d"],
  ["test/keep-corpus/grid50-cx.arch", "bd48b4a097475f8c8647c11515c939c6cb061f51313da3cfa4f7601e1578f1b1"], // RM1.5b: a printed negative half rounds away from zero (was c06fab09)
  ["test/keep-corpus/instance.arch", "6b3a4174134cf83a18cad621a0917018725bf81419a16f9e2c3b644b8f74e676"],
  ["test/keep-corpus/loops.arch", "f58ef7e7272693575529d3598cf57bd424557a315ed10cc23e043e61f31bca6b"],
  ["test/keep-corpus/min-clear-arcbbox.arch", "2ca87291057bd6f32d67e719eb82e4eeea4b09ed1b311510988c63f973cd4f2d"], // RM1.5b: a printed negative half rounds away from zero (was 312d45db)
  ["test/keep-corpus/min-clear-derived.arch", "9d01238394adb6ce67d83e97a6a6034be5655576b764eb0916c4b7515f1548f3"],
  ["test/keep-corpus/min-clear-joins.arch", "ed6e80ab2e0d7cef6a077b5b85f0419e9a687e626f7f27be1d72b9518a0e5d0b"],
  ["test/keep-corpus/min-clear-lining300.arch", "f39fadcdcc8407889e231de3bf62ce2195be899b0d1c5c5c91fdf29ee2f4faff"],
  ["test/keep-corpus/min-clear-nib100.arch", "7db3972392a201cc83f5135f99d6c0511fb02a8f22bc8a482782fbacdc18e70a"],
  ["test/keep-corpus/min-clear-t45.arch", "74e56c505f924b5c5e46bba0ef993ac86d9ebded96f09453006fa700d9261ea6"],
  ["test/keep-corpus/min-clear-thick2face.arch", "79b48950842007d093ab50db6c96e353e95c08b82fdfeee2ae5618a1bc3c5a2b"],
  ["test/keep-corpus/min-clear-thick2full.arch", "e37aa0d0f983af9d00a888c3badd06c77f95e6aca8caa485f1874aa1ff1b075e"],
  ["test/keep-corpus/min-clear-thick4b.arch", "684d16b8d8979e34e1a5d9e6c011dc6c761e018dcb4dd29607bb0cfd41210cc0"],
  ["test/keep-corpus/min-clear.arch", "ef5800a86596f5284fa8e41b4d1997ee088cfafa5fc75febcb6c6c519aaf4d39"],
  ["test/keep-corpus/offset-fixed.arch", "480441f13c7dbed1096464406beae79a81f8eee8a5e38ddeb3f809072db78097"],
  ["test/keep-corpus/on-axis.arch", "a454fa870efa8822ac96e9b7ccfe95f4c43a12e5fefc849a125e23f4e876ee0f"],
  ["test/keep-corpus/paper.arch", "dbf7435925f5c48cd16f99eaf2055cc2115a6d79ef011c40a6af310df0b9a934"], // RM9.528: a stair brings people to a room; RM9.9 pinned the row before it (was 8dead2d8)
  ["test/keep-corpus/refused-limit.arch", "aa9205b540a3532d3f86b03a0a86e0ef96cc87e6f91c66ec88594d938c7bd900"],
  ["test/keep-corpus/refused-placement.arch", "6a340e6f365b8a59d740e6198fe0140eaf3d11b0f55eb82fca29e8c678086652"],
  ["test/keep-corpus/refused.arch", "5092101cc42915e4a5f5eca98dfafdad47c72dc9ee8836d1afa58838a40397ad"],
  ["test/keep-corpus/single-storey-stacked.arch", "910eb9dae07a03aabad774866090c9d3b50378ffb960a9e3ea5754fb6c391584"],
  ["test/keep-corpus/widen-after.arch", "4d32a4a3c288134f2d497aa82a3bf1e51b80712c4ff0f93753cda344c936832f"],
  ["test/keep-corpus/widen-before.arch", "29730b42f2f59ba5c368c525ad7fcad66853fafdaa883b041c4a688d79d22f4e"],
];

suite("keep site: a plan that writes none of the forms is unchanged", () => {
  it("the table lists every plan of the swept directories", () => {
    const onDisk = DIRS.flatMap((d) =>
      readdirSync(join(ROOT, d))
        .filter((f) => f.endsWith(".arch"))
        .sort()
        .map((f) => `${d}/${f}`),
    );
    expect(BASELINE.map(([f]) => f)).toEqual(onDisk);
  });

  it("no swept plan writes a site keep, so every row is the law's", () => {
    for (const [file] of BASELINE) {
      const src = readFileSync(join(ROOT, file), "utf8");
      // A plan that does not parse has no keep to read; its digest still pins its diagnostics.
      let nodes: ReturnType<typeof keepNodes> = [];
      try {
        nodes = keepNodes(src);
      } catch {
        nodes = [];
      }
      expect(nodes.filter(isSiteKeep), file).toEqual([]);
    }
  });

  it.each(BASELINE)("%s", (file, digest) => {
    expect(allStoreysDigestWithDiagnostics(API, readFileSync(join(ROOT, file), "utf8"))).toBe(digest);
  });
});
