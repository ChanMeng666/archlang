/**
 * The size caps of the text agents load, in one place: the tests that enforce them read the numbers here, and
 * `check:quick` measures the changed files against them before anything runs, and prints what is left (card
 * RM9.515). CI used to be the first to say a page was a few bytes over, after minutes of tests.
 *
 * Raising a number is the owner's, like any budget or baseline (`docs/agents/iron-laws.md`). Bytes are UTF-8;
 * line ends count as LF, except where a test counts them as `wc -c` does (`raw`). Zero dependencies.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** One agent instruction file (test/agent-text-hygiene.test.ts). */
export const FILE_CAP = 20_000;
export const HANDOFF = "docs/plans/product-roadmap/handoff.md";
export const HANDOFF_CAP = 12_288;
/** The instruction files under `docs/agents/` that `FILE_CAP` holds, beside every page of `.claude`. */
export const CAPPED_AGENT_DOCS = ["docs/agents/commands.md", "docs/agents/gotchas.md", "docs/agents/orchestration.md"];
/** One path rule, and all of them (test/instruction-budget.test.ts). */
export const RULE_FILE_CAP = 5_000;
export const RULES_TOTAL_CAP = 50_000;
/** `spec.llm.md`, in characters, exclusive (test/llm-spec-drift.test.ts, which says what the cap is for). */
export const SPEC_CAP_CHARS = 30_000;

/**
 * The agent entry files and their measured size (test/agent-entry-bytes.test.ts): a ratchet. Lower a number when a
 * PR shrinks its file.
 */
export const ENTRY_BASELINE = {
  "skills/archlang/SKILL.md": 37268,
  "skills/archlang-brief-to-plan/SKILL.md": 8193,
  "skills/archlang-edit-plan/SKILL.md": 10919,
  "skills/archlang-export/SKILL.md": 5503,
  "skills/archlang-review-plan/SKILL.md": 4400,
  "plugins/archlang-cursor/rules/archlang.mdc": 4160,
  "integrations/copilot/copilot-instructions.md": 4029,
  "integrations/copilot/archlang.instructions.md": 4058,
};

/** The figure `AGENTS.md` states for itself and `CLAUDE.md` together, or null when it no longer states one. */
export function statedBudget(agents) {
  const m = /Together ≤ ([\d,]+) bytes \(`wc -c`\)/.exec(agents);
  return m === null ? null : Number(m[1].replace(/,/g, ""));
}

export const isAgentText = (f) =>
  /^[.]claude\/(?:rules|commands|agents)\/.+\.md$/.test(f) || CAPPED_AGENT_DOCS.includes(f);

const isRule = (f) => /^\.claude\/rules\/[^/]+\.md$/.test(f);

/**
 * The caps the `changed` paths touch, on the tree at `ROOT`: `[{ what, size, cap, unit, left }]`, the tightest
 * first (`left` is negative when it is over). A cap over several files is measured when one of them changed.
 */
export function capsOf(ROOT, changed) {
  const text = (f) => readFileSync(join(ROOT, f), "utf8").replace(/\r\n/g, "\n");
  const bytes = (f) => Buffer.byteLength(text(f), "utf8");
  const raw = (f) => (existsSync(join(ROOT, f)) ? readFileSync(join(ROOT, f)).length : 0);
  const out = [];
  const add = (what, size, cap, unit = "bytes") => out.push({ what, size, cap, unit, left: cap - size });
  const here = changed.filter((f) => existsSync(join(ROOT, f)));
  if (here.some((f) => f === "AGENTS.md" || f === "CLAUDE.md")) {
    const cap = statedBudget(text("AGENTS.md"));
    if (cap !== null) add("AGENTS.md + CLAUDE.md", raw("AGENTS.md") + raw("CLAUDE.md"), cap);
  }
  if (here.some(isRule)) {
    const rules = readdirSync(join(ROOT, ".claude", "rules")).filter((n) => n.endsWith(".md"));
    add(
      ".claude/rules together",
      rules.reduce((s, n) => s + raw(`.claude/rules/${n}`), 0),
      RULES_TOTAL_CAP,
    );
  }
  for (const f of here) {
    if (isRule(f)) add(f, raw(f), RULE_FILE_CAP);
    else if (isAgentText(f)) add(f, bytes(f), FILE_CAP);
    else if (f === HANDOFF) add(f, bytes(f), HANDOFF_CAP);
    else if (Object.hasOwn(ENTRY_BASELINE, f)) add(f, bytes(f), ENTRY_BASELINE[f]);
    // Exclusive: the test wants fewer than the cap.
    else if (f === "spec.llm.md") add(f, text(f).length, SPEC_CAP_CHARS - 1, "characters");
  }
  return out.sort((a, b) => a.left - b.left || (a.what < b.what ? -1 : 1));
}

/** One cap as a line. */
export const capLine = ({ what, size, cap, unit, left }) => {
  const n = (v) => v.toLocaleString("en-US");
  return `${what}: ${n(size)} of ${n(cap)} ${unit}, ${left < 0 ? `${n(-left)} OVER` : `${n(left)} left`}`;
};
