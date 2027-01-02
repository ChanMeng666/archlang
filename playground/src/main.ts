/**
 * The playground's startup module: the view path. It shows the drawing (the one built into the
 * page first, then the compiled one), pans and zooms it, reports its facts, switches storeys and
 * plans (the plan gallery in the header) and runs the header. Everything heavier is its own chunk, loaded when it is needed:
 *
 * - the `compiler` chunk and the example sources: on a visit that opens
 *   on the plan built into the page, on first use (a plan picked, the gallery, Share or ⋯ opened,
 *   3D, Source, Checks, Paths, Make your own), which compiles; or, imported only (nothing compiled
 *   or drawn), when the browser is idle, never under Save-Data or 2g (card MP5, ruling MP-D4): that
 *   page already holds the drawing, its facts line, its status and its rooms' facts. A visit that
 *   opens another plan (a `#z=`/`#src=` link, a draft of another plan, a saved theme), `&edit` or
 *   `&3d` compiles at once, as before;
 * - the compile job (compile-worker.ts, card MP6): with the compiler; every render's compile,
 *   describe and lint then run in a Web Worker started from it, so typing never freezes the page
 *   (on the page instead where a worker cannot run); a dragged knob's too (card MP8);
 * - the `describe` chunk (the facts line, the rooms' facts, Paths): once a plan is drawn, or idle.
 *   No first drawing waits for it; its facts follow (`factsLanded`);
 * - the header actions (actions.ts): once the compiler is in;
 * - the editor and its panels (edit-mode.ts: CodeMirror, completion, diagnostics, Describe,
 *   Lint, Intent): on the first entry into edit mode;
 * - the takeoff (the Facts tab), the 3D preview, Checks, the PDF exporter: on first use, as before.
 *
 * Modes: `view` (the default) gives the drawing the page; `edit` (the Source button, or `&edit`
 * in the hash) is the editor beside it. index.html's head script sets `html[data-mode]` before
 * the first paint; this module keeps it, the Source button and the hash flag in step.
 *
 * Views (ruling PG-D3: one entry point each): the stage shows the drawing or the 3D preview. View
 * mode has no tab row; the stage's Plan | 3D switch is its one view control. Edit mode has one row
 * of four tabs, Plan · 3D · Facts · Checks, which replace the switch there, so each mode has exactly
 * one Plan/3D control. Both drive the same tabs underneath, as `&3d` in the hash does (card X5),
 * and `&3d` stays in the hash while the 3D preview is on screen. The storey switcher has one home,
 * on the stage under the switch, in both modes. The status is a notice on the stage and a dot on
 * Source, shown only while the plan is compiling or broken (or for a moment after an action).
 */
import type { Diagnostic, PlanNode, SceneSummary } from "archlang";
import type { ActionsHandle } from "./actions.js";
import type { CompileClient, CompileRequest, CompileResult, DrawingFrame, PlanFacts } from "./compile-worker.js";
import type { ChecksPanel } from "./checks-panel.js";
import type { EditMode, LintedPlan } from "./edit-mode.js";
import { createPreview } from "./preview.js";
import {
  type LevelPage,
  levelFromHash,
  linkLevel,
  linkLevelNote,
  selectPage,
  shortLinkLevel,
  withLinkLevel,
} from "./levels.js";
import { mountLevelSwitcher } from "./level-switcher.js";
import { renderFacts, renderFactsOwed } from "./facts-strip.js";
import { mountKnobsPanel } from "./knobs-panel.js";
import { isNarrow, mountMobileViews, VIEW_TAB } from "./mobile-views.js";
import { LINK_TOO_LARGE_NOTICE, readHash, unreadableLink } from "./share.js";
import { has3dFlag, hasEditFlag, set3dFlag, setEditFlag, updateHash } from "./share-write.js";
import { createSharedNotice } from "./shared-notice.js";
import { lazyOnce } from "./lazy-once.js";
import { openingUrlFor } from "./site-keeps-page.js";
import { mountGallery } from "./gallery.js";
import { mountNudge } from "./nudge.js";
import type { KnobsTip } from "./knobs-tip.js";
import { failedToLoad, type FlashOpts, type NoticeAction, noticeMs } from "./notice-core.js";
import { compileErrorStatus } from "./error-status.js";
import { mountShell } from "./shell.js";
import { fillGlbNote } from "./glb-note.js";
import { sparesData } from "./save-data.js";
import { whenIdle } from "./when-idle.js";
import type { PlanHit } from "./interact.js";
import type { MarkCtx, Marks } from "./mark-live.js";
import { KEYS, readStr, writeStr } from "./storage.js";
// Self-hosted brand fonts (no CDN) — shared with the docs site.
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/public-sans/wght.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/600.css";
import "@fontsource/ibm-plex-mono/400-italic.css";
import "./styles/tokens.css";
import "./styles/chrome.css";
import "./styles/editor.css";
import "./styles/panels.css";

type Core = typeof import("./describe-core.js");
/** The example sources, and the playground-only samples (samples.ts) the gallery offers after them. */
type Examples = typeof import("./examples.js") & { samples: typeof import("./samples.js") };

// Requested on first need (`up`) or by the idle import, never by this module's top level: the
// drawing is already on screen. A failed load is forgotten, so the next use asks again.
const loadCompiler = lazyOnce(() => import("./compiler.js"));
/** `describe()`'s chunk: once a plan is drawn (`loadFacts`), with the editor, or when idle. */
const loadCore = lazyOnce(async () => {
  coreAsked = performance.now();
  core = await import("./describe-core.js");
  return core;
});
/** When the load under way began. */
let coreAsked = 0;
const loadExamples = lazyOnce(async (): Promise<Examples> => {
  const [examples, samples] = await Promise.all([import("./examples.js"), import("./samples.js")]);
  return { ...examples, samples };
});
/** `describe()`'s door, once it has loaded (card RM9.285). A plan compiles and is drawn without it. */
let core: Core | undefined;
/**
 * The compile job and the worker that runs it (compile-worker.ts, card MP6): loaded with the
 * compiler, so a render's compile, describe and lint run off the page. A failed load is forgotten.
 */
type Jobs = typeof import("./compile-worker.js");
const loadJobs = lazyOnce(() => import("./compile-worker.js"));
let jobs: Jobs | undefined;
let compiler: CompileClient | undefined;
/**
 * The header actions (actions.ts), mounted by `up` before its first render. The idle import
 * warms their chunk too, so a first use after an idle visit does not wait on it. The fix texts a
 * copied prompt quotes (fix-text.ts, card RM9.447) load after the first render, when idle.
 * What the actions run only on a press (Format, Finish, Repair, the DXF and TXT downloads) loads
 * with the press (press-core.ts, card 3.18), and the compile worker's `lint` with edit mode
 * (lint-core.ts, card 3.19b). A failed load is forgotten.
 */
const loadActions = lazyOnce(() => import("./actions.js"));

/**
 * The page's events (telemetry.ts, ruling RM-D86): its own lazy chunk, loaded by the first event
 * (a compile, opening the 3D view), never by the view path. It sends nothing under Global Privacy
 * Control or Do Not Track. A failed load drops that event and is forgotten.
 */
type Events = typeof import("./telemetry.js");
let eventsP: Promise<Events> | undefined;
function track(send: (events: Events) => void): void {
  eventsP ??= import("./telemetry.js");
  void eventsP.then(send, () => {
    eventsP = undefined;
  });
}

const root = document.documentElement;
const preview = document.getElementById("preview")!;
const errorsEl = document.getElementById("errors")!;
const statusEl = document.getElementById("status")!;
const statusText = document.getElementById("statusText")!;
const statusLive = document.getElementById("statusLive")!;
const themeSelect = document.getElementById("theme") as HTMLSelectElement;
const accessibleToggle = document.getElementById("accessible") as HTMLInputElement | null;
const finishPanel = document.getElementById("finishPanel");
const factsEl = document.getElementById("facts")!;
const factsRow = document.getElementById("factsRow")!;
const pzViewport = document.querySelector<HTMLElement>(".pz-viewport")!;
const pzStage = document.querySelector<HTMLElement>(".pz-stage")!;
const pzToolbar = document.querySelector<HTMLElement>(".pz-toolbar")!;
const storeysEl = document.getElementById("storeys");
const sourceBtn = document.getElementById("sourceToggle")!;
const statusDismiss = document.getElementById("statusDismiss") as HTMLButtonElement;
const statusAction = document.getElementById("statusAction") as HTMLButtonElement;
const stageRow = document.getElementById("stageSwitchRow")!;
const mainEl = document.querySelector("main")!;
// On a phone the switcher is edit mode's one view control (card PG5b ①): Plan, 3D, Facts and
// Checks open their tab (Checks under the diagnostics); Code is the editor, over whatever tab.
const mobileViews = mountMobileViews(
  document.querySelector("main")!,
  document.getElementById("mviews")!,
  document.getElementById("mviewCount")!,
  (view) => {
    if (view !== "code" && activeTab() !== VIEW_TAB[view]) openTab(VIEW_TAB[view]);
  },
);

// ---- output tabs (edit mode: Plan · 3D · Facts · Checks; view mode drives Plan and 3D) ----
const preview3dEl = document.getElementById("preview3d")!;
const takeoffEl = document.getElementById("takeoff")!;
const factsView = document.getElementById("factsView")!;
const checksHost = document.getElementById("checksHost")!;
const tabs = [...document.querySelectorAll<HTMLElement>(".tab")];
const views: Record<string, HTMLElement> = {
  preview,
  preview3d: preview3dEl,
  facts: factsView,
  checks: document.getElementById("checksView")!,
};
/** The tab on screen: `preview`, `preview3d`, `facts` or `checks`. */
function activeTab(): string | undefined {
  return tabs.find((t) => t.classList.contains("active"))?.dataset.tab;
}
/** Open a tab by its name, as a press on it does (its own listeners included). */
function openTab(name: string) {
  document.getElementById(`tab-${name}`)?.click();
}
/**
 * View mode's Plan ↔ 3D switch fades the view coming on screen in from the stage's paper ground,
 * about 180 ms, opacity only (card PG5b; `.pg-fade-in` in panels.css): both views stand on that one
 * ground, so the change reads as a crossfade, and no box moves. It is a class on the incoming view,
 * so nothing waits for it: the 3D preview's first-open playback starts as it would, and the focus
 * stays where it was. Under reduced motion there is no class and the change is instant. Edit mode's
 * tabs, and the page's first paint, never fade: a `&3d` link opens the 3D preview as this module
 * runs (`firstPaint`, cleared at its end), and that is no switch.
 */
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
let firstPaint = true;
const fadeViews = [preview, preview3dEl];
function fadeIn(el: HTMLElement | undefined, from: string | undefined) {
  // Every switch first clears a fade still running: a view hidden mid-fade cancels its animation,
  // and its class must not outlive it.
  for (const v of fadeViews) v.classList.remove("pg-fade-in");
  if (!el || root.dataset.mode === "edit" || reducedMotion.matches || firstPaint) return;
  if (from !== "preview" && from !== "preview3d") return;
  void el.offsetWidth; // restart the animation on a quick switch back
  el.classList.add("pg-fade-in");
}
for (const el of fadeViews) {
  // Its own animation's end only: a child's (the 3D hint's) bubbles here too. A cancelled one (the
  // view hidden mid-fade) ends it as well.
  for (const type of ["animationend", "animationcancel"] as const)
    el.addEventListener(type, (e) => {
      if (e.target === el) el.classList.remove("pg-fade-in");
    });
}
for (const [i, tab] of tabs.entries()) {
  tab.tabIndex = tab.classList.contains("active") ? 0 : -1;
  tab.addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    // Leave from the one tab stop, even after arrowing past it in either direction.
    if (e.key === "Tab" && tab.tabIndex < 0) {
      tabs.find((t) => t.tabIndex === 0)?.focus({ preventScroll: true });
      return;
    }
    const next =
      e.key === "ArrowRight"
        ? tabs[(i + 1) % tabs.length]
        : e.key === "ArrowLeft"
          ? tabs.at(i - 1)
          : e.key === "Home"
            ? tabs[0]
            : e.key === "End"
              ? tabs.at(-1)
              : undefined;
    if (!next) return;
    e.preventDefault();
    // Let the native buttons activate on Enter or Space. Passing 3D must not load it.
    next.focus();
  });
  tab.addEventListener("click", () => {
    const from = activeTab();
    for (const t of tabs) {
      const on = t === tab;
      t.classList.toggle("active", on);
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
    }
    for (const [name, el] of Object.entries(views)) el.classList.toggle("active", name === tab.dataset.tab);
    fadeIn(from !== tab.dataset.tab ? views[tab.dataset.tab ?? ""] : undefined, from);
    // The stage's foot (the facts, PG-D6) is the drawing's and the 3D preview's; edit mode's
    // Facts and Checks tabs say the facts themselves.
    factsRow.hidden = tab.dataset.tab !== "preview" && tab.dataset.tab !== "preview3d";
    // Leaving the 3D tab stops its playback (opening it is handled below).
    if (tab.dataset.tab !== "preview3d")
      void preview3d?.then((p) => {
        p?.hide();
        if (shownOnStage) p?.locate(shownOnStage.source, activeLevel);
      });
    // The switcher's underline follows what the tab now on screen shows (see `shownLevel`).
    // Over the 3D preview it also offers "All" (its combined view, card PG5b).
    syncStoreys();
    // A finding chosen in the Checks tab is brought into view now that the drawing is.
    if (tab.dataset.tab === "preview") checks?.shown();
    // Not before the first drawing: until then the address holds the storey this visit asked for.
    if (lastGood) syncAddress();
    // Into or out of the 3D preview's combined view: the facts line says what is on screen now.
    if (lastPages && selectedLevel === null && (from === "preview3d") !== in3d()) updateAnalysis();
    // The phone's switcher presses the view that shows this tab (a `&3d` link, leaving edit mode).
    mobileViews.follow(tab.dataset.tab);
    stageSwitched();
    if (tab.dataset.tab === "preview3d" && from !== "preview3d") track((t) => t.countEvent({ e: "view_3d" }));
  });
}

// ---- Plan | 3D (public-surfaces card X5): view mode's switch on the stage, over the Plan and 3D tabs ----
const stageSwitchRow = document.getElementById("stageSwitchRow")!;
const viewPlanBtn = document.getElementById("viewPlan") as HTMLButtonElement;
const view3dBtn = document.getElementById("view3d") as HTMLButtonElement;
/** Whether the 3D preview is on screen (its tab is the active one, in either mode). */
const in3d = () => preview3dEl.classList.contains("active");
viewPlanBtn.addEventListener("click", () => {
  if (in3d()) openTab("preview");
});
view3dBtn.addEventListener("click", () => {
  if (!in3d()) openTab("preview3d");
});
stageSwitchRow.hidden = false;

/**
 * After any tab change: the switch says which view is on screen, the hash carries `&3d` while the 3D
 * preview is (so a reload and a copied link open on it), and the knobs sit over that view: the 3D
 * preview's canvas once its chunk is in, else the drawing. The room card and the hover tip are the
 * drawing's own and leave with it.
 */
function stageSwitched() {
  const on = in3d();
  viewPlanBtn.setAttribute("aria-pressed", String(!on));
  view3dBtn.setAttribute("aria-pressed", String(on));
  const hash = set3dFlag(location.hash, on);
  if (hash !== location.hash)
    window.history.replaceState(window.history.state, "", `${location.pathname}${location.search}${hash}`);
  if (!on) {
    if (knobsPanel.el.parentElement !== pzViewport) pzViewport.appendChild(knobsPanel.el);
    return;
  }
  void preview3d?.then((p) => {
    if (p && in3d() && knobsPanel.el.parentElement !== p.overlay) p.overlay.appendChild(knobsPanel.el);
  });
}

/**
 * The gallery's groups: the examples' (in the served page, written by gen-static; built here only
 * on the dev server, where it has not run), then the samples' (`data-sample`: playground-only,
 * buttons rather than links, since no static page exists for them).
 */
function fillGallery({ EXAMPLE_GROUPS, samples }: Examples): void {
  gallery.ensureExamples(EXAMPLE_GROUPS);
  gallery.addSamples(
    samples.SAMPLE_GROUP,
    samples.SAMPLES.map((s) => s.label),
  );
}

/**
 * Name the plan on screen in the gallery: its trigger and the card it marks current. The example
 * labelled `label`, or, for a plan that is no example word for word (a shared link, a saved
 * draft, an edit), no card, and `neutral` on the trigger.
 */
function markPlan(label: string | null, neutral = "Edited plan") {
  // Boot or an autosave can name the drawing while the next pick is still loading.
  if (pendingPick) pendingPick.before = { label, neutral };
  else gallery.setCurrent(label, neutral);
}

/** After a change to the source: still an example word for word, or now a plan of the reader's own. */
function syncPlanMark(source: string): Promise<void> {
  return loadExamples().then(async ({ exampleNameForText, exampleLabelForName, samples }) => {
    const name = await exampleNameForText(source, planData?.builtIns, "edit");
    if (currentSource() !== source) return; // a later change syncs again
    const neutral = undoneTo?.source === source ? undoneTo.neutral : undefined;
    markPlan(exampleLabelForName(name) ?? samples.sampleLabelFor(source) ?? null, neutral);
  });
}
/** A plan put back by Undo (U3), and the name the trigger gave it before it was replaced. */
let undoneTo: { source: string; neutral: string } | undefined;

// The shareable-permalink codec (`#z=` compressed / legacy `#src=`) lives in
// `share.js` so the embed page reuses the exact same scheme.

/** The plan's source. The editor's document mirrors it once edit mode has loaded. */
let doc = "";
let lastSvg = "";
/**
 * The request of the last good render and the storey it drew: a DXF or TXT download compiles the
 * Scene of that drawing on demand (`sceneFor`), the one output no render sends from the worker.
 */
let lastGood: {
  req: CompileRequest;
  level: number | null;
  warnings: number;
  unchecked?: CompileResult["unchecked"];
  siteWarning?: string;
} | null = null;
/** The plan and storey reported by the facts line. */
let factsOf: { source: string; level: number | null; all: boolean } | undefined;
/** describe() of the storey on screen, at the last good compile (the room facts card reads it). */
let lastSummary: SceneSummary | null = null;
/**
 * The requested storey, initially from a full link or chosen on this document. Null lets
 * Plan use the last pick or the lowest page, and 3D show All. Keep the request across typing,
 * even if an edit temporarily removes that page. Only activeLevel follows the fallback page.
 * Replacing the document clears the request. No storey is saved in browser storage: the address
 * names it (`syncAddress`), so a reload keeps it.
 */
let selectedLevel: number | null = null;
/** A draft actually opened at boot, including as the fallback for an unreadable plan token. */
let openedDraft: string | null = null;
/** Report a missing link target just once, on the first successful drawing of that document. */
let pendingLinkLevel: number | null = null;
/**
 * The storey last picked, kept when "All" (the 3D preview's combined view) clears the selection,
 * so the drawing, which is always one storey, stays on it (card PG5b). Reset with `selectedLevel`
 * when the document is replaced.
 */
let lastPicked: number | null = null;
/** The plan and storey the stage last drew (none yet: the drawing is the one built into the page). */
let shownOnStage:
  | {
      source: string;
      level: number | null;
      hasImports: boolean;
      localSpans?: Map<string, string>;
      wallRanges?: Uint32Array;
      openingUrl?: string;
    }
  | undefined;
/** The level whose facts the panels are currently reporting (`null` = whole plan). */
let activeLevel: number | null = null;
/** The storey pages of the last good compile (the switcher's buttons). */
let lastPages: readonly LevelPage[] | undefined;

/** The current preview SVG with the editor-only `data-span` annotations removed —
 *  used for every export so a downloaded/copied file never carries them. */
function cleanSvg(): string | undefined {
  // A later reader load cannot certify a drawing already made without the checks.
  if (lastGood?.siteWarning) {
    flash(`Export blocked. ${lastGood.siteWarning}`);
    return undefined;
  }
  return lastSvg.replace(/ data-span="\d+:\d+"/g, "");
}

// ---- the status (ruling PG-D3) ----
// `#status` is a notice on the stage and `#statusText` its text. It is shown only while the plan is
// compiling (once that has taken long enough to notice: `BUSY_AFTER_MS`), while it is broken (until
// dismissed), when Paths has no walk to draw, and for a while after an action (`flash`). Except for
// Paths, it shows in every view, the phone's Code view included (over the output pane in edit mode,
// `--split`, and under the output tabs, `--stage-top`). The live region is `#statusLive`, a visually
// hidden mirror that is a child of <body>, so it is never inside a `display: none` box (card PG5b ②).
// The notice may carry one action (`#statusAction`): a broken plan's "Show in source" in view mode,
// or a flash's (Undo, Copy, Make your own). The Source button wears a dot while compiling or broken:
// Source is where the diagnostics are.
/** Write the status text: the notice's, and its live mirror's (only on a change, so it speaks once). */
function sayStatus(text: string | null) {
  statusText.textContent = text;
  if (statusLive.textContent !== (text ?? "")) statusLive.textContent = text;
}
type StatusState = "ok" | "busy" | "err" | "paths";
let statusState: StatusState = "ok";
/** The resting error is the plan's own (it has a place in the source to show). */
let statusFromSource = false;
/** Dismissal lasts for this notice on this drawing. */
let statusDismissed = false;
/** A first compile this long in coming says so; a quicker one never flashes a notice. */
const BUSY_AFTER_MS = 400;

/** Set the resting status: its state and its text (a flash on screen keeps it until it ends). */
function setStatus(state: StatusState, text: string, fromSource = false) {
  if (state !== statusState || text !== (flashOn ? flashResting : statusText.textContent)) statusDismissed = false;
  statusState = state;
  statusFromSource = state === "err" && fromSource;
  statusEl.classList.toggle("err", state === "err");
  statusEl.classList.toggle("busy", state === "busy");
  if (flashOn) flashResting = text;
  else sayStatus(text);
  paintStatus();
}
/** The resting error's action: in view mode the diagnostics are out of sight, so go to them. */
const SHOW_IN_SOURCE: NoticeAction = { label: "Show in source", run: () => void showInSource() };
/** The action on screen now: the flash's, else the resting error's (view mode only). */
function currentAction(): NoticeAction | undefined {
  if (flashOn) return flashAction;
  return statusFromSource && !editing ? SHOW_IN_SOURCE : undefined;
}
/** Show the notice exactly when there is something to say, and the Source button's dot with it. */
function paintStatus() {
  const visible = statusState === "paths" ? preview.getClientRects().length > 0 : statusState !== "ok";
  const shown = flashOn || (visible && !statusDismissed);
  if (shown) {
    // Under the output tabs in edit mode (the stage's overlay row starts there), at the top in view mode.
    const top = stageRow.offsetParent ? stageRow.offsetTop : 0;
    mainEl.style.setProperty("--stage-top", `${top}px`);
  }
  statusEl.classList.toggle("show", shown);
  statusDismiss.hidden = !shown;
  const act = shown ? currentAction() : undefined;
  statusAction.hidden = !act;
  if (act) statusAction.textContent = act.label;
  if (statusState === "ok" || statusState === "paths") delete sourceBtn.dataset.status;
  else sourceBtn.dataset.status = statusState;
}
// A Paths notice belongs to the Plan view alone, including when the phone switches to Code.
if (typeof ResizeObserver !== "undefined")
  new ResizeObserver(() => {
    if (statusState === "paths") paintStatus();
  }).observe(preview);
statusDismiss.addEventListener("click", () => {
  // Dismissing a flash must not also dismiss a Paths explanation it covered.
  if (!flashOn || statusState !== "paths") statusDismissed = true;
  if (flashOn) endFlash();
  paintStatus();
});
statusAction.addEventListener("click", () => {
  const act = currentAction();
  if (!act) return;
  if (flashOn) endFlash();
  else statusDismissed = true;
  paintStatus();
  act.run();
});

// A transient message (`flash`) that restores the resting status when it ends. Its life follows its
// length (`noticeMs`), 6 s with an action, and it waits while the pointer or the focus is on it.
// Two subtleties, both of which were real bugs:
//   1. The restore timer MUST be cancelled when a second flash lands inside the window. Without
//      that, the first flash's timer fires mid-second-flash and wipes it.
//   2. The resting text is only captured when no flash is already on screen. Capturing it on every
//      call meant a second flash recorded the FIRST FLASH'S TEXT as the resting status and restored
//      to that, leaving a stale message on screen.
let flashOn = false;
let flashTimer: ReturnType<typeof setTimeout> | undefined;
let flashResting: string | null = null;
let flashAction: NoticeAction | undefined;
/** What is left of the flash's life, and when its timer last started. */
let flashLeft = 0;
let flashSince = 0;
/** The pointer is over the notice, or the focus inside it: the flash waits. */
let noticeHovered = false;
let noticeFocused = false;
function endFlash() {
  clearTimeout(flashTimer);
  flashTimer = undefined;
  flashOn = false;
  flashAction = undefined;
  // A hidden notice is under no pointer and holds no focus: the next flash runs its full life.
  noticeHovered = false;
  noticeFocused = false;
  sayStatus(flashResting);
}
function armFlash() {
  clearTimeout(flashTimer);
  flashTimer = undefined;
  if (!flashOn || noticeHovered || noticeFocused) return;
  flashSince = performance.now();
  flashTimer = setTimeout(() => {
    endFlash();
    paintStatus();
  }, flashLeft);
}
function holdFlash() {
  if (flashTimer === undefined) return;
  clearTimeout(flashTimer);
  flashTimer = undefined;
  flashLeft = Math.max(0, flashLeft - (performance.now() - flashSince));
}
/** Let the flash go on once neither the pointer nor the focus is on it, with a second at least to go. */
function releaseFlash() {
  if (noticeHovered || noticeFocused || !flashOn) return;
  flashLeft = Math.max(flashLeft, 1000);
  armFlash();
}
statusEl.addEventListener("pointerenter", () => {
  noticeHovered = true;
  holdFlash();
});
statusEl.addEventListener("pointerleave", () => {
  noticeHovered = false;
  releaseFlash();
});
statusEl.addEventListener("focusin", () => {
  noticeFocused = true;
  holdFlash();
});
statusEl.addEventListener("focusout", (e) => {
  if (statusEl.contains(e.relatedTarget as Node | null)) return;
  noticeFocused = false;
  releaseFlash();
});
/** Show a message on the stage for a while (`noticeMs`), optionally with one action, then restore the status. */
function flash(msg: string, opts: FlashOpts = {}) {
  if (!flashOn) flashResting = statusText.textContent;
  holdFlash();
  flashOn = true;
  flashAction = opts.action;
  sayStatus(msg);
  flashLeft = opts.ms ?? noticeMs(msg, !!opts.action);
  armFlash();
  paintStatus();
}

// ---- modes ----
/** The editor and its panels, once edit mode has loaded. */
let edit: EditMode | undefined;
let editP: Promise<EditMode | undefined> | undefined;
let editing = root.dataset.mode === "edit" || hasEditFlag(location.hash);

function currentSource() {
  return edit ? edit.getDoc() : doc;
}
function loadSource(src: string, refit = true) {
  cancelPick();
  // A wholesale document replacement is a new plan as far as the storey switcher is
  // concerned — its level numbers may mean nothing here. Back to the lowest storey.
  selectedLevel = null;
  lastPicked = null;
  fitOnLanding = undefined;
  pendingLinkLevel = null;
  // Keep the switcher with the last good drawing until the replacement compiles.
  lastPages = undefined;
  syncLinkNote();
  // In edit mode the editor takes it as one undo step, and its change listener calls
  // `onDocChanged`; with no editor, this does. A re-fit is another plan (the gallery, a snapshot,
  // the notice's Undo), which "Undo my last change" never goes back across (restore-point.ts).
  if (edit) edit.replaceDoc(src, refit);
  else onDocChanged(src);
  void render(src, refit);
}

/** Move the editor caret to a UTF-16 offset and reveal it (click-to-source; edit mode only). */
function jumpToOffset(offset: number) {
  edit?.jumpToOffset(offset);
}

// ---- the marked statement (card RM9.64, mark-live.ts): banded in the source, outlined on the
// drawing (a class on the live drawing only: every export reads `lastSvg`). Loaded on a click ----
let marks: Marks | undefined;
const markCtx: MarkCtx = {
  // The built-in plan's text, until a render lands.
  drawnSrc: () => shownOnStage?.source ?? (adoptedBuiltIn ? planData?.source : undefined),
  hasImports: () => shownOnStage?.hasImports ?? planData?.hasImports ?? true,
  localSpans: () => shownOnStage?.localSpans,
  wallPage: () => shownOnStage ?? { level: activeLevel },
  currentSource,
};
/**
 * A shape clicked: its statement is marked, in the editor too once there is one; not when another
 * text was drawn before the chunk came (its spans are none of that text's).
 */
const pickSpan = (shape: PlanHit) => {
  const drawn = markCtx.drawnSrc();
  const level = activeLevel;
  void import("./mark-live.js").then(
    (m) => {
      marks = m.marks(markCtx);
      const now = markCtx.drawnSrc();
      if (drawn === undefined || now === undefined || activeLevel !== level) return;
      if (drawn === now || (!(shape instanceof Element) && m.sameSource(drawn, now))) marks.pick(shape);
    },
    () => undefined, // a failed chunk load marks nothing; the next click loads it again
  );
};

/** Set the mode: the page layout (`html[data-mode]`), the Source toggle and the hash flag. */
function setMode(on: boolean) {
  // The stage changes size: the drawing glides from where it was to its new fit (M13), rather
  // than jumping there when the resize observer re-fits it.
  const was = on !== editing ? previewCtl.rectBefore() : null;
  editing = on;
  root.dataset.mode = on ? "edit" : "view";
  shell.setMode(on);
  if (edit) previewCtl.refreshCard();
  placeChecks();
  paintStatus(); // a broken plan's "Show in source" is view mode's
  previewCtl.refitFrom(was);
  const hash = setEditFlag(location.hash, on);
  if (hash !== location.hash)
    window.history.replaceState(window.history.state, "", `${location.pathname}${location.search}${hash}`);
}

/** The shared-plan strip goes: the stage grows, and the drawing glides into its new fit (M10/M13). */
function leaveStrip(remove: () => void) {
  const was = previewCtl.rectBefore();
  remove();
  previewCtl.refitFrom(was);
  paintStatus(); // the stage's top moved up: a notice on screen follows (`--stage-top`)
}

/** Settles once boot has chosen the plan this visit opens (`doc`). */
let docChosen!: () => void;
const docReady = new Promise<void>((resolve) => {
  docChosen = resolve;
});

/** Load (once) and mount the editor on the current source. */
function ensureEditor(rerender = true): Promise<EditMode | undefined> {
  // The editor opens on the plan boot chose, never on the empty document before it. Opening it
  // is a use: the app comes up (`up`) if it is not already.
  void up();
  // It waits for `describe()`'s chunk, which a drawing does not: `lint` (lint-core.ts) is built on that
  // chunk's code, so without it the editor does not open, and the page says so. The drawing stays.
  editP ??= Promise.all([import("./edit-mode.js"), chosen, docReady, loadCompiler(), loadCore()]).then(
    ([m, c]) => {
      edit = m.mountEditMode({
        doc: currentSource(),
        facts: analysis?.ok && analysis.source === currentSource() ? analysis.whole : null,
        inspectAt(offset) {
          inspectRequest = { text: currentSource(), offset };
          selectStorey("all");
          const alreadyOpen = in3d();
          if (isNarrow()) mobileViews.show("3d");
          if (!isNarrow() || alreadyOpen) openTab("preview3d");
        },
        onDocChanged,
        loadSource,
        rerender: () => void render(currentSource()),
        flash,
        mobileViews,
        gutterFor,
        sharedSrc: c.sharedSrc,
        builtIns: planData?.builtIns,
        marks: markCtx,
      });
      if (rerender) void render(currentSource());
      return edit;
    },
    (err: unknown) => {
      editP = undefined; // a failed chunk load is retried on the next entry
      flash(`The editor did not load (${(err as { message?: string })?.message ?? err}). Reload the page to try again`);
      return undefined;
    },
  );
  return editP;
}

function enterEdit(): Promise<EditMode | undefined> {
  if (!editing) setMode(true);
  standDownNudge("editor");
  // On a phone, Source is the code screen (the drawing is the other one).
  if (isNarrow()) mobileViews.show("code");
  return ensureEditor();
}

function leaveEdit() {
  setMode(false);
  // Facts and Checks are edit mode's tabs: leave on the drawing (or on the 3D preview, if on screen).
  mobileViews.show(activeTab() === "preview3d" ? "3d" : "plan");
}

/** Where the first error of the plan on screen starts (a UTF-16 offset), for "Show in source". */
let firstErrorAt: number | undefined;
/** A broken plan's notice in view mode: open the source with the caret on its first error; on a
 *  phone, the Checks view, where the diagnostics are. */
async function showInSource() {
  const e = await enterEdit();
  if (isNarrow()) mobileViews.show("checks");
  if (e && firstErrorAt !== undefined) e.jumpToOffset(firstErrorAt);
}

let pngRequested = false;
const shell = mountShell({
  isEditing: () => editing,
  editorMounted: () => edit !== undefined,
  enterEdit,
  leaveEdit,
  whenReady: () => up(),
  cancelPendingPng: () => {
    pngRequested = false;
  },
  getSource: () => currentSource(),
  wireChatLinks: (links, copy) =>
    void up().then(() => {
      actions?.addChatLinks(links);
      if (copy) actions?.warmOnApproach(copy);
    }),
  prepareChat: () => void up().then(() => actions?.prepareChat()),
  copyForLlm: () => void actions?.copyForLlm(),
});
// Share → Export → GLB's note, from the one home of its words.
fillGlbNote(document.getElementById("glbNote")!);
shell.setMode(editing);
// The one quiet hint (nudge.ts), "Change a number and watch it redraw", after the third plan switch
// or the first knob let go; it stands down once the sheet or the editor has been opened in this load
// (a page opened on the editor included), and opening either takes down a hint on screen.
// It is the stage notice, with an "Edit this plan" action.
let nudgeAction: NoticeAction | undefined;
const nudge = mountNudge(
  () => void enterEdit(),
  (msg, action, ms) => {
    nudgeAction = action;
    flash(msg, { action, ms });
  },
);
if (editing) nudge.editorOpened();
/** First-visit knobs tip (RM9.238): wired in `start` once eligibility is known. */
let knobsTip: KnobsTip | undefined;
/** The sheet or the editor opened: the hint stands down, and one on screen goes (nudge.ts). */
function standDownNudge(by: "sheet" | "editor") {
  if (by === "sheet") nudge.sheetOpened();
  else nudge.editorOpened();
  knobsTip?.dismiss();
  if (flashOn && nudgeAction && flashAction === nudgeAction) {
    endFlash();
    paintStatus();
  }
}
shell.onMakeOwnOpen(() => standDownNudge("sheet"));

const previewCtl = createPreview({
  viewport: pzViewport,
  stage: pzStage,
  toolbar: pzToolbar,
  getRooms: () => lastSummary?.rooms ?? [],
  getSummary: () => lastSummary,
  factsState: () => (factsOf ? undefined : factsOwed),
  isEditing: () => editing && edit !== undefined,
  roomSource: (shape) => edit?.roomSource(shape),
  jumpToOffset,
  pick: pickSpan,
  onPathsChange: () => redraw(),
});
/** What `#planData` holds (scripts/gen-static.mjs, card MP5), beside the built-in drawing. */
interface BuiltInPlan {
  source: string;
  hasImports: boolean;
  summary: SceneSummary;
  /** The warnings its compile reports: the status the live render would rest on. */
  warnings: number;
  /**
   * A plan with storeys: each storey's number and name (card SR4c). The drawing and `summary` are
   * the lowest storey's, the one the live render shows first; absent for a single-storey plan.
   */
  pages?: LevelPage[];
  /** What its knobs are read from, as a render sends it (`CompileResult.knobPlan`, card RM9.875). */
  knobPlan?: PlanNode;
  /** Every deferred plan's fingerprint (`#planData`, card SR4c): basename → `sourceDigest`. */
  builtIns?: Record<string, string>;
}
/**
 * The plan built into the page: its source, describe() and warning count. Null on the dev server,
 * where gen-static has not run (the element then holds its slot, no plan).
 */
const planData: BuiltInPlan | null = (() => {
  try {
    const data = JSON.parse(document.getElementById("planData")?.textContent ?? "") as Partial<BuiltInPlan>;
    return typeof data.source === "string" && data.summary && typeof data.warnings === "number"
      ? (data as BuiltInPlan)
      : null;
  } catch {
    return null;
  }
})();
// A returning visitor whose autosaved draft is the built-in plan word for word, with no `#z=`/
// `#src=` plan and no saved theme, opens on exactly the built-in drawing: the head script could not
// tell (it runs before the plan's data is parsed), so its `pg-other` is taken back here. The a11y
// switch and Paths are never restored (`autocomplete="off"`, no storage key); a storey is (`choose`).
if (
  root.classList.contains("pg-other") &&
  planData &&
  !/[#&](?:z|src)=/.test(location.hash) &&
  !readStr(KEYS.theme) &&
  readStr(KEYS.source) === planData.source
)
  root.classList.remove("pg-other");
// The drawing built into the page pans and zooms at once, before the compiler is in — unless
// this visit opens another plan (the head script's `pg-other`), which hides it until compiled.
const adoptedBuiltIn = !root.classList.contains("pg-other") && previewCtl.adopt();

// The plan's knobs (knobs-panel.ts): a slider per top-level numeric `let`, over the drawing. A
// value is tried through `render`, which keeps the last good drawing when it does not compile.
const knobsPanel = mountKnobsPanel({
  viewport: pzViewport,
  getSource: () => currentSource(),
  // A knob being dragged redraws the plan, but Checks and the 3D preview wait for it to be let go
  // (`keepKnob`). Its compile runs in the worker like any render's (card MP8); the panel acts on
  // the verdict when it lands (a value that does not compile snaps back, and what waited for the
  // knob is of that plan again at once: Checks had said it does not compile).
  // On the built-in plan the first move is the use that brings the app up; undefined when it does not come.
  tryRender: async (source, back) => {
    if (!back) cancelPick();
    if (!isUp) {
      await up();
      if (!isUp) return undefined;
    }
    return back && settledWanted() ? render(source) : renderKnob(source);
  },
  commit: keepKnob,
  flash,
});

/** Whether something on screen waits for a knob to be let go: Checks, or the 3D preview. */
function settledWanted(): boolean {
  return reviewWanted() || in3d();
}

/**
 * Keep a source a knob made, which has just compiled. With no editor it is the document at once,
 * and once the slider is let go (`final`) the draft, the hash and the plan's name follow, as they
 * do for an edit; the drawing has followed all along. With the editor open the editor is the
 * document, and it takes the new text on release, as one undo step; its change listener then
 * saves the draft, moves the hash and renames the plan.
 */
function keepKnob(source: string, final: boolean) {
  // The knob's source is the document now: a plan switch's debounced render (`onDocChanged`) of the
  // plan before it must neither redraw nor save over it. A save that cancels is made here, of the
  // document as it stood before this move: a reload before the slider is let go opens that plan,
  // not the one before it (card RM2.1b).
  clearTimeout(debounce);
  docRenders++;
  if (debounce && (edit || !final)) saveDoc(currentSource()); // view mode's release saves its own below
  if (final) {
    nudge.knobReleased();
    knobsTip?.dismiss();
  }
  if (edit) {
    if (!final) return;
    edit.setDoc(source);
    // The text may be the one the editor had, and then no change of it renders.
    if (settledWanted()) void render(source);
    return;
  }
  doc = source;
  if (finishPanel) finishPanel.hidden = true;
  actions?.sourceChanged();
  if (!final) return;
  // Let go: Checks and the 3D preview catch up with the plan the knob left (the drag drew it
  // without the rings, and left the 3D preview where it was).
  if (settledWanted()) void render(source);
  saveDoc(source); // no longer the example word for word: "Edited plan"
}

// The storey switcher sits on the STAGE, under the Plan | 3D switch, in both modes and over every
// tab (ruling PG-D3), so it is visible and operable whatever is on screen — the storey it picks
// drives every view. ONE control for one piece of state: a second copy would be two things to keep
// in sync. The 3D preview leaves out the package's own "Storeys shown" cut-away, so over the 3D
// preview the switcher also offers "All" (card PG5b): the combined view of every storey, which is
// no storey picked. The drawing is one storey's sheet, with no combined state, so it has no "All";
// it stays on the storey last picked (`lastPicked`), else the lowest.
function selectStorey(level: number | "all", follow = false) {
  if (follow && level !== "all") {
    if (lastPages && level !== activeLevel) {
      lastPicked = level;
      redraw();
    }
    return;
  }
  fitOnLanding = undefined; // the visitor's own pick: a "Plan" still waiting for its storey is let go
  const next = level === "all" ? null : level;
  if (selectedLevel === next) return;
  selectedLevel = next;
  if (next !== null) lastPicked = next;
  // The view keeps every plan point where it is (card RM9.214, `show`).
  redraw();
}
const levelSwitch = mountLevelSwitcher({ el: storeysEl, onChange: selectStorey });

/** The 3D preview's combined view is on screen: all storeys, none picked (the facts say so). */
const showingAll = () => in3d() && selectedLevel === null && (lastPages?.length ?? 0) > 1;

/**
 * What the last render's compile said about its source: `describe()` of the whole plan and, in edit
 * mode, `lint()` (both run with the compile, in the worker). A view change that only re-narrows the
 * facts (into or out of the 3D preview's combined view) reads it again instead of describing anew.
 * `whole` is null while that drawing's facts are owed: `describe()` had not loaded when it was made.
 */
let analysis:
  | { seq: number; source: string; ok: boolean; whole: SceneSummary | null; lint: LintedPlan | null }
  | undefined;
/** The facts of the drawing on screen are still to come, or did not; undefined once they are in. */
let factsOwed: "pending" | "failed" | undefined;
/** `html[data-facts]` says so too: the e2e specs' `waitForPlan` waits for "pending" to go. */
function setFactsOwed(state: typeof factsOwed) {
  factsOwed = state;
  if (state) root.dataset.facts = state;
  else delete root.dataset.facts;
}

/** Update the facts strip (and, in edit mode, the Facts and Checks tabs) for the last render. */
function updateAnalysis() {
  if (!analysis) return;
  const { source, ok, whole, lint } = analysis;
  if (!whole || !core) {
    const all = showingAll();
    // Facts on screen of this very plan and storey (the built-in plan's, at its first use) stand.
    const same = ok && factsOf?.source === source && factsOf.level === activeLevel && factsOf.all === all;
    if (!same) {
      factsOf = undefined;
      if (ok) lastSummary = null; // a new drawing whose facts are not in yet
      renderFactsOwed(factsEl, ok, source, activeLevel, all ? lastPages!.length : 0, factsOwed === "failed");
    }
    // The editor's own renders wait for `describe()`; without it, its other panels still follow.
    if (factsOwed === "failed" || lint) edit?.updatePanels(source, ok, null, activeLevel, lint);
    previewCtl.factsChanged();
    return;
  }
  // The panels report the storey on screen. `describeLevel` is the CORE's narrowing —
  // the same function behind `arch describe --level N` — so the playground and the CLI
  // cannot disagree about what one floor's facts are. A single-storey plan never gets
  // here with a level, and `activeLevel === null` leaves the summary untouched.
  const summary = activeLevel === null ? whole : core.describeLevel(whole, activeLevel);
  // On error the stage keeps the last good drawing. Keep its rooms clickable too.
  if (ok) lastSummary = summary;
  factsOf = { source, level: activeLevel, all: showingAll() };
  // Under the 3D preview's combined view the facts line is every storey's, added up: describe()'s
  // own totals are the lowest storey's, so the line would otherwise say "level 1" under a building.
  renderFacts(factsEl, summary, ok, source, activeLevel, showingAll() ? whole.levels : undefined);
  // Describe (the Facts tab) and Lint (the Checks tab) are edit mode's (edit-mode.ts): a visit that
  // never opens the editor never runs `lint()`.
  edit?.updatePanels(source, ok, summary, activeLevel, lint, whole);
  previewCtl.factsChanged();
}

/** A drawing landed without its facts: fetch `describe()`'s chunk, and have the compile job send them. */
function loadFacts(seq: number) {
  void loadCore().then(
    (m) => compiler?.describeFrom(m.DESCRIBE_URL),
    (err: unknown) => {
      console.warn("describe() did not load:", err);
      factsLanded(seq, null);
    },
  );
}

/**
 * The facts the drawing on screen owed (`CompileResult.whole` null) are in: the facts line, the rooms'
 * facts, the knobs' figures and the Paths layer follow, for the storey on screen now. Null: they could not be
 * had, so the facts line says so, the drawing stays, and the next render asks again. Of any other
 * drawing they are dropped.
 *
 * An accessible drawing that owes its facts has an empty `<desc>` too, in the stage and in every export:
 * it is drawn again with its caption, or the status says that the caption did not load.
 */
function factsLanded(seq: number, facts: PlanFacts | null) {
  if (!analysis || analysis.whole || analysis.seq !== seq || seq !== renderSeq) return;
  setFactsOwed(facts ? undefined : "failed");
  if (facts) analysis.whole = facts.whole;
  else onScreen = undefined; // asked for again, it compiles again
  updateAnalysis();
  if (!lastGood || lastGood.req.seq !== seq) return;
  if (lastGood.req.accessible && facts) {
    onScreen = undefined; // the drawing on screen is not what its request asked for
    void render(analysis.source); // with the walks, the rooms' facts and the knobs' figures
    return;
  }
  if (lastGood.siteWarning) {
    // A conditional site keep may have been skipped. Only the same drawing's facts can clear it.
    lastGood.siteWarning = jobs!.siteNotice(lastGood, facts?.whole);
    if (lastGood.siteWarning) setStatus("err", lastGood.siteWarning);
    else setStatus("ok", okStatus(lastGood.warnings));
  } else if (!facts && lastGood.req.accessible) setStatus("err", jobs!.NO_CAPTION);
  knobsPanel.facts(analysis.source, facts?.whole);
  if (!facts && lastGood.req.paths) flash(jobs!.NO_PATHS);
  if (facts?.paths) {
    lastPaths = facts.paths;
    const reason = core?.emptyPathsReason(lastSummary);
    if (reason && statusState !== "err") setStatus("paths", reason);
    // The same drawing with its walks: the view, and what is open over it, stay as they are.
    previewCtl.show(displayed(lastSvg, lastGood.req, false), false, false);
    if (checksOn) checks?.shown();
    const { source } = analysis;
    if (!in3d()) void preview3d?.then((p) => p?.locate(source, activeLevel));
  }
}

/** The Paths layer's drawing of the last good render (undefined: none asked for, or still owed). */
let lastPaths: CompileResult["paths"];

/**
 * What the stage shows of the storey drawing `pageSvg`: under Paths, that storey of the overlay's
 * drawing (reading its `.svg` would draw page 1's circulation over whatever storey is selected).
 *
 * Checks: the review rings over the drawing on screen, and their list (over the drawing in view
 * mode; in edit mode the Checks tab, which lists them whether or not they are drawn). Like the
 * Paths overlay the rings are never in `lastSvg`, which every export reads, so a download is the
 * same with Checks on or off. A knob mid-drag draws without them: the review runs once, when the
 * knob is let go.
 */
function displayed(pageSvg: string, req: CompileRequest, knobMoving: boolean): string {
  const { source, files } = req;
  const drawn = lastPaths ? (selectPage(lastPaths.pages, activeLevel)?.svg ?? lastPaths.svg) : pageSvg;
  if (checks && reviewWanted()) {
    if (knobMoving) checks.pending();
    else {
      const ringed = checks.overlay(drawn, source, activeLevel, files);
      if (checksOn) return ringed;
    }
  } else checks?.unreviewed({ source, level: activeLevel, files });
  return drawn;
}

/**
 * The storey the switcher underlines: the one on screen. Every tab shows `activeLevel` (the storey
 * last picked, else the lowest) except the 3D preview, which shows all storeys combined while none
 * is picked, so there, with no pick, "All" is pressed (`null`).
 */
function shownLevel(): number | null {
  return showingAll() ? null : activeLevel;
}

const previewLevel = () => (selectedLevel === null ? null : activeLevel);
const getLinkLevel = () => linkLevel(lastPages, selectedLevel, lastPicked, in3d());
function syncStoreys() {
  levelSwitch.set(lastPages, shownLevel(), in3d());
  syncLinkNote();
}
/**
 * The address bar names the storey on screen (RM9.352), as a copied full link does, so a reload
 * stays on it. It never gains the source: an address without one (a saved draft reopened) also notes
 * in this history entry which source the storey was picked on, and `choose` reads it for no other.
 */
function syncAddress() {
  const href = withLinkLevel(location.href, getLinkLevel() ?? null);
  if (href === location.href) return;
  const levelOf = currentSource();
  window.history.replaceState(levelOf === openedDraft ? { levelOf } : null, "", href);
}
function syncLinkNote() {
  const note = document.getElementById("linkLevel")!;
  note.textContent = linkLevelNote(lastPages && lastPages.length > 1 ? shownLevel() : undefined);
  note.hidden = !note.textContent;
}

/** The resting status of a plan that compiles: its warnings counted, else "ready". */
const okStatus = (warnings: number): string => (warnings ? `${warnings} warning${warnings > 1 ? "s" : ""}` : "ready");

/** The sequence number of the newest render request (compile-worker.ts drops older replies). */
let renderSeq = 0;
/** A render asked for a re-fit (a new plan) that a newer request superseded: the newer one fits. */
let refitPending = false;
/** What settled a render: the verdict of the drawing that landed, and that drawing's request. */
interface Landed {
  /** A failed reader leaves the old drawing up, but this text still needs saving. */
  missingOpening?: string;
  ok: boolean;
  seq: number;
}
/** Settled once the drawing is of that render's request or a newer one. */
const renderWaiters: { seq: number; resolve: (landed: Landed) => void }[] = [];
/** The request in the worker, so a render of exactly the same request rides on it (`request`). */
let inFlight: { key: string; seq: number; done: Promise<Landed> } | undefined;
/**
 * The request whose drawing is on screen, complete (not a knob mid-drag's, which leaves Checks
 * and the 3D preview behind), and its verdict: a render asked for that very request again, with
 * nothing newer asked for, compiles nothing (card MP9: a plan switch's own render and its
 * debounced one). Cleared by anything that leaves the screen other than that render left it.
 */
let onScreen: { key: string; seq: number; ok: boolean } | undefined;
/** Only the latest pick can replace the drawing, even if the same card was picked twice. */
let pendingPick: { before: typeof gallery.current } | undefined;
function cancelPick() {
  if (!pendingPick) return;
  const { label, neutral } = pendingPick.before;
  pendingPick = undefined;
  markPlan(label, neutral);
  paintRendering();
}

/**
 * `html[data-rendering]` while a render is on its way (a compile in the worker, or a plan picked
 * that has yet to compile): what is on screen is not yet the plan asked for. The e2e specs'
 * `waitForPlan` waits for it to go, as a render on the page was over before anything else ran.
 */
function paintRendering() {
  if (renderWaiters.length > 0 || pendingPick) root.dataset.rendering = "";
  else delete root.dataset.rendering;
}

/**
 * The editor's lint gutter (arch-language.js `archLinter`) asks for a document's diagnostics; they
 * come with that document's render (`CompileResult.gutter`), so the gutter compiles nothing on the
 * page. A request for a document no render will draw any more (it has changed since) gets none:
 * CodeMirror drops a lint result for a document that has changed anyway.
 */
let lastGutter: { source: string; diags: readonly Diagnostic[] } | undefined;
let gutterWaits: { text: string; resolve: (d: readonly Diagnostic[]) => void }[] = [];
function gutterFor(text: string): Promise<readonly Diagnostic[]> {
  if (lastGutter?.source === text) return Promise.resolve(lastGutter.diags);
  return new Promise((resolve) => gutterWaits.push({ text, resolve }));
}
function gutterReady(source: string, diags: readonly Diagnostic[]) {
  lastGutter = { source, diags };
  const current = currentSource();
  const waiting = gutterWaits;
  gutterWaits = [];
  for (const w of waiting) {
    if (w.text === source) w.resolve(diags);
    else if (w.text !== current)
      w.resolve([]); // stale: the editor has moved on
    else gutterWaits.push(w);
  }
}

/** The storey the 3D inspector's "Plan" picked is still to land: its sheet is fitted when it does,
 *  unless the visitor picks a storey or another plan is opened first. */
let fitOnLanding: number | undefined;

/** The plan on `paper` last opened, whose drawing's box the worker is measuring (card SR4c). */
let framing: { seq: number; source: string } | undefined;

/**
 * The worker measured the drawing's box of a plan on `paper` that was opened (card SR4c, the
 * coordinator's ruling on M2): frame the storey on screen's, unless another plan was opened or the
 * plan was edited since (`framing`, `shownOnStage`). The preview glides there only while the
 * visitor has not moved the view (pan-zoom `setFrame`).
 */
function framePlan(seq: number, frames: DrawingFrame[]): void {
  if (!framing || framing.seq !== seq || shownOnStage?.source !== framing.source) return;
  framing = undefined;
  const frame = frames.find((f) => f.level === activeLevel) ?? frames[0];
  if (frame) previewCtl.setFrame(frame.viewBox);
}

/** The reader may arrive between the timeout and the worker's reply. Wait for that drawing
 * before checking it again, and never redraw over a subsequent request or a pending edit. */
async function siteReady(seq: number) {
  if (inFlight?.seq === seq) await inFlight.done;
  if (seq === renderSeq && lastGood?.req.seq === seq && lastGood.siteWarning && currentSource() === lastGood.req.source)
    void render(lastGood.req.source);
}

/** A render request for `source` with the settings on screen now. */
function renderRequest(source: string): CompileRequest {
  // Lint is edit mode's: a visit that never opens the editor never runs `lint()`, nor loads its code
  // (card 3.19b: the job loads it from the URL edit mode gives, with the editor's first request).
  const profile = edit ? ((document.getElementById("lintProfile") as HTMLSelectElement | null)?.value ?? "") : null;
  const req: CompileRequest = {
    seq: ++renderSeq,
    source,
    theme: themeSelect.value,
    accessible: accessibleToggle?.checked === true,
    paths: previewCtl.pathsEnabled(),
    lintProfile: profile,
  };
  if (edit) req.lintUrl = edit.lintUrl;
  if (core) req.describeUrl = core.DESCRIBE_URL;
  return req;
}

/**
 * Compile and show `source` (card MP6: in the worker, so the page never waits on the compiler);
 * settles with whether it compiled without errors (else the last good drawing stays), once the
 * drawing is of this request or a newer one. A reply to an older request than the newest is
 * dropped, so the last edit always wins and an older drawing never flashes over a newer one.
 */
function render(source: string, refit = false): Promise<boolean> {
  return request(source, refit, false).then((landed) => landed.ok);
}

/**
 * Compile and show `source` for a knob being dragged (card MP8): in the worker like any render,
 * drawn without the Checks rings and leaving the 3D preview where it is (`keepKnob` catches them
 * up on release). Settles with this request's own verdict, or null when another request's drawing
 * landed instead (a newer move, an edit, a plan picked): that verdict is not this value's.
 */
function renderKnob(source: string): Promise<boolean | null> {
  return request(source, false, true).then((landed) => (landed.seq === landed.own ? landed.ok : null));
}

/** `render` and `renderKnob`: ask for a drawing, unless it is the one on screen or in the worker. */
function request(source: string, refit: boolean, knobMoving: boolean): Promise<Landed & { own: number }> {
  if (!jobs || !compiler) return Promise.resolve({ ok: false, seq: -1, own: 0 }); // boot renders once it is in
  const key = renderKey(source, knobMoving);
  // The drawing on screen is this request's, complete, and nothing newer has been asked for: its
  // verdict stands, and nothing is compiled (card MP9). A re-fit is never answered from the
  // screen: a request for one compiles, as a new plan does, and is fitted when it lands.
  if (!refit && onScreen?.key === key && onScreen.seq === renderSeq && !inFlight) {
    const { ok, seq } = onScreen;
    return Promise.resolve({ ok, seq, own: seq });
  }
  if (refit) refitPending = true; // whichever result lands next is the new plan's, and fits it
  // The same request as the one in the worker (the debounced render a plan switch also schedules,
  // when the first has not landed yet): its result is this one's, so it is not compiled twice.
  if (inFlight?.key === key) {
    const { seq: own, done } = inFlight;
    return done.then((landed) => ({ ...landed, own }));
  }
  const req = renderRequest(source);
  // A new plan (a re-fit, this one or one still owed): on `paper`, the worker also measures its
  // drawing's box, framed once it arrives (card SR4c). An edit never asks, so it never re-frames.
  if (refitPending) req.frame = true;
  const done = new Promise<Landed>((resolve) => {
    renderWaiters.push({ seq: req.seq, resolve });
  });
  paintRendering();
  const mine = { key, seq: req.seq, done };
  inFlight = mine;
  void answer(req).then(
    (result) => {
      if (inFlight === mine) inFlight = undefined;
      if (result && req.seq === renderSeq) show(req, result, knobMoving, key);
    },
    (err: unknown) => {
      if (inFlight === mine) inFlight = undefined;
      renderFailed(req, err);
    },
  );
  return done.then((landed) => ({ ...landed, own: req.seq }));
}

/**
 * What the compiler makes of `req`. An accessible drawing's caption is in `describe()`'s chunk, which the
 * switch may ask for before it is in: it is waited for, but no load is waited for longer than
 * `DESCRIBE_WAIT_MS` in all. A load that is late or fails draws without the caption, which then follows
 * (`factsLanded`).
 */
async function answer(req: CompileRequest): Promise<CompileResult | null> {
  // What Copy and Download give until then is the drawing on screen, so it is said to be on its way.
  if (req.accessible && lastGood && !analysis?.whole) setStatus("busy", "Adding the description to the drawing…");
  if (req.accessible && !core) {
    const { soon, DESCRIBE_WAIT_MS } = jobs!;
    const load = loadCore();
    const loaded = await soon(load, Math.max(0, coreAsked + DESCRIBE_WAIT_MS - performance.now()));
    if (req.seq !== renderSeq) return null; // a newer request was made while it loaded
    if (loaded) req.describeUrl = loaded.DESCRIBE_URL;
  }
  return compiler!.run(req);
}

/**
 * A render whose job threw (on the page, the worker having failed): every render waiting on it
 * is over, not compiled, so nothing (a boot, `data-rendering`) waits for ever; the last good
 * drawing stays, and the status says what happened.
 */
function renderFailed(req: CompileRequest, err: unknown) {
  onScreen = undefined; // the status is no longer the drawing's verdict
  const missingOpening = jobs && err === jobs.OPENING_FAILED ? req.source : undefined;
  while (renderWaiters.length > 0 && renderWaiters[0]!.seq <= req.seq)
    renderWaiters.shift()!.resolve({ ok: false, seq: req.seq, missingOpening });
  paintRendering();
  clearTimeout(busyTimer); // a boot's "Compiling…" is over too
  if (req.seq === renderSeq) {
    if (lastGood || adoptedBuiltIn) root.dataset.stale = "";
    setStatus(
      "err",
      missingOpening ? jobs!.OPENING_FAILED.message : "The compiler failed on this plan — try again or reload",
    );
    checks?.unchecked("compiler");
    edit?.compileFailed();
    // The 3D tab cannot mark a plan as the last good one, as the drawing can: it says what is missing (RM9.898).
    if (missingOpening !== undefined && in3d())
      void preview3d?.then((p) => p?.failed(missingOpening, previewLevel(), jobs!.OPENING_FAILED.message));
  }
  // The drawing that stays may still have been owed its facts, which a newer request ends.
  if (analysis && !analysis.whole && req.seq === renderSeq) {
    setFactsOwed("failed");
    updateAnalysis();
  }
  console.warn("A render did not compile:", err);
}

/** Everything a render depends on: two requests with one key are one render. */
function renderKey(source: string, knobMoving: boolean): string {
  return JSON.stringify([source, renderState(), knobMoving]);
}

/** What else a render's drawing and panels depend on besides its request (`render`'s key). */
function renderState(): unknown[] {
  return [
    themeSelect.value,
    accessibleToggle?.checked === true,
    previewCtl.pathsEnabled(),
    edit ? ((document.getElementById("lintProfile") as HTMLSelectElement | null)?.value ?? "") : null,
    selectedLevel,
    lastPicked,
    editing,
    activeTab(),
    checksOn,
    checks !== undefined,
  ];
}

/**
 * Show a render's result (`request`, whose key it was); whether it compiled without errors. A
 * knob mid-drag's drawing is not complete (no Checks rings, the 3D preview left behind), so it is
 * not remembered as the drawing on screen (`onScreen`).
 */
function show(req: CompileRequest, result: CompileResult, knobMoving: boolean, key: string): boolean {
  const { source } = req;
  const refit = refitPending;
  const levelWas = activeLevel; // the storey of the drawing on the stage
  // Every render waiting on this request or an older one is over: the drawing is at least theirs.
  const ok = result.errors.length === 0;
  // An import that was not read may be a library that failed to load: the same source asks again.
  const unread = result.diagnostics.filter((d) => d.code === "E_IMPORT_NOT_FOUND");
  const noLibrary = unread.length > 0 && !req.files;
  // A new plan whose library did not load is still to be fitted, when it is asked for again.
  refitPending = refit && noLibrary;
  // Something it depends on changed on the way (the Checks tab left): it lands as things are now, so
  // it is not what the request, asked again, would show.
  const asAsked = key === renderKey(source, knobMoving);
  const siteWarning = jobs!.siteNotice(result, result.whole);
  onScreen = knobMoving || unread.length > 0 || siteWarning || !asAsked ? undefined : { key, seq: req.seq, ok };
  // In the order they were made, so what each does next happens in that order too.
  while (renderWaiters.length > 0 && renderWaiters[0]!.seq <= req.seq)
    renderWaiters.shift()!.resolve({ ok, seq: req.seq });
  paintRendering();
  root.dataset.compiler = compiler?.where() ?? "page";
  if (result.gutter) gutterReady(source, result.gutter);
  const { svg, errors, diagnostics, pages } = result;
  // The 3D preview draws the core's light drawing: this compile is that drawing unless a theme
  // overrides it, so it is handed over and the tab does not compile the source a second time.
  lastDrawn = req.theme ? undefined : { source, drawn: { svg, pages, errors } };
  // `pages` exists ONLY for a plan with `level` blocks; a single-storey plan has no such
  // key, `selectPage` returns undefined for it, and everything below takes the exact
  // path it always took — the drawing, the exports and the panels are all unmoved.
  //
  // It is also absent while the source does not compile, so the switcher is rebuilt only
  // on a GOOD compile — same doctrine as the preview below, which keeps the last good
  // drawing. Otherwise a half-typed statement would blink the storey buttons away and
  // back under a drawing that never changed.
  // The drawing is one storey: the one picked, else (under "All") the one last picked, else the lowest.
  const page = ok ? selectPage(pages, selectedLevel ?? lastPicked) : undefined;
  if (ok) {
    activeLevel = page?.level ?? null;
    lastPages = pages;
    syncStoreys();
  }
  // The 3D preview follows the editor only while its tab is open (and once loaded).
  // The storey it shows is the switcher's explicit selection (none = the combined view). A new
  // plan (a document replaced, `refit`: the gallery, a snapshot) opens on its end frame,
  // as the tab does (card X5); an edit goes on from where the view was. A knob being dragged
  // waits: the 3D preview is rebuilt once it is let go (`keepKnob`).
  if (preview3d && in3d() && !knobMoving)
    void preview3d.then((p) =>
      refit ? p?.show(source, previewLevel(), drawnFor(source)) : p?.update(source, previewLevel(), drawnFor(source)),
    );
  if (analysis?.source !== source || levelWas !== activeLevel) statusDismissed = false;
  analysis = { seq: req.seq, source, ok, whole: result.whole, lint: null };
  if (result.lint) analysis.lint = { diagnostics: result.lint, profile: req.lintProfile! };
  setFactsOwed(result.whole ? undefined : "pending");
  updateAnalysis();
  if (!result.whole) loadFacts(req.seq);
  // Like the 3D preview, the takeoff follows the editor and the storey only while its tab is open.
  if (takeoff && factsView.classList.contains("active")) void takeoff.then((p) => p?.update(source, activeLevel));
  // The diagnostics drawer, its phone count and a live Intent verdict are edit mode's.
  edit?.afterCompile(source, diagnostics, result.fittedSheet);
  // Counted once the editor is still (telemetry.ts debounces); a knob mid-drag is not a compile yet.
  if (!knobMoving)
    track((t) =>
      t.pageEvents().compiled(
        ok ? "ok" : "error",
        diagnostics.map((d) => d.code),
      ),
    );
  clearTimeout(busyTimer);
  if (!ok) {
    // In view mode the diagnostics are out of sight: the notice's "Show in source" goes to them.
    firstErrorAt = diagnostics.find((d) => d.severity === "error")?.span?.start;
    const hasDrawing = adoptedBuiltIn || lastGood !== null;
    setStatus("err", compileErrorStatus(errors.length, hasDrawing), true);
    knobsPanel.refresh(); // a document that does not compile has no knobs to move
    // The drawing on screen is the last good plan's: it dims (`data-stale`, after a moment, so a
    // half-typed statement does not flicker it), and so does a Checks list of it.
    if (hasDrawing) root.dataset.stale = "";
    // An import with no library to read it from: the library did not load, whatever the plan is.
    if (noLibrary) checks?.unchecked("library");
    else
      checks?.broken(
        refit || !lastGood
          ? undefined
          : { source: lastGood.req.source, level: lastGood.level, files: lastGood.req.files },
        unread.map((d) => d.message),
      );
    return false; // keep last good preview
  }
  delete root.dataset.stale;
  // Missing checks take precedence over a pending caption or an empty Paths overlay.
  const reason = result.paths && core?.emptyPathsReason(lastSummary);
  const warnings = diagnostics.filter((d) => d.severity === "warning").length;
  if (siteWarning) setStatus("err", siteWarning);
  else if (req.accessible && !result.whole) setStatus("busy", "The drawing's description is still loading…");
  else if (reason) setStatus("paths", reason);
  else setStatus("ok", okStatus(warnings));
  if (pendingLinkLevel !== null) {
    if (pendingLinkLevel !== activeLevel)
      flash(
        `This link's storey L${pendingLinkLevel} isn't in this plan. Showing ${activeLevel === null ? "the only page" : `L${activeLevel}`}.`,
      );
    pendingLinkLevel = null;
  }
  syncAddress();
  // The export SVG (lastSvg) is always overlay-free; the "Paths" toggle's drawing is a second
  // compile with the circulation overlay (made with this one, or following it: `factsLanded`) for the
  // on-screen preview only, so downloads/copies never carry it (matching how annotate is stripped for export).
  const pageSvg = page ? page.svg : svg;
  lastPaths = result.paths;
  const displaySvg = displayed(pageSvg, req, knobMoving);
  // Another plan, or another storey, fades in (M14/M15); the first drawing of the visit (it takes over
  // the one built into the page) and every recompile of the plan on screen never do.
  const fade =
    shownOnStage !== undefined && (refit ? source !== shownOnStage.source : activeLevel !== shownOnStage.level);
  // Another storey of the plan on screen (the built-in drawing's first render among them) is laid
  // under the view, so a stair and the walls around it stay where they were (card RM9.214).
  // Only over a drawing this visit has shown: the built-in one a link or a draft hid was never on screen.
  const storey = !refit && levelWas !== activeLevel && (shownOnStage !== undefined || adoptedBuiltIn);
  // An open room card checks this drawing's source as show() refreshes it.
  shownOnStage = {
    source,
    level: activeLevel,
    hasImports: result.hasImports,
    localSpans: result.localSpans?.get(activeLevel),
    wallRanges: result.wallRanges,
    openingUrl: req.openingUrl,
  };
  previewCtl.show(displaySvg, refit, fade, storey);
  // The 3D inspector's "Plan" asked for this storey fitted (`plan`): the sheet now on the stage.
  if (fitOnLanding === activeLevel) {
    previewCtl.fit();
    fitOnLanding = undefined;
  }
  if (!in3d()) void preview3d?.then((p) => p?.locate(source, activeLevel));
  // A plan on `paper` just opened: its drawing's box follows from the worker (`framePlan`).
  framing = refit && result.onPaper ? { seq: req.seq, source } : undefined;
  if (checksOn) checks?.shown();
  lastSvg = pageSvg;
  // Optional prefetch only after the first drawing has reached the stage.
  if (!lastGood && !req.openingUrl) warmOpenings();
  lastGood = { req, level: activeLevel, warnings, unchecked: result.unchecked, siteWarning };
  // The knobs read the parse's top-level statements and grid, which is all `knobPlan` carries.
  // The facts of the one-storey plan built into the page are there already.
  const builtIn = planData?.source === source && !planData.pages ? planData.summary : undefined;
  knobsPanel.sync(source, result.knobPlan as PlanNode | undefined, result.whole ?? builtIn);
  // The tip is about the plan a first visit opens (RM9.238): any other drawing ends it.
  if (planData && source !== planData.source) knobsTip?.dismiss();
  return true;
}

/**
 * Redraw the plan on screen for a changed view setting (the theme, a11y, Paths, a storey). Before
 * the app is up that is a use like any other: it brings the app up, whose first render draws the
 * settings as they are by then.
 */
function redraw() {
  if (isUp) void render(currentSource());
  else void up();
}

// ---- Checks (card P6): the review rings `arch preview --review` draws, over the drawing ----
// A layer of the drawing (ruling PG-D3): a pressed-state toggle on the stage's toolbar, beside Paths,
// which leaves with the drawing when the 3D preview is on screen (the rings are 2D only). Off on
// every visit (not persisted). Its findings list floats over the drawing in view mode while the
// rings are on; in edit mode it is the first section of the Checks tab. The panel and the review
// code load on the first switch-on, or on the Checks tab's first open in edit mode.
const checksBtn = document.getElementById("checks") as HTMLButtonElement;
let checksOn = false;
let checks: ChecksPanel | undefined;
let checksP: Promise<ChecksPanel | undefined> | undefined;
/** Whether the review runs: the rings are on, or edit mode's Checks tab (which lists it) is open. */
function reviewWanted(): boolean {
  return checksOn || (editing && activeTab() === "checks");
}
/** The findings list: in edit mode the Checks tab's, always shown there; else over the drawing. */
function placeChecks() {
  if (!checks) return;
  checks.dock(editing ? checksHost : null);
  checks.setVisible(editing || checksOn, checksOn);
}
function loadChecks(): Promise<ChecksPanel | undefined> {
  checksP ??= import("./checks-panel.js").then(
    (m) => {
      checks = m.mountChecks({
        viewport: pzViewport,
        view: previewCtl,
        stage: pzStage,
        isEditing: () => editing && edit !== undefined,
        getSource: currentSource,
        jumpToOffset,
        lintProfile: () => {
          // The Lint selector once edit mode has filled it, else the profile it will restore.
          const sel = document.getElementById("lintProfile") as HTMLSelectElement | null;
          return sel && sel.options.length > 0 ? sel.value : (readStr(KEYS.lintProfile) ?? "");
        },
        openSample: switchPlan,
      });
      placeChecks();
      return checks;
    },
    (err: unknown) => {
      checksP = undefined; // a failed chunk load is retried on the next press
      // Nothing is drawn, so the button does not say Checks is on.
      checksOn = false;
      checksBtn.setAttribute("aria-pressed", "false");
      checksBtn.classList.remove("active");
      flash(`The check for problems did not load: ${(err as { message?: string })?.message ?? err}`);
      return undefined;
    },
  );
  return checksP;
}
checksBtn.addEventListener("click", () => {
  checksOn = !checksOn;
  checksBtn.setAttribute("aria-pressed", String(checksOn));
  // Pressed, it wears the toolbar's active dress, as Paths does.
  checksBtn.classList.toggle("active", checksOn);
  placeChecks();
  void Promise.all([loadChecks(), up()]).then(() => {
    placeChecks();
    void render(currentSource());
  });
});
// Edit mode's Checks tab lists the findings whether or not the rings are drawn.
document.getElementById("tab-checks")?.addEventListener("click", () => {
  if (!editing) return;
  void Promise.all([loadChecks(), up()]).then(() => {
    if (reviewWanted()) void render(currentSource());
  });
});

// ---- 3D preview (card A5): three.js and archlang-3d load on the tab's first open, like the PDF exporter ----
let preview3d: Promise<import("./preview3d.js").Preview3d | undefined> | undefined;
let entry: import("./walk-plan.js").Entry | undefined;
let inspectRequest: { text: string; offset: number } | undefined;
const placeWalk = document.getElementById("walkFromPlan")!;
placeWalk.addEventListener("click", async () => {
  const { placeVisitor } = await import("./walk-plan.js");
  await up();
  if (activeTab() !== "preview" || shownOnStage?.source !== currentSource()) return;
  placeVisitor(placeWalk, activeLevel, (point) => {
    entry = point;
    openTab("preview3d");
  });
});
/** The editor's last compile, kept for the 3D tab (`undefined` under a theme override). */
let lastDrawn: { source: string; drawn: import("./preview3d.js").Drawn } | undefined;
const drawnFor = (source: string) => (lastDrawn?.source === source ? lastDrawn.drawn : undefined);
const plan3dPage = {
  source: currentSource,
  level: previewLevel,
  drawn: drawnFor,
  visible: in3d,
  load: loadActions,
  flash,
};
document.getElementById("tab-preview3d")?.addEventListener("click", () => {
  preview3d ??= import("./preview3d.js").then(
    (m) =>
      m.mountPreview3d(preview3dEl, selectStorey, {
        async source(text, [a, b]) {
          const editor = await enterEdit();
          if (editor?.getDoc() === text) editor.selectRange(a, b);
        },
        plan(level) {
          // Another storey lands later, laid under the view (RM9.214): fitted then, not the one it replaces.
          fitOnLanding = lastPages && level !== activeLevel ? level : undefined;
          selectStorey(level, true);
          if (isNarrow() && editing) mobileViews.show("plan");
          else openTab("preview");
          if (fitOnLanding === undefined) previewCtl.fit();
        },
      }),
    () => {
      preview3d = undefined; // a failed chunk load is retried on the next open
      failedToLoad(preview3dEl, "The 3D preview didn't load.", () => document.getElementById("tab-preview3d")?.click());
      return undefined;
    },
  );
  const shown = preview3d;
  stageSwitched(); // the knobs move over the canvas once the chunk is in
  // Opened before the first compile, it shows the plan the page boots on (and opening it is a use).
  void up().then(() => {
    const source = currentSource();
    void shown.then(async (p) => {
      const request = inspectRequest;
      inspectRequest = undefined;
      const point = entry;
      entry = undefined;
      if (!(await p?.open(source, plan3dPage))) return;
      if (request && !p!.inspectSource(request.text, request.offset))
        flash("Place the cursor on an element drawn in 3D.");
      if (point && !p!.enterAt(point)) {
        openTab("preview");
        flash("Choose open floor away from walls and furniture.");
      }
    });
  });
});

// ---- Takeoff: the core's quantities, the Facts tab's second section; its code loads on the
// tab's first open ----
let takeoff: Promise<import("./takeoff-panel.js").TakeoffPanel | undefined> | undefined;
document.getElementById("tab-facts")?.addEventListener("click", () => {
  takeoff ??= import("./takeoff-panel.js").then(
    (m) => m.mountTakeoff(takeoffEl, { flash }),
    () => {
      takeoff = undefined; // a failed chunk load is retried on the next open
      failedToLoad(takeoffEl, "The takeoff didn't load.", () => document.getElementById("tab-facts")?.click());
      return undefined;
    },
  );
  const opened = takeoff;
  void up().then(() => {
    const source = currentSource();
    void opened.then((p) => p?.update(source, activeLevel));
  });
});

let debounce: ReturnType<typeof setTimeout> | undefined;
/** Set once the header actions mount; told of every document change. */
let actions: ActionsHandle | undefined;
function onDocChanged(source: string) {
  cancelPick();
  doc = source;
  marks?.paint(); // the drawing is of the text before: no outline until it is of this one
  // The Finish log describes the document it ran on; any later change (an edit, an
  // undo, a new example) makes it stale. Finish re-shows it after its own edit.
  if (finishPanel) finishPanel.hidden = true;
  actions?.sourceChanged();
  clearTimeout(debounce);
  // Any change (an edit, a plan picked: `loadSource`) makes an earlier change's save stale at
  // once, not when its own debounce fires: a render in the worker for an edit must not save that
  // edit over a plan picked meanwhile.
  const mine = ++docRenders;
  debounce = setTimeout(() => {
    // Once the drawing is of this source (the worker's compile is in), and only for the newest
    // change: the draft, the hash and the plan's name follow what is on screen.
    void request(source, false, false).then(({ missingOpening }) => {
      if (mine !== docRenders) return; // a later change saves its own
      if (analysis?.source !== source && missingOpening !== source) return;
      saveDoc(source);
    });
  }, 250);
}
/** Save `source`: the draft, the permalink and the plan's name. No change is left waiting for its save. */
function saveDoc(source: string) {
  debounce = undefined;
  writeStr(KEYS.source, source); // autosave the working draft (restored on reload)
  void updateHash(source, () => editing, in3d, getLinkLevel); // keep the permalink in sync (compression is async)
  void syncPlanMark(source); // the gallery: still that example, or an edited plan
}
/** Counts document changes (`onDocChanged`): only the newest one's render saves. */
let docRenders = 0;

/**
 * Surface an export failure: the reason in the status notice on the stage, where the visitor is in
 * either mode (the diagnostics drawer, `#errors`, is edit mode's and hidden in view mode), and in
 * the drawer too.
 */
function onExportError(format: string, err: unknown) {
  const text = `${format.toUpperCase()} export failed: ${(err as { message?: string })?.message ?? err}`;
  onScreen = undefined; // the status is no longer the drawing's verdict: a render puts it back
  setStatus("err", text);
  errorsEl.classList.add("show");
  errorsEl.textContent = text;
}

/** The status before `working` took it, put back when the work is over. */
let beforeWork: { state: StatusState; text: string } | undefined;
/** Say on the stage that something is under way (an export), or (`null`) that it is over. */
function working(msg: string | null) {
  if (msg !== null) {
    beforeWork ??= {
      state: statusState,
      text: flashOn ? (flashResting ?? "") : (statusText.textContent ?? ""),
    };
    setStatus("busy", msg);
    return;
  }
  const back = beforeWork;
  beforeWork = undefined;
  if (back && statusState === "busy") setStatus(back.state, back.text);
}

/**
 * Open the example labelled `label` (a gallery card's). The gallery says so at once;
 * an example picked before the app is up is loaded once it is.
 */
async function pickExample(label: string) {
  // A second pick replaces the first preview. Both would roll back to the drawing on screen.
  const pick = { before: pendingPick?.before ?? gallery.current };
  pendingPick = pick;
  gallery.setCurrent(label);
  paintRendering();
  let examples: Examples | undefined;
  let source: string | undefined;
  try {
    await up();
    if (pendingPick !== pick) return;
    if (!isUp) return cancelPick(); // boot already reported the compiler failure
    examples = await loadExamples();
    source = examples.EXAMPLES[label] ?? (await examples.exampleSource(label)) ?? examples.samples.sampleSource(label);
  } catch {
    source = undefined;
  }
  if (pendingPick !== pick) return;
  if (!examples || source === undefined) {
    cancelPick();
    flash("The plan did not load. Try again or reload the page");
    return;
  }
  const prev = currentSource();
  const previousExample = await examples.exampleNameForText(prev, planData?.builtIns, "edit");
  if (pendingPick !== pick) return;
  pendingPick = undefined;
  markPlan(label);
  loadSource(source, true);
  paintRendering();
  if (prev === source || prev.trim() === "") return;
  if (previousExample ?? examples.samples.sampleLabelFor(prev)) return;
  // The nudge (shown once ever, on this very switch) keeps the notice: it is not replaced.
  if (flashOn && nudgeAction !== undefined && flashAction === nudgeAction) return;
  const name = document.getElementById("planName")?.textContent ?? label;
  flash(`Opened ${name}`, {
    action: {
      label: "Undo",
      run: () => {
        undoneTo = { source: prev, neutral: pick.before.neutral };
        markPlan(null, pick.before.neutral);
        loadSource(prev, true);
      },
    },
  });
}
/** A plan picked by the visitor (a gallery card, the Checks sample pointer), which counts towards the nudge. */
function switchPlan(label: string) {
  void pickExample(label);
  nudge.planSwitched();
  knobsTip?.dismiss();
}
// The gallery's cards and thumbnails are in the served page (gen-static.mjs): nothing here waits
// for the example sources to mark or move through them.
const gallery = mountGallery(document.getElementById("gallery") as HTMLDetailsElement, switchPlan);

// Theme switch (B2) — re-render the preview only; describe/lint are theme-agnostic.
themeSelect.addEventListener("change", () => {
  writeStr(KEYS.theme, themeSelect.value);
  redraw();
});

// a11y metadata switch — re-compile so the <title>/<desc> land in the preview SVG
// (and therefore in every SVG export, which reads from the same bytes).
accessibleToggle?.addEventListener("change", () => redraw());

/** What boot chose before any chunk loads: the plan this visit opens, as far as it can tell. */
interface Choice {
  sharedSrc: string | null;
  savedSrc: string | null;
  /** The plan built into the page (`#planData`), when this visit opens on it as drawn; else null. */
  built: BuiltInPlan | null;
}

/** First-load source precedence: shared URL hash → autosaved draft → the default example. */
async function choose(): Promise<Choice> {
  const hash = location.hash;
  const requested = levelFromHash(hash);
  const read = await readHash(hash);
  const sharedSrc = read && "src" in read ? read.src : null;
  if (sharedSrc !== null) {
    pendingLinkLevel = requested;
    selectedLevel = requested;
    lastPicked = selectedLevel;
  } else {
    // Show the warning once, before opening the draft or default (even if start retries).
    const notice = read ? LINK_TOO_LARGE_NOTICE : unreadableLink(hash);
    if (notice) stageSwitchRow.before(createSharedNotice(notice, document, leaveStrip));
  }
  const savedSrc = sharedSrc === null ? readStr(KEYS.source) : null;
  openedDraft = savedSrc;
  // A storey beside no source is this history entry's own, of the draft it was picked on
  // (`syncAddress`): a reload keeps it, and any other plan opens at its lowest storey.
  if (requested !== null && savedSrc !== null && window.history.state?.levelOf === savedSrc)
    lastPicked = selectedLevel = requested;
  // Restore persisted UI prefs (advisory — never block on storage). A saved theme makes the head
  // script's `pg-other`, so the built-in drawing (in the default theme) is not this visit's.
  const savedTheme = readStr(KEYS.theme);
  if (savedTheme !== null && [...themeSelect.options].some((o) => o.value === savedTheme)) {
    themeSelect.value = savedTheme;
  }
  // The built-in drawing is this visit's when it was adopted (no `pg-other`), no link or other
  // draft opens instead, and nothing the browser restored (a form control) draws it differently.
  const built =
    adoptedBuiltIn &&
    planData &&
    !sharedSrc &&
    selectedLevel === null &&
    (savedSrc === null || savedSrc === planData.source) &&
    themeSelect.value === "" &&
    accessibleToggle?.checked !== true
      ? planData
      : null;
  if (built) {
    // Everything the live page would show for it is in the page: the drawing (adopted above), the
    // facts line, the status, and the rooms' facts the hover tip and the room card read. No
    // compile needed until a use asks for one.
    doc = built.source;
    lastSummary = built.summary;
    factsOf = { source: built.source, level: built.pages?.[0]?.level ?? null, all: false };
    // A plan with storeys shows its switcher with the drawing (card SR4c): the lowest storey is on
    // screen, as the live render's first drawing would be; picking another is a use, which brings
    // the app up, and its first render draws the storey picked (`redraw`).
    if (built.pages && built.pages.length > 0) {
      activeLevel = built.pages[0]!.level;
      lastPages = built.pages;
      // No "All" yet, even on `&3d`: the facts line is this storey's until the compile lands, and
      // the switcher says so (that compile's `show` offers "All" with the combined facts).
      levelSwitch.set(built.pages, activeLevel, false);
    }
    setStatus("ok", okStatus(built.warnings));
    knobsPanel.sync(built.source, built.knobPlan, built.pages ? undefined : built.summary);
    docChosen();
  }
  return { sharedSrc, savedSrc, built };
}

/** The app is up: the compiler in, the header actions mounted, the plan rendered by it. */
let isUp = false;
let readyP: Promise<void> | undefined;

// On the built-in drawing the first Tab into Share & export can precede even the compiler
// import. Hold one activation (keyboard, mouse or touch) until the first render lands. The
// temporary listener runs before actions.ts even if its handler is already mounted.
const pngButton = document.querySelector<HTMLButtonElement>('#share [data-download="png"]')!;
function holdPng(event: Event) {
  event.stopImmediatePropagation();
  pngRequested = true;
  void up();
}
pngButton.addEventListener("click", holdPng);
pngButton.disabled = false;

// A first compile slow enough to notice says so (the notice and Source's dot); a quick one shows
// nothing. Armed only by a use (or a visit that must compile at once), never by an idle load: the
// drawing is already on screen then, and nothing is waiting.
let busyTimer: ReturnType<typeof setTimeout> | undefined;
const chosen = choose();
// First-visit knobs tip (RM9.238): a plain visit never calls start() until the first compile
// (`importWhenIdle` only warms modules), so the tip is mounted as soon as the visit is known —
// otherwise Dismiss would sit in the served HTML with no handler. Dynamic import keeps
// the module off the compilerPath startup walk.
const tipReady = chosen
  .then(async ({ sharedSrc, savedSrc }) => {
    const { mountKnobsTip } = await import("./knobs-tip.js");
    knobsTip = mountKnobsTip({
      el: document.getElementById("knobsTip"),
      eligible: !editing && sharedSrc === null && savedSrc === null,
    });
    if (knobsTip.visible()) document.documentElement.classList.remove("pg-knobs-tip-spent");
    else document.documentElement.classList.add("pg-knobs-tip-spent");
  })
  .catch(() => {
    document.getElementById("knobsTip")?.setAttribute("hidden", "");
  });
/**
 * Set by the reload a failed boot asks for (`up`): the new page boots at once, and never reloads
 * itself again.
 */
const RETRY_UP = "archlang.pg.retryUp";
let bootFailures = 0;
let reloaded = false;
try {
  reloaded = sessionStorage.getItem(RETRY_UP) !== null;
  sessionStorage.removeItem(RETRY_UP);
} catch {
  /* no session storage: never reloads, as `setItem` fails too */
}

/**
 * Bring the app up, once: load the compiler and the example sources, mount the header actions and
 * render the plan. Every use that needs the compiler calls it, and nothing else does (the idle
 * import compiles nothing). A boot that fails (for example, the compiler's chunk did not load)
 * says so instead of "Compiling…" for ever: the busy timer is stopped and the status is an error.
 * The promise still settles, so nothing waiting on it is left with an unhandled rejection; without
 * `compiler`, `render` does nothing. The failure is not kept: the next use tries again, and a second
 * failure reloads the page once (below).
 */
function up(): Promise<void> {
  if (isUp) return readyP ?? Promise.resolve();
  if (readyP === undefined) {
    clearTimeout(busyTimer);
    busyTimer = setTimeout(() => setStatus("busy", "Compiling…"), BUSY_AFTER_MS);
    readyP = chosen.then(start).catch(async (err: unknown) => {
      pngRequested = false;
      readyP = undefined; // the next use retries
      clearTimeout(busyTimer);
      setStatus("err", "Couldn't load the compiler — try again or reload");
      // This boot is over, failed: nothing waiting for `data-booting` to go is left waiting for
      // ever, and `data-boot-failed` says how it ended (card PG5b ⑥) until a retry succeeds.
      delete root.dataset.booting;
      root.dataset.bootFailed = "";
      console.warn("The playground did not boot:", err);
      // Chromium and Firefox forget the failed fetch, so the next use fetches again. WebKit keeps it
      // for the document's life (the HTML module map): there every use fails again with no request,
      // and every chunk that needs the compiler imports it by the same URL, so no other URL helps
      // (card MP10). A page open across a deploy keeps chunk names that are gone, in every engine.
      // Only a new document helps either, so a page's second failed boot reloads it, when the page
      // itself still answers (offline, a reload would lose the drawing on screen), and the new page
      // boots at once (`RETRY_UP`). That page never reloads itself: a failure there says so and
      // stays, and the message names the reload. An `&edit` boot can fail after its editor
      // mounted (a later chunk refused): the draft is saved first, so no edit is lost.
      if (++bootFailures < 2 || reloaded) return;
      const answers = await fetch(location.pathname, {
        method: "HEAD",
        cache: "no-store",
        signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(5000) : undefined,
      }).then(
        (r) => r.ok,
        () => false,
      );
      // A use while the page was asked started another boot: that one decides (it may be up).
      if (!answers || isUp || readyP !== undefined) return;
      try {
        sessionStorage.setItem(RETRY_UP, "1");
      } catch {
        return; // without the flag the new page would wait for a use, and the user's use is lost
      }
      if (edit) writeStr(KEYS.source, currentSource());
      location.reload();
    });
  }
  return readyP;
}

async function start({ sharedSrc, savedSrc, built }: Choice): Promise<void> {
  const compilerPending = loadCompiler();
  const jobsPending = loadJobs();
  // The imports can reject. Observe them now without making the
  // gallery wait for the compiler. The awaits below still report a failure to up().
  // A plan from a link or a draft may need the tables, the keeps' measures and the edit checks: they load beside
  // the compiler, and a render that misses them says so. The built-in plan needs none of them (drawing-tools.ts).
  void Promise.allSettled([compilerPending, jobsPending, built || import("./tools-core.js")]);
  const examples = await loadExamples();
  const { DEFAULT_EXAMPLE, EXAMPLES } = examples;
  fillGallery(examples);
  await tipReady;
  if (built) {
    // The page's own plan, which the gallery already names; unless a plan was picked meanwhile
    // (`pickExample` names it again once this is up).
    markPlan(DEFAULT_EXAMPLE);
    // A showcase default's source is a chunk of its own (examples.ts): loaded now, so an edit back
    // to it word for word names it again (`exampleNameFor`). The drawing does not wait for it.
    void examples.exampleSource(DEFAULT_EXAMPLE).catch(() => undefined);
  } else {
    // The default may be a showcase plan, whose source is a chunk of its own (examples.ts).
    const initialDoc =
      sharedSrc ?? savedSrc ?? EXAMPLES[DEFAULT_EXAMPLE] ?? (await examples.exampleSource(DEFAULT_EXAMPLE)) ?? "";
    // The gallery names the plan this visit opens: the default, or the example a link
    // or a draft is word for word, or neither (a plan of someone's own is no example).
    // A deferred plan is known by its fingerprint (`builtInLabelFor`), its source not yet loaded.
    const builtIn =
      sharedSrc !== null || savedSrc !== null
        ? await examples.builtInLabelFor(initialDoc, planData?.builtIns)
        : undefined;
    if (!sharedSrc && !savedSrc) markPlan(DEFAULT_EXAMPLE);
    else
      markPlan(
        builtIn ?? examples.samples.sampleLabelFor(initialDoc) ?? null,
        sharedSrc ? "Shared plan" : "Saved draft",
      );

    // A `#z=` payload that is not one of the bundled examples is third-party text on
    // our page — say so, once, at the top of the stage. Silent for a stock-example
    // permalink and for a hash-less visit. See share-attribution.ts for why it is not
    // remembered. Above the Plan | 3D switch, not inside the drawing's panel: the 3D
    // preview shows the same plan, its names included, so it is attributed too (card X5). A boot
    // that is a retry (the first one failed after this point) finds it there already.
    if (
      !document.querySelector(".shared-notice") &&
      builtIn === undefined &&
      examples.isThirdParty(sharedSrc, examples.samples.SAMPLES)
    ) {
      stageSwitchRow.before(createSharedNotice(examples.SHARED_PLAN_NOTICE, document, leaveStrip));
    }
    doc = initialDoc;
    docChosen();
  }

  // The built-in plan may have been changed, or another picked, since the page opened.
  examples.warmTools(currentSource(), !built);
  await compilerPending;
  jobs = await jobsPending;
  // Renders compile in the worker from here on; on a browser where it cannot run, on the page. A
  // source that may `import` waits for the bundled library modules first (libs.ts, card SR8.2).
  compiler ??= jobs.createCompileClient(undefined, {
    // So does one that writes `keep site` or a terrain for the reader of it, and one with a table, a ground
    // layer, a keep or an edit to check for what does that (tools-page.ts).
    ...examples.CLIENT_LOADS,
    async onOpeningReady(seq, source) {
      if (inFlight?.seq === seq) await inFlight.done;
      if (seq !== renderSeq || source !== currentSource()) return;
      onScreen = undefined; // drawn without the reader: the same request again is no repeat
      await render(source);
    },
    onSiteReady: siteReady,
    onFrames: framePlan,
    onFacts: factsLanded,
  });
  // A task of its own for what follows: the compiler's module has just run in this one, so the
  // first render does not add to that long task (a tap in between is handled between the two).
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  if (editing) await ensureEditor(false);

  // Header actions: format, finish, repair, embed, copy link, snapshots, download, and the
  // pane divider. Their code reads the compiler, so it loads with it; until it is mounted
  // their buttons are disabled in index.html.
  const { mountActions, warmFixTextWhenIdle } = await loadActions();
  actions = mountActions({
    builtIns: planData?.builtIns,
    getSource: currentSource,
    loadSource,
    flash,
    getCleanSvg: cleanSvg,
    // The Scene of the drawing on screen, compiled on the page on demand (a DXF or TXT download):
    // the one compile output a render does not send from the worker.
    getScene: () => (lastGood && jobs ? jobs.sceneFor(lastGood.req, lastGood.level) : null),
    getLevel: () => activeLevel,
    getLinkLevel,
    getShortLinkLevel: () => shortLinkLevel(lastPages, getLinkLevel()),
    onExportError,
    working,
    isEditing: () => editing,
    is3d: in3d,
    showChecksTab: () => openTab("checks"),
    getThemeOverride: () => themeSelect.value,
    getCore: () => core,
    loadCore,
    els: {
      formatBtn: document.getElementById("formatSrc") as HTMLButtonElement | null,
      finishBtn: document.getElementById("finishSrc") as HTMLButtonElement | null,
      finishPanel,
      // The chat links are the Make-your-own sheet's, handed over when it is first drawn (shell.ts).
      chatLinks: [],
      repairBtn: document.getElementById("repair"),
      repairPanel: document.getElementById("repairPanel"),
      embedBtn: document.getElementById("embed"),
      // The links, Embed and the exports sit in the Share menu: choosing one closes it.
      shareMenu: document.getElementById("share") as HTMLDetailsElement | null,
      copyShortLinkBtn: document.getElementById("copyShortLink"),
      copyLinkBtn: document.getElementById("copyLink")!,
      savedBtn: document.getElementById("saved") as HTMLButtonElement,
      copySvgBtn: document.getElementById("copySvg"),
      copyPngBtn: document.getElementById("copyPng"),
      imageBtn: document.getElementById("imageToShare"),
      downloadBtns: [...document.querySelectorAll<HTMLElement>("#share [data-download]")],
    },
  });
  // Up from here: a setting changed while the first render is in the worker (`redraw`) renders
  // again with it, instead of waiting on a render made before it changed.
  isUp = true;
  if (built && !editing) {
    // The plan on screen is the built-in one, drawn as this render draws it (gen-static's
    // `LIVE_RENDER`): no re-fit, so a drawing the visitor has panned or zoomed stays where it is.
    // (Edit mode re-fits as it always has: the editor beside it is new.)
    await render(currentSource());
  } else {
    // Initial render — fit the plan to the viewport, then re-fit once layout settles.
    await render(currentSource(), true);
    requestAnimationFrame(() => previewCtl.refit());
  }
  // Exports and links read the drawing this render made. Replay a held PNG through the same
  // export guards and writer as a later click.
  for (const btn of document.querySelectorAll<HTMLButtonElement>(":is(#share, #more) button[disabled]"))
    btn.disabled = false;
  pngButton.removeEventListener("click", holdPng);
  if (pngRequested) {
    pngRequested = false;
    // Run the button's handler without sending an outside click to a newly opened More menu.
    pngButton.dispatchEvent(new MouseEvent("click"));
  }
  // The e2e specs' "the app is up" signal (fixtures.ts `waitForPlan`).
  delete root.dataset.booting;
  delete root.dataset.bootFailed;
  // The drawing is on screen: what only a copied prompt reads may load now (card RM9.447).
  warmFixTextWhenIdle();
}

/**
 * The idle import (ruling MP-D4): once the page has loaded and the browser has time to spare, fetch
 * and run the compiler, describe, example sources and header actions, so the first use finds them in, and add
 * the gallery's samples group (data from the examples chunk), and nothing more: no compile, no
 * describe, no render, the built-in drawing stays the element it is.
 * The first use compiles (`up`). Never under Save-Data or on a 2g connection, where a visit pays
 * only for what it uses. `whenIdle` (when-idle.ts) says how the wait is made. A failed import
 * says nothing (the drawing is all there): the loaders forget it, and a use tries again.
 *
 * Once the modules are in, the page is up as far as the e2e specs' `waitForPlan` can see
 * (`data-booting` goes): every control works, the uses that need a compile making one.
 */
function warmOpenings() {
  if (!sparesData(navigator)) void openingUrlFor().catch(() => {});
}
function importWhenIdle() {
  if (sparesData(navigator)) return;
  const warm = () =>
    void Promise.all([loadCompiler(), loadExamples(), loadJobs(), loadActions(), tipReady]).then(
      ([, examples, , { warmFixTextWhenIdle }]) => {
        // The gallery's samples group is data, not a compile: it joins the gallery now, as at boot.
        fillGallery(examples);
        delete root.dataset.booting;
        warmOpenings(); // the built-in drawing is already on screen
        void loadCore().catch(() => undefined); // the drawing a use asks for loads it if this did not
        // After the rest, which a first use waits on: what only a copied prompt reads (card RM9.447).
        warmFixTextWhenIdle();
      },
      (err: unknown) => console.warn("The compiler did not load in the background (a use retries):", err),
    );
  const go = () => whenIdle(warm);
  if (document.readyState === "complete") go();
  else window.addEventListener("load", go, { once: true });
}

// Dev only: a page on this machine that frames the playground may send it the plan (live-source.ts).
if (import.meta.env.DEV)
  void import("./live-source.js").then(({ listenForLiveSource }) =>
    listenForLiveSource(window, {
      ready: () => up().then(() => isUp),
      current: currentSource,
      open: (source) => loadSource(source, true),
      edit: (source) => {
        if (edit) edit.setDoc(source);
        else onDocChanged(source);
        void render(source);
      },
    }),
  );

// Opening the gallery, Share or ⋯ is a use: the samples, the actions and the theme need the app.
for (const id of ["gallery", "share", "more"])
  document.getElementById(id)?.addEventListener("toggle", (e) => {
    if ((e.currentTarget as HTMLDetailsElement).open) void up();
  });

// A visit on the built-in plan compiles on its first use (the idle import only warms the modules);
// any other visit, `&edit` (the editor opens at once) and `&3d` (below) compile at once, as before.
void chosen.then(({ built }) => {
  if (built && !editing && !has3dFlag(location.hash) && !reloaded) importWhenIdle();
  else void up();
});
// `&3d` (or `#3d` alone) opens on the 3D preview (card X5): its chunk starts loading now, beside
// the compiler, and it shows the plan the visit opens once that is compiled, at its end frame.
if (has3dFlag(location.hash)) openTab("preview3d");
firstPaint = false;
