// The hook that answers a permission prompt in a cloud session with "no" (.claude/hooks/cloud-no-prompt.mjs).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = join(dirname(fileURLToPath(import.meta.url)), "..");
const hook = join(here, ".claude", "hooks", "cloud-no-prompt.mjs");
const request = {
  hook_event_name: "PermissionRequest",
  tool_name: "Bash",
  tool_input: { command: "rm -f /cq.log" },
};
const run = (input: string, remote?: string): string => {
  const env = { ...process.env };
  delete env.CLAUDE_CODE_REMOTE;
  if (remote !== undefined) env.CLAUDE_CODE_REMOTE = remote;
  return execFileSync(process.execPath, [hook], { input, env, encoding: "utf8" });
};

describe("cloud-no-prompt hook", () => {
  it("denies the prompt in a cloud session and says what to do instead", () => {
    const { hookSpecificOutput: out } = JSON.parse(run(JSON.stringify(request), "true"));
    expect(out.hookEventName).toBe("PermissionRequest");
    expect(out.decision.behavior).toBe("deny");
    expect(out.decision.message).toContain("NEED-DECISION");
  });

  it("answers a question or a plan box with where to write it instead", () => {
    for (const tool_name of ["AskUserQuestion", "ExitPlanMode"]) {
      const { hookSpecificOutput: out } = JSON.parse(run(JSON.stringify({ ...request, tool_name }), "true"));
      expect(out.decision.behavior).toBe("deny");
      expect(out.decision.message).toContain("NEED-DECISION");
      expect(out.decision.message).not.toContain("clean-up");
    }
  });

  it("says nothing on a person's machine, for another event, or for input it cannot read", () => {
    expect(run(JSON.stringify(request))).toBe("");
    expect(run(JSON.stringify(request), "false")).toBe("");
    expect(run(JSON.stringify({ ...request, hook_event_name: "PreToolUse" }), "true")).toBe("");
    expect(run("not json", "true")).toBe("");
  });

  it("settings.json runs it for every tool that can prompt", () => {
    const { hooks } = JSON.parse(readFileSync(join(here, ".claude", "settings.json"), "utf8"));
    expect(hooks.PermissionRequest).toHaveLength(1);
    const [entry] = hooks.PermissionRequest;
    expect(entry.hooks).toEqual([
      {
        type: "command",
        command: "node",
        // Not a shell line: PowerShell reads `$CLAUDE_PROJECT_DIR` as nothing.
        args: [`\${CLAUDE_PROJECT_DIR}/.claude/hooks/cloud-no-prompt.mjs`],
        onFailure: "continue",
      },
    ]);
    // Claude Code tests a matcher with these characters as an unanchored regular expression.
    for (const t of [
      ...["Bash", "PowerShell", "Edit", "Write", "MultiEdit", "NotebookEdit", "WebFetch", "WebSearch", "Read"],
      ...["mcp__github__add_repo", "AskUserQuestion", "ExitPlanMode"],
    ])
      expect(new RegExp(entry.matcher).test(t), t).toBe(true);
  });
});
