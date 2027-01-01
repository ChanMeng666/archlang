/**
 * The marked statement on the drawing (card RM9.64): the one piece of state both directions share,
 * the shapes it outlines (`.pg-mark`, editor.css) and their width on screen. Loaded with the first
 * click on a shape (main.ts `pickSpan`) or with edit mode (edit-mode.ts, which marks from the caret,
 * source-mark.ts), never on a visit that only looks: main.ts keeps the calls, not the code.
 */
import type { PlanHit } from "./interact.js";
import { libFilesNow } from "./libs.js";
import { sameSource } from "./mark-span.js";
import { openingsReady } from "./openings-page.js";
import { wallAt, wallOverlay } from "./wall-overlay.js";
import type { WallPath, WallReply, WallRequest } from "./wall-paths.js";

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
  wallPage: () => { level: number | null; wallRanges?: Uint32Array; openingUrl?: string };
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
  /** Undefined while unresolved. A failed lookup supplies an empty set so caret moves skip it. */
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
export const marks = (ctx: MarkCtx): Marks => (one ??= createMarks(ctx));

export { sameSource };

export function createMarks(
  { drawnSrc, currentSource, hasImports, localSpans, wallPage }: MarkCtx,
  loadWallPaths: () => Promise<Pick<typeof import("./wall-paths.js"), "WALL_WORKER_URL" | "resolveLines">> = () =>
    import("./wall-paths.js"),
): Marks {
  // The pan/zoom stage that holds the drawing, and its viewport (index.html).
  const stage = document.querySelector<HTMLElement>(".pz-stage")!;
  const viewport = document.querySelector<HTMLElement>(".pz-viewport")!;
  const paintWalls = wallOverlay(stage);
  // One active job and only the latest requested page. Reuse the worker
  // across edits, but never draw an old centreline on changed text or a
  // different storey: even an identical source range can now be elsewhere.
  type Page = {
    job: WallRequest;
    paths?: WallPath[];
    retryOnClick?: boolean;
    spans?: Set<string>;
    refresh?: () => void;
    joining?: boolean;
    pick?: (preview: boolean) => void;
  };
  let page: Page | undefined;
  // Undo and storey changes can revisit several stalled requests. Keep only
  // their inputs and any lines received, never joined fills or UI callbacks.
  const timeoutLimit = 4;
  const timeouts: { job: WallRequest; lines: WallPath[] }[] = [];
  const current = () => {
    const job = page?.job;
    return job && job.source === drawnSrc() && job.level === wallPage().level && job.files === libFilesNow(job.source)
      ? page
      : undefined;
  };
  let worker: Worker | undefined;
  let busy = false;

  const timedOut = Symbol("wall deadline");
  const readPaths = async (next: Page): Promise<WallPath[] | undefined> => {
    const { job } = next;
    // One deadline for loading the module and waiting for the worker. Racing
    // the import itself prevents a late load from ever starting a stale job.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(timedOut), 8_000);
    });
    let onPage: (() => WallPath[]) | undefined;
    let lines: WallPath[] | undefined;
    let started = worker !== undefined;
    try {
      // Carry a parser-driven retry over to the independent wall worker.
      const ready = wallPage().openingUrl ?? openingsReady(job.source, job.files);
      const [{ WALL_WORKER_URL, resolveLines }, openingUrl] = await Promise.race([
        Promise.all([loadWallPaths(), Promise.resolve(ready).catch(() => undefined)]),
        deadline,
      ]);
      if (next !== page) return;
      onPage = () => resolveLines(job);
      const reply = new Promise<string[]>((accept, reject) => {
        worker ??= new Worker(WALL_WORKER_URL, { type: "module", name: "archlang-walls" });
        const active = worker;
        active.onmessage = ({ data }: MessageEvent<WallReply>) => {
          if (worker !== active) return;
          started = true;
          if (data === "ready") return;
          if (data === "failed") {
            next.retryOnClick = true;
            return accept([]);
          }
          if ("lines" in data) {
            lines = data.lines;
            publish(next, lines, true);
          } else accept(data.bodies);
        };
        active.onerror = reject;
        active.onmessageerror = () => {
          started = true;
          reject();
        };
        active.postMessage(openingUrl ? { ...job, openingUrl } : job);
      });
      const bodies = await Promise.race([reply, deadline]);
      if (next !== page) return;
      if (!lines || bodies.length !== lines.length) return lines ?? [];
      // A new path list replaces the preview even for the same sheet and span.
      return lines.map((line, i) => ({ ...line, body: bodies[i] }));
    } catch (error) {
      worker?.terminate();
      worker = undefined;
      if (error === timedOut) {
        if (timeouts.length === timeoutLimit) timeouts.shift();
        const saved = lines ?? [];
        timeouts.push({ job, lines: saved });
        return saved;
      }
      // A failed import leaves no resolver. Only an explicit pick retries it.
      if (!onPage) {
        next.retryOnClick = true;
        return [];
      }
      // A running worker never hands work back to the UI. A worker that
      // could not load at all permits only the centreline pass on the page.
      if (next === page) return started ? (lines ?? []) : onPage();
    } finally {
      clearTimeout(timer);
    }
  };

  const publish = (next: Page, paths: WallPath[], joining = false) => {
    if (next !== page) return;
    const wasJoining = next.joining;
    next.joining = joining;
    next.paths = paths;
    next.spans ??= new Set(paths.map((w) => w.span));
    const { refresh, pick } = next;
    next.refresh = undefined;
    if (!joining) next.pick = undefined;
    refresh?.();
    pick?.(joining);
    if (wasJoining) paint();
  };
  const resolve = async (next: Page) => {
    const { source, level, files } = next.job;
    const cached = timeouts.find(({ job }) => job.source === source && job.level === level && job.files === files);
    if (cached) {
      // Let the caller attach its refresh or pick. A cached page need not
      // wait for another storey's worker to finish.
      await Promise.resolve();
      publish(next, cached.lines);
      return;
    }
    if (busy) return;
    busy = true;
    try {
      const paths = await readPaths(next);
      if (paths) publish(next, paths);
    } catch {
      if (next === page) page = undefined;
    } finally {
      busy = false;
      if (page && page !== next && !page.spans) void resolve(page);
    }
  };
  const request = (source: string, click = false): Page => {
    const existing = current();
    if (existing && !(click && existing.retryOnClick)) return existing;
    page = { job: { source, level: wallPage().level, files: libFilesNow(source) } };
    void resolve(page);
    return page;
  };
  let selection = 0;
  let span: string | null = null;
  let src: string | undefined;
  let reveal: ((span: string) => void) | undefined;
  /** The outline's widths in screen px (`--pg-k`): the drawing's user units per screen px. */
  const scale = () => {
    const a = (span || page?.joining) && stage.querySelector("svg")?.getScreenCTM()?.a;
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
    const level = wallPage().level;
    const target = request(source, true);
    const apply = (preview: boolean) => {
      if (ticket !== selection || level !== wallPage().level) return;
      const drawn = drawnSrc();
      if (drawn === undefined || !sameSource(source, currentSource())) return;
      // Opening Source can replace a CRLF drawing with its LF counterpart.
      if (source !== drawn) {
        if (sameSource(source, drawn)) pick(shape);
        return;
      }
      const wall = target.paths && wallAt(target.paths, shape);
      // A mitre or cutout can change the owner. Preview the written run
      // now, but move the editor only once, after the join or fallback.
      if (preview) {
        paintWalls(target.paths, wall ?? null);
        scale();
        return;
      }
      choose(wall ?? (shape.room && spanOf(shape.room)) ?? null);
    };
    if (!target.spans || target.joining) target.pick = apply;
    if (target.spans) apply(!!target.joining);
  };
  return {
    set,
    spanOf,
    pick,
    cancelPick() {
      selection++;
      if (page?.joining && page.pick) {
        page.pick = undefined;
        paint();
      }
    },
    wallSpans: () => current()?.spans,
    loadWalls(pos, refresh) {
      const { wallRanges } = wallPage();
      const source = drawnSrc();
      if (!wallRanges || source === undefined || current()?.spans) return;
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
