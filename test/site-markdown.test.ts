/**
 * The raw-markdown copies of the hand-written docs pages (`/<route>.md`) are produced by
 * `docs-site/site-markdown.mjs`. Nothing else runs that transform before `docs:build`, so a
 * page edit that breaks it (an unresolvable `<ArchLive :src>`, a new component) would pass
 * `npm run check` and fail only at deploy time. This runs it over every SITE_PAGES row with the
 * real compiler and holds the contract: no throw, a real body, no markup left at a line start,
 * and the two pages whose copies once came out hollow keep their content.
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import {
  generatedNote,
  FOLD_CLASS as LIST_FOLD_CLASS,
  loadCommunity,
  PAGE_SURFACES,
  pictureCaption,
  templatedPage,
} from "../scripts/community-list.js";
import {
  applyLetOverride,
  compile,
  describe,
  EXPORT_FORMATS,
  extractArchBlocks,
  FIXTURE_FAMILY_MATERIALS,
  roomsMatchingConcept,
  impact,
  intentFromJson,
  lint,
  lintAfterCompile,
  parse,
  REL_DIRS,
  repair,
  THEMES,
  validateIntent,
} from "../src/index.js";
import * as coreModule from "../src/index.js";
import { stripHeaderComments } from "../docs-site/.vitepress/theme/strip-header-comments.js";
import { runArch } from "./helpers/cli.js";
import { mkTmp } from "./helpers/tmp.js";
// The same, for demos.mjs.
// @ts-expect-error plain .mjs module without declarations
import * as demosModule from "../docs-site/demos.mjs";
// @ts-expect-error plain .js module without declarations
import { planAt as planAtUntyped } from "../docs-site/.vitepress/theme/home-plan.js";
// Imported statically, not by a computed specifier like the two below, so that the local gate's
// import graph runs this file when words.mjs changes; its export is typed where it is used.
// @ts-expect-error plain .mjs module without declarations
import * as wordsModule from "../docs-site/words.mjs";
// The same, for features.mjs.
// @ts-expect-error plain .mjs module without declarations
import * as featuresModule from "../docs-site/features.mjs";
// The same, for page-pictures.mjs.
// @ts-expect-error plain .mjs module without declarations
import * as pagePicturesModule from "../docs-site/page-pictures.mjs";

const planAt = planAtUntyped as (source: string, state: { width: number; door: boolean }) => string;

// Plain `.mjs` modules (no declaration files): loaded by a computed specifier so the
// typechecker does not need to resolve them.
const SITE_MARKDOWN = "../docs-site/site-markdown.mjs";
const PERMALINK = "../scripts/gen-permalink.mjs";
const { siteMarkdown, dropFolds, FOLD_CLASS } = (await import(/* @vite-ignore */ SITE_MARKDOWN)) as {
  siteMarkdown: (src: string, deps: object) => string;
  dropFolds: (text: string, where?: string) => string;
  FOLD_CLASS: string;
};
const { encodePlanHash } = (await import(/* @vite-ignore */ PERMALINK)) as {
  encodePlanHash: (source: string) => string;
};
const THREE_D = "../docs-site/three-d.mjs";
type Asset3D = { name: string; source: string; poster: { png: string }; video: { mp4: string }; glb: { href: string } };
const { HOME_3D_PLAN, pageOrder, previewLines, threeDAssets } = (await import(/* @vite-ignore */ THREE_D)) as {
  HOME_3D_PLAN: string;
  previewLines: (repo: string) => { lead: string; title: string; rest: string; limits: string; download: string };
  threeDAssets: (repo: string) => Asset3D[];
  pageOrder: (assets: Asset3D[]) => Asset3D[];
};

const syncSrc = readFileSync("docs-site/sync-docs.mjs", "utf8");
const table = /const SITE_PAGES = \[([\s\S]*?)\n\];/.exec(syncSrc);
const pages = [...(table?.[1] ?? "").matchAll(/\["([^"]+)",\s*"([^"]*)"\]/g)].map((m) => m[1]!);

/** The plan count sync-docs passes as `exampleCount`: the rows of EXAMPLE_ROWS (card SR4c). Here it
 *  is only carried through the transform; test/docs-home-copy.test.ts holds sync-docs to that source. */
const EXAMPLE_ROWS = "../playground/scripts/example-rows.mjs";
const { readExampleRows } = (await import(/* @vite-ignore */ EXAMPLE_ROWS)) as {
  readExampleRows: (repo: string) => { name: string }[];
};
const EXAMPLE_COUNT = readExampleRows(process.cwd()).length;

suite("furnished flat community comparison", () => {
  const svg = readFileSync("docs-site/public/community/furnished-flat-mep.svg", "utf8");

  // The docs home (components/BuiltWith.vue) and /extend (components/PackageCards.vue) show the
  // picture with the alt registered in site-shared/community.json (card RM9.241), which the README
  // carries too; the playground keeps its own copy of the sentence.
  it.each(["README.md", "site-shared/community.json", "playground/index.html"])(
    "%s credits the package and states its limits in the image alt text",
    (path) => {
      const page = readFileSync(path, "utf8");
      const img = [...page.matchAll(/<img\b[^>]*>/g)].find(([tag]) =>
        /src="[^"]*\/furnished-flat-mep\.(svg|webp)"/.test(tag),
      );
      const alt = img
        ? /alt="([^"]+)"/.exec(img[0])?.[1]
        : (JSON.parse(page) as { community: { picture: { src: string; alt: string } | null }[] }).community.find(
            (e) => e.picture?.src === "/community/furnished-flat-mep.svg",
          )?.picture?.alt;
      for (const phrase of [
        "archlang-mep",
        "bytesCaleb",
        "independent community package",
        "not reviewed by ArchLang's maintainers",
        "not a compliance check",
      ]) {
        expect(alt).toContain(phrase);
      }
    },
  );

  it("prints the service sheet credit and limits inside the SVG", () => {
    const text = [...svg.matchAll(/<text\b[^>]*>([^\n]*)<\/text>/g)].map(([, body]) =>
      body!.replace(/<\/?tspan\b[^>]*>/g, ""),
    );
    expect(text).toContain("Electrical (preliminary) — archlang-mep");
    expect(text).toContain("Plumbing (preliminary) — archlang-mep");
    expect(text).toContain(
      "Electrical and plumbing sheets drawn by archlang-mep 0.2.0 (bytesCaleb, MIT), an independent community package. Not reviewed by ArchLang's maintainers. Not a compliance check. Preliminary, for discussion only.",
    );
    expect(svg).not.toMatch(/DRAWN BY|ROOM SCHEDULE|Circuit schedule|Fixtures connected/);
  });

  it("embeds the current ArchLang floor plan", async () => {
    const tool = "../tools/compose-mep-example.mjs";
    const { composePanel } = (await import(/* @vite-ignore */ tool)) as {
      composePanel: (sheet: string, index: number) => string;
    };
    const result = compile(readFileSync("examples/furnished-flat.arch", "utf8"));
    expect(result.errors).toEqual([]);
    const panel = composePanel(result.svg, 0);
    expect(svg, "Rerun tools/compose-mep-example.mjs to refresh the ArchLang panel.").toContain(
      `<!-- ArchLang panel -->\n${panel}\n<!-- End ArchLang panel -->`,
    );
  });
});

/** The home hero's plan as sync-docs injects it (HOME_PROOFS.hero), with a stand-in link. */
const HERO = {
  id: "home-plan",
  source: readFileSync("docs/lessons/jobs/home-plan.arch", "utf8").replace(/\r\n/g, "\n"),
  link: "https://playground.archlang.uk/#z=stand-in",
};

/** The /words cards sync-docs injects, from the same derivation (docs-site/words.mjs) on this core. */
type WordCard = {
  word: string;
  sentence: string;
  alt: string;
  show: string;
  picture: { src: string };
  source?: string;
  message?: string;
  formats?: Array<{ id: string; name: string }>;
};
const { wordsPage } = wordsModule as unknown as {
  wordsPage: (repo: string, core: object) => { cards: WordCard[] };
};
const WORDS = wordsPage(process.cwd(), { compile, describe, lint, EXPORT_FORMATS });

/** The /features tiles sync-docs injects, from the same derivation (docs-site/features.mjs) on this core. */
type FeatureCard = {
  title: string;
  sentence: string;
  link: { href: string; text: string };
  pictures: Array<{ src: string; alt: string; caption?: string }>;
  code?: { lang: string; text: string };
  message?: string;
  facts?: { rooms: Array<{ label: string; area: string }>; total: string; counts: string };
  formats?: Array<{ id: string; name: string }>;
  lines?: { lead: string; rest: string; limits: string };
};
const { featuresPage } = featuresModule as unknown as {
  featuresPage: (repo: string, core: object) => { cards: FeatureCard[] };
};
const FEATURES = featuresPage(process.cwd(), {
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

/** The simulated demos sync-docs injects (docs-site/demos.mjs), the command line run in-process. */
const { demosPage } = demosModule as unknown as {
  demosPage: (
    repo: string,
    core: object,
    run: (argv: string[], cwd: string) => Promise<{ status: number | null; stdout: string; stderr: string }>,
  ) => Promise<{ demos: Record<string, { label: string }> }>;
};
const DEMOS = await demosPage(process.cwd(), coreModule, (argv, cwd) => runArch(argv, { cwd }));

/** The content pages' figures sync-docs places, from the same derivation (docs-site/page-pictures.mjs). */
type Figure = { id: string; pictures: Array<{ src: string; alt: string; caption?: string }>; caption?: string };
const { pagePictures } = pagePicturesModule as unknown as {
  pagePictures: (repo: string, core: object, features: object) => { figures: Figure[] };
};
const PAGE_PICTURES = pagePictures(
  process.cwd(),
  {
    compile,
    describe,
    lintAfterCompile,
    impact,
    applyLetOverride,
    validateIntent,
    intentFromJson,
    roomsMatchingConcept,
    FIXTURE_FAMILY_MATERIALS,
  },
  FEATURES,
);

/** A name as Markdown text: its `_` and `*` are not emphasis. */
const literal = (s: string): string => s.replace(/[\\*_`]/g, "\\$&");

const render = (src: string, more: object = {}): string =>
  siteMarkdown(src, {
    repo: process.cwd(),
    compile,
    lint,
    encodePlanHash,
    levelSvgName: (name: string, level: number) => `${name}.L${level}.svg`,
    playground: "https://playground.archlang.uk",
    exampleCount: EXAMPLE_COUNT,
    hero: HERO,
    words: WORDS,
    features: FEATURES,
    demos: DEMOS,
    pagePictures: PAGE_PICTURES,
    ...more,
  });

suite("siteMarkdown over every SITE_PAGES row", () => {
  it("finds the six hand-written pages", () => {
    expect(pages.length).toBeGreaterThanOrEqual(6);
  });

  for (const src of pages) {
    it(`${src} renders to plain markdown`, () => {
      const md = render(src);
      expect(md.trim().length).toBeGreaterThan(200);
      expect(md.startsWith("# ")).toBe(true);
      expect(md).not.toMatch(/^\s/);
      // No markup at a line start outside the fenced sources (which legitimately hold `<`).
      const prose = md.replace(/```[\s\S]*?```/g, "");
      expect(prose).not.toMatch(/^<[A-Za-z/]/m);
      expect(prose).not.toContain("<script");
    });
  }

  it("the /embed copy names the core's real version, never the placeholder", () => {
    const md = render("docs-site/embed.md");
    const version = JSON.parse(readFileSync("package.json", "utf8")).version as string;
    expect(md).toContain(`https://cdn.jsdelivr.net/npm/@chanmeng666/archlang@${version}/+esm`);
    expect(md).not.toContain("%ARCHLANG_VERSION%");
  });

  it("the /embed copy carries the figure the page places, as a picture with its alt text", () => {
    const md = render("docs-site/embed.md");
    const fig = PAGE_PICTURES.figures.find((f) => f.id === "embed/element");
    expect(fig?.pictures.length).toBeGreaterThan(0);
    for (const p of fig?.pictures ?? []) expect(md).toContain(`![${p.alt}](${p.src})`);
    expect(md).not.toContain("<PagePictures");
  });

  // A fixture of its own: whether site-shared/jobs.json uses the field today does not matter here.
  it("names the author of an example whose job says whose it is, and only there", () => {
    const { jobs, notFor } = JSON.parse(readFileSync("site-shared/jobs.json", "utf8"));
    const people = JSON.parse(readFileSync("site-shared/community.json", "utf8"));
    const e = people.community[0];
    const url = "https://archlang.uk/x";
    const withAuthor = (authorOf: string) => ({
      notFor,
      jobs: [
        {
          ...jobs[0],
          examples: [
            { text: "Theirs", url, authorOf },
            { text: "Ours", url },
          ],
          community: [],
        },
        ...jobs.slice(1),
      ],
    });
    const md = render("docs-site/index.md", { jobs: withAuthor(e.name) });
    expect(md).toContain(`- [Theirs](${url}) by ${literal(e.author)}\n- [Ours](${url})\n`);
    expect(() => render("docs-site/index.md", { jobs: withAuthor("nobody") })).toThrow(
      '"Theirs" names nobody, which is not in community.json',
    );
  });

  it("the /use-cases copy carries every field of the five jobs, steps included", () => {
    const md = render("docs-site/use-cases.md");
    const { jobs, notFor } = JSON.parse(readFileSync("site-shared/jobs.json", "utf8"));
    const people = JSON.parse(readFileSync("site-shared/community.json", "utf8"));
    expect(md.startsWith("# What it's for\n\n")).toBe(true);
    const starts = jobs.map((j: { title: string }) => md.indexOf(`\n## ${j.title}\n`));
    for (const [i, job] of jobs.entries()) {
      expect(starts[i], job.id).toBeGreaterThan(i ? starts[i - 1] : 0);
      const part = md.slice(starts[i], starts[i + 1]);
      expect(part, job.id).toContain(`\n\n${job.who}\n\n![${job.picture.alt}](${job.picture.src})\n\n${job.gets}\n`);
      const at = job.steps.map((s: { text: string }, n: number) => part.indexOf(`\n${n + 1}. ${s.text}`));
      expect(Math.min(...at), job.id).toBeGreaterThan(part.indexOf("\nStep by step:\n"));
      for (const s of job.steps) {
        if (s.link) expect(part, job.id).toContain(`[${s.link.text}](${s.link.url})`);
        // The text to type is whole, in a fence of its own inside its step.
        const typed = part.replaceAll("\n   ", "\n");
        if (s.code) expect(typed, job.id).toContain(`\n\`\`\`text\n${s.code}\n\`\`\`\n`);
      }
      for (const l of [...job.examples, ...job.start]) expect(part, job.id).toContain(`- [${l.text}](${l.url})`);
      for (const name of job.community) {
        const e = people.community.find((x: { name: string }) => x.name === name);
        const said = `(${e.licence}, independent ${e.tier}, not reviewed)`;
        expect(part, name).toContain(`[${literal(name)}](${e.page}) by ${literal(e.author)} ${said}`);
      }
      expect(part, job.id).toContain(`**Limit.** ${job.limit}`);
    }
    expect(md.split(people.communityNote)).toHaveLength(2);
    expect(md).toContain(`${people.communityNote}\n\n${notFor}\n`);
    // The agent's fold is the home page's.
    expect(md).not.toContain("How an agent uses it");
  });

  it("the home copy carries the hero and every section, in the page's order", () => {
    const md = render("docs-site/index.md");
    const file = JSON.parse(readFileSync("site-shared/doors.json", "utf8"));
    const opening =
      "# Floor plans your AI can write, and you can check.\n\nA declarative language for floor plans.\n\n";
    const who = `[${JSON.parse(readFileSync("site-shared/jobs.json", "utf8")).whoFor}](/use-cases)`;
    expect(md.startsWith(`${opening}${file.canonicalLine}\n\n${who}\n\n`)).toBe(true);
    // The headline is printed once.
    expect(md.split(file.headline)).toHaveLength(2);
    // Both primaries, with their doors.json values.
    expect(md).toContain("**Use it in ChatGPT:**");
    expect(md).toContain(file.doors.chatgpt.url);
    expect(md).toContain("**Copy the prompt for your agent:**");
    expect(md).toContain(file.agentPrompt.join("\n"));
    // D4: the proof line, N derived the way sync-docs derives it.
    expect(md).toContain(
      `${EXAMPLE_COUNT} example plans, every one compiled and checked in CI · SVG · PDF · DXF · PNG · MIT`,
    );
    // The three ways on: the first moves the plan, so the copy says what to change and what comes back.
    expect(md).toContain("[Ask your AI for one](/start) · [Put it in your product](/javascript)");
    expect(md).toContain("Change the width of the living room, 3600 mm,");
    const shown = stripHeaderComments(HERO.source);
    expect(shown.startsWith('plan "')).toBe(true);
    expect(md).toContain(`\`\`\`arch\n${shown.trimEnd()}\n\`\`\``);
    const without = planAt(shown, { width: 3600, door: false });
    expect(md).toContain(`Take out the bedroom door and ArchLang says:\n\n> ${lint(without)[0]!.message}\n`);
    expect(md).toContain(`[Open this plan in the Playground](${HERO.link})`);
    const sections = [
      "## What it's for",
      "## How it works",
      "## Why it exists",
      "## Same source, plan and 3D preview",
      "## Built with ArchLang",
      "## Plans written in ArchLang",
      "## What it is, and what it isn't",
      "## Start here",
      "## Topics",
    ];
    const at = sections.map((h) => md.indexOf(h));
    for (const [i, pos] of at.entries()) expect(pos, sections[i]).toBeGreaterThan(0);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    // The five jobs: every field of jobs.json, each project's author and licence, and `notFor`.
    const { jobs, notFor } = JSON.parse(readFileSync("site-shared/jobs.json", "utf8"));
    const people = JSON.parse(readFileSync("site-shared/community.json", "utf8"));
    const band = md.slice(md.indexOf("## What it's for"), md.indexOf("## How it works"));
    const starts = jobs.map((j: { title: string }) => band.indexOf(`### ${j.title}\n`));
    expect(starts).toHaveLength(5);
    expect([...starts].sort((a: number, b: number) => a - b)).toEqual(starts);
    for (const [i, job] of jobs.entries()) {
      expect(starts[i], job.id).toBeGreaterThan(0);
      const card = band.slice(starts[i], starts[i + 1]);
      expect(card, job.id).toContain(`![${job.picture.alt}](${job.picture.src})\n\n${job.gets}\n`);
      for (const l of [...job.examples, ...job.start]) {
        const author = people.community.find((x: { name: string }) => x.name === l.authorOf)?.author;
        const by = author ? ` by ${literal(author)}` : "";
        expect(card, job.id).toContain(`- [${l.text}](${l.url})${by}\n`);
      }
      for (const name of job.community) {
        const e = people.community.find((x: { name: string }) => x.name === name);
        expect(card, name).toContain(`[${literal(name)}](${e.page}) by ${literal(e.author)} (${e.licence})`);
      }
      if (job.community.length > 0) expect(card, job.id).toContain(`. ${job.communityUse}\n`);
      expect(card, job.id).toContain(`**Limit.** ${job.limit}`);
    }
    // The independence note once, for every project above it.
    expect(band.trimEnd().endsWith(`${people.communityNote}\n\n${notFor}`)).toBe(true);
    expect(band.split(people.communityNote)).toHaveLength(2);
    expect(band).not.toContain(people.entryNote);
    // What the two dropped bands said that is still useful, in the first job.
    const app = band.slice(starts[0], starts[1]);
    expect(app).toContain("#### How an agent uses it");
    expect(app).toMatch(/describe city-apartment\.arch --json\n\{ "rooms": \d+,/);
    expect(app).toContain("[one-page spec](/spec)");
    // Why it exists opens on doors.json's line; the last band is every way in.
    expect(md).toContain(`## Why it exists\n\n${file.whyLine}\n\n- **Exact.**`);
    const start = md.slice(md.indexOf("## Start here"), md.indexOf("## Topics"));
    expect(start.match(/^### /gm)).toHaveLength(file.order.docsHome.length);
    expect(start).toContain(file.doors.claudeai.url);
    expect(md).toContain("**Limits.** Plan drawings only");
    expect(md).toMatch(
      /\[!\[[^\]]*independent community package[^\]]*\]\(\/community\/furnished-flat-mep\.svg\)\]\(\/extend#community-packages\)/,
    );
    expect(md).toMatch(
      /Draw \[stairs\]\([^)]+\) across \[several floors\]\([^)]+\) and enter lengths in \[feet and inches\]\([^)]+\)\./,
    );
    // How: the four step tiles in HowSteps.vue's order (titles and bodies, RM9.236 (3)), then the
    // formats line with its PNG nuance.
    const how = md.slice(md.indexOf("## How it works"), md.indexOf("## Why it exists"));
    const howVue = readFileSync("docs-site/.vitepress/theme/HowSteps.vue", "utf8");
    const steps = [...howVue.matchAll(/title: "([^"]+)",\s*body: "([^"]+)",/g)].map((m) => [m[1]!, m[2]!]);
    expect(steps).toHaveLength(4);
    for (const [i, [t, b]] of steps.entries()) {
      expect(how).toContain(`${i + 1}. **${t}.** ${b}`);
    }
    expect(how).toContain("or PNG with one optional download");
    // The link line under the formats, to the words in pictures.
    expect(how).toContain("[New to these words? See them in pictures →](/words)");
    // And the one beside it, to what it can do in pictures.
    expect(how).toContain("[See what it can do, in pictures →](/features)");
    // Built with ArchLang: between the 3D band and the gallery, every community.json entry with its author,
    // the note verbatim, and the listings.
    const community = JSON.parse(readFileSync("site-shared/community.json", "utf8"));
    const built = md.slice(md.indexOf("## Built with ArchLang"), md.indexOf("## Plans written in ArchLang"));
    expect(built.length).toBeGreaterThan(0);
    for (const e of community.community)
      expect(built).toContain(`- [${literal(e.name)}](${e.page}) by ${literal(e.author)}: `);
    expect(built).toContain(community.communityNote);
    expect(built).toContain(`[Add your project](${community.criteria})`);
    expect(built).toContain(`[ChatGPT](${file.doors.chatgpt.url})`);
    expect(built).toMatch(/\[Open VSX\]\(https:\/\/open-vsx\.org\//);
    // RM9.237 listings: Claude directory, Glama MCP, Show HN, Zenodo preprint.
    expect(built).toContain("[Claude directory](https://claude.ai/directory/archlang)");
    expect(built).toContain("[MCP on Glama](https://glama.ai/mcp/servers/ChanMeng666/archlang)");
    expect(built).toContain("[Show HN](https://news.ycombinator.com/item?id=50706368)");
    expect(built).toContain("[Zenodo preprint](https://doi.org/10.5281/zenodo.22950936) (Not peer-reviewed)");
    // The picture appears once on the home copy: in the Built with band, no longer in is/isn't.
    expect(md.split("(/community/furnished-flat-mep.svg)").length - 1).toBe(1);
    expect(built).toContain("(/community/furnished-flat-mep.svg)");
    // The gallery's cards carry 3D posters, so its section ends on the 3D limits line (HomeGallery.vue).
    const gallery = md.slice(
      md.indexOf("## Plans written in ArchLang"),
      md.indexOf("## What it is, and what it isn't"),
    );
    expect(gallery.trimEnd().endsWith(previewLines(process.cwd()).limits)).toBe(true);
    expect(md.length).toBeGreaterThan(5000);
  });

  it("the home copy's 3D band: the package's lines, the plan beside its poster, the replay and a link opening in 3D", () => {
    const md = render("docs-site/index.md");
    const lines = previewLines(process.cwd());
    const band = md.slice(md.indexOf(`## ${lines.title}\n`), md.indexOf("## Built with ArchLang"));
    expect(band.length).toBeGreaterThan(0);
    // After the hero and its playground link.
    expect(md.indexOf(`[Open this plan in the Playground](${HERO.link})`)).toBeLessThan(md.indexOf(band));
    const a = threeDAssets(process.cwd()).find((x) => x.name === HOME_3D_PLAN)!;
    expect(band).toContain(lines.rest);
    expect(band).toContain(lines.limits);
    expect(band).toContain(`(/examples/${a.name}.svg)`);
    expect(band).toContain(`(${a.poster.png})`);
    expect(a.video, "the home band's plan has a replay").not.toBeNull();
    expect(band).toContain(`(${a.video!.mp4})`);
    const link = /\[Open in Playground \(3D\) ↗\]\((https:\/\/playground\.archlang\.uk\/#z=([A-Za-z0-9_-]+)&3d)\)/.exec(
      band,
    );
    expect(link, "the band's playground link, with &3d").toBeTruthy();
    expect(link![2]).toBe(
      // The file the manifest names: a showcase plan since card SR4.
      encodePlanHash(readFileSync(a.source, "utf8").replace(/\r\n/g, "\n").trimEnd()),
    );
    expect(band).toContain("[What the 3D preview shows →](/3d)");
  });

  it("the /3d copy carries both lines and every plan of the 3D manifest, each beside its drawing", () => {
    const md = render("docs-site/3d.md");
    const lines = previewLines(process.cwd());
    expect(md).toContain(`**${lines.lead}** ${lines.rest} ${lines.download}`);
    expect(md).toContain(lines.limits);
    // In the page's order (three-d.mjs `pageOrder`: the home band's plan first; card SR4).
    const assets = pageOrder(threeDAssets(process.cwd()));
    // Every sized GLB link, read with a fixed pattern (no pattern built from a path).
    const glbLinks = [...md.matchAll(/\[Download GLB \(\d+ kB\)\]\(([^)\s]+)\)/g)].map((m) => m[1]);
    const at = assets.map((a) => md.indexOf(`### ${a.name}.arch\n`));
    for (const [i, pos] of at.entries()) expect(pos, assets[i]!.name).toBeGreaterThan(0);
    expect([...at].sort((x, y) => x - y)).toEqual(at);
    for (const a of assets) {
      expect(md).toContain(`(/examples/${a.name}.svg)`);
      expect(md).toContain(`(${a.poster.png})`);
      // A plan published without a replay (video: false) has no MP4 link.
      if (a.video) expect(md).toContain(`[Play the replay (MP4)](${a.video.mp4})`);
      else {
        const section = md.slice(md.indexOf(`### ${a.name}.arch`)).split("### ")[1] ?? "";
        expect(section, `${a.name}: no replay link`).not.toContain("Play the replay");
      }
      expect(glbLinks, `${a.name}: a [Download GLB (N kB)] link to its GLB`).toContain(a.glb.href);
      expect(md).toMatch(/\[Open in Playground \(3D\) ↗\]\(https:\/\/playground\.archlang\.uk\/#z=[A-Za-z0-9_-]+&3d\)/);
    }
  });

  it("the /features copy carries every tile as a heading, then its pictures, its sentence and its link", () => {
    const md = render("docs-site/features.md");
    const at = FEATURES.cards.map((c) => md.indexOf(`\n## ${c.title}\n`));
    for (const [i, pos] of at.entries()) expect(pos, FEATURES.cards[i]!.title).toBeGreaterThan(0);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    for (const [i, c] of FEATURES.cards.entries()) {
      const section = md.slice(at[i]!, at[i + 1] ?? md.length);
      expect(section.split("![").length - 1, `${c.title}: its pictures`).toBe(c.pictures.length);
      for (const p of c.pictures) expect(section).toContain(`![${p.alt}](${p.src})`);
      const last = c.pictures[c.pictures.length - 1]!.src;
      expect(section.indexOf(c.sentence), `${c.title}: the sentence after the pictures`).toBeGreaterThan(
        section.indexOf(last),
      );
      expect(section).toContain(`[${c.link.text} →](${c.link.href})`);
      if (c.code) expect(section).toContain(c.code.text);
      if (c.message) expect(section).toContain(`> ${c.message}`);
      for (const r of c.facts?.rooms ?? []) expect(section).toContain(`- ${r.label}: ${r.area}`);
      if (c.facts) expect(section).toContain(c.facts.counts);
      for (const f of c.formats ?? []) expect(section).toContain(`- ${f.id.toUpperCase()}: ${f.name}`);
      if (c.lines) expect(section).toContain(c.lines.limits);
    }
    expect(md).not.toContain("<FeatureCards");
    expect(md).toContain("[Get a floor plan from your AI →](/start)");
    expect(md).toContain("](/extend)");
  });

  it("the /mcp, /vs-code and /agents copies carry their demo as text, labelled a demo, under the opening", () => {
    for (const [src, key] of [
      ["docs-site/mcp.md", "chat"],
      ["docs-site/vs-code.md", "editor"],
      ["docs-site/agents.md", "cli"],
    ] as const) {
      const md = render(src);
      const at = md.indexOf(`**Demo: ${DEMOS.demos[key]!.label.toLowerCase()}.**`);
      expect(at, src).toBeGreaterThan(0);
      expect(md.indexOf("\n## "), src).toBeGreaterThan(at);
      expect(md).not.toContain("<SimDemo");
    }
  });

  it("the /words copy carries every word as a heading, then its picture and its sentence, in order", () => {
    const md = render("docs-site/words.md");
    const at = WORDS.cards.map((c) => md.indexOf(`\n## ${c.word}\n`));
    for (const [i, pos] of at.entries()) expect(pos, WORDS.cards[i]!.word).toBeGreaterThan(0);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    for (const [i, c] of WORDS.cards.entries()) {
      const section = md.slice(at[i]!, at[i + 1] ?? md.length);
      expect(section.split("![").length - 1, `${c.word}: one picture`).toBe(1);
      expect(section).toContain(`![${c.alt}](${c.picture.src})`);
      expect(section.indexOf(c.sentence), `${c.word}: the sentence after the picture`).toBeGreaterThan(
        section.indexOf(c.picture.src),
      );
      if (c.message) expect(section).toContain(`> ${c.message}`);
      for (const f of c.formats ?? []) expect(section).toContain(`- ${f.id.toUpperCase()}: ${f.name}`);
    }
    // The source text once, on its own card; the compile card's copy of it is a picture.
    const source = WORDS.cards.find((c) => c.show === "source")!.source!;
    expect(md.split(`\`\`\`arch\n${source}\n\`\`\``).length - 1).toBe(1);
    expect(md).toContain("[Get a floor plan from your AI →](/start)");
  });

  it("the /examples copy carries every feature sheet, moved there from the home page", () => {
    const md = render("docs-site/examples.md");
    const cards = readFileSync("docs-site/.vitepress/theme/SheetGrid.vue", "utf8").match(/\bno: "A-\d+"/g) ?? [];
    expect(cards.length).toBeGreaterThan(0);
    expect((md.match(/^### A-\d+ · /gm) ?? []).length).toBe(cards.length);
  });

  it("the /start copy carries every door in doors.json's start order, each with its value", () => {
    const md = render("docs-site/start.md");
    const file = JSON.parse(readFileSync("site-shared/doors.json", "utf8"));
    const copy = JSON.parse(readFileSync("docs-site/.vitepress/theme/door-copy.json", "utf8"));
    const order = file.order.start as string[];
    const at = order.map((id, i) => md.indexOf(`## ${i + 1} ${copy[id].heading}`));
    for (const [i, pos] of at.entries()) expect(pos, order[i]).toBeGreaterThan(0);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    for (const url of [file.doors.playground.url, file.doors.chatgpt.url, file.doors.claudeai.url]) {
      expect(md).toContain(url);
    }
    expect(md).toContain(file.agentPrompt.join("\n"));
    expect(md).toContain(file.doors.vscode.marketplace);
    expect(md).toContain("https://youtu.be/");
  });

  it("the /extend copy carries every card's facts, the picture, both tables and the developer section", () => {
    const md = render("docs-site/extend.md");
    const c = JSON.parse(readFileSync("site-shared/community.json", "utf8"));
    const cards = md.slice(md.indexOf("## Community packages"), md.indexOf("### The archlang-mep sheets"));
    // Each card's own picture, linked to its full-size file, with how it was made.
    for (const e of c.community) {
      const p = e.picture;
      expect(cards, e.name).toContain(p ? `\n  [![${p.alt}](${p.src})](${p.src})\n` : `\n  ${c.noPicture}`);
      if (p) expect(cards, e.name).toContain(`How the picture was made: Made with ${p.made.with}.`);
    }
    for (const e of c.community) {
      const line = cards
        .split("\n")
        .find((l: string) => l.startsWith(`- [${literal(e.name)}](${e.page}) by ${literal(e.author)}: `));
      expect(line, e.name).toBeDefined();
      const where =
        e.page === e.source ? [`[Source code on ${e.on}](${e.source})`] : [`[${e.on}](${e.page})`, `(${e.source})`];
      for (const v of [e.what, `Free to use (${e.licence} licence)`, ...where, c.entryNote, "How to start: "])
        expect(line, `${e.name}: ${v}`).toContain(v);
    }
    const own = md.slice(md.indexOf("## ArchLang packages"), md.indexOf("## The full list"));
    for (const e of c.official) {
      expect(own, e.name).toContain(`- [${e.name}](${e.page}): ${e.what}`);
      if (e.external) {
        expect(own).toContain(`![${e.picture.alt}](${e.picture.src})`);
        expect(own).toContain(e.picture.made.with);
        expect(own).toContain(e.use);
        expect(own).not.toContain(c.entryNote);
      }
    }
    // The fold's chrome goes, both tables stay; the version is the core's, never the token.
    expect(md).not.toMatch(/<\/?(details|summary)\b/);
    expect(md).toContain("| Project | By | What it does | Start | Where | Listed as | Licence |");
    expect(md).toContain("| Package | What it does | Start | Licence |");
    const version = JSON.parse(readFileSync("package.json", "utf8")).version as string;
    expect(md).toContain(`Checked against \`@chanmeng666/archlang\`\n${version};`);
    expect(md).not.toContain("%ARCHLANG_VERSION%");
    expect(md.indexOf("## For developers")).toBeGreaterThan(md.indexOf("## The full list"));
    expect(md).toContain("### Without a fork");
    // The generated page's first-line note is for editors: not in the copy.
    expect(readFileSync("docs-site/extend.md", "utf8").startsWith("<!-- Generated by")).toBe(true);
    expect(md).not.toContain("Generated by");
  });

  it("drops a generated page's note from the copy also where it follows frontmatter", () => {
    // gen:doors puts the note after a leading frontmatter block (which must stay on line 1); the copy
    // drops the frontmatter first, then the note. A page in a scratch repository with the data files
    // siteMarkdown reads for every page.
    const surface = PAGE_SURFACES[0]!;
    const template = `---\ntitle: X\n---\n<script setup>\nimport A from "./a.vue";\n</script>\n\n# T\n\n<!-- community:start -->\n<!-- community:end -->\n\n## For developers\n`;
    const page = templatedPage(surface, template, loadCommunity());
    expect(page.startsWith(`---\ntitle: X\n---\n${generatedNote(surface.template)}\n<script setup>`)).toBe(true);
    const repo = mkTmp("archlang-note-");
    try {
      for (const f of ["site-shared", "docs-site/.vitepress/theme/door-copy.json"]) {
        mkdirSync(dirname(join(repo, f)), { recursive: true });
        cpSync(f, join(repo, f), { recursive: true });
      }
      writeFileSync(join(repo, "package.json"), '{ "version": "0.0.0" }\n');
      writeFileSync(join(repo, "page.md"), page);
      const md = siteMarkdown("page.md", {
        repo,
        compile,
        lint,
        encodePlanHash,
        levelSvgName: () => "",
        playground: "",
        exampleCount: 0,
        hero: HERO,
      });
      expect(md).not.toContain("Generated by");
      expect(md).not.toContain("title: X");
      expect(md.trimStart().startsWith("# T\n")).toBe(true);
    } finally {
      rmSync(repo, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it("the /index.md and /extend.md copies show each community picture once, with its registered alt", () => {
    const c = loadCommunity();
    const home = render("docs-site/index.md");
    const extend = render("docs-site/extend.md");
    const count = (text: string, needle: string) => text.split(needle).length - 1;
    for (const e of c.community) {
      const p = e.picture;
      if (!p) continue;
      for (const [route, md] of [
        ["/index.md", home],
        ["/extend.md", extend],
      ] as const) {
        expect(count(md, `![${p.alt}](${p.src})`), `${route}: ${e.name}`).toBe(1);
        // Shown once: every other mention of the file is a link to it (/extend's full-size link).
        expect(count(md, `](${p.src})`) - count(md, `)](${p.src})`), `${route}: ${e.name}`).toBe(1);
      }
      // The home tile's caption, worded as the README's, on the line under its picture.
      expect(
        count(home, `(/extend#community-packages)\n  ${literal(pictureCaption(c, e))}\n`),
        `/index.md: ${e.name}`,
      ).toBe(1);
    }
  });

  it("a planted entry with no picture reads 'no picture' in both copies", () => {
    const c = loadCommunity();
    // Its name holds underscores, which Markdown could read as emphasis.
    const gone = { ...c.community[1]!, name: "arch_new_tools" };
    const planted = { ...c, community: c.community.map((e, i) => (i === 1 ? { ...gone, picture: null } : e)) };
    const repo = mkTmp("archlang-no-picture-");
    try {
      for (const f of [
        "site-shared",
        "docs-site/.vitepress/theme/door-copy.json",
        "docs-site/.vitepress/theme/components/BuiltWith.vue",
      ]) {
        mkdirSync(dirname(join(repo, f)), { recursive: true });
        cpSync(f, join(repo, f), { recursive: true });
      }
      writeFileSync(join(repo, "site-shared/community.json"), JSON.stringify(planted));
      writeFileSync(join(repo, "package.json"), '{ "version": "0.0.0" }\n');
      writeFileSync(join(repo, "page.md"), '# T\n\n<BuiltWith />\n\n## Cards\n\n<PackageCards list="community" />\n');
      const md = siteMarkdown("page.md", {
        repo,
        compile,
        lint,
        encodePlanHash,
        levelSvgName: () => "",
        playground: "",
        exampleCount: 0,
        hero: HERO,
      });
      // Each entry without a picture, the planted one and any real one, reads it twice.
      const without = planted.community.filter((e) => !e.picture).length;
      expect(without).toBeGreaterThan(0);
      expect(md.split(`\n  ${c.noPicture}`).length - 1, "the home tile and the /extend card").toBe(2 * without);
      // The home tile still carries its caption under the words.
      const caption = pictureCaption(c, gone);
      expect(caption).toContain("arch_new_tools");
      expect(md).toContain(`\n  ${c.noPicture}\n  ${literal(caption)}\n`);
      expect(md.split("- [arch\\_new\\_tools](").length - 1, "the home tile and the /extend card").toBe(2);
      expect(md).not.toContain(gone.picture!.alt);
      expect(md).toContain(`![${c.community[0]!.picture!.alt}](${c.community[0]!.picture!.src})`);
    } finally {
      rmSync(repo, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it("drops only the full-list fold's chrome, so any other <details> stays balanced in a copy", () => {
    expect(FOLD_CLASS).toBe(LIST_FOLD_CLASS);
    const bare = "<details>\n<summary>More</summary>\n\nbody\n\n</details>\n";
    const classed = '<details class="other">\n<summary>More</summary>\n\nbody\n\n</details>\n';
    const fold = `<details class="${FOLD_CLASS}">\n<summary>Show the tables</summary>\n\n| a |\n\n</details>\n`;
    expect(dropFolds(bare)).toBe(bare);
    expect(dropFolds(classed)).toBe(classed);
    expect(dropFolds(fold)).toBe("\n| a |\n\n\n");
    const both = dropFolds(`intro\n\n${bare}\n${fold}\nend\n`);
    expect(both).toBe(`intro\n\n${bare}\n\n| a |\n\n\n\nend\n`);
    expect((both.match(/<details\b/g) ?? []).length).toBe((both.match(/<\/details>/g) ?? []).length);
    // A fold with another <details> inside it is refused: its own </details> could not be told apart.
    expect(() => dropFolds(`<details class="${FOLD_CLASS}">\n<summary>x</summary>\n${bare}\n</details>\n`)).toThrow(
      /inside/,
    );
  });

  it("the gallery copy keeps the provenance sentence and the drawings of every entry", () => {
    const md = render("docs-site/gallery.md");
    const entries = (readFileSync("docs-site/gallery.md", "utf8").match(/<AgentPlan /g) ?? []).length;
    expect(entries).toBeGreaterThan(0);
    expect((md.match(/then completed with `arch finish`\./g) ?? []).length).toBe(entries);
    expect(
      (md.match(/^!\[[^\]]*compiled floor plan[^\]]*\]\(\/gallery\/[^)]+\.svg\)$/gm) ?? []).length,
    ).toBeGreaterThanOrEqual(entries);
  });
});
