/**
 * A gable's two sides (`roof … ridge x|y pitch … [up|down|left|right [pitch …] [eaves …] [ceiling …]]…`, card
 * RM9.207, `docs/plans/product-roadmap/design/gable-sides-and-verge.md`): the byte-identity law.
 *
 * A plan that gives no side values of its own and writes no `verge` parses, resolves, draws, describes and lints exactly as before the
 * form existed. The rows are every top-level example and `test/tables/roof-sides-plans.ts`.
 *
 * Each digest is {@link liningDigest} (every storey's SVG, `describe()`, `lint()`, `compile().diagnostics`, then
 * every storey's resolved roofs, their planes included), **measured against `src/` at `7c7257f56`** (`main` before
 * the form), that tree's compiler handed that very digest body and these very rows (`test/helpers/roof-sides-law.ts`).
 *
 * One row moved, and on purpose: `inline:malformed-after-gable` (`… eaves 2400 foo`). Its parse error's `expected` list
 * (card AF4: what the grammar would have read there) now names `up` and `down`, which are legal after a
 * `ridge x`'s common values. The swap-back takes the side words out of every `expected` list and gets
 * `7c7257f56`'s digest back, so nothing else moved.
 *
 * Proved able to fail: with the "equal sides meet midway" branch of `ridgeAt` dropped, `inline:gable-about-origin`
 * went red (the general formula leaves float noise beside a midpoint near 0). While the form was written, a second
 * plane that lost its `source` turned every gable row red.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint, resolvePlan } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { type LiningApi, liningDigest } from "./helpers/roof-lining-law.js";
import { roofSidesLawRows } from "./helpers/roof-sides-law.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: LiningApi = { compile, describe: describePlan, lint, resolvePlan };

/** Measured at `7c7257f56` (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = [
  ["b8a82cbd0301b1ca519eb0dd79dd587c1bc180e44ae7d75e88f3542568ff620b", "examples/accessible.arch"],
  ["254623ea349f5bf9524a9a0344cacdd93eae136851823a21e7a35237039c53e6", "examples/aquarium.arch"],
  ["c693164adf32ccbf35c4b674c58d7d1d162f7eef6a5538c9ab52780aee053e1d", "examples/attached.arch"],
  ["0556782d4430247495fa9a526aac076b324a8b03cb16b354cbdc584844145cd5", "examples/bungalow.arch"],
  ["1711960dff7b4938e7e9be2643fae572d55b6b79c081de07ed5e91b53d7f022c", "examples/classroom-block.arch"],
  ["22b3ccccac4f6774ffbd6a28034bd04a298bc7e5930363213c0632bf53bd8425", "examples/clinic.arch"],
  ["7d1937ad56610b42e3b794ee1c494afb2075e42b8f4aee3c6595f82d81572402", "examples/corner-cafe.arch"],
  ["63cd654c0115c426443b6921514baf4137267d4845fc17625f517f50378efe8a", "examples/courtyard-family.arch"],
  ["63781f772b2d9ffcb0ed654bc499ce5a90f5e165c3581fea734bb9b8f5df5505", "examples/courtyard-house.arch"],
  ["906c22fc8a5d389a3f21860c4526c98af7f5de75eb1cf672cab2438fc59dfd6d", "examples/furnished-flat.arch"],
  ["0fbfb78a68df4a10427fab80739a8088fb0b2a601a3460912db79d599c9ec400", "examples/gallery-l.arch"],
  ["f3b6080d66c225aa5f1b51f5646ed717d467966d2d402b1854c3a22b64a363c6", "examples/garden-house.arch"],
  ["bbb8682a74d3be67a5278eddc65256dbdeb3b0dee75cbb5f465f0043f1730924", "examples/garden-loft.arch"],
  ["5ae99dd9268388cf77661d29ff7578453378c8044508d248ad1b540144ee7a09", "examples/hexagon-pavilion.arch"],
  ["6a32c0df14b573d53969faf6b260c627a911a5023f0344dcb5b1803dcbf89bb8", "examples/hillside-villa.arch"],
  ["482f8a845cc6d397ae64ea2dab999e03d0e9719eccfe4146bac65f71fc1524ce", "examples/imports.arch"],
  ["971f1173f28b12efdb16c7c05564f35f7c50e6a6d26c6f08f9680781e2f596e0", "examples/knob-flat.arch"],
  ["69c717a3a90d4a9724fd68714961a3f8ee195811cd14602cc98398234f72bcd8", "examples/laneway-house.arch"],
  ["dcc2cbe0199a85d3d90eec21d7f18b651b6b4efa10cc782f04657a1f442d97e0", "examples/library.arch"],
  ["346d7bc09796337d469bb230929f0e385e5b97a18a95c2a0c6ea26017b464bb0", "examples/materials.arch"],
  ["65d55eba364491af7f25d6e2b1d5ec04b9ca698168566b3784ec2c1a238a7a4a", "examples/museum-wing.arch"],
  ["1b2c23603b9586a11ae251e1eca24089b511e756da4af3ea5f8d25791d7c109e", "examples/museum-wings.arch"],
  ["2e07883602444af7574435591d14585498fceb03896c37f8e052ceb86859ff03", "examples/museum.arch"],
  ["acea3068233d3e12346d31d042ca44773ed9b42247eed137e2249a66dc6ddf74", "examples/one-room.arch"],
  ["fea07eb342057fe7f6bcd3cafe956617acf9881c69e2bb9847741614228ae9f1", "examples/parametric.arch"],
  ["eeee7d85b9698b95c2a95310bcae005c11867390818a531de4db72a4cd0eee2a", "examples/practice-office.arch"],
  ["a38cea5066ab7f5f94a558b29c824014a1733c79d703fbac8776b0fba8cd7f7c", "examples/relational.arch"],
  ["b4ace808ae1e6111abb58479acb03aa37244b90862e6abe3f49c72d343f9e8ef", "examples/remodel.arch"],
  ["fdcaf7c6732040a44ffb32ef591e4fe5404af82a4fda41f8263ca66ac54f3e30", "examples/sheet-notes.arch"],
  ["801ad2e1649925be60fa04c8a80d3c028c4eaaa7d06cd2551726c9916d86d03f", "examples/studio.arch"],
  ["c3ce52b79d44655b8fcffd96e3d2da87d33d5818f7006b6a4d3decf17155bcc9", "examples/terrace-row.arch"],
  ["08dad9b0bd38d01f5992975fba72db495b1bbc24d7d1fb1ca060a073e259967e", "examples/themed.arch"],
  ["4de50ecb5328eb7306b078adfb18be8a88a3a0857aced2f32e043c83dd0f5fc1", "examples/tiny-house.arch"],
  ["7ee57d72949aa420b79e966f7198dbdada7a6a8aa432ba2ff1668e534ea4929c", "examples/townhouse.arch"],
  ["e18a890bfc13c69f158f962c443a28ed9be57230f6bee6e6e9fa8fd38404a73d", "examples/transit-hall.arch"],
  ["492ef9efd96a64edb32065e412f2bb84a1d2f4557bf2a7be66b4b4fbd18948dc", "examples/turning-stair.arch"],
  ["3a50d7b870612531d55fd208c7311581ec55c8a8e45e2071d6e49deddb85afda", "examples/two-bed.arch"],
  ["e97dc12873205b3caed70e114d8edc20e92b6c5e1e705b7014505f0710d46a17", "examples/two-storey.arch"],
  ["d58d91382f1e7ab24dfbdc895ca0e17d0243431ad807d5587a9cbc653664ad60", "inline:gable-storey"],
  ["07157653f9b2fca10bdd457563e259dcb318cbad8cc2c058b535afc343febccd", "inline:gable-lined"],
  ["734b2587135fb5b70a4fe3fff2766f5acd96f7fface24c33c27c866b95bdf982", "inline:gable-collar"],
  ["75fd2b25f8e951460773aa251fb9aeebcac95275243d5e5da00e07ef3f846a60", "inline:gable-own-slope"],
  ["090d7122e1677a4df0d5bb3332b1a234695d0cee84f6e3f4054c445cb8df5e50", "inline:gable-polygon"],
  ["e584eb9903f9314e68724301fba8b9b42f51dc9f175251de77e1336154bb02b8", "inline:gable-about-origin"],
  ["35f0bbb73c4ee6c2c3e030c22c6dac09a37dd2a1237fc43fdca44a2f8b37b0db", "inline:mono"],
  ["17f31151fa4260c566052116a7da9d866fba4dd17e123a8d426b4ecf67c35e0e", "inline:edges"],
  ["d03bc482c95f0ee825c2654e1ebb38356dc5b2a534092a79a4a47a1e883cd76a", "inline:refused-kneewall"],
  ["5375457db27789cbc2005780e7c27a62e0169bd9bb589e08d712edfe14369561", "inline:refused-collar"],
  ["ed45a12bdec98083c3e9190d1c29afa2aec4ebc3f88e6ba40b867befc5159557", "inline:side-words-as-names"],
  ["62e37296fc0a9e427e6ec4ba31e2a29f548fd53e98f31a77937fb761a7d6fd69", "inline:up-reassigned-after-roof"],
  ["011252d393a7111811e1b8af6c89f7f686507d2ed49e0ca3f8037d77e243e1b4", "inline:verge-called-after-roof"],
  ["e88453dfee722df2d3922fe0a386885f4f5bab7768e549af3ba707cfa16c6bec", "inline:malformed-after-gable"],
];

/** The one moved row (see the header): its digest now, and `7c7257f56`'s, which the swap-back recovers. */
const MOVED: Record<string, { now: string; was: string }> = {
  "inline:malformed-after-gable": {
    now: "f620e273199e5cb3c408d63b42afcd221cd955a28f0b1c0df744925f2f845ef9",
    was: "e88453dfee722df2d3922fe0a386885f4f5bab7768e549af3ba707cfa16c6bec",
  },
};

/** Does any statement of the plan, at any depth, give a side of a roof values of its own, or write `verge`? */
function writesSides(src: string): boolean {
  const seen = (x: unknown): boolean => {
    if (Array.isArray(x)) return x.some(seen);
    if (typeof x !== "object" || x === null) return false;
    const o = x as Record<string, unknown>;
    const planes = (o.slope ?? o.edges) as { sides?: unknown } | undefined;
    if (o.kind === "roof" && (planes?.sides !== undefined || o.verge !== undefined)) return true;
    return Object.values(o).some(seen);
  };
  return seen(parse(src, BUILTIN_REGISTRY).plan?.body);
}

/** {@link API} with the four side words taken out of every diagnostic's `expected` list. */
const WITHOUT_SIDES: LiningApi = (() => {
  const strip = <T>(v: T): T =>
    JSON.parse(JSON.stringify(v), (k, x) =>
      k === "expected" && Array.isArray(x) ? x.filter((w) => !["up", "down", "left", "right"].includes(w)) : x,
    ) as T;
  return {
    compile: (src, opts) => {
      const out = compile(src, opts);
      return { ...out, diagnostics: strip(out.diagnostics) };
    },
    describe: (src, opts) => strip(describePlan(src, opts)),
    lint: (src, opts) => strip(lint(src, opts)),
    resolvePlan: (src, opts) => {
      const out = resolvePlan(src, opts);
      return { ...out, diagnostics: strip(out.diagnostics) };
    },
  };
})();

const ROWS = new Map(roofSidesLawRows(ROOT).map((r) => [r.name, r]));

suite("roof sides — the byte-identity law", () => {
  it("the table and the rows are the same set", () => {
    expect(BASELINE.map(([, name]) => name)).toEqual([...ROWS.keys()]);
  });

  it.each(BASELINE.map(([digest, name]) => [name, digest]))(
    "%s: the payload measured before the form existed",
    (name, digest) => {
      const row = ROWS.get(name)!;
      expect(writesSides(row.src)).toBe(false);
      const world = row.dir ? makeNodeWorld(row.dir) : undefined;
      const moved = MOVED[name];
      expect(liningDigest(API, row.src, world)).toBe(moved ? moved.now : digest);
      if (moved) {
        expect(digest).toBe(moved.was);
        expect(liningDigest(WITHOUT_SIDES, row.src, world)).toBe(moved.was);
      }
    },
    30_000,
  );
});
