/**
 * Drift guard for the playground permalinks in the docs: the `gen:doors` surfaces and the hand-written docs.
 *
 * GitHub's markdown sanitizer strips `<iframe>` (it comes back HTML-escaped, exactly like
 * `<script>`), so the playground's Embed snippet cannot produce a live plan in the README —
 * it only works in a blog, a wiki, or the docs site. The closest honest substitute is a link
 * that opens the real playground with the plan already loaded, via the `#z=` share hash.
 *
 * That hash is a compressed COPY of an example's source, which means it can rot silently:
 * edit `examples/attached.arch`, and the README's image would show the new plan while its
 * link still opened the old one — the reader would see two different buildings and have no
 * way to know which is real. This test decodes every `#z=` link in those docs and
 * asserts it still matches an example on disk AND still compiles clean, so that can't happen.
 *
 * If this fails in a `gen:doors` surface (README.md, llms.txt, the package READMEs; `SURFACES` in
 * `scripts/gen-doors.ts`): run `npm run gen:doors`, which owns their links and re-mints every stale
 * one from the example it opens (`scripts/readme-permalinks.ts`, card SR7.1d); those files are
 * generated, so nothing is pasted into them by hand. In a hand-written doc: regenerate with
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
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { compile } from "../src/index.js";
import { b64urlToBytes, srcFromHash } from "../playground/src/share.js";
import { planCellProblems, planPictures } from "./helpers/readme-plan-cells.js";
import { encodePlanHash } from "../src/cli/share-codec.mjs";
import {
  PERMALINK,
  linkableExamples,
  nearestExample,
  posterCells,
  refreshPermalinks,
} from "../scripts/readme-permalinks.js";
import { SURFACES } from "../scripts/gen-doors.js";

/** The files `gen:doors` writes, and re-mints the permalinks of: its own list, never retyped. */
const GENERATED: readonly string[] = SURFACES.map((s) => s.file);

/** How to repair a stale permalink in `file`: the generator for its surfaces, the minting script elsewhere. */
const regenerate = (file: string): string =>
  GENERATED.includes(file)
    ? "run `npm run gen:doors` (it re-mints this generated file's links)"
    : "run `node scripts/gen-permalink.mjs examples/<name>.arch` and paste the URL";

/**
 * Every doc that may carry a permalink of an example: the `gen:doors` surfaces (the set the
 * generator re-mints, so one it would refuse is held here too) and the hand-written docs below.
 * Other generated pages are excluded: the docs-site
 * files listed here are the hand-authored ones (the rest of `docs-site/*.md` is written by
 * `sync-docs.mjs` from `docs/*.md`, whose sources are covered by scanning them there).
 *
 * `docs/showcase.md` is deliberately NOT here, and must not be added. Its permalinks carry
 * plans from the separate `archlang-showcase` repository, not copies of `examples/*.arch`,
 * so the "decodes to an example that still exists" case below would fail by construction.
 * A permalink in any doc that DOES quote an example belongs in this list.
 */
const HAND_WRITTEN = [
  "docs/overview.md",
  "skills/archlang/SKILL.md",
  "docs-site/index.md",
  "docs-site/guide.md",
  "docs-site/agents.md",
  "docs-site/examples.md",
  "docs-site/relational.md",
];
const DOCS = [...GENERATED, ...HAND_WRITTEN];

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
          `a stale plan while the page shows the current one. Regenerate it: ${regenerate(file)}.\n` +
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
          `lands on an error card instead of a drawing. Fix the example and regenerate the link: ${regenerate(file)}.`,
      ).toEqual([]);
    }
  }, 30_000);

  // Card SR4c: decoding to SOME example is not enough for a README plan cell. A cell whose link was
  // pasted from its neighbour would show one plan and open another, and the case above would pass.
  // So each plan picture, written as HTML (attributes in any order) or as Markdown, must sit in a
  // link that opens the very plan it shows (test/helpers/readme-plan-cells.ts). (The 3D cells,
  // which link `&3d` round a poster, are held the same way in test/readme-3d.test.ts.)
  const sourceOf = (path: string) => readFileSync(`${path}.arch`, "utf8");

  it("each README plan picture opens the plan it shows", () => {
    const readme = readFileSync("README.md", "utf8");
    expect(planPictures(readme).length, "the README has plan cells").toBeGreaterThan(0);
    expect(planCellProblems(readme, sourceOf, decode), regenerate("README.md")).toEqual([]);
  });

  // Card SR7.1d: the surfaces are generated, so their links are `gen:doors`'s to write. On a tree
  // whose links are current the generator changes no byte (the drift gate holds the files; this holds
  // the function in memory, line endings as checked out, and names the file it would refuse).
  it.each(GENERATED)("gen:doors leaves %s's permalinks as they are while the examples have not moved", (file) => {
    const text = readFileSync(file, "utf8");
    expect(refreshPermalinks(text, linkableExamples()) === text, `${file}: ${regenerate(file)}`).toBe(true);
  });

  it("gen:doors re-mints exactly the links of a moved example, and the cell guard accepts the result", () => {
    const readme = readFileSync("README.md", "utf8");
    const examples = linkableExamples();
    // The hero cell's plan (riverside-house today), read from the README rather than named here.
    const hero = planPictures(readme)[0]!;
    const key = hero.path;
    const moved = new Map(examples).set(key, `${examples.get(key)}# moved\n`);
    const hashes = (t: string) => [...t.matchAll(PERMALINK)].map((m) => m[1]!);
    const before = hashes(readme);
    const old = before.filter((h) => decode(h).replace(/\r\n/g, "\n") === examples.get(key));
    // The hero's plan cell and its 3D cell at least (today also the "Try it in 3D" link).
    expect(old.length, `README links that open ${hero.name}`).toBeGreaterThanOrEqual(2);
    const out = refreshPermalinks(readme, moved);
    const after = hashes(out);
    // Only hash bytes change, and only those of the hero plan's links, each to the moved source.
    expect(out.replace(PERMALINK, "#z=")).toBe(readme.replace(PERMALINK, "#z="));
    expect(after.length).toBe(before.length);
    after.forEach((h, i) => {
      if (old.includes(before[i]!)) expect(decode(h)).toBe(moved.get(key));
      else expect(h).toBe(before[i]);
    });
    // The guard sees the stale cell before and none after; a second run changes nothing.
    const movedSource = (p: string) => moved.get(p) ?? sourceOf(p);
    expect(planCellProblems(readme, movedSource, decode)).toEqual([
      `${hero.form} image ${hero.src} opens another plan than ${hero.name}`,
    ]);
    expect(planCellProblems(out, movedSource, decode)).toEqual([]);
    expect(refreshPermalinks(out, moved)).toBe(out);
  });

  it("gen:doors refuses a link it cannot tell, a hash two cells claim and a cell opening another current plan", () => {
    const examples = linkableExamples();
    const stray = `https://playground.archlang.uk/#z=${encodePlanHash('plan "Stray" {\n}\n')}`;
    expect(() => refreshPermalinks(`see ${stray}`, examples)).toThrow(/cannot tell which plan it opens/);
    const [a, b] = planPictures(readFileSync("README.md", "utf8"));
    const swapped = `<a href="${b!.href}"><img src="${a!.src}"></a>\n<a href="${b!.href}"><img src="${b!.src}"></a>`;
    expect(() => refreshPermalinks(swapped, examples)).toThrow(/each link must open the plan it shows/);
    // a's picture round b's CURRENT link, and a text link sharing that hash: a wrong link, not a stale
    // one, so it is refused rather than re-minted to a's plan (which would re-point the text link too).
    const wrong = `<a href="${b!.href}"><img src="${a!.src}"></a>\nTry it: ${b!.href}`;
    expect(() => refreshPermalinks(wrong, examples)).toThrow(
      `the picture ${a!.src} opens another plan than ${a!.path}`,
    );
  });

  // Card SR7.1g: the residue of two reviews of the generator, each pinned against a case it got wrong.
  describe("gen:doors residue (SR7.1g)", () => {
    const examples = linkableExamples();
    const [a, b] = planPictures(readFileSync("README.md", "utf8"));
    const link = (path: string, src = examples.get(path)!) =>
      `https://playground.archlang.uk/#z=${encodePlanHash(src)}`;
    /** The examples with `path` edited as a plan is: `count` of its lines (those `pick` allows) each get one digit changed. */
    const edited = (path: string, count = 1, pick: (line: string) => boolean = () => true) => {
      const lines = examples.get(path)!.split("\n");
      const at = lines.flatMap((l, i) => (/\d/.test(l) && l.trim().length > 6 && pick(l) ? [i] : [])).slice(0, count);
      expect(at.length, `${path} has ${count} lines to edit`).toBe(count);
      for (const i of at) lines[i] = lines[i]!.replace(/\d/, (d) => String((Number(d) + 1) % 10));
      return new Map(examples).set(path, lines.join("\n"));
    };
    const decodedLinks = (text: string) => [...text.matchAll(PERMALINK)].map((m) => decode(m[1]!));

    it("keeps a still-correct hash as written, even one another encoder minted", () => {
      // Level 1, not the encoder's level 9: other bytes, the same source.
      const other = deflateRawSync(Buffer.from(examples.get(a!.path)!, "utf8"), { level: 1 }).toString("base64url");
      expect(other).not.toBe(encodePlanHash(examples.get(a!.path)!));
      expect(decode(other)).toBe(examples.get(a!.path));
      const text = `<a href="https://playground.archlang.uk/#z=${other}"><img src="${a!.src}"></a>\nTry it: https://playground.archlang.uk/#z=${other}`;
      expect(refreshPermalinks(text, examples)).toBe(text);
    });

    it("re-mints a text-only link after its plan is edited, as the example its old source plainly comes from", () => {
      const text = `Try it: ${link(b!.path)}`;
      expect(nearestExample(examples.get(b!.path)!, edited(b!.path))).toBe(b!.path);
      expect(decodedLinks(refreshPermalinks(text, edited(b!.path)))).toEqual([edited(b!.path).get(b!.path)]);
      // A source no example is near is still refused, never guessed.
      expect(nearestExample('plan "Stray" {\n}\n', examples)).toBeNull();
    });

    it("never guesses between a plan and its near twin", () => {
      // kit-of-parts.inline holds nearly every line of kit-of-parts, so a stale kit-of-parts source is
      // near both: an edit of four lines the two share once re-pointed the link to the twin.
      const kit = "examples/showcase/kit-of-parts";
      const twin = "examples/showcase/kit-of-parts.inline";
      const twinLines = new Set(
        examples
          .get(twin)!
          .split("\n")
          .map((l) => l.trim()),
      );
      for (const count of [1, 4]) {
        const moved = edited(kit, count, (l) => twinLines.has(l.trim()));
        expect(nearestExample(examples.get(kit)!, moved), `${count} lines`).toBeNull();
        expect(() => refreshPermalinks(`Open it: ${link(kit)}`, moved), `${count} lines`).toThrow(
          "the generator cannot tell which plan it opens",
        );
      }
    });

    it("refuses to re-point a text link that shares a hand-edited cell's stale link", () => {
      // a's picture round b's link (a hand edit gone wrong), and a text link for b with the same hash.
      const wrong = `<a href="${link(b!.path)}"><img src="${a!.src}"></a>\nTry ${b!.name}: ${link(b!.path)}`;
      // Once b is edited, the shared hash is stale: re-minting it as a's plan would re-point the text link.
      expect(() => refreshPermalinks(wrong, edited(b!.path))).toThrow(
        `the picture ${a!.src} and a text link share a stale #z= link`,
      );
      // One link round two pictures (a's sheet and drawing) is one cell link: the text link is still seen.
      const sheet = a!.src.replace(/\.drawing\.svg$/, ".svg");
      const drawing = sheet.replace(/\.svg$/, ".drawing.svg");
      const pair = `<a href="${link(b!.path)}"><img src="${sheet}"><img src="${drawing}"></a>\n\nTry ${b!.name}: ${link(b!.path)}`;
      expect(() => refreshPermalinks(pair, edited(b!.path))).toThrow(`and a text link share a stale #z= link`);
      // The README's own case, the hero cell and its "Try it in 3D" text link, still re-mints together.
      const hero = `<a href="${link(a!.path)}"><img src="${a!.src}"></a>\nTry it in 3D: ${link(a!.path)}&3d`;
      expect(decodedLinks(refreshPermalinks(hero, edited(a!.path)))).toEqual([
        edited(a!.path).get(a!.path),
        edited(a!.path).get(a!.path),
      ]);
    });

    it("leaves a link shown as code as written, and does not read it", () => {
      const stray = `https://playground.archlang.uk/#z=${encodePlanHash('plan "Stray" {\n}\n')}`;
      const stale = link(a!.path);
      const cell = `<a href="${stale}"><img src="${a!.src}"></a>`;
      for (const code of [
        `\`\`\`\n${stray}\n${stale}\n\`\`\``,
        `> \`\`\`\n> ${stray}\n> ${stale}\n> \`\`\``,
        `- item\n\n  \`\`\`\n  ${stray}\n  \`\`\``,
        `Paste \`${stray}\` or \`${stale}\` as is.`,
        `Indented:\n\n    ${stray}`,
      ]) {
        const out = refreshPermalinks(`${code}\n\n${cell}`, edited(a!.path));
        expect(out.slice(0, code.length), code).toBe(code);
        expect(decodedLinks(out.slice(code.length)), code).toEqual([edited(a!.path).get(a!.path)]);
      }
    });

    it("reads a 3D cell written with single quotes", () => {
      const poster = (q: string, href: string) =>
        `<a href=${q}${href}&3d${q}><img src=${q}./docs-site/public/3d/${a!.name}.poster.png${q}`;
      for (const q of ['"', "'"])
        expect(
          posterCells(poster(q, link(a!.path)), examples).map((c) => c.path),
          q,
        ).toEqual([a!.path]);
      // So b's link round a's poster is refused in either quote, not read as a text link for b.
      for (const q of ['"', "'"])
        expect(() => refreshPermalinks(poster(q, link(b!.path)), examples), q).toThrow(
          `the poster ${a!.name}.poster.png opens another plan than ${a!.path}`,
        );
    });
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

  // Card SR4c.6: a plan's drawing-only picture (`<name>.drawing.svg`) and its sheet (`<name>.svg`)
  // both picture plan `<name>`, so either must open that plan, and neither may open another.
  it("the cell guard holds a .drawing.svg picture to the plan it is named for, as it holds the sheet", () => {
    const [a, b] = planPictures(readFileSync("README.md", "utf8"));
    const sheet = a!.src.replace(/\.drawing\.svg$/, ".svg");
    const drawing = sheet.replace(/\.svg$/, ".drawing.svg");
    const cells = (href: string) =>
      [sheet, drawing].map((src) => `<a href="${href}"><img src="${src}" /></a>`).join("\n");
    expect(planPictures(cells(a!.href!)).map((p) => [p.name, p.path])).toEqual([
      [a!.name, a!.path],
      [a!.name, a!.path],
    ]);
    expect(planCellProblems(cells(a!.href!), sourceOf, decode)).toEqual([]);
    expect(planCellProblems(cells(b!.href!), sourceOf, decode)).toEqual([
      `html image ${sheet} opens another plan than ${a!.name}`,
      `html image ${drawing} opens another plan than ${a!.name}`,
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
          `opens it would show an empty editor. Re-mint it (${regenerate(file)}); both use the one encoder, ` +
          `whose scheme test/share-codec.test.ts pins against that codec.`,
      ).toBe(decode(hash));
    }
  });
});
