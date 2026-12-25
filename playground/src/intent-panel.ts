/**
 * Intent, the Checks tab's last section — the v1.14 intent channel, in the browser.
 *
 * A brief ("a 1-bed flat, bathroom about 6 m², ~40 m² total") is written down as data,
 * then the plan is checked against it. This runs the SAME pure functions the CLI does —
 * `intentFromJson` → `validateIntent` → `feedbackForResult` — so the playground's verdict
 * and `arch validate --intent` / `arch score --brief` cannot disagree.
 *
 * Gating vs advisory is the contract's, not ours: room count/existence/area/window
 * assertions gate (a miss is a failure), while adjacency/reachability score but never
 * gate. We render the same distinction rather than inventing a second policy.
 */
import { escapeHtml } from "./escape.js";
import { proseHtml } from "./prose.js";
import {
  feedbackForResult,
  intentFromJson,
  validateIntent,
  type DescribeOptions,
  type IntentCheckResult,
  type SceneSummary,
} from "archlang";
import { worldFor } from "./lib-world.js";

/**
 * A fallback starter brief (when the plan on screen cannot be described), cut from the Laneway
 * House example — valid, and mostly satisfied there, so it reads as a working contract rather
 * than a wall of red. Cut from that plan's own `describe()`: 3 rooms, 48.75 m² of floor
 * (the band is roughly ±10 %), a bath and a windowed bedroom among them. Edit the
 * numbers, or load another example, to watch the verdict move.
 */
export const STARTER_INTENT = `{
  "rooms": 3,
  "roomsInclude": [
    { "concept": "bathroom", "count": { "min": 1 } },
    { "concept": "bedroom", "count": { "min": 1 }, "windows": { "min": 1 } }
  ],
  "totalAreaM2": { "min": 44, "max": 54, "source": "around 49 m² total" },
  "reachable": true
}`;

/**
 * A starter brief cut from the plan on screen (U9), so an untouched Intent section judges the plan
 * against its own facts rather than another plan's: its rooms (every storey's), its floor area within
 * ±10 % (centreline, every storey: the figure the total-area assertion reads), and every room
 * reachable. Pretty-printed, as the hand-written starter is.
 */
export function briefFromPlan(summary: SceneSummary): string {
  const levels = (summary as { levels?: { totals: { rooms: number } }[] }).levels;
  const rooms = levels?.length ? levels.reduce((n, l) => n + l.totals.rooms, 0) : summary.totals.rooms;
  const t = summary.totals as { floor_area_m2: number; floor_area_all_levels_m2?: number };
  const area = t.floor_area_all_levels_m2 ?? t.floor_area_m2;
  const band = {
    min: Math.floor(area * 0.9),
    max: Math.ceil(area * 1.1),
    source: `around ${Math.round(area)} m² total`,
  };
  return JSON.stringify({ rooms, totalAreaM2: band, reachable: true }, null, 2);
}

const pct = (n: number, d: number): number => (d === 0 ? 0 : Math.round((n / d) * 100));

/** Render the subscore bars — the same projection `arch score` reports. */
function subscoreRows(result: IntentCheckResult): string {
  const entries = Object.entries(result.subscores).filter(([, v]) => v != null);
  if (entries.length === 0) return "";
  return (
    `<ul class="intent-sub">` +
    entries
      .map(([name, value]) => {
        const p = Math.round(Number(value) * 100);
        return (
          `<li><span class="intent-sub-name">${escapeHtml(name)}</span>` +
          `<span class="intent-bar"><i style="width:${p}%"></i></span>` +
          `<span class="intent-sub-val">${p}%</span></li>`
        );
      })
      .join("") +
    `</ul>`
  );
}

/**
 * Check `source` against the JSON brief in `intentText` and render the verdict.
 * Never throws: a malformed brief renders as a list of pathed parse errors, which is
 * exactly what `intentFromJson` returns.
 */
export function renderIntent(el: HTMLElement, source: string, intentText: string): void {
  let parsed: unknown;
  try {
    parsed = JSON.parse(intentText);
  } catch (err) {
    el.innerHTML = `<p class="intent-bad">Not valid JSON — ${escapeHtml((err as Error).message)}</p>`;
    return;
  }

  const { intent, errors } = intentFromJson(parsed);
  if (!intent) {
    el.innerHTML =
      `<p class="intent-bad">This isn't a valid intent contract:</p><ul class="intent-errs">` +
      errors.map((e) => `<li>${escapeHtml(e)}</li>`).join("") +
      `</ul>`;
    return;
  }

  // A plan that imports reads the bundled library modules (libs.ts, card SR8.2), as its render did.
  const result = validateIntent(source, intent, { noCache: true, ...worldFor(source) } as DescribeOptions & {
    noCache?: boolean;
  });
  const feedback = feedbackForResult(result);
  const verdict = result.ok ? "ok" : "miss";
  const label = result.ok ? "Plan satisfies the brief" : "Plan misses the brief";

  el.innerHTML =
    `<div class="intent-head intent-${verdict}">` +
    `<strong>${label}</strong>` +
    `<span class="intent-count">${result.satisfied}/${result.total} assertions · ${pct(result.satisfied, result.total)}%</span>` +
    `</div>` +
    subscoreRows(result) +
    (result.violations.length
      ? `<p class="intent-vh">Violations</p><ul class="intent-list">` +
        result.violations
          .map(
            (v) =>
              `<li class="intent-${v.gate ? "gate" : "adv"}">` +
              `<code>${escapeHtml(v.code)}</code> ${proseHtml(v.message)}` +
              `<span class="intent-tag">${v.gate ? "gating" : "advisory"}</span></li>`,
          )
          .join("") +
        `</ul>`
      : `<p class="intent-none">Every assertion in the brief holds.</p>`) +
    (feedback.length
      ? `<p class="intent-vh">Correction prompts <span class="intent-tag">--feedback</span></p>` +
        `<ul class="intent-list">${feedback.map((f) => `<li>${escapeHtml(f)}</li>`).join("")}</ul>`
      : "");
}
