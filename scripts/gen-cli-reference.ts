/**
 * Generate `docs/cli-reference.md` — the complete `archlang` CLI reference — from the
 * capability manifest (`src/manifest.ts`), the same source `archlang manifest --json`
 * serves.
 *
 * Why generated: the CLI grew from 13 verbs to 20 across v1.8 → v1.15 while the
 * hand-written site pages stayed frozen, so the docs told agents about a CLI that no
 * longer existed. Deriving the page from the manifest makes that impossible — add a
 * command without regenerating and `npm run check:drift` fails.
 *
 * {@link renderCliReference} is pure (no fs, no clock) so the drift test can call it
 * in-memory. Run `npm run gen:cli` after touching the command table.
 */

import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import {
  buildManifest,
  CLI_NAME,
  type ManifestCommand,
  type ManifestExample,
  type ManifestFlag,
} from "../src/manifest.js";
import { isDirectRun } from "./direct-run.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");

/**
 * Escape `<`/`>` for markdown *prose* (outside a code span). VitePress compiles pages as
 * Vue templates, so a bare `<file.arch|->` — or the `--accessible` flag's literal
 * `<title>`/`<desc>` — is parsed as an unclosed HTML tag and fails the build with
 * "Element is missing end tag". Inside backticks the brackets are already safe; this is
 * for the places that aren't.
 */
const PROSE_ESC: Record<string, string> = { "<": "&lt;", ">": "&gt;" };
const prose = (s: string): string => Array.from(s, (c) => PROSE_ESC[c] ?? c).join("");

/**
 * Escape a `|` in a GFM table cell. GFM splits cells on `|` *before* inline code is parsed,
 * so a bare pipe severs the backtick pair and leaks the `<placeholder>` inside it as raw
 * HTML. (That took the docs deploy down for four pushes on 2026-07-12; see AGENTS.md.)
 * Angle brackets are NOT touched here — inside a code span markdown escapes them for us,
 * and escaping them again would render a literal `&lt;`.
 */
// Pipe only: the cell text lands inside backticks, where `\` is literal and a doubled one would render doubled.
const CELL_ESC: Record<string, string> = { "|": "\\|" };
const codeCell = (s: string): string => Array.from(s, (c) => CELL_ESC[c] ?? c).join("");

/** A prose table cell: needs the pipe escape *and* the angle-bracket escape. */
const proseCell = (s: string): string => codeCell(prose(s));

/** `--flag, -a <arg>` as one inline-code span. */
function flagSignature(f: ManifestFlag): string {
  const name = f.alias ? `${f.flag}, ${f.alias}` : f.flag;
  return `\`${name}${f.arg ? ` ${f.arg}` : ""}\``;
}

function flagTable(flags: readonly ManifestFlag[]): string {
  if (flags.length === 0) return "_No command-specific flags._\n";
  return [
    "| Flag | Does |",
    "| --- | --- |",
    ...flags.map((f) => `| ${codeCell(flagSignature(f))} | ${proseCell(f.description)} |`),
    "",
  ].join("\n");
}

/**
 * The command's worked invocations, as a bash fence. A fence — not a table — on
 * purpose: an example line carries `|`, `<`, `>` and `*` freely, and inside a fenced
 * block markdown neither splits cells nor hands the brackets to the Vue compiler, so
 * none of the {@link prose}/{@link codeCell} escaping applies (and must not: an escaped
 * `\|` would be copy-pasted verbatim into a shell).
 */
function exampleFence(examples: readonly ManifestExample[]): string {
  const body = examples.map((e) => `# ${e.note}\n$ ${e.cmd}`).join("\n\n");
  return ["**Examples**", "", "```bash", body, "```", ""].join("\n");
}

/**
 * Every command by the stage of the work it belongs to. The grouping is this page's own, not a
 * manifest field: it is reading order for a person, and `manifest --json` need not carry it.
 * {@link commandGroups} refuses a command that is missing here, listed twice or gone.
 */
const STAGES: readonly { stage: string; commands: readonly string[] }[] = [
  { stage: "Set up and look up", commands: ["doctor", "spec", "context", "explain", "manifest"] },
  { stage: "Start and write a plan", commands: ["new", "import", "complete", "fmt"] },
  { stage: "Check it", commands: ["validate", "lint", "score"] },
  { stage: "Read what it says", commands: ["describe", "takeoff", "ast"] },
  { stage: "Change it", commands: ["fix", "repair", "suggest", "edit", "transform", "impact", "diff", "reroll"] },
  { stage: "Draw it and hand it over", commands: ["finish", "compile", "preview", "watch", "batch", "md", "link"] },
];

/** The rows of the stage table, checked against the manifest's commands. */
export function commandGroups(from: readonly Pick<ManifestCommand, "name" | "aliases">[], stages = STAGES): string[] {
  const commands = from.map((c) => c.name);
  const listed = stages.flatMap((s) => s.commands);
  const wrong = [
    ...commands.filter((c) => !listed.includes(c)).map((c) => `${c} is in no stage`),
    ...listed.filter((c, i) => listed.indexOf(c) !== i).map((c) => `${c} is listed twice`),
    ...listed.filter((c) => !commands.includes(c)).map((c) => `${c} is no command`),
  ];
  if (wrong.length) throw new Error(`gen-cli-reference: fix STAGES: ${wrong.join("; ")}`);
  const link = (name: string): string => {
    // The heading below names a command's aliases, so its anchor does too.
    const aliases = from.find((c) => c.name === name)?.aliases ?? [];
    return `[\`${name}\`](#${[CLI_NAME, name, ...(aliases.length ? ["alias", ...aliases] : [])].join("-")})`;
  };
  return stages.map((s) => `| ${s.stage} | ${s.commands.map(link).join(", ")} |`);
}

/** Render the whole CLI reference page (string). Pure — safe for the drift test. */
export function renderCliReference(): string {
  // Only the command/flag/format/exit-code tables are read; the page never prints a
  // version, so a constant keeps this pure (no package.json read).
  const m = buildManifest("0.0.0");

  const out: string[] = [
    "<!-- GENERATED by scripts/gen-cli-reference.ts from src/manifest.ts — do not edit by hand. Run `npm run gen:cli`. -->",
    "",
    "# CLI reference",
    "",
    `Every \`${CLI_NAME}\` command, flag, format and exit code — generated from the same capability`,
    `manifest that \`${CLI_NAME} manifest --json\` serves, so this page cannot fall behind the CLI.`,
    "",
    "The CLI is ArchLang's **primary agent interface**. Every command takes `--json` (structured",
    "result on **stdout**, human messages on **stderr**), and a command whose input",
    "shows `-` also reads stdin.",
    "",
    "```bash",
    "npx -y @chanmeng666/archlang help        # zero-install",
    "npm i -g @chanmeng666/archlang           # or install the archlang command",
    `${CLI_NAME} manifest --json                 # this page, as data`,
    "```",
    "",
    "[Install ArchLang](https://archlang.uk/install) goes one step at a time, from Node.js to a first drawing.",
    "",
    `\`arch\` is installed as an alias of \`${CLI_NAME}\`, but on Linux, macOS and Git Bash coreutils owns`,
    "that name, so this page never uses it.",
    "",
    "A flag that takes a value takes it either way: `--level 2` or `--level=2`.",
    "",
    "## Which command",
    "",
    "| Stage | Commands |",
    "| --- | --- |",
    ...commandGroups(m.commands),
    "",
    "Two pairs overlap:",
    "",
    "- **`validate` or `lint`.** `validate` is the one to run after an edit. It reports the errors and the",
    "  `lint` warnings together, names the one to fix first (`next`), and can check the plan against a brief",
    "  (`--intent`) or an adjacency graph (`--graph`). `lint` runs only the soundness rules, on a plan that",
    "  compiles, and says which rule families it skipped (`coverage`); `lint --rules` prints the numbers the",
    "  rules use and their sources.",
    "- **`describe` or `takeoff`.** `describe` answers questions about the plan: rooms, areas, what each door",
    "  connects. `takeoff` gives quantities as a CSV or Markdown table: wall lengths, floor areas, door and",
    "  window counts. Most of these figures are in `describe --facts quantities --json` too. Only `takeoff` has",
    "  each room's area to the wall centrelines (`area_centreline_m2`) and, on a plan with `status` walls, the",
    "  walls split into existing, demolished and new.",
    "",
    "## Exit codes",
    "",
    "| Code | Meaning |",
    "| --- | --- |",
    ...Object.entries(m.exitCodes).map(([code, meaning]) => `| \`${code}\` | ${proseCell(meaning)} |`),
    "",
    "A refused `--json` request carries `ok: false` and `error_kind`. For `source`, inspect the plan and its",
    "diagnostics. For `arguments`, correct the request. For `environment`, check files, permissions or optional",
    "dependencies. For `internal`, report the failure. A failed `batch` or `md` also identifies the kind on each",
    "failed file or block. A `validate` verdict, a completed score, a working link or a failed `impact` lock",
    "on two resolved plans can return `ok: false` without `error_kind`. Usage errors that print only to",
    "stderr have no JSON envelope.",
    "",
    "When `-o` moves a plan to another directory, `finish` and `fix` check imports when they have a change to write,",
    "including with `--dry-run` or `--json`. With no changes, they leave the destination alone. `repair` checks",
    "even an unchanged copy. If an import (including a nested one) is missing or has different bytes there,",
    "the check exits 2 without writing. Keep the output beside the input or copy the imported files with the",
    "same relative paths. `repair` takes either `-o` or `--json`. `transform` cannot scale plans with imports.",
    "",
    "## Output formats",
    "",
    "| Command | Output format flag |",
    "| --- | --- |",
    ...m.commands.flatMap(({ name, flags }) => {
      const format = flags.find((f) => f.alias === "-f");
      return format ? [`| \`${name}\` | ${codeCell(flagSignature(format))} |`] : [];
    }),
    "",
    "| Format | Dependency |",
    "| --- | --- |",
    ...m.formats.map(
      (f) => `| \`${f.id}\` | ${f.zeroDep ? "zero-dep (built in)" : `needs optional \`${f.optionalDep}\``} |`,
    ),
    "",
    "## Global flags",
    "",
    flagTable(m.globalFlags),
    "## Commands",
    "",
  ];

  for (const c of m.commands) {
    const aliases = c.aliases?.length ? ` _(alias: ${c.aliases.map((a) => `\`${a}\``).join(", ")})_` : "";
    out.push(
      `### \`${CLI_NAME} ${c.name}\`${aliases}`,
      "",
      prose(c.summary),
      "",
      `**Input:** \`${c.input}\` · **Output:** ${prose(c.output)}`,
      "",
      flagTable(c.flags),
      exampleFence(c.examples),
    );
  }

  return out.join("\n").replace(/\n+$/, "\n");
}

export function main(): void {
  writeFileSync(resolve(ROOT, "docs/cli-reference.md"), renderCliReference());
  process.stdout.write("✓ generated docs/cli-reference.md from src/manifest.ts\n");
}

if (isDirectRun(import.meta.url)) main();
