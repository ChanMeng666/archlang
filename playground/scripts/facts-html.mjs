/** The default plan's facts as served before the playground runs. */
import { factsParts } from "../src/facts-line.js";

/**
 * @param {string} source
 * @param {import("archlang").SceneSummary} summary
 * @param {number | null} level
 * @param {(s: string) => string} escapeHtml
 * @param {import("../src/facts-line.js").Cuts} cuts
 */
export function prerenderFacts(source, summary, level, escapeHtml, cuts) {
  const { parts, area } = factsParts(source, [summary], level, cuts);
  const [prefix, count, names, detail, why] = parts.map(escapeHtml);
  return `<span class="facts-line" data-prerendered tabindex="0" role="note" aria-label="${prefix}${count}${names}${detail}${why}" data-area="${escapeHtml(area)}"><span>${prefix}</span>${count}<span>${names}</span><span>${detail}</span><span>${why}</span></span>`;
}
