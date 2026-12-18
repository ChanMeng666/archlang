/**
 * `site-shared/films.json` is the single source of the how-to films the public pages show. This
 * pins its shape, that every poster is a file this repo serves, that no surface retypes a video
 * id, and that a page loads nothing from YouTube before the visitor presses play.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { clock } from "../docs-site/.vitepress/theme/films.js";

// A plain `.mjs` module (no declaration file): loaded by a computed specifier so the
// typechecker does not need to resolve it.
const SITE_MARKDOWN = "../docs-site/site-markdown.mjs";
const { filmClock } = (await import(/* @vite-ignore */ SITE_MARKDOWN)) as { filmClock: (seconds: number) => string };

const read = (p: string): string => readFileSync(p, "utf8").replace(/\r\n/g, "\n");

interface Film {
  id: string;
  title: string;
  seconds: number;
  poster: string;
  page?: string;
}
const films = JSON.parse(read("site-shared/films.json")) as {
  tutorial: Film & { chapters: { at: number; title: string }[] };
  shorts: Record<string, Film>;
  more: Film[];
};
const doors = JSON.parse(read("site-shared/doors.json")) as { order: { start: string[] } };

const ALL: Film[] = [films.tutorial, ...Object.values(films.shorts), ...films.more];
const THEME = "docs-site/.vitepress/theme";
/** The components that put a film on a page. */
const PLAYERS = readdirSync(`${THEME}/components`)
  .map((f) => `${THEME}/components/${f}`)
  .filter((f) => /youtu/.test(read(f)));

describe("films.json", () => {
  it("gives every film a video id, a title, a length and a poster this repo serves", () => {
    expect(ALL.length).toBeGreaterThan(0);
    for (const f of ALL) {
      expect(f.id, f.title).toMatch(/^[\w-]{11}$/);
      expect(f.title.length, f.id).toBeGreaterThan(0);
      expect(Number.isInteger(f.seconds) && f.seconds > 0, f.id).toBe(true);
      expect(f.poster, f.id).toMatch(/^\/films\/[a-z0-9-]+\.webp$/);
      expect(existsSync(`docs-site/public${f.poster}`), `${f.id}: ${f.poster} is missing`).toBe(true);
    }
    expect(new Set(ALL.map((f) => f.id)).size).toBe(ALL.length);
    expect(new Set(ALL.map((f) => f.poster)).size).toBe(ALL.length);
  });

  it("serves no poster that no film uses", () => {
    const used = new Set(ALL.map((f) => f.poster));
    for (const file of readdirSync("docs-site/public/films")) expect(used.has(`/films/${file}`), file).toBe(true);
  });

  it("has one short film for every door on /start", () => {
    expect(Object.keys(films.shorts).sort()).toEqual([...doors.order.start].sort());
  });

  it("lists the tutorial's chapters in order, from its start, inside its length", () => {
    const { chapters, seconds } = films.tutorial;
    expect(chapters[0]?.at).toBe(0);
    for (let i = 1; i < chapters.length; i++)
      expect(chapters[i]!.at, chapters[i]!.title).toBeGreaterThan(chapters[i - 1]!.at);
    expect(chapters[chapters.length - 1]!.at).toBeLessThan(seconds);
    for (const c of chapters) expect(c.title.length).toBeGreaterThan(0);
  });

  it("points a film's page at a page the site publishes", () => {
    // Every route, hand-written or synced, is a destination in sync-docs.mjs's own tables. A file on
    // disk proves nothing: a synced page is a gitignored copy that outlives its source.
    const sync = read("docs-site/sync-docs.mjs");
    for (const f of ALL) {
      if (f.page === undefined) continue;
      expect(f.page, f.id).toMatch(/^\/[a-z0-9-]+$/);
      expect(sync.includes(`, "${f.page.slice(1)}.md"]`), `${f.id}: the site publishes no ${f.page}`).toBe(true);
    }
  });
});

describe("the surfaces read films.json", () => {
  it("no theme file or docs page retypes a video id from it", () => {
    const pages = readdirSync("docs-site")
      .filter((f) => f.endsWith(".md"))
      .map((f) => `docs-site/${f}`);
    const theme = [
      ...readdirSync(THEME).map((f) => `${THEME}/${f}`),
      ...readdirSync(`${THEME}/components`).map((f) => `${THEME}/components/${f}`),
    ].filter((f) => /\.(vue|ts|json)$/.test(f));
    for (const file of [...pages, ...theme, "docs-site/site-markdown.mjs"]) {
      const text = read(file);
      for (const f of ALL) expect(text.includes(f.id), `${file} retypes ${f.id} (${f.title})`).toBe(false);
    }
  });

  it("the theme reads the JSON through films.ts, and /start shows a film for every door", () => {
    expect(read(`${THEME}/films.ts`)).toMatch(/from "\.\.\/\.\.\/\.\.\/site-shared\/films\.json"/);
    expect(read(`${THEME}/components/StartDoors.vue`)).toContain("SHORTS[id]");
    const start = read("docs-site/start.md");
    for (const tag of ["<StartDoors />", "<TutorialFilm />", "<MoreFilms />"]) expect(start, tag).toContain(tag);
  });

  it("the README's tutorial link is films.json's tutorial", () => {
    // The README is hand-written around its generated blocks; this fails when the id moves.
    const links = read("README.md").match(/https:\/\/youtu\.be\/[\w-]{11}/g) ?? [];
    expect(links).toContain(`https://youtu.be/${films.tutorial.id}`);
  });

  it("the /start.md copy writes a length the way the page does", () => {
    for (const n of [0, 9, 60, 61, 599, 600, ...ALL.map((f) => f.seconds), ...films.tutorial.chapters.map((c) => c.at)])
      expect(filmClock(n), String(n)).toBe(clock(n));
    expect(clock(68)).toBe("1:08");
  });

  it("a page loads nothing from YouTube until the visitor presses play", () => {
    expect(PLAYERS.length).toBeGreaterThan(0);
    for (const file of PLAYERS) {
      const text = read(file);
      // The player is the privacy-enhanced embed and exists only behind `v-if="playing"`.
      for (const host of text.match(/https:\/\/[\w.-]*(?:youtube|ytimg|youtu)[\w.-]*/g) ?? [])
        expect(["https://www.youtube-nocookie.com", "https://youtu.be"], `${file}: ${host}`).toContain(host);
      if (text.includes("<iframe")) expect(text, file).toMatch(/<iframe\s+v-if="playing"/);
      // A poster is a path on this site, never a thumbnail fetched from the video host.
      expect(text, file).not.toMatch(/ytimg|\/vi\//);
    }
    expect(read("docs-site/privacy.md")).toMatch(/until you press play/);
  });
});
