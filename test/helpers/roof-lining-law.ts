/**
 * The rows and the digest body of the roof-lining byte law (`test/roof-lining-byte-identity.test.ts`),
 * importable without vitest, so its baseline was measured against an older `src/` by this very list
 * and body: every top-level example (an importing one with its folder as the world), then
 * {@link ROOF_LINING_INLINE_ROWS}.
 *
 * The planes reach no SVG, `describe()` or `lint()` byte, so the payload adds what the clause changes:
 * every storey's `resolvePlan` roofs, `RRoof.surfaces` and all, after the whole-surface payload.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { resolvePlan } from "../../src/index.js";
import type { World } from "../../src/world.js";
import { sha256 } from "./byte-identity-digest.js";
import { allStoreysDiagnosticsPayload, type CompilerApi } from "./byte-identity-payload.js";
import type { LawRow } from "./law-digest.js";
import { ROOF_LINING_INLINE_ROWS } from "../tables/roof-lining-plans.js";

/** The compiler surface the law reads, handed in so an older tree can be measured. */
export interface LiningApi extends CompilerApi {
  resolvePlan: typeof resolvePlan;
}

export function roofLiningLawRows(root: string): LawRow[] {
  const dir = join(root, "examples");
  const examples = readdirSync(dir)
    .filter((f) => f.endsWith(".arch"))
    .sort()
    .map((f) => ({ name: `examples/${f}`, src: readFileSync(join(dir, f), "utf8"), dir }));
  const inline = ROOF_LINING_INLINE_ROWS.map((r) => (r.dir ? { ...r, dir: join(root, r.dir) } : r));
  return [...examples, ...inline];
}

/** SHA-256 over the whole-surface payload, then every storey's resolved roofs (their planes included). */
export function liningDigest(api: LiningApi, src: string, world: World | undefined): string {
  const opts = world ? { world } : {};
  const r = api.resolvePlan(src, opts);
  const levels = r.levels.length > 0 ? r.levels.map((l) => l.ir.elements) : r.ir ? [r.ir.elements] : [];
  const roofs = levels.map((els) => els.filter((e) => e.kind === "roof"));
  return sha256([allStoreysDiagnosticsPayload(api, src, opts), JSON.stringify(roofs)].join(" "));
}
