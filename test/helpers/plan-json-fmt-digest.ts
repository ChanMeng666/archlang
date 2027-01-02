/**
 * The digest of the two texts the whole-surface laws do not read: a plan's Plan JSON and its `arch fmt`. Importable
 * without vitest, so that a baseline is taken by this very body on the tree before a change
 * (`test/helpers/byte-identity-digest.ts` says why).
 */

import type { World } from "../../src/world.js";
import { sha256 } from "./byte-identity-digest.js";

export interface PlanJsonFmtApi {
  planToJson(src: string, opts?: { world?: World }): { diagnostics: unknown };
  format(src: string): string;
}

/** The diagnostics are left out: the whole-surface digest holds them, and a reworded one is not the document's. */
export function planJsonFmtDigest(api: PlanJsonFmtApi, src: string, world?: World): string {
  const { diagnostics: _, ...document } = api.planToJson(src, world ? { world } : {});
  return sha256(JSON.stringify([document, api.format(src)]));
}
