/**
 * The marked statement on the drawing (card RM9.64): the one piece of state both directions share,
 * the shapes it outlines (`.pg-mark`, editor.css) and their width on screen. Loaded with the first
 * click on a shape (main.ts `pickSpan`) or with edit mode (edit-mode.ts, which marks from the caret,
 * source-mark.ts), never on a visit that only looks: main.ts keeps the calls, not the code.
 */
import type { PlanHit } from "./interact.js";
import { libFilesNow } from "./libs.js";
import { sameSource } from "./mark-span.js";
import { wallAt, wallOverlay } from "./wall-overlay.js";
import type { WallPath, WallRequest } from "./wall-paths.js";

/** A drawing with imports needs the compiler's per-shape check as well as the usual text match. */
export const marksIndex = (
  drawn: string | undefined,
  doc: string,
  hasImports: boolean,
  local?: Map<string, string>,
): boolean => drawn === doc && (local !== undefined || !hasImports);

export interface MarkCtx {
  /** The text the drawing on screen was drawn from, when known. */
  drawnSrc: () => string | undefined;
  /** The drawing's own parse decides this, including before the first live render. */
  hasImports: () => boolean;
  /** Local ids and spans on the storey being shown, when the plan imports. */
  localSpans: () => Map<string, string> | undefined;
  /** The visible storey and, in edit mode, candidate ranges from the local parse. */
  wallPage: () => { level: number | null; wallRanges?: Uint32Array };
  /** The plan's text now: the editor's, or the page's while there is no editor. */
  currentSource: () => string;
}

export interface Marks {
  /** Mark a statement of the drawing on screen (null: none): the editor's caret. */
  set(span: string | null): void;
  /** A shape was clicked: mark its statement, and reveal it in the editor once there is one. */
  pick(shape: PlanHit): void;
  /** A later caret move or edit supersedes a click. A redraw alone does not. */
  cancelPick(): void;
  /** Request geometry only when the caret could be on a wall. */
  loadWalls(pos: number, refresh: () => void): void;
  /** Local wall statements on this page, absent from the sheet's data-span attributes. */
  wallSpans(): Set<string> | undefined;
  /** The shape's span if it belongs to this source file. */
  spanOf(shape: Element): string | null;
  /** How the editor reveals a picked statement (edit-mode.ts). */
  revealWith(reveal: (span: string) => void): void;
  /**
   * The text changed (an edit, a knob, another plan): a mark of another text is dropped, so a plan
   * left and opened again comes back unmarked; the rest is outlined only while the drawing indexes
   * the text (a redrawn drawing is painted by itself).
   */
  paint(): void;
  /** The marked span and the text it indexes. */
  held(): { span: string; src: string } | undefined;
  /** The drawing on screen while its spans index `text`, else null. */
  drawing(text: string): Element | null;
}

let one: Marks | undefined;
/** The page's one mark (made on the first call, with the first call's `ctx`). */
export const marks = (ctx: MarkCtx): Marks => (one ??= create(ctx));

export { sameSource };

function create({ drawnSrc, currentSource, hasImports, localSpans, wallPage }: MarkCtx): Marks {
  // The pan/zoom stage that holds the drawing, and its viewport (index.html).
  const stage = document.querySelector<HTMLElement>(".pz-stage")!;
  const viewport = document.querySelector<HTMLElement>(".pz-viewport")!;
  const paintWalls = wallOverlay(stage);
  // One active job and only the latest requested page. Reuse the worker
  // across edits, but never draw an old centreline on changed text or a
  // different storey: even an identical source range can now be elsewhere.
  type Page = {
    source: string;
    level: number | null;
    paths?: WallPath[];
    spans?: Set<string>;
    refresh?: () => void;
    pick?: () => void;
  };
  let page: Page | undefined;
  const current = () => (page && page.source === drawnSrc() && page.level === wallPage().level ? page : undefined);
  let worker: Worker | undefined;
  let busy = false;
  const resolve = async (next: Page) => {
    busy = true;
    try {
      const { WALL_WORKER_URL, resolvePage } = await import("./wall-paths.js");
      if (next !== page) return;
      const { source, level } = next;
      const job: WallRequest = { source, level, files: libFilesNow(source) };
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        next.paths = await new Promise<WallPath[]>((accept, reject) => {
          worker ??= new Worker(WALL_WORKER_URL, { type: "module", name: "archlang-walls" });
          worker.onmessage = (e: MessageEvent<WallPath[]>) => accept(e.data);
          worker.onerror = worker.onmessageerror = reject;
          timer = setTimeout(reject, 8_000); // Same deadline as the compile worker.
          worker.postMessage(job);
        });
      } catch {
        worker?.terminate();
        worker = undefined;
        if (next === page) next.paths = resolvePage(job);
      } finally {
        clearTimeout(timer);
      }
      if (next !== page || !next.paths) return;
      next.spans = new Set(next.paths.map((w) => w.span));
      next.refresh?.();
      next.pick?.();
      next.pick = next.refresh = undefined;
    } catch {
      if (next === page) page = undefined;
    } finally {
      busy = false;
      if (page && page !== next) void resolve(page);
    }
  };
  const request = (source: string): Page => {
    const existing = current();
    if (existing) return existing;
    page = { source, level: wallPage().level };
    if (!busy) void resolve(page);
    return page;
  };
  let selection = 0;
  let span: string | null = null;
  let src: string | undefined;
  let reveal: ((span: string) => void) | undefined;
  /** The outline's widths in screen px (`--pg-k`): the drawing's user units per screen px. */
  const scale = () => {
    const a = span && stage.querySelector("svg")?.getScreenCTM()?.a;
    if (a) viewport.style.setProperty("--pg-k", `${1 / a}`);
  };
  // After each pan or zoom (the stage's `style`); at the end of a glide, a CSS transition whose
  // style is set at its start, so the CTM read then is still the start's (no glide under reduced
  // motion: the style alone says where it is); and when the drawing comes back on screen (the
  // 3D preview, the phone's Code view), as hidden its CTM is the identity.
  new MutationObserver(scale).observe(stage, { attributeFilter: ["style"] });
  stage.addEventListener("transitionend", scale);
  new ResizeObserver(scale).observe(viewport);
  // A library statement can have the very same range, even the same words. Check the
  // specific shape for clicks, the room card and both directions of highlighting.
  const spanOf = (shape: Element): string | null => {
    const s = shape.getAttribute("data-span");
    const local = localSpans();
    if (!s) return null;
    if (!local) return drawnSrc() !== undefined && !hasImports() ? s : null;
    const id = shape.getAttribute("data-arch-id");
    return id && local.get(id) === `${shape.getAttribute("data-arch-kind")}:${s}` ? s : null;
  };
  const paint = () => {
    if (src !== currentSource()) {
      span = null;
      src = undefined;
    }
    for (const el of stage.querySelectorAll(".pg-mark")) el.classList.remove("pg-mark");
    const live = span !== null && marksIndex(drawnSrc(), src!, hasImports(), localSpans());
    paintWalls(current()?.paths, live ? span : null);
    if (live) {
      for (const el of stage.querySelectorAll(`[data-span="${span}"]`)) {
        if (spanOf(el)) el.classList.add("pg-mark");
      }
    }
    scale();
  };
  // A new drawing on the stage (a render, a storey, Paths; viewer.ts swaps the stage's child).
  new MutationObserver(paint).observe(stage, { childList: true });
  const set = (s: string | null) => {
    span = s;
    src = drawnSrc();
    paint();
  };
  const choose = (s: string | null) => {
    if (!s) return;
    set(s);
    reveal?.(s);
  };
  const pick = (shape: PlanHit) => {
    const ticket = ++selection;
    if (shape instanceof Element) return choose(spanOf(shape));
    const source = drawnSrc();
    if (source === undefined || !sameSource(source, currentSource())) return;
    const target = request(source);
    const apply = () => {
      if (ticket !== selection || target.level !== wallPage().level) return;
      const drawn = drawnSrc();
      if (drawn === undefined || !sameSource(source, currentSource())) return;
      // Opening Source can replace a CRLF drawing with its LF counterpart.
      if (source !== drawn) {
        if (sameSource(source, drawn)) pick(shape);
        return;
      }
      choose(wallAt(target.paths!, shape) ?? (shape.room && spanOf(shape.room)) ?? null);
    };
    if (target.paths) apply();
    else target.pick = apply;
  };
  return {
    set,
    spanOf,
    pick,
    cancelPick: () => selection++,
    wallSpans: () => current()?.spans,
    loadWalls(pos, refresh) {
      const { wallRanges } = wallPage();
      const source = drawnSrc();
      if (!wallRanges || source === undefined || current()?.paths) return;
      // A candidate can be in an unplaced component or on a different
      // storey. Only resolved spans can actually mark a line.
      for (let i = 0; i < wallRanges.length; i += 2) {
        if (wallRanges[i] <= pos && pos <= wallRanges[i + 1]) {
          request(source).refresh = refresh;
          return;
        }
      }
    },
    revealWith(r) {
      reveal = r;
    },
    paint,
    held: () => (span !== null && src !== undefined ? { span, src } : undefined),
    drawing: (text) => (marksIndex(drawnSrc(), text, hasImports(), localSpans()) ? stage.querySelector("svg") : null),
  };
}
