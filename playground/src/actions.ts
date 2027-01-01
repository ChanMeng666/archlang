/**
 * The header/panel action buttons: Format, Finish and Saved (the More menu), Repair furniture, the
 * Share menu (Copy link, short or full; Embed; Export: Copy SVG / PNG and the downloads, SVG · PNG ·
 * PDF · DXF · TXT · GLB, ruling PG-D5), Copy for LLM and Open in Claude / ChatGPT (the Make-your-own
 * sheet's, which the shell hands over once the sheet is drawn), and the draggable pane divider.
 * Each is wired from an explicit context so main.ts stays composition-only.
 */
import type { Scene } from "archlang";
import { compile } from "./compiler.js";
import { EDIT_ADVICE, KEEP_MEASURES, SHEET_RENDERERS } from "./drawing-tools.js";
import { copyText, TextNotReady } from "./copy-text.js";
import { OPENING_FAILED } from "./opening-reader.js";
import { withPlan, worldFor } from "./lib-world.js";
export { withPlan };
import { siteKeepsNow, terrainUnchecked, uncheckedNotice } from "./site-keeps.js";
import { exampleNameForText } from "./examples.js";
import { buildChatPrompt, CHAT_HOSTS, type ChatHost, chatHostUrl, isChatHost } from "./llm-prompt.js";
import { createShortLink, encodeSrc, fitsFullLink, set3dFlag, shareableHref, updateHash } from "./share-write.js";
import { closeMenu as closeMenuAnimated } from "./menu-motion.js";
import { COPY_FAILED, type FlashOpts, undoable } from "./notice-core.js";
import { mountSnapshots } from "./snapshots.js";
import { KEYS, readStr, writeStr } from "./storage.js";
import { lazyOnce } from "./lazy-once.js";
import { sparesData } from "./save-data.js";
import { whenIdle } from "./when-idle.js";
import { withLinkLevel } from "./levels.js";
import { saveBlob, sourceDownload, svgToPng } from "./raster-export.js";
// The page's events (ruling RM-D86): a download, a copy and a link made are counted by kind only.
import { countEvent } from "./telemetry.js";
import { EXPORT_FORMATS, type ExportFormat } from "../worker/event-core.js";

const isExportFormat = (f: string): f is ExportFormat => (EXPORT_FORMATS as readonly string[]).includes(f);

/**
 * The core code behind Format, Finish, Repair furniture and the DXF and TXT downloads
 * (press-core.ts, card 3.18): loaded on the first press of one of them, or when a menu holding
 * them opens, never with the actions themselves. Every use awaits it; a failed load is forgotten,
 * so the next press tries again (`lazyOnce`).
 */
type ActionsCore = typeof import("./press-core.js") & typeof import("./press-panels.js");
const loadActionsCore = lazyOnce(async (): Promise<ActionsCore> => {
  const [core, panels] = await Promise.all([import("./press-core.js"), import("./press-panels.js")]);
  return { ...core, ...panels };
});
/** Download PDF's door (pdf-export.ts): pdfkit and the core's exporter, on the first PDF only. */
const loadPdfExport = lazyOnce(() => import("./pdf-export.js"));
/** Download GLB's: the 3D preview's own path and the package's writer, on the first GLB only. */
const loadGlbExport = lazyOnce(() => Promise.all([import("./plan3d.js"), import("./glb-export.js")]));
/**
 * Start loading it ahead of a press (a menu opened, the pointer on the button), unless the browser
 * asks to spare data (Save-Data or 2g: then only a press loads it, ruling MP-D4). A failure is
 * silent here; the press that needs it says so.
 */
const warmActionsCore = () => {
  if (!sparesData(navigator)) void loadActionsCore().catch(() => {});
};
/**
 * The fix texts a prompt gives for the plan's diagnostics (fix-text.ts, card RM9.447): loaded after
 * the first render, never before it. Kept once in, so a press then needs no wait and no network.
 */
type FixText = typeof import("./fix-text.js");
let fixText: FixText | undefined;
const loadFixText = lazyOnce(async (): Promise<FixText> => (fixText = await import("./fix-text.js")));
/** Load them ahead of a press, silently: the press that needs them says so if they do not come. */
const warmFixText = () => void loadFixText().catch(() => {});
/**
 * Load them when the browser has time to spare (main.ts calls it once a drawing is on screen), so
 * Copy for LLM works offline from then on. Not under Save-Data or on 2g (ruling MP-D4), where the
 * pointer, the focus or a press on a button that copies a prompt loads them.
 */
export function warmFixTextWhenIdle(): void {
  if (!sparesData(navigator)) whenIdle(warmFixText);
}
/** The message of a load failure, for the status. */
const reason = (err: unknown) => (err as { message?: string })?.message ?? err;

/** Close a header disclosure (a no-op when it is absent). */
function closeMenu(menu: HTMLDetailsElement | null): void {
  if (menu) closeMenuAnimated(menu);
}

type Describes = typeof import("./describe-core.js");

interface ActionsCtx {
  builtIns: Readonly<Record<string, string>> | undefined;
  getSource: () => string;
  loadSource: (src: string, refit?: boolean) => void;
  flash: (msg: string, opts?: FlashOpts) => void;
  /** Export-clean SVG, empty if there is no drawing, undefined if exports are blocked (notice shown). */
  getCleanSvg: () => string | undefined;
  getScene: () => { source: string; read: () => Scene | null } | null | undefined;
  /**
   * The storey currently previewed, or `null` for a single-storey plan. Every export
   * writes the SELECTED page — `getCleanSvg`/`getScene` already carry it — so the file
   * must be NAMED for it too, with the CLI's own `<stem>.L<n>.<ext>` scheme.
   */
  getLevel: () => number | null;
  /** The full link follows the visible view. All in 3D has no storey, even with a Plan page. */
  getLinkLevel: () => number | null | undefined;
  /** What a short link carries after its id (levels.ts `shortLinkLevel`). */
  getShortLinkLevel: () => string;
  /** Surface an export failure in the status/errors UI. */
  onExportError: (format: string, err: unknown) => void;
  /** Say on the stage that something is under way (`null`: it is over, the status goes back). */
  working: (msg: string | null) => void;
  /** Whether the page is in edit mode (the hash keeps its `&edit` flag while it is). */
  isEditing: () => boolean;
  /** Whether the 3D preview is on screen (the hash, and a copied full link, keep `&3d` while it is). */
  is3d: () => boolean;
  /** Bring the Checks tab, whose Lint section Finish and Repair report into, to the front. */
  showChecksTab: () => void;
  /** The render-theme override picked in the View menu, or "" for the source's own. */
  getThemeOverride: () => string;
  /** `describe()`'s chunk once it is in (the page loads it after the first drawing), and its load. */
  getCore: () => Describes | undefined;
  loadCore: () => Promise<Describes>;
  els: {
    formatBtn: HTMLButtonElement | null;
    finishBtn: HTMLButtonElement | null;
    finishPanel: HTMLElement | null;
    /** The "Open in Claude / ChatGPT" links, each naming its host in `data-chat-host` (the sheet's, once drawn). */
    chatLinks: HTMLAnchorElement[];
    repairBtn: HTMLElement | null;
    repairPanel: HTMLElement | null;
    embedBtn: HTMLElement | null;
    /** The Share menu: the privacy note and the two link buttons, Embed, and the exports. */
    shareMenu: HTMLDetailsElement | null;
    /** Copy a short `/s/<id>` link: stores the plan on this site's server (ADR 0034). */
    copyShortLinkBtn: HTMLElement | null;
    /** Copy the full `#z=` link: the plan stays in the fragment, on no server. */
    copyLinkBtn: HTMLElement;
    savedBtn: HTMLButtonElement;
    /** Share → Export: Copy SVG and Copy PNG (the drawing on screen, export-clean). */
    copySvgBtn: HTMLElement | null;
    copyPngBtn: HTMLElement | null;
    /** Share → Export → Image to share: a PNG with an optional credit line, previewed first (card EMB.4). */
    imageBtn: HTMLElement | null;
    /** Share → Export → Download: one button per format, named in `data-download`. */
    downloadBtns: HTMLElement[];
  };
}

/** What the page tells the actions after mounting. */
export interface ActionsHandle {
  /** The editor text changed (any edit, undo or load). */
  sourceChanged: () => void;
  /** Wire chat links (the Make-your-own sheet's, drawn on its first open), and encode ahead of a click. */
  addChatLinks: (links: HTMLAnchorElement[]) => void;
  /** Load the fix texts when `button` (the sheet's Copy for LLM) is pointed at, focused or pressed. */
  warmOnApproach: (button: HTMLElement) => void;
  /** The sheet opened: encode the plan for its chat links now, ahead of a click. */
  prepareChat: () => void;
  /** Copy for LLM: the paste-ready prompt to the clipboard, and say so in the status. */
  copyForLlm: () => Promise<void>;
}

export function mountActions(ctx: ActionsCtx): ActionsHandle {
  const {
    getSource,
    loadSource,
    flash,
    getCleanSvg,
    getScene,
    getLevel,
    onExportError,
    working,
    isEditing,
    is3d,
    showChecksTab,
    getThemeOverride,
    getCore,
    loadCore,
    els,
  } = ctx;

  // The menus that hold Format, Finish and the downloads load their code when they open, and the
  // Repair button when the pointer or the focus reaches it, so a press seldom waits on it.
  for (const menu of new Set([els.shareMenu, els.formatBtn?.closest("details"), els.finishBtn?.closest("details")]))
    menu?.addEventListener("toggle", () => {
      if (menu.open) warmActionsCore();
    });
  for (const type of ["pointerenter", "focus"]) els.repairBtn?.addEventListener(type, warmActionsCore);

  /**
   * Read the current document once the action loads. If it also needs the
   * opening reader, check that the text still matches before applying.
   */
  async function onPress(what: string, run: (core: ActionsCore, src: string) => void): Promise<void> {
    let core: ActionsCore;
    try {
      core = await loadActionsCore();
    } catch (err) {
      flash(`${what} did not load: ${reason(err)}`);
      return;
    }
    const src = getSource();
    try {
      await withPlan(
        src,
        () => {
          if (src !== getSource()) {
            flash("The plan changed. Press again to use the current plan.");
            return;
          }
          run(core, src);
        },
        what === "Format",
      );
    } catch (err) {
      if (err !== OPENING_FAILED) throw err;
      flash(OPENING_FAILED.message);
    }
  }

  // Format (idempotent, comment-preserving) — rewrite the source in place.
  els.formatBtn?.addEventListener("click", () =>
    onPress("Format", (core, src) => {
      const { formatted: out, refusal, diagnostics } = core.format(src, { checked: true });
      if (refusal) {
        flash(refusal === "readback" ? diagnostics[0]!.message : "Fix the syntax errors before formatting.");
        return;
      }
      if (out === src) {
        flash("Already formatted");
        return;
      }
      loadSource(out, false);
      flash(undoable("Formatted"));
    }),
  );

  // Finish — the core's `finish()` (the same transform as `arch finish`) adds what a
  // finished sheet needs and replaces the source as ONE undo step (Ctrl+Z reverts
  // it); what it added and what it declined are listed in the Checks tab's Lint section.
  els.finishBtn?.addEventListener("click", () => void runFinish(false));

  /**
   * Run `finish` (with `reissue` from the panel's "Reissue sheet" button) and report.
   * `loadSource` hides the panel — it describes the previous document — so the panel
   * is rendered AFTER it. A rerun with nothing to do leaves a showing log in place.
   */
  function runFinish(reissue: boolean): Promise<void> {
    return onPress("Finish", (core, src) => finishNow(core, src, reissue));
  }

  /** {@link runFinish}'s apply, synchronous: `src` is the source as it is now. */
  function finishNow(core: ActionsCore, src: string, reissue: boolean) {
    // A plan that imports reads the bundled library modules (libs.ts, card SR8.2), as its render did.
    const result = core.finish(src, reissue ? { reissue: true, ...worldFor(src) } : worldFor(src));
    const n = result.changes.length;
    const m = core.declined(result).length;
    if (result.changed) loadSource(result.source, false);
    const { finishPanel } = els;
    if (finishPanel && (result.changed || m > 0 || finishPanel.hidden))
      core.showFinish(finishPanel, result, {
        // The notes may say "rerun with --reissue", a CLI flag. Offer it here when — and only
        // when — reissuing would actually change the sheet (`paper`/`scale`, nothing else).
        reissues: () => {
          const now = getSource();
          return core.finish(now, { reissue: true, ...worldFor(now) }).changed;
        },
        reissue: () => void runFinish(true),
      });
    const added = `${n} change${n === 1 ? "" : "s"}`;
    flash(
      result.changed
        ? m > 0
          ? `Finished: ${added}, ${m} unresolved (see Checks)`
          : undoable(`Finished: ${added}`)
        : m > 0
          ? `Finish added nothing: ${m} unresolved (see Checks)`
          : "Nothing to finish",
    );
    // A declined statement is the part a user must act on: put it in front of them.
    if (m > 0) showChecksTab();
  }

  // Repair furniture (ADR 0006) — run the deterministic corrector, show the change
  // log, and let the user apply the new source. Never auto-applied.
  els.repairBtn?.addEventListener("click", () => void showRepair());

  // Embed — build an <iframe> snippet pointing at the chrome-less embed page.
  els.embedBtn?.addEventListener("click", () => void showEmbed());

  // Both copy buttons and Embed can produce a full link. Check before posting or changing the URL.
  function sourceForLink(): string | null {
    const source = getSource();
    if (fitsFullLink(source)) return source;
    flash("Source too large for a link. No link copied.", { action: sourceDownload(source) });
    return null;
  }

  async function fullLink(): Promise<string | null> {
    const source = sourceForLink();
    if (source === null) return null;
    await updateHash(source, isEditing, is3d, ctx.getLinkLevel);
    return shareableHref(withLinkLevel(location.href, ctx.getLinkLevel()));
  }

  // Copy permalink (B5) — the hash carries the source; copy the full URL. A shared link carries
  // the plan and never the edit-mode flag, so whoever opens it sees the drawing first; copied from
  // the 3D preview it keeps `&3d` (card X5), so it opens on the 3D preview.
  els.copyLinkBtn.addEventListener("click", async () => {
    closeMenu(els.shareMenu);
    const full = await fullLink();
    if (full === null) return;
    try {
      await navigator.clipboard.writeText(full);
      flash("Link copied");
      countEvent({ e: "share", fmt: "full" });
    } catch {
      flash(COPY_FAILED.link);
    }
  });

  // Copy short link (ADR 0034) sends the plan only when it fits in a full link. If the
  // request fails (offline, refused, a host with no server), copy that link instead.
  // A short link's id names the plan alone (`/s/<id>` lands on its `#z=` link).
  // The storey rides behind it (RM9.352), so it
  // opens on the drawing even from the 3D preview; the full link it falls back to keeps `&3d`.
  els.copyShortLinkBtn?.addEventListener("click", async () => {
    closeMenu(els.shareMenu);
    const full = await fullLink();
    if (full === null) return;
    const storey = ctx.getShortLinkLevel();
    // The server call can take a few seconds (share-write.ts's timeout): say so while it runs.
    working("Making a short link…");
    let short: string | null;
    try {
      const plan = await createShortLink(set3dFlag(new URL(withLinkLevel(shareableHref(), null)).hash, false));
      short = plan && plan + storey;
    } finally {
      working(null);
    }
    const link = short ?? full;
    const done = short ? "Short link copied" : "Short link unavailable: full link copied";
    try {
      await navigator.clipboard.writeText(link);
      flash(done);
      countEvent({ e: "share", fmt: short ? "short" : "full" });
    } catch {
      // The write came after an await, which a browser may refuse (Safari): the link is not lost.
      // The notice offers it again, and a fresh press has the activation the first one spent.
      flash(short ? "Short link ready" : "Link ready", {
        action: {
          label: "Copy",
          run: () =>
            void navigator.clipboard.writeText(link).then(
              () => {
                flash(done);
                countEvent({ e: "share", fmt: short ? "short" : "full" });
              },
              () => flash(COPY_FAILED.link),
            ),
        },
      });
    }
  });

  // Copy-for-LLM — assemble one paste-ready prompt (source + describe() facts +
  // diagnostics with fixes + a spec pointer) so a user can hand the plan to any
  // AI assistant. All client-side; no API key. Same clipboard UX as Copy link. Its button is in the
  // Make-your-own sheet (`#copyLlm`), which the shell forwards here.
  async function copyForLlm() {
    if (await copyPrompt()) flash("LLM prompt copied");
  }

  // Copy SVG / Copy PNG (Share → Export): the export-clean drawing on screen, the storey selected.
  els.copySvgBtn?.addEventListener("click", async () => {
    closeMenu(els.shareMenu);
    const svg = getCleanSvg();
    if (!svg) return;
    try {
      await navigator.clipboard.writeText(svg);
      flash("SVG copied");
      countEvent({ e: "export", fmt: "svg-copy" });
    } catch {
      flash(COPY_FAILED.drawing);
    }
  });
  els.copyPngBtn?.addEventListener("click", async () => {
    closeMenu(els.shareMenu);
    const svg = getCleanSvg();
    if (!svg) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": await svgToPng(svg) })]);
      flash("PNG copied");
      countEvent({ e: "export", fmt: "png-copy" });
    } catch {
      flash(COPY_FAILED.drawing);
    }
  });

  // Image to share (Share → Export): the drawing as a PNG with a credit line the user sees and can
  // turn off before saving. Its own chunk, loaded on the press (social-png.ts).
  els.imageBtn?.addEventListener("click", async () => {
    closeMenu(els.shareMenu);
    const svg = getCleanSvg();
    if (!svg) return;
    try {
      const { openImageDialog } = await import("./social-png.js");
      await openImageDialog({ svg, level: getLevel(), returnTo: els.shareMenu?.querySelector("summary") ?? null });
    } catch (err) {
      onExportError("png", err);
    }
  });

  class PromptUnavailable extends Error {}

  /**
   * The full paste-ready prompt (source + facts + diagnostics) for the current plan: the text, or,
   * while `describe()`, or the fix texts of a plan with diagnostics, are not in yet, a promise of it.
   * An unchecked survey or roof window join cannot supply a complete prompt.
   */
  function llmPrompt(): string | Promise<string> {
    const source = getSource();
    return withPlan(source, () => preparedPrompt(source));
  }

  function preparedPrompt(source: string): string | Promise<string> {
    const world = worldFor(source);
    const site = siteKeepsNow();
    const { diagnostics, ast, windowsUnchecked } = compile(
      source,
      world,
      site,
      undefined,
      KEEP_MEASURES,
      SHEET_RENDERERS,
      EDIT_ADVICE,
    );
    const terrain = terrainUnchecked(ast, site);
    if (terrain || windowsUnchecked) {
      throw new PromptUnavailable("Couldn't copy the prompt. " + uncheckedNotice(terrain, windowsUnchecked));
    }
    const prompt = ({ describe, llmPromptText }: Describes, texts: FixText | undefined) =>
      llmPromptText({
        source,
        facts: describe(source, world, site),
        diagnostics: texts ? (diagnostics ?? []).map((d) => texts.diagnosticToJson(source, d)) : [],
      });
    const core = getCore();
    const needsTexts = !fixText && !!diagnostics?.length;
    if (core && !needsTexts) return prompt(core, fixText);
    return Promise.all([core ?? loadCore(), needsTexts ? loadFixText() : fixText]).then(([c, texts]) =>
      prompt(c, texts),
    );
  }

  /**
   * Copy the prompt; true when it is on the clipboard. When it is not, the status has said why. The
   * write starts before any await (copy-text.ts), so a press made while it is a promise still
   * may copy, and the stage says it is being prepared meanwhile.
   */
  async function copyPrompt(): Promise<boolean> {
    try {
      const prompt = llmPrompt();
      const copied = copyText(prompt);
      if (typeof prompt === "string") await copied;
      else {
        working("Preparing the prompt…");
        await copied.finally(() => working(null));
      }
      return true;
    } catch (err) {
      const cause = err instanceof TextNotReady ? err.cause : err;
      if (cause === OPENING_FAILED || cause instanceof PromptUnavailable) flash((cause as Error).message);
      else flash(err instanceof TextNotReady ? COPY_FAILED.promptNotLoaded : COPY_FAILED.prompt);
      return false;
    }
  }

  // Open in Claude / ChatGPT — open the chat host with a short prompt carrying the
  // plan's share link. This DOES put the plan in the host's URL (the panel says so),
  // unlike Copy link, whose `#z=` fragment never leaves the browser. No tracking
  // parameter, and no inbound query string: the link is origin + path + hash.
  //
  // The share codec is async (CompressionStream) and a click must not await before
  // opening a tab (that spends the user activation popup blockers check). So the
  // current source is encoded AHEAD of the click — at mount, when the sheet opens, on
  // hover, focus and press — into `chatEncoded`, tagged with the source it encodes.
  // The click uses it only if that source is still the editor's text; anything else
  // (a click before the encoding landed, a stale one) takes the copy path below.
  let chatEncoded: { source: string; hash: string } | undefined;
  const shareBase = () => location.origin + location.pathname;
  const chatTarget = (host: ChatHost): { url: string; fits: boolean } => {
    if (chatEncoded?.source !== getSource()) return { url: CHAT_HOSTS[host].base, fits: false };
    return chatHostUrl(host, buildChatPrompt(`${shareBase()}${chatEncoded.hash}`));
  };
  /**
   * Point every link's `href` at what it would open NOW — the prefilled URL while the
   * encoding is current, the bare host otherwise — so the paths that read the `href`
   * as it stands (middle-click, "open in new tab", drag) never carry an older plan.
   * `data-ready` marks a current encoding.
   */
  function syncChatLinks() {
    const fresh = chatEncoded?.source === getSource();
    for (const link of els.chatLinks) {
      if (!isChatHost(link.dataset.chatHost)) continue;
      link.href = chatTarget(link.dataset.chatHost).url;
      if (fresh) link.dataset.ready = "true";
      else delete link.dataset.ready;
    }
  }
  async function encodeForChat() {
    const source = getSource();
    if (chatEncoded?.source === source) return;
    const hash = await encodeSrc(source);
    if (getSource() !== source) return; // edited meanwhile; the next trigger re-encodes
    chatEncoded = { source, hash };
    syncChatLinks();
  }
  /** Copy the full prompt, THEN open the host: a tab opened first can take focus and
   *  make the clipboard write fail. If the popup is then refused, say where to paste. */
  async function copyThenOpen(host: ChatHost, why: string) {
    const { name, base } = CHAT_HOSTS[host];
    if (!(await copyPrompt())) return;
    const tab = window.open(base, "_blank");
    if (tab) {
      tab.opener = null;
      flash(`${why}: full prompt copied, paste it into ${name}`);
    } else {
      flash(`${why}: full prompt copied; open ${name} and paste it`);
    }
  }
  void encodeForChat();
  /** Wire one chat link: encode ahead of the click, open the prefilled host or copy instead. */
  function wireChatLink(link: HTMLAnchorElement) {
    const host = link.dataset.chatHost;
    if (!isChatHost(host)) return;
    for (const type of ["pointerenter", "focus", "pointerdown"])
      link.addEventListener(type, () => {
        void encodeForChat();
        warmFixText();
      });
    link.addEventListener("click", (e) => {
      const fresh = chatEncoded?.source === getSource();
      const { url, fits } = chatTarget(host);
      link.href = url;
      if (fits) return; // the anchor itself opens the prefilled host
      e.preventDefault();
      void copyThenOpen(host, fresh ? "Plan too long for a link" : "Link not ready");
    });
    // A middle-click opens the href as it stands. Stale: open nothing, copy instead.
    // Current but too long (the href is the bare host): let it open, and copy too.
    link.addEventListener("auxclick", (e) => {
      if (e.button !== 1) return;
      const fresh = chatEncoded?.source === getSource();
      if (fresh && chatTarget(host).fits) return;
      if (!fresh) e.preventDefault();
      void copyPrompt().then((copied) => {
        if (copied) flash(`Full prompt copied, paste it into ${CHAT_HOSTS[host].name}`);
      });
    });
  }
  for (const link of els.chatLinks) wireChatLink(link);

  // Saved snapshots (history) — named stashes in localStorage.
  const snapshots = mountSnapshots({
    button: els.savedBtn,
    getSource,
    setSource: (src) => loadSource(src, true),
    // Named for the plan the gallery's trigger names, and the time (snapshots.ts `snapshotName`).
    getName: () => document.getElementById("planName")?.textContent ?? "",
    notify: (msg, undo) => flash(msg, { action: { label: "Undo", run: undo } }),
  });
  // The popover belongs to the menu its button sits in: it closes when that menu does.
  const savedMenu = els.savedBtn.closest("details");
  savedMenu?.addEventListener("toggle", () => {
    if (!savedMenu.open) snapshots.close();
  });

  mountDivider();

  // Share & export → Download: a button per format.
  for (const btn of els.downloadBtns) {
    btn.addEventListener("click", () => {
      // Return focus before the panel disappears, even with reduced motion. A held PNG
      // press can arrive after the user has already moved elsewhere.
      if (document.activeElement === btn) els.shareMenu?.querySelector("summary")?.focus();
      closeMenu(els.shareMenu);
      void downloadCurrent(btn.dataset.download ?? "svg");
    });
  }

  /** Run `repair` on the current source and render its change log into the Lint
   *  tab, with an "Apply fixes" action that swaps the corrected source in. */
  function showRepair(): Promise<void> {
    return onPress("Repair", repairNow);
  }

  /** {@link showRepair}'s apply, synchronous: `src` is the source as it is now. */
  function repairNow(core: ActionsCore, src: string) {
    if (els.repairPanel)
      core.showRepair(els.repairPanel, core.repair(src, worldFor(src).world), (fixed) => {
        loadSource(fixed, false);
        flash(undoable("Repaired"));
      });
  }

  /** The Embed dialog (embed-dialog.ts), its own chunk, loaded on the press, for the plan and the storey as
   *  they are now. A failed load says so, and the next press tries again. */
  async function showEmbed() {
    const src = sourceForLink();
    if (src === null) return;
    const theme = getThemeOverride();
    const level = getLevel();
    // The gallery drawing is the source's own theme; under a View override it would
    // not be the picture on screen, so that case gets the plain link.
    try {
      const [{ openEmbedDialog }, example] = await Promise.all([
        import("./embed-dialog.js"),
        exampleNameForText(src, ctx.builtIns, "edit"),
      ]);
      const drawn = example && !theme ? { example, level } : undefined;
      const hash = await encodeSrc(src);
      countEvent({ e: "share", fmt: "embed" });
      const returnTo = els.shareMenu?.querySelector<HTMLElement>("summary") ?? null;
      openEmbedDialog({ hash, isExample: !!example, drawn, returnTo, flash });
    } catch (err) {
      flash(`Embed did not load: ${reason(err)}`);
    }
  }

  /**
   * The GLB: the whole plan (every storey, whatever the view shows), built with the 3D preview's own
   * path (`plan3d.ts`: the package's main entry, which carries no three.js) and written by the
   * package's writer (`glb-export.ts`), as `archlang3d build` writes it. Both load on the first
   * click, so it works whether or not the 3D view was ever opened; a failed load is retried on the
   * next click. While it loads and writes, the status says so and a second activation is ignored. A
   * plan the 3D package refuses says why, in the status on the stage, as the 3D view does.
   */
  let glbBusy = false;
  async function downloadGlb(source: string) {
    glbBusy = true;
    const buttons = els.downloadBtns.filter((b) => b.dataset.download === "glb");
    for (const b of buttons) b.setAttribute("aria-busy", "true");
    try {
      await preparing("GLB", async () => {
        const [plan3d, writer] = await loadGlbExport();
        await withPlan(source, () => writer.downloadPlanGlb(plan3d, source, worldFor(source).world));
      });
    } finally {
      glbBusy = false;
      for (const b of buttons) b.removeAttribute("aria-busy");
    }
  }

  /**
   * Run `load` for a DXF, TXT, PDF or GLB download, saying on the stage that it is being prepared;
   * the status goes back once it is in. A failed load throws to `downloadCurrent`, which
   * reports it as that export's failure.
   */
  function preparing<T>(format: string, load: () => Promise<T>): Promise<T> {
    working(`Preparing ${format}…`);
    return load().finally(() => working(null));
  }

  /** The Scene of the drawing on screen at this call, with whatever it needs that only the worker has loaded so far. */
  const pressedScene = async (format: string) => {
    const shown = getScene();
    const scene = shown && withPlan(shown.source, shown.read);
    return scene instanceof Promise ? preparing(format, () => scene) : scene;
  };

  // ---- multi-format download (SVG vector · DXF vector · PDF vector · TXT ascii · PNG raster · GLB) ----
  async function downloadCurrent(format: string) {
    // One GLB at a time: a double click writes one file.
    if (format === "glb" && glbBusy) return;
    const clean = getCleanSvg();
    // A GLB needs no SVG, but the same export block applies. Take the source before the writer loads.
    if (clean === undefined || (!clean && format !== "glb")) return;
    const level = getLevel();
    try {
      if (format === "glb") {
        await downloadGlb(getSource());
      } else if (format === "svg") {
        saveBlob(new Blob([clean], { type: "image/svg+xml" }), "svg", level);
      } else if (format === "dxf") {
        const scene = await pressedScene("DXF");
        if (!scene) return;
        const { toDxf } = await preparing("DXF", loadActionsCore);
        const dxf = toDxf(scene, { roomAreas: true, onDiagnostic: (d) => flash(d.message) });
        saveBlob(new Blob([dxf], { type: "application/dxf" }), "dxf", level);
      } else if (format === "txt") {
        // The zero-dep ASCII plan — the same bytes `arch compile -f txt` emits.
        const scene = await pressedScene("TXT");
        if (!scene) return;
        const { renderAscii } = await preparing("TXT", loadActionsCore);
        saveBlob(new Blob([renderAscii(scene)], { type: "text/plain" }), "txt", level);
      } else if (format === "png") {
        saveBlob(await svgToPng(clean), "png", level);
      } else if (format === "pdf") {
        // The CLI's own vector PDF (`toPdf`), drawn in this browser from the Scene on screen:
        // pdfkit's browser build, the exporter and the bundled face are fetched on the first PDF
        // and at no other time, and the plan is sent nowhere.
        const scene = await pressedScene("PDF");
        if (!scene) return;
        const { bytes, note } = await preparing("PDF", async () => (await loadPdfExport()).planPdf(scene, clean));
        saveBlob(new Blob([bytes as BlobPart], { type: "application/pdf" }), "pdf", level);
        if (note) flash(note);
      }
      if (isExportFormat(format)) countEvent({ e: "export", fmt: format });
    } catch (err) {
      onExportError(format, err);
    }
  }

  return {
    // Called on every document change. Resync unconditionally: a change AWAY from the
    // encoded source must drop the link to the bare host, and a change BACK to it (an
    // undo) must restore the prefilled link and `data-ready`, or a middle-click would
    // open the bare host as if it were current.
    sourceChanged: () => syncChatLinks(),
    addChatLinks(links) {
      for (const link of links) {
        if (els.chatLinks.includes(link)) continue;
        els.chatLinks.push(link);
        wireChatLink(link);
      }
      syncChatLinks();
      void encodeForChat();
    },
    warmOnApproach(button) {
      for (const type of ["pointerenter", "focus", "pointerdown"]) button.addEventListener(type, warmFixText);
    },
    prepareChat: () => void encodeForChat(),
    copyForLlm,
  };
}

/** Draggable split divider over the pane seam (desktop two-column layout). It takes the focus too:
 *  ← → move it 2 % (Shift: 10 %), Home / End to its limits, Enter or a double-click back to half. */
function mountDivider(): void {
  const main = document.querySelector<HTMLElement>("main")!;
  const divider = document.createElement("div");
  divider.className = "divider";
  divider.setAttribute("role", "separator");
  divider.setAttribute("aria-label", "Resize panes");
  divider.setAttribute("aria-orientation", "vertical");
  divider.setAttribute("aria-valuemin", "20");
  divider.setAttribute("aria-valuemax", "80");
  divider.tabIndex = 0;
  main.appendChild(divider);

  const applyRatio = (r: number) => {
    main.style.gridTemplateColumns = `${r}fr ${1 - r}fr`;
    // The status notice centres itself over the output pane from this (chrome.css).
    main.style.setProperty("--split", `${r * 100}%`);
    divider.style.left = `${r * 100}%`;
    divider.setAttribute("aria-valuenow", String(Math.round(r * 100)));
  };
  let ratio = parseFloat(readStr(KEYS.split) ?? "");
  if (!(ratio > 0.1 && ratio < 0.9)) ratio = 0.5;
  applyRatio(ratio);
  const setRatio = (r: number) => {
    ratio = Math.min(0.8, Math.max(0.2, r));
    applyRatio(ratio);
    writeStr(KEYS.split, String(ratio));
  };

  divider.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 0.1 : 0.02;
    if (e.key === "ArrowLeft") setRatio(ratio - step);
    else if (e.key === "ArrowRight") setRatio(ratio + step);
    else if (e.key === "Home") setRatio(0.2);
    else if (e.key === "End") setRatio(0.8);
    else if (e.key === "Enter") setRatio(0.5);
    else return;
    e.preventDefault();
  });
  divider.addEventListener("dblclick", () => setRatio(0.5));

  divider.addEventListener("pointerdown", (e) => {
    if (window.innerWidth <= 900) return; // one-view phone layout — divider is inert
    e.preventDefault();
    divider.setPointerCapture(e.pointerId);
    divider.classList.add("dragging");
    const onMove = (ev: PointerEvent) => {
      const rect = main.getBoundingClientRect();
      ratio = Math.min(0.8, Math.max(0.2, (ev.clientX - rect.left) / rect.width));
      applyRatio(ratio);
    };
    const onUp = () => {
      divider.classList.remove("dragging");
      divider.removeEventListener("pointermove", onMove);
      divider.removeEventListener("pointerup", onUp);
      writeStr(KEYS.split, String(ratio));
    };
    divider.addEventListener("pointermove", onMove);
    divider.addEventListener("pointerup", onUp);
  });

  // Keep the divider aligned to the seam on viewport resize.
  window.addEventListener("resize", () => applyRatio(ratio));
}
