/**
 * The Lint section of the Checks tab — architectural soundness warnings (habitability rules) for
 * the current plan, under the chosen advisory profile. The repair-button
 * visibility (keyed off the same diagnostics) is wired in actions.ts.
 *
 * Some lint rules carry a machine-applicable fix of their own (e.g. `W_ALIAS_MATCH`
 * → add the `uses` the label only implied). Those get the same "Apply fix" button the
 * compile diagnostics get, driven by the same `applicableFix`/`applyFixes` the `arch fix`
 * CLI uses — a lint warning with a real fix should not be read-only just because it
 * happens to render in a different panel.
 */
import { escapeHtml } from "./escape.js";
import { proseHtml, prosePlain } from "./prose.js";
import { type Diagnostic, displayExpectationReason } from "archlang";
import { applicableFix } from "./diagnostics-panel.js";

/**
 * Renders the rows and returns them in display order — `data-i` indexes into this.
 *
 * `level`/`total` are the storey-switcher's narrowing: `lintDiags` is then only the rows
 * raised on the storey being previewed, out of `total` for the whole building. The panel
 * SAYS so, because a filtered panel that went quiet and a sound building look identical
 * otherwise — and the building's verdict never moved, only this view of it.
 */
export function renderLint(
  el: HTMLElement,
  lintDiags: Diagnostic[],
  ok: boolean,
  level: number | null = null,
  total: number = lintDiags.length,
): Diagnostic[] {
  if (!ok) {
    el.innerHTML = `<p class="empty">Fix the errors to run the soundness check.</p>`;
    return [];
  }
  // The narrowing marker — only for a storey-narrowed read, so a single-storey plan's
  // panel is byte-for-byte what it always was.
  const hidden = total - lintDiags.length;
  const note =
    level === null
      ? ""
      : `<p class="lint-narrowed">Showing level ${level}${
          hidden > 0 ? ` — ${hidden} more warning${hidden === 1 ? "" : "s"} on the other storeys` : ""
        }.</p>`;
  if (lintDiags.length === 0) {
    // The clean verdict is a claim about the BUILDING — every room reachable, every
    // bedroom windowed, an entrance somewhere — and it may only be made from the whole
    // diagnostic set. With storeys hidden it would be a whole-building claim drawn from
    // partial data, which is the exact failure this workstream exists to prevent, so the
    // panel reports the storey and says nothing about the rest.
    el.innerHTML =
      hidden > 0
        ? `${note}<p class="empty">Nothing to report on this storey. The other storeys are not covered by this view — switch to one to read it.</p>`
        : `${note}<p class="ok">✓ No soundness warnings — every room is reachable, bedrooms have windows, the building has an entrance.</p>`;
    return [];
  }
  el.innerHTML =
    note +
    lintDiags
      .map((d, i) => {
        // Multiple fixes on one diagnostic are mutually-exclusive ALTERNATIVES — offer the
        // best-ranked one, which is the one `arch fix` would take, and only when it would apply it.
        const best = applicableFix(d);
        const apply = best
          ? `<button class="diag-apply" type="button" data-i="${i}" title="${escapeHtml(prosePlain(best.title))}">Apply fix</button>`
          : "";
        const hint = d.hints?.length ? `<span class="hint">${proseHtml(d.hints[0]!)}</span>` : "";
        const reason = displayExpectationReason(d.expectation?.reason);
        const expected = d.expectation ? `<strong>Expected</strong>${reason ? ` (${escapeHtml(reason)})` : ""} — ` : "";
        return `<div class="lintrow" data-i="${i}"><code>${d.code}</code> ${expected}${proseHtml(d.message)}${hint}${apply}</div>`;
      })
      .join("");
  return lintDiags;
}
