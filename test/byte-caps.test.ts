/** `check:quick`'s size caps (scripts/byte-caps.mjs): every capped page is measured when it changes, with what is left. */

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import * as caps from "../scripts/byte-caps.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
type Cap = { what: string; size: number; cap: number; unit: string; left: number };
const files = execFileSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean);

const dir = mkdtempSync(join(tmpdir(), "byte-caps-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const put = (f: string, text: string) => {
  mkdirSync(dirname(join(dir, f)), { recursive: true });
  writeFileSync(join(dir, f), text);
};

describe("scripts/byte-caps.mjs", () => {
  it("measures every page a cap holds, and this tree is within them all", () => {
    const all: Cap[] = caps.capsOf(ROOT, files);
    const names = all.map((c) => c.what);
    for (const f of [
      "AGENTS.md + CLAUDE.md",
      ".claude/rules together",
      ".claude/rules/sites.md",
      ".claude/commands/release-check.md",
      "docs/agents/commands.md",
      "docs/agents/gotchas.md",
      "docs/agents/orchestration.md",
      "docs/plans/product-roadmap/handoff.md",
      "spec.llm.md",
      ...Object.keys(caps.ENTRY_BASELINE),
    ])
      expect(names).toContain(f);
    expect(all.filter((c) => c.left < 0)).toEqual([]);
    expect(all.map((c) => c.left)).toEqual(all.map((c) => c.left).sort((a, b) => a - b));
  });

  it("measures nothing for a change to other files, and a deleted page is not read", () => {
    expect(caps.capsOf(ROOT, ["src/index.ts", "docs/agents/cloud.md", ".claude/rules/gone.md"])).toEqual([]);
  });

  it("says how many bytes are left or over; a CRLF checkout measures the same", () => {
    const page = "docs/agents/commands.md";
    put(page, "x".repeat(19_990) + "\r\n".repeat(5));
    expect(caps.capsOf(dir, [page]).map(caps.capLine)).toEqual([`${page}: 19,995 of 20,000 bytes, 5 left`]);
    put(page, `${"x".repeat(19_998)}é\n`);
    expect(caps.capsOf(dir, [page]).map(caps.capLine)).toEqual([`${page}: 20,001 of 20,000 bytes, 1 OVER`]);
  });

  it("counts the root pair against the figure AGENTS.md states", () => {
    put("AGENTS.md", "Together ≤ 100 bytes (`wc -c`)\n");
    put("CLAUDE.md", "@AGENTS.md\n");
    expect(caps.capsOf(dir, ["CLAUDE.md"])).toEqual([
      { what: "AGENTS.md + CLAUDE.md", size: 44, cap: 100, unit: "bytes", left: 56 },
    ]);
    put("AGENTS.md", "no figure\n");
    expect(caps.capsOf(dir, ["AGENTS.md"])).toEqual([]);
  });

  it("check:quick measures them before its plan and records the cap refusal in that block", () => {
    const gate = readFileSync(join(ROOT, "scripts/check-quick.mjs"), "utf8");
    const at = gate.indexOf("capsOf(ROOT, changed)");
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(gate.indexOf("const steps = []"));
    // The exit and the two diagnostics together are exercised by the gate-select repo fixture.
    const start = gate.indexOf("if (!LIST && caps.some((c) => c.left < 0)) {", at);
    expect(start).toBeGreaterThan(at);
    const end = gate.indexOf("\n}", start);
    expect(end).toBeGreaterThan(start);
    expect(gate.slice(start, end)).toContain("problems.push(");
  });
});
