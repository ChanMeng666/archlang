/**
 * URL-hash share codec — the single source of truth for round-tripping a plan's
 * source through the address bar with no backend. Shared by the main playground
 * (`main.js`) and the chrome-less embed page (`embed.js`) so a `#z=` link works
 * identically on both.
 *
 * Scheme: `#z=<base64url(deflate-raw(utf8))>` — compressed so larger plans fit the
 * address bar. The legacy raw `#src=<base64url(utf8)>` form is still *read* so
 * previously-shared links keep working. Both forms also read standard base64 and optional padding.
 *
 * The DECODE side (base64url, the bounded inflater, the id shape, the edit flag) is the core's
 * `archlang/share` subpath, which the short-link Worker and the hosted MCP Worker read too. The
 * ENCODER is `share-write.ts`, beside the short links and the mode flags: the embed page only reads a
 * link, so what writes one stays off its download (card RM9.598, `embedPathBudget`).
 */
import { fromBase64Url, inflateCapped, SHARE_INFLATE_CAP_BYTES } from "archlang/share";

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
  const token = z ?? hash.match(/[#&]src=([^&]*)/);
  if (!token || (z && !z[1])) return null;
  try {
    const bytes = b64urlToBytes(token[1]!);
    // Only #z= is compressed. The legacy #src= already holds the UTF-8 bytes.
    const raw = z ? await inflateCapped(bytes, LINK_INFLATE_CAP_BYTES) : bytes;
    if (typeof raw === "string") return raw === "source_too_large" ? { refused: "too_large" } : null;
    return { src: new TextDecoder("utf-8", { ignoreBOM: true }).decode(raw) };
  } catch {
    return null;
  }
}

/** A failed inline link deserves a warning. Mode flags or a plain visit carry no plan. */
export function unreadableLink(hash: string): string | null {
  return /[#&](?:z|src)=/.test(hash) ? "This link could not be read." : null;
}

/** Decode the plan source from `hash` (`#z=…` compressed, or legacy `#src=…`).
 *  Returns null when neither token is present, decoding fails or the link is too large. */
export async function srcFromHash(hash: string = location.hash): Promise<string | null> {
  const r = await readHash(hash);
  return r && "src" in r ? r.src : null;
}

/** The hash param that opens the 3D preview. */
export const VIEW3D_FLAG = "3d";
