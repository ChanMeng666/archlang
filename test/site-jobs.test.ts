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
  examples: { text: string; url: string; authorOf?: string }[];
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
    const credited = JOBS.jobs.flatMap((j) => j.examples.flatMap((e) => e.authorOf ?? []));
    expect(credited).toHaveLength(1);
    for (const n of credited) expect(known).toContain(n);
    const words = (e: Job["examples"][number]) => ({ text: e.text, url: e.url });
    const copy = JSON.stringify(JOBS.jobs.map((j) => ({ ...j, community: [], examples: j.examples.map(words) })));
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

  it("quotes the compiler: the areas, the message and the marked numbers are its own", () => {
    const app = core.describe(readFileSync(JOB_PICTURES.app!.plan as string, "utf8"));
    expect(app.rooms.map((r) => r.id)).toEqual(["main", "hall", "bath"]);
    for (const r of app.rooms)
      expect(files["app.svg"]).toContain(
        `{&quot;id&quot;:&quot;${r.id}&quot;,&quot;net_area_m2&quot;:${r.net_area_m2}}`,
      );
    for (const n of ["4800", "3200"]) expect(files["website.svg"]!.split(`>${n}<`).length - 1, n).toBeGreaterThan(1);
  });

  it("draws the element of the page its link opens, and that plan's own error without it", () => {
    const page = readFileSync("docs-site/extend.md", "utf8");
    const statement = /const statement = "(.+)";/.exec(page)![1]!;
    const workshop = /const workshop = `([^`]+)`;/.exec(page)![1]!;
    const without = core.compile(workshop.replace("\n}", `\n  ${statement}\n}`)).diagnostics;
    const message = without.find((d) => d.severity === "error")!.message;
    expect(message).toBe('Unknown statement "deskpad"');
    expect(files["extend.svg"]).toContain(`>${message.replaceAll('"', "&quot;")}<`);
    expect(JOBS.jobs[4]!.examples.map((e) => e.url)).toEqual(["https://archlang.uk/extend#without-a-fork"]);
  });

  it("shows the renovation's own walls: the flat before is that plan's existing and demolished walls", () => {
    const irOf = (file: string) => core.resolvePlan(readFileSync(file, "utf8")).ir!;
    // `drawn` still holds the walls that come out.
    const works = irOf("examples/showcase/renovation.arch").drawn!;
    const before = irOf("docs/lessons/jobs/elm-court-before.arch");
    type Walls = typeof works.walls;
    /** The 50 mm steps (the plans' grid) each wall's centre line covers. */
    const steps = (walls: Walls) => {
      const out = new Set<string>();
      for (const w of walls) {
        const pts = w.closed ? [...w.points, w.points[0]!] : w.points;
        for (let i = 0; i + 1 < pts.length; i++) {
          const [a, b] = [pts[i]!, pts[i + 1]!];
          const [dx, dy] = [b.x - a.x, b.y - a.y];
          expect(dx === 0 || dy === 0, w.id).toBe(true);
          const n = Math.abs(dx + dy) / 50;
          expect(Number.isInteger(n), w.id).toBe(true);
          for (let s = 0; s < n; s++)
            out.add(`${a.x + (dx * (s + 0.5)) / n},${a.y + (dy * (s + 0.5)) / n},${dx ? "h" : "v"}`);
        }
      }
      return out;
    };
    const added = works.walls.filter((w) => w.status === "new");
    expect(added.map((w) => w.id)).toEqual(["n_split", "n_infill"]);
    const split = steps(added.filter((w) => w.id === "n_split"));
    const old = steps(before.walls);
    // The infill stands where the old flat had its bedroom door, in a wall that was there already.
    const kept = [...steps(works.walls)].filter((s) => !split.has(s));
    expect(old.size).toBeGreaterThan(800);
    expect([...old].sort()).toEqual(kept.sort());
    const infill = added.find((w) => w.id === "n_infill")!.points;
    const door = before.walls.flatMap((w) => w.openings).find((o) => o.at.y === infill[0]!.y && o.at.x === 7750)!;
    expect([door.at.x - door.width / 2, door.at.x + door.width / 2]).toEqual(infill.map((p) => p.x));
    // The picture keeps every name the open room has.
    for (const name of ["Kitchen /", "Dining /", "Living"]) expect(files["renovation.svg"]).toContain(`>${name}<`);
    const planted = withRow("renovation", { status: { demolish: ["x_kitchen"], new: ["n_infill", "n_split"] } });
    expect(() => jobPictures(process.cwd(), core, JOBS, planted)).toThrow(/the demolish walls are x_dining, x_kitchen/);
  });

  it("refuses a drawing with a part outside its frame, and draws the flat's whole roof edge", () => {
    expect(files["property.svg"]).toContain("-A-ROOF");
    // This plan's balcony reaches past its walls and dimension lines.
    const wide = withRow("property", { plan: "examples/showcase/renovation.arch" });
    expect(() => jobPictures(process.cwd(), core, JOBS, wide)).toThrow(/parts of A-FLOR-BALC reach outside the frame/);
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
