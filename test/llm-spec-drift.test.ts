/**
 * Drift guard for `spec.llm.md` (the one-prompt agent spec).
 *
 * `scripts/gen-llm-spec.ts` generates it from the token source + the real example
 * files. This test regenerates it in-memory and asserts the committed file matches
 * — the CI equivalent of `npm run gen:spec && git diff --exit-code`. If it fails,
 * run `npm run gen:spec` and commit. It also asserts the spec stays sized for a
 * system prompt and lists every element keyword.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import * as caps from "../scripts/byte-caps.mjs";
import { assertNoStrayFence, renderLlmSpec, SPEC_CLI_ROWS, SPEC_EXAMPLES } from "../scripts/gen-llm-spec.js";
import { FURNITURE_ANCHORS, SCHEDULE_SUBJECTS } from "../src/ast.js";
import { KEYWORDS } from "../src/grammar/tokens.js";
import { buildManifest } from "../src/manifest.js";
import { ERROR_CATALOG, ERROR_CODES } from "../src/error-catalog.js";
import {
  HOSTED_FIXES,
  HOSTED_SKILL_STEPS,
  SERVED_FIXES,
  SKILL_SOURCE,
  renderLlmsFullMcp,
  wordHostedSkill,
} from "../scripts/gen-llms-full.js";

/**
 * A fenced block a reader runs in a shell, whatever follows its tag (`` ```bash title="x" ``), indented
 * or not, in any case: the POSIX shells, a console/shell-session transcript, PowerShell, cmd, fish.
 */
const SHELL_FENCE = /^\s*```\s*(?:bash|sh|shell|console|zsh|powershell|pwsh|ps1|bat|cmd|fish|shell-?session)\b/im;
/** A package manager named anywhere, in a code span or in prose: npm, pnpm, yarn, bunx. */
const PACKAGE_MANAGER = /\b(?:npm|pnpm|yarn|bunx)\b/;

function exampleSources(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of SPEC_EXAMPLES) out[name] = readFileSync(resolve("examples", name), "utf8");
  return out;
}

describe("spec.llm.md is in sync with the token source + examples", () => {
  it("has no drift", () => {
    const committed = readFileSync("spec.llm.md", "utf8").replace(/\r\n/g, "\n");
    expect(renderLlmSpec(exampleSources())).toBe(committed);
  });

  it("documents every built-in element", () => {
    const spec = renderLlmSpec(exampleSources());
    for (const el of KEYWORDS.element) expect(spec).toMatch(new RegExp(`^${el} `, "m"));
  });

  it("teaches anchored furniture in Elements and shows it in the lead example", () => {
    const spec = renderLlmSpec(exampleSources());
    const elements = spec.split("\n## Elements\n")[1]!.split("\n## ")[0]!;
    const furniture = elements.split("\n").find((line) => line.startsWith("furniture [id="));
    expect(furniture).toContain("against wall <id|category>");
    expect(furniture).toContain("in <roomId> (centered | anchor <a> [flush] [inset <mm>])");
    expect(furniture).toContain(`\`anchor <a>\` is ${FURNITURE_ANCHORS.join("|")}`);
    expect(furniture).toContain(
      "`inset` (default 0) pulls it in from that edge, measured from the room rectangle (a wall CENTERLINE)",
    );
    expect(furniture).toContain("`flush` measures from the backing wall's inner FACE");
    expect(furniture).toContain("Prefer anchors to guessed `at` or wall-thickness insets.");

    const lead = spec.split("\n```arch\n")[1]!.split("\n```")[0];
    expect(lead).toContain('plan "Room graph"');
    expect(lead).toContain("furniture bed in bedroom anchor bottom-right flush size 1500x2000");
  });

  it("documents every statement keyword that draws something", () => {
    // `strip` is a CONTROL keyword, not an `element`, so the check above never saw it —
    // and it shipped for three releases with no syntax line anywhere in the spec. Pin the
    // statement keywords here too, so the gap cannot reopen from the test side either.
    const spec = renderLlmSpec(exampleSources());
    expect(spec).toMatch(/^strip </m);
  });

  it("says what each `schedule` table holds, not only its word (RM9.104)", () => {
    const line = renderLlmSpec(exampleSources())
      .split("\n")
      .find((l) => l.startsWith("schedule "))!;
    const prose = line.slice(line.indexOf("  # "));
    for (const subject of SCHEDULE_SUBJECTS) expect(prose).toMatch(new RegExp(`\`${subject}( \\[[a-z]+\\])?\`: `));
  });

  it("embeds each worked example whole but for the file's opening comment (RM9.447)", () => {
    const sources = exampleSources();
    const spec = renderLlmSpec(sources);
    for (const name of SPEC_EXAMPLES) {
      const file = sources[name]!.replace(/\r\n/g, "\n");
      const plan = file.slice(file.search(/^[^#\n]/m)).replace(/\n+$/, "");
      expect(plan, name).toMatch(/^plan "/);
      expect(spec, name).toContain(`### \`examples/${name}\`\n\n\`\`\`arch\n${plan}\n\`\`\``);
    }
  });

  it("keeps, once, each fact whose repeats or longer wording TR64 cut", () => {
    // The cut is safe only while the one sentence left still says it. Move a sentence here when it moves there.
    const spec = renderLlmSpec(exampleSources());
    for (const fact of [
      "An L is one `room polygon` of horizontal and vertical edges; `walls from rooms` keeps it one room.",
      "(× the scale denominator)",
      "`paper` without `scale` auto-fits the",
      "keeps your scale and warns `W_SCALE_OVERFLOW`.",
      "`cw`: the other circle; `major`: the long way round;",
      "so on a south wall drawn west to east `out` opens INTO the building;",
      "`width` = wall opening, half of it passes.",
      "past its jamb, else W_POCKET_RUN.",
      "(stair well, atrium, double-height room)",
      "`dims auto` adds an R per distinct arc, a φ per circular room;",
      "Both annotate only: no structural or retaining-capacity check",
      "`style <kind> { key: value }` overrides keys of one element kind",
      "not on the floor, on the storey where it is `dir up`; `head` counts from there",
      "`sill 0`: floor-length; sill >= head: E_SILL_ABOVE_HEAD",
      "`faces` moves each endpoint out to the outer face of the wall it runs into, `clear` in to the inner face.",
      "it reaches the other storey, no front door needed there;",
      "Not walkable (its edge is). The containing room's area still INCLUDES it: subtract the extent in `voids[]`",
      "not in `rooms[]`, `totals.floor_area_m2` or the access graph; obstructs NOTHING.",
      "omitted: every edge with no wall along it.",
      "their shared cross size is `height` (right/left) or `width` (down/up). Plan level only",
      "Nests: zone `galleries` inside `west` is `west.galleries`.",
      "draws INLINE, in the caller's coords and id space",
      "loop over integers, `hi` excluded.",
      "`NAME = expr` reassigns an existing binding (`W_REASSIGN_DEPRECATED`; bind a new name);",
      "`while cond { … }` (`W_WHILE_DEPRECATED`; use `for`).",
      "compile (whenever `ok` is false, edit by each `diagnostics[].fix` at its `line`/`col`/`span`, recompile)",
    ])
      expect(spec.split(fact).length - 1, fact).toBe(1);
  });

  it("stays under its character cap (UTF-16 units of the rendered spec), so it fits a system prompt", () => {
    const spec = renderLlmSpec(exampleSources());
    // ~4 chars/token. What the cap is FOR: `spec.llm.md` is injected VERBATIM into agent
    // system prompts (`arch spec`, `arch context --section spec`, the MCP shim's baked
    // resource, archlang.uk), so its size is a RECURRING PER-REQUEST TOKEN COST paid by every
    // downstream agent on every call, not a one-off repo weight. That is what makes each
    // addition worth arguing about.
    //
    // The rules for moving the number:
    //   - TRIM DUPLICATION BEFORE RAISING. A raise is never a threshold nudged to green a red
    //     suite; it names what grew and by how much ("this language grew", with the new
    //     surface's cost itemised), after the new lines were written, measured and cut back.
    //   - A redundancy may be cut only once it is PROVABLE: e.g. every clause attribute is
    //     checked by `assertScriptingKeywordsTaught` to appear in a code span elsewhere, which
    //     is what lets the spec carry no separate Attributes bullet.
    //   - MEASURE WHAT THE ASSERTION MEASURES: the in-memory `renderLlmSpec()` string, not
    //     `readFileSync("spec.llm.md")` — on a Windows checkout every CRLF costs a character
    //     this test does not see. And a budget figure records what the generator emitted,
    //     never what two branches' arithmetic implies: parallel branches widening the same
    //     interpolated alternation do not add.
    //   - Keep a working margin. The spec embeds `examples/parametric.arch` (all but its opening comment), so a
    //     margin of a dozen characters turns the cap into a veto on unrelated example edits
    //     instead of a price on the spec's prose. (The room-graph lead example, PS3.6, replaced
    //     the embedded `examples/attached.arch`: 29,965 → 28,910 characters.)
    //
    // Where the budget goes: every structural keyword (`level`, `zone`, `place`, `site`,
    // `height`) and element line carries facts that cannot be inferred from the syntax — the
    // behaviours that are invisible in the output or refused rather than approximated. The
    // `furniture` line's size-optional list INTERPOLATES every catalogued footprint from
    // `CANONICAL_FIXTURES`, so each new fixture family with a footprint costs ~10 characters
    // on its own, and that list makes it the longest line in the document. The `door` line's
    // per-kind clause prose is now a table rendered from `DOOR_KIND_CLAUSES` (PS7.9).
    //
    // PS7.9 (29,856 → 28,605) cut what the page said twice or what only says how a thing is
    // drawn, each fact kept in `docs/language-reference.md` (the PR lists every cut). The
    // headroom it bought is spent by the queued syntax: five `[语法]` forms and two
    // vocabulary cards (`docs/plans/product-roadmap/cards.md`), so the next form still pays by
    // cuts or names its cost in a raise.
    // RM9.69 (29,995 → 29,705) folded the placement advice into Elements and removed
    // the duplicate `suggest` row, freeing room for RM9.68, which spent it on the room line's
    // `floor boards` form and lifted the reserve it held.
    // The second trim (29,834 → 29,197) kept CLI summaries for the authoring loop plus `watch` and
    // `import` only: every other command is named on one line, its summary served on demand by
    // `context --section cli` and `archlang://capabilities` (pinned below), freeing room for BW15.
    // RM9.447 (29,998 → 29,252) cut repeats and longer wordings, and the embedded example's opening
    // comment, freeing room for the entrance steps' height facts and 3D treads (RM9.432).
    // TR64 (29,959 → 29,445) cut repeats and longer wordings again, for the two forms queued behind the cap;
    // the test above pins the sentence each fact was left in.
    //
    // The cap is asserted on the in-memory render, in UTF-16 code units, so neither a CRLF
    // checkout nor multi-byte characters count against it. Headroom came from trimming
    // duplication, not from raising the cap: the
    // `## Keyword reference` enum bullet now lists only the value words no code span or fence
    // shows (derived), the CLI/settings blocks lost their alignment padding, and a few
    // sentences that restated another line were folded into it.
    expect(spec.length).toBeLessThan(caps.SPEC_CAP_CHARS);
  });

  it("gives no shell or npx direction: both MCP servers serve it as archlang://spec (HX.5)", () => {
    // Anthropic's MCP Directory review: the hosted server's text describes the tools and the
    // authoring loop and never tells the assistant to run npx or the CLI from a shell. The
    // instructions and `read_me` carry their own guards; this one covers the spec resource.
    const spec = renderLlmSpec(exampleSources());
    expect(spec).not.toMatch(/\bnpx\b/);
    expect(spec).not.toMatch(/\bin a shell\b/i);
    expect(spec).not.toMatch(/\brun `(?:npm|npx|arch|archlang)\b/i);
    expect(spec).not.toMatch(SHELL_FENCE);
    expect(spec).not.toMatch(PACKAGE_MANAGER);
  });

  it("gives the CLI context (llms-full.txt, what `archlang context` prints) no shell or npx direction (HX.6)", () => {
    // The MCP servers serve the hosted file (`llms-full.mcp.txt`, next test) as archlang://context, and
    // it keeps this file's rules, so the directory reviewer's rule reaches both as it reached the spec. Its CLI reference still describes the CLI's commands (that is
    // what the resource says it holds); nothing in it tells the assistant to install or run a package
    // from a shell. The generator leaves the skill's shell sections out and words the few catalogue
    // fixes that name `npx` or `npm` for this context (`SERVED_FIXES`, `scripts/gen-llms-full.ts`).
    // This file is also what `archlang context` prints, so the workflow's CLI steps stay in it; the
    // hosted file `llms-full.mcp.txt` words them for tool readers (next test, RM9.162).
    const context = readFileSync(resolve(__dirname, "..", "llms-full.txt"), "utf8").replace(/\r\n/g, "\n");
    expect(context).not.toMatch(/\bnpx\b/);
    expect(context).not.toMatch(/\bin a shell\b/i);
    expect(context).not.toMatch(/\brun `(?:npm|npx)\b/i);
    expect(context).not.toMatch(SHELL_FENCE);
    expect(context).not.toMatch(PACKAGE_MANAGER);
  });

  it("serves the hosted context (llms-full.mcp.txt) with no shell step in the workflow (RM9.162)", () => {
    // `archlang://context` on both MCP servers is `llms-full.mcp.txt`: the CLI bundle with the skill's
    // CLI steps worded as the hosted tools and resource (`HOSTED_SKILL_STEPS`). The CLI reference
    // (section 3) still documents each command, so the checks read the workflow section.
    const hosted = readFileSync(resolve(__dirname, "..", "llms-full.mcp.txt"), "utf8").replace(/\r\n/g, "\n");
    const workflow = hosted.slice(hosted.indexOf("## 2. Agent workflow"), hosted.indexOf("## 3. CLI reference"));
    expect(workflow.length).toBeGreaterThan(1000);
    // Check continuations, examples and the optional sections too, including wrapped invocations.
    expect(workflow).not.toMatch(/`archlang\s|--[a-z]|\bCLI\b|exit `?\d|at_stage\./);
    for (const name of ["impact", "score", "suggest", "reference", "explain"]) {
      expect(workflow).toContain(`\`${name}\` tool`);
    }
    expect(workflow).toContain("`plan_json`");
    expect(workflow).toContain("`archlang://intent-schema`");
    expect(hosted).not.toMatch(/\bnpx\b/);
    expect(hosted).not.toMatch(/\bin a shell\b/i);
    expect(hosted).not.toMatch(/\brun `(?:npm|npx)\b/i);
    expect(hosted).not.toMatch(SHELL_FENCE);
    expect(hosted).not.toMatch(PACKAGE_MANAGER);
    // The numbered loop steps 1-11 are where the shell steps lived: no step's lead line names a CLI call
    // (`**Render it:** \`archlang compile plan.arch …\``-style) or a CLI flag.
    const stepLeads = workflow.split("\n").filter((l) => /^\d+\. \*\*/.test(l));
    expect(stepLeads.length).toBeGreaterThanOrEqual(11);
    for (const line of stepLeads) expect(line).not.toMatch(/`archlang [a-z]|--[a-z]/);
    // Whitespace- and blockquote-tolerant: a step wrapped as "run\n> `archlang fix`" is caught too.
    expect(workflow).not.toMatch(/\b[Rr]un\s+(?:>\s*)?`archlang/);
    expect(workflow).not.toMatch(/`archlang (?:spec|fix|repair)\b/);
    expect(workflow).not.toMatch(/--dry-run|--backup|--force|via stdin/);
    expect(hosted).not.toMatch(/through the `archlang` CLI/);
    expect(workflow).not.toMatch(/--expected-hash|--ascii|--install/);
    expect(hosted).toContain("(llms-full.mcp.txt)");
    expect(hosted).not.toContain(HOSTED_FIXES.E_IMPORT_OUTSIDE_ROOT!.cli);
    for (const { cli } of HOSTED_SKILL_STEPS) expect(hosted).not.toContain(cli);
    for (const tool of ["compile", "fix", "finish", "link", "repair", "validate", "describe"]) {
      expect(workflow, tool).toContain(`\`${tool}\` tool`);
    }
    expect(workflow).toContain("Read the `archlang://spec` resource");
  });

  it("throws when a catalogue fix that HOSTED_FIXES words has moved (RM9.162)", () => {
    const errorCatalog = {
      ...ERROR_CATALOG,
      E_IMPORT_OUTSIDE_ROOT: { ...ERROR_CATALOG.E_IMPORT_OUTSIDE_ROOT!, fix: "a different fix" },
    };
    const inputs = { spec: "", skill: "", manifest: buildManifest("0.0.0"), errorCatalog, errorCodes: ERROR_CODES };
    expect(() =>
      renderLlmsFullMcp({ ...inputs, skill: readFileSync(resolve(__dirname, "..", SKILL_SOURCE), "utf8") }),
    ).toThrow(/word it for the hosted context again in HOSTED_FIXES/);
  });

  it("states the hosted E_IMPORT_OUTSIDE_ROOT fix without the CLI flag, and only as the CLI-only code it is (RM9.162)", () => {
    const { cli, hosted } = HOSTED_FIXES.E_IMPORT_OUTSIDE_ROOT!;
    expect(ERROR_CATALOG.E_IMPORT_OUTSIDE_ROOT?.fix).toBe(cli);
    expect(hosted).not.toContain("--import-root");
    expect(hosted).toContain("E_IMPORT_NOT_FOUND");
    const text = readFileSync(resolve(__dirname, "..", "llms-full.mcp.txt"), "utf8");
    expect(text).toContain(`**Fix:** ${hosted}`);
  });

  it("pins each skill step and the corresponding CLI wording (RM9.162)", () => {
    const skill = readFileSync(resolve(__dirname, "..", SKILL_SOURCE), "utf8").replace(/\r\n/g, "\n");
    const cliBundle = readFileSync(resolve(__dirname, "..", "llms-full.txt"), "utf8").replace(/\r\n/g, "\n");
    for (const { id, source, cli, hosted } of HOSTED_SKILL_STEPS) {
      expect(skill.split(source ?? cli).length, `${id} in SKILL.md`).toBe(2);
      expect(cliBundle.split(cli).length, `${id} in llms-full.txt`).toBe(2);
      expect(hosted, id).not.toMatch(
        /\b[Rr]un `archlang|--dry-run|`archlang (?:spec|fix|finish|link|repair|preview|compile)\b/,
      );
    }
    const mcp = readFileSync(resolve(__dirname, "..", "llms-full.mcp.txt"), "utf8");
    for (const bundle of [cliBundle, mcp]) {
      expect(bundle).toContain("makes **all unmatched warnings fail**");
      expect(bundle).not.toContain("every advisory warning fail");
    }
    expect(() => wordHostedSkill(skill.replace("every advisory warning fail", "different"))).toThrow(/validate/);
    expect(cliBundle).toContain(HOSTED_FIXES.E_IMPORT_OUTSIDE_ROOT!.cli);
    // A step reworded in the skill makes the hosted render throw rather than serve the old text.
    expect(() => wordHostedSkill("no such step")).toThrow(/word it for the hosted context again/);
  });

  it("words each served catalogue fix only while the catalogue's own still names a shell", () => {
    // A variant outlives its reason when the catalogue's fix is reworded without `npx`/`npm`: drop it then.
    for (const [code, { cli, served }] of Object.entries(SERVED_FIXES)) {
      expect(ERROR_CATALOG[code]?.fix, code).toBe(cli);
      expect(cli, code).toMatch(/\bnpx\b|`npm\b/);
      expect(served, code).not.toMatch(/\bnpx\b/);
      expect(served, code).not.toMatch(PACKAGE_MANAGER);
    }
  });

  it("names every CLI command: a table row, the on-demand line, or the topology recipe (`suggest`)", () => {
    // The second duplicate trim printed summaries only for the authoring loop (`SPEC_CLI_ROWS`). Each
    // other command stays NAMED in the spec, and its summary must still be served on demand by the
    // two entries the line points to: `archlang context --section cli` (the manifest-derived CLI
    // reference of `llms-full.txt`) and the MCP `archlang://capabilities` resource.
    const spec = renderLlmSpec(exampleSources());
    const loop = spec.slice(spec.indexOf("\n## CLI loop\n"), spec.indexOf("\n## Worked examples\n"));
    const also = loop.split("\n").find((line) => line.startsWith("Also `"));
    expect(also).toBeDefined();
    expect(also).toContain("each in `archlang context --section cli` (MCP: `archlang://capabilities`)");
    const llmsFull = readFileSync("llms-full.txt", "utf8").replace(/\r\n/g, "\n");
    const cliReference = llmsFull.slice(llmsFull.indexOf("\n## 3. CLI reference\n"));
    const capabilities = readFileSync("packages/mcp/capabilities.md", "utf8").replace(/\r\n/g, "\n");
    // `archlang://capabilities` lists a command under "CLI commands no tool serves" only when no MCP
    // tool of that name serves it; `link` and `complete` are tools there instead. Each section is
    // sliced by its own heading, so a tool line can never stand in for a CLI line or the reverse.
    const cliOnly = capabilities.slice(capabilities.indexOf("\n## CLI commands no tool serves\n"));
    const tools = capabilities.slice(
      capabilities.indexOf("\n## Tools on both servers"),
      capabilities.indexOf("\n## The loop\n"),
    );
    for (const { name, summary } of buildManifest("0.0.0").commands) {
      const brief = summary.split(". ")[0]!.replace(/\.$/, "");
      if ((SPEC_CLI_ROWS as readonly string[]).includes(name)) {
        expect(loop, name).toContain(`\narch ${name}  # ${brief}\n`);
      } else if (name === "suggest") {
        expect(loop).toContain("`arch suggest` (or the MCP tool)");
      } else {
        expect(also, name).toContain(`\`${name}\``);
        // The CLI entry itself, holding the summary the spec no longer prints.
        const head = `**\`archlang ${name}\`**`;
        const at = cliReference.indexOf(head);
        expect(at, name).toBeGreaterThan(-1);
        // The entry's own first line: `**`archlang <name>`** [(aliases: …)] — <summary>`.
        expect(cliReference.slice(at, cliReference.indexOf("\n", at)), name).toContain(` — ${brief}`);
        if (tools.includes(`\n- \`${name}\`: `)) expect(cliOnly, name).not.toContain(`- \`archlang ${name}\`: `);
        else expect(cliOnly, name).toContain(`- \`archlang ${name}\`: ${brief}`);
      }
    }
  });

  it("refuses a stray triple backtick, which would break the fence pairing the keyword checks read", () => {
    const sources = exampleSources();
    expect(() => renderLlmSpec(sources)).not.toThrow();
    // Inside a fenced body: the embedded example's plan gains a comment quoting a fence (the file's
    // opening comment is not embedded, RM9.447).
    const planted = {
      ...sources,
      "parametric.arch": sources["parametric.arch"]!.replace(/^plan [^\n]*\n/m, "$&  # render every ```arch block\n"),
    };
    expect(planted["parametric.arch"]).not.toBe(sources["parametric.arch"]);
    expect(() => renderLlmSpec(planted)).toThrow(/holds a "```" inside the fence opened on line/);
    // In prose, outside any fence, and a fence left open.
    expect(() => assertNoStrayFence("x\nsee ```arch here\n")).toThrow(/outside any fence/);
    expect(() => assertNoStrayFence("```text\na\n")).toThrow(/never closes/);
    expect(() => assertNoStrayFence("```text\na\n```\n")).not.toThrow();
  });
});
