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
  // RM9.15: W_KEEP_VIOLATED suffix (was ca75d51c).
  // RM9.667: round deducted stamps once (was ccc3502d).
  ["test/keep-corpus/align-equal.arch", "94cc5ec2bfdc68347b97b848ac0e4e0091ece17ebaf46ed52b84b17c99f72d4b"],
  // RM1.5b: a printed negative half rounds away from zero (was c06fab09)
  // RM9.15: W_KEEP_VIOLATED suffix (was bd48b4a0).
  ["test/keep-corpus/grid50-cx.arch", "a8fda55fb44e63e4588529ce08923f505f8a0448233b53c016d0ff49bf83c7fd"],
  // RM9.15: W_KEEP_VIOLATED suffix (was 6b3a4174).
  ["test/keep-corpus/instance.arch", "b8cd708818093aa427ef449f07ae82d6b97d8be1885208631c1fcca1025b8fb8"],
  // RM9.909 (was f58ef7e7). W_BOUNDARY_NO_WALL measures to the end faces.
  ["test/keep-corpus/loops.arch", "d188244bd30cd68e233dc9700a90d9fe409d87be0a1311f967a849da088c6e0f"],
  // RM1.5b: a printed negative half rounds away from zero (was 312d45db)
  ["test/keep-corpus/min-clear-arcbbox.arch", "fd9354e0dffd72b93bee3c0b8b3c091b32220e7084598cbbb47bfd35905a7bbc"], // RM9.510: a free wall end stops on its last point (was 2ca87291).
  // RM9.667: round deducted stamps once (was 9d012383).
  // RM9.718 (was 19a08e2c). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was d3b43fee). W_HABITABLE_NO_WINDOW hint only.
  ["test/keep-corpus/min-clear-derived.arch", "1a27986625374cfcc21a618fbd6403a1d712643953b207649a6617f8951dcd59"],
  // RM9.15: W_KEEP_VIOLATED suffix (was ed6e80ab).
  ["test/keep-corpus/min-clear-joins.arch", "318a1194f667e872a4f384f89c4c3893e704c908a5d5274290ee34a7b0f5c140"],
  // RM9.15: W_KEEP_VIOLATED suffix (was f39fadcd).
  // RM9.651: the net room and total round from 37.035 m² to 37.04 (was b7077d88).
  ["test/keep-corpus/min-clear-lining300.arch", "bc5160c8b303f6ea6f098e0cd5e0f5f46200157f08c2f160b933b81961c5533e"],
  // RM9.15: W_KEEP_VIOLATED suffix (was 7db39723).
  // RM9.667: round deducted stamps once (was 00396f71).
  ["test/keep-corpus/min-clear-nib100.arch", "21b73a452e25c1e69de249cc9ee7c96d73ca8c163468d83c1bcdfc555ed8cf0d"],
  ["test/keep-corpus/min-clear-t45.arch", "adaf3eeaa5eea9ebd87c87eea221a817c6281e4d15635c3b1cb6a0e6ca68f911"], // RM9.820: overall size rounded to 0.01 mm (was 500c2f25). RM9.510: a free wall end stops on its last point (was 74e56c50).
  // RM9.15: W_KEEP_VIOLATED suffix (was 79b48950).
  ["test/keep-corpus/min-clear-thick2face.arch", "f83fe4b50a1ae1af441316375efa214a6fbcdc6cc0d93424ca4d85fdce243abb"],
  // RM9.15: W_KEEP_VIOLATED suffix (was e37aa0d0).
  ["test/keep-corpus/min-clear-thick2full.arch", "6f6c340ab759aceb8345e37f1cab11870f1f2c93869e1731f72ba4ef4092b9a9"],
  // RM9.15: W_KEEP_VIOLATED suffix (was 684d16b8).
  ["test/keep-corpus/min-clear-thick4b.arch", "643378a729a0a135c321a51519e34bb6a045fb9990c9d56f858dc9f438c544b7"],
  ["test/keep-corpus/min-clear.arch", "e27d14cc6a3b7b20995ab9a8e55b841fa81f1ed1e941e24f0125c6c1246d3e93"], // RM9.510: a free wall end stops on its last point (was ef5800a8).
  // RM9.15: W_KEEP_VIOLATED suffix (was 480441f1).
  ["test/keep-corpus/offset-fixed.arch", "15a304ad14958612d5a38cb8cdfbcc09056635f63848c421e4c510e8b219b78a"],
  // RM9.15: W_KEEP_VIOLATED suffix (was a454fa87).
  // RM9.718 (was 001854c0). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 52751e4f). W_HABITABLE_NO_WINDOW hint only.
  ["test/keep-corpus/on-axis.arch", "5be8520ddb1ff25632226e7ccb0214dc7c410b6c3a21fc5b18dc614b61273629"],
  // RM9.528: a stair brings people to a room; RM9.9 pinned the row before it (was 8dead2d8)
  // RM9.718 (was dbf74359). W_HABITABLE_NO_WINDOW hint only.
  // RM9.909 (was 8e4256e4). W_BOUNDARY_NO_WALL measures to the end faces.
  // RM9.905 (was 1a1b288e): W_HABITABLE_NO_WINDOW hint and JSON fix only.
  ["test/keep-corpus/paper.arch", "7c29dd57d45a634e0582de9df2b7dfe7d3ee6e7df5ef8e42f27d49568dfbbc3d"],
  ["test/keep-corpus/refused-limit.arch", "aa9205b540a3532d3f86b03a0a86e0ef96cc87e6f91c66ec88594d938c7bd900"],
  ["test/keep-corpus/refused-placement.arch", "d20aded34f23672cb7db1f141016cff687e6fa8e3b64a852c87fd6fe6d38eb3a"],
  ["test/keep-corpus/refused.arch", "5092101cc42915e4a5f5eca98dfafdad47c72dc9ee8836d1afa58838a40397ad"],
  ["test/keep-corpus/single-storey-stacked.arch", "910eb9dae07a03aabad774866090c9d3b50378ffb960a9e3ea5754fb6c391584"],
  // RM9.15: W_KEEP_VIOLATED suffix (was 4d32a4a3).
  // RM9.347: bed-head warning added (was 4d32a4a3).
  // RM9.718 (was 1d2ca414). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 1b7ed80e).
  // RM9.909 (was 1b7ed80e). W_BOUNDARY_NO_WALL measures to the end faces.
  // RM9.905 (was 4decc2e0): W_HABITABLE_NO_WINDOW hint and JSON fix only.
  ["test/keep-corpus/widen-after.arch", "b9ac52879ea35bc12b1e7c5c6ecf5b040830b7b273b4de39d36a80753ddc5783"],
  // RM9.347: bed-head warning added (was 29730b42).
  // RM9.718 (was 18486306). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 4951b338). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 4951b338).
  ["test/keep-corpus/widen-before.arch", "f857225797ea04aa642ee94653b2dc240a5284c84e93c03f851fc4762e07f274"],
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
