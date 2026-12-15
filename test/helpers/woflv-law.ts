/**
 * The rows and the digest body of the WoFlV byte law (`test/woflv-byte-identity.test.ts`), importable
 * without vitest, so its baseline was measured against an older `src/` by this very list and body: the
 * headroom law's rows (`./headroom-law.ts`: every top-level example, the roof-plane fixtures, the
 * roof-lining law's inline plans and the headroom tests' attic plans) and the plans of
 * `test/describe-woflv.test.ts` that those do not already hold.
 *
 * The fact is opt-in, so the payload is every surface WITHOUT it: the whole-surface payload (every storey's
 * SVG, `describe()`, `lint()`, `compile().diagnostics`), then `describe()` with every OTHER opt-in fact.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { World } from "../../src/world.js";
import { sha256 } from "./byte-identity-digest.js";
import { allStoreysDiagnosticsPayload, type CompilerApi } from "./byte-identity-payload.js";
import { headroomLawRows, OTHER_FACTS as BEFORE_HEADROOM } from "./headroom-law.js";
import type { LawRow } from "./law-digest.js";

/** The opt-in facts that existed before `woflv`: the payload asks for all of them. */
export const OTHER_FACTS = [...BEFORE_HEADROOM, "headroom"] as const;

/** The plans of `test/describe-woflv.test.ts` the headroom rows do not hold: one per withheld reason. */
function woflvInlineRows(root: string): LawRow[] {
  const gable = readFileSync(join(root, "test/fixtures/roof-planes/gable-room.arch"), "utf8").replace(/\r\n/g, "\n");
  const withIn = (line: string) => gable.replace("  roof", `${line}\n  roof`);
  return [
    { name: "inline:woflv-no-use", src: gable.replace(' label "Attic" uses bedroom', "") },
    { name: "inline:woflv-storage", src: gable.replace("uses bedroom", "uses bedroom storage") },
    { name: "inline:woflv-terrace", src: gable.replace(' label "Attic" uses bedroom', ' label "Roof terrace"') },
    { name: "inline:woflv-stair", src: withIn("  stair id=s1 at (2000,1000) size 1000x2500 dir up") },
    { name: "inline:woflv-column", src: withIn("  column id=c1 at (2900,1900) size 300x300") },
    { name: "inline:woflv-fireplace", src: withIn("  furniture id=fp fireplace against attic.top offset 2500") },
  ];
}

export function woflvLawRows(root: string): LawRow[] {
  return [...headroomLawRows(root), ...woflvInlineRows(root)];
}

/** SHA-256 over the whole-surface payload, then `describe()` with every other opt-in fact. */
export function woflvLawDigest(api: CompilerApi, src: string, world: World | undefined): string {
  const opts = world ? { world } : {};
  const others = JSON.stringify(api.describe(src, { ...opts, facts: OTHER_FACTS }));
  return sha256([allStoreysDiagnosticsPayload(api, src, opts), others].join(" "));
}
