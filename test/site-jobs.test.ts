/**
 * `site-shared/jobs.json` is the single source of what ArchLang is for: five jobs, each with a real
 * example, a place to start, a limit and one before-and-after picture. This pins the copy, its
 * guardrails, that community projects are named by reference to `community.json`, and the pictures
 * `docs-site/job-pictures.mjs` draws. The links' pages and anchors are checked in
 * `test/docs-site-links.test.ts`.
 */
import { existsSync, readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import * as core from "../src/index.js";
// @ts-expect-error plain .mjs module without declarations
import * as jobPicturesModule from "../docs-site/job-pictures.mjs";
import { loadCommunity } from "../scripts/community-list.js";

type Picture = { src: string; width: number; height: number };
interface Job {
  id: string;
  title: string;
  gets: string;
  limit: string;
  picture: Picture & { alt: string; narrow: Picture };
  examples: { text: string; url: string }[];
  community: string[];
  communityUse?: string;
  start: { text: string; url: string }[];
}
interface Jobs {
  $comment: string;
  notFor: string;
  jobs: Job[];
}
type Table = Record<string, Record<string, unknown>>;
const { jobPictures, JOB_PICTURES, MIN_TEXT, SIDE } = jobPicturesModule as unknown as {
  jobPictures: (repo: string, c: object, jobs: Jobs, table?: Table) => { files: Record<string, string> };
  JOB_PICTURES: Table;
  MIN_TEXT: number;
  SIDE: number;
};
const load = (): Jobs => JSON.parse(readFileSync("site-shared/jobs.json", "utf8")) as Jobs;
const JOBS = load();
const { files } = jobPictures(process.cwd(), core, JOBS);
const withRow = (id: string, row: Record<string, unknown>): Table => ({
  ...JOB_PICTURES,
  [id]: { ...JOB_PICTURES[id], ...row },
});

suite("the five jobs (site-shared/jobs.json)", () => {
  it("says what each is, what you get and what it does not do, in the decided words and order", () => {
    expect(JOBS.jobs.map((j) => [j.id, j.title, j.gets, j.limit])).toEqual([
      [
        "app",
        "Your app or AI agent needs floor plans",
        "Drawings, room areas and connections as data, and error messages an agent can act on. No drawing engine to write.",
        "Your product still owns the design choices.",
      ],
      [
        "property",
        "Your business works with measured buildings",
        "One text file per property that exports to PDF, DXF, SVG and PNG.",
        "Not permit drawings, no BIM or IFC.",
      ],
      [
        "renovation",
        "You are measuring or renovating a real house",
        "Walls from tape measurements; existing, demolished and new work on one plan.",
        "Check it against the building; clearances are advisory.",
      ],
      [
        "website",
        "Your website, docs or repository shows plans",
        "The drawing is rebuilt from the text, so the two agree.",
        "On a built site, the drawing changes at the next build.",
      ],
      [
        "extend",
        "You want to add something it lacks",
        "Your own element or drawing sheet, without a fork.",
        "Independent packages, not reviewed.",
      ],
    ]);
    expect(JOBS.notFor).toBe(
      "A one-off sketch is quicker by hand; for permit drawings, BIM or photographs of a finished room, use another tool.",
    );
  });

  it("gives every job something real to open and somewhere to start", () => {
    for (const j of JOBS.jobs) {
      expect(j.examples.length + j.community.length, j.id).toBeGreaterThan(0);
      expect(j.start.length, j.id).toBeGreaterThan(0);
      for (const { text, url } of [...j.examples, ...j.start]) {
        expect(text, url).not.toBe("");
        expect(url).toMatch(/^https:\/\/(archlang\.uk|github\.com\/ChanMeng666\/archlang)\//);
        const inRepo = /^https:\/\/github\.com\/ChanMeng666\/archlang\/tree\/main\/(.+)$/.exec(url)?.[1];
        if (inRepo) expect(existsSync(inRepo), url).toBe(true);
      }
    }
  });

  it("names community projects by their community.json entry, and never retypes an author", () => {
    const { community } = loadCommunity();
    const known = community.map((e) => e.name);
    const named = JOBS.jobs.flatMap((j) => j.community);
    expect(named.length).toBeGreaterThan(0);
    for (const n of named) expect(known).toContain(n);
    for (const j of JOBS.jobs) expect(j.communityUse !== undefined, j.id).toBe(j.community.length > 0);
    const copy = JSON.stringify(JOBS.jobs.map((j) => ({ ...j, community: [] })));
    for (const e of community) {
      expect(copy).not.toContain(e.author);
      expect(copy).not.toContain(e.name);
    }
    // The picture of the one business project shows demo data, and the copy says so.
    expect(JOBS.jobs[1]!.communityUse).toContain("made-up data");
  });

  it("keeps the copy guardrails", () => {
    const { $comment: _, ...shown } = JOBS;
    const copy = JSON.stringify(shown);
    for (const banned of [
      /(?<![-\w])(first|only)\b/i,
      /\b(designs|arranges|lays out)\b/i,
      /\bblocks?\b/i,
      /before you see it/i,
      /\b\d+\s*(%|x faster|minutes?|hours?|stars?|forks?|downloads?)/i,
      /describe your home/i,
      /utm_/i,
    ])
      expect(banned.exec(copy)?.[0], String(banned)).toBeUndefined();
  });
});

suite("their before-and-after pictures (docs-site/job-pictures.mjs)", () => {
  it("draws each job twice, side by side and stacked, at the size jobs.json records", () => {
    expect(Object.keys(files).sort()).toEqual(JOBS.jobs.flatMap((j) => [`${j.id}.narrow.svg`, `${j.id}.svg`]).sort());
    for (const { id, picture } of JOBS.jobs) {
      for (const p of [picture, picture.narrow]) {
        const svg = files[p.src.replace("/job-pictures/", "")]!;
        expect(svg.startsWith(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${p.width} ${p.height}"`), id).toBe(
          true,
        );
        // An SVG in an <img> loads nothing else.
        expect(svg, id).not.toMatch(/<(script|image|foreignObject)\b|href="(?!#)/);
        const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
        expect(new Set(ids).size, `${id}: ids are unique`).toBe(ids.length);
        for (const m of svg.matchAll(/url\(#([^)]+)\)/g)) expect(ids, id).toContain(m[1]);
      }
      expect(picture.alt.length, id).toBeGreaterThan(60);
    }
  });

  it("keeps the words readable at 390 pixels: 11 or more on a phone's column", () => {
    for (const { id, picture } of JOBS.jobs) {
      expect((MIN_TEXT * 358) / picture.narrow.width, id).toBeGreaterThanOrEqual(11);
      expect(picture.narrow.width, id).toBeLessThanOrEqual(SIDE + 40);
    }
    // The same plan on a sheet that draws its words small is refused.
    expect(() =>
      jobPictures(process.cwd(), core, JOBS, withRow("app", { edits: [["  dims auto all\n", ""]] })),
    ).toThrow(/units high, under 20/);
  });

  it("quotes the compiler: the data, the message and the marked numbers are its own", () => {
    const missing = core.compile(JOB_PICTURES.extend!.source as string).diagnostics.find((d) => d.severity === "error");
    expect(missing?.message).toBe('Unknown statement "drum_kit"');
    expect(files["extend.svg"]).toContain("Unknown statement &quot;drum_kit&quot;");
    expect(files["app.svg"]).toMatch(/&quot;net_area_m2&quot;:\d+\.\d+/);
    for (const n of ["4800", "3200"]) expect(files["website.svg"]!.split(`>${n}<`).length - 1, n).toBeGreaterThan(1);
  });

  it("shows the renovation's own demolished and new walls, over the flat as it was", () => {
    const wallsOf = (src: string) => core.describe(src);
    const works = wallsOf(readFileSync("examples/showcase/renovation.arch", "utf8"));
    const before = wallsOf(readFileSync("docs/lessons/jobs/elm-court-before.arch", "utf8"));
    expect(before.bbox_outer).toEqual(works.bbox_outer);
    // Each demolished wall divides two rooms of the flat as it was.
    const at = (id: string) => before.rooms.find((r) => r.id === id)!.bbox;
    expect(at("r_kitchen").h).toBe(3400);
    expect(at("r_dining").y).toBe(3400);
    expect(at("r_living").x).toBe(3400);
    const planted = withRow("renovation", { status: { demolish: ["x_kitchen"], new: ["n_infill", "n_split"] } });
    expect(() => jobPictures(process.cwd(), core, JOBS, planted)).toThrow(/the demolish walls are x_dining, x_kitchen/);
  });

  it("fails when jobs.json records another size, another set of jobs or an edit that is not there", () => {
    const resized = load();
    resized.jobs[0]!.picture.height += 1;
    expect(() => jobPictures(process.cwd(), core, resized)).toThrow(/records another picture for app/);
    const fewer = load();
    fewer.jobs.pop();
    expect(() => jobPictures(process.cwd(), core, fewer)).toThrow(/the pictures are/);
    const gone = withRow("app", { edits: [["  scale 1:999\n", ""]] });
    expect(() => jobPictures(process.cwd(), core, JOBS, gone)).toThrow(/does not write/);
  });
});
