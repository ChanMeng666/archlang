/**
 * What this server's replies say where the core speaks of the command line (RM9.1067).
 *
 * The core's diagnostics, hints and catalogue are written once, for the `archlang` command line. A caller here has
 * tools and no shell, so each command and flag in them becomes the tool, or the argument, that does the same. The CLI
 * prints the core's own words: nothing here reaches it. `test/no-shell-advice.test.ts` reads every string the core can
 * put in a reply and fails on a command these rules leave.
 */

/** The reply fields that hold a sentence. Every other string (a plan's text, an id, a label) is passed on as it is. */
const SENTENCES: ReadonlySet<string> = new Set([
  "message",
  "error",
  "fix",
  "cause",
  "hint",
  "hints",
  "reason",
  "why",
  "note",
  "title",
  "feedback",
  "rationale",
  "warning",
  "stopReason",
]);

/** The tools whose command of the same name does the same. */
const TOOL =
  "compile|describe|lint|validate|score|repair|fix|finish|suggest|explain|link|impact|edit|reroll|fmt|ast|reference";

/** In order: a whole phrase before the command inside it. */
const RULES: readonly (readonly [RegExp, string])[] = [
  // The commonest advice, where another tool or argument answers.
  [/`archlang spec`'s one line for that keyword/g, "the `reference` tool's text for that keyword"],
  [
    /compare two whole files with `archlang impact plan\.arch --against old\.arch`/g,
    "pass the plan before the edit as `against` in place of `set`",
  ],
  [/compare two files with `--against old\.arch`/g, "compare two plans with `against`"],
  [/run `archlang explain (\w+)`/g, 'call the `explain` tool with `code` "$1"'],
  [/`archlang lint <module>\.arch` shows/g, "the `lint` tool, given that module's text, shows"],
  [/\(`[\w ]+ compile --json`\)/g, "(the `compile` tool lists them)"],
  [/`archlang finish --only (\w+)`/g, 'the `finish` tool with `only:"$1"`'],
  [/`validate --intent --feedback`/g, "`validate` with `intent`"],
  [/the corresponding `describe --facts (\w+)` result/g, "the corresponding `$1` fact"],
  [/`describe --facts (\w+)`/g, "the `$1` fact"],
  // Plan JSON and the overlays.
  [/`compile --from-json`, the MCP `compile` tool's `plan_json`/g, "the `compile` tool's `plan_json`"],
  [/`compile -f json`/g, '`compile` with `format:"json"`'],
  [/`--overlay (\w+)`/g, '`overlay:"$1"`'],
  // Packages are installed beside the server by whoever runs it.
  [
    /^For PDF run `npm install pdfkit`\..*$/g,
    'Install the optional package beside this server: `@resvg/resvg-js` for PNG (`pdfkit` is for PDF, which these tools do not write). Or call `compile` with `format` "svg".',
  ],
  [/the font package \(`npm install (\S+)`\)/g, "the font package `$1` beside this server"],
  [/^npm i (\S+)$/g, "Install the package $1 beside this server."],
  [
    /To compile locally without a source byte limit, run `npx [^`]*`\. The stdio MCP server `npx [^`]*`/g,
    "The ArchLang command line has no source byte limit. The stdio MCP server",
  ],
  [
    /where there is no limit: `npx [^`]*`, or the stdio MCP server `npx [^`]*`/g,
    "where there is no limit, with the ArchLang command line or the stdio MCP server",
  ],
  // What only the command line does: said without the flag.
  [
    /^Run `archlang` from a directory .*`--import-root <dir>`.*$/g,
    "Only the command line raises this: these tools read no files. Write the imported definitions in `source`.",
  ],
  [/the directory `--import-root <dir>` names/g, "the import root it was given"],
  [/`archlang import`/g, "the command line's import"],
  [/`archlang import --from openplan3d`/g, "The command line's OpenPlan3D import"],
  [
    / A file read as the wrong format can be forced with `--format web` or `--format handoff`\./g,
    " The command line can be told which of its two formats (`web` or `handoff`) a file is in.",
  ],
  [/Read the report \(`--json`\)/g, "Read the report"],
  [/`fmt --write`, `reroll --write`/g, "`fmt`, `reroll`"],
  [/the revision `--expected-hash` names/g, "the revision the call expected"],
  [/`--expected-hash <sha256>`/g, "the SHA-256 it expects"],
  [/a `--json` run of the command reports/g, "the command reports"],
  [
    /the command line takes only the one its `--profile` gives/g,
    "the `lint` tool takes only the one its `profile` gives",
  ],
  // Flags that are arguments here.
  [/`(?:archlang impact )?--set ([^`]*)`/g, "`set: $1`"],
  [/`(?:archlang impact )?--lock(?: <[^>`]*>)?`/g, "`lock`"],
  [/`--profile`/g, "`profile`"],
  [/`--unsafe`|(?<=\()--unsafe(?=\))/g, "`unsafe:true`"],
  [/`validate --strict`/g, "`validate` with `strict:true`"],
  [/`(?:archlang )?(describe|validate|lint|fmt|compile|ast|impact)(?: plan\.arch)? --json`/g, "`$1`"],
  [/(^|[.:] )`archlang fix --unsafe`/g, "$1The `fix` tool with `unsafe:true`"],
  [/`archlang fix --unsafe`/g, "the `fix` tool with `unsafe:true`"],
  // A command alone, last.
  [new RegExp(`(^|[.] )\`archlang (${TOOL})\``, "g"), "$1The `$2` tool"],
  [new RegExp(`\`archlang (${TOOL})\``, "g"), "the `$1` tool"],
];

/** May `text` hold a command? A reply that cannot is written once. */
const MAY_NAME_A_COMMAND = /--[a-z]|`[^`]* -[a-z]\b|\barchlang [a-z]|\bnp[mx] /;

/** What a sentence quotes, from its first quotation mark to its last, since a label may hold one itself. */
const QUOTED = /"[\s\S]*"/;
const HOLE = "\uE000";

/** One sentence of the core's, for a caller with tools and no shell. A name or label it quotes stays as written. */
export function toolWords(text: string): string {
  if (!MAY_NAME_A_COMMAND.test(text)) return text;
  const quoted = text.includes(HOLE) ? undefined : QUOTED.exec(text)?.[0];
  const own = quoted === undefined ? text : text.replace(quoted, () => HOLE);
  const said = RULES.reduce((t, [from, to]) => t.replace(from, to), own);
  return quoted === undefined ? said : said.replace(HOLE, () => quoted);
}

/** The reply fields that hold the plan's own text throughout: its tree, and the reason an `expect` gives. */
const AUTHORED: ReadonlySet<string> = new Set(["ast", "expectation"]);

/** `value`, its sentences reworded. `key` is the field it stands in, or the list it is in does. */
function reword(value: unknown, key = ""): unknown {
  if (typeof value === "string") return SENTENCES.has(key) ? toolWords(value) : value;
  if (value === null || typeof value !== "object" || AUTHORED.has(key)) return value;
  if (Array.isArray(value)) return value.map((v) => reword(v, key));
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, reword(v, k)]));
}

/** `JSON.stringify(reply)`, with its sentences in this server's words. */
export function replyText(reply: unknown, indent?: number): string {
  const text = JSON.stringify(reply, null, indent);
  return MAY_NAME_A_COMMAND.test(text) ? JSON.stringify(reword(JSON.parse(text)), null, indent) : text;
}
