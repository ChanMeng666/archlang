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
import { WHOLE } from "./corpus-digests/whole.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };
const DIRS = ["examples", "test/keep-corpus"];

/** Measured at `8fc0d42c4` (see the header). */
const BASELINE: [string, string][] = WHOLE.rows([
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
  ["examples/imports.arch", WHOLE.of("examples/imports.arch (no world)")],
  "examples/knob-flat.arch",
  "examples/laneway-house.arch",
  "examples/library.arch",
  "examples/materials.arch",
  "examples/museum-wing.arch",
  ["examples/museum-wings.arch", WHOLE.of("examples/museum-wings.arch (no world)")],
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
  ["test/keep-corpus/align-equal.arch", "ca75d51c61d1979894e301f62c898c477dec0182c9a87a306ab248d4ff65513d"],
  // RM1.5b: a printed negative half rounds away from zero (was c06fab09)
  ["test/keep-corpus/grid50-cx.arch", "bd48b4a097475f8c8647c11515c939c6cb061f51313da3cfa4f7601e1578f1b1"],
  ["test/keep-corpus/instance.arch", "6b3a4174134cf83a18cad621a0917018725bf81419a16f9e2c3b644b8f74e676"],
  ["test/keep-corpus/loops.arch", "f58ef7e7272693575529d3598cf57bd424557a315ed10cc23e043e61f31bca6b"],
  // RM1.5b: a printed negative half rounds away from zero (was 312d45db)
  ["test/keep-corpus/min-clear-arcbbox.arch", "fd9354e0dffd72b93bee3c0b8b3c091b32220e7084598cbbb47bfd35905a7bbc"], // RM9.510: a free wall end stops on its last point (was 2ca87291).
  ["test/keep-corpus/min-clear-derived.arch", "9d01238394adb6ce67d83e97a6a6034be5655576b764eb0916c4b7515f1548f3"],
  ["test/keep-corpus/min-clear-joins.arch", "ed6e80ab2e0d7cef6a077b5b85f0419e9a687e626f7f27be1d72b9518a0e5d0b"],
  ["test/keep-corpus/min-clear-lining300.arch", "f39fadcdcc8407889e231de3bf62ce2195be899b0d1c5c5c91fdf29ee2f4faff"],
  ["test/keep-corpus/min-clear-nib100.arch", "7db3972392a201cc83f5135f99d6c0511fb02a8f22bc8a482782fbacdc18e70a"],
  ["test/keep-corpus/min-clear-t45.arch", "500c2f254d9b90f78c5a4cd70f7193d07777c160b1352e9fbc890b1159313704"], // RM9.510: a free wall end stops on its last point (was 74e56c50).
  ["test/keep-corpus/min-clear-thick2face.arch", "79b48950842007d093ab50db6c96e353e95c08b82fdfeee2ae5618a1bc3c5a2b"],
  ["test/keep-corpus/min-clear-thick2full.arch", "e37aa0d0f983af9d00a888c3badd06c77f95e6aca8caa485f1874aa1ff1b075e"],
  ["test/keep-corpus/min-clear-thick4b.arch", "684d16b8d8979e34e1a5d9e6c011dc6c761e018dcb4dd29607bb0cfd41210cc0"],
  ["test/keep-corpus/min-clear.arch", "e27d14cc6a3b7b20995ab9a8e55b841fa81f1ed1e941e24f0125c6c1246d3e93"], // RM9.510: a free wall end stops on its last point (was ef5800a8).
  ["test/keep-corpus/offset-fixed.arch", "480441f13c7dbed1096464406beae79a81f8eee8a5e38ddeb3f809072db78097"],
  ["test/keep-corpus/on-axis.arch", "a454fa870efa8822ac96e9b7ccfe95f4c43a12e5fefc849a125e23f4e876ee0f"],
  // RM9.528: a stair brings people to a room; RM9.9 pinned the row before it (was 8dead2d8)
  ["test/keep-corpus/paper.arch", "dbf7435925f5c48cd16f99eaf2055cc2115a6d79ef011c40a6af310df0b9a934"],
  ["test/keep-corpus/refused-limit.arch", "aa9205b540a3532d3f86b03a0a86e0ef96cc87e6f91c66ec88594d938c7bd900"],
  ["test/keep-corpus/refused-placement.arch", "d20aded34f23672cb7db1f141016cff687e6fa8e3b64a852c87fd6fe6d38eb3a"],
  ["test/keep-corpus/refused.arch", "5092101cc42915e4a5f5eca98dfafdad47c72dc9ee8836d1afa58838a40397ad"],
  ["test/keep-corpus/single-storey-stacked.arch", "910eb9dae07a03aabad774866090c9d3b50378ffb960a9e3ea5754fb6c391584"],
  // RM9.347: bed-head warning added (was 4d32a4a3).
  ["test/keep-corpus/widen-after.arch", "9542aa57b37c82ebb83ad1ca62fc64c7ca8a31ace51d2e8bafad5811b26ae91f"],
  // RM9.347: bed-head warning added (was 29730b42).
  ["test/keep-corpus/widen-before.arch", "18486306202e6c5b9e71122149e05517b38f30dc71b898ec48f123b6d3b3aab4"],
]);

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

  it.each(BASELINE)(
    "%s",
    (file, digest) => {
      expect(allStoreysDigestWithDiagnostics(API, readFileSync(join(ROOT, file), "utf8"))).toBe(digest);
    },
    60_000,
  );
});
