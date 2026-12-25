/**
 * A roof lining's own slope (`roof … ceiling <mm> slope <rise/run> [flat <mm>]`, card RM9.131, convention C7 of
 * `docs/plans/product-roadmap/design/sloped-ceilings.md`): the byte-identity law.
 *
 * A plan that writes no `slope` parses, draws, describes and lints exactly as before the clause existed: its
 * SVG, `describe()`, `lint()` and `compile().diagnostics` do not move, and its lining stays parallel to the
 * roof. Its roofs resolve to the same `RRoof.surfaces` up to one correction, the collar-edge snap: where a
 * `flat` collar meets a sloped lining patch, that edge's two corners now take the collar's height exactly,
 * where `z0 + k·d·(c − f)` could round off it (row `inline:collar-edge-snap` below). The rows are every top-level example and `test/tables/roof-lining-plans.ts`: parallel linings with and
 * without a flat collar on both rise kinds, the constructed section by degrees, the two refusals the
 * clause shares, `slope` spelt as a name and as the next line's statement (a reassignment and a component
 * call), a placed import turned and mirrored, two malformed roof lines, and a collar whose edge rounded.
 *
 * Each digest is {@link liningDigest} (every storey's SVG, `describe()`, `lint()`, `compile().diagnostics`,
 * then every storey's resolved roofs), **measured against `src/` at `d836db32e`** (`main` before the
 * clause), that tree's compiler handed this suite's own digest body and these very rows
 * (`test/helpers/roof-lining-law.ts`), with `examples/` at `4f4e1b59c` (whose `src/` is `d836db32e`'s;
 * it rewrote `garden-house.arch`, re-measured the same way, and no other row's file).
 *
 * Two rows moved, each on purpose, and each swap-back below gets `d836db32e`'s digest back:
 *  - `inline:malformed-after-ceiling` (`… ceiling 800 foo`): its parse error's `expected` list (card AF4: what
 *    the grammar would have read there) now names `slope`, which is legal after `ceiling`. The swap-back takes
 *    the word out of every `expected` list.
 *  - `inline:collar-edge-snap` (walls 200 round 9376 × 5984, `ridge x pitch 30 eaves 2072 ceiling 696 flat
 *    697`, no `slope`): measured field by field with `src/` at `d836db32e` against the head, the SVG,
 *    `describe()`, `lint()`, `compile().diagnostics`, the outline, both roof patches, the first lining patch,
 *    the collar patch and every `ring`, `datum` and `source` are the same. One field moved: the second lining
 *    patch (`surfaces[3]`, from the meeting edge at y = 5882.267949192431 to the inner face at y = 5884) has
 *    `z` `[697.0000000000001, 697.0000000000001, 696, 696]` on `d836db32e` and `[697, 697, 696, 696]` now, so
 *    it meets the collar (`z` 697) without a seam. The swap-back writes 697.0000000000001 back into those two
 *    corners.
 *
 * Proved able to fail: with the parallel lining's slope recomputed as `Math.tan((pitch / 180) * Math.PI)`
 * instead of reusing the roof's (the slip a second slope variable invites), six rows went red (every
 * lining off 45 degrees); with `slope` read by a bare keyword test (no line or `=`/`(` guard), the two
 * after-roof rows went red.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint, type RRoof, resolvePlan } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { type LiningApi, liningDigest, roofLiningLawRows } from "./helpers/roof-lining-law.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: LiningApi = { compile, describe: describePlan, lint, resolvePlan };

/** Measured with `src/` at `d836db32e` and `examples/` at `4f4e1b59c` (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = [
  ["b8a82cbd0301b1ca519eb0dd79dd587c1bc180e44ae7d75e88f3542568ff620b", "examples/accessible.arch"],
  ["254623ea349f5bf9524a9a0344cacdd93eae136851823a21e7a35237039c53e6", "examples/aquarium.arch"],
  ["c693164adf32ccbf35c4b674c58d7d1d162f7eef6a5538c9ab52780aee053e1d", "examples/attached.arch"],
  // RM9.299: fridge redrawn (was c326ab08)
  ["0556782d4430247495fa9a526aac076b324a8b03cb16b354cbdc584844145cd5", "examples/bungalow.arch"],
  ["7904b7f20c11917d9d72ae7a00aa3715b58cacbf2e34e85b20b44a0dd3960bcd", "examples/classroom-block.arch"], // RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 1711960d)
  ["22b3ccccac4f6774ffbd6a28034bd04a298bc7e5930363213c0632bf53bd8425", "examples/clinic.arch"],
  // RM9.299: fridge redrawn (was dd8e14eb)
  ["7d1937ad56610b42e3b794ee1c494afb2075e42b8f4aee3c6595f82d81572402", "examples/corner-cafe.arch"],
  // RM9.299: fridge redrawn (was 80a67b37)
  // RM9.299: bunk_bed and crib redrawn (was 366eb181)
  ["63cd654c0115c426443b6921514baf4137267d4845fc17625f517f50378efe8a", "examples/courtyard-family.arch"],
  // RM9.299: fridge redrawn (was 158c2c9e)
  ["63781f772b2d9ffcb0ed654bc499ce5a90f5e165c3581fea734bb9b8f5df5505", "examples/courtyard-house.arch"],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 2102abf1)
  // RM9.299: the bidet redrawn (was 5156cf3a)
  // RM9.299: vanity redrawn (was 51043567)
  ["906c22fc8a5d389a3f21860c4526c98af7f5de75eb1cf672cab2438fc59dfd6d", "examples/furnished-flat.arch"],
  ["0fbfb78a68df4a10427fab80739a8088fb0b2a601a3460912db79d599c9ec400", "examples/gallery-l.arch"],
  // RM9.299: dryer, fridge redrawn (was 99b22d07)
  // RM9.299: the bicycle redrawn (was a8fffe66)
  ["f3b6080d66c225aa5f1b51f5646ed717d467966d2d402b1854c3a22b64a363c6", "examples/garden-house.arch"],
  // RM9.299: fridge redrawn (was a9d0f332)
  ["8952df035fd8928f5d9d0899c97190ad89f0b898c4206a1e5550eeacbd5cf62a", "examples/garden-loft.arch"], // RM9.438: example source edited (was bbb8682a)
  ["b85370754f9c7a9b77d2024c04c39def8b370d530dbdb1b6019992d5963f3a4c", "examples/hexagon-pavilion.arch"], // RM9.367: remove duplicate φ6000 (was 5ae99dd9)
  // RM9.299: dishwasher, dryer, fridge redrawn (was 7852702a)
  ["6a32c0df14b573d53969faf6b260c627a911a5023f0344dcb5b1803dcbf89bb8", "examples/hillside-villa.arch"],
  ["482f8a845cc6d397ae64ea2dab999e03d0e9719eccfe4146bac65f71fc1524ce", "examples/imports.arch"],
  ["971f1173f28b12efdb16c7c05564f35f7c50e6a6d26c6f08f9680781e2f596e0", "examples/knob-flat.arch"],
  // RM9.299: fridge redrawn (was 0b88dc17)
  ["b41de9adbab7cefeb1ac12d2a9eb00f068d9b4eae5dca91ce2acaeb92dd36c5f", "examples/laneway-house.arch"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 69c717a3)
  // RM9.299: fridge redrawn (was 0dd9f903)
  ["9dbead9196e9411d2b2bd9680d7ceb76649502008ddce339d0c12729728fe3a4", "examples/library.arch"], // RM9.367: remove duplicate R8000 and φ16000 (was dcc2cbe0)
  ["cd0820f0b96224207dfbf871faaf475b5cc422ba8ebc524b2aa21f36eabb54dc", "examples/materials.arch"], // RM9.424: the corner of two walls is mitred (was 346d7bc0); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was f767bb99)
  ["65d55eba364491af7f25d6e2b1d5ec04b9ca698168566b3784ec2c1a238a7a4a", "examples/museum-wing.arch"],
  ["13bb7efc134ad3ddb39b1b7fcf2e2887bd45d97834a0489eff22ccd91555e319", "examples/museum-wings.arch"], // RM1.3c: museum-wings' two main leaves are one doorway (was 1b2c2360)
  ["2e07883602444af7574435591d14585498fceb03896c37f8e052ceb86859ff03", "examples/museum.arch"],
  ["acea3068233d3e12346d31d042ca44773ed9b42247eed137e2249a66dc6ddf74", "examples/one-room.arch"],
  ["fea07eb342057fe7f6bcd3cafe956617acf9881c69e2bb9847741614228ae9f1", "examples/parametric.arch"],
  // RM9.299: fridge redrawn (was 31b80a3b)
  ["eeee7d85b9698b95c2a95310bcae005c11867390818a531de4db72a4cd0eee2a", "examples/practice-office.arch"],
  // RM9.299: fridge redrawn (was a238cea9)
  ["a38cea5066ab7f5f94a558b29c824014a1733c79d703fbac8776b0fba8cd7f7c", "examples/relational.arch"],
  // RM9.299: fridge redrawn (was 6e7210d0)
  ["b4ace808ae1e6111abb58479acb03aa37244b90862e6abe3f49c72d343f9e8ef", "examples/remodel.arch"],
  ["fdcaf7c6732040a44ffb32ef591e4fe5404af82a4fda41f8263ca66ac54f3e30", "examples/sheet-notes.arch"],
  // RM9.299: fridge redrawn (was 9db92264)
  ["801ad2e1649925be60fa04c8a80d3c028c4eaaa7d06cd2551726c9916d86d03f", "examples/studio.arch"],
  // RM9.299: fridge redrawn (was 40188b78)
  ["d71f0b08a0d0756d089dcda5d26ab11511f2b8ac167907615a0de77217344839", "examples/terrace-row.arch"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was c3ce52b7)
  ["db40e2889ad760277e0cd5af7446f1c66bb5a1ceb8c81b99e0cc9273c3ff359b", "examples/themed.arch"], // RM1.5b: a printed negative half rounds away from zero (was 08dad9b0)
  // RM9.299: fridge redrawn (was d73c648e)
  ["734bc34c4508bf0a31866bfcee55e16079bdd4ecbc30d291ff9f81a7cdc2a3a8", "examples/tiny-house.arch"], // RM9.438: example source edited (was 4de50ecb)
  // RM9.299: fridge redrawn (was 77db1a84)
  ["7ee57d72949aa420b79e966f7198dbdada7a6a8aa432ba2ff1668e534ea4929c", "examples/townhouse.arch"],
  ["e18a890bfc13c69f158f962c443a28ed9be57230f6bee6e6e9fa8fd38404a73d", "examples/transit-hall.arch"],
  ["82a8d684a918bb25ebf829968761be9403906fdc1980e36a8f366e34a3de8916", "examples/turning-stair.arch"], // RM9.516: a default sill is marked `sill_default` (was 492ef9ef)
  // RM9.299: fridge redrawn (was 343ea614)
  ["3a50d7b870612531d55fd208c7311581ec55c8a8e45e2071d6e49deddb85afda", "examples/two-bed.arch"],
  // RM9.299: fridge redrawn (was 0f949708)
  ["3e83af1db5c058f023809a6c42a992b1f27a9a93a114611c6b9801f34335dc88", "examples/two-storey.arch"], // RM9.516: a default sill is marked `sill_default` (was c1d1f3f0). RM9.438: example source edited (was e97dc128)
  ["6fd86b0b7a0f6c3dff94d01244ee4e6b02052d8ff5fa45cfadac6866d4ba088c", "inline:gable-ceiling"],
  ["4a5acacf3c52b0612247bdb3e05fe207531b34ec5d2d62a9c9f33d3f35aca9c4", "inline:gable-ceiling-flat"],
  ["1acae12026c9b22ce92039cc86b7b78a7b1f989af4ae0fec2ee00768759cd924", "inline:mono-ceiling-flat"],
  ["85a6220999fb6da97511601b62cb3a6ac5e543dbb5ff5818bce96577577274f4", "inline:constructed-section-degrees"],
  ["a33462122fc95170a0048cea6599df25f5c5865eb6446731b9454e1559f1f8bd", "inline:polygon-rise"],
  ["ef60a0034b485753dc9dbf21938cc812be062f6ccd87990cb211b17095818121", "inline:refused-kneewall"],
  ["235d0e24e763edcc296bdd145ab8d1a2dadb4295f161379f2aa0af691d6f23f8", "inline:refused-collar"], // RM9.464 (was c65688b9): only the refusal's sentence moved, "must lie above `ceiling`" to "must lie no lower than `ceiling`"; swapping it back gives c65688b9
  ["4d80a5c0024005a8da623d3e28cc9163b352e65d34e82ebb6f28102041598b9d", "inline:slope-as-names"],
  ["627e6b71b45c6e48f52d35e0cd00b50f95517daf7d7d6f0c582811ad55ded06c", "inline:slope-reassigned-after-roof"],
  ["8bf7ef47a96dde877cf515ec3d1802e5e228d25dd7a125b0241eaa69d3264d34", "inline:slope-called-after-roof"],
  ["33d0f7d355c589870322e597e3b5d76f3267ae9d36875726210475c1fc973189", "inline:slope-after-flat"], // RM9.146 (was 70eaaca9): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 70eaaca9 · then roof status (was 719e619c): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives 719e619c
  ["3432fcd9e0152e1aa1b2066e35def2bb7c550175454b0d2c89606431f4e4931a", "inline:malformed-after-ceiling"],
  ["d09bf4e2242862ca59110899e5c1c61d8154e9bc0041d196ff1185894b5d76a0", "inline:placed-gable-turned"],
  ["ec87603edf0313fb26cf5b02174f1c57af2e21bb29c4ddea5b84b0545f2adcac", "inline:collar-edge-snap"],
];

/** The moved rows (see the header): each digest now, `d836db32e`'s, and the swap-back that recovers it. */
const MOVED: Record<string, { now: string; was: string; back: () => LiningApi }> = {
  "inline:malformed-after-ceiling": {
    // RM9.146 (was 44ee875f): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 44ee875f.
    // roof status (was cbd5f0d8): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives cbd5f0d8.
    now: "f671c7673a4b44955d80cf86c9e7819f025fd3155331e42d8dd2b8da2a2e4493",
    was: "3432fcd9e0152e1aa1b2066e35def2bb7c550175454b0d2c89606431f4e4931a",
    back: () => WITHOUT_SLOPE,
  },
  "inline:collar-edge-snap": {
    now: "0167c11e0cfa6f1022ed4e933bb3dbc1be5e689810f474fb94b12a4f89ffbae3",
    was: "ec87603edf0313fb26cf5b02174f1c57af2e21bb29c4ddea5b84b0545f2adcac",
    back: () => UNSNAPPED,
  },
};

/** Does any statement of the plan, at any depth, write a lining `slope`? */
function writesSlope(src: string): boolean {
  const seen = (x: unknown): boolean => {
    if (Array.isArray(x)) return x.some(seen);
    if (typeof x !== "object" || x === null) return false;
    const o = x as Record<string, unknown>;
    if (o.kind === "roof" && (o.slope as { slope?: unknown } | undefined)?.slope !== undefined) return true;
    return Object.values(o).some(seen);
  };
  return seen(parse(src, BUILTIN_REGISTRY).plan?.body);
}

/** {@link API} with `slope` taken out of every diagnostic's `expected` list, and `roof_window` (RM9.146) and the roof `status` clause, later words. */
const WITHOUT_SLOPE: LiningApi = (() => {
  const strip = <T>(v: T): T =>
    JSON.parse(JSON.stringify(v), (k, x) =>
      k === "expected" && Array.isArray(x)
        ? x.filter((w) => w !== "slope" && w !== "roof_window" && w !== "status")
        : x,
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

/** {@link API} with the collar-edge snap undone on `inline:collar-edge-snap`: the second lining patch's two
 *  meeting-edge corners, 697 now, back to `d836db32e`'s 697.0000000000001 (see the header). */
const UNSNAPPED: LiningApi = {
  ...API,
  resolvePlan: (src, opts) => {
    // Copies, never the resolved plan itself.
    const out = resolvePlan(src, opts);
    const roof = out.ir?.elements.find((e) => e.kind === "roof") as RRoof | undefined;
    const patch = roof?.surfaces?.[3];
    if (!out.ir || !roof || !patch || patch.source !== "inner-face" || patch.z[0] !== 697 || patch.z[1] !== 697)
      return out;
    const z = [697.0000000000001, 697.0000000000001, ...patch.z.slice(2)];
    const surfaces = roof.surfaces!.map((p) => (p === patch ? { ...p, z } : p));
    const elements = out.ir.elements.map((e) => (e === roof ? { ...roof, surfaces } : e));
    return { ...out, ir: { ...out.ir, elements } };
  },
};

const ROWS = new Map(roofLiningLawRows(ROOT).map((r) => [r.name, r]));

suite("roof lining slope — the byte-identity law", () => {
  it("the table and the rows are the same set", () => {
    expect(BASELINE.map(([, name]) => name)).toEqual([...ROWS.keys()]);
  });

  it.each(BASELINE.map(([digest, name]) => [name, digest]))(
    "%s: the payload measured before the clause existed",
    (name, digest) => {
      const row = ROWS.get(name)!;
      expect(writesSlope(row.src)).toBe(false);
      const world = row.dir ? makeNodeWorld(row.dir) : undefined;
      const moved = MOVED[name];
      expect(liningDigest(API, row.src, world)).toBe(moved ? moved.now : digest);
      if (moved) {
        expect(digest).toBe(moved.was);
        expect(liningDigest(moved.back(), row.src, world)).toBe(moved.was);
      }
    },
    30_000,
  );
});
