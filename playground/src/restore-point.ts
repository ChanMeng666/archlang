/**
 * What "Undo my last change" puts back (card RM9.232): the last text the editor's document held
 * that compiled without errors, in this session and in memory only (never stored or sent).
 *
 * Two rules keep it the user's own last version. A compile counts only when its source is the
 * document: a knob's drag compiles values the document takes only on release (main.ts `keepKnob`),
 * and a debounced compile can land after the text moved on. And another plan loaded (a gallery
 * pick, a snapshot, the notice's own Undo back to the previous draft) forgets it, so the button
 * never loads a different plan over the text on screen; that plan's own first clean compile is the
 * next restore point.
 *
 * Pure, no DOM: edit-mode.ts holds one and feeds it.
 */
export interface RestorePoint {
  /** A compile of `source` landed, with or without errors, while the document is `doc`. */
  compiled(source: string, clean: boolean, doc: string): void;
  /** Another plan replaced the document: there is nothing of this text's to go back to. */
  planReplaced(): void;
  /** The text to put back while the document is `doc`, or undefined (none, or it is `doc`). */
  offer(doc: string): string | undefined;
}

export function restorePoint(): RestorePoint {
  let last: string | undefined;
  return {
    compiled(source, clean, doc) {
      if (clean && source === doc) last = source;
    },
    planReplaced() {
      last = undefined;
    },
    offer(doc) {
      return last === doc ? undefined : last;
    },
  };
}
