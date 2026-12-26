/**
 * The facts line under the drawing: one plain sentence of how much source drew how much plan,
 * "57 lines of ArchLang → 3 rooms · 45.05 m² (net)", computed from the source and describe()'s
 * rooms and totals of the storey on screen. Under the 3D preview's combined view ("All", card PG5b)
 * it is every storey's, added up. Both use the same words as the static page (`factsParts`).
 */
import type { SceneSummary } from "archlang";
import { factsParts } from "./facts-line.js";
import { factsLine, factsLineAll } from "./room-facts.js";

/**
 * The line while `describe()` is owed (it loads after the first drawing), and when it did not load. It
 * keeps the row, and takes the room the facts will: a hidden line of their shape is laid out under
 * the words (`data-shape`, panels.css), which show only when the wait is long enough to notice. A
 * plan with errors says what it always says, needing no facts. `storeys`: how many the line will add
 * up (the 3D preview's combined view), else 0.
 */
export function renderFactsOwed(
  el: HTMLElement,
  ok: boolean,
  source: string,
  level: number | null,
  storeys: number,
  failed: boolean,
): void {
  const line = document.createElement("span");
  line.className = "facts-line";
  if (!ok) line.textContent = FIX_ERRORS;
  else {
    line.classList.add(failed ? "facts-failed" : "facts-pending");
    const totals = { rooms: 10, floor_area_m2: 100.01, net_floor_area_m2: 100.01 } as SceneSummary["totals"];
    const placeholder = { totals, rooms: [] };
    line.dataset.shape = storeys
      ? factsLineAll(
          source,
          Array.from({ length: storeys }, () => placeholder),
        )
      : factsLine(source, placeholder, level);
    const say = document.createElement("span");
    say.textContent = failed ? "— the plan facts did not load; reload the page —" : "Reading the plan facts…";
    line.append(say);
  }
  el.replaceChildren(line);
}

const FIX_ERRORS = "— fix the errors to see plan facts —";

export function renderFacts(
  el: HTMLElement,
  summary: SceneSummary,
  ok: boolean,
  source: string,
  level: number | null,
  allStoreys?: readonly Pick<SceneSummary, "totals" | "rooms">[],
): void {
  const line = document.createElement("span");
  line.className = "facts-line";
  if (!ok || !summary?.totals) line.textContent = FIX_ERRORS;
  else {
    const { parts, areas } =
      allStoreys && allStoreys.length > 1
        ? factsParts(source, allStoreys, "all")
        : factsParts(source, [summary], level);
    const [prefix, count, kinds, detail] = parts;
    if (prefix) {
      line.tabIndex = 0;
      line.setAttribute("role", "note");
      line.setAttribute("aria-label", parts.join(""));
      line.dataset.areas = areas;
      line.append(span(prefix), count, span(kinds), span(detail));
    } else line.textContent = count;
  }
  el.replaceChildren(line);
}

function span(text: string): HTMLSpanElement {
  const el = document.createElement("span");
  el.textContent = text;
  return el;
}
