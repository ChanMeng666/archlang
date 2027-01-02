/**
 * Render the compiler diagnostics into the `#errors` panel as clickable rows, written for a person
 * first (card RM9.232): each row opens on the compiler's own message in plain type, then its
 * buttons, "Undo my last change" on the first error when a source without errors came before it in
 * this session (edit-mode.ts keeps it) and "Apply fix" on a row with a machine-applicable fix. The
 * parts written for a tool, the code, the line:col, the catalogued remedy (`fix`) and the fuller
 * error-catalog context (cause / example, what `arch explain <CODE>` gives an agent), wait behind
 * the row's closed "Details". Clicking a row jumps the editor caret to the diagnostic's source span
 * and opens its Details; its message is a button that does the same from the keyboard, and so is the
 * line:col in Details (card RM9.522). Errors first, then warnings; the panel hides when the plan is clean. The
 * click wiring lives in edit-mode.ts (it needs the editor's jump-to-source).
 *
 * An error with no fix this page can apply says its next step in words, in the open row. Around the
 * rows of a plan with errors, recovery.ts says which text the drawing is of and how to report it
 * (card RM9.212); `renderFailure` is the drawer for a compile that ended with no diagnostics at all.
 *
 * Only this rendering is the person's: the diagnostics, their JSON, `describe()`, `lint()` and the
 * LLM prompt (llm-prompt-text.ts) are what they were.
 */
import { escapeHtml } from "./escape.js";
import { proseHtml, prosePlain } from "./prose.js";
import { diagnosticFix, offsetToLineCol, rankFixes, type Diagnostic, type FixSuggestion, type World } from "archlang";
import { onFittedSheet } from "./keep-measures-core.js";
import { type Drawn, drawnNoteHtml, recoveryHtml } from "./recovery.js";
// The catalogue from its own built file, not from `archlang`: so it loads with this panel (edit
// mode), not with every first compile (card RM0.7; vite.config.js says why).
import { ERROR_CATALOG } from "archlang/error-catalog";

/** What the panel offers besides the diagnostics themselves. */
export interface DiagnosticsOptions {
  /**
   * There is a source that compiled without errors earlier in this session, so the first error
   * row offers "Undo my last change" (it puts that source back). Without one, no such button.
   */
  undo?: boolean;
  /** The rows (their {@link rowKeys}) whose Details the reader has open: they are drawn open. */
  open?: ReadonlySet<string>;
  /** Which text the drawing on screen is of (recovery.ts `drawnState`): said above an error. */
  drawn?: Drawn | null;
}

/** The label of the one button that puts back the last source without errors. */
export const UNDO_LABEL = "Undo my last change";

const undoButton = `<button class="diag-undo" type="button">${UNDO_LABEL}</button>`;

/**
 * Offer only the top-ranked machine edit in this file. On a press the editor also
 * supplies the worker's sheet verdict and the library the drawing used.
 */
export function applicableFix(
  d: Diagnostic | undefined,
  fittedSheet = false,
  library?: World,
): FixSuggestion | undefined {
  const best = d?.fixes?.length ? rankFixes(d.fixes)[0] : undefined;
  if (best?.applicability !== "machine-applicable" || best.file !== undefined) return;
  return fittedSheet ? onFittedSheet(best, library) : best;
}

/** What to do about an error with no fix to apply: the diagnostic's own words, else where to read on. */
function nextStep(d: Diagnostic): string {
  const own = (d as { fix?: string }).fix ?? d.hints?.[0] ?? (d.fixes?.length ? rankFixes(d.fixes)[0]!.title : "");
  if (own) return own;
  if (d.code) return "Open Details for what causes this and what to do.";
  return d.span ? "Click the message to go to that place in the source." : "";
}

/** The rows the panel shows, in display order: errors first, then warnings. */
export function diagnosticRows(diagnostics: Diagnostic[]): Diagnostic[] {
  return diagnostics
    .filter((d) => d.severity === "error" || d.severity === "warning")
    .sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "error" ? -1 : 1));
}

/**
 * A name for each row that outlives a re-render: its code, message and hints (a message can leave
 * out which piece it is about), and which one of its like it is. Not its place in the text, which moves as the reader types above it.
 */
export function rowKeys(rows: Diagnostic[]): string[] {
  const seen = new Map<string, number>();
  return rows.map((d) => {
    const what = JSON.stringify([d.severity, d.code ?? "", d.message, d.hints ?? []]);
    const nth = seen.get(what) ?? 0;
    seen.set(what, nth + 1);
    return `${what}#${nth}`;
  });
}

/** The panel's markup for `rows` (from {@link diagnosticRows}): `data-i` on a row indexes into them. */
export function diagnosticsHtml(rows: Diagnostic[], source: string, opts: DiagnosticsOptions = {}): string {
  const keys = opts.open?.size ? rowKeys(rows) : [];
  return rows
    .map((d, i) => {
      const open = opts.open?.has(keys[i] ?? "") ?? false;
      const offset = d.span ? d.span.start : null;
      const loc = offset != null ? offsetToLineCol(source, offset) : null;
      const locText = loc ? `${loc.line}:${loc.col}` : "";
      const cat = d.code ? (ERROR_CATALOG[d.code] ?? null) : null;
      // Prefer the diagnostic's own fix, else the catalog's (or, for one that names a `cause`, the
      // root-first fix, RM9.4): the remedy's words, in Details.
      const fix = (d as { fix?: string }).fix ?? diagnosticFix(d, () => cat?.fix) ?? d.hints?.[0] ?? "";
      // A machine-applicable fix (ADR 0011) can be applied for real, not just read.
      // The button and CLI rank alternatives alike. Offer just the first.
      const best = applicableFix(d);
      const applyBtn = best
        ? `<button class="diag-apply" type="button" data-i="${i}" title="${escapeHtml(prosePlain(best.title))}">Apply fix</button>`
        : "";
      // The first row is the first error when there is one (errors sort first).
      const undoBtn = opts.undo && i === 0 && d.severity === "error" ? undoButton : "";
      const next =
        !best && d.severity === "error"
          ? `<p class="diag-next"><b>No automatic fix.</b> ${proseHtml(nextStep(d))}</p>`
          : "";
      const actions = undoBtn || applyBtn ? `<div class="diag-actions">${undoBtn}${applyBtn}</div>` : "";
      const details =
        `<details class="diag-more"${open ? " open" : ""}><summary>Details</summary>` +
        `<div class="diag-meta"><code>${escapeHtml(d.code ?? d.severity)}</code>` +
        (locText
          ? `<button class="diag-loc" type="button" aria-label="Go to ${locText} in the source">${locText}</button>`
          : "") +
        `</div>` +
        (fix ? `<div class="diag-fix"><b>Fix</b> ${proseHtml(fix)}</div>` : "") +
        (cat?.cause || cat?.example
          ? `<div class="diag-detail">` +
            (cat.cause ? `<p><b>Cause</b> ${proseHtml(cat.cause)}</p>` : "") +
            (cat.example ? `<pre>${escapeHtml(cat.example)}</pre>` : "") +
            `</div>`
          : "") +
        `</details>`;
      return (
        `<div class="diagrow diag-${d.severity}${open ? " open" : ""}" data-i="${i}"${offset != null ? ` data-offset="${offset}"` : ""}>` +
        `<div class="diag-head"><button class="diag-msg" type="button" aria-expanded="${open}">${proseHtml(d.message)}</button></div>` +
        `${next}${actions}${details}</div>`
      );
    })
    .join("");
}

/** The rows each panel shows now, to read back which of them are open. */
const shownRows = new WeakMap<HTMLElement, Diagnostic[]>();

/**
 * Render the panel and return the rows in display order — `data-i` on each row indexes
 * into the returned array, so the caller can resolve a click back to its diagnostic
 * (and its `fixes`) without re-deriving the sort.
 *
 * A row the reader opened stays open while its finding is still there: a compile that ends late (the
 * first render, a lint profile, a storey) must not close it under the reader's finger (card RM9.268).
 */
export function renderDiagnostics(
  el: HTMLElement,
  diagnostics: Diagnostic[],
  source: string,
  opts: DiagnosticsOptions = {},
): Diagnostic[] {
  const rows = diagnosticRows(diagnostics);
  const before = rowKeys(shownRows.get(el) ?? []);
  const open = new Set<string>();
  for (const more of el.querySelectorAll(".diag-more[open]")) {
    const key = before[Number(more.closest<HTMLElement>(".diagrow")?.dataset.i)];
    if (key !== undefined) open.add(key);
  }
  shownRows.set(el, rows);
  if (rows.length === 0) {
    el.classList.remove("show");
    el.innerHTML = "";
    return rows;
  }
  el.classList.add("show");
  const errors = rows.filter((d) => d.severity === "error");
  // Around the rows only while the text does not draw: with warnings alone the drawing is its own.
  el.innerHTML =
    (errors.length && opts.drawn ? drawnNoteHtml(opts.drawn) : "") +
    diagnosticsHtml(rows, source, { ...opts, open }) +
    (errors.length
      ? recoveryHtml(
          errors.map((d) => d.code),
          opts.undo ?? false,
        )
      : "");
  return rows;
}

/** The drawer's controls that are about the plan, not a row: at most one of each. */
const PLAN_CONTROLS = [".diag-undo", ".diag-copy", ".diag-report", ".contrib-open"];

/** A row's own controls: at most one of each in a row. */
const ROW_CONTROLS = [".diag-msg", "summary", ".diag-loc", ".diag-apply"];

/**
 * Redraw a list of rows (`el`'s, which show `before`) and keep the keyboard's place in it: the focus
 * goes to the control that took the place of the one that had it, and a row's own control only to the
 * row of the same finding, never to another's fix. `paint` returns the rows now shown. `lost`: the
 * focus was in the list and has no place there any more, so the caller must give it one.
 */
export function keepFocus(
  el: HTMLElement,
  before: Diagnostic[],
  paint: () => Diagnostic[],
): { rows: Diagnostic[]; lost: boolean } {
  const had = el.ownerDocument.activeElement;
  if (!had || !el.contains(had)) return { rows: paint(), lost: false };
  const plan = PLAN_CONTROLS.find((c) => had.matches(c));
  const key = rowKeys(before)[Number(had.closest<HTMLElement>("[data-i]")?.dataset.i)];
  const own = ROW_CONTROLS.find((c) => had.matches(c)) ?? ".diag-apply";
  const rows = paint();
  const at = key === undefined ? -1 : rowKeys(rows).indexOf(key);
  const now = plan
    ? el.querySelector<HTMLElement>(plan)
    : el.querySelector<HTMLElement>(`:is(.diagrow, .lintrow)[data-i="${at}"] ${own}`);
  now?.focus({ preventScroll: true });
  return { rows, lost: !now };
}

/**
 * The drawer for a compile that ended without a result (it threw), so with no diagnostics: the rows of
 * an earlier text go, and the ways back that need no code take their place.
 */
export function renderFailure(el: HTMLElement, opts: Pick<DiagnosticsOptions, "undo" | "drawn"> = {}): void {
  shownRows.set(el, []);
  el.classList.add("show");
  el.innerHTML =
    (opts.drawn ? drawnNoteHtml(opts.drawn) : "") +
    `<p class="diag-next"><b>The compiler stopped on this text</b> and gave no reason.</p>` +
    (opts.undo ? `<div class="diag-actions">${undoButton}</div>` : "") +
    recoveryHtml([], opts.undo ?? false);
}
