/**
 * The docs home page's copy contract (public-surfaces PS-D1, card D2).
 *
 * The home page was rebuilt around one message for the developer room. Its wording is decided,
 * not incidental, so this pins it at the source: the h1 and the category line under it (ADR 0010;
 * that line names the category for a crawler), the canonical line as the lede, the three Why cards
 * word for word, the proof line's derived N, the gallery captions' length, and the guardrails
 * every surface's copy is checked against. The e2e specs (homepage-links, page-chrome) prove the
 * built page; this fails in `check:quick` the moment a word moves.
 *
 * The hero's plan and its two controls are test/docs-home-plan.test.ts's.
 */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { describe as describePlan } from "../src/index.js";

// A plain `.mjs` module (no declaration file): loaded by a computed specifier.
const EXAMPLE_ROWS = "../playground/scripts/example-rows.mjs";
const rowsModule = (await import(/* @vite-ignore */ EXAMPLE_ROWS)) as {
  readExampleRows: (repo: string) => { name: string }[];
};

const read = (p: string): string => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const THEME = "docs-site/.vitepress/theme";
const seam = read(`${THEME}/CompileSeam.vue`);
const doors = JSON.parse(read("site-shared/doors.json"));

/**
 * A file's visible copy: no `<style>`, no comments. A single left-to-right scan drops each block
 * whole, so removing one can never splice its neighbours into a new one.
 */
function copyOf(src: string): string {
  let out = cut(cut(src, "<style", "</style>"), "<!--", "-->");
  out = cut(out, "/*", "*/");
  return out.replace(/^\s*\/\/.*$/gm, "");
}

/** `src` with every `open … close` span removed by a plain scan (no regex, so nothing re-forms). */
function cut(src: string, open: string, close: string): string {
  let out = "";
  let at = 0;
  for (;;) {
    const s = src.indexOf(open, at);
    if (s < 0) return out + src.slice(at);
    out += src.slice(at, s);
    const e = src.indexOf(close, s + open.length);
    if (e < 0) return out;
    at = e + close.length;
  }
}

describe("the hero", () => {
  it("pins the h1, read from doors.json, and the category line outside it", () => {
    expect(seam).toMatch(
      /<h1 class="headline">\{\{ headline \}\}<\/h1>\s*<p class="category">A declarative language for floor plans\.<\/p>/,
    );
    expect(seam.match(/<h1\b/g)).toHaveLength(1);
    expect(seam).toMatch(/import \{[^}]*\bheadline\b[^}]*\} from "\.\.\/\.\.\/\.\.\/site-shared\/doors\.json"/);
    expect(doors.headline).toBe("Floor plans your AI can write, and you can check.");
  });

  it("leads with the canonical line, read from doors.json", () => {
    expect(seam).toContain('<p class="tagline">{{ canonicalLine }}</p>');
    expect(seam).toMatch(/import \{[^}]*\bcanonicalLine\b[^}]*\} from "\.\.\/\.\.\/\.\.\/site-shared\/doors\.json"/);
    expect(doors.canonicalLine).toBe(
      "ArchLang turns a short text file into a floor plan with exact sizes, and points out problems such as a room with no way in. Change one number and it redraws.",
    );
  });

  // Owner, 2026-12-11: the price is on the first screen, not only in the is/isn't table and the
  // structured data. The hero states it, and the raw /index.md carries the same line.
  it("says on the first screen that it is free, and what needs no account", () => {
    expect(seam).toContain('<p class="free">Free and open source (MIT). No account needed for the playground.</p>');
    expect(read("docs-site/site-markdown.mjs")).toMatch(/<p class="free">/);
  });

  // Card RM9.874: a landlord reading the first screen finds themselves on it.
  it("says who it is for, from jobs.json, and links to the page of the five jobs", () => {
    expect(seam).toMatch(/import \{ whoFor \} from "\.\.\/\.\.\/\.\.\/site-shared\/jobs\.json"/);
    expect(seam).toMatch(/<p class="who"><a href="\/use-cases">\{\{ whoFor \}\}<\/a><\/p>\s*<p class="actions">/);
    const { whoFor } = JSON.parse(read("site-shared/jobs.json"));
    expect(whoFor).toContain("landlords");
    expect(seam).not.toContain(whoFor);
  });

  // Value-first § 3 (card RM9.872): "See it move" is the main button, then the two ways on.
  it("has three buttons, in order, the first of them the one that moves the plan", () => {
    const actions = [...seam.matchAll(/<a class="(action[^"]*)" href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map((m) =>
      m.slice(1),
    );
    expect(actions).toEqual([
      ["action action--main vp-raw", "#hero-plan", "See it move"],
      ["action", "/start", "Ask your AI for one"],
      ["action", "/javascript", "Put it in your product"],
    ]);
    expect(seam).toContain('id="hero-plan"');
    // One link to /start on the first screen.
    expect(seam.match(/href="\/start"/g)).toHaveLength(1);
  });

  it("offers the two primaries at equal weight: ChatGPT and the agent prompt", () => {
    const titles = [...seam.matchAll(/<span class="primary__title">([^<]+)<\/span>/g)].map((m) => m[1]);
    expect(titles).toEqual(["Use it in ChatGPT", "Copy the prompt for your agent"]);
    // One grid, two equal columns: neither door is the "secondary" one.
    expect(seam).toMatch(/\.primaries \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
    expect(seam).toContain(':href="NO_INSTALL.chatgpt.url"');
    expect(seam).toContain('agentPrompt.join("\\n")');
  });

  it("states the proof line with N derived, never typed, and keeps its PNG nuance on the page", () => {
    expect(seam).toMatch(
      /\{\{ EXAMPLE_COUNT \}\} example plans, every one compiled and checked in CI · SVG · PDF · DXF · PNG ·\s*MIT/,
    );
    expect(seam).toMatch(/import \{ EXAMPLE_COUNT, HOME \} from "\.\/home-data\.js"/);
    // The bare format list is only fair beside the sentence that says PNG is an optional download.
    expect(read(`${THEME}/IsIsntTable.vue`)).toContain("SVG, PDF and DXF offline; PNG with one optional download");
    expect(read(`${THEME}/HowSteps.vue`)).toContain("or PNG with one optional download");
  });

  // Card SR4c: N counts plans, not files, from the table the playground's menu ("N example plans")
  // counts too. Read from what sync-docs.mjs writes: the expression it puts in home-data.js's
  // EXAMPLE_COUNT and passes to siteMarkdown (the raw /index.md) must be the EXAMPLE_ROWS count.
  // docs-site/e2e/homepage-links.spec.ts reads the number off the built page.
  it("writes the proof line's N from EXAMPLE_ROWS, the plans the playground counts, on both copies", () => {
    const sync = read("docs-site/sync-docs.mjs");
    const written = /export const EXAMPLE_COUNT = \$\{([^}]+)\};/.exec(sync)?.[1];
    const raw = /\n {4}exampleCount: ([^,\n]+),/.exec(sync)?.[1];
    expect(written, "home-data.js's EXAMPLE_COUNT").toBe("planCount");
    expect(raw, "siteMarkdown's exampleCount (the raw /index.md)").toBe("planCount");
    expect(sync).toMatch(
      /\nconst planRows = readExampleRows\(repo\)\.map\(\(r\) => r\.name\);\nconst planCount = planRows\.length;\n/,
    );
    // The rows and the published plans are the same set (sync-docs fails the build otherwise); the
    // number the table gives is the one the home page states.
    expect(rowsModule.readExampleRows(process.cwd()).length).toBeGreaterThan(0);
  });

  it("draws the plan sync-docs read and checked", () => {
    expect(seam).toContain("const PLAN = HOME.hero;");
  });
});

describe("the Why cards say exactly what PS-D1 decided", () => {
  it("three cards, word for word", () => {
    const why = read(`${THEME}/WhyCards.vue`);
    const cards = [...why.matchAll(/title: "([^"]+)",\s*body: "([^"]+)",/g)].map((m) => [m[1], m[2]]);
    expect(cards).toEqual([
      [
        "Exact.",
        "Areas and reachability are computed, not estimated; the same text gives the same drawing, byte for byte.",
      ],
      [
        "Change one line, see what moved.",
        "Edit a number and only what depends on it moves; `impact --lock` proves the rest didn't.",
      ],
      [
        "It checks itself.",
        "An unreachable room or an opening off its wall comes back as a message with a code and a fix your AI can apply; checks other than reachability and area are advisory.",
      ],
    ]);
  });

  it("every visual is the compiler's: drawn from HOME, which sync-docs computes on a plan in examples/showcase/", () => {
    const why = read(`${THEME}/WhyCards.vue`);
    expect(why).toMatch(/import \{ HOME \} from "\.\/home-data\.js"/);
    expect(copyOf(why)).not.toMatch(/\d+(\.\d+)?\s*m²/); // no typed area
    const sync = read("docs-site/sync-docs.mjs");
    const table = /const HOME_PROOFS = \{([\s\S]*?)\n\};/.exec(sync)?.[1] ?? "";
    // The Why cards show the showcase set since card SR4 (ruling SR-D2): each proof names one of
    // its plans, which sync-docs.mjs then compiles and checks on every build.
    const showcase = new Set(readdirSync("examples/showcase").filter((f) => f.endsWith(".arch")));
    for (const k of ["exact", "change", "check"]) {
      const name = new RegExp(`\\n  ${k}: \\{ example: "([a-z0-9-]+)"`).exec(table)?.[1];
      expect(name, `HOME_PROOFS.${k} must name its plan`).toBeTruthy();
      expect(showcase.has(`${name}.arch`), `HOME_PROOFS.${k} must read a plan in examples/showcase/`).toBe(true);
    }
  });
});

// Card SR4c: the first job's fold shows a `describe --json` run in a terminal, typed into
// JobCards.vue. The figures are the plan's, so they are recomputed here from the file the
// command names: a change to the plan that moves one fails until the fold says what the compiler says.
describe("the first job's describe output is the compiler's", () => {
  const vue = read(`${THEME}/JobCards.vue`);
  const term = vue.slice(vue.indexOf('<pre class="job__term"'));
  const block = term.slice(0, term.indexOf("</pre>"));

  it("names a showcase plan and prints its describe() totals, key by key", () => {
    expect(vue).toContain('<pre class="job__term"');
    const file = /describe ([a-z0-9-]+)\.arch --json/.exec(block)?.[1];
    expect(file, "the command names a plan").toBeTruthy();
    const totals = describePlan(read(`examples/showcase/${file}.arch`)).totals as unknown as Record<string, number>;
    const shown = [...block.matchAll(/"([a-z_0-9]+)": ([^\s,}<]+)/g)].map((m) => [m[1]!, m[2]!] as const);
    expect(shown.map(([k]) => k)).toEqual(["rooms", "doors", "windows", "floor_area_m2"]);
    // The value as `describe --json` prints it, character for character: the same number written
    // another way (`71.280`, `7.0`) is not what the command prints.
    for (const [key, printed] of shown) {
      expect(typeof totals[key], `${file}: totals.${key} is a number`).toBe("number");
      expect(printed, `${file}: totals.${key}`).toBe(JSON.stringify(totals[key]));
    }
  });
});

// Card RM9.872: the page's order (value-first § 4), and what its new bands read.
describe("the five jobs, why it exists and the brand line", () => {
  it("puts the sections in the decided order", () => {
    const page = read("docs-site/index.md");
    expect([...page.matchAll(/^<(\w+) \/>$/gm)].map((m) => m[1])).toEqual([
      "JobCards",
      "HowSteps",
      "WhyCards",
      "SameSource",
      "BuiltWith",
      "HomeGallery",
      "IsIsntTable",
      "StartHere",
      "TopicsRow",
    ]);
  });

  // WebKit measures a band it has not laid out by its guessed height, so a link to an id below it stops
  // short of the place or past it. Chromium, the one browser the docs e2e runs in, does not.
  it("lays every band out at once, so that a link into the page stops at its place", () => {
    const files = readdirSync(THEME, { recursive: true, encoding: "utf8" }).filter((f) => /\.(?:vue|css)$/.test(f));
    expect(files.length).toBeGreaterThan(20);
    for (const f of files) expect(read(`${THEME}/${f.replaceAll("\\", "/")}`), f).not.toContain("content-visibility:");
  });

  it("reads every job, its projects and the not-for line from the shared files, never retyped", () => {
    const vue = read(`${THEME}/JobCards.vue`);
    const { jobs, notFor } = JSON.parse(read("site-shared/jobs.json")) as {
      jobs: { title: string; gets: string; limit: string; examples: { url: string }[]; start: { url: string }[] }[];
      notFor: string;
    };
    expect(vue).toMatch(/import JOBS from "\.\.\/\.\.\/\.\.\/site-shared\/jobs\.json"/);
    for (const field of ["job.title", "job.picture.alt", "job.gets", "job.links", "job.start", "job.limit"])
      expect(vue, field).toContain(field);
    expect(vue).toContain("{{ JOBS.notFor }}");
    // A project is shown with its author, licence.
    for (const field of ["e.author", "e.licence", "job.communityUse"]) expect(vue, field).toContain(field);
    // An example made by a community author says so (job-links.js; test/site-markdown.test.ts runs it).
    expect(vue).toContain("author: linkAuthor(e, community)");
    expect(vue).toContain('<template v-if="l.author"> by {{ l.author }}</template>');
    // The home band's one link a job, to its place on /use-cases, where everything else about it is.
    expect(vue).toMatch(/:href="`\/use-cases#job-\$\{job\.id\}`"/);
    // The note on independence, once for the whole page of jobs.
    expect(vue.match(/\{\{ communityNote \}\}/g)).toHaveLength(1);
    expect(vue).not.toContain("entryNote");
    const copy = [notFor, ...jobs.flatMap((j) => [j.title, j.gets, j.limit, ...j.examples.map((e) => e.url)])];
    expect(copy.length).toBeGreaterThan(jobs.length * 3);
    for (const text of copy) expect(vue).not.toContain(text);
  });

  it("draws /use-cases with the same component, which holds none of the page's words either", () => {
    const page = read("docs-site/use-cases.md");
    expect(page.match(/^<JobCards full \/>$/gm)).toHaveLength(1);
    expect(page).toContain('import JobCards from "./.vitepress/theme/JobCards.vue";');
    const vue = read(`${THEME}/JobCards.vue`);
    const { whoFor, jobs } = JSON.parse(read("site-shared/jobs.json")) as {
      whoFor: string;
      jobs: { title: string; who: string; steps: { text: string; code?: string }[] }[];
    };
    const words = [
      whoFor,
      ...jobs.flatMap((j) => [j.title, j.who, ...j.steps.flatMap((s) => [s.text, s.code ?? j.who])]),
    ];
    expect(words.length).toBeGreaterThan(20);
    for (const text of words) for (const file of [vue, page]) expect(file).not.toContain(text);
  });

  it("says why it was made, from doors.json, above the three proofs", () => {
    const vue = read(`${THEME}/WhyCards.vue`);
    expect(vue).toMatch(/<h2 id="why-title"[^>]*>Why it exists<\/h2>\s*<p class="why__line">\{\{ whyLine \}\}<\/p>/);
    expect(vue).toMatch(/import \{ whyLine \} from "\.\.\/\.\.\/\.\.\/site-shared\/doors\.json"/);
  });

  it("ends every page on the brand line", () => {
    expect(read(`${THEME}/TitleBlockFooter.vue`)).toContain('<p class="tblock__line">Designs that compile.</p>');
  });
});

describe("the home gallery", () => {
  const vue = read(`${THEME}/HomeGallery.vue`);
  const plans = [...vue.matchAll(/\{ example: "([^"]+)", caption: "([^"]+)" \}/g)].map((m) => ({
    example: m[1]!,
    caption: m[2]!,
  }));

  it("shows six to eight plans from the showcase set, each caption at most 20 words", () => {
    expect(plans.length).toBeGreaterThanOrEqual(6);
    expect(plans.length).toBeLessThanOrEqual(8);
    // The public surfaces show examples/showcase/ (showcase-redesign SR-D2, card SR4).
    const files = new Set(readdirSync("examples/showcase").filter((f) => f.endsWith(".arch")));
    for (const p of plans) {
      expect(files.has(`${p.example}.arch`), p.example).toBe(true);
      expect(p.caption.split(/\s+/).length, `${p.example}: "${p.caption}"`).toBeLessThanOrEqual(20);
    }
  });

  it("says it is a selection, not a benchmark", () => {
    expect(vue).toContain("Selected examples, not a benchmark.");
  });
});

describe("the copy keeps the guardrails", () => {
  /** Claims no surface may make, in any sense of the words. */
  const CLAIMS: ReadonlyArray<readonly [RegExp, string]> = [
    [/before you see it/i, "B12: a check never comes 'before you see it'"],
    [/\b(lays out|arranges|designs)\b/i, "ArchLang never designs, arranges or lays out"],
    [/no.?sign.?up/i, "say 'no install', never 'no signup'"],
    [/\bpixels?\b/i, "B1: no structure-versus-pixels contrast"],
    [/\b(beats?|replaces?|displaces?) (CAD|BIM)\b|\bdisplac\w*|instead of (CAD|BIM)\b/i, "no CAD/BIM displacement"],
    [/\b\d[\d,.]*\s*(stars?|downloads?|installs?)\b/i, "no traction counts"],
    [/public check suite|lang-1\.0|conformance/i, "not until those cards ship"],
  ];
  /** Words whose plain sense is fine in long reference prose, but not in the short home copy. */
  const WORDS: ReadonlyArray<readonly [RegExp, string]> = [
    [/\bblocks?\b(?! of)/i, "B12: a check reports, it never 'blocks'"],
    [/(?<![-\w])first\b/i, "novelty claims are retired"],
    [/(?<![-\w])only\b/i, "novelty claims are retired"],
    [/\bv?\d+\.\d+\.\d+\b/, "no version numbers on the home page"],
  ];
  /** An unmeasured time promise. */
  const TIME = /\b\d+\s*(seconds?|minutes?|secs?|mins?)\b/i;

  const HOME_COPY = [
    // The five jobs, which the home page and the README show (test/site-jobs.test.ts pins the words).
    "site-shared/jobs.json",
    `${THEME}/CompileSeam.vue`,
    `${THEME}/SameSource.vue`,
    `${THEME}/PreviewLine.vue`,
    `${THEME}/WhyCards.vue`,
    `${THEME}/HowSteps.vue`,
    `${THEME}/components/BuiltWith.vue`,
    `${THEME}/HomeGallery.vue`,
    `${THEME}/IsIsntTable.vue`,
    `${THEME}/JobCards.vue`,
    `${THEME}/StartHere.vue`,
    `${THEME}/TopicsRow.vue`,
    `${THEME}/door-copy.json`,
    `${THEME}/components/DoorsCard.vue`,
    `${THEME}/components/DoorBody.vue`,
    `${THEME}/components/StartDoors.vue`,
    `${THEME}/components/FilmFacade.vue`,
    `${THEME}/components/ClipFacade.vue`,
    `${THEME}/components/TutorialFilm.vue`,
    `${THEME}/components/MoreFilms.vue`,
    `${THEME}/TitleBlockFooter.vue`,
    "docs-site/index.md",
    "docs-site/start.md",
    "docs-site/use-cases.md",
    // The words in pictures (card RM9.235): its page, its cards' words and its component.
    "docs-site/words.md",
    "docs-site/words.mjs",
    `${THEME}/components/WordCards.vue`,
    // What it can do, in pictures (card RM9.243): its page, its tiles' words and its component.
    "docs-site/features.md",
    "docs-site/features.mjs",
    `${THEME}/components/FeatureCards.vue`,
    // The simulated demos (card RM9.244): their script, their component and the editor's page.
    "docs-site/demos.mjs",
    `${THEME}/components/SimDemo.vue`,
    "docs-site/vs-code.md",
    // The film and chapter titles /start shows.
    "site-shared/films.json",
  ];
  const PAGES = ["docs-site/guide.md", "docs-site/examples.md", "docs-site/gallery.md", "docs-site/3d.md"];

  /** Copy with the decided wording that uses a word in its plain sense taken out. */
  const visible = (f: string) =>
    copyOf(read(f))
      // The family's brand line (ADR 0010, brand/README.md), in the footer alone: "designs" is a noun there.
      .replace(f === `${THEME}/TitleBlockFooter.vue` ? ">Designs that compile.<" : "", "")
      // The PS-D1 wording itself says "only" in the plain sense.
      .replace("only what depends on it moves", "")
      .replace(/plan drawings only/gi, "")
      // An option of the browser's scrollIntoView, not copy.
      .replace('{ block: "nearest"', "")
      // CSS that survives in a component's inline style values.
      .replace(/inline-block|display: block|title block/g, "")
      // A file name features.mjs reads a plan from, not copy (the showcase's "first room" plan).
      .replace("examples/showcase/first-room.arch", "");

  for (const f of HOME_COPY) {
    it(f, () => {
      const text = visible(f);
      for (const [re, why] of [...CLAIMS, ...WORDS]) expect(re.exec(text)?.[0], `${f}: ${why}`).toBeUndefined();
      expect(TIME.exec(text)?.[0], `${f}: an unmeasured time claim`).toBeUndefined();
    });
  }

  for (const f of PAGES) {
    it(`${f} (claims, and time promises in its headings)`, () => {
      const text = visible(f);
      for (const [re, why] of CLAIMS) expect(re.exec(text)?.[0], `${f}: ${why}`).toBeUndefined();
      for (const h of text.split("\n").filter((l) => /^#{1,6} /.test(l))) {
        expect(TIME.exec(h)?.[0], `${f}: "${h}" promises a time nobody measured`).toBeUndefined();
      }
    });
  }

  it("docs-site/.vitepress/config.ts PAGE_META (every title and description)", () => {
    const config = read("docs-site/.vitepress/config.ts");
    const meta = /const PAGE_META = \[([\s\S]*?)\n\] as const;/.exec(config)?.[1] ?? "";
    const rows = [...meta.matchAll(/\[\s*"([^"]+)",\s*"([^"]+)",\s*"([^"]+)",?\s*\]/g)];
    expect(rows.length).toBeGreaterThan(30);
    for (const [, route, title, description] of rows) {
      for (const [re, why] of CLAIMS) {
        expect(re.exec(`${title} ${description}`)?.[0], `${route}: ${why}`).toBeUndefined();
      }
      expect(TIME.exec(title!)?.[0], `${route}: "${title}" promises a time nobody measured`).toBeUndefined();
    }
  });

  /**
   * The 3D preview's wording bans (the 10-28 positioning record, restated in
   * docs/plans/public-surfaces/3d.md §1): the product word is "3D preview" and the replay a
   * "drafting-order replay"; never "3D CAD", "render", "walkthrough", "photoreal" or "model" as a
   * product claim, and BIM only as what it is not. "Not a renderer" is the one sanctioned use of
   * the word, in the is/isn't row the plan wrote.
   */
  const BANS_3D: ReadonlyArray<readonly [RegExp, string]> = [
    [/3D[\s-]*CAD/i, "never '3D CAD'"],
    [/walk[\s-]*through/i, "never a 'walkthrough'"],
    [/photo[\s-]*real/i, "never 'photoreal'"],
    [/\brender(s|ed|ing)?\b/i, "a 3D preview, never a render"],
    [/(?<!not a )\brenderers?\b/i, "'renderer' only as 'not a renderer'"],
    [/\bmodel(s|led|ling)?\b/i, "never 'model' as a product claim"],
    [/(?<![-\w])(first|only)\b/i, "novelty claims are retired"],
  ];
  /** Each `BIM` with no `no`/`not`/`or` in the words before it: a BIM claim. */
  const bimClaims = (text: string): string[] =>
    [...text.matchAll(/\bBIM\b/g)]
      .filter((m) => !/\b(no|not|nor|or)\b/i.test(text.slice(Math.max(0, m.index! - 40), m.index)))
      .map((m) => text.slice(Math.max(0, m.index! - 40), m.index! + 3));
  const check3d = (label: string, text: string) => {
    for (const [re, why] of [...BANS_3D, ...CLAIMS]) expect(re.exec(text)?.[0], `${label}: ${why}`).toBeUndefined();
    expect(bimClaims(text), `${label}: BIM only as what the 3D preview is not`).toEqual([]);
  };

  it("the 3D bans catch what they are for (canaries)", () => {
    for (const bad of [
      "A photoreal render of your plan.",
      "Take a walkthrough of the 3D model.",
      "3D CAD from text.",
      "BIM-ready output.",
      "The first 3D preview.",
    ]) {
      expect(() => check3d("canary", bad), bad).toThrow();
    }
    expect(() => check3d("canary", "Not a renderer, not BIM: no sections, elevations or BIM.")).not.toThrow();
  });

  const COPY_3D = [
    `${THEME}/SameSource.vue`,
    `${THEME}/ThreeDPlans.vue`,
    `${THEME}/PreviewLine.vue`,
    `${THEME}/HomeGallery.vue`,
    `${THEME}/IsIsntTable.vue`,
    "docs-site/3d.md",
  ];
  for (const f of COPY_3D) {
    it(`${f} keeps the 3D preview's wording bans`, () => check3d(f, visible(f)));
  }

  it("the package's lines and the download sentence keep the 3D bans and the home words", () => {
    const payload = read("packages/archlang-3d/src/replay/payload.ts");
    const lines = [...payload.matchAll(/export const PREVIEW_(?:LEAD|LABEL|LIMITS) =\s*"([^"]+)";/g)].map((m) => m[1]!);
    expect(lines).toHaveLength(3);
    const download = /export const PREVIEW_DOWNLOAD = "([^"]+)";/.exec(read("docs-site/three-d.mjs"))?.[1];
    expect(download).toBeTruthy();
    for (const text of [...lines, download!]) {
      check3d(text, text);
      for (const [re, why] of WORDS) expect(re.exec(text)?.[0], `${text}: ${why}`).toBeUndefined();
    }
  });

  it("the /3d PAGE_META row keeps the 3D bans", () => {
    const config = read("docs-site/.vitepress/config.ts");
    const row = /\[\s*"\/3d",\s*"([^"]+)",\s*"([^"]+)",?\s*\]/.exec(config);
    expect(row).toBeTruthy();
    check3d("/3d PAGE_META", `${row![1]} ${row![2]}`);
  });

  it("never compares ArchLang against AI images or CAD in a table (positioning B1)", () => {
    const table = copyOf(read(`${THEME}/IsIsntTable.vue`));
    expect(table).not.toMatch(/ChatGPT Images|Midjourney|DALL|AutoCAD|Revit|SketchUp/i);
    expect(table).toContain("What it is");
    expect(table).toContain("What it isn't");
  });
});

// Audit U24 (owner question 1, decided by the lead): the hero's title strip and the home gallery
// print the plan's area by the playground's rule, net and labelled (docs-site/.vitepress/theme/
// facts-text.ts), as the live example and the playground do, not a bare centreline figure.
describe("the docs home states the same area", () => {
  it("the hero's title strip and the home gallery use the shared words, never a bare centreline figure", () => {
    for (const f of ["docs-site/.vitepress/theme/CompileSeam.vue", "docs-site/.vitepress/theme/HomeGallery.vue"]) {
      const src = read(f);
      expect(src, f).toMatch(/areaText\([^)]*net_floor_area_m2[^)]*floor_area_m2\)/);
      expect(src, f).not.toMatch(/floor_area_m2 \}\}\s*m²/);
    }
    // The gallery's figures carry the net area (sync-docs.mjs writes home-data.js).
    expect(read("docs-site/sync-docs.mjs")).toMatch(/net_floor_area_m2: t\.net_floor_area_m2/);
  });
});
