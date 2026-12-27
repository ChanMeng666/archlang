/**
 * CodeMirror 6 editor construction for the playground: the ArchLang language
 * support, compiler-backed autocompletion and linting, history, and the doc-change
 * listener that drives the live recompile. Pure builder — no app state.
 */
import { EditorView, ViewPlugin, keymap, lineNumbers, highlightActiveLine } from "@codemirror/view";
import { Compartment, EditorState } from "@codemirror/state";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { bracketMatching } from "@codemirror/language";
import { lintGutter } from "@codemirror/lint";
import { archLanguage, archLinter } from "./arch-language.js";
import { archCompletion } from "./arch-completion.js";
import { narrowLayout } from "./mobile-views.js";
import { editorUpdate, setFromOutsideHistory } from "./first-edits.js";
import type { Diagnostic } from "archlang";

interface EditorOpts {
  parent: HTMLElement;
  doc: string;
  onDocChanged: (source: string) => void;
  /**
   * A change the user made in the editor (typing, paste, drop, delete, a completion, a line moved or
   * reindented), with a way to read the text before it, told before `onDocChanged`. A document set
   * from outside (a plan picked, Format, a fix, a knob) and Undo/Redo are not one.
   */
  onUserEdit?: (before: () => string) => void;
  /**
   * An Undo or a Redo that crossed a document set from outside (one dispatched with
   * `setFromOutside`, first-edits.ts), with the text after it, told before `onDocChanged`.
   */
  onSetByHistory?: (text: string) => void;
  /**
   * The compiler's diagnostics of a document, for the lint gutter: the page's render compile
   * hands them over (card MP6, from the worker), so the gutter compiles nothing on the page.
   */
  diagnosticsOf: (text: string) => Promise<readonly Diagnostic[]>;
}

export function createEditor({
  parent,
  doc,
  onDocChanged,
  onUserEdit,
  onSetByHistory,
  diagnosticsOf,
}: EditorOpts): EditorView {
  // Follow the phone layout across resizes without replacing the document, selection or history.
  const narrow = narrowLayout();
  const wrapping = new Compartment();
  const wrap = () => (narrow.matches ? EditorView.lineWrapping : []);
  return new EditorView({
    state: EditorState.create({
      doc,
      extensions: [
        lineNumbers(),
        wrapping.of(wrap()),
        ViewPlugin.define((view) => {
          const resize = () => view.dispatch({ effects: wrapping.reconfigure(wrap()) });
          narrow.addEventListener("change", resize);
          return { destroy: () => narrow.removeEventListener("change", resize) };
        }),
        history(),
        setFromOutsideHistory,
        bracketMatching(),
        highlightActiveLine(),
        lintGutter(),
        keymap.of([...defaultKeymap, ...historyKeymap]),
        // Name the editable content region for assistive tech (the CodeMirror
        // content div is otherwise an unlabelled textbox).
        EditorView.contentAttributes.of({ "aria-label": "ArchLang source editor" }),
        archLanguage(),
        archCompletion(),
        archLinter(diagnosticsOf),
        // Source-world LIGHT theme (cool ground, plum selection/brackets — ADR 0014).
        // Values are CSS var() references into tokens.css; the two lint-underline
        // squiggles must inline their colour into a data URI (var() can't cross into
        // an SVG), so they carry the literal --redline (#c2362b) / --warn-ink (#7a6000)
        // hexes — keep them in step with the tokens.
        EditorView.theme(
          {
            "&": {
              height: "100%",
              fontSize: "13px",
              backgroundColor: "var(--src-surface)",
              color: "var(--src-fg)",
            },
            ".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "1.55" },
            ".cm-content": { padding: "10px 0", caretColor: "var(--src-fg)" },
            ".cm-gutters": {
              backgroundColor: "var(--src-bg)",
              color: "var(--src-muted)",
              border: "none",
              borderRight: "1px solid var(--src-border)",
            },
            ".cm-activeLine": { backgroundColor: "color-mix(in srgb, var(--plum) 6%, transparent)" },
            ".cm-activeLineGutter": {
              backgroundColor: "color-mix(in srgb, var(--plum) 10%, transparent)",
              color: "var(--src-fg)",
            },
            ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--src-fg)" },
            // The editor's focus ring, in the header controls' style: CodeMirror's default is a
            // 1 px dotted line that is hard to see beside the hairline rules (WCAG SC 2.4.7).
            "&.cm-focused": { outline: "2px solid var(--plum-deep)", outlineOffset: "-2px" },
            "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": {
              backgroundColor: "rgba(128, 82, 255, 0.28)",
            },
            ".cm-selectionMatch": { backgroundColor: "rgba(128, 82, 255, 0.16)" },
            "&.cm-focused .cm-matchingBracket": {
              outline: "1px solid var(--plum-deep)",
              backgroundColor: "transparent",
            },
            // autocomplete + lint tooltips: a raised card on the source ground. On a
            // light ground a floating panel needs elevation, not just a border.
            ".cm-tooltip": {
              backgroundColor: "var(--src-surface)",
              border: "1px solid var(--src-rule)",
              color: "var(--src-fg)",
              boxShadow: "0 8px 24px rgb(28 36 48 / 18%)",
            },
            ".cm-tooltip.cm-tooltip-autocomplete > ul > li": { color: "var(--src-fg)" },
            ".cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]": {
              backgroundColor: "rgba(128, 82, 255, 0.20)",
              color: "var(--src-fg)",
            },
            ".cm-completionDetail": { color: "var(--src-muted)" },
            ".cm-diagnostic": { color: "var(--src-fg)" },
            ".cm-diagnostic-error": { borderLeftColor: "var(--redline)" },
            ".cm-diagnostic-warning": { borderLeftColor: "var(--warn-ink)" },
            ".cm-lintRange-error": {
              backgroundImage:
                'url(\'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="6" height="3"><path d="m0 3 l2 -2 l1 0 l2 2 l1 0" stroke="%23c2362b" fill="none" stroke-width=".7"/></svg>\')',
            },
            ".cm-lintRange-warning": {
              backgroundImage:
                'url(\'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="6" height="3"><path d="m0 3 l2 -2 l1 0 l2 2 l1 0" stroke="%237a6000" fill="none" stroke-width=".7"/></svg>\')',
            },
            // search / go-to panels
            ".cm-panels": { backgroundColor: "var(--src-bg)", color: "var(--src-fg)" },
            ".cm-panels.cm-panels-top": { borderBottom: "1px solid var(--src-border)" },
            ".cm-panels.cm-panels-bottom": { borderTop: "1px solid var(--src-border)" },
            ".cm-panel input, .cm-panel button": {
              backgroundColor: "var(--src-surface)",
              color: "var(--src-fg)",
              border: "1px solid var(--src-rule)",
              borderRadius: "3px",
            },
          },
          // Light: this is what keeps CodeMirror's own scrollbars/native chrome light.
          { dark: false },
        ),
        EditorView.updateListener.of((u) => editorUpdate(u, onDocChanged, onUserEdit, onSetByHistory)),
      ],
    }),
    parent,
  });
}
