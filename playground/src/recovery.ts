/**
 * The way back from a failed edit (card RM9.212): the parts of the diagnostics drawer that are about
 * the failure as a whole, not one row. Which text the drawing on screen is of; what a person can do
 * here when the compiler gave nothing to go on; and a line to quote when they report it, which they
 * copy themselves.
 *
 * That line holds the catalogued codes, the version and the word for this page, and nothing else:
 * never the plan, a message, a name, a place in the text or a link. Nothing is sent or stored, and
 * the issue link is one fixed address.
 *
 * Pure, no DOM; loaded with edit mode only (diagnostics-panel.ts, edit-mode.ts). The words are this
 * page's own: the hosted MCP server's are `packages/mcp/src/hosted-fixes.ts` (card RM9.185).
 */
import { ERROR_CATALOG } from "archlang/error-catalog";
import { eventCodes } from "../worker/event-core.js";
import { escapeHtml } from "./escape.js";

/** The repository's page for choosing what kind of issue to open. Never given a query or a fragment. */
export const ISSUE_URL = "https://github.com/ChanMeng666/archlang/issues/new/choose";

/** The core's version, which the build writes in (vite.config.js `define`); none under the tests. */
declare const __ARCHLANG_VERSION__: string | undefined;
const VERSION = typeof __ARCHLANG_VERSION__ === "string" ? __ARCHLANG_VERSION__ : undefined;

/** Which text the drawing on screen is of, while the editor's own text does not draw. */
export type Drawn = "none" | "last-good" | "earlier";

/**
 * Which drawing is on screen: `drawn` is the text it is of (undefined: nothing is drawn), `text` the
 * editor's, and `lastGood` this plan's last version without errors (restore-point.ts), if there is one.
 * Null when the drawing is of the text itself, so there is nothing to tell apart.
 */
export function drawnState(drawn: string | undefined, text: string, lastGood: string | undefined): Drawn | null {
  if (drawn === undefined) return "none";
  if (drawn === text) return null;
  return drawn === lastGood ? "last-good" : "earlier";
}

const DRAWN_NOTE: Record<Drawn, string> = {
  none: "Nothing is drawn yet: no text here has compiled without errors.",
  "last-good": "The drawing is still your last version without errors, not the text in the editor.",
  earlier: "The drawing is still an earlier plan, not the text in the editor.",
};
export const drawnNoteHtml = (drawn: Drawn): string => `<p class="diag-drawn">${DRAWN_NOTE[drawn]}</p>`;

/**
 * The line a person may copy into a report: each catalogued code among `codes` once, the version
 * and where it happened. Undefined when none of them is catalogued: there is then nothing to quote.
 */
export function reportLine(codes: Iterable<string | undefined>, version = VERSION): string | undefined {
  const known = eventCodes(codes, (c) => Object.hasOwn(ERROR_CATALOG, c));
  if (known.length === 0) return undefined;
  return `${known.join(", ")} · ArchLang${version ? ` ${version}` : ""} · playground editor`;
}

/** What to do on this page when no catalogued code says what is wrong. `undoButton`: the drawer has one. */
const stepsHtml = (undoButton: boolean): string =>
  `<ol class="diag-steps">` +
  `<li>${undoButton ? "Press Undo my last change, or undo" : "Undo"} your edits in the editor until the plan draws again.</li>` +
  `<li>If it still does not draw, copy your source to a file, then reload this page.</li>` +
  `</ol>`;

/** The drawer's foot under a plan that does not draw: the line to copy or the steps, then the issue page. */
export function recoveryHtml(codes: Iterable<string | undefined>, undoButton: boolean, version = VERSION): string {
  const line = reportLine(codes, version);
  return (
    `<div class="diag-recover">` +
    (line === undefined
      ? stepsHtml(undoButton)
      : `<code class="diag-line">${escapeHtml(line)}</code><button class="diag-copy" type="button">Copy for a report</button>`) +
    `<a class="diag-report" href="${ISSUE_URL}" target="_blank" rel="noopener noreferrer">Report a problem ↗</a>` +
    `</div>`
  );
}
