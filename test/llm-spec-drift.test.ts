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
import { assertNoStrayFence, renderLlmSpec, SPEC_CLI_ROWS, SPEC_EXAMPLES } from "../scripts/gen-llm-spec.js";
import { FURNITURE_ANCHORS } from "../src/ast.js";
import { KEYWORDS } from "../src/grammar/tokens.js";
import { buildManifest } from "../src/manifest.js";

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
    //   - Keep a working margin. The spec embeds `examples/parametric.arch` VERBATIM, so a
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
    // the duplicate `suggest` row, freeing room for RM9.68.
    // The second trim (29,834 → 29,197) kept CLI summaries for the authoring loop plus `watch` and
    // `import` only: every other command is named on one line, its summary served on demand by
    // `context --section cli` and `archlang://capabilities` (pinned below), freeing room for BW15.
    //
    // The cap is asserted on the in-memory render, in UTF-16 code units, so neither a CRLF
    // checkout nor multi-byte characters count against it. Headroom came from trimming
    // duplication, not from raising the cap: the
    // `## Keyword reference` enum bullet now lists only the value words no code span or fence
    // shows (derived), the CLI/settings blocks lost their alignment padding, and a few
    // sentences that restated another line were folded into it.
    expect(spec.length).toBeLessThan(30_000);
  });

  it("gives no shell or npx direction: both MCP servers serve it as archlang://spec (HX.5)", () => {
    // Anthropic's MCP Directory review: the hosted server's text describes the tools and the
    // authoring loop and never tells the assistant to run npx or the CLI from a shell. The
    // instructions and `read_me` carry their own guards; this one covers the spec resource.
    const spec = renderLlmSpec(exampleSources());
    expect(spec).not.toMatch(/\bnpx\b/);
    expect(spec).not.toMatch(/\bin a shell\b/i);
    expect(spec).not.toMatch(/\brun `(?:npm|npx|arch|archlang)\b/i);
    expect(spec).not.toMatch(/^```(?:bash|sh|shell)$/m);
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
        expect(loop).toContain("`suggest` (`arch suggest --json`, or the MCP tool)");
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
    // Inside a fenced body: the embedded example gains a comment quoting a fence.
    const planted = { ...sources, "parametric.arch": `# render every \`\`\`arch block\n${sources["parametric.arch"]}` };
    expect(() => renderLlmSpec(planted)).toThrow(/holds a "```" inside the fence opened on line/);
    // In prose, outside any fence, and a fence left open.
    expect(() => assertNoStrayFence("x\nsee ```arch here\n")).toThrow(/outside any fence/);
    expect(() => assertNoStrayFence("```text\na\n")).toThrow(/never closes/);
    expect(() => assertNoStrayFence("```text\na\n```\n")).not.toThrow();
  });

  it("reserves at least 150 UTF-16 units for RM9.68", () => {
    const spec = renderLlmSpec(exampleSources());
    // RM9.68 (`floor boards`, #1323, RM-D180) owns this reserve. Only RM9.68 may lift
    // this tighter bound. The strict 30,000-unit cap above still applies.
    expect(spec.length).toBeLessThanOrEqual(30_000 - 1 - 150);
  });
});
