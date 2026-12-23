#!/usr/bin/env node
// PermissionRequest hook: a cloud session has nobody beside it, so a permission prompt there waits for
// hours (2026-12-23: five, on `rm -f /cq.log`). It answers "no" at once and says what to do instead.
// It never approves anything, and it is silent outside the cloud (`CLAUDE_CODE_REMOTE`), where the
// prompt appears as before. A question or a plan gets its own answer: nobody will click that either.
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const MESSAGE =
  "Refused by .claude/hooks/cloud-no-prompt.mjs: this call needs a person's approval and nobody is watching " +
  "this cloud session. It was not run. Do not send it again and do not work around it. If it is clean-up, " +
  "leave the file where it is. Keep temporary files under the scratchpad or `mktemp -d`, and write " +
  'paths as `"$' +
  '{DIR:?}/file"`, so that an unset variable stops the command. If the task cannot go on without this ' +
  "call, write a NEED-DECISION comment on the PR and end the turn.";

/** The answer to a question box or a plan box. */
export const NOT_ASKED =
  "Refused by .claude/hooks/cloud-no-prompt.mjs: nobody is watching this cloud session, so no one will answer " +
  "this box. Decide it yourself if the card, the code or a sensible default settles it, and say so in the PR. " +
  "Otherwise write a NEED-DECISION comment on the PR (the options, your advice and why); the coordinator reads " +
  "it. Go on with what does not depend on the answer.";

const BOXES = new Set(["AskUserQuestion", "ExitPlanMode"]);

/** The hook's output for one permission request, or null to let the prompt appear. */
export function answer(input, env = process.env) {
  if (env.CLAUDE_CODE_REMOTE !== "true" || input?.hook_event_name !== "PermissionRequest") return null;
  return {
    hookSpecificOutput: {
      hookEventName: "PermissionRequest",
      decision: { behavior: "deny", message: BOXES.has(input.tool_name) ? NOT_ASKED : MESSAGE },
    },
  };
}

const isEntry = (() => {
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1] ?? "");
  } catch {
    return false;
  }
})();
if (isEntry) {
  let out = null;
  try {
    out = answer(JSON.parse(readFileSync(0, "utf8")));
  } catch {
    // Input it cannot read: the prompt appears as before.
  }
  if (out) process.stdout.write(JSON.stringify(out));
}
