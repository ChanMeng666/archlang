/**
 * Full screen for the viewer (card EMB.7), apart from the handshake so a test can drive it.
 *
 * The button exists only when something can really grant it, and "full screen" always means the
 * display mode a host granted or the browser's Fullscreen API, never an in-frame enlargement:
 *  - host: the host lists "fullscreen" in `availableDisplayModes`; the page asks with
 *    `ui/request-display-mode` and believes the mode in the answer, not the one it asked for;
 *  - page: a top-level page (no host) uses `requestFullscreen` on the stage when the browser offers it;
 *  - neither: the button stays hidden and the in-frame zoom, pan and Fit are all there is.
 * A refusal or a rejection leaves the plan as it was and says so. The drawing and its view are never
 * rebuilt here: a size change reaches `view.ts`'s observer, which refits AUTO and leaves MANUAL alone.
 * Focus is returned to the button only after the person's own action (the button or Esc), and only
 * when focus is still on the element that had it at the request or was lost; a host-driven change and
 * any message never move it. One request is open at a time (the button is disabled meanwhile); its
 * answer always updates the mode, but its message and its focus are dropped when the page has moved
 * on to another call (`token` changed), as every async step of the page is.
 */
export interface DisplayHost {
  request(p: { mode: "inline" | "fullscreen" }): Promise<{ mode?: string } | undefined>;
}

export interface DisplayParts {
  doc: Document;
  stage: HTMLElement;
  button: HTMLButtonElement;
  host?: DisplayHost;
  /** Whether this page is the top-level document (the only page that tries the Fullscreen API). */
  topLevel: boolean;
  /** Where a refusal is worded: inside the stage, so it is seen in full screen too. */
  say(message: string): void;
  /** The page's own counter, bumped whenever it shows something else; an answer for an older one says nothing. */
  token?: () => number;
}

export interface Display {
  context(ctx: { displayMode?: string; availableDisplayModes?: string[] } | undefined): void;
  /** Full screen is on now, by the host or by the browser. */
  readonly full: boolean;
  /** Who would grant it; undefined means no button. */
  readonly via: "host" | "page" | undefined;
}

export function createDisplay({ doc, stage, button, host, topLevel, say, token = () => 0 }: DisplayParts): Display {
  let hostMode = "inline";
  let available: string[] | undefined;
  let pending = false;
  let isFull = false;
  /** The element that had focus when the person last asked. */
  let focusAt: Element | null = null;

  const native = () => doc.fullscreenElement === stage;
  const full = () => hostMode === "fullscreen" || native();
  const via = (): "host" | "page" | undefined => {
    if (host && (hostMode === "fullscreen" || available?.includes("fullscreen"))) return "host";
    return topLevel && doc.fullscreenEnabled && typeof stage.requestFullscreen === "function" ? "page" : undefined;
  };

  function sync(): void {
    isFull = full();
    button.hidden = via() === undefined;
    button.textContent = isFull ? "Exit" : "Full screen";
    button.setAttribute("aria-label", isFull ? "Exit full screen" : "Full screen");
    // The host's frame is the screen: the page's other content is behind the stage, so it is not reachable.
    const behind = hostMode === "fullscreen";
    if (behind) doc.documentElement.dataset.display = "fullscreen";
    else delete doc.documentElement.dataset.display;
    for (const e of Array.from(stage.parentElement?.children ?? [])) if (e !== stage) (e as HTMLElement).inert = behind;
  }

  function restoreFocus(): void {
    const a = doc.activeElement;
    if (!a || a === doc.body || a === focusAt) button.focus({ preventScroll: true });
  }

  async function change(want: "inline" | "fullscreen"): Promise<void> {
    if (pending) return;
    pending = true;
    button.disabled = true;
    focusAt = doc.activeElement;
    const at = token();
    let said = "";
    try {
      const how = via();
      if (how === "host") {
        const r = await host!.request({ mode: want });
        hostMode = r?.mode ?? hostMode;
        if (hostMode !== want)
          said =
            want === "inline"
              ? "The host did not leave full screen."
              : "The host kept the plan where it was; zoom, pan and Fit still work here.";
      } else if (how === "page") {
        if (want === "fullscreen") await stage.requestFullscreen();
        else if (native()) await doc.exitFullscreen();
      }
    } catch {
      said =
        want === "inline"
          ? "Full screen could not be left this way; the host's own control or Esc may."
          : "Full screen was refused; zoom, pan and Fit still work here.";
    }
    pending = false;
    button.disabled = false;
    sync();
    if (at !== token()) return;
    say(said);
    restoreFocus();
  }

  button.addEventListener("click", () => void change(full() ? "inline" : "fullscreen"));
  doc.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !e.repeat && !e.isComposing && !e.defaultPrevented && hostMode === "fullscreen")
      void change("inline");
  });
  // The browser leaves its own full screen on Esc without asking the page.
  doc.addEventListener("fullscreenchange", () => {
    const was = isFull;
    sync();
    if (was && !isFull) restoreFocus();
  });
  sync();

  return {
    context(ctx) {
      if (!ctx) return;
      if (ctx.availableDisplayModes) available = ctx.availableDisplayModes;
      if (ctx.displayMode) hostMode = ctx.displayMode;
      sync();
    },
    get full() {
      return full();
    },
    get via() {
      return via();
    },
  };
}
