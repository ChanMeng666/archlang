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

import { withoutExpect } from "./helpers/without-expect.js";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint, type RRoof, resolvePlan } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { type LiningApi, liningDigest, roofLiningLawRows } from "./helpers/roof-lining-law.js";
import { LINING } from "./corpus-digests/lining.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: LiningApi = { compile, describe: describePlan, lint, resolvePlan };

/** Measured with `src/` at `d836db32e` and `examples/` at `4f4e1b59c` (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = LINING.digestFirst([
  "examples/accessible.arch",
  "examples/aquarium.arch",
  "examples/attached.arch",
  "examples/bungalow.arch",
  "examples/classroom-block.arch",
  "examples/clinic.arch",
  "examples/corner-cafe.arch",
  "examples/courtyard-family.arch",
  "examples/courtyard-house.arch",
  "examples/furnished-flat.arch",
  "examples/gallery-l.arch",
  "examples/garden-house.arch",
  "examples/garden-loft.arch",
  "examples/hexagon-pavilion.arch",
  "examples/hillside-villa.arch",
  "examples/imports.arch",
  "examples/knob-flat.arch",
  "examples/laneway-house.arch",
  "examples/library.arch",
  "examples/materials.arch",
  "examples/museum-wing.arch",
  "examples/museum-wings.arch",
  "examples/museum.arch",
  "examples/one-room.arch",
  "examples/parametric.arch",
  "examples/practice-office.arch",
  "examples/relational.arch",
  "examples/remodel.arch",
  "examples/sheet-notes.arch",
  "examples/studio.arch",
  "examples/terrace-row.arch",
  "examples/themed.arch",
  "examples/tiny-house.arch",
  "examples/townhouse.arch",
  "examples/transit-hall.arch",
  "examples/turning-stair.arch",
  "examples/two-bed.arch",
  "examples/two-storey.arch",
  ["inline:gable-ceiling", "6fd86b0b7a0f6c3dff94d01244ee4e6b02052d8ff5fa45cfadac6866d4ba088c"],
  ["inline:gable-ceiling-flat", "4a5acacf3c52b0612247bdb3e05fe207531b34ec5d2d62a9c9f33d3f35aca9c4"],
  ["inline:mono-ceiling-flat", "1acae12026c9b22ce92039cc86b7b78a7b1f989af4ae0fec2ee00768759cd924"],
  ["inline:constructed-section-degrees", "85a6220999fb6da97511601b62cb3a6ac5e543dbb5ff5818bce96577577274f4"],
  ["inline:polygon-rise", "a33462122fc95170a0048cea6599df25f5c5865eb6446731b9454e1559f1f8bd"],
  ["inline:refused-kneewall", "ef60a0034b485753dc9dbf21938cc812be062f6ccd87990cb211b17095818121"],
  // RM9.464 (was c65688b9): only the refusal's sentence moved, "must lie above `ceiling`" to "must lie no lower than `ceiling`"; swapping it back gives c65688b9
  ["inline:refused-collar", "235d0e24e763edcc296bdd145ab8d1a2dadb4295f161379f2aa0af691d6f23f8"],
  // RM9.718 (was 4d80a5c0). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was f1ca4b08). W_HABITABLE_NO_WINDOW hint only.
  ["inline:slope-as-names", "7f9bb93abf7d22ab60f6ce11df26b6cc1a4e04103b528d949b36675e48bf3298"],
  ["inline:slope-reassigned-after-roof", "627e6b71b45c6e48f52d35e0cd00b50f95517daf7d7d6f0c582811ad55ded06c"],
  ["inline:slope-called-after-roof", "8bf7ef47a96dde877cf515ec3d1802e5e228d25dd7a125b0241eaa69d3264d34"],
  // RM9.146 (was 70eaaca9): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 70eaaca9 · then roof status (was 719e619c): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives 719e619c
  // AF12b (was 33d0f7d3, now 4621c4f8): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["inline:slope-after-flat", "4621c4f8e91fd333bf1e477a80409de25fb7dd0e8c9ec9f472292924a80ea86f"],
  ["inline:malformed-after-ceiling", "3432fcd9e0152e1aa1b2066e35def2bb7c550175454b0d2c89606431f4e4931a"],
  ["inline:placed-gable-turned", "afc948b241d1083d2994be0daac021f6573ea5b1f51e5f5f929af6f3b4a8cd86"],
  // RM9.718 (was ec87603e). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 442b4ff8). W_HABITABLE_NO_WINDOW hint only.
  ["inline:collar-edge-snap", "f99e955607383a9bc666531bb6d5cb55c02ed6b5a76bfd253294f4191237aef3"],
]);

/** The moved rows (see the header): each digest now, `d836db32e`'s, and the swap-back that recovers it. */
const MOVED: Record<string, { now: string; was: string; back: () => LiningApi }> = {
  "inline:malformed-after-ceiling": {
    // RM9.146 (was 44ee875f): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 44ee875f.
    // roof status (was cbd5f0d8): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives cbd5f0d8.
    // AF12b (was f671c767, now 05fa0a2e): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
    now: "05fa0a2eba60811e3a0cd318ac67c0595677bcdff08b9a47ba7ffb5edb4f9364",
    was: "3432fcd9e0152e1aa1b2066e35def2bb7c550175454b0d2c89606431f4e4931a",
    back: () => withoutExpect(WITHOUT_SLOPE),
  },
  "inline:collar-edge-snap": {
    // RM9.718 (was 0167c11e). W_HABITABLE_NO_WINDOW hint only.
    // RM9.905 (was 7293630d). W_HABITABLE_NO_WINDOW hint only.
    now: "da4892f069336c26c26218cd0bcaa1170a142c8ced6461ac951e1cb6219cea9b",
    // RM9.718 (was ec87603e). W_HABITABLE_NO_WINDOW hint only.
    // RM9.905 (was 442b4ff8). W_HABITABLE_NO_WINDOW hint only.
    was: "f99e955607383a9bc666531bb6d5cb55c02ed6b5a76bfd253294f4191237aef3",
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
  it.each([
    ["inline:slope-after-flat", "33d0f7d355c589870322e597e3b5d76f3267ae9d36875726210475c1fc973189"],
    ["inline:malformed-after-ceiling", "f671c7673a4b44955d80cf86c9e7819f025fd3155331e42d8dd2b8da2a2e4493"],
  ])("%s: restores the pre-expect digest", (name, was) => {
    const row = ROWS.get(name)!;
    const world = row.dir ? makeNodeWorld(row.dir) : undefined;
    expect(liningDigest(withoutExpect(API), row.src, world)).toBe(was);
  });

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
