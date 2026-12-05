// @ts-check
/**
 * The fingerprint by which the playground knows a built-in plan it has not loaded (card SR4c,
 * finding M1): the SHA-256, in hex, of a plan's source with its line ends made `\n` (the editor's,
 * and what `exampleNameFor` compares on). A showcase plan's source is a chunk of its own
 * (examples.ts `LAZY_SOURCES`), so a `#z=` link to one, or a draft of one, could not be told from a
 * stranger's text until that chunk had loaded: it opened as "Shared plan" with the third-party
 * notice. `scripts/gen-static.mjs` writes each showcase plan's fingerprint into the page
 * (`#planData`, from `example-rows.mjs` `showcaseDigests`), and main.ts compares a link's
 * fingerprint with them, loading nothing.
 *
 * Plain JavaScript with no import, so the root's unit tests read it as the page does.
 */

/** A source as the editor holds it: every line end `\n`. */
export const lfSource = (/** @type {string} */ src) => src.replace(/\r\n?/g, "\n");

/**
 * The fingerprint of `src`: SHA-256 (Web Crypto) of its UTF-8 with `\n` line ends, in lower-case
 * hex. Rejects where Web Crypto is missing (an insecure origin); the caller then knows no plan by it.
 *
 * @param {string} src
 * @returns {Promise<string>}
 */
export async function sourceDigest(src) {
  const bytes = new TextEncoder().encode(lfSource(src));
  const hash = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", bytes));
  let hex = "";
  for (const b of hash) hex += b.toString(16).padStart(2, "0");
  return hex;
}

/**
 * The built-in plan whose fingerprint is `digest`, by its `examples/` basename, if any.
 *
 * @param {string} digest
 * @param {Readonly<Record<string, string>> | undefined} digests basename → fingerprint
 * @returns {string | undefined}
 */
export function builtInNameFor(digest, digests) {
  if (!digests) return undefined;
  return Object.keys(digests).find((name) => digests[name] === digest);
}
