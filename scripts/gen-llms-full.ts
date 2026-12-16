/**
 * Generate `llms-full.txt` — the single bundled "system prompt" for AI agents.
 *
 * Where `spec.llm.md` is the tiny learn-the-language page, `llms-full.txt` is the
 * full-context bundle an agent can ingest in one read (per the llmstxt.org
 * convention: `/llms.txt` is the map, `/llms-full.txt` the complete text). It
 * concatenates, from the single sources of truth: the language spec
 * (`spec.llm.md`), the agent workflow skill ({@link SKILL_SOURCE}), a compact CLI reference
 * derived from the capability manifest (`src/manifest.ts`), and the full
 * diagnostic catalog (`src/error-catalog.ts`).
 *
 * Like `scripts/gen-llm-spec.ts`, {@link renderLlmsFull} is pure — every source is
 * passed in — so the drift test (`test/llms-full-drift.test.ts`) can regenerate it
 * in-memory and assert byte-equality. Run `npm run gen:llms` after editing any of
 * the sources; CI asserts no drift.
 *
 * Both MCP servers serve a bundle as the `archlang://context` resource (`llms-full.mcp.txt`, below), so it gives no shell or
 * npx direction (card HX.6; the spec has the same rule, HX.5): the skill's install and command-list
 * sections ({@link SERVED_SKILL_DROPS}) stay in the skill, which an agent with a shell loads, and
 * the few catalogue fixes that name `npx` or `npm` are worded for the served context
 * ({@link SERVED_FIXES}); `archlang explain` and every diagnostic keep the catalogue's own.
 *
 * `llms-full.txt` is also what `archlang context` prints, so it keeps the CLI's wording. The MCP
 * servers serve a second file, `llms-full.mcp.txt` ({@link renderLlmsFullMcp}), with the skill's
 * CLI steps worded as the hosted tools and resources (card RM9.162).
 * `test/llm-spec-drift.test.ts` holds it to that.
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { splitContext } from "../src/cli/commands-meta.js";
import type { CatalogEntry } from "../src/error-catalog.js";
import { ERROR_CATALOG, ERROR_CODES } from "../src/error-catalog.js";
import type { Manifest, ManifestCommand, ManifestFlag } from "../src/manifest.js";
import { buildManifest, CLI_NAME } from "../src/manifest.js";
import { isDirectRun } from "./direct-run.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");

/** The umbrella skill, the bundle's agent-workflow section. It sits beside the task skills under `skills/`. */
export const SKILL_SOURCE = "skills/archlang/SKILL.md";

/** Everything {@link renderLlmsFull} needs, passed in so the render stays pure. */
export interface LlmsFullInputs {
  /** The generated `spec.llm.md` content. */
  spec: string;
  /** The {@link SKILL_SOURCE} content (YAML frontmatter is stripped for the bundle). */
  skill: string;
  /** The capability manifest (`buildManifest()`); its `version` is intentionally not emitted. */
  manifest: Manifest;
  /** The full diagnostic catalog, keyed by code. */
  errorCatalog: Readonly<Record<string, CatalogEntry>>;
  /** Catalog codes in canonical order (errors then warnings). */
  errorCodes: readonly string[];
}

const lf = (s: string): string => s.replace(/\r\n/g, "\n");

/** Drop a leading `<!-- … -->` generated banner (spec.llm.md carries its own). */
const stripLeadingComment = (s: string): string => lf(s).replace(/^<!--[\s\S]*?-->\n+/, "");

/** Drop the YAML frontmatter (`--- … ---`) from a Skill markdown file. */
const stripFrontmatter = (s: string): string => lf(s).replace(/^---\n[\s\S]*?\n---\n+/, "");

/**
 * The skill's `##` sections the bundle leaves out, because they direct a shell: `Setup` installs
 * the CLI with npm and checks it from a shell, and `Commands` is a `bash` block of CLI calls that the
 * CLI reference (section 3) gives command by command, each with its example.
 */
export const SERVED_SKILL_DROPS = ["Setup", "Commands"] as const;

/**
 * `markdown` without its `## <title>` sections for each of `titles`: each from its heading to the
 * next `##` heading, both read outside fenced blocks. Throws when a title has no such section, so a
 * renamed heading cannot quietly put its shell directions back into the bundle.
 */
export function dropSections(markdown: string, titles: readonly string[]): string {
  const lines = markdown.split("\n");
  const out: string[] = [];
  const found = new Set<string>();
  let fenced = false;
  let dropping = false;
  for (const line of lines) {
    if (line.startsWith("```")) fenced = !fenced;
    else if (!fenced && line.startsWith("## ")) {
      const title = line.slice(3);
      dropping = titles.includes(title);
      if (dropping) found.add(title);
    }
    if (!dropping) out.push(line);
  }
  const missing = titles.filter((t) => !found.has(t));
  if (missing.length) throw new Error(`the skill has no "## ${missing.join('", "## ')}" section to leave out`);
  return out.join("\n");
}

/**
 * The skill's CLI wording that a reader with no shell cannot follow, worded for the hosted
 * `archlang://context` (card RM9.162). `cli` is the skill's own text, exactly; the hosted render
 * throws unless it appears exactly once, so an edited step is re-worded here too, never silently
 * left in the hosted file. `llms-full.txt` and SKILL.md keep the CLI wording. The tools and
 * resources named are the hosted servers' (`packages/mcp/src/tools.ts`).
 */
export const HOSTED_SKILL_STEPS: readonly { id: string; cli: string; hosted: string }[] = [
  {
    id: "learn",
    cli: "Run `archlang spec` and read it — the entire language in one page.\n   (`archlang context` prints *everything*: spec + this workflow + CLI reference + error catalog; a small model starts with `archlang context --level starter`, one screen.)",
    hosted:
      "Read the `archlang://spec` resource — the entire language in one page.\n   (`archlang://context` is *everything*: spec + this workflow + CLI reference + error catalog.)",
  },
  {
    id: "render",
    cli: "`archlang compile plan.arch -o plan.svg --json`. The JSON is `{ ok, diagnostics,\n   summary }`.",
    hosted: "call the `compile` tool with the source. It returns `ok` and `diagnostics`, and the drawing in `output`.",
  },
  {
    id: "fix",
    cli: "run `archlang fix plan.arch --dry-run --json`\n   to preview the **machine-applicable** edits (off-wall opening → attachment form, out-of-range\n   position clamped, …), then re-run without `--dry-run` to apply; on the user's own existing file,\n   apply only if they agree with the preview.",
    hosted:
      "call the `fix` tool\n   to apply the **machine-applicable** edits (off-wall opening → attachment form, out-of-range\n   position clamped, …) and return the fixed source; on the user's own existing plan,\n   keep the result only if they agree.",
  },
  {
    id: "exit-code",
    cli: "Exit code `2` means a deterministic user error —\n   fix it, don't blindly retry (`1` = IO/internal, `3` = bad usage).",
    hosted:
      '`ok:false` with `error_kind` "source" means a deterministic user error —\n   fix it, don\'t blindly retry.',
  },
  {
    id: "ascii",
    cli: "`archlang compile plan.arch -f txt` (or `archlang preview plan.arch\n   --ascii`) prints a zero-dependency ASCII floor plan you can read straight from stdout.",
    hosted:
      'The `compile` tool with `format` "txt" returns a zero-dependency ASCII floor plan\n   you can read in `output`.',
  },
  {
    id: "describe",
    cli: "`archlang describe plan.arch --json` returns the rooms",
    hosted: "The `describe` tool returns the rooms",
  },
  {
    id: "validate",
    cli: "`archlang validate plan.arch --strict --json`\n   (parse + resolve + lint). `--strict` makes **every advisory warning fail** (exit `2`) — the gate a\n   generation pipeline runs before it ships. Add `--graph g.json` to also assert the intended\n   room-to-room adjacency",
    hosted:
      "The `validate` tool with `strict:true`\n   (parse + resolve + lint). `strict` makes **every advisory warning fail** (`ok:false`) — the gate a\n   generation pipeline runs before it ships. Add `graph` to also assert the intended\n   room-to-room adjacency",
  },
  {
    id: "repair",
    cli: "`archlang repair plan.arch -o fixed.arch` pushes furniture out of",
    hosted: "call the `repair` tool: it pushes furniture out of",
  },
  {
    id: "finish",
    cli: "run `archlang finish plan.arch --dry-run --json` to\n   preview, then run it without `--dry-run` to apply. When the plan is the user's own existing file,\n   tell them what the preview would add and apply it only if they agree, or write the result to a\n   copy with `archlang finish plan.arch -o finished.arch`. It first",
    hosted:
      "call the `finish` tool. When the plan is the user's own existing plan,\n   tell them what it would add and keep the result only if they agree. It first",
  },
  {
    id: "finish-flags",
    cli: "(`--only\n   furnish`/`--only sheet` runs one step;\n   `--reissue` lets it",
    hosted: "(`only`\n   runs one step, `furnish` or `sheet`;\n   `reissue:true` lets it",
  },
  {
    id: "show",
    cli: "`archlang preview plan.arch -o plan.png` renders a PNG (`--install` fetches the\n   optional renderer if missing). To hand the user the plan itself, rendered and with nothing to\n   install, run `archlang link plan.arch`: it prints a playground URL that opens the plan; `--json` adds the embed URL.",
    hosted:
      "To hand the user the plan itself, rendered and with nothing to\n   install, call the `link` tool: it returns a playground URL that opens the plan, and an embed URL.",
  },
  {
    id: "lead-fix",
    cli: "fix `archlang fix` can apply), and",
    hosted: "fix the `fix` tool can apply), and",
  },
  {
    id: "lead-describe",
    cli: "(`archlang describe`)",
    hosted: "(the `describe` tool)",
  },
  {
    id: "stair-spec",
    cli: "(`archlang spec`, `stair`)",
    hosted: "(the `archlang://spec` resource, `stair`)",
  },
  {
    id: "write",
    cli: "to a `.arch` file (or pipe via stdin with `-`), preferring",
    hosted: "as `.arch` source, preferring",
  },
  {
    id: "spec-example",
    cli: "and `archlang spec` for the grammar.",
    hosted: "and the `archlang://spec` resource for the grammar.",
  },
  {
    id: "fix-tool",
    cli: "- **`archlang fix`** applies them in a bounded, self-checking fixpoint — **only `machine-applicable` by\n  default** (`--unsafe` also applies `maybe-incorrect`; `--dry-run` previews; `--force` keeps a pass\n  that would otherwise roll back). Use it",
    hosted:
      "- **The `fix` tool** applies them in a bounded, self-checking fixpoint — **only `machine-applicable` by\n  default** (`unsafe:true` also applies `maybe-incorrect`). Use it",
  },
  {
    id: "fix-vs-repair",
    cli: "- **`archlang fix` is syntactic; `archlang repair` is geometric.**",
    hosted: "- **`fix` is syntactic; `repair` is geometric.**",
  },
  {
    id: "fix-lint",
    cli: "- **`archlang fix` also applies fix-carrying",
    hosted: "- **`fix` also applies fix-carrying",
  },
  {
    id: "repair-then",
    cli: "Then `archlang repair` (a new door",
    hosted: "Then the `repair` tool (a new door",
  },
  {
    id: "off-wall",
    cli: "run\n> `archlang fix` (it rewrites it",
    hosted: "call\n> the `fix` tool (it rewrites it",
  },
  {
    id: "spec-grammar",
    cli: "`archlang spec` has the full grammar;",
    hosted: "The `archlang://spec` resource has the full grammar;",
  },
  {
    id: "fix-dry-run",
    cli: "- **`archlang fix --dry-run`** prints the exact unified diff it would write (to stderr; `--json` also\n  carries it as `diff`) and touches nothing. When you do apply in place, **`--backup`** keeps the\n  original bytes at `<file>.bak`.",
    hosted:
      "- **The `fix` tool** writes nothing: it returns the edited `source`, with `applied` and `skipped` listing\n  what it did, so compare `source` with yours before you keep it.",
  },
  {
    id: "key-rules",
    cli: "## Key rules (full detail in `archlang spec`)",
    hosted: "## Key rules (full detail in the `archlang://spec` resource)",
  },
  {
    id: "off-any-wall",
    cli: "(and `archlang fix` rewrites it)",
    hosted: "(and the `fix` tool rewrites it)",
  },
  {
    id: "dry-run",
    cli: "`fix`, `repair` and `finish` rewrite the source; each takes `--dry-run` to preview first.\n- `--expected-hash <source_hash>` on those refuses a stale file (exit 4).",
    hosted:
      "`fix`, `repair` and `finish` return the rewritten source and write nothing; keep it only if the user agrees.",
  },
];

/** `markdown` with each {@link HOSTED_SKILL_STEPS} step reworded; throws unless each `cli` text appears exactly once. */
export function wordHostedSkill(markdown: string): string {
  let out = markdown;
  for (const { id, cli, hosted } of HOSTED_SKILL_STEPS) {
    if (out.split(cli).length !== 2) {
      throw new Error(`the skill's "${id}" step changed: word it for the hosted context again in HOSTED_SKILL_STEPS`);
    }
    out = out.replace(cli, () => hosted);
  }
  return out;
}

/**
 * The catalogue fixes that direct a shell (`npx`, `npm install`), worded for the served context.
 * `cli` is the catalogue's own fix, exactly: the render throws when it no longer matches, so a fix
 * edited in the catalogue is re-worded here too, never silently replaced. The catalogue's wording
 * stays where a shell is the right advice: `archlang explain`, and every diagnostic's `fix`.
 */
export const SERVED_FIXES: Readonly<Record<string, { cli: string; served: string }>> = {
  E_INPUT_TOO_LARGE: {
    cli: "Compile it locally, where there is no cap: `npx -y @chanmeng666/archlang compile plan.arch`, or the stdio MCP server `npx -y @chanmeng666/archlang-mcp`. Or send a smaller plan.",
    served: "Compile it where there is no cap, with the CLI or the stdio MCP server, or send a smaller plan.",
  },
  E_PNG_DEPENDENCY: {
    cli: "Install the optional dependency (`npm install @resvg/resvg-js`), or re-run with `--install` to fetch it automatically, or render to SVG/DXF (zero-dependency).",
    served:
      "Render to SVG or DXF (zero-dependency), or render PNG or PDF where the optional renderer `@resvg/resvg-js` is installed (the CLI's `--install` fetches it).",
  },
  E_RATE_LIMITED: {
    cli: "Wait a minute and retry, or compile locally, where there is no limit: `npx -y @chanmeng666/archlang compile plan.arch`, or the stdio MCP server `npx -y @chanmeng666/archlang-mcp`.",
    served: "Wait a minute and retry, or compile where there is no limit, with the CLI or the stdio MCP server.",
  },
  W_CJK_FONT_MISSING: {
    cli: "Install the font package (`npm install @chanmeng666/archlang-font-cjk`), or render to SVG, which uses the viewer's fonts.",
    served:
      "Render to SVG, which uses the viewer's fonts, or render PDF or PNG where the font package `@chanmeng666/archlang-font-cjk` is installed.",
  },
};

/**
 * Catalogue fixes worded for the hosted context only (`llms-full.mcp.txt`); the CLI bundle keeps the
 * catalogue's own. `cli` is the catalogue's fix, exactly (the render throws on a mismatch). The hosted
 * tools read no files, so an `import` never reaches the CLI-only E_IMPORT_OUTSIDE_ROOT.
 */
export const HOSTED_FIXES: Readonly<Record<string, { cli: string; hosted: string }>> = {
  E_IMPORT_OUTSIDE_ROOT: {
    cli: "Run `archlang` from a directory that contains both the plan and the library, or pass `--import-root <dir>` naming a directory that contains them.",
    hosted:
      "Only the command line raises this. The hosted tools read no files, so a missing or unreadable `import` there is reported as `E_IMPORT_NOT_FOUND`.",
  },
};

/** A catalogue entry's fix as the served bundle states it ({@link SERVED_FIXES}). */
function servedFix(code: string, fix: string, hosted: boolean): string {
  const only = hosted ? HOSTED_FIXES[code] : undefined;
  if (only) {
    if (only.cli !== fix)
      throw new Error(`${code}'s catalogue fix changed: word it for the hosted context again in HOSTED_FIXES`);
    return only.hosted;
  }
  const variant = SERVED_FIXES[code];
  if (!variant) return fix;
  if (variant.cli !== fix) {
    throw new Error(`${code}'s catalogue fix changed: word it for the served context again in SERVED_FIXES`);
  }
  return variant.served;
}

/** One flag rendered compactly: `--flag|-a <arg>` — description. */
function flagStr(f: ManifestFlag): string {
  const names = f.alias ? `${f.flag}|${f.alias}` : f.flag;
  const arg = f.arg ? ` ${f.arg}` : "";
  return `\`${names}${arg}\` ${f.description}`;
}

/**
 * One command as a compact block: name, summary, input/output, key flags, and ONE
 * worked invocation. Only the first example ships: the bundle is already large
 * (`src/context-size.ts`) and goes into a system prompt, so it buys the "what does a real call look like" signal
 * without paying for the full example set (that lives in `docs/cli-reference.md`).
 */
function commandBlock(c: ManifestCommand): string {
  const aliases = c.aliases?.length ? ` (aliases: ${c.aliases.map((a) => `\`${a}\``).join(", ")})` : "";
  const lines = [
    `**\`${CLI_NAME} ${c.name}\`**${aliases} — ${c.summary}`,
    `  - input: ${c.input} → output: ${c.output}`,
  ];
  if (c.flags.length) lines.push(`  - flags: ${c.flags.map(flagStr).join(" · ")}`);
  const [first] = c.examples;
  if (!first) throw new Error(`command "${c.name}" has no example — every command must carry at least one`);
  lines.push(`  - example: \`${first.cmd}\` — ${first.note}`);
  return lines.join("\n");
}

/** The compact CLI reference, derived entirely from the manifest. */
function cliReference(m: Manifest): string {
  const exit = Object.entries(m.exitCodes)
    .map(([code, desc]) => `\`${code}\` ${desc}`)
    .join(" · ");
  const formats = m.formats.map((f) => `\`${f.id}\`${f.zeroDep ? "" : ` (needs \`${f.optionalDep}\`)`}`).join(" · ");
  return [
    `The \`${CLI_NAME}\` CLI is the agent interface. ${m.description}`,
    "",
    "The package also installs `arch` as an alias, but on Linux, macOS and Git Bash coreutils owns that",
    "name, so never run a bare `arch`.",
    "",
    "Every command takes `--json` (structured result on stdout, messages on stderr) and reads source",
    "from a file or stdin (`-`). This CLI is the primary agent interface; an optional stdio MCP shim",
    "(`@chanmeng666/archlang-mcp`) wraps the same library functions for MCP-native hosts.",
    "",
    `**Exit codes:** ${exit}`,
    "",
    `**Global flags:** ${m.globalFlags.map(flagStr).join(" · ")}`,
    "",
    `**Output formats (\`-f\`):** ${formats}`,
    "",
    "### Commands",
    "",
    m.commands.map(commandBlock).join("\n\n"),
  ].join("\n");
}

/** The full diagnostic catalog as a compact `code — message Fix: fix` list. */
function diagnosticCatalog(
  catalog: Readonly<Record<string, CatalogEntry>>,
  codes: readonly string[],
  hosted: boolean,
): string {
  const entry = (c: string): string => {
    const e = catalog[c];
    if (!e) throw new Error(`error code "${c}" has no catalog entry`);
    return `- \`${c}\` — ${e.message} **Fix:** ${servedFix(c, e.fix, hosted)}`;
  };
  const errors = codes.filter((c) => catalog[c]?.severity === "error");
  const warnings = codes.filter((c) => catalog[c]?.severity === "warning");
  return [
    `Every diagnostic carries a stable code and a \`fix\`. Look one up with \`${CLI_NAME} explain <CODE>\`.`,
    `**${errors.length} errors** (abort rendering) · **${warnings.length} warnings** (advisory; \`validate --strict\` fails on them too).`,
    "",
    "### Errors",
    "",
    errors.map(entry).join("\n"),
    "",
    "### Warnings",
    "",
    warnings.map(entry).join("\n"),
  ].join("\n");
}

/**
 * Render `llms-full.txt` from the given sources. Pure: no fs, no clock, no
 * randomness, stable ordering (manifest + catalog order as-is) — safe for the
 * drift test.
 */
export function renderLlmsFull(inputs: LlmsFullInputs): string {
  return render(inputs, false);
}

/**
 * Render `llms-full.mcp.txt`, the hosted surface's `archlang://context`: the same bundle with the
 * skill's CLI steps and one CLI-only catalogue fix worded for a reader with no shell
 * ({@link HOSTED_SKILL_STEPS}, {@link HOSTED_FIXES}). `llms-full.txt` stays the CLI's.
 */
export function renderLlmsFullMcp(inputs: LlmsFullInputs): string {
  return render(inputs, true);
}

function render(inputs: LlmsFullInputs, hosted: boolean): string {
  const { spec, skill, manifest, errorCatalog, errorCodes } = inputs;
  const authoring = hosted
    ? "Author, render, and verify entirely through the tools below — never hand-render SVG."
    : `Author, render, and verify entirely through the \`${CLI_NAME}\` CLI — never hand-render SVG.`;
  const file = hosted ? "llms-full.mcp.txt" : "llms-full.txt";
  const sections = [
    `<!-- GENERATED by scripts/gen-llms-full.ts (\`gen:llms\`) — do not edit by hand. -->

# ArchLang — full agent context (${file})

This is the complete context for driving **ArchLang**, a tiny declarative language that compiles a
\`.arch\` floor-plan source file into a professional drawing (SVG/PNG/PDF/DXF). It follows the
[llms.txt](https://llmstxt.org/) convention: \`llms.txt\` is the concise project map, and this
\`${file}\` is the whole thing in one document — the language spec, the agent workflow, the CLI
reference, and every diagnostic code — sized to drop into a system prompt.

ArchLang is built for agents: **deterministic** (same source → byte-identical output), **pure** (no
runtime, no IO in the compiler), and **self-correcting** (every error carries a machine code and a
\`fix\`). ${authoring}

Contents:

1. Language spec — the whole language in one page.
2. Agent workflow — the compile → fix → describe → gate loop, and how to repair plan topology.
3. CLI reference — every command, flag, and exit code.
4. Diagnostic catalog — every error and warning, each with a fix.`,
    `## 1. Language spec\n\n${stripLeadingComment(spec)}`,
    // The skill's shell sections are left out (SERVED_SKILL_DROPS); the hosted file also words its CLI
    // steps as the hosted tools (HOSTED_SKILL_STEPS). SKILL.md keeps both.
    `## 2. Agent workflow\n\n${((t) => (hosted ? wordHostedSkill(t) : t))(dropSections(stripFrontmatter(skill), SERVED_SKILL_DROPS))}`,
    `## 3. CLI reference\n\n${cliReference(manifest)}`,
    `## 4. Diagnostic catalog\n\n${diagnosticCatalog(errorCatalog, errorCodes, hosted)}`,
  ];
  return `${sections.map((s) => s.replace(/\n+$/, "")).join("\n\n---\n\n")}\n`;
}

/** Read the on-disk sources (CLI/main path only). */
function readInputs(): LlmsFullInputs {
  return {
    spec: readFileSync(resolve(ROOT, "spec.llm.md"), "utf8"),
    skill: readFileSync(resolve(ROOT, SKILL_SOURCE), "utf8"),
    // The version is not emitted into the bundle (kept stable across releases),
    // so any value works; use the shipped package version for consistency.
    manifest: buildManifest(JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8")).version ?? "0.0.0"),
    errorCatalog: ERROR_CATALOG,
    errorCodes: ERROR_CODES,
  };
}

/** Kilobytes of 1,000 bytes, rounded: the unit every stated bundle size uses. */
const kb = (text: string): number => Math.round(Buffer.byteLength(text, "utf8") / 1000);

/**
 * Render `src/context-size.ts` — the measured size of a rendered bundle and of each section
 * `archlang context --section` hands back. Pure. The sections come from the CLI's own
 * `splitContext`, so a size can only be stated for a slice the CLI really serves.
 */
export function renderContextSize(bundle: string): string {
  const sections = splitContext(bundle);
  if (sections === null) throw new Error("llms-full.txt does not split into its four sections");
  const sizes = { total: kb(bundle), ...Object.fromEntries(Object.entries(sections).map(([n, s]) => [n, kb(s)])) };
  const literal = Object.entries(sizes)
    .map(([n, v]) => `${n}: ${v}`)
    .join(", ");
  return `// GENERATED by scripts/gen-llms-full.ts — do not edit by hand. Run \`npm run gen:llms\`.

/**
 * The size of \`llms-full.txt\` (what \`archlang context\` prints) and of each \`--section\` of it, in
 * kilobytes of 1,000 bytes, rounded. Measured from the rendered bundle by the generator, so the help
 * never states a size the file does not have; \`check:drift\` and \`test/context-size.test.ts\` fail
 * when it goes stale.
 */
export const CONTEXT_BUNDLE_KB = { ${literal} } as const;
`;
}

/**
 * The bundle states its own size (the `context` command's help is in its CLI reference), and that
 * size is imported from `src/context-size.ts` when this module loads. So a size that moved is
 * written first and the bundle is rendered again by a fresh process that imports it. A rounded
 * size with the same number of digits renders to the same byte length, so the second pass settles.
 */
export function main(): void {
  const bundle = renderLlmsFull(readInputs());
  const sizePath = resolve(ROOT, "src/context-size.ts");
  const size = renderContextSize(bundle);
  const current = existsSync(sizePath) ? lf(readFileSync(sizePath, "utf8")) : "";
  if (current !== size) {
    const pass = Number(process.env.ARCHLANG_GEN_LLMS_PASS ?? "1");
    if (pass >= 3) throw new Error("the bundle size did not settle after three passes");
    writeFileSync(sizePath, size);
    process.stdout.write("✓ measured the bundle into src/context-size.ts; rendering again with it\n");
    execFileSync(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url)], {
      stdio: "inherit",
      env: { ...process.env, ARCHLANG_GEN_LLMS_PASS: String(pass + 1) },
    });
    return;
  }
  const inputs = readInputs();
  writeFileSync(resolve(ROOT, "llms-full.txt"), bundle);
  writeFileSync(resolve(ROOT, "llms-full.mcp.txt"), renderLlmsFullMcp(inputs));
  process.stdout.write(
    `✓ generated llms-full.txt and llms-full.mcp.txt from spec.llm.md + ${SKILL_SOURCE} + manifest + error catalog\n`,
  );
}

if (isDirectRun(import.meta.url)) main();
