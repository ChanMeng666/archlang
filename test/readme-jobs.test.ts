/**
 * The README's five jobs (card RM9.873), which `gen:doors` writes from `site-shared/jobs.json`: every
 * field is on the page, in order, with addresses that work on GitHub and npm alike, community projects
 * come from `community.json` with that file's note, and the README stays short.
 */
import { readFileSync } from "node:fs";
import MarkdownIt from "markdown-it";
import { describe, expect, it } from "vitest";
import { END, loadCommunity, START, whatNot } from "../scripts/community-list.js";
import { EXTENSION_FILE, extensionFile, JOBS, loadDoors, readmeFill } from "../scripts/gen-doors.js";
import { loadJobs, renderJobs } from "../scripts/readme-jobs.js";
import { linkableExamples } from "../scripts/readme-permalinks.js";

const read = (p: string): string => readFileSync(p, "utf8").replaceAll("\r\n", "\n");
const readme = read("README.md");
const jobs = loadJobs();
const community = loadCommunity();

/** The words a reader sees once Markdown is drawn: the text between tags, folds included; no alt text, no URL. */
function visibleWords(markdown: string): number {
  const html = new MarkdownIt({ html: true, linkify: true }).render(markdown);
  let text = "";
  for (let i = 0; i < html.length; ) {
    if (html.startsWith("<!--", i)) i = html.indexOf("-->", i) + 3;
    else if (html[i] === "<") {
      let quote = "";
      for (i++; html[i] !== ">" || quote; i++) {
        if (quote) quote = html[i] === quote ? "" : quote;
        else if (html[i] === '"') quote = '"';
      }
      i++;
      text += "\n";
    } else {
      const next = html.indexOf("<", i);
      text += html.slice(i, next < 0 ? undefined : next);
      i = next < 0 ? html.length : next;
    }
  }
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

describe("the README's five jobs", () => {
  const section = readme.split("\n## What it's for\n")[1]!.split("\n## ")[0]!;
  const parts = section.split("\n### ").slice(1);

  it("has the five of jobs.json, in order, each with every field", () => {
    expect(parts.map((p) => p.split("\n")[0])).toEqual(jobs.jobs.map((j) => j.title));
    expect(parts).toHaveLength(5);
    for (const [i, job] of jobs.jobs.entries()) {
      const part = parts[i]!;
      expect(part.split("\n")[2], job.id).toBe(job.gets);
      expect(part, job.id).toContain(`- **Limit:** ${job.limit}`);
      const at = [...job.examples, ...job.start].map((l) => part.indexOf(`[${l.text}](${l.url})`));
      for (const p of at) expect(p, job.id).toBeGreaterThan(0);
      expect([...at].sort((a, b) => a - b)).toEqual(at);
    }
  });

  it("draws each picture from its absolute address, the narrow one on a phone, with its alt", () => {
    for (const [i, job] of jobs.jobs.entries()) {
      const drawn = new MarkdownIt({ html: true }).render(parts[i]!);
      expect(drawn.match(/<img /g), job.id).toHaveLength(1);
      expect(drawn).toContain(`srcset="https://archlang.uk/job-pictures/${job.id}.narrow.svg"`);
      expect(drawn).toContain(`src="https://archlang.uk/job-pictures/${job.id}.svg"`);
      const alt = /<img [^>]*alt="([^"]*)"/.exec(drawn)?.[1]?.replaceAll("&quot;", '"').replaceAll("&amp;", "&");
      expect(alt, job.id).toBe(job.picture.alt);
    }
  });

  it("credits every community project it names and says none was reviewed, then ends on what to use instead", () => {
    let named = 0;
    for (const [i, job] of jobs.jobs.entries())
      for (const name of job.community) {
        const e = community.community.find((x) => x.name === name)!;
        expect(parts[i]).toContain(`[${name}](${e.page}) by ${e.author} (independent ${e.tier})`);
        named++;
      }
    expect(named).toBeGreaterThanOrEqual(5);
    // The note stands in full once, beside the projects' pictures; the jobs say the short of it and link there.
    expect(section).toContain("independent and not reviewed. [Their pictures, and what that means](#built-by-others)");
    expect(readme.split(community.communityNote)).toHaveLength(2);
    expect(readme.split("\n## Built by others\n")[1]!.trimStart().startsWith(community.communityNote)).toBe(true);
    // The two houses are another person's work: the author is read from community.json.
    const houses = jobs.jobs.flatMap((j) => j.examples).find((e) => e.authorOf)!;
    const author = community.community.find((x) => x.name === houses.authorOf)!.author;
    expect(section).toContain(`](${houses.url}) by ${author}`);
    expect(section.trimEnd().endsWith(jobs.notFor)).toBe(true);
    const unknown = { ...jobs, jobs: [{ ...jobs.jobs[0]!, community: ["nobody"] }] };
    expect(() => renderJobs(unknown, community)).toThrow(/nobody, which is not in community\.json/);
  });

  it("is written from one slot, never typed into the template", () => {
    const template = read("scripts/templates/README.md");
    for (const j of jobs.jobs) for (const s of [j.title, j.gets]) expect(template).not.toContain(s);
    const fill = readmeFill(loadDoors(), linkableExamples());
    expect(() => fill("README.md", template.replace(JOBS, ""))).toThrow(/exactly once/);
    expect(() => fill("README.md", `${template}${JOBS}`)).toThrow(/exactly once/);
  });
});

describe("the README's list of projects", () => {
  it("says what each is, and what the roof frame is not", () => {
    const said = community.community.map(whatNot);
    expect(said.filter((s) => s !== "")).toEqual([", not a structural design"]);
    expect(readme).toContain("A timber roof frame, not a structural design, by ");
  });
});

describe("the README's length", () => {
  it("counts what is read, not markup, addresses, comments or alt text", () => {
    expect(
      visibleWords('# Two words\n\n<!-- no no -->\n<img src="a.svg" alt="no > no" /> [three](https://x.y) · `four`'),
    ).toBe(4);
  });

  it("stays under 1,000 words without the list of other people's projects (1,846 before RM9.873)", () => {
    // The list of other people's projects grows with each one, so it is not part of the ceiling.
    const own = readme.slice(0, readme.indexOf(START)) + readme.slice(readme.indexOf(END));
    const words = visibleWords(own);
    expect(words).toBeGreaterThan(500);
    expect(words).toBeLessThanOrEqual(1000);
  });
});

describe(EXTENSION_FILE, () => {
  it("is what gen:doors writes from the /extend template, with nothing left to fill in", () => {
    const file = read(EXTENSION_FILE);
    expect(file).toBe(extensionFile());
    expect(file).not.toMatch(/%\w+%|<!-- extension/);
    expect(() => extensionFile("# no markers")).toThrow(/missing extension start markers/);
  });

  it("leaves no program in the README, which links to it", () => {
    expect(readme).not.toContain("```js");
    expect(readme).toContain(`](${EXTENSION_FILE})`);
  });
});
