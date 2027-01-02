/**
 * A live preview on this machine (e.g. a page that follows a file on disk) frames the playground
 * and sends it the plan on every change: `{ type: "archlang-source", source }`. The first plan
 * opens like a plan picked, fitted to the view; a later one is taken like an edit, so zoom,
 * storey and view stay. The framing page learns it may send from `{ type: "archlang-ready" }`,
 * which a reload of the playground sends again. Only the parent page, served from this machine,
 * is heard.
 *
 * Dev only: main.ts loads this module behind `import.meta.env.DEV`, so the deployed playground,
 * which refuses to be framed by another origin (`public/_headers`), does not carry it.
 */

/** The message the playground sends its parent page once it listens. */
export const READY = "archlang-ready";
/** The message that carries a plan. */
export const SOURCE = "archlang-source";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** The part of `window` read here. */
export interface LiveWindow {
  readonly parent: { postMessage(message: unknown, targetOrigin: string): void };
  addEventListener(type: "message", listener: (e: MessageEvent) => void): void;
}

/** What the playground does with a plan (main.ts). */
export interface LiveTarget {
  /** Resolves `true` once a plan can be drawn, `false` if the compiler did not load. */
  ready(): Promise<boolean>;
  /** The text the playground holds. */
  current(): string;
  /** Open `source` as a new plan, fitted to the view. */
  open(source: string): void;
  /** Take `source` like an edit of the plan on screen. */
  edit(source: string): void;
}

/** Whether `e` comes from the parent page of `win`, served from a loopback host. */
export function fromLocalParent(win: LiveWindow, e: MessageEvent): boolean {
  if ((win.parent as unknown) === win || e.source !== (win.parent as unknown)) return false;
  try {
    return LOOPBACK.has(new URL(e.origin).hostname);
  } catch {
    return false;
  }
}

/** Take plans from the parent page of `win`, if framed. Plans are applied in the order they came. */
export function listenForLiveSource(win: LiveWindow, target: LiveTarget): void {
  if ((win.parent as unknown) === win) return;
  let opened = false;
  let queue = Promise.resolve();
  win.addEventListener("message", (e) => {
    if (!fromLocalParent(win, e)) return;
    const data = e.data as { type?: unknown; source?: unknown } | null;
    if (data?.type !== SOURCE || typeof data.source !== "string") return;
    // The editor gives its text back with `\n` line ends: a file saved with `\r\n` must compare
    // equal to it, or every resend of it would be an edit.
    const source = data.source.replace(/\r\n?/g, "\n");
    queue = queue.then(async () => {
      if (!(await target.ready())) return;
      if (!opened) {
        opened = true;
        target.open(source);
      } else if (source !== target.current()) {
        target.edit(source);
      }
    });
  });
  win.parent.postMessage({ type: READY }, "*");
}
