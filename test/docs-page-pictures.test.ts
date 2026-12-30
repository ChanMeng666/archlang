/**
 * Pictures on the content pages that showed none (card RM9.245). `docs-site/page-pictures.mjs`
 * derives each page's figures from the compiler's output for a plan in the repository or the
 * page's own example; sync-docs.mjs writes the pictures and puts each figure into the site copy of
 * its page (or, on a hand-written page, where the page writes `<PagePictures id>`). This runs that
 * derivation on `src/` and holds what the card asks:
 *
 * - each page the card names has a figure before its first section (in the first screen), loaded at
 *   once, and every other picture loads lazily; every picture has alt text and a size;
 * - a figure goes into the site copy only: the canonical docs are not edited, so GitHub and the raw
 *   `/<route>.md` copies keep their bytes;
 * - what a figure claims is what the core says: the marked elements are the ones a finding's span
 *   names, the edit keeps the rooms it says stay, the intent check is the checker's own result, and
 *   a reused /features picture is that page's file;
 * - the build fails, rather than show nothing or a stale claim, when what a figure looks for is gone
 *   (a broken core, a missing line, a missing tile, planted in memory).
 */
import { existsSync, readFileSync } from "node:fs";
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
  lintAfterCompile,
  parse,
  REL_DIRS,
  repair,
  roomsMatchingConcept,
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
  fit?: number;
  legend?: Array<{ word: string; shape?: string; color: string; swatch?: string }>;
  caption?: string;
  messages?: string[];
  checks?: Array<{ pass: boolean; gate: boolean; detail: string }>;
  html: string;
}
type Entry = { page: string; key: string; at?: string; show: Record<string, unknown>; [k: string]: unknown };
type Core = Record<string, unknown>;
type Features = { files: Record<string, string>; cards: Array<{ key: string; pictures: Picture[]; message?: string }> };

const { featuresPage } = featuresModule as unknown as { featuresPage: (repo: string, core: Core) => Features };
const { PAGE_PICTURES, PICTURE_ROUTE, WHERE_TO_FIX, fenceAfter, insertFigures, pagePictures, sectionOf } =
  pagePicturesModule as unknown as {
    PAGE_PICTURES: Entry[];
    PICTURE_ROUTE: string;
    WHERE_TO_FIX: string;
    fenceAfter: (page: string, after: string, lang: string) => string | null;
    insertFigures: (
      md: string,
      figures: Array<{ id: string; at: string; end?: boolean; html: string }>,
      where: string,
    ) => string;
    sectionOf: (
      page: string,
      heading: string,
    ) => { start: number; end: number; lines: string[]; fences: Array<{ info: string; body: string }> } | null;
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
  lintAfterCompile,
  impact,
  applyLetOverride,
  validateIntent,
  intentFromJson,
  roomsMatchingConcept,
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

/** The pages the card names, by their source: seven with no picture, then thirteen with none in the first screen. */
const PAGES = [
  "docs/furniture.md",
  "docs-site/embed.md",
  "docs/edit-one-room.md",
  "docs/analysis.md",
  "docs/says-no.md",
  "docs/intent.md",
  "docs/common-mistakes.md",
  "docs-site/3d.md",
  "docs-site/check-a-floor-plan.md",
  "docs-site/examples.md",
  "docs-site/floor-plan-tools-for-ai-agents.md",
  "docs-site/floor-plan-with-a-coding-agent.md",
  "docs-site/gallery.md",
  "docs/import.md",
  "docs-site/javascript.md",
  "docs-site/relational.md",
  "docs/repair-a-room.md",
  "spec.llm.md",
  "docs-site/install.md",
  "docs-site/vs-mermaid.md",
  "docs/whats-new.md",
];

suite("pictures on the content pages (docs-site/page-pictures.mjs)", () => {
  it("puts a figure before the first section of each page the card names, loaded at once", () => {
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
        else if (p.src.startsWith("/3d/")) expect(existsSync(`docs-site/public${p.src}`), p.src).toBe(true);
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
      if (!page.startsWith("docs-site/")) {
        const out = insertFigures(source, list as Array<{ id: string; at: string; html: string }>, page);
        for (const f of list) expect(out.split(f.html).length - 1, f.id).toBe(1);
        // Only the figures (each followed by a blank line) were added.
        expect(out.length).toBe(source.length + list.reduce((n, f) => n + f.html.length + 2, 0));
      } else for (const f of list) expect(source.split(`<PagePictures id="${f.id}" />`).length - 1, f.id).toBe(1);
    }
  });

  it("draws a strip's plans as their page writes them, to one scale where the caption says so", {
    timeout: 30_000,
  }, () => {
    const widths = OUT.figures.find((f) => f.id === "javascript/widths")!;
    const svgs = widths.pictures.map((p) => OUT.files[p.src.slice(PICTURE_ROUTE.length + 1)]!);
    expect(svgs.length).toBe(3);
    // One frame, so the 6 m studio is drawn wider than the 4 m one.
    expect(new Set(svgs.map((s) => /viewBox="([^"]*)"/.exec(s)![1])).size).toBe(1);
    expect(new Set(svgs).size).toBe(3);
    expect(widths.html).toContain("page-pictures__pics--strip");
    // The widths in the captions are the ones the page's script writes.
    const loop = /for \(const width of \[([^\]]*)\]\)/.exec(read("docs-site/javascript.md"))![1]!.split(", ");
    expect(widths.pictures.map((p) => p.caption)).toEqual(loop.map((w) => `width: ${w}`));
    const spec = PAGE_PICTURES.find((f) => f.page === "spec.llm.md")!;
    const build = (show: Record<string, unknown>) => () => pagePictures(repo, core, FEATURES, [{ ...spec, show }]);
    expect(build({ strip: [{ after: "## No such heading" }] })).toThrow(/has no arch fence between ## No such heading/);
    expect(build({ strip: [{ after: "## Start here: rooms first", change: [["no such text", "x"]] }] })).toThrow(
      /`no such text` is not written once/,
    );
    // A block under a later heading is not this section's, and a plan that stops compiling is named.
    expect(build({ strip: [{ after: "## The 7 rules that matter" }] })).toThrow(/and the next heading/);
    expect(build({ strip: [{ after: "## Start here: rooms first", change: [['plan "', 'plam "']] }] })).toThrow(
      /does not compile/,
    );
    // A height limit that would leave a sliver of a picture fails the build.
    expect(() => pagePictures(repo, core, FEATURES, [{ ...spec, fit: 60 }])).toThrow(/pixels wide; crop it/);
  });

  it("reads the last section's code block on a page with no newline at its end", () => {
    const page = "## One\n\n```arch\nplan\n```";
    for (const text of [page, `${page}\n`])
      expect(sectionOf(text, "## One")?.fences).toEqual([{ info: "arch", body: "plan\n" }]);
  });

  it("refuses a figure whose line is missing, or not one line, outside fenced code", () => {
    const fig = { id: "x/y", at: "Hello", html: "<figure></figure>" };
    expect(() => insertFigures("# T\n\nWorld\n", [fig], "x.md")).toThrow(/0 lines starting with "Hello"/);
    expect(() => insertFigures("Hello\n\nHello there\n", [fig], "x.md")).toThrow(/2 lines/);
    // A figure placed by `end` has no `at` in its row: the error says where its line comes from.
    expect(() => insertFigures("# T\n", [{ ...fig, end: true }], "x.md")).toThrow(/placed by `end`/);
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
    // Each line says met or not met in words a screen reader reads (the mark is aria-hidden), and
    // the one missed advice line says why.
    const said = intent.html.split('<span class="visually-hidden">').length - 1;
    expect(said).toBe(intent.checks!.length);
    expect(intent.checks!.some((c) => !c.pass && !c.gate)).toBe(true);
    expect(intent.html).toContain("kitchen and living room are one room");
  });

  it("shows the free wall stopping at its upper tick and the joined wall reaching 200 mm above its tick", () => {
    const svg = OUT.files["guide/wall-ends.svg"]!;
    expect(svg).toContain('x1="0" y1="0" x2="2200" y2="0"');
    // Both ticks are at y = 0. Each wall edge is 200 mm either side of its centreline.
    const vertices = /<path d="([^"]+)" fill="none"/.exec(svg)![1]!.split(" ");
    expect(vertices).toEqual(expect.arrayContaining(["-200,0", "200,0", "2000,-200", "2400,-200"]));
  });

  it("places the page's furniture lines in a plan where they are true as the page says: it lints clean", () => {
    const plan = read("docs/lessons/pages/placement.arch");
    // The published lesson must also be clean in standalone lint, including missing hosts.
    const found = [...compile(plan, { noCache: true }).diagnostics, ...lint(plan)].map((d) => d.code);
    expect(lintAfterCompile(plan)).toEqual([]);
    expect(found).not.toContain("W_FIXTURE_BACK_TO_ROOM");
    expect(found).not.toContain("W_FOOTPRINT_TRANSPOSED");
    expect(found).toEqual([]);
    // The bed's head is on the left wall, as the page says: rotate 270 puts its back on the left.
    const bed = describe(plan).furniture?.find((p) => p.category === "bed");
    expect(bed?.rotate).toBe(270);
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
    expect(run({ ...core, lintAfterCompile: () => [] }, FEATURES, one("says-no/no-window"))).toThrow(/raises nothing/);
    expect(run({ ...core, lintAfterCompile: () => [] }, FEATURES, one("common-mistakes/empty-bath"))).toThrow(
      /raises no W_ROOM_NO_FIXTURE/,
    );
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

  it("fails the build when a figure would claim a mark, a kept room or a reason it did not check", {
    timeout: 120_000,
  }, () => {
    const run = (c: Core, table: Entry[]) => () => pagePictures(repo, c, FEATURES, table);
    const one = (key: string) => PAGE_PICTURES.filter((e) => e.key === key);
    const entry = (key: string) => one(key)[0]!;
    const withCompile = (wrap: (src: string, opts: object | undefined) => ReturnType<typeof compile>) => ({
      ...core,
      compile: ((src: string, opts?: object) => wrap(src, opts)) as typeof compile,
    });

    // Every finding with a span marks something: hide the second room the unreachable figure marks.
    const unreachable = fenceAfter(read("docs/says-no.md"), "## A room nobody can reach", "arch static")!;
    const spans = lint(unreachable).flatMap((d) => (d.span ? [`${d.span.start}:${d.span.end}`] : []));
    expect(new Set(spans).size, "the unreachable plan marks two rooms").toBeGreaterThan(1);
    const last = spans[spans.length - 1]!;
    const hide = withCompile((src, opts) => {
      const out = compile(src, opts);
      return { ...out, svg: out.svg.split(` data-span="${last}"`).join("") };
    });
    expect(run(hide, one("unreachable"))).toThrow(
      new RegExp(`says-no/unreachable: W_\\w+ \\(${last}\\) points at nothing drawn`),
    );
    // The partition the drawing cannot label is exempt by name only, and only while it raises.
    const partition = entry("partition");
    const pShow = partition.show as { unmarked: string[]; outline?: string };
    expect(run(core, [{ ...partition, show: { ...pShow, unmarked: [] } }])).toThrow(
      /says-no\/partition: W_WALL_OUTSIDE_SHELL \(\d+:\d+\) points at nothing drawn/,
    );
    expect(run(core, [{ ...partition, show: { ...pShow, unmarked: [...pShow.unmarked, "W_NO_ENTRANCE"] } }])).toThrow(
      /show.unmarked names W_NO_ENTRANCE, which the plan does not raise/,
    );
    expect(run(core, [{ ...partition, caption: undefined }])).toThrow(/no caption says why/);
    const twice = {
      ...core,
      lintAfterCompile: (s: string) =>
        lintAfterCompile(s).flatMap((d) => (d.code === "W_WALL_OUTSIDE_SHELL" ? [d, d] : [d])),
    };
    expect(run(twice, [partition])).toThrow(/names W_WALL_OUTSIDE_SHELL, which the plan raises 2 times/);
    // A mark must put ink on what it points at: the opening's footprint has no stroke and no fill, so
    // without its outline the figure would show nothing in red.
    expect(run(core, [{ ...partition, show: { ...pShow, outline: undefined } }])).toThrow(
      /says-no\/partition: W_OPENING_LONGER_THAN_WALL \(\d+:\d+\) points only at shapes the mark puts no ink on/,
    );

    // The edit: a leaf of the locked room drawn differently after it, the rooms it changed drawn the
    // same, and a lock impact() reports not ok though it lists no violation.
    const before = fenceAfter(read("docs/from-an-image.md"), "## A worked example", "arch")!;
    const after = (applyLetOverride(before, "split", "3200") as { source: string }).source;
    const touched = withCompile((src, opts) => {
      const out = compile(src, opts);
      if (src !== after) return out;
      const fill = out.svg.indexOf(' fill="', out.svg.indexOf(' data-arch-id="r_main"'));
      const end = out.svg.indexOf('"', fill + 7);
      return { ...out, svg: `${out.svg.slice(0, fill)} fill="#000001${out.svg.slice(end)}` };
    });
    expect(run(touched, one("split"))).toThrow(/edit-one-room\/split: r_main is drawn differently after the edit/);
    const unchanged = withCompile((src, opts) => compile(src === after ? before : src, opts));
    expect(run(unchanged, one("split"))).toThrow(/edit-one-room\/split: r_\w+ is drawn the same after the edit/);
    const notOk = {
      ...core,
      impact: ((a: string, b: string, o: object) => {
        const r = impact(a, b, o);
        return { ...r, lock: { ...r.lock, ok: false } };
      }) as typeof impact,
    };
    expect(run(notOk, one("split"))).toThrow(/changes a locked element/);

    // The intent: a reason for another kind of line, or none, while an advice line is missed.
    const brief = entry("brief");
    const bShow = brief.show as { advice: { kind: string; why: string } };
    expect(run(core, [{ ...brief, show: { ...bShow, advice: { ...bShow.advice, kind: "reachable" } } }])).toThrow(
      /an advice line of kind adjacent is missed; the reason given is for reachable/,
    );
    const { advice: _a, ...noReason } = bShow;
    expect(run(core, [{ ...brief, show: noReason }])).toThrow(/an advice line is missed and the table says no reason/);
    // The reason says one room is both: the compiler's own reading of the two names decides it.
    const apart = {
      ...core,
      roomsMatchingConcept: ((c: string, rooms: never) =>
        c.startsWith("kitchen") ? [] : roomsMatchingConcept(c, rooms)) as typeof roomsMatchingConcept,
    };
    expect(run(apart, [brief])).toThrow(/no one room of docs\/lessons\/pages\/intent-flat\.arch is both/);
    // On an upper storey too: there `rooms` alone, the lowest storey's, does not hold it.
    const upstairs = {
      ...core,
      describe: ((s: string) => {
        const facts = describe(s);
        return { ...facts, rooms: [], levels: [{ rooms: [] }, { rooms: facts.rooms }] };
      }) as unknown as typeof describe,
    };
    expect(run(upstairs, [brief])).not.toThrow();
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

/**
 * The language reference (card RM9.246): an overview in the first screen, and a picture in the
 * sections that describe something drawn and had none (but Route and Per-element styles), drawn from
 * that section's own code where it has some.
 */
suite("pictures in the language reference (docs-site/page-pictures.mjs)", () => {
  const PAGE = "docs/language-reference.md";
  const page = read(PAGE);
  const figures = OUT.figures.filter((f) => f.page === PAGE);
  const entries = PAGE_PICTURES.filter((e) => e.page === PAGE);
  /** Words a reader with no technical background would have to look up (test/docs-features.test.ts's list). */
  const JARGON =
    /\b(AST|DSL|deterministic\w*|lint\w*|SVG|DXF|PDF|PNG|JSON|TXT|CLI|API|syntax|pars(e|er|ing)|compiler|render\w*|annotat\w*|diagnostic\w*|Markdown|HTML|MCP)\b/i;

  it("opens with one overview before the first section, loaded at once, its key in plain words", () => {
    const first = figures.filter((f) => f.first);
    expect(first.map((f) => f.id)).toEqual(["language-reference/overview"]);
    const f = first[0]!;
    const lines = page.split("\n");
    const at = lines.findIndex((l) => l.startsWith(f.at!));
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(lines.findIndex((l) => l.startsWith("## ")));
    // The first paragraph, then the picture: nothing else above it but the title.
    expect(lines.slice(0, at).filter((l) => l.trim()).length).toBeLessThanOrEqual(5);
    expect(f.html).not.toContain('loading="lazy"');
    expect(f.legend!.map((k) => k.word)).toEqual(["Rooms", "Furniture", "Walls", "Doors", "Windows", "Measurements"]);
    // Each colour once, and each drawn in the picture in that colour: as a fill for every key, as a
    // line too where the key's swatch has one.
    expect(new Set(f.legend!.map((k) => k.color)).size).toBe(6);
    const svg = OUT.files["language-reference/overview.svg"]!;
    for (const [i, k] of f.legend!.entries()) {
      expect(svg, k.word).toContain(`.key-${i} [fill]:not([fill="none"]):not(text){fill:${k.color};`);
      if (k.swatch !== "fill")
        expect(svg, k.word).toContain(`.key-${i} [stroke]:not([stroke="none"]){stroke:${k.color};`);
    }
    // Rooms are a tint only: no shape of theirs has a line of its own, so none runs across a doorway.
    expect(f.legend![0]!.swatch).toBe("fill");
    const rooms = svg.slice(svg.indexOf('<g class="key-0">'), svg.indexOf('<g class="key-1">'));
    expect(rooms).toContain('data-arch-kind="room"');
    expect(rooms.split("<text")[0]).not.toMatch(/ stroke="(?!none")/);
    // The key says what each colour looks like, not only its name, in plain words.
    for (const k of f.legend!) expect(k.shape, k.word).toBeTruthy();
    expect(f.html).toContain("Doors: the arcs");
    for (const s of [...f.legend!.map((k) => `${k.word}: ${k.shape}`), f.pictures[0]!.alt, f.caption ?? ""])
      expect(JARGON.exec(s)?.[0], s).toBeUndefined();
    expect(f.html).toContain('class="page-pictures__legend"');
    // Small enough for the picture and its key to sit in the first screen.
    const p = f.pictures[0]!;
    expect(f.fit).toBe(300);
    expect(f.html).toContain(`style="max-width:${Math.floor((300 * p.width) / p.height)}px"`);
  });

  it("shows no picture taller than 480 pixels, even at the docs text column's widest (688 pixels)", () => {
    for (const f of OUT.figures)
      for (const p of f.pictures) {
        const img = f.html.slice(f.html.indexOf(`src="${p.src}"`));
        const cap = /^[^>]*style="max-width:(\d+)px"/.exec(img);
        const shown = Math.min(688, cap ? Number(cap[1]) : 688);
        expect(shown, p.src).toBeGreaterThanOrEqual(200);
        expect((shown * p.height) / p.width, p.src).toBeLessThanOrEqual(f.fit ?? 480);
      }
    // The circulation walks keep the text's width: their point is the small clear-width numbers.
    const walks = OUT.figures.find((f) => f.id === "analysis/circulation")!;
    expect(walks.html).not.toContain("max-width");
    // Its alt text says a walk to each room from the one front door, and an everyday route.
    const { circulation, rooms } = describe(readFileSync("examples/studio.arch", "utf8"));
    expect(circulation?.rooms.map((r) => r.roomId).sort()).toEqual(rooms.map((r) => r.id).sort());
    expect(circulation?.rooms.some((r) => "entranceId" in r)).toBe(false);
    expect(circulation?.routes).toHaveLength(1);
  });

  it("puts every other picture in the section it shows, lazily, and draws a section's own code from its fence", () => {
    for (const e of entries.filter((x) => !x.first)) {
      const heading = e.section as string;
      const where = sectionOf(page, heading);
      expect(where, `${e.key}: ${heading}`).not.toBeNull();
      const fig = figures.find((f) => f.key === e.key)!;
      if (e.end) {
        // Last in its section: before the heading that follows, as the page writes it.
        expect(e.at, e.key).toBeUndefined();
        expect(fig.at, e.key).toBe(where!.lines[where!.end]);
        expect(where!.lines[where!.end], e.key).toMatch(/^#{2,3} /);
      } else {
        expect(fig.at).toBe(e.at);
        const at = where!.lines.findIndex((l, i) => i > where!.start && i < where!.end && l.startsWith(e.at!));
        expect(at, `${e.key}: ${e.at} is a line inside the section, not the heading after it`).toBeGreaterThan(
          where!.start,
        );
      }
      const code = e.show.code as { lang: string; has: string } | undefined;
      if (!code) continue;
      // What was drawn is the one fence that writes the table's line, inside the table's own wrapper.
      const hit = where!.fences.filter(
        (b) => b.info === code.lang && b.body.split("\n").some((l) => l.trim() === code.has),
      );
      expect(hit.length, e.key).toBe(1);
      const wrap = (e.show.wrap as string | undefined) ?? "{code}";
      let source = wrap.split("{code}").join(hit[0]!.body);
      for (const [was, now] of (e.show.change as Array<[string, string]> | undefined) ?? [])
        source = source.split(was).join(now);
      const { diagnostics } = compile(source, { noCache: true });
      expect(
        diagnostics.filter((d) => d.severity === "error"),
        e.key,
      ).toEqual([]);
    }
    // The figures stand where the table says, and only there: the canonical page keeps its bytes.
    const out = insertFigures(page, figures as Array<{ id: string; at: string; html: string }>, PAGE);
    expect(out.length).toBe(page.length + figures.reduce((n, f) => n + f.html.length + 2, 0));
  });

  it("shows what the alt texts say is drawn", () => {
    // The remodel: a dashed outline (the wall that comes down) and a wall filled solid (the new one).
    const remodel = OUT.files["language-reference/remodel.svg"]!;
    const walls = remodel.slice(
      remodel.indexOf('<g id="A-WALL"'),
      remodel.indexOf("</g>", remodel.indexOf('<g id="A-WALL"')),
    );
    expect(walls).toContain("stroke-dasharray");
    expect(walls).toMatch(/<path d="[^"]*" fill="#[0-9a-f]{6}" fill-rule/);
    // The sheet: auto-fit's scale, which the caption names, is the one describe() reports.
    const paper = entries.find((e) => e.key === "paper")!;
    const has = (paper.show.code as { has: string }).has;
    const body = sectionOf(page, paper.section as string)!.fences.find((b) =>
      b.body.split("\n").some((l) => l.trim() === has),
    )!.body;
    const [was, now] = (paper.show.change as Array<[string, string]>)[0]!;
    const sheet = describe(body.split(was).join(now)).sheet as { scale_denominator?: number; scale_auto?: boolean };
    expect([sheet.scale_denominator, sheet.scale_auto]).toEqual([50, true]);
    expect(figures.find((f) => f.id === "language-reference/paper")!.caption).toContain("1:50");
    // Its second picture is the scale box alone: the box's rect and the scale in it, framed close.
    const box = OUT.files["language-reference/paper.2.svg"]!;
    expect(box).toContain(">1:50</text>");
    const [, , w, h] = /viewBox="([^"]*)"/.exec(box)![1]!.split(" ").map(Number);
    expect(w! * h!).toBeLessThan(2000 * 400);
    expect(box.slice(0, box.indexOf(">"))).not.toMatch(/ (width|height)=/);
    // The column picture is one gallery: its four columns at least 12 px wide on a 342-px phone column.
    const column = OUT.files["language-reference/column.svg"]!;
    const cw = Number(/viewBox="[^ ]* [^ ]* ([^ ]*) /.exec(column)![1]);
    expect((600 * 342) / cw).toBeGreaterThanOrEqual(12);
  });

  it("fails the build when a picture's line, its marked element or its wrapper is gone", { timeout: 120_000 }, () => {
    const one = (key: string) => entries.filter((e) => e.key === key);
    const entry = one("section-mark")[0]!;
    // The line it goes before, missing from its section (here: named wrongly); the failure says
    // where to fix it.
    expect(() => pagePictures(repo, core, FEATURES, [{ ...entry, at: "- **The names** are" }])).toThrow(
      /language-reference\/section-mark: `- \*\*The names\*\* are` is not one line of ### Section mark/,
    );
    expect(() => pagePictures(repo, core, FEATURES, [{ ...entry, at: "- **The names** are" }])).toThrow(WHERE_TO_FIX);
    expect(WHERE_TO_FIX).toContain("docs-site/page-pictures.mjs");
    // The heading after the section is not a line of it: a figure last in a section says `end`.
    const column = one("column")[0]!;
    expect(() => pagePictures(repo, core, FEATURES, [{ ...column, at: "### Vertical circulation" }])).toThrow(
      /column: `### Vertical circulation` is not one line of ### Column/,
    );
    // The element it marks, no longer labelled in the drawing.
    const unlabelled = {
      ...core,
      compile: ((src: string, opts?: object) => {
        const out = compile(src, opts);
        return { ...out, svg: out.svg.split(' data-arch-kind="section"').join("") };
      }) as typeof compile,
    };
    expect(() => pagePictures(repo, unlabelled, FEATURES, [entry])).toThrow(
      /language-reference\/section-mark: the drawing has no section/,
    );
    // A wrapper that no longer compiles.
    const broken = {
      ...entry,
      show: { ...entry.show, wrap: (entry.show.wrap as string).replace("{code}}", "{code}") },
    };
    expect(() => pagePictures(repo, core, FEATURES, [broken])).toThrow(/Section mark.*does not compile/);
    // A wrapper that leaves the section's code out.
    expect(() =>
      pagePictures(repo, core, FEATURES, [{ ...entry, show: { ...entry.show, wrap: 'plan "x" {\n}\n' } }]),
    ).toThrow(/the wrapper must write \{code\} once/);
    // A fence picked by a line no fence of the section writes.
    expect(() =>
      pagePictures(repo, core, FEATURES, [
        { ...entry, show: { ...entry.show, code: { lang: "arch static", has: "section B (0,0)->(1,1) look east" } } },
      ]),
    ).toThrow(/has 0 `arch static` fences under ### Section mark.*writing `section B/);
    // A count the alt says that the mark does not pick.
    expect(() =>
      pagePictures(repo, core, FEATURES, [{ ...entry, show: { ...entry.show, mark: { kind: "section", count: 3 } } }]),
    ).toThrow(/section-mark: the mark picks 2 elements, not 3/);
    // A marked line the section's code does not write, and a key whose kind the plan does not draw.
    const curve = one("curve")[0]!;
    expect(() =>
      pagePictures(repo, core, FEATURES, [
        { ...curve, show: { ...curve.show, mark: { lines: ["dim radius rotunda"] } } },
      ]),
    ).toThrow(/does not write `dim radius rotunda` exactly once/);
    const overview = one("overview")[0]!;
    const legend = (overview.show.legend as Array<Record<string, string>>).map((k) =>
      k.word === "Doors" ? { ...k, kind: "column" } : k,
    );
    expect(() => pagePictures(repo, core, FEATURES, [{ ...overview, show: { ...overview.show, legend } }])).toThrow(
      /has no column/,
    );
    // A swatch that is not how the part is drawn: rooms are a tint, not a line.
    const lined = (overview.show.legend as Array<Record<string, string>>).map((k) =>
      k.word === "Rooms" ? { ...k, swatch: "line" } : k,
    );
    expect(() =>
      pagePictures(repo, core, FEATURES, [{ ...overview, show: { ...overview.show, legend: lined } }]),
    ).toThrow(/Rooms is drawn as fill; its swatch says line/);
    // The earth on the other side, the house outside its lot, walls of another status.
    const retaining = one("retaining")[0]!;
    expect(() =>
      pagePictures(repo, core, FEATURES, [
        { ...retaining, show: { ...retaining.show, relations: [["A-WALL", "below", "L-PLNT"]] } },
      ]),
    ).toThrow(/retaining: the drawing's A-WALL is not below its L-PLNT/);
    const lot = one("lot")[0]!;
    expect(() =>
      pagePictures(repo, core, FEATURES, [
        { ...lot, show: { ...lot.show, relations: [["C-PROP", "inside", "A-WALL"]] } },
      ]),
    ).toThrow(/lot: the drawing's C-PROP is not inside its A-WALL/);
    const remodel = one("remodel")[0]!;
    expect(() =>
      pagePictures(repo, core, FEATURES, [
        { ...remodel, show: { ...remodel.show, walls: { existing: 1, demolish: 1, new: 2 } } },
      ]),
    ).toThrow(/remodel: 2 new walls expected; describe\(\) lists 1 and the drawing draws 1/);
    // A gallery with another number of columns than the alt says, and a scale box that is not drawn.
    expect(() =>
      pagePictures(repo, core, FEATURES, [
        { ...column, show: { ...column.show, crop: { ...(column.show.crop as object), count: 5 } } },
      ]),
    ).toThrow(/column: the picture holds 4 marked elements, not 5/);
    const paper = one("paper")[0]!;
    expect(() =>
      pagePictures(repo, core, FEATURES, [{ ...paper, show: { ...paper.show, crop: { text: "1:100", pad: 40 } } }]),
    ).toThrow(/paper: the sheet has no one box drawing "1:100"/);
    // A figure last in a section that is the last on the page has no heading to stand before.
    const opening = one("opening")[0]!;
    expect(() => pagePictures(repo, core, FEATURES, [{ ...opening, section: "### Community packages" }])).toThrow(
      /opening: ### Community packages is the last section; it has no end to stand at/,
    );
  });
});
