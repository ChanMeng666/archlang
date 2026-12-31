/**
 * Generate the "Try it" doors block into the surfaces that cannot import `site-shared/doors.json`
 * (READMEs, `llms.txt`). The JSON is the single source of every door URL and command; the block
 * sits between `<!-- doors:start -->` and `<!-- doors:end -->`. On the first run (no markers yet) it
 * is inserted before the surface's anchor heading. {@link renderDoorsBlock} and {@link applyDoors}
 * are pure so `test/site-doors.test.ts` can regenerate in memory.
 *
 * `site-shared/doors.json` holds every way in (ChatGPT app, claude.ai connector, agent prompt and
 * commands, VS Code, playground) with a per-surface order; both sites import it.
 *
 * It also owns the surfaces' playground permalinks (card SR7.1d): after the block, every stale `#z=`
 * hash (the README's plan and 3D cells) is re-minted from the example it opens
 * (`scripts/readme-permalinks.ts`), so editing a linked example needs only `npm run gen:doors`.
 *
 * It also writes the package list from `site-shared/community.json` (card RM9.205,
 * `scripts/community-list.ts`): a block in `llms.txt`, the whole of `docs-site/extend.md` from its
 * template `scripts/templates/extend.md`, and the served `docs-site/public/community.json`. The page
 * also takes the merged outside contributions from `site-shared/contributions.json` (card RM9.876,
 * `scripts/contributions.mjs`); a contribution without its sentence stops the run.
 *
 * The root README is written whole (card RM9.241) from its template `scripts/templates/README.md`,
 * which holds the doors block and the package list empty: the local hook refuses a hand edit of any
 * `gen:doors` artifact, hand-written part included, so the README's words live in the template.
 * Its headline, playground line, five jobs (`scripts/readme-jobs.ts`) and reason come from
 * `site-shared/` through one slot each (card RM9.873).
 *
 * `examples/write-an-extension.md` carries the /extend page's two self-contained programs inside the npm
 * package, for work offline: the same text and the same code, from the same sources.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { linkableExamples, refreshPermalinks } from "./readme-permalinks.js";
import { isDirectRun } from "./direct-run.js";
// @ts-expect-error plain .mjs module without declarations
import { contributionsFilled, loadContributions } from "./contributions.mjs";
import {
  BLOCK_SURFACES as COMMUNITY_BLOCK_SURFACES,
  PAGE_SURFACES as COMMUNITY_PAGE_SURFACES,
  SERVED as COMMUNITY_JSON,
  SURFACES as COMMUNITY_SURFACES,
  generatedNote,
  loadCommunity,
  writeCommunity,
} from "./community-list.js";
import { loadJobs, renderJobs } from "./readme-jobs.js";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");

export const START = "<!-- doors:start -->";
export const END = "<!-- doors:end -->";

export interface Doors {
  /** The home page's h1 and the README's first sentence. No surface prints it twice. */
  headline: string;
  /** What ArchLang is, in the words that follow the headline; it also reads on its own. */
  canonicalLine: string;
  /** Why ArchLang exists. */
  whyLine: string;
  todo: string;
  doors: {
    /** `example` is a prompt to try in the app; `returns` says in one line what comes back. */
    chatgpt: { label: string; url: string; note: string; example: string; returns: string };
    /**
     * `steps` add the connector in claude.ai, worded as `stepsSource` (Claude's help page) has them
     * for Pro and Max; `plansNote` says so and where Team and Enterprise differ.
     */
    claudeai: { label: string; url: string; note: string; steps: string[]; plansNote: string; stepsSource: string };
    agent: {
      label: string;
      claudeCodeHttp: string;
      claudeCodeLocal: string;
      plugin: string[];
      skills: { command: string; url: string };
      mcpConfig: unknown;
      mcpJsonNote?: string;
    };
    vscode: { label: string; marketplace: string; openVsx: string };
    playground: { label: string; url: string; note: string };
  };
  /** Pages the surfaces link to next to the doors (the two top asks, the agents page, /start). */
  links: { fromAnImage: string; editOneRoom: string; agents: string; start: string };
  agentPrompt: string[];
  order: Record<string, string[]>;
}

/**
 * One door's section on /start: `links.start` plus the heading id StartDoors.vue gives each door
 * (`door-<key>`). The longer blocks link the claude.ai steps there rather than repeat them.
 */
export const startDoorUrl = (d: Doors, key: keyof Doors["doors"]): string => `${d.links.start}#door-${key}`;

export const loadDoors = (): Doors =>
  JSON.parse(readFileSync(resolve(ROOT, "site-shared/doors.json"), "utf8")) as Doors;

/** One surface: the file, its order key, and the heading to insert before on the first run. */
interface DoorsSurface {
  file: string;
  order: string;
  anchor: string;
}

/**
 * The root README (card RM9.241): written whole from its template `scripts/templates/README.md`, which
 * holds this block and the package list empty; `writeCommunity` writes the file, with this block
 * filled in first ({@link readmeFill}). The README is never read back.
 */
export const README_SURFACE: DoorsSurface = { file: "README.md", order: "readme", anchor: "## Why it exists" };

/** The surfaces with a hand-written part: {@link main} reads each back and replaces only its block. */
export const BLOCK_SURFACES: readonly DoorsSurface[] = [
  { file: "packages/mcp/README.md", order: "npmMcp", anchor: "## If your agent has a shell" },
  { file: "editors/vscode/README.md", order: "vscode", anchor: "## Features" },
  { file: "llms.txt", order: "llms", anchor: "## Key documents" },
];

/** Every surface the doors block goes in. */
export const SURFACES: readonly DoorsSurface[] = [README_SURFACE, ...BLOCK_SURFACES];

function bullet(d: Doors, key: string, compact: boolean): string {
  const x = d.doors;
  switch (key) {
    case "chatgpt": {
      const door = `- **ChatGPT, ${x.chatgpt.note}:** [${x.chatgpt.label}](${x.chatgpt.url})`;
      return compact ? door : `${door}, then ask, for example: "${x.chatgpt.example}"`;
    }
    case "claudeai": {
      const door = `- **claude.ai, ${x.claudeai.note.split(";")[0]}:** add \`${x.claudeai.url}\` as a custom connector`;
      return compact ? door : `${door} ([the steps](${startDoorUrl(d, "claudeai")}))`;
    }
    case "agent":
      return compact
        ? `- **Coding agent:** \`${x.agent.claudeCodeHttp}\`, or \`${x.agent.skills.command}\``
        : `- **Coding agent:** \`${x.agent.claudeCodeHttp}\`; locally, \`${x.agent.claudeCodeLocal}\`; skills, \`${x.agent.skills.command}\` ([skills.sh](${x.agent.skills.url}))`;
    case "vscode":
      return `- **VS Code:** [Marketplace](${x.vscode.marketplace}) or [Open VSX](${x.vscode.openVsx})`;
    case "playground":
      return `- **Playground, ${x.playground.note}:** ${x.playground.url}`;
    default:
      throw new Error(`doors.json order names an unknown door "${key}"`);
  }
}

/**
 * The coding-agent door as the root README shows it: the prompt to paste as a copyable block, then
 * the MCP commands and the skills listing. The README is the npm page and the one surface where a
 * developer with an agent lands first (PS-D2), so it gets the whole prompt rather than one line.
 * The prompt and the commands sit in a `<details>` (GitHub and npm both render one, code block and
 * all): the door stays first and one press away, and a reader who is just looking meets a
 * short list instead of a wall of commands (RM-D312).
 */
function agentPromptDoor(d: Doors): string {
  const a = d.doors.agent;
  const mcpLine = a.mcpJsonNote
    ? `Or add the MCP server: \`${a.claudeCodeHttp}\` (locally, \`${a.claudeCodeLocal}\`). The skills are listed on [skills.sh](${a.skills.url}). (${a.mcpJsonNote})`
    : `Or add the MCP server: \`${a.claudeCodeHttp}\` (locally, \`${a.claudeCodeLocal}\`). The skills are listed on [skills.sh](${a.skills.url}).`;
  return [
    `**${a.label}:** paste this prompt.`,
    "",
    "<details>",
    "<summary>Show the prompt, and the MCP server commands</summary>",
    "",
    "```text",
    ...d.agentPrompt,
    "```",
    "",
    mcpLine,
    "",
    "</details>",
  ].join("\n");
}

/** The page with the five jobs of `site-shared/jobs.json` in full. */
const USE_CASES = "https://archlang.uk/use-cases";

export function renderDoorsBlock(d: Doors, orderKey: string): string {
  const order = d.order[orderKey];
  if (!order) throw new Error(`doors.json has no order "${orderKey}"`);
  const compact = orderKey === "llms";
  // The root README opens with the headline, the canonical line and a playground link, so its block carries the doors
  // only;
  // every other surface states the canonical line under its heading.
  const readme = orderKey === "readme";
  // Consecutive bullets form one list; the README's agent prompt is a chunk of its own between them.
  const chunks: string[][] = [];
  for (const k of order) {
    if (readme && k === "agent") chunks.push([agentPromptDoor(d)], []);
    else {
      if (chunks.length === 0) chunks.push([]);
      chunks[chunks.length - 1]!.push(bullet(d, k, compact));
    }
  }
  const body = chunks
    .filter((c) => c.length > 0)
    .map((c) => c.join("\n"))
    .join("\n\n");
  // The file that maps the site for a machine also says who ArchLang is for, from jobs.json.
  const who = compact ? `${loadJobs().whoFor} [What it's for](${USE_CASES}), five jobs step by step.\n\n` : "";
  const intro = readme ? "" : `${d.canonicalLine}\n\n${who}`;
  return `${START}\n## Try it\n\n${intro}${body}\n${END}`;
}

/** `text` with the doors block replaced between the markers, or inserted before `anchor`. */
export function applyDoors(text: string, block: string, anchor: string): string {
  const s = text.indexOf(START);
  const e = text.indexOf(END);
  // A second block (a merge leftover, a paste) would sit outside the span we rewrite and keep its
  // old URLs while this check stayed green, so more than one marker of either kind is an error.
  if (text.indexOf(START, s + 1) >= 0 || text.indexOf(END, e + 1) >= 0)
    throw new Error("more than one doors block: keep exactly one <!-- doors:start --> … <!-- doors:end -->");
  if (s >= 0 !== e >= 0 || (s >= 0 && e < s)) throw new Error("unpaired doors markers");
  // Only the block's own bytes take the file's line ending; everything outside it is left as found.
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const b = block.replace(/\n/g, eol);
  if (s >= 0) return text.slice(0, s) + b + text.slice(e + END.length);
  const at = text.indexOf(`\n${anchor}`);
  if (at < 0) throw new Error(`anchor "${anchor}" not found`);
  return `${text.slice(0, at + 1)}${b}${eol}${text.slice(at)}`;
}

/** A template's text, refused unless it holds the doors block empty: words between its markers would never be published. */
export function doorsTemplateText(text: string, template: string): string {
  if (!text.includes(`${START}\n${END}`) && !text.includes(`${START}\r\n${END}`))
    throw new Error(`${template}: keep the doors block empty (${START} then ${END} on the next line)`);
  return text;
}

/** Where the README's template takes its opening sentence. */
export const MESSAGE = "<!-- message -->";
/** Where it takes the playground line, the five jobs and the reason ArchLang exists. */
export const PLAYGROUND = "<!-- playground -->";
export const JOBS = "<!-- jobs -->";
export const WHY = "<!-- why -->";

/** What the README opens with: the headline, then the canonical line. */
export const openingSentence = (d: Doors): string => `**${d.headline}** ${d.canonicalLine}`;

/** The line under the README's card: something to do before anything to install or paste. */
export const playgroundLine = (d: Doors): string =>
  `**See it move:** [open the playground](${d.doors.playground.url}) and edit a plan. No install.`;

/** `text` with `slot` written, refused unless it holds the slot once. */
function slotFilled(text: string, slot: string, value: string, template: string): string {
  if (text.split(slot).length !== 2) throw new Error(`${template}: keep ${slot} exactly once`);
  return text.replace(slot, () => value);
}

/** The README's template with its opening written from doors.json. */
export const messageFilled = (d: Doors, text: string, template: string): string =>
  slotFilled(text, MESSAGE, openingSentence(d), template);

/** Keep the installed check self-contained and use its actual plan and element in both copyable programs. */
function extensionExamples(text: string, proof: string): string {
  return text.replace(/^%(workshop|deskpad)%$/gm, (_, name: string) => {
    const part = proof.split(`// gen:doors ${name}\n`)[1]?.split(`\n// end ${name}`);
    if (part?.length !== 2 || !part[0]) throw new Error(`installed_proof.mjs: missing ${name} example`);
    return part[0];
  });
}

const installedProof = (): string =>
  readFileSync(resolve(ROOT, "tools/extend-without-fork/installed_proof.mjs"), "utf8").replaceAll("\r\n", "\n");

/** The two offline programs, where npm ships them. */
export const EXTENSION_FILE = "examples/write-an-extension.md";
const EXTEND_TEMPLATE = "scripts/templates/extend.md";

/** {@link EXTENSION_FILE}, whole: the part of the /extend page between its `extension` markers, one page of its own. */
export function extensionFile(template = readFileSync(resolve(ROOT, EXTEND_TEMPLATE), "utf8")): string {
  const text = template.replaceAll("\r\n", "\n");
  const start = /<!-- extension:start -->\n([\s\S]+?)\n<!-- extension:end -->/.exec(text)?.[1];
  if (!start) throw new Error(`${EXTEND_TEMPLATE}: missing extension start markers`);
  return [
    generatedNote(EXTEND_TEMPLATE),
    "# A first extension, offline · Check a window or draw a desk",
    "",
    "Checked against the build that ships this file. Find its version in",
    "`node_modules/@chanmeng666/archlang/package.json`. The [website](https://archlang.uk/extend) can be newer.",
    "",
    extensionExamples(start, installedProof()).replace(/^#### /gm, "## "),
    "",
  ].join("\n");
}

/** Fill the extension page and the README, before the package lists go in. */
export function readmeFill(
  d: Doors,
  examples: ReturnType<typeof linkableExamples>,
  surfaces: readonly { file: string; template: string }[] = COMMUNITY_PAGE_SURFACES,
): (file: string, text: string) => string {
  const proof = installedProof();
  return (file, text) => {
    if (file === "docs-site/extend.md")
      return contributionsFilled(extensionExamples(text, proof), loadContributions()) as string;
    if (file !== README_SURFACE.file) return text;
    const s = README_SURFACE;
    const template = surfaces.find((p) => p.file === file)?.template;
    if (template === undefined) throw new Error(`${file}: no template row in scripts/community-list.ts PAGE_SURFACES`);
    let filled = messageFilled(d, doorsTemplateText(text, template), template);
    filled = slotFilled(filled, PLAYGROUND, playgroundLine(d), template);
    filled = slotFilled(filled, JOBS, renderJobs(loadJobs(), loadCommunity()), template);
    filled = slotFilled(filled, WHY, d.whyLine, template);
    return refreshPermalinks(applyDoors(filled, renderDoorsBlock(d, s.order), s.anchor), examples);
  };
}

export function main(): void {
  const d = loadDoors();
  const examples = linkableExamples(ROOT);
  for (const s of BLOCK_SURFACES) {
    const path = resolve(ROOT, s.file);
    const doors = applyDoors(readFileSync(path, "utf8"), renderDoorsBlock(d, s.order), s.anchor);
    writeFileSync(path, refreshPermalinks(doors, examples));
    process.stdout.write(`✓ doors block and permalinks in ${s.file}\n`);
  }
  // The root README is written whole from its template, doors block and permalinks included.
  writeCommunity(readmeFill(d, examples));
  process.stdout.write(`✓ doors block and permalinks in ${README_SURFACE.file}\n`);
  writeFileSync(resolve(ROOT, EXTENSION_FILE), extensionFile());
  process.stdout.write(`✓ ${EXTENSION_FILE}\n`);
}

/** Every file `gen:doors` writes (`scripts/generators.ts`). */
export const DOORS_ARTIFACTS: readonly string[] = [
  ...new Set([
    ...SURFACES.map((s) => s.file),
    ...COMMUNITY_SURFACES.map((s) => s.file),
    COMMUNITY_JSON,
    EXTENSION_FILE,
  ]),
];

/**
 * The files `gen:doors` rewrites only in part (`partial` in `scripts/generators.ts`): every surface it
 * reads back to keep what lies outside its block. The templated surfaces (`README.md`,
 * `docs-site/extend.md`), the served `community.json` and {@link EXTENSION_FILE} are written whole from their sources.
 */
export const DOORS_PARTIAL: readonly string[] = [
  ...new Set([...BLOCK_SURFACES.map((s) => s.file), ...COMMUNITY_BLOCK_SURFACES.map((s) => s.file)]),
];

if (isDirectRun(import.meta.url)) main();
