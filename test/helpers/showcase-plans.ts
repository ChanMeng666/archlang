/**
 * The showcase plans (product-roadmap card RM8.5, `docs/plans/product-roadmap/design/visual-language.md`
 * § 5.2): plans that name a family added after a byte-identity law's baseline ON PURPOSE, to show
 * it. A families law's premise case ("no shipped plan names a new word") skips exactly these and
 * scans every other file as before; the law's statement and its rows do not change, because a
 * showcase plan lives under `examples/showcase/` and the law's rows are the top-level
 * `examples/*.arch` only (`familiesLawRows`, `test/helpers/new-families-law.ts`).
 *
 * Since card SR2 (showcase-redesign ruling SR-D2: `examples/showcase/` is the set the public
 * surfaces show, and the one directory where every one of the 119 families may appear) the list
 * is the directory, derived, never typed: every `.arch` under `examples/showcase/`, its component
 * library (`lib/`) included, sorted. It was a closed, hand-argued list of one file
 * (`garden-courtyard.arch`) while that plan was the only showcase; the set now shows the new
 * families across fourteen plans, their theme variants and the library a plan imports, so the
 * exemption is the directory's, and the premise case still checks each entry lives there and
 * that the set as a whole names a new word.
 */
import { REPO_ROOT, walkFiles } from "./corpus.js";
import { join, relative } from "node:path";

export const SHOWCASE_DIR = "examples/showcase";

export const SHOWCASE_PLANS: readonly string[] = walkFiles(join(REPO_ROOT, SHOWCASE_DIR))
  .map((p) => relative(REPO_ROOT, p).split("\\").join("/"))
  .sort();
