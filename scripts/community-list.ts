/**
 * The package list (card RM9.205, owner ruling RM-D288) for every surface a reader or an AI starts
 * from: the README, the docs site's /extend page and `llms.txt`, plus a machine-readable copy served at
 * https://archlang.uk/community.json. `site-shared/community.json` is the single source: the official
 * packages, then the community projects with the marking every community entry carries. Each block
 * sits between `<!-- community:start -->` and `<!-- community:end -->`; on the first run (no markers
 * yet) it is inserted before the surface's anchor heading. `npm run gen:doors` writes it (the README and
 * `llms.txt` are its surfaces already, and one file has one generator). {@link renderBlock},
 * {@link applyBlock} and {@link templatedPage} are pure so `test/site-community.test.ts` can regenerate
 * in memory.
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
/** Ownership and repository location are independent. An external example can be first-party. */
type OfficialEntry = Entry &
  ({ external?: false } | { external: true; author: string; tier: "tool"; on: "GitHub"; picture: Picture });

export interface CommunityEntry extends Entry {
  author: string;
  /**
   * Both tiers require an OSI-approved licence or CC0-1.0. A `package` meets every npm condition
   * of the criteria. A `tool` has a public repository and this list marks it as independent.
   */
  tier: "package" | "tool";
  /** Where it is published: "npm" or "GitHub". */
  on: string;
  /** What it is for: the `id` of one of {@link Community.groups} (card RM9.876). */
  group: string;
  /** What it produces, in a few words: /extend's card says this before the project's name. */
  makes: string;
  /** One real picture of what it produces (card RM9.241, RM-D317), or null when there is none yet. */
  picture: Picture | null;
}
/**
 * A community entry's picture, registered once here and shown on every surface from this record: the
 * file under `docs-site/public` by its site path (`/community/…`), the size it is shown at, its alt
 * text (which credits the author and says the maintainers have not reviewed it) and how it was made.
 */
export interface Picture {
  src: string;
  width: number;
  height: number;
  alt: string;
  /** The tool and its pinned version or commit, the input, the command (when there is one) and what was changed afterwards. */
  made: { with: string; input: string; command?: string; changes: string };
}
export interface Community {
  criteria: string;
  json: string;
  communityNote: string;
  /** The marking each served community entry carries, worded for one entry read on its own. */
  entryNote: string;
  /** What every surface says, in words, for an entry whose `picture` is null. */
  noPicture: string;
  /** The marking a picture's caption ends with, after "independent <tier>" ({@link pictureCaption}). */
  pictureNote: string;
  /** /extend's community groups, in page order; `id` is the heading's anchor, `title` slugified. */
  groups: { id: string; title: string }[];
  official: OfficialEntry[];
  community: CommunityEntry[];
}

/** A picture's address on the docs site, absolute: its site path resolved against the served list's URL. */
export const pictureUrl = (c: Community, p: Picture): string => new URL(p.src, c.json).href;

/** A picture's path in this repository, relative as the README writes its images. */
export const pictureFile = (p: Picture): string => `./docs-site/public${p.src}`;

/**
 * The one line under a picture (RM-D317): the entry, its author, its licence and its marking, all from
 * the registration. `BuiltWith.vue` and `PackageCards.vue` write the same line from the same fields.
 */
export const pictureCaption = (c: Community, e: CommunityEntry): string =>
  `${e.name} by ${e.author} · ${e.licence} licence · independent ${e.tier}, ${c.pictureNote}`;

/** How a picture was made, as one line of prose. */
export const madeLine = (p: Picture): string =>
  [
    `Made with ${p.made.with}.`,
    `Input: ${p.made.input}.`,
    ...(p.made.command ? [`Command: ${p.made.command}.`] : []),
    `Changes: ${p.made.changes}`,
  ].join(" ");

/** An HTML attribute value (a character map, not a replace chain). */
const ATTR_ESC: Record<string, string> = { "&": "&amp;", '"': "&quot;", "<": "&lt;", ">": "&gt;" };
export const attr = (s: string): string => Array.from(s, (ch) => ATTR_ESC[ch] ?? ch).join("");

export type Style = "readme" | "extend" | "llms";

/**
 * The fold the /extend block's tables sit in. `docs-site/site-markdown.mjs` (`dropFolds`, whose own
 * `FOLD_CLASS` test/site-markdown.test.ts holds equal to this one) drops exactly these two lines and
 * the fold's closing tag from `/extend.md`, keeping everything between them.
 */
export const FOLD_CLASS = "full-list";
export const FOLD_SUMMARY = "Show the tables";

/** One surface: the file, how its block is written, and the heading to insert before on the first run. */
export interface Surface {
  file: string;
  style: Style;
  anchor: string;
  /** Set on a surface written whole from this template (`PAGE_SURFACES`). */
  template?: string;
}

/** The surfaces with a hand-written part: `gen:doors` reads each back and replaces only its block. */
export const BLOCK_SURFACES: readonly Surface[] = [
  { file: "llms.txt", style: "llms", anchor: "## Machine-native artifacts (served at the docs-site root)" },
];

/**
 * The surfaces written whole: the template (hand-written, with an empty block where the list goes)
 * with the block filled in and `generatedNote` on top; the surface itself is never read. The /extend
 * page is one (card RM9.231), and the root README (card RM9.241): the local hook refuses a hand edit
 * of any `gen:doors` artifact, hand-written part included, so the words live in the template and the
 * file is only ever written by this generator. The README's template also holds the doors block empty,
 * which `gen:doors` fills first (`fill` in {@link writeCommunity}). The templates sit outside
 * `docs-site/`, where every Markdown file would be a page. Two tables, not one with a flag, so the
 * static self-read scan (`test/helpers/self-read-artifacts.ts`) sees which files this module reads back.
 */
export const PAGE_SURFACES: readonly (Surface & { template: string })[] = [
  {
    file: "docs-site/extend.md",
    style: "extend",
    anchor: "## For developers",
    template: "scripts/templates/extend.md",
  },
  {
    file: "README.md",
    style: "readme",
    anchor: "## Limits",
    template: "scripts/templates/README.md",
  },
];

export const SURFACES: readonly Surface[] = [...BLOCK_SURFACES, ...PAGE_SURFACES];

/**
 * The first line of a page written whole from a template: where to edit it. An HTML comment, so the
 * site does not render it; `docs-site/site-markdown.mjs` leaves it out of the page's Markdown copy.
 */
export const generatedNote = (template: string): string =>
  `<!-- Generated by \`npm run gen:doors\` from ${template}: edit that file, not this one. -->`;

/** A template's text, refused unless it holds the block empty: words between its markers would never be published. */
export function templateText(text: string, template: string): string {
  if (!text.includes(`${START}\n${END}`) && !text.includes(`${START}\r\n${END}`))
    throw new Error(`${template}: keep the community block empty (${START} then ${END} on the next line)`);
  return text;
}

/**
 * The whole page a template surface is: the template with the block filled in, and its note on the
 * first line, or right after a leading frontmatter block (frontmatter must stay on line 1). `fill`
 * writes what else the template leaves empty (the README's doors block) before the list goes in.
 */
export function templatedPage(
  s: Surface & { template: string },
  template: string,
  c: Community,
  fill: (text: string) => string = (text) => text,
): string {
  const eol = template.includes("\r\n") ? "\r\n" : "\n";
  const body = withCommunity(s.file, fill(templateText(template, s.template)), c);
  const fence = `${eol}---${eol}`;
  const frontmatterEnd = body.startsWith(`---${eol}`) ? body.indexOf(fence, 3) : -1;
  const at = frontmatterEnd < 0 ? 0 : frontmatterEnd + fence.length;
  return `${body.slice(0, at)}${generatedNote(s.template)}${eol}${body.slice(at)}`;
}

export const loadCommunity = (): Community => JSON.parse(readFileSync(resolve(ROOT, SOURCE), "utf8")) as Community;

/**
 * The served copy: the source without its `$comment`, so a reader gets data only, and with the
 * marking on every community entry, so one entry read on its own still carries it.
 */
export function servedJson(raw: string): string {
  const { $comment: _drop, ...data } = JSON.parse(raw) as Record<string, unknown> & Community;
  // A picture's address is absolute here, so a reader of the file alone can open it.
  data.official = data.official.map((e) =>
    e.external ? { ...e, picture: { ...e.picture, src: pictureUrl(data, e.picture) } } : e,
  );
  data.community = data.community.map((e) => ({
    ...e,
    picture: e.picture === null ? null : { ...e.picture, src: pictureUrl(data, e.picture) },
    marking: data.entryNote,
  }));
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

/** A community entry's picture for an AI reader: the image at its absolute address, its alt and how it was made. */
const llmsPicture = (c: Community, e: CommunityEntry): string =>
  e.picture === null
    ? `  - Picture: ${c.noPicture}`
    : `  - Picture: ![${e.picture.alt}](${pictureUrl(c, e.picture)}) ${madeLine(e.picture)}`;

/**
 * The README's picture grid (card RM9.241): one cell per community entry, two to a row, each picture
 * linked to its full-size file on the docs site and captioned with {@link pictureCaption}; an entry with no
 * picture says so in words. HTML, as the README's other picture tables are, with repository paths.
 */
function pictureGrid(c: Community): string {
  const cellOf = (e: CommunityEntry): string => {
    const p = e.picture;
    const shown =
      p === null
        ? `${attr(c.noPicture)}<br>`
        : `<a href="${attr(pictureUrl(c, p))}"><img src="${attr(pictureFile(p))}" width="100%" alt="${attr(p.alt)}" /></a><br>`;
    return `<td width="50%" align="center" valign="top">${shown}<sub>${attr(pictureCaption(c, e))}</sub></td>`;
  };
  const rows: string[] = [];
  for (let i = 0; i < c.community.length; i += 2)
    rows.push("<tr>", ...c.community.slice(i, i + 2).map(cellOf), "</tr>");
  return ["<table>", ...rows, "</table>"].join("\n");
}

/**
 * What a project is, for the README's short list: its `what` up to the first comma, colon, bracket or full
 * stop that leaves three words or more. /extend, `llms.txt` and the served JSON carry the whole of it.
 */
export function whatLead(what: string): string {
  for (const m of what.matchAll(/[,:](?=\s)| \(|\.(?=\s|$)/g)) {
    const lead = what.slice(0, m.index);
    if (lead.split(" ").length >= 3) return lead;
  }
  return what;
}

/**
 * What a project's picture text says it is not, beyond the compliance check {@link Community.communityNote}
 * already rules out for all of them: "not a structural design" for the roof frame, else nothing.
 */
export function whatNot(e: CommunityEntry): string {
  const not = /\bis (not an? (?!compliance check)[^.]*?)(?: or a compliance check)?\./.exec(e.picture?.alt ?? "")?.[1];
  return not ? `, ${not}` : "";
}

/** A separately hosted maintainer example keeps its credit, outside the third-party picture grid. */
function externalExample(c: Community, e: OfficialEntry, style: "readme" | "llms"): string[] {
  if (!e.external) return [];
  const p = e.picture;
  const credit = `[${e.name}](${e.source}) by ${e.author} · ${e.licence} licence · separate ${e.on} repository`;
  if (style === "llms") return [`  - ${credit}. ![${p.alt}](${pictureUrl(c, p)}) ${madeLine(p)}`];
  return [`[![${p.alt}](${pictureFile(p)})](${e.page})`, "", credit, ""];
}

/** The block for one surface, markers included. */
export function renderBlock(c: Community, style: Style): string {
  let body: string;
  const start = "[Write your first extension](https://archlang.uk/extend#without-a-fork)";
  if (style === "llms") {
    body = [
      "## Packages and extensions",
      "",
      `The packages and tools built on ArchLang that we know of, also as JSON: ${c.json}`,
      `${start} online. Offline, releases after 1.86.0 carry it in the package's examples/write-an-extension.md (from 1.75.0 to 1.86.0, in its README.md).`,
      "",
      "Official packages and examples by the ArchLang maintainers",
      ...c.official.flatMap((e) => [listLine(e), ...externalExample(c, e, style)]),
      "",
      `Community: ${c.communityNote}`,
      ...c.community.flatMap((e) => [listLine(e, e.author), llmsPicture(c, e)]),
    ].join("\n");
  } else if (style === "readme") {
    body = [
      "## Built by others",
      "",
      c.communityNote,
      "",
      pictureGrid(c),
      "",
      ...c.community.map(
        (e) => `- [${e.name}](${e.page}): ${whatLead(e.what)}${whatNot(e)}, by ${e.author} (independent ${e.tier})`,
      ),
      "",
      `What each does in full and how to start it: [the whole list](https://archlang.uk/extend), also [as JSON](${c.json}). [Add your project](${c.criteria}).`,
      "",
      `**From the ArchLang maintainers:** ${c.official.map((e) => `[${e.name}](${e.page})`).join(" · ")}`,
      "",
      ...c.official.flatMap((e) => externalExample(c, e, style)),
      `**Make your own:** ${start} online, or offline from [\`examples/write-an-extension.md\`](examples/write-an-extension.md), which npm installs with the package.`,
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
      "**Packages and examples by the ArchLang maintainers**",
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

/**
 * Writes the community block into the block surfaces, every page surface whole from its template, and
 * the served JSON. `fill(file, text)` writes what else a page's template leaves empty (`gen:doors`
 * passes the README's doors block and permalinks); by default nothing.
 */
export function writeCommunity(fill: (file: string, text: string) => string = (_file, text) => text): void {
  const raw = readFileSync(resolve(ROOT, SOURCE), "utf8");
  const c = JSON.parse(raw) as Community;
  for (const s of BLOCK_SURFACES) {
    const path = resolve(ROOT, s.file);
    writeFileSync(path, withCommunity(s.file, readFileSync(path, "utf8"), c));
    process.stdout.write(`✓ community block in ${s.file}\n`);
  }
  for (const p of PAGE_SURFACES) {
    const template = readFileSync(resolve(ROOT, p.template), "utf8");
    writeFileSync(
      resolve(ROOT, p.file),
      templatedPage(p, template, c, (text) => fill(p.file, text)),
    );
    process.stdout.write(`✓ community page from ${p.template} in ${p.file}\n`);
  }
  writeFileSync(resolve(ROOT, SERVED), servedJson(raw));
  process.stdout.write(`✓ ${SERVED}\n`);
}
