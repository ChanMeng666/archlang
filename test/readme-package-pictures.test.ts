/**
 * A first-screen picture on each package's page (card RM9.242). The READMEs of the 3D package, the
 * web component and the Markdown plugin show a picture the docs site serves, before any code block:
 * the address is absolute (npm does not resolve relative paths), maps to a file the docs build really
 * writes (`featuresPage()`'s pictures, or `docs-site/public/`), and carries alt text. The 3D package's
 * picture is a plan with its 3D preview beside it, and the README carries both preview lines, read
 * from the package. No network access.
 */
import { existsSync, readFileSync } from "node:fs";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import { beforeAll, describe, expect, it } from "vitest";
import {
  compile,
  describe as describePlan,
  EXPORT_FORMATS,
  extractArchBlocks,
  lint,
  parse,
  REL_DIRS,
  repair,
  THEMES,
} from "../src/index.js";
import { FONT_PICTURES, fontPictures } from "../scripts/font-readme-pictures.js";
import { PREVIEW_LABEL, PREVIEW_LIMITS } from "../packages/archlang-3d/src/replay/payload.js";
// @ts-expect-error plain .mjs module without declarations
import * as featuresModule from "../docs-site/features.mjs";

const SITE = "https://archlang.uk";
const HAS_RESVG = await import("@resvg/resvg-js" as string).then(
  () => true,
  () => false,
);

/**
 * The READMEs and what each first screen shows: the `/features` tile (`tile`) whose pictures it
 * uses, in order.
 */
const READMES = [
  { file: "packages/archlang-3d/README.md", tile: "3d-preview", pictures: 2 },
  { file: "packages/web-component/README.md", tile: "web-page", pictures: 1 },
  { file: "packages/markdown/README.md", tile: "markdown", pictures: 1 },
];

const read = (f: string): string => readFileSync(f, "utf8").replace(/\r\n/g, "\n");

interface Img {
  at: number;
  src: string;
  alt: string;
  width: string;
  /** An unterminated tag. */
  bad: boolean;
}

/** Where an `<img` tag starts at or after `from` (followed by any whitespace), or -1. */
function nextImg(text: string, from: number): number {
  for (let i = text.indexOf("<img", from); i >= 0; i = text.indexOf("<img", i + 1)) {
    if (/\s/.test(text.charAt(i + 4))) return i;
  }
  return -1;
}

/**
 * Every `<img …>` and `![alt](src)` in `text`, in order, found by scanning (no tag-matching regex).
 * An unterminated one is returned as `bad` and ends the scan of its kind.
 */
function images(text: string): Img[] {
  const out: Img[] = [];
  for (let i = nextImg(text, 0); i >= 0; ) {
    const end = text.indexOf(">", i);
    if (end < 0) {
      out.push({ at: i, src: "", alt: "", width: "", bad: true });
      break;
    }
    const tag = text.slice(i, end);
    const attr = (name: string): string => {
      const k = tag.indexOf(` ${name}="`);
      if (k < 0) return "";
      const from = k + name.length + 3;
      return tag.slice(from, tag.indexOf('"', from));
    };
    out.push({ at: i, src: attr("src"), alt: attr("alt"), width: attr("width"), bad: false });
    i = nextImg(text, end);
  }
  for (let i = text.indexOf("!["); i >= 0; ) {
    const mid = text.indexOf("](", i);
    const end = mid < 0 ? -1 : text.indexOf(")", mid);
    if (end < 0) {
      out.push({ at: i, src: "", alt: "", width: "", bad: true });
      break;
    }
    out.push({ at: i, src: text.slice(mid + 2, end), alt: text.slice(i + 2, mid), width: "", bad: false });
    i = text.indexOf("![", end);
  }
  return out.sort((a, b) => a.at - b.at);
}

/** Where the first fenced code block (install or usage) starts, or the text's length. */
function firstFence(text: string): number {
  const at = text.search(/^ {0,3}(```|~~~)/m);
  return at < 0 ? text.length : at;
}

interface Card {
  key: string;
  pictures: Array<{ src: string; alt: string }>;
  code?: { text: string };
}
const manifest = JSON.parse(read("docs-site/public/3d/manifest.json")) as {
  assets: { files: { path: string }[] }[];
};
const manifestFiles = new Set(manifest.assets.flatMap((a) => a.files.map((f) => f.path)));
let served: Set<string>;
let cards: Card[];
beforeAll(() => {
  const { featuresPage } = featuresModule as {
    featuresPage: (repo: string, core: object) => { files: Record<string, string>; cards: Card[] };
  };
  const core = {
    compile,
    describe: describePlan,
    lint,
    parse,
    repair,
    extractArchBlocks,
    EXPORT_FORMATS,
    THEMES,
    REL_DIRS,
  };
  const page = featuresPage(process.cwd(), core);
  served = new Set(Object.keys(page.files));
  cards = page.cards;
}, 120_000);

/** Whether the docs build serves `src` (an absolute `https://archlang.uk/…` address). */
function isServed(src: string): boolean {
  if (!src.startsWith(`${SITE}/`)) return false;
  const path = src.slice(SITE.length);
  const route = "/feature-pictures/";
  if (path.startsWith(route)) return served.has(path.slice(route.length));
  return existsSync(`docs-site/public${path}`);
}

describe.each(READMES)("$file has a first-screen picture", ({ file, tile, pictures }) => {
  const text = read(file);
  const all = images(text);
  const fence = firstFence(text);
  const before = all.filter((p) => p.at < fence);

  it("has no unterminated image", () => {
    expect(all.filter((p) => p.bad).length, `${file}: an image tag or link is not closed`).toBe(0);
  });
  it(`shows ${pictures} picture(s) before the first code block`, () => {
    expect(before.length, `${file}: pictures before the first code block`).toBe(pictures);
  });
  it("addresses only files the docs build serves", () => {
    for (const p of before) expect(isServed(p.src), `${file}: ${p.src} is not served under ${SITE}`).toBe(true);
  });
  it("shows the tile's own pictures, with the tile's alt text", () => {
    const card = cards.find((c) => c.key === tile);
    expect(card, `${file}: no /features tile ${tile}`).toBeTruthy();
    // The two 3D pictures read on their own (a plan and a poster), so their alts are the tile's.
    // The other tiles' alts open with a clause about text the reader has not reached yet ("The drawing
    // those lines put on the page: a bedroom…"), so the README keeps what follows the colon.
    for (const [i, p] of before.entries()) {
      const own = card!.pictures[i];
      expect(p.src, `${file}: picture ${i + 1} is not the tile's`).toBe(`${SITE}${own?.src}`);
      if (tile === "3d-preview") {
        expect(p.alt, `${file}: picture ${i + 1}'s alt differs from the tile's`).toBe(own?.alt);
      } else {
        const at = own?.alt.indexOf(": ") ?? -1;
        expect(at, `${file}: the tile's alt has no ": " to cut at (${own?.alt})`).toBeGreaterThan(0);
        const rest = own!.alt.slice(at + 2);
        const want = rest.charAt(0).toUpperCase() + rest.slice(1);
        expect(p.alt, `${file}: picture ${i + 1}'s alt is not the tile's text after ": "`).toBe(want);
      }
    }
  });
  it("gives each picture alt text and a width", () => {
    for (const p of before) {
      expect(p.alt.trim().length, `${file}: ${p.src} has no alt text`).toBeGreaterThan(0);
      expect(Number(p.width) > 0, `${file}: ${p.src} has no width`).toBe(true);
    }
  });
});

describe("the 3D package shows its preview beside its plan", () => {
  const file = "packages/archlang-3d/README.md";
  const text = read(file);
  const fence = firstFence(text);
  const before = images(text).filter((p) => p.at < fence);
  it("puts the plan first and the 3D preview next, in one block", () => {
    const tile = cards.find((c) => c.key === "3d-preview")!;
    expect(before[0]?.src, `${file}: first picture`).toBe(`${SITE}${tile.pictures[0]!.src}`);
    expect(before[1]?.src, `${file}: second picture`).toBe(`${SITE}${tile.pictures[1]!.src}`);
    const name = tile.pictures[1]!.src.slice("/3d/".length);
    expect(tile.pictures[1]!.src.startsWith("/3d/"), `${file}: the poster is not under /3d/`).toBe(true);
    expect(manifestFiles.has(name), `${file}: ${name} is not in docs-site/public/3d/manifest.json`).toBe(true);
    expect(text.slice(before[0]!.at, before[1]!.at), `${file}: the pictures are not side by side`).not.toContain(
      "\n\n",
    );
  });
  it("carries PREVIEW_LABEL and PREVIEW_LIMITS before the first code block", () => {
    // The README wraps its lines; the words are what must match.
    const head = text.slice(0, fence).split(/\s+/).join(" ");
    expect(head.includes(PREVIEW_LABEL), `${file}: PREVIEW_LABEL`).toBe(true);
    expect(head.includes(PREVIEW_LIMITS), `${file}: PREVIEW_LIMITS`).toBe(true);
  });
  it("calls it a 3D preview in the alt text", () => {
    expect(before[1]!.alt, `${file}: second alt`).toContain("3D preview");
  });
});

describe("the Markdown package shows the text its picture is drawn from", () => {
  const file = "packages/markdown/README.md";
  it("has the tile's fenced block under the picture", () => {
    const text = read(file);
    const open = "````markdown\n";
    const from = text.indexOf(open) + open.length;
    const block = text.slice(from, text.indexOf("\n````\n", from));
    const code = cards.find((c) => c.key === "markdown")?.code?.text;
    expect(code, "the markdown tile has no code").toBeTruthy();
    expect(block.trimEnd(), `${file}: the fenced block is not the tile's text`).toBe(code!.trimEnd());
    expect(text.indexOf(open), `${file}: the block is above the picture`).toBeGreaterThan(images(text)[0]!.at);
  });
});

describe("the web component shows the lines its picture is drawn from", () => {
  const file = "packages/web-component/README.md";
  it("has the tile's HTML under the picture", () => {
    const text = read(file);
    const open = "```html\n";
    const from = text.indexOf(open) + open.length;
    const block = text.slice(from, text.indexOf("\n```", from));
    const code = cards.find((c) => c.key === "web-page")?.code?.text;
    expect(code, "the web-page tile has no code").toBeTruthy();
    expect(block.trimEnd(), `${file}: the html block is not the tile's lines`).toBe(code!.trimEnd());
    expect(text.indexOf(open), `${file}: the block is above the picture`).toBeGreaterThan(images(text)[0]!.at);
  });
});

/**
 * `@chanmeng666/archlang-font-cjk` has no /features tile: its pictures are one label exported to PNG
 * without and with the font (scripts/font-readme-pictures.ts), since an SVG draws CJK labels in the
 * reader's own font. They are committed, so this makes them again and compares
 * every pixel with the committed ones.
 */
describe("the font package shows a label without and with the font", () => {
  const file = "packages/font-cjk/README.md";
  const text = read(file);
  const before = images(text).filter((p) => p.at < firstFence(text));

  it("has the two pictures, in that order, before the first code block", () => {
    expect(before.map((p) => p.src)).toEqual(["without", "with"].map((n) => `${SITE}/font-cjk/${n}.png`));
    for (const p of before) {
      expect(p.bad, p.src).toBe(false);
      expect(isServed(p.src), p.src).toBe(true);
      expect(p.alt.trim().length, p.src).toBeGreaterThan(0);
      expect(Number(p.width) > 0, p.src).toBe(true);
    }
    expect(text.slice(before[0]!.at, before[1]!.at), "side by side").not.toContain("\n\n");
  });

  // The rasteriser is an optional dependency: absent, this skips visibly on a machine and fails in CI.
  it.skipIf(!HAS_RESVG && !process.env.CI)(
    "is what the PNG export draws: boxes and a warning without the font, the name with it",
    {
      timeout: 60_000,
    },
    async () => {
      const made = await fontPictures();
      expect(made.without.codes).toEqual(["W_CJK_FONT_MISSING"]);
      expect(made.with.codes).toEqual([]);
      expect(Buffer.from(made.without.png).equals(Buffer.from(made.with.png))).toBe(false);
      for (const name of ["without", "with"] as const) {
        const a = PNG.sync.read(Buffer.from(made[name].png));
        const b = PNG.sync.read(readFileSync(`${FONT_PICTURES}/${name}.png`));
        expect([a.width, a.height], name).toEqual([b.width, b.height]);
        const off = pixelmatch(a.data, b.data, undefined, a.width, a.height, { threshold: 0 });
        expect(off, `${name}.png is stale: run npx tsx scripts/font-readme-pictures.ts and look at it`).toBe(0);
      }
    },
  );
});
