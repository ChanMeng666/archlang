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
  who: string;
  gets: string;
  limit: string;
  homeLimit?: string;
  picture: Picture & { alt: string; narrow: Picture };
  examples: { text: string; url: string; authorOf?: string }[];
  community: string[];
  communityUse?: string;
  steps: { text: string; code?: string; link?: { text: string; url: string } }[];
  start: { text: string; url: string }[];
}
interface Jobs {
  $comment: string;
  whoFor: string;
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
        "Drawings, and each room's area and connections as data. Mistakes come back as messages your code or an AI agent (an AI that runs tools on its own) can act on. No drawing engine to write.",
        "Your product decides the rooms and where they go; ArchLang draws and checks them.",
      ],
      [
        "property",
        "Your business works with measured buildings",
        "One text file per property that exports to PDF, SVG, PNG and DXF (for CAD programs).",
        "Not permit drawings, and no BIM or IFC (the building models architects exchange).",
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
        "Your own element or drawing sheet, without a fork (your own copy of ArchLang to maintain).",
        "Independent packages, not reviewed.",
      ],
    ]);
    // Two jobs read stronger without their limit, so the home card, which has no limit line, says it in few words.
    expect(JOBS.jobs.flatMap((j) => (j.homeLimit ? [[j.id, j.homeLimit]] : []))).toEqual([
      ["app", "Your AI or your product decides the rooms; ArchLang draws and checks them."],
      ["website", "On a built site, it changes at the next build."],
    ]);
    expect(JOBS.notFor).toBe(
      "A one-off sketch is quicker by hand; for permit drawings, BIM or photographs of a finished room, use another tool.",
    );
    expect(JOBS.whoFor).toBe("For landlords, renovators and app builders.");
  });

  it("says who has each job, and two to four steps that do it", () => {
    for (const j of JOBS.jobs) {
      expect(j.who, j.id).toMatch(/^You .+\.$/);
      expect(j.steps.length, j.id).toBeGreaterThanOrEqual(2);
      expect(j.steps.length, j.id).toBeLessThanOrEqual(4);
      for (const { text, code, link } of j.steps) {
        expect(text, j.id).toMatch(code ? /^[A-Z].+[.:]$/ : /^[A-Z].+\.$/);
        if (link) expect(link.url).toMatch(/^https:\/\/(playground\.)?archlang\.uk\//);
      }
    }
  });

  // A reader who does not write code meets these words here, so each is said in plain words beside it.
  it("explains a developer's word where it uses one, and gives the unit with every size", () => {
    for (const j of JOBS.jobs) {
      const prose = [j.title, j.who, j.gets, j.communityUse ?? "", j.limit, ...j.steps.map((s) => s.text)].join("\n");
      expect(prose, j.id).not.toMatch(/\b(CLI|CI|npx|stdout|repo)\b/);
      if (/\bagents?\b/.test(prose)) expect(prose, j.id).toContain("an AI agent (an AI that runs tools on its own)");
      if (/\bfork\b/.test(prose)) expect(prose, j.id).toContain("a fork (your own copy of ArchLang");
      const typed = j.steps.map((s) => `${s.text}\n${s.code ?? ""}`).join("\n");
      if (/\b\d{3,}\b/.test(typed)) expect(prose, j.id).toMatch(/\bmm\b|millimetres/);
    }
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

  // Each step is followed as written: the edit it asks for is made, and the plan before and after it compiles.
  it("asks in its steps for edits that work, and raise no warning", () => {
    const job = (id: string) => JOBS.jobs.find((j) => j.id === id)!;
    const clean = (source: string, ignore: (string | undefined)[] = []) => {
      expect(core.compile(source).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      expect(core.lint(source).map((d) => d.code)).toEqual(ignore);
      return core.compile(source).svg;
    };
    const change = (source: string, from: string, to: string): string => {
      expect(source.split(from), from).toHaveLength(2);
      return source.replace(from, to);
    };

    const line = /`(window on [^`]+)` in the text and change (\d+) to (\d+)/.exec(job("property").steps[1]!.text)!;
    const flat = readFileSync("examples/two-bed.arch", "utf8");
    // The flat's scale has no paper, and says so before the edit too.
    const scale = core.lint(flat).map((d) => d.code);
    expect(scale).toEqual(["W_SCALE_WITHOUT_PAPER"]);
    const wider = change(flat, line[1]!, line[1]!.replace(line[2]!, line[3]!));
    expect(clean(wider, scale)).not.toBe(clean(flat, scale));

    // The text to give an AI describes a flat that can be drawn: its rooms, as it places them, with its doors
    // and windows and the walls the renovation steps use, have the sizes it lists, and lint asks for no more
    // than the bathroom's fixtures.
    const brief = job("property").steps[2]!.code!;
    const sizes = [...brief.matchAll(/^- (\w+): (\d+) x (\d+)$/gm)].map((m) => [m[1]!, +m[2]!, +m[3]!] as const);
    expect(sizes.map(([name]) => name)).toEqual(["Living", "Bedroom", "Hall", "Bathroom"]);
    // An AI told less puts openings where it likes and fills the bathroom: the text says what to leave alone.
    expect(brief).toContain("Add no rooms, doors, windows or furniture that I have not listed.");
    expect(brief).toContain("how far along its wall each door and window is: tell me what you used.");
    // `place` below is these three lines, in ArchLang.
    expect(/Which rooms touch:\n([\s\S]+?)\n\n/.exec(brief)![1]!.split("\n")).toEqual([
      "- Bedroom is to the right of Living.",
      "- Hall is below Living.",
      "- Bathroom is below Bedroom and to the right of Hall.",
    ]);
    const place = ["at (0,0)", "right-of Living align top", "below Living align left", "right-of Hall align top"];
    const wide = (words: RegExp) => +words.exec(brief)![1]!;
    // Each room has an outer and a shared wall on both axes: 100 and 50 of it lie inside its `size`.
    const asked = [
      'plan "Brief" {',
      ...sizes.map(([name, w, d], i) => {
        const uses = ["living", "bedroom", "hall", "bath"][i];
        return `  room id=${name} ${place[i]} size ${w + 150}x${d + 150} label "${name}" uses ${uses}`;
      }),
      "  walls from rooms exterior 200 partition 100",
      `  door on Hall.bottom at 1000 from start width ${wide(/from outside into Hall, (\d+) wide/)}`,
      `  door between Hall and Living at 1000 from start width ${wide(/between Hall and Living, (\d+) wide/)}`,
      `  door between Living and Bedroom at 2600 from start width ${wide(/between Living and Bedroom, (\d+) wide/)}`,
      `  door between Hall and Bathroom at 900 from start width ${wide(/between Hall and Bathroom, (\d+) wide/)}`,
      `  window on Living.top at 2000 from start width ${wide(/Living, top wall, (\d+) wide/)}`,
      `  window on Bedroom.top at 1800 from start width ${wide(/Bedroom, top wall, (\d+) wide/)}`,
      "}",
    ].join("\n");
    clean(asked, ["W_ROOM_NO_FIXTURE"]);
    expect(core.describe(asked).rooms.map((r) => r.net_area_m2)).toEqual(
      sizes.map(([, w, d]) => expect.closeTo((w * d) / 1e6, 2)),
    );

    const [, paste, wall, next] = job("renovation").steps;
    const home = paste!.code!;
    clean(home);
    const added = (l: string): string => `${home.slice(0, home.lastIndexOf("}"))}${l}\n}`;
    for (const status of ["demolish", "new"]) {
      const source = added(wall!.code!.replace("demolish", status));
      clean(source);
      expect(core.describe(source).wall_status!.counts, status).toMatchObject({ [status]: 1 });
    }
    expect(paste!.text).toContain("`clear 4150x3800`");
    // Another room size, as the steps say to write it: the wall's end and the next room follow the depth.
    const own = (s: string): string =>
      s.replace("4150x3800", "5200x3150").replace("3550x3800", "3550x3150").replace("(2000,4000)", "(2000,3350)");
    clean(own(home));
    clean(own(added(wall!.code!)));
    for (const s of [added(next!.code!), added(`${wall!.code!}\n${next!.code!}`)]) {
      clean(s);
      clean(own(s));
      expect(core.describe(s).rooms).toHaveLength(2);
    }
    // Rooms of different depths: `size` in each, with the walls' share the step names. The net area is
    // the taped one where one kind of wall stands along a whole edge, so a wrong share shows there.
    const said = /add the walls yourself: (\d+) for each outer side and (\d+) for each side shared/.exec(next!.text)!;
    const [outer, shared] = [+said[1]!, +said[2]!];
    expect(next!.text).toContain(`that is ${outer + shared} on each width and ${2 * outer} on each depth`);
    expect(next!.text).toContain(`a room between two others gets ${2 * shared} on its width`);
    const third = next!
      .code!.replaceAll("bedroom", "office")
      .replace("Bedroom", "Office")
      .replace("right-of living", "right-of bedroom")
      .replace("between living", "between bedroom");
    const depths = (source: string, sizes: [w: number, d: number][], shallow: number): void => {
      let i = 0;
      const clear = source.replace(/clear \d+x\d+/g, () => `clear ${sizes[i++]!.join("x")}`);
      expect(i).toBe(sizes.length);
      const codes = [...core.lint(clear), ...core.compile(clear).diagnostics].map((d) => d.code);
      expect(codes).toContain("E_ROOM_CLEAR_EDGE");
      i = 0;
      const sized = clear.replace(/clear (\d+)x(\d+)/g, (_, w, d) => {
        const ends = Number(i === 0) + Number(i === sizes.length - 1);
        i++;
        return `size ${+w + ends * outer + (2 - ends) * shared}x${+d + 2 * outer}`;
      });
      // A third room in a row is reached through the bedroom, and lint says so.
      clean(sized, sizes.length > 2 ? ["W_ROOM_VIA_PRIVATE"] : []);
      const [w, d] = sizes[shallow]!;
      expect(core.describe(sized).rooms[shallow]!.net_area_m2).toBeCloseTo((w * d) / 1e6, 2);
    };
    const two = added(next!.code!);
    depths(
      two,
      [
        [4150, 3800],
        [3550, 3150],
      ],
      1,
    );
    depths(
      two,
      [
        [4150, 3800],
        [3550, 4400],
      ],
      0,
    );
    depths(
      added(`${next!.code!}\n${third}`),
      [
        [4150, 3800],
        [3550, 3150],
        [3000, 4400],
      ],
      1,
    );
    // The wall's two ends lie on the outer walls' centrelines, 200 further apart than the room is deep.
    expect(wall!.text).toContain("4000 is the room's depth plus 200");
    expect(core.describe(home).rooms[0]!.bbox).toMatchObject({ y: 0, h: 4000 });

    const site = job("website").steps;
    const file = /src="https:\/\/archlang\.uk\/(examples\/[a-z0-9-]+\.arch)"/.exec(site[0]!.code!)![1]!;
    expect(site[1]!.link!.url).toBe(`https://archlang.uk/${file}`);
    const [, from, to] = /`(width \d+)` \(millimetres\) to `(width \d+)`/.exec(site[2]!.text)!;
    const plan = readFileSync(file, "utf8");
    expect(clean(change(plan, from!, to!))).not.toBe(clean(plan));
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

  it("gives the workshop the way in that ArchLang asks for, and refuses any plan with a shut room", () => {
    const line = JOB_PICTURES.extend!.door as string[];
    expect(files["extend.svg"]).toContain(`>${line[1]!.trim()}<`);
    // The leaf's swing: an arc of the door's own width.
    expect(files["extend.svg"]).toMatch(/A-DOOR"[^>]*>[\s\S]*? A 900 900 /);
    const shut = withRow("extend", { door: [line[0]!, ""] });
    expect(() => jobPictures(process.cwd(), core, JOBS, shut)).toThrow(/extend: no way into shop/);
    const closed = withRow("app", {
      edits: [
        ...(JOB_PICTURES.app!.edits as unknown[]),
        ["  door between hall and bath at 1100 from start width 800 swing into bath\n", ""],
      ],
    });
    expect(() => jobPictures(process.cwd(), core, JOBS, closed)).toThrow(/no way into bath/);
  });

  it("says the unit beside every text file it shows", () => {
    for (const id of ["app", "property", "website", "extend"])
      for (const f of [`${id}.svg`, `${id}.narrow.svg`]) expect(files[f], f).toContain(">sizes in mm<");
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
