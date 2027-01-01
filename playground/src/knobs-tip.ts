/**
 * First-visit knobs tip (RM9.238). Use only theme colour tokens for the tip.
 * It is separate from the stage's `#status` notice. Its words, which name the built-in plan's own
 * controls (card RM9.875), and its styles are in index.html, off compilerPath: they show it beside the
 * "Change a number" panel, where it covers no control. chrome.css hides it before paint on repeat visits.
 * Shared links, saved drafts and edit mode skip the tip. main.ts loads this module
 * independently of the first compile so Dismiss works on a plain visit.
 */
import { KEYS, readStr, writeStr } from "./storage.js";

export interface KnobsTip {
  /** Hide and remember: the visitor dismissed it, changed a number, or opened another plan. */
  dismiss(): void;
  /** The tip is on screen (a plain first visit that has not spent it). */
  visible(): boolean;
}

export interface KnobsTipOpts {
  /** The chip in the served HTML (`#knobsTip`); may be missing on an old page. */
  el: HTMLElement | null;
  /**
   * Whether this visit may show the tip: a plain open on the built-in plan, not a shared link,
   * saved draft, or edit entry.
   */
  eligible: boolean;
}

/** Mount the tip: show once when eligible and not yet spent; otherwise hide the static chip. */
export function mountKnobsTip({ el, eligible }: KnobsTipOpts): KnobsTip {
  let on = false;

  function dismiss() {
    writeStr(KEYS.knobsTip, "1");
    on = false;
    if (el) el.hidden = true;
  }

  if (!el) return { dismiss, visible: () => false };

  el.querySelector("#knobsTipDismiss")?.addEventListener("click", dismiss);

  on = eligible && readStr(KEYS.knobsTip) === null;
  el.hidden = !on;

  return { dismiss, visible: () => on && !el.hidden };
}
