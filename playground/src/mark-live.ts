/**
 * The marked statement on the drawing (card RM9.64): the one piece of state both directions share,
 * the shapes it outlines (`.pg-mark`, editor.css) and their width on screen. Loaded with the first
 * click on a shape (main.ts `pickSpan`) or with edit mode (edit-mode.ts, which marks from the caret,
 * source-mark.ts), never on a visit that only looks: main.ts keeps the calls, not the code.
 */
import { hasImport } from "./mark-span.js";

/**
 * Whether the drawing on screen's `data-span`s index `doc`, the plan's text now: the drawing was
 * drawn from that very text (not the last good drawing of a text that no longer compiles, nor one
 * whose compile is still on its way), and the text imports nothing, since an imported component's
 * shapes carry spans into its library file, not into this one. When it is false the playground
 * marks nothing, in the source or on the drawing.
 */
export const marksIndex = (drawn: string | undefined, doc: string): boolean => drawn === doc && !hasImport(doc);

export interface MarkCtx {
  /** The text the drawing on screen was drawn from, when known. */
  drawnSrc: () => string | undefined;
  /** The plan's text now: the editor's, or the page's while there is no editor. */
  currentSource: () => string;
}

export interface Marks {
  /** Mark a statement of the drawing on screen (null: none): the editor's caret. */
  set(span: string | null): void;
  /** A shape was clicked: mark its statement, and reveal it in the editor once there is one. */
  pick(span: string): void;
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

function create({ drawnSrc, currentSource }: MarkCtx): Marks {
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
  const paint = () => {
    if (src !== currentSource()) {
      span = null;
      src = undefined;
    }
    for (const el of stage.querySelectorAll(".pg-mark")) el.classList.remove("pg-mark");
    if (span !== null && marksIndex(drawnSrc(), src!))
      for (const el of stage.querySelectorAll(`[data-span="${span}"]`)) el.classList.add("pg-mark");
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
    pick(s) {
      // A span has no file id. Reject a library offset before it can move a live caret or
      // be held for an editor opened later. CRLF mapping is still edit-mode's.
      const drawn = drawnSrc();
      if (drawn === undefined || hasImport(drawn)) return;
      set(s);
      reveal?.(s);
    },
    revealWith(r) {
      reveal = r;
    },
    paint,
    held: () => (span !== null && src !== undefined ? { span, src } : undefined),
    drawing: (text) => (marksIndex(drawnSrc(), text) ? stage.querySelector("svg") : null),
  };
}
