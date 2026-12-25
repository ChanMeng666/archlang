/**
 * The header/panel action buttons: Format, Finish and Saved (the More menu), Repair furniture, the
 * Share menu (Copy link, short or full; Embed; Export: Copy SVG / PNG and the downloads, SVG · PNG ·
 * PDF · DXF · TXT · GLB, ruling PG-D5), Copy for LLM and Open in Claude / ChatGPT (the Make-your-own
 * sheet's, which the shell hands over once the sheet is drawn), and the draggable pane divider.
 * Each is wired from an explicit context so main.ts stays composition-only.
 */
import type { FinishResult, Scene } from "archlang";
import { compile } from "./compiler.js";
import { copyText, TextNotReady } from "./copy-text.js";
import { describe } from "./describe-core.js";
import { worldFor } from "./lib-world.js";
import { escapeHtml } from "./escape.js";
import { embedSnippets, exampleImageUrl } from "./embed-snippets.js";
import { exampleNameFor } from "./examples.js";
import { buildChatPrompt, buildLlmPrompt, CHAT_HOSTS, type ChatHost, chatHostUrl, isChatHost } from "./llm-prompt.js";
import { createShortLink, encodeSrc, set3dFlag, shareableHref, updateHash } from "./share.js";
import { closeMenu as closeMenuAnimated } from "./menu-motion.js";
import { COPY_FAILED, type FlashOpts, undoable } from "./notice-core.js";
import { mountSnapshots } from "./snapshots.js";
import { KEYS, readStr, writeStr } from "./storage.js";
import { lazyOnce } from "./lazy-once.js";
import { sparesData } from "./save-data.js";
import { withLinkLevel } from "./levels.js";
import { PDF_PICTURE_NOTE, paperSizeMm, picturePageSize, saveBlob, svgToCanvas } from "./raster-export.js";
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
type ActionsCore = typeof import("./press-core.js");
const loadActionsCore = lazyOnce((): Promise<ActionsCore> => import("./press-core.js"));
/** Download PDF's door (pdf-export.ts): pdfkit and the core's exporter, on the first PDF only. */
const loadPdfExport = lazyOnce(() => import("./pdf-export.js"));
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
/** A browser with no `requestIdleCallback` (Safari) waits this long instead, as main.ts's idle import does. */
const IDLE_FALLBACK_MS = 3000;
/**
 * Load them when the browser has time to spare (main.ts calls it once a drawing is on screen), so
 * Copy for LLM works offline from then on. Not under Save-Data or on 2g (ruling MP-D4), where the
 * pointer, the focus or a press on a button that copies a prompt loads them.
 */
export function warmFixTextWhenIdle(): void {
  if (sparesData(navigator)) return;
  if ("requestIdleCallback" in window) requestIdleCallback(warmFixText);
  else setTimeout(warmFixText, IDLE_FALLBACK_MS);
}
/** The message of a load failure, for the status. */
const reason = (err: unknown) => (err as { message?: string })?.message ?? err;

/** The `finish` notes that ask something of the author: all but a room it has no pieces for. */
const declined = (result: FinishResult): FinishResult["unresolved"] =>
  result.unresolved.filter((u) => u.scope === undefined);

/** Close a header disclosure (a no-op when it is absent). */
function closeMenu(menu: HTMLDetailsElement | null): void {
  if (menu) closeMenuAnimated(menu);
}

interface ActionsCtx {
  getSource: () => string;
  loadSource: (src: string, refit?: boolean) => void;
  flash: (msg: string, opts?: FlashOpts) => void;
  /** The export-clean SVG (annotations stripped); empty when nothing is rendered. */
  getCleanSvg: () => string;
  getScene: () => Scene | null | undefined;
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
   * Run a press of Format, Finish or Repair: await the core, then read the source as it is THEN and
   * apply, in one synchronous step with no await between the read and the apply. So a press applies
   * to the current document, and two presses during one load apply in turn, the second to the
   * first's result (each continuation runs whole before the next). When the core did not load, the
   * status says so and nothing runs.
   */
  async function onPress(what: string, run: (core: ActionsCore, src: string) => void): Promise<void> {
    let core: ActionsCore;
    try {
      core = await loadActionsCore();
    } catch (err) {
      flash(`${what} did not load: ${reason(err)}`);
      return;
    }
    run(core, getSource());
  }

  // Format (idempotent, comment-preserving) — rewrite the source in place.
  els.formatBtn?.addEventListener("click", () =>
    onPress("Format", (core, src) => {
      const out = core.format(src);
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
    const m = declined(result).length;
    if (result.changed) loadSource(result.source, false);
    if (result.changed || m > 0 || els.finishPanel?.hidden !== false) showFinish(core, result);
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

  const fullLink = () => shareableHref(withLinkLevel(location.href, ctx.getLinkLevel()));

  // Copy permalink (B5) — the hash carries the source; copy the full URL. A shared link carries
  // the plan and never the edit-mode flag, so whoever opens it sees the drawing first; copied from
  // the 3D preview it keeps `&3d` (card X5), so it opens on the 3D preview.
  els.copyLinkBtn.addEventListener("click", async () => {
    closeMenu(els.shareMenu);
    await updateHash(getSource(), isEditing, is3d, ctx.getLinkLevel); // ensure the URL reflects the latest edit
    try {
      await navigator.clipboard.writeText(fullLink());
      flash("Link copied");
      countEvent({ e: "share", fmt: "full" });
    } catch {
      flash(COPY_FAILED.link);
    }
  });

  // Copy short link (ADR 0034) — the one action that sends the plan to a server, and only
  // because it was chosen next to the note that says so. Any failure (offline, refused, a host
  // with no server) copies the full link instead, which always works. A short link's id names the
  // plan alone (`/s/<id>` lands on its `#z=` link) and the storey rides behind it (RM9.352), so it
  // opens on the drawing even from the 3D preview; the full link it falls back to keeps `&3d`.
  els.copyShortLinkBtn?.addEventListener("click", async () => {
    closeMenu(els.shareMenu);
    await updateHash(getSource(), isEditing, is3d, ctx.getLinkLevel);
    const full = fullLink();
    const storey = ctx.getShortLinkLevel();
    // The server call can take a few seconds (share.ts's timeout): say so while it runs.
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
      const canvas = await svgToCanvas(svg);
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob! })]);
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

  /**
   * The full paste-ready prompt (source + facts + diagnostics) for the current plan: the text, or,
   * for a plan with diagnostics whose fix texts are not in yet, a promise of it. Either way it is
   * the plan as it is now.
   */
  function llmPrompt(): string | Promise<string> {
    const source = getSource();
    // A plan that imports reads the bundled library modules (libs.ts, card SR8.2), as its render did.
    const world = worldFor(source);
    const facts = describe(source, world);
    const { diagnostics } = compile(source, world);
    const prompt = (texts: FixText | undefined) =>
      buildLlmPrompt({
        source,
        facts,
        diagnostics: texts ? (diagnostics ?? []).map((d) => texts.diagnosticToJson(source, d)) : [],
      });
    return fixText || !diagnostics?.length ? prompt(fixText) : loadFixText().then(prompt);
  }

  /**
   * Copy the prompt; true when it is on the clipboard. When it is not, the status has said why. The
   * write starts before any await (copy-text.ts), so a press made while the fix texts load still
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
      flash(err instanceof TextNotReady ? COPY_FAILED.promptNotLoaded : COPY_FAILED.prompt);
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

  // Share → Export → Download: a button per format.
  for (const btn of els.downloadBtns) {
    btn.addEventListener("click", () => {
      closeMenu(els.shareMenu);
      void downloadCurrent(btn.dataset.download ?? "svg");
    });
  }

  /** Render what `finish` added and what it declined into the Checks tab's Lint section, in the
   *  same change-log form Repair uses. */
  function showFinish(core: ActionsCore, result: FinishResult) {
    const panel = els.finishPanel;
    if (!panel) return;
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
    const changeRows = result.changes
      .map(
        (c) =>
          `<li><code>${escapeHtml(c.text)}</code> <span class="repair-cat">${escapeHtml(c.stage)}` +
          `${c.room ? ` · ${escapeHtml(c.room)}` : ""}${c.kind === "replaced" ? " · replaced" : ""}</span>` +
          `<span class="repair-reason">${escapeHtml(c.reason)}</span></li>`,
      )
      .join("");
    const unresolvedRows = asked
      .map((u) => {
        // A whole-plan note (e.g. "the plan does not compile") names no statement or room.
        const what = u.statement ?? u.room;
        const codes = u.codes?.length ? ` (${u.codes.map(escapeHtml).join(", ")})` : "";
        return `<li class="repair-un">${what ? `<code>${escapeHtml(what)}</code> ` : ""}${escapeHtml(u.reason)}${codes}</li>`;
      })
      .join("");
    // The notes may say "rerun with --reissue", a CLI flag. Offer it here when — and only
    // when — reissuing would actually change the sheet (`paper`/`scale`, nothing else).
    const now = getSource();
    const canReissue = asked.length > 0 && core.finish(now, { reissue: true, ...worldFor(now) }).changed;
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
      outside +
      // The core's note names the CLI flag; say what it is called here.
      (canReissue ? `<p class="repair-un-h">Here, Reissue sheet does what <code>--reissue</code> does.</p>` : "");
    panel.querySelector(".finish-reissue")?.addEventListener("click", () => void runFinish(true));
  }

  /** Run `repair` on the current source and render its change log into the Lint
   *  tab, with an "Apply fixes" action that swaps the corrected source in. */
  function showRepair(): Promise<void> {
    return onPress("Repair", repairNow);
  }

  /** {@link showRepair}'s apply, synchronous: `src` is the source as it is now. */
  function repairNow(core: ActionsCore, src: string) {
    const repairPanel = els.repairPanel;
    if (!repairPanel) return;
    const result = core.repair(src);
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
      loadSource(result.source, false);
      repairPanel.hidden = true;
      flash(undoable("Repaired"));
    });
  }

  /** Present a copyable iframe snippet that embeds the current plan via the
   *  chrome-less embed page, and a Markdown snippet linking the playground share URL
   *  (`embed.html` is a page, not an image), using the shared `#z=` share codec.
   *  An unedited bundled example shows its docs-site drawing (the storey on screen). */
  async function showEmbed() {
    const src = getSource();
    const hash = await encodeSrc(src);
    const base = location.origin + location.pathname.replace(/[^/]*$/, "");
    const example = exampleNameFor(src);
    // The gallery drawing is the source's own theme; under a View override it would
    // not be the picture on screen, so that case gets the plain link.
    const imageUrl = example && !getThemeOverride() ? exampleImageUrl(example, getLevel()) : undefined;
    const { embedUrl, iframe, markdown: md } = embedSnippets(base, hash, imageUrl);
    countEvent({ e: "share", fmt: "embed" });
    // A native <dialog> opened with showModal(), as Contribute's and Make your own's are: Escape, the
    // backdrop and × close it, the page behind is inert, and the focus goes back to Share.
    const dialog = document.createElement("dialog");
    dialog.className = "embed-dialog";
    dialog.setAttribute("aria-labelledby", "embedTitle");
    dialog.innerHTML =
      `<div class="embed-box">` +
      `<div class="embed-head"><strong id="embedTitle">Embed this plan</strong><button class="embed-close" type="button" aria-label="Close">×</button></div>` +
      `<label for="embedCode">iframe (HTML)</label><textarea id="embedCode" class="embed-code" readonly rows="3">${escapeHtml(iframe)}</textarea>` +
      `<label for="embedMd">${
        imageUrl
          ? "Markdown (this example's drawing, linking to the plan)"
          : example
            ? "Markdown link (the hosted drawing is in the plan's own theme, not a theme override; download an SVG for this one)"
            : "Markdown link (an edited plan has no hosted image; download an SVG for one)"
      }</label>` +
      `<input id="embedMd" class="embed-link embed-md" readonly value="${escapeHtml(md)}" />` +
      `<label for="embedLink">Live editable link</label><input id="embedLink" class="embed-link embed-live" readonly value="${escapeHtml(embedUrl)}&editable=1" />` +
      `<div class="embed-actions">${copyLabel("iframe", "Copy iframe")}${copyLabel("md", "Copy Markdown")}` +
      `<a class="embed-open" href="${embedUrl}&editable=1" target="_blank" rel="noopener">Open embed ↗</a></div>` +
      `</div>`;
    // One at a time: a dialog still fading out from the last press goes now.
    for (const old of document.querySelectorAll("dialog.embed-dialog")) old.remove();
    document.body.appendChild(dialog);
    const returnTo = els.shareMenu?.querySelector<HTMLElement>("summary") ?? null;
    dialog.addEventListener("close", () => {
      returnTo?.focus();
      // Removed once its exit (panels.css, --dur-base-out) is over.
      setTimeout(() => dialog.remove(), 300);
    });
    dialog.addEventListener("click", (e) => {
      const target = e.target as Element | null;
      if (target === dialog || target?.closest(".embed-close")) dialog.close();
    });
    for (const btn of dialog.querySelectorAll<HTMLButtonElement>(".embed-copy")) {
      let reset: ReturnType<typeof setTimeout> | undefined;
      btn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(btn.dataset.snippet === "md" ? md : iframe);
          // The dialog stays open, so the other snippet is one press away; the button says so.
          btn.classList.add("is-done");
          clearTimeout(reset);
          reset = setTimeout(() => btn.classList.remove("is-done"), 1500);
        } catch {
          flash(COPY_FAILED.snippet);
        }
      });
    }
    dialog.showModal();
  }

  /** A copy button whose two labels share one grid cell, so "Copied" never changes its width. */
  function copyLabel(snippet: string, label: string): string {
    return (
      `<button class="embed-copy copy-swap" data-snippet="${snippet}" type="button">` +
      `<span class="copy-idle">${label}</span><span class="copy-done">Copied</span></button>`
    );
  }

  /**
   * The GLB: the whole plan (every storey, whatever the view shows), built with the 3D preview's own
   * path (`plan3d.ts`: the package's main entry, which carries no three.js) and written by the
   * package's writer (`glb-export.ts`), as `archlang3d build` writes it. Both load on the first
   * click, so it works whether or not the 3D view was ever opened; a failed load is retried on the
   * next click. While it loads and writes, the status says so and a second activation is ignored. A
   * plan the 3D package refuses says why, in the status on the stage, as the 3D view does.
   */
  let glbChunks: Promise<[typeof import("./plan3d.js"), typeof import("./glb-export.js")]> | undefined;
  let glbBusy = false;
  async function writeGlb() {
    glbChunks ??= Promise.all([import("./plan3d.js"), import("./glb-export.js")]);
    let mods: Awaited<NonNullable<typeof glbChunks>>;
    try {
      mods = await glbChunks;
    } catch (err) {
      glbChunks = undefined;
      throw err;
    }
    const [plan3d, writer] = mods;
    const source = getSource();
    const adapted = plan3d.adapt3d(source, worldFor(source).world);
    if (!adapted.ok) throw new Error(`no 3D preview: ${adapted.refusal.message}`);
    await writer.downloadGlb(plan3d.mesh3d(adapted.scene));
  }
  async function downloadGlb() {
    if (glbBusy) return; // one GLB at a time: a double click writes one file
    glbBusy = true;
    const buttons = els.downloadBtns.filter((b) => b.dataset.download === "glb");
    for (const b of buttons) b.setAttribute("aria-busy", "true");
    working("Preparing GLB…");
    let failed = false;
    let error: unknown;
    try {
      await writeGlb();
    } catch (err) {
      failed = true;
      error = err;
    } finally {
      glbBusy = false;
      for (const b of buttons) b.removeAttribute("aria-busy");
      working(null);
    }
    if (failed) onExportError("glb", error);
    else countEvent({ e: "export", fmt: "glb" });
  }

  /**
   * The press-only core for a DXF or TXT download, saying on the stage that it is being prepared
   * while it loads (as the GLB does); the status goes back once it is in. A failed load throws to
   * `downloadCurrent`, which reports it as that export's failure.
   */
  async function coreForExport(format: string): Promise<ActionsCore> {
    working(`Preparing ${format}…`);
    try {
      return await loadActionsCore();
    } finally {
      working(null);
    }
  }

  // ---- multi-format download (SVG vector · DXF vector · PDF vector · TXT ascii · PNG raster · GLB) ----
  async function downloadCurrent(format: string) {
    if (format === "glb") {
      await downloadGlb();
      return;
    }
    const clean = getCleanSvg();
    if (!clean) return;
    const level = getLevel();
    try {
      if (format === "svg") {
        saveBlob(new Blob([clean], { type: "image/svg+xml" }), "svg", level);
      } else if (format === "dxf") {
        const scene = getScene();
        if (!scene) return;
        const { toDxf } = await coreForExport("DXF");
        saveBlob(new Blob([toDxf(scene, { roomAreas: true })], { type: "application/dxf" }), "dxf", level);
      } else if (format === "txt") {
        // The zero-dep ASCII plan — the same bytes `arch compile -f txt` emits.
        const scene = getScene();
        if (!scene) return;
        const { renderAscii } = await coreForExport("TXT");
        saveBlob(new Blob([renderAscii(scene)], { type: "text/plain" }), "txt", level);
      } else if (format === "png") {
        const canvas = await svgToCanvas(clean);
        const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
        saveBlob(blob!, "png", level);
      } else if (format === "pdf") {
        // The CLI's own vector PDF (`toPdf`), drawn in this browser from the Scene on screen:
        // pdfkit's browser build, the exporter and the bundled face are fetched on the first PDF
        // and at no other time, and the plan is sent nowhere.
        const scene = getScene();
        if (!scene) return;
        working("Preparing PDF…");
        let bytes: Uint8Array;
        let picture = false;
        try {
          const { vectorPdf, picturePdf } = await loadPdfExport();
          const vector = await vectorPdf(scene);
          bytes = vector.bytes;
          if (vector.undrawn > 0) {
            // The page carries one face, and some of this text is not in it (a CJK label). Vector,
            // it would be empty boxes: save a picture instead, lettered by the browser's fonts.
            const canvas = await svgToCanvas(clean);
            const page = picturePageSize(paperSizeMm(clean), canvas);
            bytes = await picturePdf(canvas.toDataURL("image/png"), page.width, page.height);
            picture = true;
          }
        } finally {
          working(null);
        }
        saveBlob(new Blob([bytes as BlobPart], { type: "application/pdf" }), "pdf", level);
        if (picture) flash(PDF_PICTURE_NOTE);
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
