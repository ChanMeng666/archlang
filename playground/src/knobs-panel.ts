/**
 * The "Change a number" panel: one slider per knob of the plan on screen (knobs.ts), in the drawing's
 * lower-left corner (a bottom sheet on a phone). A native `<details>`, so it folds with a click or
 * the keyboard; each slider is a native `<input type=range>` with its own `<label>`.
 *
 * Moving a slider rewrites that one literal in the source and asks main.ts to compile the result
 * (`tryRender`, debounced while the slider moves, at once when it is let go). A plan that compiles
 * is kept (`commit`; the draft, the hash and, in edit mode, the editor take it on release). One that
 * does not keeps the last good drawing: the slider snaps back to the last value that compiled, and
 * that source is compiled again so the status and the facts are about the drawing on screen.
 * The compile runs in the worker (card MP8), so a verdict arrives later: only the newest move's is
 * acted on, an older one never snaps back over a newer value or keeps a value passed on the way,
 * and letting go keeps only the verdict of the value let go on.
 *
 * A knob only ever rewrites the document it was read from. While the document is something else
 * (an edit that does not compile yet, or one the compile has not caught up with), the sliders are
 * disabled and say why, and a move that gets through anyway is refused, so a knob can never put
 * back a source the reader has since changed.
 *
 * The range of each slider is fixed when the plan arrives from anywhere but this panel (a new
 * plan, an edit, an undo), so dragging one end never stretches it; a plan the panel itself wrote
 * keeps the ranges it had.
 */
import type { PlanNode, SceneSummary } from "archlang";
import type { Extras } from "./knob-extras.js";
import { lazyOnce } from "./lazy-once.js";
import { extractKnobs, type Knob, knobReadout, rewriteKnob } from "./knobs.js";

export interface KnobsPanel {
  /** The plan just compiled cleanly: show its knobs. */
  sync(source: string, plan: PlanNode | undefined, whole?: SceneSummary): void;
  /**
   * `describe()` of `source`, when it came after `sync` (or undefined: it will not come): the area
   * readout only. Nothing is rebuilt and no slider moves.
   */
  facts(source: string, whole: SceneSummary | undefined): void;
  /** After any compile: enable the sliders only while the document is the one they were read from. */
  refresh(): void;
  /**
   * The panel itself, which the page moves between the drawing and the 3D preview (card X5): it
   * sits over whichever is on screen.
   */
  el: HTMLElement;
}

interface KnobsPanelOpts {
  /** Where the panel sits (the drawing's viewport). */
  viewport: HTMLElement;
  /** The document: the editor's text in edit mode, else the plan on screen. */
  getSource: () => string;
  /**
   * Compile and show `source` (in the worker, card MP8); settles with whether it compiled without
   * errors, or null when another request's drawing landed instead (a newer one superseded it), or
   * undefined when nothing can compile (the compiler did not load; the page has said so).
   * `back`: the last value that compiled, after one that did not; no release may follow.
   */
  tryRender: (source: string, back?: boolean) => Promise<boolean | null | undefined>;
  /** Keep `source`, which compiled; `final` when the slider was let go (or stepped by a key). */
  commit: (source: string, final: boolean) => void;
  /** A short status message. */
  flash: (msg: string) => void;
}

/** How long a moving slider waits before the plan is compiled again. */
const DRAG_DEBOUNCE_MS = 120;
/** What a disabled panel says. */
export const KNOBS_STALE_NOTE = "Fix the source to change these numbers";

/** The exact-value input and readout, fetched once; a failed fetch is tried again on the next build. */
const loadExtras = lazyOnce(() => import("./knob-extras.js"));

export function mountKnobsPanel({ viewport, getSource, tryRender, commit, flash }: KnobsPanelOpts): KnobsPanel {
  const panel = document.createElement("details");
  panel.className = "knobs";
  panel.hidden = true;
  // Open on a wide screen; folded to its heading on a phone, where it is a sheet over the plan.
  panel.open = !window.matchMedia("(max-width: 900px)").matches;
  const summary = document.createElement("summary");
  summary.className = "knobs-head";
  const note = document.createElement("p");
  note.className = "knobs-note";
  note.textContent = KNOBS_STALE_NOTE;
  note.hidden = true;
  const list = document.createElement("div");
  list.className = "knobs-list";
  // Reset (U23): back to the values the plan arrived with, in one compile (one undo step in edit
  // mode). Shown only while a knob is off its arrival value.
  const reset = document.createElement("button");
  reset.type = "button";
  reset.className = "knobs-reset";
  reset.textContent = "Reset";
  reset.hidden = true;
  panel.append(summary, reset, note, list);
  viewport.appendChild(panel);

  /** The source the knobs below were read from (the last one that compiled). */
  let base = "";
  /**
   * The document as it stands under the knobs: `base`, except in edit mode while a slider is
   * moving, when the drawing runs ahead of the editor (which takes the result on release).
   */
  let docAtBase = "";
  /** The source this panel last wrote, so compiling it again does not reset the ranges. */
  let own: string | null = null;
  /** The source the plan arrived with (from anywhere but this panel): what Reset goes back to. */
  let arrival = "";
  let knobs: Knob[] = [];
  const rows = new Map<string, { input: HTMLInputElement; out: HTMLOutputElement }>();
  /** The exact-value input and area readout (knob-extras.ts), loaded when the knob rows are built. */
  let ext: Extras | undefined;
  /** `describe()` of `base`, and of `start`, the version a gesture began on (undefined: not known). */
  let whole: SceneSummary | undefined;
  let ref: SceneSummary | undefined;
  let start = "";
  /** `describe()` of `base` is still owed; and a gesture ended meanwhile, whose readout waits for it. */
  let owed = false;
  let unsettled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Counts moves: only the newest one's verdict is acted on. */
  let ticket = 0;
  /** The newest move's compile has not answered yet. */
  let pending = false;

  /** Whether the document is the one the knobs were read from. */
  const current = (): boolean => {
    const doc = getSource();
    return doc === base || doc === docAtBase;
  };

  function build() {
    list.replaceChildren();
    rows.clear();
    // What the panel is for, in plain words, and how many numbers it has (RM9.238, RM9.884).
    summary.textContent = `Change a number (${knobs.length})`;
    for (const k of knobs) {
      const id = `knob-${k.name}`;
      const row = document.createElement("div");
      row.className = "knob";
      const label = document.createElement("label");
      label.htmlFor = id;
      label.className = "knob-label";
      label.title = k.label === k.name ? k.name : `${k.name}: ${k.label}`;
      const text = document.createElement("span");
      text.className = "knob-text";
      text.textContent = k.label;
      label.append(text);
      if (k.label !== k.name) {
        const name = document.createElement("code");
        name.className = "knob-name";
        name.textContent = k.name;
        label.append(name);
      }
      const input = document.createElement("input");
      input.type = "range";
      input.className = "knob-range";
      input.id = id;
      input.min = String(k.min);
      input.max = String(k.max);
      input.step = String(k.step);
      input.value = String(k.value);
      input.dataset.knob = k.name;
      // Drag discoverability (RM9.238): a clear handle cue on every slider.
      input.title = "Drag to change this number and watch the plan redraw";
      input.setAttribute("aria-description", "Draggable. Drag to change this number and watch the plan redraw.");
      // The value until the number input is there (knob-extras.ts puts it in this one's place).
      const out = document.createElement("output");
      out.className = "knob-value";
      out.htmlFor = id;
      out.textContent = knobReadout(k, k.value);
      input.setAttribute("aria-valuetext", out.textContent);
      input.addEventListener("input", () => {
        show(k.name, Number(input.value));
        clearTimeout(timer);
        timer = setTimeout(() => apply(k.name, Number(input.value), false), DRAG_DEBOUNCE_MS);
      });
      input.addEventListener("change", () => {
        apply(k.name, Number(input.value), true);
      });
      row.append(label, input, out);
      list.append(row);
      rows.set(k.name, { input, out });
    }
    refresh();
    // Whichever build's callback runs, it builds the rows as they stand (`build` replaces, never adds).
    loadExtras()
      .then((m) => {
        ext ??= m.mountExtras(panel, (name, value) => {
          show(name, value);
          apply(name, value, true);
        });
        ext.build(knobs, rows);
      })
      .catch(() => {});
  }

  /** A gesture ended on `source`: the readout says what it changed since the version it began on. */
  function settle(source: string) {
    if (owed && base === source) {
      unsettled = true;
      return;
    }
    const now = base === source ? whole : undefined;
    ext?.settle(ref, now);
    ref = now;
    start = source;
  }

  /** Put `value` on knob `name`'s slider and readout. */
  function show(name: string, value: number) {
    const k = knobs.find((x) => x.name === name);
    const row = rows.get(name);
    if (!k || !row) return;
    row.input.value = String(value);
    row.out.textContent = knobReadout(k, value);
    row.input.setAttribute("aria-valuetext", row.out.textContent);
    ext?.show(name, value);
  }

  function refresh() {
    const usable = current();
    note.hidden = usable;
    panel.classList.toggle("knobs-stale", !usable);
    for (const { input } of rows.values()) input.disabled = !usable;
    reset.hidden = !usable || knobs.length === 0 || base === arrival;
  }

  reset.addEventListener("click", () => {
    if (!current() || base === arrival) return;
    clearTimeout(timer);
    const mine = ++ticket;
    const target = arrival;
    own = target;
    pending = true;
    void tryRender(target).then((ok) => {
      if (mine !== ticket) return;
      pending = false;
      if (!ok) {
        refresh();
        return;
      }
      keep(target, true);
      for (const k of knobs) show(k.name, k.value);
      settle(target);
      refresh();
    });
  });

  function apply(name: string, value: number, final: boolean) {
    const k = knobs.find((x) => x.name === name);
    if (!k) return;
    clearTimeout(timer); // a move still waiting to be compiled is this one's predecessor
    // This move supersedes every earlier one: an earlier verdict still on its way is dropped.
    const mine = ++ticket;
    if (!current()) {
      // The document moved on since these knobs were read: never write over it.
      pending = false;
      show(name, k.value);
      refresh();
      return;
    }
    if (value === k.value && !pending) {
      // Already compiled while it moved: letting go only has to keep it.
      if (final) {
        keep(base, true);
        settle(base);
      }
      return;
    }
    // Back on the value the drawing was made from while another value's compile is on its way:
    // that source is asked for again, so the drawing ends on it, not on the one passed.
    const before = base;
    const candidate = value === k.value ? before : rewriteKnob(before, k, value);
    const doc = getSource();
    own = candidate;
    pending = true;
    void tryRender(candidate).then((ok) => {
      if (mine !== ticket) return; // a newer move decides
      pending = false;
      if (ok === undefined) {
        own = null;
        show(name, k.value);
        refresh();
        return;
      }
      // Another drawing landed instead (an edit, a plan picked), or the document changed while
      // this compiled: the verdict is not about the document this move was read from.
      if (ok === null || getSource() !== doc) {
        // A release still decides: when the drawing that landed was of this same document (a
        // Checks or theme render of it), the value let go on is asked for again, and kept or
        // snapped back by its own verdict.
        if (final && ok === null && getSource() === doc && current()) {
          show(name, value);
          apply(name, value, true);
          return;
        }
        refresh();
        return;
      }
      if (ok) {
        keep(candidate, final);
        if (final) settle(candidate);
        return;
      }
      // It does not compile: back to the last value that did, and to the drawing it made, which a
      // release keeps (the slider may have passed good values on its way here).
      own = before;
      show(name, k.value);
      void tryRender(before, true);
      if (final) {
        keep(before, true);
        // No readout for a value that did not compile; what is kept is the drawing `whole`
        // describes, so the next gesture compares against it.
        ref = whole;
        start = before;
      }
      flash(`${name} = ${knobReadout(k, value)} does not compile; back to ${knobReadout(k, k.value)}`);
    });
  }

  function keep(source: string, final: boolean) {
    commit(source, final);
    // Once kept, the document is that source (in view mode at once, in edit mode on release).
    if (final || getSource() === source) docAtBase = source;
  }

  function facts(source: string, summary: SceneSummary | undefined) {
    if (!owed || source !== base) return;
    owed = false;
    whole = summary;
    if (unsettled) settle(source);
    // Of a version passed on the way, they are not what the gesture began on: that one's areas never came.
    else if (source === start) ref ??= summary;
    unsettled = false;
  }

  return {
    el: panel,
    sync(source, plan, summary) {
      const next = extractKnobs(source, plan);
      const sameNames = next.length === knobs.length && next.every((k, i) => k.name === knobs[i]!.name);
      if (source === base && source !== own && sameNames) {
        // The same document drawn again (the built-in plan's first compile, a theme): its rows stay,
        // so a slider being dragged is not taken from under the pointer, and so do its facts.
        if (owed && summary) facts(source, summary);
        refresh();
        return;
      }
      if (unsettled) {
        // The gesture that ended on `base` never had its facts: the next one begins there.
        start = base;
        ref = source === base ? summary : undefined;
      }
      whole = summary;
      owed = summary === undefined;
      unsettled = false;
      // A source the panel wrote comes back more than once (its own compile, then the editor's
      // or a theme switch's), and is the panel's every time; any other source is not.
      const mine = source === own;
      base = source;
      if (!mine) {
        own = null;
        docAtBase = source;
        arrival = source;
        ref = summary;
        start = source;
        ext?.clear();
      }
      if (mine && sameNames) {
        // The panel's own rewrite: new spans and values, the ranges it started with.
        knobs = next.map((k, i) => ({ ...k, min: knobs[i]!.min, max: knobs[i]!.max, step: knobs[i]!.step }));
        refresh();
        return;
      }
      knobs = next;
      panel.hidden = knobs.length === 0;
      build();
    },
    facts,
    refresh,
  };
}
