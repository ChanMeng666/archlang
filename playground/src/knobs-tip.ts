/**
 * First-visit tip pointing at draggable numbers (card RM9.238): the half of RM9.232 that never
 * shipped. The built-in plan has no top-level `let`, so the knobs panel is empty on a plain visit;
 * this quiet chip (not the stage `#status` notice) says so once and offers Resizable Flat, whose
 * three knobs are the interactive handle. Spent in localStorage; a shared link, a saved draft, or
 * `&edit` never shows it. Mounted from main.ts on a dynamic import (plain visits never call
 * `start()` until the first compile). No compiler.
 */
import { KEYS, readStr, writeStr } from "./storage.js";

/** The tip's copy and its one action (opens the knobs example). */
export const KNOBS_TIP_TEXT = "Drag a number under Knobs to redraw the plan.";
export const KNOBS_TIP_ACTION = "Try Resizable Flat";
/** Gallery / examples label for `examples/knob-flat.arch`. */
export const KNOBS_TIP_PLAN = "Resizable Flat (knobs)";

export interface KnobsTip {
  /** Hide and remember: the visitor dismissed it, or opened a plan with knobs. */
  dismiss(): void;
  /** The tip is on screen (a plain first visit that has not spent it). */
  visible(): boolean;
}

export interface KnobsTipOpts {
  /** The chip in the served HTML (`#knobsTip`); may be missing on an old page. */
  el: HTMLElement | null;
  /** Open the knobs example (gallery label). */
  openPlan: (label: string) => void;
  /**
   * Whether this visit may show the tip: a plain open on the built-in plan, not a shared link,
   * saved draft, or edit entry.
   */
  eligible: boolean;
}

/** Mount the tip: show once when eligible and not yet spent; otherwise hide the static chip. */
export function mountKnobsTip({ el, openPlan, eligible }: KnobsTipOpts): KnobsTip {
  const spent = () => readStr(KEYS.knobsTip) !== null;
  let on = false;

  function hide() {
    on = false;
    el?.setAttribute("hidden", "");
  }

  function dismiss() {
    writeStr(KEYS.knobsTip, "1");
    hide();
  }

  if (!el) return { dismiss, visible: () => false };

  const tryBtn = el.querySelector<HTMLButtonElement>("#knobsTipTry");
  const dismissBtn = el.querySelector<HTMLButtonElement>("#knobsTipDismiss");
  tryBtn?.addEventListener("click", () => {
    dismiss();
    openPlan(KNOBS_TIP_PLAN);
  });
  dismissBtn?.addEventListener("click", () => dismiss());

  if (eligible && !spent()) {
    on = true;
    el.removeAttribute("hidden");
  } else {
    hide();
  }

  return { dismiss, visible: () => on && !el.hasAttribute("hidden") };
}
