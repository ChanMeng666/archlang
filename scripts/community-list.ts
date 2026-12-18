/**
 * The package list (card RM9.205, owner ruling RM-D288) for every surface a reader or an AI starts
 * from: the README, the docs site's /extend page and `llms.txt`, plus a machine-readable copy served at
 * https://archlang.uk/community.json. `site-shared/community.json` is the single source: the official
 * packages, then the community projects with the marking every community entry carries. Each block
 * sits between `<!-- community:start -->` and `<!-- community:end -->`; on the first run (no markers
 * yet) it is inserted before the surface's anchor heading. `npm run gen:doors` writes it (the README and
 * `llms.txt` are its surfaces already, and one file has one generator). {@link renderBlock} and
 * {@link applyBlock} are pure so `test/site-community.test.ts` can regenerate in memory.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");

export const START = "<!-- community:start -->";
export const END = "<!-- community:end -->";
export const SOURCE = "site-shared/community.json";
export const SERVED = "docs-site/public/community.json";

export interface Entry {
  name: string;
  what: string;
  use: string;
  page: string;
  source: string;
  licence: string;
}
export interface CommunityEntry extends Entry {
  author: string;
  /**
   * The listing tier (RM-D288): `package` meets every npm condition of the criteria; `tool` is a
   * public repository under an OSI licence, and this list carries the independence marking for it.
   */
  tier: "package" | "tool";
  /** Where it is published: "npm" or "GitHub". */
  on: string;
}
export interface Community {
  criteria: string;
  json: string;
  communityNote: string;
  /** The marking each served community entry carries, worded for one entry read on its own. */
  entryNote: string;
  official: Entry[];
  community: CommunityEntry[];
}

export type Style = "readme" | "extend" | "llms";

/**
 * The fold the /extend block's tables sit in. `docs-site/site-markdown.mjs` drops exactly these two
 * lines and the closing tag from `/extend.md`, keeping everything between them.
 */
export const FOLD_CLASS = "full-list";
export const FOLD_SUMMARY = "Show the tables";

/**
 * One surface: the file, how its block is written, and the heading to insert before on the first run.
 * A surface with a `template` is written whole: the template (hand-written, with an empty block where
 * the list goes) with the block filled in. `docs-site/extend.md` is one (card RM9.231): the local hook
 * refuses a hand edit of any `gen:doors` artifact, hand-written part included, so the page's words
 * live in the template and the page is only ever written by this generator. The template sits outside
 * `docs-site/`, where every Markdown file would be a page.
 */
export const SURFACES: readonly { file: string; style: Style; anchor: string; template?: string }[] = [
  { file: "README.md", style: "readme", anchor: "## For your agent" },
  {
    file: "docs-site/extend.md",
    style: "extend",
    anchor: "## For developers",
    template: "scripts/templates/extend.md",
  },
  { file: "llms.txt", style: "llms", anchor: "## Machine-native artifacts (served at the docs-site root)" },
];

/** A template's text, refused unless it holds the block empty: words between its markers would never be published. */
export function templateText(text: string, template: string): string {
  if (!text.includes(`${START}\n${END}`) && !text.includes(`${START}\r\n${END}`))
    throw new Error(`${template}: keep the community block empty (${START} then ${END} on the next line)`);
  return text;
}

export const loadCommunity = (): Community => JSON.parse(readFileSync(resolve(ROOT, SOURCE), "utf8")) as Community;

/**
 * The served copy: the source without its `$comment`, so a reader gets data only, and with the
 * marking on every community entry, so one entry read on its own still carries it.
 */
export function servedJson(raw: string): string {
  const { $comment: _drop, ...data } = JSON.parse(raw) as Record<string, unknown> & Community;
  data.community = data.community.map((e) => ({ ...e, marking: data.entryNote }));
  return `${JSON.stringify(data, null, 2)}\n`;
}

/** A table cell: no raw `|` (it would split the cell) and no line break (a character map, not a replace chain). */
const CELL_ESC: Record<string, string> = { "|": "\\|", "\r": " ", "\n": " " };
const cell = (s: string): string => Array.from(s, (ch) => CELL_ESC[ch] ?? ch).join("");
/** A start cell: a command or tag in code; prose (it holds a link or its own code) as written. */
const COMMAND = /^(npx|npm|git|claude)\b/;
const code = (s: string): string => (COMMAND.test(s) ? `\`${cell(s)}\`` : cell(s));

function officialTable(c: Community): string {
  const rows = c.official.map(
    (e) => `| [${cell(e.name)}](${e.page}) | ${cell(e.what)} | ${code(e.use)} | ${cell(e.licence)} |`,
  );
  return ["| Package | What it does | Start | Licence |", "|---|---|---|---|", ...rows].join("\n");
}

function communityTable(c: Community): string {
  const rows = c.community.map(
    (e) =>
      `| [${cell(e.name)}](${e.page}) | ${cell(e.author)} | ${cell(e.what)} | ${code(e.use)} | ${cell(e.on)}, [source](${e.source}) | independent ${e.tier}, not reviewed | ${cell(e.licence)} |`,
  );
  return [
    "| Project | By | What it does | Start | Where | Listed as | Licence |",
    "|---|---|---|---|---|---|---|",
    ...rows,
  ].join("\n");
}

const listLine = (e: Entry, by?: string): string =>
  `- [${e.name}](${e.page})${by ? ` (by ${by}, independent ${(e as CommunityEntry).tier})` : ""}: ${e.what} Start: ${COMMAND.test(e.use) ? `\`${e.use}\`` : e.use}. Licence ${e.licence}.`;

/** The block for one surface, markers included. */
export function renderBlock(c: Community, style: Style): string {
  let body: string;
  if (style === "llms") {
    body = [
      "## Packages and extensions",
      "",
      `The packages and tools built on ArchLang that we know of, also as JSON: ${c.json}`,
      "",
      "Official (maintained in this repository):",
      ...c.official.map((e) => listLine(e)),
      "",
      `Community: ${c.communityNote}`,
      ...c.community.map((e) => listLine(e, e.author)),
    ].join("\n");
  } else if (style === "readme") {
    body = [
      "## Packages and extensions",
      "",
      `The packages and tools built on ArchLang that we know of, in one list (also [as JSON](${c.json})).`,
      "",
      "**Official**, maintained in this repository:",
      "",
      officialTable(c),
      "",
      "**Community**, built by others:",
      "",
      communityTable(c),
      "",
      `${c.communityNote} [Listing criteria](${c.criteria}).`,
    ].join("\n");
  } else {
    // /extend shows these packages as cards first (components/PackageCards.vue, card RM9.231), so
    // here they are the full list, folded: the same order (community first), every field, and no
    // heading of their own, because the cards own `#community-packages` and `#archlang-packages`.
    body = [
      "## The full list",
      "",
      "Every package above in two tables, with how to start each one and its licence. The whole list is also [JSON](/community.json).",
      "",
      `<details class="${FOLD_CLASS}">`,
      `<summary>${FOLD_SUMMARY}</summary>`,
      "",
      `**Community packages.** ${c.communityNote} See the [community listing criteria](/reference#community-packages).`,
      "",
      communityTable(c),
      "",
      "**ArchLang packages**, maintained in the ArchLang repository:",
      "",
      officialTable(c),
      "",
      "</details>",
    ].join("\n");
  }
  return `${START}\n${body}\n${END}`;
}

/** `text` with the block replaced between the markers, or inserted before `anchor`. */
export function applyBlock(text: string, block: string, anchor: string): string {
  const s = text.indexOf(START);
  const e = text.indexOf(END);
  if (text.indexOf(START, s + 1) >= 0 || text.indexOf(END, e + 1) >= 0)
    throw new Error(
      "more than one community block: keep exactly one <!-- community:start --> … <!-- community:end -->",
    );
  if (s >= 0 !== e >= 0 || (s >= 0 && e < s)) throw new Error("unpaired community markers");
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const b = block.replace(/\n/g, eol);
  if (s >= 0) return text.slice(0, s) + b + text.slice(e + END.length);
  const at = text.indexOf(`\n${anchor}`);
  if (at < 0) throw new Error(`anchor "${anchor}" not found`);
  return `${text.slice(0, at + 1)}${b}${eol}${eol}${text.slice(at + 1)}`;
}

/** `text` of `file` with its community block applied, or unchanged when `file` is not a surface. */
export function withCommunity(file: string, text: string, c: Community = loadCommunity()): string {
  const s = SURFACES.find((x) => x.file === file);
  return s ? applyBlock(text, renderBlock(c, s.style), s.anchor) : text;
}

/** Writes the surfaces `gen:doors` does not write itself, and the served JSON. */
export function writeCommunity(): void {
  const raw = readFileSync(resolve(ROOT, SOURCE), "utf8");
  const c = JSON.parse(raw) as Community;
  for (const s of SURFACES) {
    const path = resolve(ROOT, s.file);
    // A templated surface is written whole from its template; any other keeps what is outside its block.
    const text = s.template
      ? templateText(readFileSync(resolve(ROOT, s.template), "utf8"), s.template)
      : readFileSync(path, "utf8");
    writeFileSync(path, withCommunity(s.file, text, c));
    process.stdout.write(`✓ community ${s.template ? `page from ${s.template}` : "block"} in ${s.file}\n`);
  }
  writeFileSync(resolve(ROOT, SERVED), servedJson(raw));
  process.stdout.write(`✓ ${SERVED}\n`);
}
