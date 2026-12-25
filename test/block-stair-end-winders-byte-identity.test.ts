/**
 * A block stair that ends on winders (card ST.4, ruling RM-D38): the byte-identity law.
 *
 * A plan without `turn left` or `turn right` after a landing's `winders` draws, describes and lints
 * exactly as before the form existed, with the same `compile().diagnostics`. The form runs through the
 * paths every block stair takes (parse, resolve, `place` frames, the glyph, the riser count, the head's
 * landing, void and door checks, the stop match), so the rows are every plan of `examples/` and
 * `examples/showcase/`, the measured house, every block stair of the winders law and of the walking-arc
 * law, plans that use `turn` as a name, and a stair that ends on a level landing.
 *
 * Each digest is {@link allStoreysDigestWithDiagnostics} (every storey's SVG, `describe()`, `lint()`
 * and `compile().diagnostics`), **measured against `src/` at `199acf9d`** (`main` before the form), that
 * tree extracted by `git archive` and handed this suite's own digest body and these very rows
 * (`test/helpers/block-stair-end-winders-law.ts`), never a rebuilt working tree. None moved.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { endWinderLawRows } from "./helpers/block-stair-end-winders-law.js";
import { allStoreysDigestWithDiagnostics, type CompilerApi } from "./helpers/byte-identity-digest.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

/** Measured at `199acf9d` (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = [
  ["90db6dadceeb4c8ebda69435201a449aedb02e64e060f3a18b7c80b3b4cd9789", "examples/accessible.arch"],
  ["8e8dd80882545c2d777c7dcbc00566e0507fd34142072d75917a60043ee14301", "examples/aquarium.arch"],
  ["d337c30863b6fa49153709bd8040af20ae9c909454d99f27a3466440d57c505d", "examples/attached.arch"],
  ["c83dd3aea8038ce0123b32b3c8636ca5d793b426e7d944375b810524881d0643", "examples/bungalow.arch"],
  ["178dfe46f5ccd9d790f07dab549e1a2c9fabd0dd4347117b882d11f6aef2d5ec", "examples/classroom-block.arch"], // RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 99d88f74)
  ["f1544fcb815d57b85c8f9d3152404b636cf60bc0787e703d5b4eb1b2f724496e", "examples/clinic.arch"],
  ["c13be8a595eb01189d90b109d6886256e77087972108b02c8de367f5fe0139ae", "examples/corner-cafe.arch"],
  ["b296d002716fce1849ff8f73980ae532f79a06d31f877255e5b4a81a5cee63b8", "examples/courtyard-family.arch"],
  ["b9ef5206f792cf84fac58334e3cb8ec22309318c809ee5b07bf60e5509671442", "examples/courtyard-house.arch"],
  ["35fe5e2deee006d09d928ba461ee89ae8d5360b9f2b5c5aabf11b8b7f75be8de", "examples/furnished-flat.arch"],
  ["18a96064fb9da89162e146ddd18b316cb6db1b548a6eff89f186ba4ae1037bfa", "examples/gallery-l.arch"],
  ["d2e64d738d6b768b9ffe27dd4ae6546ee1753bc4d97cac71137541683c00f68c", "examples/garden-house.arch"],
  ["c3ad3303c3e595f613cc868cfb076628a6511b636c2255375db7ce16deb85965", "examples/garden-loft.arch"],
  ["4e8e51f9b0f7436a320f7ae8701829c73c886625ab37c942235eda2cdeb9c3c2", "examples/hexagon-pavilion.arch"],
  ["96602d892eb43b05ede4aae195ed151e02c53d60a301d1f572d64884157ac6c4", "examples/hillside-villa.arch"],
  ["bd045b4503d79af0349bec0876a4daba760c16995ae7cb24008f4381079c3fa9", "examples/imports.arch"],
  ["78121ce7f68f9a8fff844f0c369160855971c9e9dec82f60d8195f6ccac71658", "examples/knob-flat.arch"],
  ["afbaa2dcc60856e46ea56cb52b7bb12ed113c1ddf7ada559322bf9c4141c9c67", "examples/laneway-house.arch"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 280a574d)
  ["d14896a61e680552837bd3f818930faf57fbe462dd8eef32cb6c68cad0e2e5e4", "examples/library.arch"],
  ["f9fc0baaa40f452daae1f2ea0f1add0b9e227466a3ba1cfddde77bb2be90e195", "examples/materials.arch"], // RM9.424: the corner of two walls is mitred (was 576019fb); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 84ed2b03)
  ["4533ff6cff3dab15d558c785314f3b72bccc72a9f49e37b5dcaab815ce5ce6b6", "examples/museum-wing.arch"],
  ["c6dbf64c3a35e4021c173e5a10e875cb9abdc6319bb2d1cd297bdde36a6a3794", "examples/museum-wings.arch"],
  ["65efe54e8fc184e91b697802cfcb2e493e8af25f78002ee8449dcc2eb3af16b3", "examples/museum.arch"],
  ["3cb63c1c69dace44f28f1ebe13d7e334743be2234ef787cf2e831a1469cd67a5", "examples/one-room.arch"],
  ["1d1e292f3a2a718c845d8ead56c532293645b6ac5fea15506fba3e5ca8fe1cce", "examples/parametric.arch"],
  ["7af5a92058c6539631c4968a130dcffdb2e868f6ed6b715232d6016729ed4b1f", "examples/practice-office.arch"],
  ["f6dc90078ef71c8d069b5730bd012e18ea23f5f7ba09e368c7fe5557e28dbf19", "examples/relational.arch"],
  ["c040566daf93de50857536ae225c364cf39db157fca1bb2e719474967349f2d7", "examples/remodel.arch"],
  ["4b57206ddc28314545753b20e4a1b560f48de9d4d613d29a90de924b66b34f7f", "examples/sheet-notes.arch"],
  ["a9b58bb664be21438d87ceebcd84aef9ff13ff1cee874ce0353ee6184ee8dfef", "examples/studio.arch"],
  ["bef0c426d1b071eef76833e7e63264383009bd5a018ceeb9e5391ecc5fb9790d", "examples/terrace-row.arch"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 590c3bbd)
  ["37de6948c98db6033c6ab4186d046c7250cbf5d84114f452f95faa4e05fb5ad4", "examples/themed.arch"], // RM1.5b: a printed negative half rounds away from zero (was b560bb35)
  ["cf0acbf812c70f2f540f822a962968d2aeca4aaac4aab3a4ff7c6e98f73f495b", "examples/tiny-house.arch"],
  ["ce645eaa1baafe8d6b58d8e8c50ac5d2b6ea372462316deb40a731056ab4f453", "examples/townhouse.arch"],
  ["c806b489447742f5b23c275f574cb3517bf03f9e19a81cedd53f554e50c786de", "examples/transit-hall.arch"],
  ["96bc8c1a796d342ba4815ffec3efe494ac9bef300ccfa4f80a2815d994ebe4af", "examples/turning-stair.arch"],
  ["ba94c20998ccb7d7ffc2218b8b1f718b72aa5651a0a4649c17038feb9bf7d473", "examples/two-bed.arch"],
  ["e40b0696d564fc6aa1fc48b53487922cd635cabcebdb1fd1e40b6c59edf50644", "examples/two-storey.arch"],
  ["86c46b0f9a0f6a659dac7e18c7c0e874cedb527107fcfe364f1431d8f7a48c60", "examples/showcase/cafe-bakery.arch"],
  ["cb47d9a5cb192da53a53b91ee1ac72691bcf3efcf215ab47ed7c1f90929fb67d", "examples/showcase/city-apartment.arch"],
  ["c5ad0b549415000c4389233c3f8cfcc105dc9a34ffb4f3f7a2311e77475d4a4c", "examples/showcase/courtyard-home.arch"], // RM1.3e: the three doors onto the courtyard the house shuts in are no entrances (was 8c0e12f9). RM9.519: a double door is walked by its free leaf, five `circulation` values; its start door changes, and the kitchen route's extra 100 mm is the room's representative cell moving one along (was 95042c99)
  ["b30109efca34fac918ac34df42c611f005c8ebb42093fc46f2c004d83b57631a", "examples/showcase/drafting-sheets.arch"],
  [
    "7f28799e13cc9570adc2571f9d7e87d39bca30ea73140c5dce2b20217cd3c1e7",
    "examples/showcase/drafting-sheets.blueprint.arch",
  ],
  ["a29729b72c07ddef7ea42b5e0693d9549d9be28d26064dd947a3d3ec2c647cca", "examples/showcase/drafting-sheets.dark.arch"],
  [
    "54e75c6eb25fc21c04fac104259fada903899f72ee1cfa899cf1969a270d8d07",
    "examples/showcase/drafting-sheets.materials.arch",
  ],
  ["ca8eedb9eb9a3f1553fdd4f7d15eab8129c2700423e00a27e91b2387193dab06", "examples/showcase/drafting-sheets.mono.arch"],
  [
    "df0907892934263d67ec32a2760ee6ffd41df8074a20debdeb7a8c7e0fabce46",
    "examples/showcase/drafting-sheets.presentation.arch",
  ],
  [
    "6be1348e6ff1349d9c4c6bdf8a524bc5afac44e7178011b36f0a4e45311996ed",
    "examples/showcase/drafting-sheets.rendered.arch",
  ],
  [
    "7c4437e99b3b30e951c60a5022381cb32eaf8c41c9148a50e2441a94cf1e98c5",
    "examples/showcase/drafting-sheets.theme-from.arch",
  ],
  [
    "b87003b5cc23bdadb573cfc9ab9e8b3352d2b719e157c153d1011ac2bdd98429",
    "examples/showcase/drafting-sheets.theme-override.arch",
  ],
  ["7d6609852a31ab5814328cdfdc8dab1af162d50e6e0dd4396695ae6f1c8bb756", "examples/showcase/ferry-terminal.arch"],
  ["bbf1c984ff87b61236077b584152d045d54400aed0187bc237b2159056811613", "examples/showcase/first-room.arch"],
  ["f071aba65e71973564159434603d87275d9631706a4eaab6a6e906e3e0c42571", "examples/showcase/garden-cottage.arch"],
  ["5845f0d3682e756f0c48a8d9cfb283dbee2e38d79e1c9e9be35c3728323e1b82", "examples/showcase/garden-courtyard.arch"],
  ["5bcb330a39d05ab62bba24ea05cc6e02bac9e9d7bd3ace97b87ae796e8c4bcd7", "examples/showcase/health-centre.arch"],
  ["fa24218d2719a00f5c887083c2813f625b31a4e15363201547ad3ef1488fb785", "examples/showcase/kit-of-parts.arch"],
  ["4c4b7093f6ec6d185dec080d2f8f57cde2ef054697814f4cd9f635f09fc87736", "examples/showcase/kit-of-parts.inline.arch"],
  ["fea2963c3ded2b7ab068626ecc150591d444a7eec93fd1f2e1b651baf04fcad7", "examples/showcase/library-pavilion.arch"],
  ["848a7c7dd640740fda8d7ae029e2ccb2a199f2650e6c4f439c3288100c05a102", "examples/showcase/renovation.arch"],
  ["662f32808d4200ddbb586ef41000f848ac6f3cb9bd060b765cd10ba4d70757cd", "examples/showcase/riverside-house.arch"],
  ["6d6e8c88416ff75f146421f2038a756892bc39b0ce6e06ebb8a511a144b6d94e", "examples/showcase/row-houses.arch"], // RM1.3e: the garden doors of h2, h3 and h4 open onto fenced-in patios, so are no entrances (was 16d6229c).
  ["d1c4d7eb39e30517a6ece17ccc95ee7e1e3b81f117448cd0a29fbd52e20181fc", "examples/showcase/studio-office.arch"], // RM9.469: rack, two pods, one WC moved off columns (was 2254dad0)
  ["472f0effb30f589c2efaabf951ceecdedaec3ed734cd3abf67e9ab3216eea816", "test/stair-facts-fixtures/haus_winders.arch"], // RM9.568: a stair drawn `up` on its last stop is reported, so lint gains W_STAIR_DIR_MISMATCH (was c3d281ef)
  ["4f6a20821e86f3e3bedacbe9b9fbe7f39558b65eefb0261cda02686d6053bcc0", "quarter-turn dir up, no height"],
  ["7804bbd0645fc480c058ae3d70400508bf5e41ec6042d4a18f559c35900dd478", "quarter-turn dir up, height 2750"], // RM9.551: lint hints name a change that was tried (was 1f5f72af)
  ["1cba089c386a9153e429564de8c95f77f02a1698f2336c639b4c658a651e0a0a", "quarter-turn dir down, no height"],
  ["aa04d00a9fd0eaa80fc08cb31d13411573d3ceb5a6b507ce0b6020cd30637951", "quarter-turn dir down, height 2750"],
  ["b3de75e7f82a528fd8195a5cd336ecf07a51924948178a0de111cc003eb79fb8", "half-turn dir up, no height"],
  ["04ddced6120a4ae2bb968e547da04d5fc3b0d4ec5234e43a8c8eab9d9d5c1c7c", "half-turn dir up, height 2750"],
  ["e23f007a18236d49fe413c4416102611bfd17d23de1cdb520d8ef4d15f65afd0", "half-turn dir down, no height"],
  ["a3629e948dfac42e1c4a5599f36b491215f1a0677b1a9339aba43343cac6a7c0", "half-turn dir down, height 2750"],
  ["269840f086a5eb53d6d8438f17543e221495f3ca9d0a8d90199ba8d505c2b599", "in-line dir up, no height"],
  ["ec364a76c3da11307e61110848413dbe5e12b0bc7d4eb49cc7c841f1717c0cf7", "in-line dir up, height 2750"],
  ["fa1a4844e0efcca673055ec5cb910d57c6a39c96395b226220facdac4684e2e0", "in-line dir down, no height"],
  ["c1923c3dc9b912c1a78bd1060c036fb1ffbacdea7aa94d437e2816c33637be02", "in-line dir down, height 2750"],
  ["2efade350eaad7da85d5bc501ca50ccba4caa5857164205a4f5a3031006f0c1d", "short-axis dir up, no height"],
  ["bf85a39a7bade24d15d8c466638839173207abbb0acff0d06f73c494cc6b10ff", "short-axis dir up, height 2750"],
  ["262ea9521de5727cc4302e4d3fa3505a758c48d1617788d1cd94b882f59c3e30", "short-axis dir down, no height"],
  ["b8e592db2050b759fd1657cea349ca628cff7f79811ade93cb75f453c3f8873c", "short-axis dir down, height 2750"],
  ["ef7c0fcf491ceabb69b41ad2fea5027573150e4f9980be0694aca8247e58991f", "three flights dir up, no height"],
  ["421b84e078db4a951771368ffea3bbce17f4bc8c1ea2dd84a8803e60d4d36db6", "three flights dir up, height 2750"],
  ["44a21d1c62b5769349d6ef95ebd3ad2dd7912659b5d7ab3ce8dd61ed5271779a", "three flights dir down, no height"],
  ["196917bba259161504098a1eedf8dc7e284fff542ac8c99f14ef57b0beb572a0", "three flights dir down, height 2750"],
  ["4f92e648aeea334f63149f5993eff1994007622d41950ce522b5a9f788d28178", "quarter-turn placed mirror x"],
  ["482f039b14e9bc27c3c3f8951be25afb9b5f87235966cef7053a30e6b601801f", "quarter-turn placed rotate 90"], // RM1.5b: a printed negative half rounds away from zero (was ff0334b3)
  ["9849da4088a7ac924d2989c16e6c9a385d682b94cd764c97aa618c61110558e0", "quarter-turn winders 2 dir up"],
  ["f29e101753a061c6ebbd4d4cc3cd5d3e31f71a5238f7cd98a96ee78dd1a54dc2", "quarter-turn winders 3 dir up"],
  ["3e29f171f45aad6694eb61fe77964f73c21bc505bbb0be1c5ede037da663762d", "quarter-turn winders 4 dir up"],
  ["f2920fa9a1193fba271d89eee69ea40a715e3324e9bd6584157674cdfde69544", "quarter-turn winders 6 dir up"],
  ["ecb242c80ffc97da55ab106a2857a27a66eec7e92562192920b82e32d46339f4", "quarter-turn winders 8 dir up"],
  ["2f441c96715e78143e10e085c5e8e8bfb14ea5dd512a2b32d30eeab39d0699d7", "quarter-turn winders 4 dir down"],
  ["0e51e33fe218fb360630a8ca55a23cf44ebdfd17e60957e5dde723bf5872a665", "quarter-turn winders 4 dir up, height 3300"], // RM9.551: lint hints name a change that was tried (was a929757c)
  ["443dc344faf34f68a9601a5de81343df73303d419c8c953f11a8097590d35b8d", "three flights winders 3 and 3 dir up"],
  ["4eec6654891040bbdf07ec56b03d6f69455ae0959cd962f0bb3075099e4a3e8a", "three flights winders 3 and 3 dir down"],
  ["65db04675dc9b96fddb99ae98c5bc14caa7e03962ac686062e57fcf5a30e522d", "three flights winders 3 then level dir up"],
  ["587b83156cf67058b90401cb472e8002b48c3711120999d981eeac091c0daed6", "quarter-turn winders 4 placed mirror x"],
  ["960901cc0b9e25a9d1101e76781d209b16151fbd628d680af055c54f63d0495a", "quarter-turn winders 4 placed rotate 90"], // RM1.5b: a printed negative half rounds away from zero (was 3810150e)
  ["eca14b40d32c83595d6fcefc20857fd67e6530cff7133321709af236813c2918", "shaft winders 4, up below and down above"], // RM9.528: what lights a room, stair arrivals and slides that fit (was a8df1048).
  [
    "3e29f171f45aad6694eb61fe77964f73c21bc505bbb0be1c5ede037da663762d",
    "`turn` is a `let`, and the count of the winders",
  ],
  ["e7ae239003d1ecd84ae48bbf9be11630dbddf87299905ec7ed64a8a0ccb135f4", "`turn` is a component and its parameter"],
  [
    "15b893147fd3a04b76d52a4f8c2ab29b9f6706f790d9e95b6ccdf5e5521979d8",
    "a level landing at the end is refused as before",
  ],
];

const ROWS = new Map(endWinderLawRows(ROOT));

suite("a stair that ends on winders — the byte-identity law", () => {
  it("the table and the rows are the same set", () => {
    expect(BASELINE.map(([, name]) => name)).toEqual([...ROWS.keys()]);
  });

  it.each(BASELINE.map(([digest, name]) => [name, digest]))(
    "%s: the payload measured before the form existed",
    (name, digest) => {
      const src = ROWS.get(name)!;
      expect(/\bturn +(left|right)\b/.test(src)).toBe(false);
      expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
    },
    30_000,
  );
});
