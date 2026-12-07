/**
 * The playground permalinks of the generated doors surfaces (the root README's plan and 3D cells),
 * re-minted from the examples they open (card SR7.1d). `npm run gen:doors` runs
 * {@link refreshPermalinks} over every surface after it writes the doors block, so a change to a
 * linked example is one generator run, never a hand edit of a generated file.
 *
 * A `#z=` hash is a compressed copy of a plan's source, so once the example moves the stale hash no
 * longer says exactly which example it was. Each link is therefore told by what it sits round, read
 * with the code the guards use: a plan picture (`planPictures`, the SR4c cell guard), a 3D poster
 * ({@link posterCells}, as `test/readme-3d.test.ts` reads it), else the example its hash still
 * decodes to byte for byte (as `test/readme-permalink.test.ts` matches it), else, for a stale text
 * link, the example its old source plainly comes from ({@link nearestExample}: the one that shares at
 * least half of its lines while no other shares more than a quarter). Every link with that same hash
 * opens the same plan (the README's "Try it in 3D" link carries the riverside cell's hash). A link
 * shown as code (fenced, indented or inline code, also in a blockquote or list item: `codeMask`) is
 * neither read nor changed (card SR7.1g).
 *
 * Each hash told as plan P is then one of three things:
 * - it decodes byte for byte to P's current source: kept as written, so the output does not depend on
 *   which zlib minted the link;
 * - it decodes to no current example (P moved, or it does not decode at all): stale, re-minted from
 *   P's source with the one Node encoder (`encodePlanHash`, `src/cli/share-codec.mjs`, the one
 *   `scripts/gen-permalink.mjs` prints);
 * - it decodes to a DIFFERENT current example Q: an error ("opens another plan than P", the cell
 *   guard's wording), never re-minted, since a stale link and a wrong one must not look alike.
 * A link none of the readers names, a hash two of them name differently, or a stale hash a cell claims
 * as P while a text link (a link outside every cell's `<a>` tag or Markdown target) shares it and its
 * old source plainly comes from another example Q (the cell was given Q's link; re-minting it as P
 * would re-point the text link) is an error too, never a guess. Only hash bytes ever change.
 *
 * The nearest-example reading is a judgement of the lines, not a record: an edit that rewrites more
 * than three quarters of a plan's lines, where another example shares at least half of the old
 * source, would still point its stale text link at that other example, and so would deleting the
 * plan (once `kit-of-parts` is gone, a stale text link to it is re-minted as `kit-of-parts.inline`).
 * A plan another example shares more than a quarter of the lines of is refused whenever its text link
 * is stale, never guessed: the near twins (`kit-of-parts` and `kit-of-parts.inline`, the nine
 * drafting-sheets variants) and `examples/one-room` (35.7% of its lines are in
 * `examples/courtyard-family`). Such a link is fixed by putting it round its plan's picture.
 */

import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
// @ts-expect-error plain .mjs module without declarations
import { codeMask } from "../docs-site/link-rewrite.mjs";
import { decodePlanHash, encodePlanHash } from "../src/cli/share-codec.mjs";
import { PLAN_HREF, planPictures } from "../test/helpers/readme-plan-cells.js";

/** Every `playground.archlang.uk/#z=<hash>` link; group 1 is the hash (a trailing `&3d` is not part of it). */
export const PERMALINK = /playground\.archlang\.uk\/#z=([A-Za-z0-9_-]+)/g;

/**
 * A README 3D cell: a `#z=…&3d` link round `./docs-site/public/3d/<name>.poster.png`, each attribute in
 * either quote; groups `hash` and `name`.
 */
export const POSTER_CELL =
  /<a href=(["'])https:\/\/playground\.archlang\.uk\/#z=(?<hash>[A-Za-z0-9_-]+)&3d\1><img src=(["'])\.\/docs-site\/public\/3d\/(?<name>[a-z-]+)\.poster\.png\3/g;

/** A 3D poster's `<img>` tag, as `POSTER_CELL` names it. */
const POSTER_IMG = /\ssrc=(["'])\.\/docs-site\/public\/3d\/[a-z-]+\.poster\.png\1/;

/**
 * The docs' one code reader (`docs-site/link-rewrite.mjs`), typed: the text with its code blanked in
 * place, so every other byte keeps its index.
 */
const maskCode = codeMask as (markdown: string) => string;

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
  return [...text.matchAll(POSTER_CELL)].map((m) => ({
    hash: m.groups!.hash!,
    name: m.groups!.name!,
    path: posterPlan(m.groups!.name!, examples),
  }));
}

/**
 * Where `text` holds a cell's link, as `[start, end)` ranges: the `<a …>` tag of a link round a plan
 * picture or a 3D poster (however many pictures it holds), and the `](…)` target of a Markdown
 * picture link (`[![alt](src)](href)`). A permalink outside every range is a text link.
 */
function cellLinkRanges(text: string): [number, number][] {
  const out: [number, number][] = [];
  let anchor: [number, number] | null = null;
  let pictured = false;
  const close = (): void => {
    if (anchor !== null && pictured) out.push(anchor);
    anchor = null;
    pictured = false;
  };
  for (const m of text.matchAll(/<a\b[^>]*>|<\/a\s*>|<img\b[^>]*>/gi)) {
    const tag = m[0];
    if (/^<\//.test(tag)) close();
    else if (/^<a\b/i.test(tag)) {
      close();
      anchor = [m.index, m.index + tag.length];
    } else if (planPictures(tag).length > 0 || POSTER_IMG.test(tag)) pictured = true;
  }
  close();
  for (const m of text.matchAll(/!\[[^\]\n]*\]\(([^)\s]+)[^)\n]*\)/g)) {
    const end = m.index + m[0].length;
    if (planPictures(m[0]).length === 0 || text[m.index - 1] !== "[" || !text.startsWith("](", end)) continue;
    const closeAt = text.indexOf(")", end + 2);
    if (closeAt >= 0) out.push([end + 2, closeAt]);
  }
  return out;
}

/** A source's non-blank lines, trimmed, each with how many times it occurs. */
function lineCounts(source: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const raw of source.split("\n")) {
    const line = raw.trim();
    if (line !== "") out.set(line, (out.get(line) ?? 0) + 1);
  }
  return out;
}

/**
 * The example a stale `#z=` source was plainly minted from, judged by the lines it shares with each
 * current example (counted with repeats): the one that shares at least half of the stale source's
 * non-blank lines, provided no other example shares more than a quarter; null otherwise. An edited
 * plan keeps most of its lines, so its old link still names it; a link of no example names none; and
 * a plan with a near twin (another example sharing most of its lines) is never told from the twin.
 */
export function nearestExample(source: string, examples: ReadonlyMap<string, string>): string | null {
  const old = lineCounts(source);
  const total = [...old.values()].reduce((a, b) => a + b, 0);
  let best: string | null = null;
  let bestShared = -1;
  let runnerUp = 0;
  for (const [path, text] of examples) {
    let shared = 0;
    for (const [line, n] of lineCounts(text)) shared += Math.min(n, old.get(line) ?? 0);
    if (shared > bestShared) {
      runnerUp = Math.max(runnerUp, bestShared);
      best = path;
      bestShared = shared;
    } else runnerUp = Math.max(runnerUp, shared);
  }
  return best !== null && total > 0 && bestShared * 2 >= total && runnerUp * 4 <= total ? best : null;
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
  // Code is blanked in place: a link shown as code is neither read nor re-minted, and every other
  // link keeps its index, so the re-minted ones are spliced back into `text` itself.
  const prose = maskCode(text);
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
  for (const p of planPictures(prose)) {
    const hash = p.href === null ? undefined : PLAN_HREF.exec(p.href)?.[1];
    if (hash !== undefined) claim(hash, p.path, `the picture ${p.src}`);
  }
  for (const c of posterCells(prose, examples)) claim(c.hash, c.path, `the poster ${c.name}.poster.png`);
  const cellRanges = cellLinkRanges(prose);
  const links = [...prose.matchAll(PERMALINK)].map((m) => ({ at: m.index, link: m[0], hash: m[1]! }));
  // A link outside every cell's link (or one a cell holds but no reader claimed) is a text link, which
  // shows no plan: the plan it opens is the example it decodes to, or, once that example has moved,
  // the example its old source plainly comes from (`nearestExample`).
  const textHashes = new Set(
    links
      .filter(({ at, hash }) => !plan.has(hash) || !cellRanges.some(([from, to]) => at >= from && at < to))
      .map(({ hash }) => hash),
  );
  for (const hash of textHashes) {
    const source = decoded(hash);
    if ([...examples].some(([, s]) => s === source)) {
      // Current: a cell that claims it as another plan is refused below.
      if (!plan.has(hash)) claim(hash, [...examples].find(([, s]) => s === source)![0], "its decoded source");
      continue;
    }
    const near = source === null ? null : nearestExample(source, examples);
    const had = plan.get(hash);
    if (had !== undefined) {
      // Re-minting it as the cell's plan re-mints the text link too (the README's "Try it in 3D" link
      // and its cell): refused when the text link's old source plainly comes from another plan (the
      // cell was given that plan's link).
      if (near !== null && near !== had.path)
        throw new Error(
          `${had.by} and a text link share a stale #z= link (${hash.slice(0, 12)}…) whose old source comes ` +
            `from ${near}, not ${had.path}; each link must open the plan it shows, so put the right link round the picture`,
        );
      continue;
    }
    if (near === null)
      throw new Error(
        `a #z= link (${hash.slice(0, 12)}…) sits round no plan picture or 3D poster, decodes to no example, and ` +
          "its old source comes plainly from no one example (one sharing at least half its lines, no other " +
          "more than a quarter), so the generator cannot tell which plan it opens: put it round the picture " +
          "of its plan, or give it the hash of a link that is",
      );
    claim(hash, near, `a text link whose old plan comes from ${near}`);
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
  let out = "";
  let from = 0;
  for (const { at, link, hash } of links) {
    const path = plan.get(hash)!.path;
    const source = examples.get(path);
    if (source === undefined) throw new Error(`a #z= link opens ${path}, which is not an example on disk`);
    const fresh = decoded(hash) === source ? link : `${link.slice(0, -hash.length)}${encodePlanHash(source)}`;
    out += text.slice(from, at) + fresh;
    from = at + link.length;
  }
  return out + text.slice(from);
}
