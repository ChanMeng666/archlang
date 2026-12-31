/**
 * The knobs panel's exact-value input and area readout (card RM9.49), loaded on its own, off the
 * page's startup path (index chunk, which holds knobs-panel.ts, carries only the hooks). The panel
 * asks for it whenever it builds its rows, which it does for any plan it is given, knobs or not,
 * so the chunk is fetched once the first plan has compiled.
 *
 * - A number input beside each slider with the slider's `min`, `max` and `step`, in the place of the
 *   plain value (card RM9.884): one number per row, read and changed in the same box. A value outside
 *   the bounds (or between two steps) is refused with them on the row, never clamped, and the refusal
 *   says the value the plan keeps; a valid one goes through the very path a slider let go on takes
 *   (`commit`), so the plan is the same bytes.
 * - After a gesture ends (slider let go, value confirmed, Reset) the readout lists the rooms whose
 *   area changed against the version the gesture started from (knob-delta.ts, from the two
 *   `describe()` summaries the page already has). It is cleared when the next gesture starts, so an
 *   old figure is never read as the current one.
 */
import type { SceneSummary } from "archlang";
import { AREA_CAPTION, areaChange, checkKnobInput, deltaLines, knobInputUnit } from "./knob-delta.js";
import type { Knob } from "./knobs.js";

export interface KnobRow {
  /** The slider; its parent is the knob's row. */
  input: HTMLInputElement;
  /** The value as plain text, on screen until the row has its number input. */
  out: HTMLElement;
}

export interface Extras {
  /** Add a number input to each row (the rows were just built for `knobs`). */
  build(knobs: Knob[], rows: Map<string, KnobRow>): void;
  /** The slider's value moved (or snapped back): the input follows, its refusal goes, and so does the readout of the gesture before. */
  show(name: string, value: number): void;
  /** A gesture starts: the readout of the one before is no longer the current result. */
  clear(): void;
  /** A gesture ended: say what it changed, from the version it started from. */
  settle(before: SceneSummary | undefined, after: SceneSummary | undefined): void;
}

export function mountExtras(panel: HTMLElement, commit: (name: string, value: number) => void): Extras {
  const readout = document.createElement("div");
  readout.className = "knobs-delta";
  readout.hidden = true;
  readout.setAttribute("role", "status");
  readout.setAttribute("aria-live", "polite");
  panel.append(readout);
  const inputs = new Map<string, { input: HTMLInputElement; err: HTMLElement; sent: string }>();
  /** The inputs are usable while the panel is not stale (knobs-panel.ts sets the class). */
  const usable = () => !panel.classList.contains("knobs-stale");
  if (typeof MutationObserver === "function")
    new MutationObserver(() => {
      for (const { input } of inputs.values()) input.disabled = !usable();
    }).observe(panel, { attributes: true, attributeFilter: ["class"] });

  function refuse(name: string, message: string) {
    const x = inputs.get(name);
    if (!x) return;
    x.err.textContent = message;
    x.err.hidden = false;
    x.input.setAttribute("aria-invalid", "true");
  }
  function accept(name: string) {
    const x = inputs.get(name);
    if (!x) return;
    x.err.textContent = "";
    x.err.hidden = true;
    x.input.removeAttribute("aria-invalid");
  }

  function clear() {
    readout.hidden = true;
    readout.replaceChildren();
  }

  return {
    build(knobs, rows) {
      inputs.clear();
      for (const k of knobs) {
        const parts = rows.get(k.name);
        const row = parts?.input.parentElement;
        if (!parts || !row) continue;
        // Idempotent: a build on rows that already have inputs replaces them, never adds a second.
        for (const old of row.querySelectorAll(".knob-numbox, .knob-err")) old.remove();
        const id = `knob-num-${k.name}`;
        const input = document.createElement("input");
        input.type = "number";
        input.className = "knob-num";
        input.id = id;
        input.min = String(k.min);
        input.max = String(k.max);
        input.step = String(k.step);
        input.value = String(k.value);
        input.disabled = !usable();
        input.dataset.knobNum = k.name;
        input.setAttribute("aria-label", `${k.label} exact value${k.count ? "" : " in mm"}`);
        const err = document.createElement("p");
        err.className = "knob-err";
        err.hidden = true;
        err.setAttribute("role", "alert");
        err.dataset.knobErr = k.name;
        const entry = { input, err, sent: input.value };
        const unit = knobInputUnit(k);
        const confirm = () => {
          if (input.value === entry.sent) return;
          entry.sent = input.value;
          const verdict = checkKnobInput(k, input.value);
          if (!verdict.ok) {
            const kept = `${parts.input.value}${unit && ` ${unit}`}`;
            return refuse(k.name, `${verdict.message} The plan keeps ${kept}.`);
          }
          accept(k.name);
          commit(k.name, verdict.value);
        };
        // Checked when the value is confirmed (change, Enter, blur), never while it is typed; only
        // a refusal already on screen goes as soon as the text is good.
        input.addEventListener("input", () => {
          if (checkKnobInput(k, input.value).ok) accept(k.name);
        });
        input.addEventListener("change", confirm);
        input.addEventListener("keydown", (e) => {
          if ((e as KeyboardEvent).key === "Enter") confirm();
        });
        const wrap = document.createElement("span");
        wrap.className = "knob-numbox";
        wrap.append(input);
        if (unit) {
          const u = document.createElement("span");
          u.className = "knob-unit";
          u.textContent = unit;
          wrap.append(u);
        }
        row.append(wrap, err);
        parts.out.hidden = true;
        inputs.set(k.name, entry);
      }
    },
    show(name, value) {
      clear();
      const x = inputs.get(name);
      if (!x) return;
      x.input.value = String(value);
      x.sent = x.input.value;
      accept(name);
    },
    clear,
    settle(before, after) {
      const lines = deltaLines(areaChange(before, after));
      const head = document.createElement("p");
      head.className = "knobs-delta-head";
      head.textContent = `Area change (${AREA_CAPTION})`;
      const list = document.createElement("ul");
      for (const text of lines) {
        const li = document.createElement("li");
        li.textContent = text;
        list.append(li);
      }
      readout.replaceChildren(head, list);
      readout.hidden = false;
      // RM9.227: at a short phone height the sheet can sit below the fold; bring the new size
      // into the viewport as page text (instant, no motion). jsdom has no scrollIntoView.
      readout.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    },
  };
}
