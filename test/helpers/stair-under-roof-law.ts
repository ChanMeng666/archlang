/**
 * The rows and the digest body of the byte law of a stair under the roof of a storey below
 * (`test/stair-under-roof-byte-identity.test.ts`), importable without vitest, so its baseline is measured
 * against an older `src/` by this very list and this very body.
 *
 * The rows: every top-level example (read against `examples/` for its imports), and the five plans of the
 * carried roof's law whose upper storey stands under a lower storey's roof or writes its own
 * (`test/tables/roof-storeys-plans.ts`), none with a stair on it.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { World } from "../../src/world.js";
import { allStoreysDiagnosticsPayload, type CompilerApi } from "./byte-identity-payload.js";
import { sha256 } from "./byte-identity-digest.js";
import { examples, REPO_ROOT } from "./corpus.js";
import type { LawRow } from "./law-digest.js";
import { GABLE_ATTIC, LOW_ATTIC, SECTION_ATTIC, TWO_OWN_ROOFS, WING_ATTIC } from "../tables/roof-storeys-plans.js";

export function stairUnderRoofLawRows(): LawRow[] {
  return [
    ...examples().map((name) => ({
      name,
      src: readFileSync(join(REPO_ROOT, name), "utf8"),
      dir: join(REPO_ROOT, "examples"),
    })),
    { name: "inline:gable-attic", src: GABLE_ATTIC },
    { name: "inline:wing-attic", src: WING_ATTIC },
    { name: "inline:section-attic", src: SECTION_ATTIC },
    { name: "inline:low-attic", src: LOW_ATTIC },
    { name: "inline:two-own-roofs", src: TWO_OWN_ROOFS },
  ];
}

/** Every storey's SVG, `describe()`, `lint()` and `compile().diagnostics`, then `describe --facts stairs`. */
export function stairUnderRoofDigest(api: CompilerApi, src: string, world: World | undefined): string {
  const opts = world ? { world } : {};
  return sha256(
    [
      allStoreysDiagnosticsPayload(api, src, opts),
      JSON.stringify(api.describe(src, { ...opts, facts: ["stairs"] })),
    ].join(" "),
  );
}
