/**
 * The Suggest panel (ADR 0005 — "facts, not an invisible architect").
 *
 * Lint reports faults it deliberately refuses to fix on its own: a room you cannot reach,
 * a bedroom with no window. Adding a door or a window is a *design* choice, so
 * `suggestTopology` never edits the plan — it returns candidate `.arch` statements, each
 * with the reason it is proposed, and a human picks. This panel is that data, plus an
 * Insert button; the same `suggestTopology` the `arch suggest --json` CLI calls.
 */
import { escapeHtml } from "./escape.js";
import type { Suggestion } from "archlang";

/** Lint's words for the faults `suggestTopology` answers. A room with no door at all is `W_ROOM_DISCONNECTED` to lint,
 *  and `W_ROOM_UNREACHABLE` to the search (RM9.1017). */
const ANSWERED = new Set<string | undefined>([
  "W_ROOM_UNREACHABLE",
  "W_ROOM_DISCONNECTED",
  "W_BEDROOM_NO_WINDOW",
  "W_NO_ENTRANCE",
  "W_BATH_VIA_BEDROOM",
]);
/** Whether the Suggest button has anything to answer in a Lint list. */
export const offersSuggest = (lintDiags: readonly { code?: string }[]): boolean =>
  lintDiags.some((d) => ANSWERED.has(d.code));

type Results = { suggestions: Suggestion[]; incomplete: boolean };

/** Keep the exact source that produced the buttons. Refresh a stale panel
 * without applying an edit, even if a new plan reuses the same names. A search that could not
 * run answers nothing and leaves the panel as it was. */
export function suggestionActions(
  search: (source: string) => Promise<Results | undefined>,
  show: (results: Results) => void,
  load: (source: string) => void,
) {
  let displayed: { source: string; results: Results } | undefined;
  const refresh = async (source: string) => {
    const results = await search(source);
    if (!results) return;
    displayed = { source, results };
    show(results);
    return results;
  };
  /** True once inserted, false when the panel was stale and has been drawn again. */
  const insert = async (source: string, stmt: string, level?: number) => {
    const hint =
      displayed?.source === source
        ? displayed.results.suggestions.find(
            (s) => s.level === level && s.candidates.some((c) => c.insertText === stmt),
          )
        : undefined;
    const close = hint?.insertAt ?? (level === undefined ? source.lastIndexOf("}") : -1);
    if (!hint || close < 0 || source[close] !== "}") {
      return (await refresh(source)) ? false : undefined;
    }
    const eol = source.includes("\r\n") ? "\r\n" : "\n";
    const next = source.slice(0, close) + eol + stmt + eol + source.slice(close);
    load(next);
    await refresh(next);
    return true;
  };
  return { refresh, insert };
}

export function renderSuggest(el: HTMLElement, { suggestions, incomplete }: Results): void {
  el.hidden = false;
  const notice = incomplete
    ? `<p class="repair-note">Search incomplete. A work limit was reached, so openings not listed may still exist.</p>`
    : "";
  if (suggestions.length === 0) {
    el.innerHTML = notice || `<p class="repair-none">No suitable opening was found.</p>`;
    return;
  }

  el.innerHTML =
    notice +
    `<div class="repair-head"><strong>Suggestions — ${suggestions.length} fault${suggestions.length === 1 ? "" : "s"}</strong>` +
    `<span class="repair-note">advisory: pick one, nothing is applied for you</span></div>` +
    suggestions
      .map(
        (s) =>
          `<div class="sug-group">` +
          `<p class="sug-problem"><code>${escapeHtml(s.code)}</code> ${escapeHtml(s.problem)}</p>` +
          `<ul class="repair-list">` +
          s.candidates
            .map(
              (c) =>
                `<li class="sug-cand">` +
                `<code class="sug-stmt">${escapeHtml(c.insertText)}</code>` +
                `<span class="sug-why">${escapeHtml(c.rationale)}</span>` +
                (c.warnings ?? [])
                  .map((w) => {
                    const where = w.level !== undefined ? ` (level ${w.level})` : "";
                    return `<span class="sug-why">Adds <code>${escapeHtml(w.code)}</code>${where}: ${escapeHtml(w.message)}</span>`;
                  })
                  .join("") +
                (c.standingWarnings ?? [])
                  .map((w) => {
                    const where = w.level !== undefined ? ` (level ${w.level})` : "";
                    return `<span class="sug-why">Standing <code>${escapeHtml(w.code)}</code>${where} now reads: ${escapeHtml(w.message)}</span>`;
                  })
                  .join("") +
                `<button class="sug-insert" type="button" data-stmt="${escapeHtml(c.insertText)}"${s.level !== undefined ? ` data-level="${s.level}"` : ""}>Insert</button>` +
                `</li>`,
            )
            .join("") +
          `</ul></div>`,
      )
      .join("");
}
