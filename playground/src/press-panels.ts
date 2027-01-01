/**
 * What a press of Finish or Repair shows in the Checks tab's Lint section. Loaded beside the core those
 * presses run (press-core.ts, actions.ts `loadActionsCore`), which each already waits for, so a first use loads none of it.
 */
import type { FinishResult, RepairResult } from "archlang";
import { escapeHtml } from "./escape.js";

/** The `finish` notes that ask something of the author: all but a room it has no pieces for. */
export const declined = (result: FinishResult): FinishResult["unresolved"] =>
  result.unresolved.filter((u) => u.scope === undefined);

/** The panel's "Reissue sheet": whether a rerun would change the sheet, and the rerun. */
interface Reissue {
  reissues: () => boolean;
  reissue: () => void;
}

/** Render what `finish` added and what it declined into the Checks tab's Lint section, in the
 *  same change-log form Repair uses. */
export function showFinish(panel: HTMLElement, result: FinishResult, { reissues, reissue }: Reissue): void {
  panel.hidden = false;
  const asked = declined(result);
  // A room finish has no pieces for is information, not a job: it goes in its own list.
  const outsideRows = result.unresolved
    .filter((u) => u.scope !== undefined)
    .map(
      (u) =>
        `<li class="repair-un repair-outside"><code>${escapeHtml(u.room ?? "")}</code> ${escapeHtml(u.reason)}</li>`,
    )
    .join("");
  const outside = outsideRows
    ? `<p class="repair-un-h">Left empty, nothing to do unless they should hold furniture:</p><ul class="repair-list">${outsideRows}</ul>`
    : "";
  if (!result.changed && asked.length === 0) {
    panel.innerHTML = `<p class="repair-none">Nothing to finish — the sheet already has everything finish adds.</p>${outside}`;
    return;
  }
  const canReissue = asked.length > 0 && reissues();
  // The core's reasons name its own option. Here that is a button, where there is one.
  const said = (reason: string): string =>
    reason
      .replace(
        "; rerun with `reissue: true` to let finish choose the sheet",
        canReissue ? "; press Reissue sheet to let finish choose the sheet" : "",
      )
      .replace("(`reissue: true`)", "(Reissue sheet)");
  const changeRows = result.changes
    .map(
      (c) =>
        `<li><code>${escapeHtml(c.text)}</code> <span class="repair-cat">${escapeHtml(c.stage)}` +
        `${c.room ? ` · ${escapeHtml(c.room)}` : ""}${c.kind === "replaced" ? " · replaced" : ""}</span>` +
        `<span class="repair-reason">${escapeHtml(said(c.reason))}</span></li>`,
    )
    .join("");
  const unresolvedRows = asked
    .map((u) => {
      // A whole-plan note (e.g. "the plan does not compile") names no statement or room.
      const what = u.statement ?? u.room;
      const codes = u.codes?.length ? ` (${u.codes.map(escapeHtml).join(", ")})` : "";
      return `<li class="repair-un">${what ? `<code>${escapeHtml(what)}</code> ` : ""}${escapeHtml(said(u.reason))}${codes}</li>`;
    })
    .join("");
  const n = result.changes.length;
  panel.innerHTML =
    `<div class="repair-head"><strong>Finish — ${n} change${n === 1 ? "" : "s"}` +
    `${asked.length ? `, ${asked.length} unresolved` : ""}</strong>` +
    (canReissue
      ? `<button class="repair-apply finish-reissue" type="button" title="Run finish again, allowed to replace paper and scale so the drawing fits">Reissue sheet</button>`
      : "") +
    `</div>` +
    (result.changed ? `<p class="repair-un-h">Applied to the editor; undo with Ctrl+Z (⌘Z on a Mac).</p>` : "") +
    (changeRows ? `<ul class="repair-list">${changeRows}</ul>` : "") +
    (unresolvedRows
      ? `<p class="repair-un-h">Left for you to resolve (finish never guesses):</p><ul class="repair-list">${unresolvedRows}</ul>`
      : "") +
    outside;
  panel.querySelector(".finish-reissue")?.addEventListener("click", reissue);
}

/** Render `repair`'s change log into the Checks tab's Lint section, with an "Apply fixes" action that hands
 *  `apply` the corrected source. */
export function showRepair(repairPanel: HTMLElement, result: RepairResult, apply: (source: string) => void): void {
  if (!result.changed && result.unresolved.length === 0) {
    repairPanel.hidden = false;
    repairPanel.innerHTML = `<p class="repair-none">Nothing to repair — furniture placement is already sound.</p>`;
    return;
  }
  const changeRows = result.changes
    .map(
      (c) =>
        `<li><code>${escapeHtml(c.id)}</code> <span class="repair-cat">${escapeHtml(c.category)}</span>` +
        `<span class="repair-move">(${c.from.x},${c.from.y}) → (${c.to.x},${c.to.y})</span>` +
        `<span class="repair-reason">${escapeHtml(c.reason)}</span></li>`,
    )
    .join("");
  const unresolvedRows = result.unresolved
    .map((u) => `<li class="repair-un"><code>${escapeHtml(u.id)}</code> ${escapeHtml(u.reason)}</li>`)
    .join("");
  repairPanel.hidden = false;
  repairPanel.innerHTML =
    `<div class="repair-head"><strong>Repair — ${result.changes.length} fix${result.changes.length === 1 ? "" : "es"}` +
    `${result.unresolved.length ? `, ${result.unresolved.length} unresolved` : ""}</strong>` +
    (result.changed ? `<button class="repair-apply" type="button">Apply fixes</button>` : "") +
    `</div>` +
    (changeRows ? `<ul class="repair-list">${changeRows}</ul>` : "") +
    (unresolvedRows
      ? `<p class="repair-un-h">Left for you to resolve (repair follows a stated rule and reports what it cannot decide):</p><ul class="repair-list">${unresolvedRows}</ul>`
      : "");
  repairPanel.querySelector(".repair-apply")?.addEventListener("click", () => {
    apply(result.source);
    repairPanel.hidden = true;
  });
}
