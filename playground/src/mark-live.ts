/**
 * The marked statement on the drawing (card RM9.64): the one piece of state both directions share,
 * the shapes it outlines (`.pg-mark`, editor.css) and their width on screen. Loaded with the first
 * click on a shape (main.ts `pickSpan`) or with edit mode (edit-mode.ts, which marks from the caret,
 * source-mark.ts), never on a visit that only looks: main.ts keeps the calls, not the code.
 */
import { hasImport } from "./mark-span.js";

/** A drawing with imports needs the compiler's per-shape check as well as the usual text match. */
export const marksIndex = (drawn: string | undefined, doc: string, local?: Map<string, string>): boolean =>
  drawn === doc && (local !== undefined || !hasImport(doc));

export interface MarkCtx {
  /** The text the drawing on screen was drawn from, when known. */
  drawnSrc: () => string | undefined;
  /** Local ids and spans on the storey being shown, when the plan imports. */
  localSpans: () => Map<string, string> | undefined;
  /** The plan's text now: the editor's, or the page's while there is no editor. */
  currentSource: () => string;
}

export interface Marks {
  /** Mark a statement of the drawing on screen (null: none): the editor's caret. */
  set(span: string | null): void;
  /** A shape was clicked: mark its statement, and reveal it in the editor once there is one. */
  pick(shape: Element): void;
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

function create({ drawnSrc, currentSource, localSpans }: MarkCtx): Marks {
  // The pan/zoom stage that holds the drawing, and its viewport (index.html).
  const stage = document.querySelector<HTMLElement>(".pz-stage")!;
  const viewport = document.querySelector<HTMLElement>(".pz-viewport")!;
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
    if (!local) {
      const drawn = drawnSrc();
      return drawn !== undefined && !hasImport(drawn) ? s : null;
    }
    const id = shape.getAttribute("data-arch-id");
    return id && local.get(id) === `${shape.getAttribute("data-arch-kind")}:${s}` ? s : null;
  };
  const paint = () => {
    if (src !== currentSource()) {
      span = null;
      src = undefined;
    }
    for (const el of stage.querySelectorAll(".pg-mark")) el.classList.remove("pg-mark");
    if (span !== null && marksIndex(drawnSrc(), src!, localSpans())) {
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
  return {
    set,
    spanOf,
    pick(shape) {
      // Reject a library offset before it can move a live caret or be held for later.
      const s = spanOf(shape);
      if (!s) return;
      set(s);
      reveal?.(s);
    },
    revealWith(r) {
      reveal = r;
    },
    paint,
    held: () => (span !== null && src !== undefined ? { span, src } : undefined),
    drawing: (text) => (marksIndex(drawnSrc(), text, localSpans()) ? stage.querySelector("svg") : null),
  };
}
