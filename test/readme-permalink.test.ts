/**
 * Drift guard for the playground permalinks in the hand-written docs.
 *
 * GitHub's markdown sanitizer strips `<iframe>` (it comes back HTML-escaped, exactly like
 * `<script>`), so the playground's Embed snippet cannot produce a live plan in the README —
 * it only works in a blog, a wiki, or the docs site. The closest honest substitute is a link
 * that opens the real playground with the plan already loaded, via the `#z=` share hash.
 *
 * That hash is a compressed COPY of an example's source, which means it can rot silently:
 * edit `examples/attached.arch`, and the README's image would show the new plan while its
 * link still opened the old one — the reader would see two different buildings and have no
 * way to know which is real. This test decodes every `#z=` link in the hand-written docs and
 * asserts it still matches an example on disk AND still compiles clean, so that can't happen.
 *
 * If this fails in README.md: run `npm run gen:doors`, which owns the README's links and re-mints
 * every stale one from the example it opens (`scripts/readme-permalinks.ts`, card SR7.1d); the
 * README is generated, so it is never pasted into by hand. In a hand-written doc: regenerate with
 * `node scripts/gen-permalink.mjs examples/<name>.arch` and paste the new URL into the doc.
 *
 * Decoding goes through the playground's OWN codec (`playground/src/share.ts`) rather than a
 * private reimplementation — a permalink is only correct if the code that reads it in the
 * browser can read it. The base64url half is imported directly; the inflate half falls back
 * to `node:zlib` because `DecompressionStream("deflate-raw")` only exists from Node 21.2 and
 * CI runs the suite on 18/20/22 — where the capability IS present, `srcFromHash` is asserted
 * to agree, so the imported codec is exercised end to end. That last case is `it.skipIf`-gated
 * so it reports as a NAMED SKIP on 18/20 instead of an early `return` that read as a pass.
 */

import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { compile } from "../src/index.js";
import { b64urlToBytes, srcFromHash } from "../playground/src/share.js";
import { planCellProblems, planPictures } from "./helpers/readme-plan-cells.js";
import { encodePlanHash } from "../src/cli/share-codec.mjs";
import { PERMALINK, linkableExamples, refreshPermalinks } from "../scripts/readme-permalinks.js";

/** How to repair a stale permalink: the generator for the README, the minting script elsewhere. */
const REGENERATE =
  "README.md: `npm run gen:doors` (it re-mints the README's links); a hand-written doc: " +
  "`node scripts/gen-permalink.mjs examples/<name>.arch` and paste the URL";

/**
 * Hand-written docs that may carry a permalink. Generated pages are excluded: the docs-site
 * files listed here are the hand-authored ones (the rest of `docs-site/*.md` is written by
 * `sync-docs.mjs` from `docs/*.md`, whose sources are covered by scanning them there).
 *
 * `docs/showcase.md` is deliberately NOT here, and must not be added. Its permalinks carry
 * plans from the separate `archlang-showcase` repository, not copies of `examples/*.arch`,
 * so the "decodes to an example that still exists" case below would fail by construction.
 * A permalink in any doc that DOES quote an example belongs in this list.
 */
const DOCS = [
  "README.md",
  "docs/overview.md",
  "skills/archlang/SKILL.md",
  "llms.txt",
  "docs-site/index.md",
  "docs-site/guide.md",
  "docs-site/agents.md",
  "docs-site/examples.md",
  "docs-site/relational.md",
];

/** Whether this Node can run the playground's own `#z=` decode path. */
const HAS_DEFLATE_RAW = (() => {
  if (typeof DecompressionStream === "undefined") return false;
  try {
    new DecompressionStream("deflate-raw");
    return true;
  } catch {
    return false;
  }
})();

/** Every `playground.archlang.uk/#z=<hash>` link in `text` (the generator's own pattern), with its line. */
function permalinks(file: string, text: string): { file: string; line: number; hash: string }[] {
  const found: { file: string; line: number; hash: string }[] = [];
  text.split("\n").forEach((line, i) => {
    for (const m of line.matchAll(PERMALINK)) found.push({ file, line: i + 1, hash: m[1]! });
  });
  return found;
}

/** The plan source a `#z=` hash carries: base64url (the playground's own) → raw inflate. */
const decode = (hash: string): string => inflateRawSync(Buffer.from(b64urlToBytes(hash))).toString("utf8");

describe("playground permalinks stay in sync with examples/", () => {
  const links = DOCS.flatMap((f) => permalinks(f, readFileSync(f, "utf8")));

  // The top-level examples and, since card SR4 (the README shows the showcase set, ruling SR-D2),
  // the plans of examples/showcase/: the set `gen:doors` re-mints the README's links from.
  const examples = Object.fromEntries(linkableExamples());

  it("has at least one permalink (the README hero — its stand-in for an embed)", () => {
    expect(links.length).toBeGreaterThan(0);
    expect(links.some((l) => l.file === "README.md")).toBe(true);
  });

  it("every permalink decodes to an example (top-level or showcase) that still exists, byte-for-byte", () => {
    for (const { file, line, hash } of links) {
      const source = decode(hash).replace(/\r\n/g, "\n");
      const match = Object.entries(examples).find(([, content]) => content === source);
      expect(
        match,
        `${file}:${line} — a permalink no longer matches any examples/*.arch, so the link would open ` +
          `a stale plan while the page shows the current one. Regenerate it — ${REGENERATE}.\n` +
          `Decoded source began: ${JSON.stringify(source.slice(0, 60))}`,
      ).toBeDefined();
    }
  });

  it("every permalink opens a plan that compiles with zero errors", () => {
    for (const { file, line, hash } of links) {
      const { diagnostics } = compile(decode(hash), { noCache: true });
      const errors = diagnostics.filter((d) => d.severity === "error");
      expect(
        errors.map((d) => `${d.code}: ${d.message}`),
        `${file}:${line} — the plan behind this permalink does not compile, so a reader clicking it ` +
          `lands on an error card instead of a drawing. Fix the example and regenerate the link — ${REGENERATE}.`,
      ).toEqual([]);
    }
  });

  // Card SR4c: decoding to SOME example is not enough for a README plan cell. A cell whose link was
  // pasted from its neighbour would show one plan and open another, and the case above would pass.
  // So each plan picture, written as HTML (attributes in any order) or as Markdown, must sit in a
  // link that opens the very plan it shows (test/helpers/readme-plan-cells.ts). (The 3D cells,
  // which link `&3d` round a poster, are held the same way in test/readme-3d.test.ts.)
  const sourceOf = (path: string) => readFileSync(`${path}.arch`, "utf8");

  it("each README plan picture opens the plan it shows", () => {
    const readme = readFileSync("README.md", "utf8");
    expect(planPictures(readme).length, "the README has plan cells").toBeGreaterThan(0);
    expect(planCellProblems(readme, sourceOf, decode), `regenerate — ${REGENERATE}`).toEqual([]);
  });

  // Card SR7.1d: the README is generated, so its links are `gen:doors`'s to write. On a tree whose
  // links are current the generator changes no byte (the drift gate holds the file; this holds the
  // function in memory, line endings as checked out).
  it("gen:doors leaves the README's permalinks as they are while the examples have not moved", () => {
    const readme = readFileSync("README.md", "utf8");
    expect(refreshPermalinks(readme, linkableExamples()) === readme, `regenerate — ${REGENERATE}`).toBe(true);
  });

  it("gen:doors re-mints exactly the links of a moved example, and the cell guard accepts the result", () => {
    const readme = readFileSync("README.md", "utf8");
    const examples = linkableExamples();
    const key = "examples/showcase/riverside-house";
    const moved = new Map(examples).set(key, `${examples.get(key)}# moved\n`);
    const hashes = (t: string) => [...t.matchAll(PERMALINK)].map((m) => m[1]!);
    const before = hashes(readme);
    const old = before.filter((h) => decode(h).replace(/\r\n/g, "\n") === examples.get(key));
    // The plan cell, its 3D cell and the "Try it in 3D" link all open riverside-house.
    expect(old.length, "README links that open riverside-house").toBeGreaterThanOrEqual(2);
    const out = refreshPermalinks(readme, moved);
    const after = hashes(out);
    // Only hash bytes change, and only those of riverside-house's links, each to the moved source.
    expect(out.replace(PERMALINK, "#z=")).toBe(readme.replace(PERMALINK, "#z="));
    expect(after.length).toBe(before.length);
    after.forEach((h, i) => {
      if (old.includes(before[i]!)) expect(decode(h)).toBe(moved.get(key));
      else expect(h).toBe(before[i]);
    });
    // The guard sees the stale cell before and none after; a second run changes nothing.
    const movedSource = (p: string) => moved.get(p) ?? sourceOf(p);
    expect(planCellProblems(readme, movedSource, decode)).toEqual([
      "html image ./examples/showcase/riverside-house.svg opens another plan than riverside-house",
    ]);
    expect(planCellProblems(out, movedSource, decode)).toEqual([]);
    expect(refreshPermalinks(out, moved)).toBe(out);
  });

  it("gen:doors refuses a link it cannot tell and a hash two cells claim", () => {
    const examples = linkableExamples();
    const stray = `https://playground.archlang.uk/#z=${encodePlanHash('plan "Stray" {\n}\n')}`;
    expect(() => refreshPermalinks(`see ${stray}`, examples)).toThrow(/cannot tell which plan it opens/);
    const [a, b] = planPictures(readFileSync("README.md", "utf8"));
    const swapped = `<a href="${b!.href}"><img src="${a!.src}"></a>\n<a href="${b!.href}"><img src="${b!.src}"></a>`;
    expect(() => refreshPermalinks(swapped, examples)).toThrow(/each link must open the plan it shows/);
  });

  it("the cell guard sees a swapped link, attributes in another order and Markdown images", () => {
    const pictures = planPictures(readFileSync("README.md", "utf8"));
    const [a, b] = pictures;
    expect(a !== undefined && b !== undefined && a.name !== b.name, "two cells of different plans").toBe(true);
    const planted = [
      // b's link round a's picture, `width` before `src`.
      `<a href="${b!.href}"><img width="100%" src="${a!.src}" alt="x" /></a>`,
      // A link that is not a playground permalink, single quotes.
      `<a href="https://example.com/"><img src='${a!.src}'></a>`,
      // A Markdown image in b's link, and one in no link.
      `[![x](${a!.src})](${b!.href})`,
      `![x](${a!.src})`,
    ].join("\n\n");
    expect(planCellProblems(planted, sourceOf, decode)).toEqual([
      `html image ${a!.src} opens another plan than ${a!.name}`,
      `html image ${a!.src} links https://example.com/, not a playground #z= permalink`,
      `markdown image ${a!.src} opens another plan than ${a!.name}`,
      `markdown image ${a!.src} has no link round it`,
    ]);
  });

  // `skipIf`, not an early `return`: the early return made this case report as a PASS on
  // Node 18/20 having asserted nothing at all. This is a CAPABILITY gate, not an optional
  // dependency, so — unlike the pdfkit/resvg gates — it deliberately carries NO CI throw:
  // two of the three matrix legs legitimately lack `deflate-raw`, and failing there would
  // be wrong. Skipping by name is the whole fix. It still runs on Node 22.
  it.skipIf(!HAS_DEFLATE_RAW)("the playground's own decoder reads every permalink", async () => {
    for (const { file, line, hash } of links) {
      expect(
        await srcFromHash(`#z=${hash}`),
        `${file}:${line} — playground/src/share.ts cannot decode this permalink, so the browser that ` +
          `opens it would show an empty editor. The link must be minted by \`npm run gen:doors\` (README) or ` +
          `\`scripts/gen-permalink.mjs\`, ` +
          `whose scheme test/share-codec.test.ts pins against that codec.`,
      ).toBe(decode(hash));
    }
  });
});
