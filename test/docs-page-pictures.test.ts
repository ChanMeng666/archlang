/**
 * Pictures on the content pages that showed none (card RM9.245). `docs-site/page-pictures.mjs`
 * derives each page's figures from the compiler's output for a plan in the repository or the
 * page's own example; sync-docs.mjs writes the pictures and puts each figure into the site copy of
 * its page (or, on a hand-written page, where the page writes `<PagePictures id>`). This runs that
 * derivation on `src/` and holds what the card asks:
 *
 * - each of the seven pages has a figure before its first section (in the first screen), loaded at
 *   once, and every other picture loads lazily; every picture has alt text and a size;
 * - a figure goes into the site copy only: the canonical docs are not edited, so GitHub and the raw
 *   `/<route>.md` copies keep their bytes;
 * - what a figure claims is what the core says: the marked elements are the ones a finding's span
 *   names, the edit keeps the rooms it says stay, the intent check is the checker's own result, and
 *   a reused /features picture is that page's file;
 * - the build fails, rather than show nothing or a stale claim, when what a figure looks for is gone
 *   (a broken core, a missing line, a missing tile, planted in memory).
 */
import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import {
  applyLetOverride,
  compile,
  describe,
  EXPORT_FORMATS,
  extractArchBlocks,
  FIXTURE_FAMILY_MATERIALS,
  impact,
  intentFromJson,
  lint,
  parse,
  REL_DIRS,
  repair,
  THEMES,
  validateIntent,
} from "../src/index.js";
// Imported statically (as test/docs-features.test.ts does) so that the local gate's import graph runs
// this file when page-pictures.mjs changes; its exports are typed below.
// @ts-expect-error plain .mjs module without declarations
import * as featuresModule from "../docs-site/features.mjs";
// @ts-expect-error plain .mjs module without declarations
import * as pagePicturesModule from "../docs-site/page-pictures.mjs";

interface Picture {
  src: string;
  width: number;
  height: number;
  alt: string;
  caption?: string;
}
interface Figure {
  id: string;
  page: string;
  key: string;
  at?: string;
  component?: boolean;
  first?: boolean;
  pictures: Picture[];
  messages?: string[];
  checks?: Array<{ pass: boolean; gate: boolean; detail: string }>;
  html: string;
}
type Entry = { page: string; key: string; at?: string; show: Record<string, unknown>; [k: string]: unknown };
type Core = Record<string, unknown>;
type Features = { files: Record<string, string>; cards: Array<{ key: string; pictures: Picture[]; message?: string }> };

const { featuresPage } = featuresModule as unknown as { featuresPage: (repo: string, core: Core) => Features };
const { PAGE_PICTURES, PICTURE_ROUTE, insertFigures, pagePictures } = pagePicturesModule as unknown as {
  PAGE_PICTURES: Entry[];
  PICTURE_ROUTE: string;
  insertFigures: (md: string, figures: Array<{ id: string; at: string; html: string }>, where: string) => string;
  pagePictures: (
    repo: string,
    core: Core,
    features: Features,
    table?: Entry[],
  ) => { files: Record<string, string>; figures: Figure[] };
};

const repo = process.cwd();
const core: Core = {
  compile,
  describe,
  lint,
  impact,
  applyLetOverride,
  validateIntent,
  intentFromJson,
  FIXTURE_FAMILY_MATERIALS,
};
const FEATURES = featuresPage(repo, {
  compile,
  describe,
  lint,
  parse,
  repair,
  extractArchBlocks,
  EXPORT_FORMATS,
  THEMES,
  REL_DIRS,
});
const OUT = pagePictures(repo, core, FEATURES);
const read = (p: string) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");

/** The seven pages the card names, by their source. */
const PAGES = [
  "docs/furniture.md",
  "docs-site/embed.md",
  "docs/edit-one-room.md",
  "docs/analysis.md",
  "docs/says-no.md",
  "docs/intent.md",
  "docs/common-mistakes.md",
];

suite("pictures on the content pages (docs-site/page-pictures.mjs)", () => {
  it("puts a figure before the first section of each of the seven pages, loaded at once", () => {
    for (const page of PAGES) {
      const first = OUT.figures.filter((f) => f.page === page && f.first);
      expect(first.length, page).toBe(1);
      const f = first[0]!;
      const lines = read(page).split("\n");
      const section = lines.findIndex((l) => l.startsWith("## "));
      const at = f.component
        ? lines.indexOf(`<PagePictures id="${f.id}" />`)
        : lines.findIndex((l) => l.startsWith(f.at?.split("\n")[0] ?? "\u0000"));
      expect(at, `${page}: where ${f.id} goes`).toBeGreaterThan(0);
      expect(at, `${page}: ${f.id} comes before the first section`).toBeLessThanOrEqual(section);
      expect(f.html, f.id).not.toContain('loading="lazy"');
    }
  });

  it("gives every picture alt text and a size, and loads every picture after the first figure lazily", () => {
    for (const f of OUT.figures) {
      expect(f.pictures.length, f.id).toBeGreaterThan(0);
      for (const p of f.pictures) {
        expect(p.alt.length, `${f.id} ${p.src}`).toBeGreaterThan(10);
        expect(p.alt, `${f.id}: an alt has no placeholder left`).not.toMatch(/\{\w+\}/);
        expect(p.width, p.src).toBeGreaterThan(0);
        expect(p.height, p.src).toBeGreaterThan(0);
        expect(f.html).toContain(`src="${p.src}" width="${p.width}" height="${p.height}"`);
      }
      const imgs = f.html.split("<img ").length - 1;
      expect(imgs, f.id).toBe(f.pictures.length);
      if (!f.first) expect(f.html.split('loading="lazy"').length - 1, f.id).toBe(imgs);
      expect(f.html, f.id).not.toContain("\n\n");
    }
  });

  it("serves its own pictures under /page-pictures/<page>/, and reuses a /features picture by its own address", () => {
    const own = new Set(Object.keys(OUT.files).map((f) => `${PICTURE_ROUTE}/${f}`));
    for (const f of OUT.figures)
      for (const p of f.pictures) {
        if (p.src.startsWith("/feature-pictures/"))
          expect(FEATURES.files[p.src.slice("/feature-pictures/".length)], p.src).toBeDefined();
        else {
          expect(p.src.startsWith(`${PICTURE_ROUTE}/${f.page.replace(/^.*\//, "").replace(/\.md$/, "")}/`), p.src).toBe(
            true,
          );
          expect(own.has(p.src), p.src).toBe(true);
        }
      }
    // /embed shows the drawing the /features "On a web page" tile derives, not a second derivation.
    const embed = OUT.figures.find((f) => f.id === "embed/element")!;
    expect(embed.pictures[0]?.src).toBe(FEATURES.cards.find((c) => c.key === "web-page")?.pictures[0]?.src);
  });

  it("places each figure on its page once: in the site copy of a canonical doc, or where a hand-written page says", () => {
    for (const page of new Set(OUT.figures.map((f) => f.page))) {
      const list = OUT.figures.filter((f) => f.page === page);
      const source = read(page);
      // The canonical file is not edited: the figure exists only in what sync-docs writes from it.
      expect(source, page).not.toContain('class="page-pictures"');
      if (page.startsWith("docs/")) {
        const out = insertFigures(source, list as Array<{ id: string; at: string; html: string }>, page);
        for (const f of list) expect(out.split(f.html).length - 1, f.id).toBe(1);
        // Only the figures (each followed by a blank line) were added.
        expect(out.length).toBe(source.length + list.reduce((n, f) => n + f.html.length + 2, 0));
      } else for (const f of list) expect(source.split(`<PagePictures id="${f.id}" />`).length - 1, f.id).toBe(1);
    }
  });

  it("refuses a figure whose line is missing, or not one line, outside fenced code", () => {
    const fig = { id: "x/y", at: "Hello", html: "<figure></figure>" };
    expect(() => insertFigures("# T\n\nWorld\n", [fig], "x.md")).toThrow(/0 lines starting with "Hello"/);
    expect(() => insertFigures("Hello\n\nHello there\n", [fig], "x.md")).toThrow(/2 lines/);
    expect(insertFigures("```\nHello\n```\n\nHello\n", [fig], "x.md")).toBe(
      "```\nHello\n```\n\n<figure></figure>\n\nHello\n",
    );
  });

  it("marks what the finding points at, quotes the finding's own message, and shows the right plan quiet", () => {
    const door = OUT.figures.find((f) => f.id === "common-mistakes/door-off-wall")!;
    const wrong = read("docs/lessons/pages/mistakes.arch").replace(
      "door id=d_front on r_main.bottom at center width 900 swing in",
      "door id=d_front at (2100,2800) width 900 swing in",
    );
    const raised = compile(wrong, { noCache: true }).diagnostics.find((d) => d.code === "W_DOOR_OFF_WALL")!;
    expect(door.messages).toEqual([raised.message]);
    const svg = OUT.files["common-mistakes/door-off-wall.svg"] ?? "";
    const top = svg.slice(svg.indexOf('<g id="words-emphasis">'));
    expect(top).toContain(` data-span="${raised.span!.start}:${raised.span!.end}"`);
    // Every says-no figure quotes exactly what lint() and compile() say about its plan.
    for (const f of OUT.figures.filter((x) => x.page === "docs/says-no.md" && !x.first))
      for (const m of f.messages ?? []) expect(read("docs/says-no.md"), f.id).toContain(JSON.stringify(m).slice(1, -1));
  });

  it("keeps the rooms the edit does not touch drawn byte for byte, and shows the checker's own intent result", () => {
    const edit = OUT.figures.find((f) => f.id === "edit-one-room/split")!;
    expect(edit.pictures[1]?.alt).toContain("Living / Bed");
    const intent = OUT.figures.find((f) => f.id === "intent/brief")!;
    expect(intent.checks!.length).toBeGreaterThan(3);
    expect(intent.checks!.filter((c) => c.gate).every((c) => c.pass)).toBe(true);
  });

  it("fails the build when what a figure looks for is gone", { timeout: 120_000 }, () => {
    const run =
      (c: Core, f: Features = FEATURES, table?: Entry[]) =>
      () =>
        pagePictures(repo, c, f, table);
    const one = (id: string) =>
      PAGE_PICTURES.filter((e) => `${e.page.replace(/^.*\//, "").replace(/\.md$/, "")}/${e.key}` === id);
    // A catalogued family that stops being one: the furniture picture claims every piece draws its symbol.
    const { double_bed: _, ...fewer } = FIXTURE_FAMILY_MATERIALS as Record<string, unknown>;
    expect(run({ ...core, FIXTURE_FAMILY_MATERIALS: fewer }, FEATURES, one("furniture/room"))).toThrow(
      /places double_bed, which is not a catalogued family/,
    );
    // A drawing that no longer draws the furniture layer, or no longer labels by span.
    const withSvg = (edit: (svg: string) => string) => ({
      ...core,
      compile: ((src: string, opts?: object) => {
        const out = compile(src, opts);
        return { ...out, svg: edit(out.svg) };
      }) as typeof compile,
    });
    expect(
      run(
        withSvg((svg) => svg.replace('<g id="A-FURN"', '<g id="A-FURNS"')),
        FEATURES,
        one("furniture/room"),
      ),
    ).toThrow(/has no shape in a layer A-FURN/);
    expect(
      run(
        withSvg((svg) => svg.replace(/ data-span="[^"]*"/g, "")),
        FEATURES,
        one("furniture/placement"),
      ),
    ).toThrow(/has nothing from `furniture bed at/);
    // A finding that stops being raised, and an overlay that draws nothing.
    expect(run({ ...core, lint: (() => []) as unknown as typeof lint }, FEATURES, one("says-no/no-window"))).toThrow(
      /raises nothing/,
    );
    expect(
      run({ ...core, lint: (() => []) as unknown as typeof lint }, FEATURES, one("common-mistakes/empty-bath")),
    ).toThrow(/raises no W_ROOM_NO_FIXTURE/);
    expect(
      run(
        withSvg((svg) => svg.replace('<g id="A-ANNO"', '<g id="A-ANNOX"')),
        FEATURES,
        one("analysis/circulation"),
      ),
    ).toThrow(/draws nothing in A-ANNO/);
    // An edit that moves what the page says stays, and a plan that stops meeting the brief.
    expect(
      run(
        {
          ...core,
          impact: ((a: string, b: string, o: object) => ({
            ...impact(a, b, o),
            lock: { violations: [{}] },
          })) as typeof impact,
        },
        FEATURES,
        one("edit-one-room/split"),
      ),
    ).toThrow(/changes a locked element/);
    expect(
      run(
        {
          ...core,
          validateIntent: ((s: string, i: never) => ({ ...validateIntent(s, i), ok: false })) as typeof validateIntent,
        },
        FEATURES,
        one("intent/brief"),
      ),
    ).toThrow(/does not meet the intent/);
    // A /features tile that is gone.
    expect(
      run(core, { ...FEATURES, cards: FEATURES.cards.filter((c) => c.key !== "web-page") }, one("embed/element")),
    ).toThrow(/\/features has no tile web-page/);
  });

  it("fails the build when the table names a line its page or plan does not write", { timeout: 120_000 }, () => {
    const placement = PAGE_PICTURES.find((e) => e.key === "placement")!;
    const show = placement.show as { lines: string[]; plan: string };
    const bad = {
      ...placement,
      show: { ...show, lines: [...show.lines.slice(0, 2), "furniture sofa in r_bed centered"] },
    };
    expect(() => pagePictures(repo, core, FEATURES, [bad])).toThrow(
      /does not write `furniture sofa in r_bed centered` exactly once/,
    );
    const pair = PAGE_PICTURES.find((e) => e.key === "door-off-wall")!;
    const wrongCode = { ...pair, show: { ...pair.show, code: "W_BATH_VIA_BEDROOM" } };
    expect(() => pagePictures(repo, core, FEATURES, [wrongCode])).toThrow(
      /the wrong plan raises no W_BATH_VIA_BEDROOM/,
    );
  });
});
