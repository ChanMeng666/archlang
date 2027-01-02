/**
 * Edit mode: the CodeMirror editor and the panels that read the source — diagnostics, Describe,
 * Lint (with Repair and Suggest), Intent. Loaded on the first entry into edit mode (the Source
 * button, `&edit` in the hash, or a More (⋯) item that edits), so a visit that only looks at a plan
 * never downloads CodeMirror and never runs `lint()`. main.ts keeps the drawing, the facts and
 * the storey switcher, and calls the two hooks below from its render.
 *
 * Every function body here moved from main.ts unchanged except where a comment says otherwise;
 * the state it reads (`activeLevel`, the current source) comes through the context.
 */
import {
  applyFixes,
  describe,
  LINT_PROFILE_NAMES,
  suggestTopology,
  type Diagnostic,
  type LintOptions,
  type SceneSummary,
} from "archlang";
// `lint` through its door (card 3.19b), whose chunk the compile worker imports by `LINT_URL` for
// the editor's requests: the page fetches it with edit mode, before the editor's first request.
import { lint, LINT_URL } from "./lint-core.js";
// A plan that imports reads the bundled library modules (libs.ts, card SR8.2), as its render did.
import { withPlan, worldFor } from "./lib-world.js";
import { OPENING_FAILED } from "./opening-reader.js";
import { isolateHistory } from "@codemirror/commands";
import { forceLinting } from "@codemirror/lint";
import { EditorView } from "@codemirror/view";
import { createEditor } from "./editor-setup.js";
import { mountSourceMark } from "./source-mark.js";
import { type MarkCtx, marks as markOn } from "./mark-live.js";
import { spanInText, spanRange } from "./mark-span.js";
import type { RoomSource } from "./room-card.js";
import { renderDescribe, renderNoFacts } from "./describe-panel.js";
import { renderLint } from "./lint-panel.js";
import { applicableFix, keepFocus, renderDiagnostics, renderFailure } from "./diagnostics-panel.js";
import { drawnState } from "./recovery.js";
import { offerContribution } from "./contribute.js";
import { countEvent, eventCodes, pageEvents } from "./telemetry.js";
import { firstEdits, setFromOutside } from "./first-edits.js";
import { isNarrow, type MobileViewsHandle } from "./mobile-views.js";
import { briefFromPlan, renderIntent, STARTER_INTENT } from "./intent-panel.js";
import { offersSuggest, renderSuggest, suggestionActions } from "./suggest-panel.js";
import { prosePlain } from "./prose.js";
import { COPY_FAILED, undoable } from "./notice-core.js";
import { restorePoint } from "./restore-point.js";
import { KEYS, readStr, writeStr } from "./storage.js";
import { suggestLintProfile } from "./lint-profile-suggest.js";

export interface EditCtx {
  /** The document the editor opens on (the plan on screen). */
  doc: string;
  /** What `describe()` said of that plan, every storey of it; null while it is not in. */
  facts: SceneSummary | null;
  inspectAt: (offset: number) => void;
  /** Told of every document change (an edit, an undo, a replacement). */
  onDocChanged: (source: string) => void;
  /** Replace the whole document (main.ts's `loadSource`). */
  loadSource: (src: string, refit?: boolean) => void;
  /** Re-render the current source. */
  rerender: () => void;
  flash: (msg: string) => void;
  mobileViews: MobileViewsHandle;
  /** The lint gutter's diagnostics of a document, once its render has compiled it (main.ts). */
  gutterFor: (text: string) => Promise<readonly Diagnostic[]>;
  /** The plan this visit's link (`#z=`/`#src=`) opened, or null: a first-edit event's `share`. */
  sharedSrc: string | null;
  /** The page's showcase fingerprints (`#planData` `builtIns`), to know a bundled plan not loaded. */
  builtIns: Readonly<Record<string, string>> | undefined;
  /** Where the marked statement is outlined (card RM9.64, mark-live.ts), shared with view mode's clicks. */
  marks: MarkCtx;
}

/** A Lint list, and the profile it was made under. */
export interface LintedPlan {
  diagnostics: Diagnostic[];
  profile: string;
}

export interface EditMode {
  /** The editor's whole document. */
  getDoc(): string;
  /**
   * Replace the document as its own undo step (one Ctrl+Z reverts exactly this). `newPlan`: another
   * plan (a gallery pick, a snapshot, the notice's Undo), not a transform of this one (a fix, Format).
   */
  replaceDoc(src: string, newPlan?: boolean): void;
  /** Change the document to `src` by its one changed range, as its own undo step (a knob). */
  setDoc(src: string): void;
  /** The room's position in this editor or why the card cannot jump there. */
  roomSource(shape: Element): RoomSource;
  /** Move the caret to a UTF-16 offset and reveal it (a diagnostic, a room card's Jump to source). */
  jumpToOffset(offset: number): void;
  selectRange(from: number, to: number): void;
  /**
   * Describe (the Facts tab) and Lint (the Checks tab) for `source` (from main.ts's `updateAnalysis`).
   * `linted` is `lint()` of it and the profile its request named, run with the compile (in the worker,
   * card MP6); null when that compile was made before the editor was here, and this runs it. Where the
   * selector names another profile by now, this asks for the render again.
   * `summary` is null when `describe()` did not load for it: Lint still follows, and Describe says so.
   */
  updatePanels(
    source: string,
    ok: boolean,
    summary: SceneSummary | null,
    activeLevel: number | null,
    linted: LintedPlan | null,
    whole?: SceneSummary,
  ): void;
  /**
   * The diagnostics drawer, its count and a live Intent verdict (from main.ts's `render`), and the
   * first-edit event.
   */
  afterCompile(source: string, diagnostics: Diagnostic[], fittedSheet?: boolean): void;
  /** The newest render ended with no result (main.ts's `renderFailed`): the drawer says the ways back. */
  compileFailed(): void;
  /** Where the compile job loads `lint` from for the editor's requests (lint-core.ts, card 3.19b). */
  readonly lintUrl: string;
}

export function mountEditMode(ctx: EditCtx): EditMode {
  const { loadSource, flash, mobileViews } = ctx;
  const describeEl = document.getElementById("describe")!;
  const errorsEl = document.getElementById("errors")!;
  const lintProfileSelect = document.getElementById("lintProfile") as HTMLSelectElement;
  const lintCaptionEl = document.getElementById("lintCaption")!;
  const lintOutput = document.getElementById("lintOutput")!;
  const repairBtn = document.getElementById("repair");
  const repairPanel = document.getElementById("repairPanel");
  const suggestBtn = document.getElementById("suggest");
  const suggestPanel = document.getElementById("suggestPanel");
  const intentSrc = document.getElementById("intentSrc") as HTMLTextAreaElement;
  const intentRunBtn = document.getElementById("intentRun")!;
  const intentOutput = document.getElementById("intentOutput")!;

  // ---- lint-profile selector (advisory rule sets) ----
  // One-line description of what each profile tightens, shown under the selector. The first
  // option, value "", is the default ruleset (no profile), as `lint()` and the CLI run it.
  const LINT_PROFILE_CAPTIONS: Record<string, string> = {
    "": "Default — doors ≥ 700 mm, habitable rooms ≥ 4 m²; home-only checks skip a café, shop or office.",
    "residential-basic": "The default's thresholds, asserting a dwelling: every plan is judged as a home.",
    "accessibility-advisory": "Stricter — doors ≥ 850 mm, rooms ≥ 5 m², 150 mm door-swing clearance.",
  };
  {
    const o = document.createElement("option");
    o.value = "";
    o.textContent = "default";
    lintProfileSelect.appendChild(o);
  }
  for (const name of LINT_PROFILE_NAMES) {
    const o = document.createElement("option");
    o.value = name;
    o.textContent = name;
    lintProfileSelect.appendChild(o);
  }
  /** Soft suggestion from the plan's traits (Priority 3 UX); never a jurisdiction profile. */
  let suggestedProfile: ReturnType<typeof suggestLintProfile> = null;
  /** The text and profile `updatePanels` last asked a list for itself. */
  let askedFor: { source: string; profile: string } | undefined;
  /** What the editor itself last put in the selector: the default until a suggestion (RM9.1056). */
  let autoProfile = "";
  function syncLintCaption() {
    const base = LINT_PROFILE_CAPTIONS[lintProfileSelect.value] ?? "";
    const tip =
      suggestedProfile && lintProfileSelect.value !== suggestedProfile.profile
        ? ` ${suggestedProfile.reason}`
        : suggestedProfile && lintProfileSelect.value === suggestedProfile.profile
          ? ` ${suggestedProfile.reason}`
          : "";
    lintCaptionEl.textContent = (base + tip).trim();
  }
  syncLintCaption();
  /** Mark the suggested option in the selector; clear older marks. */
  function paintSuggestionMarks() {
    for (const o of lintProfileSelect.options) {
      const bare = o.value === "" ? "default" : o.value;
      o.textContent = suggestedProfile && o.value === suggestedProfile.profile ? `${bare} · suggested` : bare;
    }
  }

  /** A problem must outlive this, with no change to the document, before the drawer opens for it. */
  const DRAWER_AFTER_MS = 700;
  let drawerTimer: ReturnType<typeof setTimeout> | undefined;
  /** Draw the drawer for `source`; if it opened, closed or changed height under a focused editor,
   *  keep the caret's line in view (the editor's visible bottom just moved). */
  function paintDrawer(source: string, diagnostics: Diagnostic[]) {
    const before = errorsEl.offsetHeight;
    // The button puts back via `offer(currentSource())` (the click handler): show it against the
    // document, never the compiled text alone (RM9.240 (2) — a knob mid-drag must not disagree).
    redraw(() => {
      const rows = renderDiagnostics(errorsEl, diagnostics, source, wayBack());
      // A plan with an error or a warning here may be sent to improve ArchLang, if the user says so
      // in the dialog the offer opens (contribute.ts, ruling RM-D87).
      if (rows.length > 0)
        offerContribution(
          errorsEl,
          rows.map((d) => d.code),
          { getSource: currentSource, flash },
        );
      return rows;
    });
    diagSource = source;
    if (errorsEl.offsetHeight !== before && view.hasFocus)
      view.dispatch({
        effects: EditorView.scrollIntoView(view.state.selection.main.head, { y: "nearest", yMargin: 24 }),
      });
  }

  /** Draw the drawer's rows by `paint`; a focused control that is gone leaves the focus to the editor. */
  function redraw(paint: () => Diagnostic[]) {
    const { rows, lost } = keepFocus(errorsEl, lastDiagRows, paint);
    lastDiagRows = rows;
    if (lost) view.focus();
  }

  /** Diagnostics in panel display order — `data-i` on a row indexes into this. */
  let lastDiagRows: Diagnostic[] = [];
  /** The text those rows are of, and the Lint section's: their fixes are places in it (`applyFixAt`). */
  let diagSource: string | undefined;
  let lintSource: string | undefined;
  let fittedSource: string | undefined;
  /** What "Undo my last change" puts back (restore-point.ts, card RM9.232): in memory only. */
  const restore = restorePoint();
  /** Same, for the Lint section's rows (some lint rules carry their own applicable fix). */
  let lastLintRows: Diagnostic[] = [];

  // Restore the persisted lint profile (advisory — never block on storage).
  const savedProfile = readStr(KEYS.lintProfile);
  // `""` is a choice too: the default, picked by hand.
  const hadSavedProfile = savedProfile !== null && [...lintProfileSelect.options].some((o) => o.value === savedProfile);
  if (hadSavedProfile) {
    lintProfileSelect.value = savedProfile!;
    syncLintCaption();
  }
  /** True once the visitor has chosen, in this editor or an earlier visit: the selector is theirs from then on. */
  let profileChosen = hadSavedProfile;
  /** The profile the whole plan's facts recommend (RM9.1056): marked, and selected while the visitor has chosen none.
   *  It is taken back where a later plan is recommended none, so a café opened after a home is not judged as one. */
  function recommendProfile(facts: SceneSummary | null): void {
    if (facts)
      suggestedProfile = suggestLintProfile({
        rooms: facts.levels?.flatMap((l) => l.rooms) ?? facts.rooms,
        storeys: facts.levels,
      });
    paintSuggestionMarks();
    // Do not write storage until the visitor chooses: a soft default stays soft.
    if (facts && !profileChosen && lintProfileSelect.value === autoProfile)
      lintProfileSelect.value = autoProfile = suggestedProfile?.profile ?? "";
    syncLintCaption();
  }
  // Before the editor's first render asks for its Lint list, which is then of the profile selected here.
  recommendProfile(ctx.facts);

  // The first-edit events (first-edits.ts, card RM9.117): `example_open` the first time this load's
  // editor holds a bundled plan or the link's plan; `edit_ok` for the first compile without errors
  // of a user's edit, which a document set from outside takes back (so does Undo/Redo across one).
  const firsts = firstEdits(pageEvents(), ctx.sharedSrc, ctx.builtIns);

  /** When the document last changed (the drawer waits for the typing to stop, `afterCompile`). */
  let changedAt = 0;
  const marks = markOn(ctx.marks);
  const view: EditorView = createEditor({
    parent: document.getElementById("editor")!,
    doc: ctx.doc,
    onDocChanged: (text) => {
      changedAt = performance.now();
      ctx.onDocChanged(text);
      marks.paint(); // the drawing is of the text before: no outline until it is of this one
    },
    onUserEdit: firsts.userEdit,
    onSetByHistory: (text) => {
      // Undo/Redo across a document set from outside (gallery, snapshot, Format): the restore
      // point was that other plan's, so forget it (RM9.240 (1) — Ctrl+Z then "Undo my last change"
      // must not reload the gallery plan over the restored draft).
      restore.planReplaced();
      firsts.replaced(text);
    },
    diagnosticsOf: ctx.gutterFor,
  });
  const currentSource = () => view.state.doc.toString();
  /** What the drawer offers against the document as it is: the way back, and which text is drawn. */
  const wayBack = () => {
    const doc = currentSource();
    const last = restore.offer(doc);
    return { undo: last !== undefined, drawn: drawnState(ctx.marks.drawnSrc(), doc, last) };
  };
  const inspect = document.createElement("button");
  inspect.type = "button";
  inspect.textContent = "Find in 3D";
  inspect.title = "Locate the element at the cursor";
  inspect.onclick = () => ctx.inspectAt(view.state.selection.main.from);
  document.querySelector(".src-tab")?.append(inspect);
  firsts.holds(ctx.doc);
  // The drawing's spans are checked against the editor's own text, never the page's: a link's text
  // may end its lines with `\r\n`, which CodeMirror holds as `\n`.
  const mark = mountSourceMark(view, {
    drawing: marks.drawing,
    spanOf: marks.spanOf,
    wallSpans: marks.wallSpans,
    loadWalls: marks.loadWalls,
    cancelPick: marks.cancelPick,
    setMark: marks.set,
  });
  // A shape clicked from now on: its statement, centred, in the editor's positions (a CRLF link's
  // drawing until its first render here lands), or nothing; in edit mode the editor takes the focus.
  marks.revealWith((span) => {
    const s = spanInText(span, ctx.marks.drawnSrc() ?? "", currentSource());
    if (s) mark.reveal(s, document.documentElement.dataset.mode === "edit");
  });
  // A shape clicked in view mode, before the editor was here: its statement, in the editor's
  // positions (mapped over line endings), or nothing when the texts differ otherwise.
  const held = marks.held();
  const heldSpan = held && spanInText(held.span, held.src, currentSource());
  if (heldSpan) mark.reveal(heldSpan, false);

  /** Move the editor caret to a UTF-16 offset and reveal it (click-to-source). */
  function jumpToOffset(offset: number) {
    const pos = Math.max(0, Math.min(offset, view.state.doc.length));
    view.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
    view.focus();
  }

  /**
   * Both panels apply one suggestion with the drawing's sheet check.
   * The CLI also checks whole passes and can roll them back.
   */
  function applyFixAt(rows: Diagnostic[], index: number, source: string | undefined): void {
    // The text has moved on since those rows were compiled: the fix's place in it may be other text.
    if (source !== currentSource()) {
      flash("The plan changed — press again once the list is of this text");
      ctx.rerender();
      return;
    }
    const fitted = fittedSource === source;
    const best = applicableFix(rows[index], fitted, fitted ? worldFor(source).world : undefined);
    if (!best) return;
    const report = applyFixes(source, [best]);
    if (report.applied.length === 0) {
      flash(report.skipped[0]?.reason ?? "Fix no longer applies");
      return;
    }
    loadSource(report.output, false);
    flash(undoable(prosePlain(best.title)));
    countEvent({ e: "fix_applied", codes: eventCodes([rows[index]?.code]) });
  }

  // Lint-profile switch (B3) — update the caption and re-run the soundness check.
  lintProfileSelect.addEventListener("change", () => {
    profileChosen = true;
    writeStr(KEYS.lintProfile, lintProfileSelect.value);
    syncLintCaption();
    ctx.rerender(); // `updatePanels` then refreshes the openings on show.
  });

  // A lint rule can carry its own machine-applicable fix (W_ALIAS_MATCH → add the `uses`
  // the label only implied). Make it actionable here too, not just readable.
  lintOutput.addEventListener("click", (e) => {
    const apply = (e.target as Element | null)?.closest<HTMLElement>(".diag-apply");
    if (apply) applyFixAt(lastLintRows, Number(apply.dataset.i), lintSource);
  });

  // ---- Suggest (advisory topology) ----
  // Never edits the plan: it lists candidate `door`/`window` statements and lets you
  // insert one (ADR 0005 — facts and options, not an invisible architect).
  /** The profile the openings on show were last asked for under. */
  let suggestedUnder = "";
  function suggestionsFor(src: string) {
    suggestedUnder = lintProfileSelect.value;
    let incomplete = false;
    // The profile Lint is set to, so the openings offered are judged by the rules on screen.
    const suggestions = suggestTopology(src, { ...worldFor(src), profile: lintProfileSelect.value }, () => {
      incomplete = true;
    });
    return { suggestions, incomplete };
  }
  async function suggestionsReady(src: string) {
    try {
      return await withPlan(src, () => (src === currentSource() ? suggestionsFor(src) : undefined));
    } catch (err) {
      if (err !== OPENING_FAILED) throw err;
      flash(OPENING_FAILED.message);
    }
  }
  const actions = suggestionActions(
    suggestionsReady,
    (results) => {
      if (suggestPanel) renderSuggest(suggestPanel, results);
    },
    (source) => loadSource(source, false),
  );
  suggestBtn?.addEventListener("click", () => {
    if (suggestPanel) void actions.refresh(currentSource());
  });
  suggestPanel?.addEventListener("click", async (e) => {
    const btn = (e.target as Element | null)?.closest<HTMLElement>(".sug-insert");
    const stmt = btn?.dataset.stmt;
    if (!stmt) return;
    const level = btn?.dataset.level === undefined ? undefined : Number(btn.dataset.level);
    const inserted = await actions.insert(currentSource(), stmt, level);
    if (inserted === undefined) return;
    if (!inserted) {
      flash("The plan changed — suggestions updated");
      return;
    }
    flash(undoable("Statement inserted"));
  });

  // ---- Intent (the brief as a contract) ----
  // The starter brief is the plan on screen's own facts (U9) until the visitor types in it; a plan
  // replaced (the gallery, a snapshot) brings its own. "Use this plan's facts" does the same on demand.
  let intentTouched = false;
  const briefFor = (src: string): string => {
    try {
      return briefFromPlan(describe(src, worldFor(src)));
    } catch (err) {
      if (err === OPENING_FAILED) throw err;
      return STARTER_INTENT;
    }
  };
  // Mount and replacement can both precede the worker. Keep the editor
  // usable while loading and never apply a late brief to a newer document.
  let needsBrief = true;
  let checked = false;
  let request = 0;
  async function refreshIntent(src: string) {
    const mine = ++request;
    try {
      const pending = withPlan(src, () => {
        if (mine !== request || src !== currentSource()) return;
        if (needsBrief) {
          intentSrc.value = briefFor(src);
          needsBrief = false;
        }
        if (checked) renderIntent(intentOutput, src, intentSrc.value);
        else intentOutput.textContent = "";
      });
      if (pending) {
        if (needsBrief) intentSrc.value = "";
        if (checked) intentOutput.textContent = "Loading plan measurements…";
        await pending;
      }
    } catch (err) {
      if (err !== OPENING_FAILED) throw err;
      if (mine === request && src === currentSource()) intentOutput.textContent = OPENING_FAILED.message;
    }
  }
  intentSrc.addEventListener("input", () => {
    intentTouched = true;
    needsBrief = false;
  });
  const runIntent = () => {
    checked = true;
    void refreshIntent(currentSource());
  };
  intentRunBtn.addEventListener("click", runIntent);
  document.getElementById("intentFromPlan")?.addEventListener("click", () => {
    intentTouched = false;
    needsBrief = true;
    runIntent();
  });
  /** A plan replaced: an untouched brief follows it. */
  const followPlan = (src: string) => {
    needsBrief = !intentTouched;
    if (needsBrief) void refreshIntent(src);
  };
  followPlan(currentSource());
  document.getElementById("tab-checks")?.addEventListener("click", () => {
    if (!checked) runIntent();
  });

  // Diagnostics drill-down — click a row (or press Enter on its message) to jump to its source span and
  // reveal the catalogued cause, fix and example. "Apply fix" checks the selected edit in applyFixAt.
  // Where the mouse went down in the list: a click that ends elsewhere was a drag over the words.
  let pressed: { x: number; y: number } | undefined;
  errorsEl.addEventListener("pointerdown", (e) => {
    pressed = e.pointerType === "mouse" ? { x: e.clientX, y: e.clientY } : undefined;
  });
  errorsEl.addEventListener("click", (e) => {
    const target = e.target as Element | null;

    const apply = target?.closest<HTMLElement>(".diag-apply");
    if (apply) {
      e.stopPropagation(); // don't also toggle/jump the row underneath
      applyFixAt(lastDiagRows, Number(apply.dataset.i), diagSource);
      return;
    }

    // "Copy for a report" (card RM9.212): the line on screen, no more. Refused, it is selected instead.
    const copy = target?.closest(".diag-copy");
    if (copy) {
      const line = copy.parentElement?.querySelector(".diag-line");
      if (!line) return;
      // Not copy-text.ts: that is the header actions' chunk, and sharing it would grow the first use's
      // path. An insecure page has no `clipboard` at all, which is a refusal like any other.
      void (async () => navigator.clipboard.writeText(line.textContent ?? ""))().then(
        () => flash("Copied: only the codes, the version and where it happened"),
        () => {
          if (line.isConnected) getSelection()?.selectAllChildren(line);
          flash(COPY_FAILED.snippet);
        },
      );
      return;
    }

    // "Undo my last change" (card RM9.232): the last source without errors, put back through the
    // editor's own change path (one undo step, so Ctrl+Z brings the broken text back), which
    // saves the draft and updates the link as any edit does.
    if (target?.closest(".diag-undo")) {
      e.stopPropagation();
      const back = restore.offer(currentSource());
      if (back === undefined) return;
      setDoc(back);
      // On a phone the Checks view hides the editor: take the focus to Code, where the text is
      // (RM9.240 (3)). Desktop keeps the editor focused in place.
      if (isNarrow()) mobileViews.show("code");
      view.focus();
      flash(undoable("Back to your last version without errors"));
      return;
    }

    const row = target?.closest<HTMLElement>(".diagrow");
    if (!row) return;
    // The end of a drag that selected words is no press, nor is a double click's second: a jump would
    // drop the selection. Asked of this press, not of the selection, which an earlier drag may have left.
    // A key's click has no `detail` and no place.
    const dragged = pressed && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > 4;
    if (e.detail > 1 || (e.detail === 1 && dragged)) return;
    // The row's Details: its summary opens and closes it by itself; a click elsewhere on the row
    // outside it (the message) opens or closes it too (`.open` follows, the `toggle` listener below).
    if (target?.closest(".diag-more > summary")) return;
    const more = row.querySelector<HTMLDetailsElement>(".diag-more");
    if (more && !target?.closest(".diag-more")) more.open = !more.open;
    const off = row.dataset.offset;
    // On a phone the Checks view hides the editor: the line:col is the one place that
    // means "take me there", so it switches to Code; the rest of the row only expands.
    if (isNarrow() && target?.closest(".diag-loc")) mobileViews.show("code");
    if (off != null) jumpToOffset(Number(off));
  });
  // A row is `.open` while its Details is (`toggle` does not bubble: caught on the way down).
  errorsEl.addEventListener(
    "toggle",
    (e) => {
      const more = e.target as Element;
      if (!(more instanceof HTMLDetailsElement && more.classList.contains("diag-more"))) return;
      const row = more.closest(".diagrow");
      row?.classList.toggle("open", more.open);
      row?.querySelector(".diag-msg")?.setAttribute("aria-expanded", String(more.open));
    },
    true,
  );

  /** Change the document to `src` by its one changed range, as its own undo step (`EditMode.setDoc`). */
  function setDoc(src: string) {
    // Only the characters that differ change, so the caret, the scroll and the folds keep
    // their places: a knob rewrites one number.
    const old = view.state.doc.toString();
    if (old === src) return;
    let from = 0;
    while (from < old.length && from < src.length && old[from] === src[from]) from++;
    let tail = 0;
    while (
      tail < old.length - from &&
      tail < src.length - from &&
      old[old.length - 1 - tail] === src[src.length - 1 - tail]
    )
      tail++;
    view.dispatch({
      changes: { from, to: old.length - tail, insert: src.slice(from, src.length - tail) },
      annotations: isolateHistory.of("full"),
      effects: setFromOutside.of(null),
    });
    firsts.replaced(src);
  }

  return {
    lintUrl: LINT_URL,
    getDoc: currentSource,
    roomSource(shape) {
      const drawn = ctx.marks.drawnSrc();
      const span = shape.getAttribute("data-span");
      if (drawn === undefined || !span) return;
      // A stale drawing says nothing about which rooms the current file imports.
      const mapped = spanInText(span, drawn, currentSource());
      if (!mapped) return "stale";
      if (marks.spanOf(shape)) return spanRange(mapped)[0];
      return ctx.marks.localSpans() ? "imported" : undefined;
    },
    replaceDoc(src, newPlan = false) {
      if (newPlan) restore.planReplaced();
      // Its own undo step: one Ctrl+Z reverts exactly this replacement (Format, Repair,
      // Finish, an applied fix), never merged with the typing just before or after it.
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: src },
        annotations: isolateHistory.of("full"),
        effects: setFromOutside.of(null),
      });
      followPlan(src);
      firsts.replaced(src);
    },
    setDoc,
    jumpToOffset,
    selectRange(from, to) {
      view.dispatch({
        selection: { anchor: from, head: to },
        effects: EditorView.scrollIntoView(from, { y: "center" }),
      });
      view.focus();
    },
    updatePanels(source, ok, summary, activeLevel, linted, whole) {
      if (summary) {
        const { diagnostics: _d, ...facts } = summary;
        renderDescribe(describeEl, facts, ok, whole);
      } else renderNoFacts(describeEl, ok);

      // Soft profile recommendation from the plan's rooms (Priority 3 UX). Pre-select while the
      // visitor has chosen none; always mark the option and refresh the caption. Manual override
      // stays a single select change. A text that does not compile has no rooms to read: what the
      // last one was recommended stands, or every slip while typing would change the rules.
      recommendProfile(ok ? (whole ?? summary) : null);

      // Lint — architectural soundness warnings (habitability rules), under the chosen
      // advisory profile. Run over the WHOLE plan, always: `ok`, the status text and the
      // repair/suggest offers below are verdicts, and a display filter must never move a
      // verdict (the law `arch describe --level` obeys).
      const lintDiags = !ok
        ? []
        : (linted?.diagnostics ??
          lint(source, {
            profile: lintProfileSelect.value,
            includeExpectationReason: true,
            noCache: true,
            ...worldFor(source),
          } as LintOptions & {
            noCache?: boolean;
          }));
      // The selector names another profile than the list's: the pre-select above, or a change made while it was on
      // its way (RM9.1017). Once this render is done, ask for the same text again. A text the document has left is not
      // asked for: its successor's render is on its way, and lands here too. One ask per text and profile: a render
      // that fails shows the old list again, and asking at each showing would never end.
      const profile = lintProfileSelect.value;
      if (
        linted &&
        linted.profile !== profile &&
        source === currentSource() &&
        (askedFor?.source !== source || askedFor.profile !== profile)
      ) {
        askedFor = { source, profile };
        queueMicrotask(ctx.rerender);
      }
      // `repair` only corrects furniture-placement faults — offer it exactly when one
      // is present (ADR 0006: an explicit, reviewable transform, never auto-applied).
      const repairable = lintDiags.some((d) => /FURNITURE|FIXTURE|DOORWAY|SWING/.test(d.code ?? ""));
      if (repairBtn) repairBtn.hidden = !repairable;
      if (!repairable && repairPanel) repairPanel.hidden = true;

      // `suggest` covers the faults repair deliberately won't touch — adding a door or a
      // window is a design choice, so it proposes statements instead of applying them.
      const suggestable = offersSuggest(lintDiags);
      if (suggestBtn) suggestBtn.hidden = !suggestable;
      if (!suggestable && suggestPanel) suggestPanel.hidden = true;
      // Openings on show were ranked by the profile just left, whoever changed it: the reader, or the pre-select above.
      if (suggestPanel && !suggestPanel.hidden && suggestedUnder !== lintProfileSelect.value)
        void actions.refresh(currentSource());

      // …but the ROWS follow the storey on screen, so the panel is about the drawing beside
      // it. A diagnostic carries the level that raised it; one with no level is a whole-plan
      // problem and shows on every storey. `renderLint` says out loud that it is narrowed,
      // so a quiet panel can never be misread as a clean building.
      const shown =
        activeLevel === null ? lintDiags : lintDiags.filter((d) => d.level === undefined || d.level === activeLevel);
      lintSource = source;
      const { rows, lost } = keepFocus(lintOutput, lastLintRows, () =>
        renderLint(lintOutput, shown, ok, activeLevel, lintDiags.length),
      );
      lastLintRows = rows;
      if (lost) view.focus();
    },
    afterCompile(source, diagnostics, fittedSheet) {
      fittedSource = fittedSheet ? source : undefined;
      // Without errors exactly when `compile().errors` is empty: those are its error-severity diagnostics.
      const clean = !diagnostics.some((d) => d.severity === "error");
      firsts.compiled(clean, source, currentSource());
      // A restore point only when the compiled text is the document (not a knob mid-drag).
      restore.compiled(source, clean, currentSource());
      // The drawer (U1): a half-typed statement must not open it under the caret. It opens once
      // the problems have outlived DRAWER_AFTER_MS with no change to the document; it closes at
      // once, and an open drawer follows each compile at once. The gutter's squiggles, the Source
      // dot and the phone's Checks count say so at once either way.
      clearTimeout(drawerTimer);
      const count = diagnostics.filter((d) => d.severity === "error" || d.severity === "warning").length;
      mobileViews.setProblemCount(count);
      const wait = DRAWER_AFTER_MS - (performance.now() - changedAt);
      if (count === 0 || errorsEl.classList.contains("show") || wait <= 0) paintDrawer(source, diagnostics);
      else
        drawerTimer = setTimeout(() => {
          if (currentSource() === source) paintDrawer(source, diagnostics);
        }, wait);
      // A clean compile: ask the lint gutter now, so red markers and squiggles clear with the
      // drawer instead of lingering for the linter's 250 ms delay after Ctrl+Z (RM9.354).
      if (count === 0) forceLinting(view);
      // Keep an already-run intent verdict live as the source changes (but don't run it
      // unprompted — an untouched Intent tab stays empty until you ask).
      if (checked || needsBrief) void refreshIntent(source);
    },
    compileFailed() {
      clearTimeout(drawerTimer); // an earlier compile's list, still to open, is not this text's
      const back = wayBack();
      redraw(() => {
        renderFailure(errorsEl, back);
        return [];
      });
      mobileViews.setProblemCount(1);
      // The drawing is an earlier text's, so it dims as it does under an error (main.ts `show`).
      if (back.drawn && back.drawn !== "none") document.documentElement.dataset.stale = "";
    },
  };
}
