/**
 * The live-fence gate — every ```arch block the docs site turns into a running compiler
 * must actually compile.
 *
 * `docs-site/.vitepress/config.ts` rewrites EVERY plain ```` ```arch ```` fence into a live,
 * editable `<ArchLive>` widget that calls `compile()` in the reader's browser. That is a
 * feature, and it is also a loaded gun: an *illustrative fragment* — a lone `room …` line
 * shown to explain a clause — is not a plan, so the widget renders a red error card on the
 * public page instead of a drawing. The escape hatch is a `static` info token
 * (```` ```arch static ````), which keeps ArchLang syntax highlighting and drops the compile.
 *
 * Nothing enforced the choice, and both halves of it had rotted on production:
 *
 *   - https://archlang.uk/relational — the opening fragment fence showed
 *     `Expected "plan" but found "room"`.
 *   - https://archlang.uk/errors — 104 of the error-catalog examples showed an error card,
 *     and worse, mostly the WRONG error: `E_ARC_RADIUS`'s example rendered
 *     `Expected "plan" but found "wall"`, which is not the code the section documents.
 *     (Fixed at the source: `scripts/gen-error-codes.ts` now emits `arch static`.)
 *
 * `npm run docs:build` does not catch this — the fence compiles at RUNTIME, in the reader's
 * browser, so the build is green and the page is broken. This test is the only gate.
 *
 * WHAT IS CHECKED: for every PUBLISHED Markdown page — the hand-written `docs-site/*.md`
 * pages plus the repo-side SOURCES that `sync-docs.mjs` publishes (its `PAGES` table, and
 * `docs/adr/*`) — every ```` ```arch ```` fence whose info string does not carry `static`
 * must compile with zero errors. Warnings are fine: a doc example is allowed to be
 * architecturally imperfect, it just may not fail to compile.
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { MarkdownRenderer } from "vitepress";
import MarkdownIt from "markdown-it";
import { importSource } from "./helpers/tmp.js";
import { archMarkdownIt } from "../packages/markdown/src/markdown-it.js";
import { liveLevelAttr } from "../docs-site/.vitepress/theme/live-level.js";
// @ts-expect-error plain .mjs module without declarations
import { indentedCodeAsFence } from "../docs-site/indented-code.mjs";
// @ts-expect-error plain .mjs module without declarations
import { withVersion } from "../docs-site/site-markdown.mjs";
import { compile } from "../src/index.js";
import { levelOf, splitInfo, takesFence } from "../packages/markdown/src/render.js";
// @ts-expect-error plain .mjs module without declarations
import { fenceStep } from "../docs-site/link-rewrite.mjs";

const SYNC = "docs-site/sync-docs.mjs";
const CONFIG = "docs-site/.vitepress/config.ts";

/**
 * The repo-side sources of the pages `sync-docs.mjs` copies into the site. Parsed out of
 * its literal `PAGES` table — the same single source of truth `test/docs-sync-list.test.ts`
 * and `scripts/smoke.mjs` read — because the site copies themselves are GENERATED (and
 * untracked), so the thing to check is the source in `docs/` or at the repo root.
 */
function syncedPageSources(): string[] {
  const src = readFileSync(SYNC, "utf8");
  const block = /const PAGES = \[([\s\S]*?)\n\];/.exec(src);
  expect(
    block,
    `${SYNC} no longer declares \`const PAGES = [ … ];\` as a literal table. Both this gate and ` +
      `test/docs-sync-list.test.ts parse it to learn which repo docs become site pages — restore ` +
      `the shape, or update both parsers together.`,
  ).toBeTruthy();
  const rows = [...block![1]!.matchAll(/\["([^"]+)",\s*"([^"]*)"\]/g)].map((m) => m[1]!);
  expect(rows.length, `\`PAGES\` in ${SYNC} parsed to zero rows.`).toBeGreaterThan(0);
  return rows;
}

/** Tracked Markdown under a path spec (so generated site copies never appear). */
function tracked(...pathspec: string[]): string[] {
  return execFileSync("git", ["ls-files", "-z", "--", ...pathspec], { encoding: "utf8" })
    .split("\0")
    .filter(Boolean)
    .map((p) => p.replace(/\\/g, "/"));
}

/**
 * Every Markdown file that reaches the public site: the hand-written top-level
 * `docs-site/*.md` pages, the repo sources behind the synced pages, and the ADRs (copied
 * verbatim into `docs-site/adr/`).
 */
function publishedPages(): string[] {
  return [...new Set([...tracked("docs-site/*.md"), ...syncedPageSources(), ...tracked("docs/adr/*.md")])].sort();
}

interface Fence {
  file: string;
  /** 1-based line of the opening fence marker. */
  line: number;
  /** The info string, trimmed (e.g. `arch`, `arch static`). */
  info: string;
  body: string;
}

/**
 * Every fenced code block in one file, by the one fence rule (`fenceStep` in
 * `docs-site/link-rewrite.mjs`, which the site's link rewriter uses too): CommonMark's, so a
 * ```` ```` ```` -delimited block quoting a ```` ``` ```` fence is one block, a line indented 4+
 * spaces opens nothing, and ```` ``` a`b ```` is inline code.
 */
function fences(file: string): Fence[] {
  return fencesOf(readFileSync(file, "utf8"), file);
}

/** The fenced code blocks of a source text (`file` only labels them). */
function fencesOf(src: string, file: string): Fence[] {
  const out: Fence[] = [];
  const lines = src.split(/\r?\n/);
  let fence: string | null = null;
  let open: { line: number; info: string; body: string[] } | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const step = fenceStep(fence, line) as { open: string | null; marker: boolean; info?: string };
    if (open) {
      if (step.open === null) {
        out.push({ file, line: open.line, info: open.info, body: open.body.join("\n") });
        open = null;
      } else open.body.push(line);
    } else if (step.open !== null) open = { line: i + 1, info: step.info!, body: [] };
    fence = step.open;
  }
  if (open) out.push({ file, line: open.line, info: open.info, body: open.body.join("\n") });
  return out;
}

/**
 * The docs-site fence rule, restated: the FIRST info token selects the language, and a
 * later bare `static` token opts out of the live rewrite. Kept in lockstep with
 * `docs-site/.vitepress/config.ts` by the "the convention is still what config.ts
 * implements" case below.
 */
function isLive(info: string): boolean {
  const tokens = info.trim().split(/\s+/);
  return tokens[0] === "arch" && !tokens.slice(1).includes("static");
}

/** Keep the published forms narrow so typos like "arch statIc" cannot opt out silently. */
function publishedInfo(info: string): boolean {
  return info === "arch" || info === "arch static" || /^arch\s+level=(?:"-?\d+"|'-?\d+'|-?\d+)$/.test(info);
}

/** The compiler can succeed even when the storey requested by the fence does not exist. */
function liveProblem(f: Fence): string | undefined {
  const result = compile(f.body, { noCache: true });
  const error = result.diagnostics.find((d) => d.severity === "error");
  if (error) return `${error.code ? `[${error.code}] ` : ""}${error.message}`;
  const level = levelOf(splitInfo(f.info).flags);
  if (level !== undefined && !result.pages?.some((page) => String(page.level) === level))
    return `level=${level} is not a storey of this plan`;
  return undefined;
}

const pages = publishedPages();
const allFences = pages.flatMap(fences);
const archFences = allFences.filter((f) => /(^|\s)arch(\s|$)/.test(f.info));

describe("every live ```arch fence on the public docs site compiles", () => {
  it("the page set is real (so a green run cannot be vacuous)", () => {
    for (const required of ["docs-site/relational.md", "docs/error-codes.md", "docs/language-reference.md"]) {
      expect(pages, `${required} must be in the published page set`).toContain(required);
    }
    expect(pages.length).toBeGreaterThan(10);
    expect(archFences.length, "found no ```arch fences at all — the fence scanner is broken").toBeGreaterThan(50);
    expect(
      archFences.some((f) => isLive(f.info)),
      "no LIVE fence left — did every page get marked static?",
    ).toBe(true);
  });

  const two = 'plan "Levels" { level -1 { room at (0,0) size 2000x2000 } level 2 { room at (0,0) size 5000x4000 } }';

  it("accepts storey selectors and rejects a missing page even on a valid plan", () => {
    const check = (info: string, body = two) => liveProblem({ file: "levels.md", line: 1, info, body });
    for (const info of ["arch level=2", "arch level=-1", 'arch level="2"', "arch level='-1'"]) {
      expect(publishedInfo(info)).toBe(true);
      expect(check(info)).toBeUndefined();
    }
    expect(check("arch level=9")).toBe("level=9 is not a storey of this plan");
    expect(check("arch level=1", 'plan "Flat" { room at (0,0) size 2000x2000 }')).toContain("level=1");
    for (const info of ["arch levels=2", "arch level=", "arch level=2 statIc", "arch level=2 level=1"])
      expect(publishedInfo(info)).toBe(false);
  });

  async function installSiteHook(md: MarkdownIt | MarkdownRenderer) {
    // config.ts also imports generated site data. Load just its plain JS hook with the
    // same sources as the site, so the test can run before the first docs build.
    const config = readFileSync(CONFIG, "utf8");
    const start = config.indexOf("config(md) {");
    const end = config.indexOf("\n    },\n", start);
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    const hook = config.slice(start, end + "\n    }".length);
    const deps = { archMarkdownIt, indentedCodeAsFence, liveLevelAttr, withVersion, CORE_VERSION: "1" };
    const { install } = await importSource<{ install(md: MarkdownIt | MarkdownRenderer, deps: object): void }>(
      `export function install(md, { ${Object.keys(deps).join(", ")} }) { ({ ${hook} }).config(md) }`,
    );
    install(md, deps);
  }

  it("the actual VitePress hook passes the selected storey to ArchLive and preserves the default tag", async () => {
    const md = new MarkdownIt();
    await installSiteHook(md);
    const render = (suffix: string) => md.render(`~~~arch${suffix}\n${two}\n~~~\n`).split("\n")[0];
    const b64 = Buffer.from(two + "\n").toString("base64");
    expect(render(" level=2")).toBe(`<ArchLive b64="${b64}" level="2">`);
    expect(render("")).toBe(`<ArchLive b64="${b64}">`);
  });

  const vitepress = existsSync("node_modules/vitepress/package.json");
  it.skipIf(!vitepress && !process.env.CI)(
    `the no-JS fallback highlights only explicit lines${vitepress ? "" : " (SKIPPED: vitepress not installed)"}`,
    async () => {
      const { createMarkdownRenderer } = await import("vitepress");
      const grammar = JSON.parse(readFileSync("editors/archlang.tmLanguage.json", "utf8"));
      const md = await createMarkdownRenderer("docs-site", {
        languages: [{ ...grammar, name: "arch" }],
        theme: "github-light",
      });
      await installSiteHook(md);
      const lines = (suffix: string) => {
        const html = md.render(`~~~arch ${suffix}\nplan "Two" {\n  level 1 {}\n  level 2 {}\n}\n~~~\n`);
        const fallback = html.split("<template #fallback>")[1]?.split("</template>")[0];
        expect(fallback).toContain("<pre");
        return [...fallback!.matchAll(/class="(line[^"]*)"/g)].map((m) => m[1]);
      };
      for (const flags of ["level=2", 'level="2"', "level='2'", "level=2 level=3"])
        expect(lines(flags), flags).toEqual(["line", "line", "line", "line"]);
      for (const flags of ["{2}", "level=3 {2}", "{2} level=3"])
        expect(lines(flags), flags).toEqual(["line", "line highlighted", "line", "line"]);
    },
  );

  it("no live fence renders an error card to the reader", { timeout: 60_000 }, () => {
    const broken = archFences
      .filter((f) => isLive(f.info))
      .map((f) => ({ f, problem: liveProblem(f) }))
      .filter((r) => r.problem !== undefined);
    const report = broken
      .map(({ f, problem }) => `  ${f.file}:${f.line}  \`\`\`${f.info}\n        ${problem}`)
      .join("\n\n");
    expect(
      broken.map(({ f }) => `${f.file}:${f.line}`),
      broken.length === 0
        ? ""
        : `These \`\`\`arch fences are published on the docs site as LIVE <ArchLive> widgets, and each ` +
            `one fails to compile — so the public page shows a red error card where a floor plan ` +
            `should be:\n\n${report}\n\n` +
            `\`npm run docs:build\` cannot catch this: the fence compiles in the READER's browser, ` +
            `not at build time.\n\n` +
            `Check any level= against the plan's declared storeys. For a broken source:\n` +
            `  1. If it is meant to be a runnable example, make it a full compilable plan ` +
            `(\`plan "…" { … }\`).\n` +
            `  2. If it is an illustrative FRAGMENT or a deliberate error demo, mark the fence ` +
            `\`\`\`arch static — it keeps ArchLang syntax highlighting and skips the live compile ` +
            `(see the escape hatch in ${CONFIG}).`,
    ).toEqual([]);
  });

  it("no live fence renders an empty plan (W_EMPTY_PLAN) to the reader", () => {
    // A header-only snippet (`plan "House" { paper A3 }`) compiles with no error, so the case
    // above passes it, but the live widget shows a blank sheet, a W_EMPTY_PLAN warning and an
    // "Open in Playground" link to an empty plan: two on /reference and the /spec skeleton did.
    const empty = archFences
      .filter((f) => isLive(f.info))
      .filter((f) => compile(f.body, { noCache: true }).diagnostics.some((d) => d.code === "W_EMPTY_PLAN"))
      .map((f) => `${f.file}:${f.line}`);
    expect(
      empty,
      `These \`\`\`arch fences are LIVE <ArchLive> widgets that draw nothing (W_EMPTY_PLAN). Give each ` +
        `a room or a wall, or mark it \`\`\`arch static if it only illustrates a header or a clause.`,
    ).toEqual([]);
  });

  it("the live/static convention is still what config.ts implements", () => {
    // This gate re-implements the fence rule in `isLive()`. If the rule's convention ever
    // changes, that copy silently starts checking the wrong fences — so pin the rule's own
    // source on the two decisions it makes.
    const src = readFileSync(CONFIG, "utf8");
    const why =
      `${CONFIG}'s \`\`\`arch fence rule no longer matches the convention this test encodes in ` +
      `\`isLive()\`: the FIRST info token selects the language (\`arch\`) and a later bare ` +
      `\`static\` token opts out of the live <ArchLive> rewrite. If the convention changed on ` +
      `purpose, update \`isLive()\` and the fence info strings across docs/ + docs-site/ in the ` +
      `same commit — otherwise this gate quietly stops checking anything.`;
    // The rule lives in `@chanmeng666/archlang-markdown` (card EMB.2); config.ts uses it with its
    // default languages, so pin that use and the package's own decision on every info string.
    expect(src, why).toMatch(/md\.use\(archMarkdownIt, \{\n\s*render\(/);
    const use = src.slice(src.indexOf("md.use(archMarkdownIt"));
    expect(use.slice(0, use.indexOf("\n      });")), why).not.toMatch(/languages:/);
    for (const info of [
      "arch",
      "arch static",
      "arch static twoslash",
      "arch-static",
      "static arch",
      "archlang",
      "ARCH",
      " arch ",
      "js",
    ]) {
      const { lang, flags } = splitInfo(info);
      expect(takesFence(lang, flags), `${why} (info "${info}")`).toBe(isLive(info));
    }
  });

  it("recognises the live form, the escape hatch, and every near-miss spelling", () => {
    expect(isLive("arch")).toBe(true);
    expect(isLive("arch static")).toBe(false);
    expect(isLive("arch static twoslash")).toBe(false);
    // Near misses. None of these go live — but none is the escape hatch either: the rule
    // keys on the FIRST token being exactly `arch`, so each also loses ArchLang
    // highlighting. The assertion below keeps them out of the published pages.
    expect(isLive("arch-static")).toBe(false);
    expect(isLive("static arch")).toBe(false);
    expect(isLive("archlang")).toBe(false); // a Shiki alias, but the rewrite rule wants `arch`
    expect(isLive("")).toBe(false);
  });

  it("finds fences by CommonMark's rule: <= 3 spaces of indent, no backtick in a backtick info string", () => {
    const infos = (md: string) => fencesOf(md, "x.md").map((f) => [f.line, f.info, f.body]);
    // Indented 4 spaces: indented code, not a fence, so the later ```arch block is the only one.
    expect(infos("    ```arch\n    room\n\n```arch\nplan\n```")).toEqual([[4, "arch", "plan"]]);
    // Up to 3 spaces still opens (and closes) one.
    expect(infos("   ```arch\nplan\n   ```")).toEqual([[1, "arch", "plan"]]);
    // ```` ``` a`b ```` is a code span in a paragraph; a tilde opener may hold a backtick.
    expect(infos("``` a`b\n```arch\nplan\n```")).toEqual([[2, "arch", "plan"]]);
    expect(infos("~~~ a`b\nx\n~~~")).toEqual([[1, "a`b", "x"]]);
  });

  it("no published page indents a fence marker 4+ columns (the `^ {0,3}` rule would read it as code)", () => {
    // A fence inside a list item can legitimately sit 4+ columns in; the shared rule does not model
    // list nesting, so such a fence would go unchecked. None exists; this keeps it that way.
    const deep = pages.flatMap((f) =>
      readFileSync(f, "utf8")
        .split(/\r?\n/)
        .flatMap((l, i) => (/^[ \t]{4,}(`{3,}|~{3,})/.test(l.replace(/\t/g, "    ")) ? [`${f}:${i + 1}`] : [])),
    );
    expect(deep).toEqual([]);
  });

  it("no published fence uses a near-miss spelling of the escape hatch", () => {
    const suspects = allFences.filter((f) => {
      const info = f.info.trim();
      if (publishedInfo(info)) return false;
      return /arch/i.test(info) || /static/i.test(info);
    });
    expect(
      suspects.map((f) => `${f.file}:${f.line} \`\`\`${f.info}`),
      `A fence info string mentions \`arch\` or \`static\` but is neither \`arch\` (optionally with level=) nor ` +
        `\`arch static\` (highlighted, not compiled). ${CONFIG} keys the language off the FIRST ` +
        `info token, so a spelling like \`arch-static\`, \`static arch\` or \`archlang\` silently ` +
        `drops ArchLang syntax highlighting — and reads as if it opted out of something it was ` +
        `never in. Write \`arch\`, \`arch level=2\` or \`arch static\`.`,
    ).toEqual([]);
  });
});
