/**
 * Only the embed page fetches a stored `#s=` plan. Keep that request off the main page's
 * startup path. A visit to `/s/<id>` on the main page already lands on the full `#z=` form.
 */
import { isShareId } from "archlang/share";
import { type HashRead, readHash } from "./share.js";

/**
 * The embed's one-line variant. An embed is a stranger's `<iframe>`, typically 720
 * px wide and sometimes far less, and the full sentence does not fit one line there.
 *
 * It is SHORTENED rather than TRUNCATED, and that distinction is the whole reason
 * this constant exists: the first attempt clipped the long sentence with
 * `text-overflow: ellipsis`, which at 720 px cut it at "not by ArchLan…" and at 380
 * px left only "This plan was compiled from a shared link. Its text…" — an ellipsis
 * eating exactly the clause the notice is FOR. Both claims survive here, and the
 * strip wraps rather than clips when even this does not fit.
 */
export const SHARED_PLAN_NOTICE_SHORT =
  "Shared link — this plan's labels were written by whoever shared it, not by ArchLang.";

/** The short-link id in a hash (`#s=<id>`, also after other `&`-joined params), or null. */
export function shareIdFromHash(hash: string): string | null {
  const m = hash.match(/[#&]s=([^&]*)/);
  return m && isShareId(m[1]!) ? m[1]! : null;
}

/**
 * The plan source a hash carries: `#z=`/`#src=` read in place, or `#s=<id>` fetched from this
 * site's server (`GET /api/share/<id>`). Null when there is none or it cannot be read.
 */
export async function sharedSource(
  hash: string = location.hash,
  origin: string = location.origin,
): Promise<string | null> {
  const r = await readShared(hash, origin);
  return r && "src" in r ? r.src : null;
}

/** Like {@link sharedSource}, but tells "too large" (inline or fetched) apart from "no plan". */
export async function readShared(hash: string = location.hash, origin: string = location.origin): Promise<HashRead> {
  const inline = await readHash(hash);
  if (inline !== null) return inline;
  const id = shareIdFromHash(hash);
  if (!id) return null;
  try {
    const res = await fetch(`${origin}/api/share/${id}`);
    if (!res.ok) return null;
    const { z } = (await res.json()) as { z?: unknown };
    return typeof z === "string" && /^[A-Za-z0-9_-]+$/.test(z) ? readHash(`#z=${z}`) : null;
  } catch {
    return null;
  }
}
