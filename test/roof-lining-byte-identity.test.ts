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
  ["560b0e00acb61867c51d03bffd2e2bf922c235884b2852854aaddecf51b33c2f", "examples/bungalow.arch"],
  ["1711960dff7b4938e7e9be2643fae572d55b6b79c081de07ed5e91b53d7f022c", "examples/classroom-block.arch"],
  ["22b3ccccac4f6774ffbd6a28034bd04a298bc7e5930363213c0632bf53bd8425", "examples/clinic.arch"],
  // RM9.299: fridge redrawn (was dd8e14eb)
  ["7743569aa008b682fa1f3187c7eb53f7f1d3b89f6166525e18ec2ce6c2dec605", "examples/corner-cafe.arch"],
  // RM9.299: fridge redrawn (was 80a67b37)
  ["70491eddc9ab2eb21aa5124c9c167bfa95d26b61e862a597cf451f7f13f5ee10", "examples/courtyard-family.arch"],
  // RM9.299: fridge redrawn (was 158c2c9e)
  ["12deb0ebad7a79a843e5d88c924a9ae1b8159b084411e21da0d5d198162837f3", "examples/courtyard-house.arch"],
  // RM9.299: the bidet redrawn (was 5156cf3a)
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 2102abf1)
  ["3b1fc847ad6b3842039a2ba49864b8d05aa712776a4b176a013fba365109780c", "examples/furnished-flat.arch"],
  ["0fbfb78a68df4a10427fab80739a8088fb0b2a601a3460912db79d599c9ec400", "examples/gallery-l.arch"],
  // RM9.299: dryer, fridge redrawn (was 99b22d07)
  ["c46a35d3fc62e9ac493c7cab7ece0155056b21fe88798560105f658f4537bdea", "examples/garden-house.arch"],
  // RM9.299: fridge redrawn (was a9d0f332)
  ["08161197f37d62edf21ef8a68f1e8a41f005c9379d0cfc94205ba8a7aafe1d34", "examples/garden-loft.arch"],
  ["5ae99dd9268388cf77661d29ff7578453378c8044508d248ad1b540144ee7a09", "examples/hexagon-pavilion.arch"],
  // RM9.299: dishwasher, dryer, fridge redrawn (was 7852702a)
  ["f34c8191c7fe0feceb69d9a07424c0abe90971dfaa02ae5d50237907f1430b63", "examples/hillside-villa.arch"],
  ["482f8a845cc6d397ae64ea2dab999e03d0e9719eccfe4146bac65f71fc1524ce", "examples/imports.arch"],
  ["971f1173f28b12efdb16c7c05564f35f7c50e6a6d26c6f08f9680781e2f596e0", "examples/knob-flat.arch"],
  // RM9.299: fridge redrawn (was 0b88dc17)
  ["102b246fb7691e0b9241e744eace6572b75a674dd0228942e7b3b6dfdc2bf81c", "examples/laneway-house.arch"],
  // RM9.299: fridge redrawn (was 0dd9f903)
  ["ad04aa867201f7af2c99a512ef7d38fb95d18b492eac8008f7c10688821cde6c", "examples/library.arch"],
  ["346d7bc09796337d469bb230929f0e385e5b97a18a95c2a0c6ea26017b464bb0", "examples/materials.arch"],
  ["65d55eba364491af7f25d6e2b1d5ec04b9ca698168566b3784ec2c1a238a7a4a", "examples/museum-wing.arch"],
  ["1b2c23603b9586a11ae251e1eca24089b511e756da4af3ea5f8d25791d7c109e", "examples/museum-wings.arch"],
  ["2e07883602444af7574435591d14585498fceb03896c37f8e052ceb86859ff03", "examples/museum.arch"],
  ["acea3068233d3e12346d31d042ca44773ed9b42247eed137e2249a66dc6ddf74", "examples/one-room.arch"],
  ["fea07eb342057fe7f6bcd3cafe956617acf9881c69e2bb9847741614228ae9f1", "examples/parametric.arch"],
  // RM9.299: fridge redrawn (was 31b80a3b)
  ["450f5621217c4164704ce7eee3587945af508c0d857ad721a39b977d89bea08b", "examples/practice-office.arch"],
  // RM9.299: fridge redrawn (was a238cea9)
  ["68578c676b4bdd16ce5b9a76b94fc7b15c6a94f4f56fbb98ad31839bef3f97e5", "examples/relational.arch"],
  // RM9.299: fridge redrawn (was 6e7210d0)
  ["ae8273416559a13e7d21e4b88e15fb24f5126a4c14d1e4ca8e23ed2632546d5c", "examples/remodel.arch"],
  ["fdcaf7c6732040a44ffb32ef591e4fe5404af82a4fda41f8263ca66ac54f3e30", "examples/sheet-notes.arch"],
  // RM9.299: fridge redrawn (was 9db92264)
  ["931ece58aa8148ee2922332890631776c8461bdacc9dbd67b7476d3f8dd0236f", "examples/studio.arch"],
  // RM9.299: fridge redrawn (was 40188b78)
  ["813fb5963b9ca2a64cc82cc5b3bcb068933d14ccd665b0e52f0f168f78d1b9be", "examples/terrace-row.arch"],
  ["08dad9b0bd38d01f5992975fba72db495b1bbc24d7d1fb1ca060a073e259967e", "examples/themed.arch"],
  // RM9.299: fridge redrawn (was d73c648e)
  ["78877677b550786d838de80251e9bd49e1583338a6cae90433530b05f7d9854a", "examples/tiny-house.arch"],
  // RM9.299: fridge redrawn (was 77db1a84)
  ["b328984893af106e59708ba0d347aae9937d88cf501060128e8a509df8dfad93", "examples/townhouse.arch"],
  ["e18a890bfc13c69f158f962c443a28ed9be57230f6bee6e6e9fa8fd38404a73d", "examples/transit-hall.arch"],
  ["492ef9efd96a64edb32065e412f2bb84a1d2f4557bf2a7be66b4b4fbd18948dc", "examples/turning-stair.arch"],
  // RM9.299: fridge redrawn (was 343ea614)
  ["669c523d9b3545597582496be4e8fb7bda50336fd63c03af49b3ee2110820eb0", "examples/two-bed.arch"],
  // RM9.299: fridge redrawn (was 0f949708)
  ["3b76e9220a0d52ed9fe8c86bf02409a2b37e9eb8c886f559e18d84ec7ff82feb", "examples/two-storey.arch"],
  ["6fd86b0b7a0f6c3dff94d01244ee4e6b02052d8ff5fa45cfadac6866d4ba088c", "inline:gable-ceiling"],
  ["4a5acacf3c52b0612247bdb3e05fe207531b34ec5d2d62a9c9f33d3f35aca9c4", "inline:gable-ceiling-flat"],
  ["1acae12026c9b22ce92039cc86b7b78a7b1f989af4ae0fec2ee00768759cd924", "inline:mono-ceiling-flat"],
  ["85a6220999fb6da97511601b62cb3a6ac5e543dbb5ff5818bce96577577274f4", "inline:constructed-section-degrees"],
  ["a33462122fc95170a0048cea6599df25f5c5865eb6446731b9454e1559f1f8bd", "inline:polygon-rise"],
  ["ef60a0034b485753dc9dbf21938cc812be062f6ccd87990cb211b17095818121", "inline:refused-kneewall"],
  ["c65688b9a96814c9304f1c4a52ee07c80c92cf048c9836d4385fb267d09a77f1", "inline:refused-collar"],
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
