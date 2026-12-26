/** The default plan's facts as served before the playground runs. */
import { factsParts } from "../src/facts-line.js";

/**
 * @param {string} source
 * @param {import("archlang").SceneSummary} summary
 * @param {number | null} level
 * @param {(s: string) => string} escapeHtml
 */
export function prerenderFacts(source, summary, level, escapeHtml) {
  const { parts, areas } = factsParts(source, [summary], level);
  const [prefix, count, kinds, detail] = parts.map(escapeHtml);
  return prefix
    ? `<span class="facts-line" data-prerendered tabindex="0" role="note" aria-label="${prefix}${count}${kinds}${detail}" data-areas="${escapeHtml(areas)}"><span>${prefix}</span>${count}<span>${kinds}</span><span>${detail}</span></span>`
    : `<span class="facts-line" data-prerendered>${count}</span>`;
}
