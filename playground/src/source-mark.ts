/**
 * The marked statement in the editor (card RM9.64), one state with the drawing's outline: the caret
 * (its head) names a statement (mark-span.ts `spanAtCaret`, over wall paths and `data-span`s), and a
 * click on the drawing names the statement that drew the shape (`reveal`). Either way the editor
 * bands that statement's lines (`.pg-mark-line`, editor.css) and tells the page (`setMark`), which
 * outlines what it drew (mark-live.ts). Loaded with edit mode, never on a visit that only looks.
 *
 * A mark stays until the caret moves to another statement, another shape is clicked or the text
 * changes. A caret move never moves the focus. An edit (typing, a knob, Format, a fix, another
 * plan) clears the band at once, its text not drawn yet, unless it puts the drawn text back (a typo
 * undone), which marks the caret's statement again. While the drawing does not index the
 * editor's text (an edit not yet drawn or one that does not compile), nothing is marked.
 * Only spans from this file count. Once a new drawing is on the stage the mark is taken again: the
 * statement a click revealed while the caret has not moved since, else the one under the caret,
 * so a knob or an edit elsewhere re-marks the statement under an unmoved caret. After Format or
 * another plan that is the statement wherever CodeMirror put the caret.
 */
import { EditorState, RangeSetBuilder, StateEffect, StateField, type Text } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView } from "@codemirror/view";
import { markPosition, spanAtCaret, spanRange } from "./mark-span.js";

export interface SourceMarkCtx {
  /** The drawing on screen while its spans index `text`, the editor's (mark-live.ts), else null. */
  drawing: (text: string) => Element | null;
  /** Only local spans can name a statement under this editor's caret. */
  spanOf: (shape: Element) => string | null;
  wallSpans: () => Set<string> | undefined;
  loadWalls: (pos: number, refresh: () => void) => void;
  cancelPick: () => void;
  /** The statement now marked (null: none): the page outlines what it drew. Told on every change. */
  setMark: (span: string | null) => void;
}

export interface SourceMark {
  /**
   * A shape was clicked: put the caret on its statement, mark it and scroll it to the middle of the
   * editor (now, or when the editor next comes on screen). `focus`: move the focus to the editor.
   */
  reveal(span: string, focus: boolean): void;
}

const setMark = StateEffect.define<string | null>();
const markedLine = Decoration.line({ class: "pg-mark-line" });

/** Every line of `span` in `state`, banded. */
function bandOf(state: EditorState, span: string | null): DecorationSet {
  if (span === null) return Decoration.none;
  const { doc } = state;
  const [start, end] = spanRange(span);
  const clamp = (n: number) => Math.min(Math.max(n, 0), doc.length);
  const b = new RangeSetBuilder<Decoration>();
  const last = doc.lineAt(clamp(Math.max(start, end - 1))).number;
  for (let n = doc.lineAt(clamp(start)).number; n <= last; n++) {
    const from = doc.line(n).from;
    b.add(from, from, markedLine);
  }
  return b.finish();
}

/** The marked span and its band. */
const markField = StateField.define<{ span: string | null; band: DecorationSet }>({
  create: () => ({ span: null, band: Decoration.none }),
  update(value, tr) {
    for (const e of tr.effects) if (e.is(setMark)) return { span: e.value, band: bandOf(tr.state, e.value) };
    return value;
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.band),
});

export function mountSourceMark(view: EditorView, ctx: SourceMarkCtx): SourceMark {
  /** The span a click revealed, kept over a recompile while the caret has not moved since. */
  let pinned: string | null = null;
  /** A click revealed a statement while the editor was off screen: centre it once it is on. */
  let centreLater = false;
  let cached: { svg: Element; spans: Set<string>; walls?: Set<string> } | undefined;
  /** The distinct spans of the drawing, while it indexes `doc`; else null. */
  const spansNow = (doc: Text = view.state.doc) => {
    const svg = ctx.drawing(doc.toString());
    if (!svg) return null;
    const walls = ctx.wallSpans();
    if (cached?.svg !== svg || cached.walls !== walls) {
      const spans = new Set(walls);
      for (const el of svg.querySelectorAll("[data-span]")) {
        const span = ctx.spanOf(el);
        if (span) spans.add(span);
      }
      cached = { svg, spans, walls };
    }
    return cached;
  };
  const atCaret = (doc: Text, head: number): string | null => {
    const page = spansNow(doc);
    const line = doc.lineAt(head);
    const found = spanAtCaret(head, line, page?.spans ?? [], page === null, page?.walls);
    if (page && !page.walls && !found) ctx.loadWalls(markPosition(head, line).pos, refresh);
    return found;
  };
  const shown = () => view.dom.getClientRects().length > 0;
  const centre = (pos: number) =>
    view.dispatch({ effects: EditorView.scrollIntoView(Math.min(pos, view.state.doc.length), { y: "center" }) });

  view.dispatch({
    effects: StateEffect.appendConfig.of([
      markField,
      // In the same transaction, a caret move or an edit marks the statement under the caret in the
      // new text: none after an edit whose text is not drawn yet, and the caret's statement again
      // after one that puts the drawn text back (a typo undone, which renders no new drawing). A
      // transaction that sets the mark itself (`reveal`, a new drawing) is left alone.
      EditorState.transactionExtender.of((tr) => {
        if (tr.effects.some((e) => e.is(setMark)) || !(tr.docChanged || tr.selection)) return null;
        ctx.cancelPick();
        pinned = null;
        return { effects: setMark.of(atCaret(tr.newDoc, tr.newSelection.main.head)) };
      }),
      EditorView.updateListener.of((u) => {
        if (u.transactions.some((t) => t.effects.some((e) => e.is(setMark))))
          ctx.setMark(u.state.field(markField).span);
      }),
    ]),
  });

  // A new drawing on the stage (a render landed, a storey, Paths; viewer.ts swaps the stage's
  // child): mark again, the statement a click revealed if the caret has not moved since, else the
  // one under the caret.
  function refresh() {
    const page = spansNow();
    const span =
      pinned !== null && page?.spans.has(pinned) ? pinned : atCaret(view.state.doc, view.state.selection.main.head);
    view.dispatch({ effects: setMark.of(span) });
  }
  const stage = document.querySelector(".pz-stage");
  if (stage) new MutationObserver(refresh).observe(stage, { childList: true });

  // Edit mode opened, or the phone's Code view came up, after a click revealed a statement while the
  // editor was off screen: centre it now that the editor can measure.
  const onScreen = () => {
    if (!centreLater || !shown()) return;
    centreLater = false;
    const span = view.state.field(markField).span;
    if (span !== null) requestAnimationFrame(() => centre(spanRange(span)[0]));
  };
  const watch = new MutationObserver(onScreen);
  watch.observe(document.documentElement, { attributeFilter: ["data-mode"] });
  const main = document.querySelector("main");
  if (main) watch.observe(main, { attributeFilter: ["data-mview"] });

  return {
    reveal(span, focus) {
      pinned = span;
      const pos = Math.min(spanRange(span)[0], view.state.doc.length);
      view.dispatch({
        selection: { anchor: pos },
        effects: [setMark.of(spansNow() === null ? null : span), EditorView.scrollIntoView(pos, { y: "center" })],
      });
      centreLater = !shown();
      if (focus) view.focus();
    },
  };
}
