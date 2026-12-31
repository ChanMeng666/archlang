/**
 * The README's five jobs (card RM9.873), written by `npm run gen:doors` from `site-shared/jobs.json`: per
 * job its picture, what you get, real examples, where to start and its limit, then the line on when to
 * use something else. Projects by other people are named from `site-shared/community.json`, never
 * retyped, with that file's note. {@link renderJobs} is pure so `test/readme-jobs.test.ts` can
 * regenerate it in memory.
 *
 * GitHub and npm both show this file, so every address is absolute. On GitHub a phone gets the narrow picture.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { attr, type Community } from "./community-list.js";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const SITE = "https://archlang.uk";
/** Below this viewport width the two sides of a picture stand one above the other. */
export const NARROW_BELOW_PX = 700;

interface Link {
  text: string;
  url: string;
  /** The `community.json` entry whose author also made this example. */
  authorOf?: string;
}
export interface Job {
  id: string;
  title: string;
  gets: string;
  picture: { src: string; alt: string; narrow: { src: string } };
  examples: Link[];
  /** Names of `community.json` entries; `communityUse` says what those projects show here. */
  community: string[];
  communityUse?: string;
  start: Link[];
  limit: string;
}
export interface Jobs {
  /** Who ArchLang is for, one line: the home page's first screen and `llms.txt`. */
  whoFor: string;
  notFor: string;
  jobs: Job[];
}

export const loadJobs = (): Jobs => JSON.parse(readFileSync(resolve(ROOT, "site-shared/jobs.json"), "utf8")) as Jobs;

function entry(c: Community, name: string, id: string): Community["community"][number] {
  const e = c.community.find((x) => x.name === name);
  if (!e) throw new Error(`jobs.json: ${id} names ${name}, which is not in community.json`);
  return e;
}

function renderJob(job: Job, c: Community): string {
  const projects = job.community.map((name) => {
    const e = entry(c, name, job.id);
    return `[${e.name}](${e.page}) by ${e.author} (independent ${e.tier})`;
  });
  const links = (list: Link[]): string =>
    list
      .map((l) => `[${l.text}](${l.url})${l.authorOf ? ` by ${entry(c, l.authorOf, job.id).author}` : ""}`)
      .join(" · ");
  return [
    `### ${job.title}`,
    "",
    job.gets,
    "",
    "<picture>",
    `  <source media="(max-width: ${NARROW_BELOW_PX}px)" srcset="${attr(SITE + job.picture.narrow.src)}" />`,
    `  <img src="${attr(SITE + job.picture.src)}" width="100%" alt="${attr(job.picture.alt)}" />`,
    "</picture>",
    "",
    ...(job.examples.length > 0 ? [`- **Examples:** ${links(job.examples)}`] : []),
    ...(projects.length > 0
      ? [`- **By other people:** ${projects.join(", ")}. ${job.communityUse ?? ""}`.trimEnd()]
      : []),
    `- **Start here:** ${links(job.start)}`,
    `- **Limit:** ${job.limit}`,
  ].join("\n");
}

/** The whole section, heading included. */
export function renderJobs(j: Jobs, c: Community): string {
  return [
    "## What it's for",
    ...j.jobs.map((job) => renderJob(job, c)),
    "The projects by other people are independent and not reviewed. [Their pictures, and what that means](#built-by-others).",
    `**When to use something else.** ${j.notFor}`,
  ].join("\n\n");
}
