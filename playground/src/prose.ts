/**
 * The compiler's prose for a person: a message, a hint or a catalogued fix names language words in
 * Markdown backticks (`` `hinge left` ``), which a panel must not print as they are (card RM9.522).
 * The diagnostics, their JSON and the LLM prompt keep the backticks; only these panels read this.
 *
 * A `<span class="lang-word">`, not `<code>`: in these rows a `<code>` is the diagnostic's code. A text
 * whose backticks do not pair (a plan's own label holds one) is shown as written.
 */
import { escapeHtml } from "./escape.js";

const parts = (text: string): string[] | null => {
  const split = text.split("`");
  return split.length % 2 === 1 ? split : null;
};

/** `text` as HTML: escaped, its backticked words set in the source's type. */
export function proseHtml(text: string): string {
  return (
    parts(text)
      ?.map((p, i) => (i % 2 ? (p ? `<span class="lang-word">${escapeHtml(p)}</span>` : "``") : escapeHtml(p)))
      .join("") ?? escapeHtml(text)
  );
}

/** `text` where no markup can go (a tooltip, the status line): without its paired backticks. */
export function prosePlain(text: string): string {
  return parts(text)?.join("") ?? text;
}
