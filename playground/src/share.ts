/**
 * URL-hash share codec — the single source of truth for round-tripping a plan's
 * source through the address bar with no backend. Shared by the main playground
 * (`main.js`) and the chrome-less embed page (`embed.js`) so a `#z=` link works
 * identically on both.
 *
 * Scheme: `#z=<base64url(deflate-raw(utf8))>` — compressed so larger plans fit the
 * address bar. The legacy raw `#src=<base64url(utf8)>` form is still *read* so
 * previously-shared links keep working forever.
 *
 * The DECODE side (base64url, the bounded inflater, the id shape, the edit flag) is the core's
 * `archlang/share` subpath, which the short-link Worker and the hosted MCP Worker read too. The
 * ENCODER is `share-write.ts`, beside the short links and the mode flags: the embed page only reads a
 * link, so what writes one stays off its download (card RM9.598, `embedPathBudget`).
 */
import { fromBase64Url, inflateCapped, isShareId, SHARE_INFLATE_CAP_BYTES } from "archlang/share";

/** base64url → bytes, the core's decoder under this module's name; its pair is `bytesToB64url` (share-write.ts). */
export const b64urlToBytes: (b64: string) => Uint8Array = fromBase64Url;

/**
 * Equal to the core's `SHARE_INFLATE_CAP_BYTES`: the most UTF-8 bytes a link may inflate to in the
 * browser. A deflate stream expands a
 * thousandfold, so inflation stops here, not at the end of the stream (200 MB of spaces is a
 * 272 KB fragment). Sixty times the largest bundled example; the share Worker holds its own,
 * lower `SOURCE_CAP_BYTES`.
 */
export const LINK_INFLATE_CAP_BYTES = SHARE_INFLATE_CAP_BYTES;

/** What the page says when a link is refused for its size. */
export const LINK_TOO_LARGE_NOTICE = "This link is too large to open";

/** What a hash carries: its source, nothing, or a refusal for size. */
export type HashRead = { src: string } | { refused: "too_large" } | null;

/** Like {@link srcFromHash}, but tells "too large" apart from "no plan here". Never throws. */
export async function readHash(hash: string = location.hash): Promise<HashRead> {
  const z = hash.match(/[#&]z=([^&]*)/);
  if (z) {
    if (typeof DecompressionStream === "undefined") return null;
    try {
      const bytes = z[1]! === "" ? null : b64urlToBytes(z[1]!);
      if (!bytes) return null;
      const raw = await inflateCapped(bytes, LINK_INFLATE_CAP_BYTES);
      if (raw === "source_too_large") return { refused: "too_large" };
      if (typeof raw === "string") return null;
      return { src: new TextDecoder().decode(raw) };
    } catch {
      return null;
    }
  }
  // Legacy `#src=` — base64url of the UTF-8 bytes (back-compat). Not compressed, so the
  // address bar's own length bounds it.
  const m = hash.match(/[#&]src=([^&]*)/);
  if (!m) return null;
  try {
    return { src: new TextDecoder().decode(b64urlToBytes(m[1]!)) };
  } catch {
    return null;
  }
}

/** Decode the plan source from `hash` (`#z=…` compressed, or legacy `#src=…`).
 *  Returns null when neither token is present, decoding fails or the link is too large. */
export async function srcFromHash(hash: string = location.hash): Promise<string | null> {
  const r = await readHash(hash);
  return r && "src" in r ? r.src : null;
}

// ---------------------------------------------------------------------------
// Short links (ADR 0034). A short link NAMES a `#z=` link: the plan is stored on this site's
// server only when the user asks for one, and `/s/<id>` always lands on the full form, which
// keeps working with no server at all.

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

/** The hash param that opens the 3D preview. */
export const VIEW3D_FLAG = "3d";
