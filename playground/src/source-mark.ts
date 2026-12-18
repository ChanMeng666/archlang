/**
 * The marked statement in the editor (card RM9.64), one state with the drawing's outline: the caret
 * (its head) names a statement (mark-span.ts `spanAtCaret`, over the drawing's `data-span`s), and a
 * click on the drawing names the statement that drew the shape (`reveal`). Either way the editor
 * bands that statement's lines (`.pg-mark-line`, editor.css) and tells the page (`setMark`), which
 * outlines what it drew (main.ts `paintMark`). Loaded with edit mode, never on a visit that only looks.
 *
 * A mark stays until the caret moves to another statement or another shape is clicked. A caret
 * move never moves the focus. While the drawing does not index the editor's text (`drawing` null:
 * an edit not yet drawn, a text that does not compile, a plan that imports) nothing new is marked,
 * and once the next compile has landed (`drawn`) the mark is taken again from the caret, so a knob,
 * Format or a fix re-marks the statement under an unmoved caret on the new drawing.
 */
import { EditorState, RangeSetBuilder, StateEffect, StateField, type Text } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView } from "@codemirror/view";
import { spanAtCaret, spanRange } from "./mark-span.js";

export interface SourceMarkCtx {
  /** The drawing on screen while its spans index the editor's text (mark-live.ts), else null. */
  drawing: () => Element | null;
  /** The statement now marked (null: none): the page outlines what it drew. Told on every change. */
  setMark: (span: string | null) => void;
}

export interface SourceMark {
  /** A compile landed (a drawing, or a text that did not compile): mark again from the caret. */
  drawn(): void;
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

/** The marked span and its band; an edit maps the band until the next compile marks again. */
const markField = StateField.define<{ span: string | null; band: DecorationSet }>({
  create: () => ({ span: null, band: Decoration.none }),
  update(value, tr) {
    for (const e of tr.effects) if (e.is(setMark)) return { span: e.value, band: bandOf(tr.state, e.value) };
    return tr.docChanged ? { span: value.span, band: value.band.map(tr.changes) } : value;
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.band),
});

export function mountSourceMark(view: EditorView, ctx: SourceMarkCtx): SourceMark {
  /** The span a click revealed, kept over a recompile while the caret has not moved since. */
  let pinned: string | null = null;
  /** A click revealed a statement while the editor was off screen: centre it once it is on. */
  let centreLater = false;
  let cached: { svg: Element; spans: string[] } | undefined;
  /** The distinct spans of the drawing, while it indexes the editor's text; else null. */
  const spansNow = (): string[] | null => {
    const svg = ctx.drawing();
    if (!svg) return null;
    if (cached?.svg !== svg)
      cached = {
        svg,
        spans: [...new Set([...svg.querySelectorAll("[data-span]")].map((el) => el.getAttribute("data-span") ?? ""))],
      };
    return cached.spans;
  };
  const atCaret = (doc: Text, head: number): string | null => {
    const spans = spansNow();
    return spanAtCaret(head, doc.lineAt(head), spans ?? [], spans === null);
  };
  const shown = () => view.dom.getClientRects().length > 0;
  const centre = (pos: number) =>
    view.dispatch({ effects: EditorView.scrollIntoView(Math.min(pos, view.state.doc.length), { y: "center" }) });

  view.dispatch({
    effects: StateEffect.appendConfig.of([
      markField,
      // A caret move (not an edit: its text is not drawn yet) marks the statement it is on, in the
      // same transaction. A transaction that sets the mark itself (`drawn`, `reveal`) is left alone.
      EditorState.transactionExtender.of((tr) => {
        if (tr.docChanged || !tr.selection || tr.effects.some((e) => e.is(setMark))) return null;
        pinned = null;
        return { effects: setMark.of(atCaret(tr.startState.doc, tr.newSelection.main.head)) };
      }),
      EditorView.updateListener.of((u) => {
        if (u.docChanged) pinned = null;
        if (u.transactions.some((t) => t.effects.some((e) => e.is(setMark))))
          ctx.setMark(u.state.field(markField).span);
      }),
    ]),
  });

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
    drawn() {
      const spans = spansNow();
      const span =
        pinned !== null && spans?.includes(pinned) ? pinned : atCaret(view.state.doc, view.state.selection.main.head);
      view.dispatch({ effects: setMark.of(span) });
    },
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
