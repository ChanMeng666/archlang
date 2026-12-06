/**
 * The playground permalinks of the generated doors surfaces (the root README's plan and 3D cells),
 * re-minted from the examples they open (card SR7.1d). `npm run gen:doors` runs
 * {@link refreshPermalinks} over every surface after it writes the doors block, so a change to a
 * linked example is one generator run, never a hand edit of a generated file.
 *
 * A `#z=` hash is a compressed copy of a plan's source, so once the example moves the stale hash no
 * longer says which example it was. Each link is therefore told by what it sits round, read with the
 * code the guards use: a plan picture (`planPictures`, the SR4c cell guard), a 3D poster
 * ({@link posterCells}, as `test/readme-3d.test.ts` reads it), else the example its hash still
 * decodes to byte for byte (as `test/readme-permalink.test.ts` matches it). Every link with that same
 * hash opens the same plan (the README's "Try it in 3D" link carries the riverside cell's hash).
 *
 * Each hash told as plan P is then one of three things:
 * - it decodes byte for byte to P's current source: kept as written, so the output does not depend on
 *   which zlib minted the link;
 * - it decodes to no current example (P moved, or it does not decode at all): stale, re-minted from
 *   P's source with the one Node encoder (`encodePlanHash`, `src/cli/share-codec.mjs`, the one
 *   `scripts/gen-permalink.mjs` prints);
 * - it decodes to a DIFFERENT current example Q: an error ("opens another plan than P", the cell
 *   guard's wording), never re-minted, since a stale link and a wrong one must not look alike.
 * A link none of the readers names, or a hash two of them name differently, is an error too, never a
 * guess. Only hash bytes ever change.
 */

import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { decodePlanHash, encodePlanHash } from "../src/cli/share-codec.mjs";
import { PLAN_HREF, planPictures } from "../test/helpers/readme-plan-cells.js";

/** Every `playground.archlang.uk/#z=<hash>` link; group 1 is the hash (a trailing `&3d` is not part of it). */
export const PERMALINK = /playground\.archlang\.uk\/#z=([A-Za-z0-9_-]+)/g;

/** A README 3D cell: a `#z=…&3d` link round `./docs-site/public/3d/<name>.poster.png`; groups: hash, name. */
export const POSTER_CELL =
  /<a href="https:\/\/playground\.archlang\.uk\/#z=([A-Za-z0-9_-]+)&3d"><img src="\.\/docs-site\/public\/3d\/([a-z-]+)\.poster\.png"/g;

/** `text` with CRLF read as LF: a permalink carries LF source whatever the checkout's line endings. */
export const lf = (s: string): string => s.replace(/\r\n/g, "\n");

/** The folders whose plans a permalink may open: the top-level examples and the showcase set (SR-D2). */
const EXAMPLE_DIRS = ["examples", "examples/showcase"] as const;

/**
 * Every plan a permalink may open, keyed by its path without `.arch` (`examples/studio`,
 * `examples/showcase/riverside-house`, the form `planPictures` gives), valued by its LF source.
 */
export function linkableExamples(root = "."): Map<string, string> {
  const out = new Map<string, string>();
  for (const dir of EXAMPLE_DIRS)
    for (const f of readdirSync(resolve(root, dir))
      .filter((n) => n.endsWith(".arch"))
      .sort())
      out.set(`${dir}/${f.slice(0, -".arch".length)}`, lf(readFileSync(resolve(root, dir, f), "utf8")));
  return out;
}

/** The plan a poster is named for: the showcase plan of that name, else the top-level example. */
export const posterPlan = (name: string, examples: ReadonlyMap<string, string>): string =>
  examples.has(`examples/showcase/${name}`) ? `examples/showcase/${name}` : `examples/${name}`;

/** Every 3D cell of `text`: its link's hash and the plan its poster is named for. */
export function posterCells(
  text: string,
  examples: ReadonlyMap<string, string>,
): { hash: string; name: string; path: string }[] {
  return [...text.matchAll(POSTER_CELL)].map(([, hash, name]) => ({
    hash: hash!,
    name: name!,
    path: posterPlan(name!, examples),
  }));
}

/** The source a hash carries, or null when it does not decode. */
function decoded(hash: string): string | null {
  try {
    return lf(decodePlanHash(hash));
  } catch {
    return null;
  }
}

/**
 * `text` with every stale `#z=` hash re-minted from the plan its link opens; byte-identical when none
 * is stale. Throws when a link cannot be told, a hash is told two ways, or a link told as one plan
 * still decodes to another example (see the module comment).
 */
export function refreshPermalinks(text: string, examples: ReadonlyMap<string, string>): string {
  const plan = new Map<string, { path: string; by: string }>();
  const claim = (hash: string, path: string, by: string): void => {
    const had = plan.get(hash);
    if (had !== undefined && had.path !== path)
      throw new Error(
        `one #z= hash (${hash.slice(0, 12)}…) is linked as ${had.path} (${had.by}) and as ${path} (${by}); ` +
          "each link must open the plan it shows",
      );
    plan.set(hash, { path, by });
  };
  for (const p of planPictures(text)) {
    const hash = p.href === null ? undefined : PLAN_HREF.exec(p.href)?.[1];
    if (hash !== undefined) claim(hash, p.path, `the picture ${p.src}`);
  }
  for (const c of posterCells(text, examples)) claim(c.hash, c.path, `the poster ${c.name}.poster.png`);
  for (const [, hash] of text.matchAll(PERMALINK)) {
    if (plan.has(hash!)) continue;
    const source = decoded(hash!);
    const match = [...examples].find(([, s]) => s === source)?.[0];
    if (match === undefined)
      throw new Error(
        `a #z= link (${hash!.slice(0, 12)}…) sits round no plan picture or 3D poster and decodes to no example, ` +
          "so the generator cannot tell which plan it opens: put it round the picture of its plan, " +
          "or give it the hash of a link that is",
      );
    claim(hash!, match, "its decoded source");
  }
  // A link told as plan P whose hash still decodes to ANOTHER current example Q is a wrong link (a
  // cell pasted from its neighbour), not a stale one: re-minting it would silently re-point it.
  for (const [hash, { path, by }] of plan) {
    const source = decoded(hash);
    if (source === null || source === examples.get(path)) continue;
    const other = [...examples].find(([, s]) => s === source)?.[0];
    if (other !== undefined)
      throw new Error(
        `${by} opens another plan than ${path}: its link (${hash.slice(0, 12)}…) decodes to ${other}; ` +
          "each link must open the plan it shows, so put the right link round it",
      );
  }
  return text.replace(PERMALINK, (link: string, hash: string) => {
    const path = plan.get(hash)!.path;
    const source = examples.get(path);
    if (source === undefined) throw new Error(`a #z= link opens ${path}, which is not an example on disk`);
    return decoded(hash) === source ? link : `${link.slice(0, -hash.length)}${encodePlanHash(source)}`;
  });
}
