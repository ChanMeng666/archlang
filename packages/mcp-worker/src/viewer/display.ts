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
 * when focus was lost or still in the stage; a host-driven change and any message never move it.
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
  say(message: string): void;
}

export interface Display {
  context(ctx: { displayMode?: string; availableDisplayModes?: string[] } | undefined): void;
  /** Full screen is on now, by the host or by the browser. */
  readonly full: boolean;
  /** Who would grant it; undefined means no button. */
  readonly via: "host" | "page" | undefined;
}

export function createDisplay({ doc, stage, button, host, topLevel, say }: DisplayParts): Display {
  let hostMode = "inline";
  let available: string[] | undefined;
  let seq = 0;

  const native = () => doc.fullscreenElement === stage;
  const full = () => hostMode === "fullscreen" || native();
  const via = (): "host" | "page" | undefined => {
    if (host && (hostMode === "fullscreen" || available?.includes("fullscreen"))) return "host";
    return topLevel && doc.fullscreenEnabled && typeof stage.requestFullscreen === "function" ? "page" : undefined;
  };

  function sync(): void {
    button.hidden = via() === undefined;
    button.textContent = full() ? "Exit" : "Full screen";
    button.setAttribute("aria-label", full() ? "Exit full screen" : "Full screen");
    if (hostMode === "fullscreen") doc.documentElement.dataset.display = "fullscreen";
    else delete doc.documentElement.dataset.display;
  }

  function restoreFocus(): void {
    const a = doc.activeElement;
    if (!a || a === doc.body || stage.contains(a)) button.focus({ preventScroll: true });
  }

  async function change(want: "inline" | "fullscreen"): Promise<void> {
    const run = ++seq;
    const how = via();
    try {
      if (how === "host") {
        const r = await host!.request({ mode: want });
        if (run !== seq) return;
        hostMode = r?.mode ?? hostMode;
        if (hostMode !== want) say("The host kept the plan where it was; zoom, pan and Fit still work here.");
      } else if (how === "page") {
        if (want === "fullscreen") await stage.requestFullscreen();
        else if (native()) await doc.exitFullscreen();
      }
    } catch {
      if (run !== seq) return;
      say("Full screen was refused; zoom, pan and Fit still work here.");
    }
    sync();
    restoreFocus();
  }

  button.addEventListener("click", () => void change(full() ? "inline" : "fullscreen"));
  doc.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && hostMode === "fullscreen") void change("inline");
  });
  // The browser leaves its own full screen on Esc without asking the page.
  doc.addEventListener("fullscreenchange", () => {
    const was = button.textContent === "Exit";
    sync();
    if (was && !full()) restoreFocus();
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
