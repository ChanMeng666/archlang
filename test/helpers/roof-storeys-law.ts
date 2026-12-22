/**
 * The rows and the two digest bodies of the carried roof's byte law
 * (`test/roof-storeys-byte-identity.test.ts`), importable without vitest, so its baseline is measured
 * against an older `src/` by this very list and these very bodies.
 *
 * The rows: every `.arch` file of the corpus (`./corpus.ts`), the roof-lining and attic plans written
 * inline (`./headroom-law.ts`), the four plans whose attic stands under a lower storey's roof and the plan
 * whose two storeys each write their own roof (`test/tables/roof-storeys-plans.ts`).
 *
 * `test/headroom-ridge-byte-identity.test.ts` reads the clear-height body too, and the one without an attic's
 * ridge strokes, measured against the older `src/` the same way.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { SceneNode } from "../../src/scene.js";
import type { World } from "../../src/world.js";
import { allStoreysDigestWithDiagnostics, sha256 } from "./byte-identity-digest.js";
import type { CompilerApi } from "./byte-identity-payload.js";
import { corpusFiles, REPO_ROOT } from "./corpus.js";
import { headroomLawRows } from "./headroom-law.js";
import type { LawRow } from "./law-digest.js";
import { GABLE_ATTIC, LOW_ATTIC, SECTION_ATTIC, TWO_OWN_ROOFS, WING_ATTIC } from "../tables/roof-storeys-plans.js";

export function roofStoreysLawRows(): LawRow[] {
  const files = corpusFiles().map((name) => ({
    name,
    src: readFileSync(join(REPO_ROOT, name), "utf8"),
    dir: dirname(join(REPO_ROOT, name)),
  }));
  return [
    ...files,
    ...headroomLawRows(REPO_ROOT).filter((r) => r.name.startsWith("inline:")),
    { name: "inline:gable-attic", src: GABLE_ATTIC },
    { name: "inline:wing-attic", src: WING_ATTIC },
    { name: "inline:section-attic", src: SECTION_ATTIC },
    { name: "inline:low-attic", src: LOW_ATTIC },
    { name: "inline:two-own-roofs", src: TWO_OWN_ROOFS },
  ];
}

/** The default surface: every storey's SVG, `describe()`, `lint()` and `compile().diagnostics`. */
export const defaultDigest = (api: CompilerApi, src: string, world: World | undefined): string =>
  allStoreysDigestWithDiagnostics(api, src, world ? { world } : {});

/** A stroke of a roof's ridge as the `headroom` overlay draws it. */
export const isRidge = (n: SceneNode): boolean => n.overlay === true && n.layerName === "A-ROOF" && n.prim.t === "line";

/**
 * {@link clearHeightDigest}'s surfaces, each page as its scene, with the ridge strokes taken off the page of
 * `level`: so it is the same before and after a change that only draws a ridge there.
 */
export function withoutRidgesDigest(api: CompilerApi, src: string, level: number): string {
  const on = api.compile(src, { noCache: true, overlays: ["headroom", "woflv"] });
  return sha256(
    JSON.stringify([
      api.describe(src, { facts: ["headroom", "woflv"] }),
      on.pages!.map((p) =>
        p.level === level ? { ...p.scene, nodes: p.scene.nodes.filter((n) => !isRidge(n)) } : p.scene,
      ),
      on.diagnostics,
    ]),
  );
}

/** The opt-in surfaces that read a roof: the two clear-height facts, and the two overlays as drawn. */
export function clearHeightDigest(api: CompilerApi, src: string, world: World | undefined): string {
  const w = world ? { world } : {};
  const on = api.compile(src, { ...w, noCache: true, overlays: ["headroom", "woflv"] });
  return sha256(
    JSON.stringify([
      api.describe(src, { ...w, facts: ["headroom", "woflv"] }),
      on.pages ? on.pages.map((p) => p.svg) : on.svg,
      on.diagnostics,
    ]),
  );
}
