/**
 * What writes a share link: the `#z=` encoder, the short-link request and the hash's mode flags. The
 * reading side is `share.ts`, which the embed page loads; it never loads this file (card RM9.598).
 *
 * `CompressionStream` output is the browser's own, and `test/share-codec.test.ts` pins it to the scheme.
 */
import { isShareId, PLAYGROUND_EDIT_FLAG, toBase64Url } from "archlang/share";
import { LINK_INFLATE_CAP_BYTES, VIEW3D_FLAG } from "./share.js";

/** bytes → base64url (UTF-8-safe; no `escape`/`unescape`), the core's encoder under this module's name. */
export const bytesToB64url: (bytes: Uint8Array) => string = toBase64Url;

async function pipeStream(stream: CompressionStream, bytes: Uint8Array): Promise<Uint8Array> {
  const w = stream.writable.getWriter();
  w.write(bytes as BufferSource);
  w.close();
  return new Uint8Array(await new Response(stream.readable).arrayBuffer());
}

/** A full link must fit the reader before compression. Each UTF-16 unit costs 1–3 UTF-8 bytes,
 *  so only sources near the limit need a byte count before encoding. */
export function fitsFullLink(src: string): boolean {
  return (
    src.length <= LINK_INFLATE_CAP_BYTES &&
    (src.length * 3 <= LINK_INFLATE_CAP_BYTES || new TextEncoder().encode(src).byteLength <= LINK_INFLATE_CAP_BYTES)
  );
}

/** Encode `src` to a hash fragment (`#z=…`, or `#src=…` on ancient browsers). */
export async function encodeSrc(src: string): Promise<string> {
  const utf8 = new TextEncoder().encode(src);
  try {
    if (typeof CompressionStream !== "undefined") {
      const bytes = await pipeStream(new CompressionStream("deflate-raw"), utf8);
      return `#z=${bytesToB64url(bytes)}`;
    }
  } catch {
    /* fall through to the uncompressed form */
  }
  return `#src=${bytesToB64url(utf8)}`;
}

// ---- short links (ADR 0034; the reading side and what one is: share.ts) ----

/** How long a short-link request may take before the full link is used instead. */
export const SHORT_LINK_TIMEOUT_MS = 5000;

/**
 * Ask this site's server for a short link to the plan in `hash` (a `#z=` fragment). Resolves to
 * the `/s/<id>` URL, or null on any failure (no `#z=`, offline, refused, slow, a host with no
 * server such as `vite preview`) so the caller falls back to the full link. `contribute`: the
 * plan is sent to improve ArchLang (ruling RM-D87), so the body is `{ z, contribute: true }` and the
 * server marks the link it stores as a contribution itself.
 */
export async function createShortLink(
  hash: string,
  origin: string = location.origin,
  timeoutMs: number = SHORT_LINK_TIMEOUT_MS,
  contribute = false,
): Promise<string | null> {
  const z = hash.match(/^#z=([A-Za-z0-9_-]+)$/);
  if (!z) return null;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    const res = await fetch(`${origin}/api/share`, {
      method: "POST",
      headers: { "content-type": "text/plain;charset=utf-8" },
      body: contribute ? JSON.stringify({ z: z[1], contribute: true }) : z[1],
      signal: abort.signal,
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { id?: unknown };
    return typeof body.id === "string" && isShareId(body.id) ? `${origin}/s/${body.id}` : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ---- the mode flag ------------------------------------------------------------------
//
// The playground opens in VIEW mode (the drawing fills the page). `edit` in the hash opens it
// in EDIT mode (the editor beside the drawing): `#z=<token>&edit`, or `#edit` alone on a
// hash-less visit. It is a bare `&`-joined param, like embed.html's `editable=1`, so the token
// readers above (`[#&]z=([^&]*)`) read the plan out of `#z=<token>&edit` unchanged. `arch link`
// and the docs' "Open in playground" mint it; a link copied from the playground never carries
// it, so a plan someone shares with you opens in view mode.
//
// `3d` (public-surfaces card X5) opens the 3D preview in place of the drawing: `#z=<token>&3d`,
// or `#3d` alone (the plan a hash-less visit opens, in 3D). The hash carries it while the 3D
// preview is on screen, and, unlike `edit`, a copied full link keeps it, so a visitor can share
// the 3D view they are looking at. Both flags go after every other param, `3d` before `edit`,
// whichever was set last.

/** The hash param that opens edit mode (the core's `PLAYGROUND_EDIT_FLAG`, the one `arch link` mints). */
export const EDIT_FLAG = PLAYGROUND_EDIT_FLAG;

const paramsOf = (hash: string): string[] => hash.replace(/^#/, "").split("&");

/** Whether `hash` asks for edit mode (`#edit`, or `&edit` among other params). */
export function hasEditFlag(hash: string): boolean {
  return paramsOf(hash).some((p) => p === EDIT_FLAG);
}

/** Whether `hash` asks for the 3D preview (`#3d`, or `&3d` among other params). */
export function has3dFlag(hash: string): boolean {
  return paramsOf(hash).some((p) => p === VIEW3D_FLAG);
}

/** `hash` with each flag as given: every other param in order, then `3d`, then `edit`. */
function withFlags(hash: string, view3d: boolean, edit: boolean): string {
  const params = paramsOf(hash).filter((p) => p !== "" && p !== EDIT_FLAG && p !== VIEW3D_FLAG);
  if (view3d) params.push(VIEW3D_FLAG);
  if (edit) params.push(EDIT_FLAG);
  return params.length > 0 ? `#${params.join("&")}` : "";
}

/**
 * `hash` with the edit flag set (`on`) or removed, every other param kept in order. The flag
 * goes last, so `#z=<token>` becomes `#z=<token>&edit`. "" when nothing is left.
 */
export function setEditFlag(hash: string, on: boolean): string {
  return withFlags(hash, has3dFlag(hash), on);
}

/**
 * `hash` with the 3D flag set (`on`) or removed, every other param kept in order. It goes after
 * the plan's token and before `edit`: `#z=<token>&edit` becomes `#z=<token>&3d&edit`.
 */
export function set3dFlag(hash: string, on: boolean): string {
  return withFlags(hash, on, hasEditFlag(hash));
}

/** A flag's value, or a function read when the hash is written. */
type Flag = boolean | (() => boolean);
const read = (f: Flag): boolean => (typeof f === "function" ? f() : f);

/** Rewrite the browser's URL hash to carry `src` (replaceState — one entry, no
 *  history spam on every keystroke). `edit` keeps the edit-mode flag after the token and
 *  `view3d` the 3D flag; without them the hash is exactly `encodeSrc(src)`, as it always was.
 *  Given as functions, the flags are read after the (async) compression, at the write: a mode
 *  or view switched meanwhile has already written its flag, and this must not put back the old.
 *  `level` is the storey on screen, read then too (RM9.352): a reload stays on it. */
export async function updateHash(
  src: string,
  edit: Flag = false,
  view3d: Flag = false,
  level: () => number | null | undefined = () => null,
): Promise<void> {
  const token = await encodeSrc(src);
  const n = level();
  const hash = withFlags(typeof n === "number" ? `${token}&level=${n}` : token, read(view3d), read(edit));
  // NB: in main.js `history` is shadowed by CodeMirror's import, so callers reach
  // the global via `window.history`; here we do the same for safety.
  window.history.replaceState(null, "", hash);
}

/** `href` as a link to share: the plan token and the 3D flag kept, the edit-mode flag dropped. */
export function shareableHref(href: string = location.href): string {
  const at = href.indexOf("#");
  return at < 0 ? href : href.slice(0, at) + setEditFlag(href.slice(at), false);
}
