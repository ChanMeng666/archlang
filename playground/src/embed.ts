/**
 * Chrome-less embed page. Renders an ArchLang plan from the URL hash — the same
 * `#z=` share codec the main playground writes — so a floor plan can be dropped
 * into any blog / Confluence / GitHub-Pages via a single <iframe>. Client-side
 * only; the zero-dep core compiles in the browser exactly as it does in Node.
 *
 * The plan comes from `#z=…` (or legacy `#src=…`) in place, or from `#s=<id>`, a short link's id,
 * fetched from this site's server (ADR 0034).
 *
 * Hash params (after the `#z=…`/`#src=…`/`#s=…` token, `&`-joined):
 *   editable=1    show a compact editor pane + live re-render on input
 *   theme=<key>   force a named render theme (blueprint | dark | mono | presentation | rendered)
 */
import { compile, makeVirtualWorld } from "./compiler.js";
import { embedCompileOptions, embedRenders, hashParam, isEditable, renderDecision } from "./embed-params.js";
import { createPanZoom } from "./pan-zoom.js";
import { libFilesFor, libFilesNow } from "./libs.js";
import {
  KEEPS_NOT_CHECKED,
  keepMeasuresFor,
  keepMeasuresNow,
  keepsUnchecked,
  sheetRenderersNow,
  DRAWING_PENDING,
  openingMeasuresFor,
} from "./keep-measures-page.js";
import { siteKeepsNow, soon, terrainUnchecked, uncheckedNotice } from "./site-keeps.js";
import { siteKeepsUrlFor } from "./site-keeps-page.js";
import { readShared, SHARED_PLAN_NOTICE_SHORT, shareIdFromHash } from "./embed-share.js";
import { LINK_TOO_LARGE_NOTICE, unreadableLink } from "./share.js";
import { createSharedNotice } from "./shared-notice.js";
// The fallback plan for a hash-less embed: the canonical smallest complete plan,
// imported verbatim (`?raw`) so it can never drift from examples/one-room.arch. `embed` makes it this page's
// own copy: shared with the playground's list of examples, it would be a chunk, and a request, of its own.
import fallbackPlan from "../../examples/one-room.arch?embed&raw";
import { showSvgInStage } from "./viewer.js";
import "@fontsource-variable/public-sans/wght.css";
import "@fontsource/ibm-plex-mono/400.css";
import "./styles/tokens.css";
import "./styles/panels.css";
import "./styles/embed.css";

const stage = document.querySelector<HTMLElement>(".pz-stage")!;
const viewport = document.querySelector<HTMLElement>(".pz-viewport")!;
const previewWrap = document.querySelector<HTMLElement>(".embed-preview")!;
const toolbar = document.querySelector<HTMLElement>(".pz-toolbar");
const editorWrap = document.querySelector<HTMLElement>(".embed-editor")!;
const textarea = document.getElementById("embedSrc") as HTMLTextAreaElement;
const errEl = document.getElementById("embedErr")!;

const pz = createPanZoom(viewport, stage);

// The hash reader, the options builder and the last-good-render rule are pure and
// live in embed-params.ts (unit-tested); this module only does the DOM writes.
const opts = embedCompileOptions(hashParam(location.hash, "theme"));

/** True once a good plan has rendered — after that, a transient error keeps the last
 *  good preview (nicer while typing in an `editable=1` embed) rather than swapping in
 *  the error card. */
let hasGoodRender = false;

/** The last good drawing, and whether it is what the stage shows. A plan whose keeps were not checked is drawn
 *  over it without becoming it, so a later error puts this one back: "the previous plan" the strip names. */
let good = "";
let shownPlan: "good" | "unchecked" | undefined;

function showLastGood(): void {
  if (hasGoodRender && shownPlan !== "good") {
    showSvgInStage(stage, pz, good, renders.shown(false));
    shownPlan = "good";
  }
}

/**
 * The renders' bookkeeping (embed-params.ts `embedRenders`): the newest render, whether anything is
 * on the stage yet, and the error card's renderer (error-card.ts, card 3.19), loaded by the first
 * broken plan this page shows. The compiler chunk's `compile` draws no card (compiler.ts), so the
 * card `opts` asks for is drawn here, the same card `compile(source, opts)` draws
 * (playground/test/embed-params.test.ts).
 */
const renders = embedRenders(() => import("./error-card.js"));

function render(source: string, refit: boolean): void {
  const at = renders.begin();
  // A plan that imports reads the playground's bundled library modules (libs.ts, card SR8.2).
  // A plan that writes `keep site`, a terrain or a roof window is compiled with the reader of it, once that has loaded
  // (site-keeps-page.ts). So is one that writes any other keep, with what measures it (keep-measures-page.ts).
  // If either load fails the strip names the checks still missing from the preview.
  // A slow or failed load must never replace the previous plan with an incomplete drawing.
  // A late success still goes through renderWhenReady's newest-request check.
  const site = siteKeepsNow();
  let result: ReturnType<typeof compile>;
  try {
    const files = libFilesNow(source);
    const opening = openingMeasuresFor(source, files);
    if (opening && typeof opening !== "string") {
      void soon(opening).then((url) => {
        if (!renders.current(at)) return;
        if (url) render(source, refit);
        else {
          pending();
          void opening.then(
            () => {
              if (renders.current(at)) render(source, refit);
            },
            () => {},
          );
        }
      });
      return;
    }
    // Embed renders always opt out of memoisation. Build only the World
    // this drawing reads, without the editor's cache of Worlds.
    result = compile(
      source,
      files ? { ...opts, world: makeVirtualWorld(files) } : opts,
      site,
      undefined,
      keepMeasuresNow(),
      sheetRenderersNow(),
    );
  } catch (error) {
    if (error !== DRAWING_PENDING) throw error;
    pending();
    return;
  }
  function pending() {
    showLastGood();
    errEl.hidden = false;
    errEl.textContent =
      "Part of this drawing hasn't loaded yet. Reload the page to try again." +
      (shownPlan ? " Showing the previous plan." : "");
  }
  const { svg, errors, diagnostics, ast, windowsUnchecked } = result;
  let notice = keepsUnchecked(source) ? KEEPS_NOT_CHECKED : "";
  const terrain = terrainUnchecked(ast, site);
  if (terrain || windowsUnchecked) notice = (notice ? notice + " " : "") + uncheckedNotice(terrain, windowsUnchecked);
  const decision = renderDecision(hasGoodRender, errors, notice || null);
  hasGoodRender = decision.hasGoodRender;
  if (decision.error !== null) {
    errEl.hidden = false;
    errEl.textContent = decision.error;
  } else {
    errEl.hidden = true;
  }
  if (!decision.showSvg) {
    showLastGood();
    return;
  }
  if (errors.length === 0) {
    shownPlan = decision.error === null ? "good" : "unchecked";
    if (shownPlan === "good") good = svg;
    showSvgInStage(stage, pz, svg, renders.shown(refit));
    return;
  }
  // A chunk that fails to load leaves the error strip above as the whole report; the next broken
  // render tries the load again. A card that arrives after a newer render has run is not shown.
  renders.card().then(
    ({ renderErrorSvg }) => {
      if (!renders.current(at)) return;
      shownPlan = undefined;
      showSvgInStage(stage, pz, renderErrorSvg(source, diagnostics), renders.shown(refit));
    },
    () => {},
  );
}

/** The newest render asked for: a wait for the library modules never draws over a newer one. */
let asked = 0;

/**
 * `render`, once the bundled library modules a source that may `import` reads have loaded (libs.ts,
 * card SR8.2), what measures the keeps of a source that writes one (keep-measures-page.ts), and the reader
 * of site keeps and terrain (site-keeps-page.ts);
 * at once for any other source, or once they are in. A load that fails renders without them (each
 * import is then the core's `E_IMPORT_NOT_FOUND`, and the strip says that the keeps were not checked).
 */
function renderWhenReady(source: string, refit: boolean): void {
  const mine = ++asked;
  renders.begin(); // invalidate a pending drawing or card before this request waits
  const libs = libFilesNow(source) ? undefined : libFilesFor(source);
  // A promise only until each reader has loaded.
  const keeps = siteKeepsUrlFor(source);
  const readers = [typeof keeps === "string" ? undefined : keeps, keepMeasuresFor(source)].filter(
    (p) => p !== undefined,
  );
  if (!libs && readers.length === 0) {
    render(source, refit);
    return;
  }
  // A reader is waited for no longer than `SITE_KEEPS_WAIT_MS`; one that arrives after that draws
  // the plan again, checked.
  let drawn = false;
  void Promise.all([libs?.catch(() => undefined), ...readers.map((p) => soon<unknown>(p))]).then(() => {
    drawn = true;
    if (mine === asked) render(source, refit);
  });
  for (const reader of readers)
    reader.then(
      () => {
        if (drawn && mine === asked) render(source, false);
      },
      () => {},
    );
}

toolbar?.addEventListener("click", (e) => {
  const action = (e.target as Element | null)?.closest<HTMLElement>("button")?.dataset.pz;
  if (action === "in") pz.glideIn();
  else if (action === "out") pz.glideOut();
  else if (action === "fit") pz.glideFit();
});

async function init() {
  const read = await readShared();
  // Keep the specific errors for an oversized source or a short link with no stored plan.
  if ((read && "refused" in read) || (!read && shareIdFromHash(location.hash))) {
    errEl.hidden = false;
    errEl.textContent = read ? LINK_TOO_LARGE_NOTICE : "This short link names no stored plan.";
    return;
  }
  const shared = read ? read.src : null;
  const source = shared ?? fallbackPlan;

  // This page IS the third-party surface: it exists to be framed by someone else's
  // site, showing a plan that arrived in the fragment. So it carries the same
  // attribution notice the playground does, as one compact line above the drawing.
  // The "bundled" set here is the single plan this entry actually bundles — the
  // one-room fallback — rather than the playground's presets: importing those
  // would ship a quarter of a megabyte of example text into every iframe on the
  // internet to silence a notice that, on this page, is almost always correct.
  const notice = shared === null ? unreadableLink(location.hash) : shared !== fallbackPlan && SHARED_PLAN_NOTICE_SHORT;
  if (notice) previewWrap.prepend(createSharedNotice(notice));

  const editable = isEditable(location.hash);
  if (editable) {
    editorWrap.hidden = false;
    textarea.value = source;
    let debounce: ReturnType<typeof setTimeout>;
    textarea.addEventListener("input", () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => renderWhenReady(textarea.value, false), 200);
    });
  }
  renderWhenReady(source, true);
  requestAnimationFrame(() => pz.fit());
}

void init();
