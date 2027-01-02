/**
 * What `edit` says of each refusal, and what to do next (RM9.1067). The CLI has its own sentences, in its own flags
 * (`src/cli/commands-edit.ts`).
 */
// Types only, so the server still loads on a core without `edit`.
import type { EditResult } from "@chanmeng666/archlang";

type Refusal = Extract<EditResult, { ok: false }>;
type Said = Partial<Pick<Refusal, "parameter" | "word" | "wall" | "side" | "line">>;

const TEXT_EDIT = "Edit the text and compare the two plans with `impact`.";

export const EDIT_REFUSALS: Record<Refusal["reason"], string | ((r: Said) => string)> = {
  "changed-draft":
    "`source` is not the text that `expected_hash` names. Read the plan again, and pass the `source_hash` a tool returns for it.",
  "invalid-text": "An argument holds half of a surrogate pair, which is no character. Send the text again, whole.",
  "unsupported-field":
    "`set` takes `size.w=` and the new width, such as `size.w=3200`. No other field can be changed here. " + TEXT_EDIT,
  "room-id": "No single room is written with this `id=`. Write a unique `id=` on the room, then call again.",
  "not-root":
    "The room is written inside a component, a loop, a branch or a zone, and only one directly in the plan can be changed. " +
    TEXT_EDIT,
  imports:
    "A plan with an `import` cannot be changed here, since no imported file is read. Write its definitions in `source`.",
  levels:
    "A plan with `level` blocks cannot be changed here: locks are checked on the lowest storey only. " + TEXT_EDIT,
  "unsupported-shape": "Only a rectangle with its own `at` and `size` can be edited. " + TEXT_EDIT,
  "duplicate-clause": "A clause is written twice on the room. Remove one, then call again.",
  parameter: (r) =>
    `The width reads the name \`${r.parameter ?? ""}\`. Pass it as \`via\` if everything that reads it may move.`,
  "via-mismatch": (r) =>
    r.parameter
      ? `The width does not read the name given as \`via\`, but \`${r.parameter}\`. Pass that one if everything that reads it may move.`
      : "The width does not read the name given as `via`. Read the room's `size` again.",
  "ambiguous-parameter":
    "The name is also assigned or shadowed elsewhere, so what reads it is not certain. Give each `let` its own name, then call again.",
  "diagnostic-limit":
    "The plan has more warnings than the compiler lists, so a read of the name could be hidden. Resolve some of them first.",
  "unreported-read": `The name also decides something the comparison has no row for. ${TEXT_EDIT}`,
  "unread-word": (r) =>
    `\`${r.word ?? ""}\` is also written where nothing proves that it does not read the name. Rename the \`let\`, then call again.`,
  expression: `The width, or the \`let\` it reads, is not one plain whole number written before it is used, so there is no single number to replace. ${TEXT_EDIT}`,
  "unexpected-via": "The width is written as a number. Leave out `via`.",
  "changed-number": "`old` is not the number written now. Read the plan again, and pass the width it writes.",
  "invalid-literal":
    "Widths are whole millimetres above zero, in digits only. Write 3.2 m as `size.w=3200`, and `old` the same way.",
  "out-of-range": "The width is outside the range the model can hold. Give a smaller one.",
  unchanged: "The new width is the one already written. Nothing needs changing.",
  "grid-snapped":
    "A width is off the plan's `grid`, so the room would not be as wide as written. Give a multiple of the grid.",
  "compile-error": (r) =>
    r.side === "candidate"
      ? "The edited plan does not compile, as `diagnostics` says. Choose another width."
      : "The plan does not compile. Resolve the errors in `diagnostics` first.",
  "empty-lock": "`lock` names no id. Name one, or leave it out.",
  "invalid-lock": "`lock` takes ids written in the plan with `id=`. Correct the list, then call again.",
  "comparison-failed": `The plan before and after could not be compared. ${TEXT_EDIT}`,
  "lock-changed":
    "A locked element would change: `locks.changed` names it. Choose another width, or ask before you leave out the lock.",
  "lock-unchecked":
    "A locked id could not be checked: `locks.unchecked` names it. Correct the id, or ask before you leave out the lock.",
  "unreported-wall": (r) =>
    `The wall "${r.wall ?? ""}" would change in a way the comparison does not report. Choose another width.`,
  "step-limit": `The plan is too large for this check. ${TEXT_EDIT}`,
};

/** The sentence for a refusal. A newer core may refuse for a reason this server does not know: its own
 *  sentence stands then, when it has one. */
export function editRefusal(reason: string | undefined, r: object): string {
  const said =
    reason !== undefined && Object.hasOwn(EDIT_REFUSALS, reason)
      ? EDIT_REFUSALS[reason as Refusal["reason"]]
      : undefined;
  const own = (r as { error?: unknown }).error;
  if (said === undefined && typeof own === "string" && own) return own;
  if (said === undefined) return `The change was refused (\`${reason ?? "unknown"}\`). ${TEXT_EDIT}`;
  return typeof said === "string" ? said : said(r as Said);
}
