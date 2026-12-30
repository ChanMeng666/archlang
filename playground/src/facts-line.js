// @ts-check
/**
 * The facts line's words (room-facts.ts re-exports them): "57 lines of ArchLang → 3 rooms ·
 * 45.05 m² (net)", from describe()'s rooms and totals on screen. Pure, no DOM, every figure
 * describe()'s.
 *
 * Plain JavaScript so that `scripts/gen-static.mjs`, which writes the default plan's facts line
 * into the served page from Node with no TypeScript loader (card MP5), and the app (facts-strip.ts)
 * say it with this one rule.
 */

/**
 * An area with its convention: net when describe() has it, else centreline.
 *
 * @param {number | undefined} net
 * @param {number} centreline
 * @returns {string}
 */
export function areaText(net, centreline) {
  return net !== undefined ? `${net} m² (net)` : `${centreline} m² (centreline)`;
}

/**
 * The source's line count: its newline-terminated lines, plus a last one with no newline.
 *
 * @param {string} source
 * @returns {number}
 */
export function sourceLines(source) {
  if (source === "") return 0;
  // As in sourceLineBreak, any LF makes bare CR whitespace. Count CRLF at the LF.
  const newline = source.includes("\n") ? "\n" : "\r";
  let lines = source.endsWith(newline) ? 0 : 1;
  for (let i = source.indexOf(newline); i >= 0; i = source.indexOf(newline, i + 1)) lines++;
  return lines;
}

/** @typedef {Pick<import("archlang").SceneSummary, "rooms" | "totals">} Storey */

// Match the replay's order and plurals without loading the 3D package on the view path.
// room-facts.test.ts compares both lines on the same plans.
const plurals = new Map([
  ["hall", "halls"],
  ["entry", "entries"],
  ["storage", "storage"],
  ["utility", "utility"],
  ["garage", "garages"],
]);

/**
 * Count each space once, and each of its kinds once (hall and circulation are one kind).
 * Read only describe()'s uses, which already include any inference from a label.
 *
 * The full line joins the prefix, counts, kinds and detail. A short version of
 * the same areas fits beside the counts at intermediate widths.
 *
 * @param {string} source
 * @param {readonly Storey[]} storeys
 * @param {number | null | "all"} level
 * @returns {{parts: [string, string, string, string], areas: string}}
 */
export function factsParts(source, storeys, level) {
  let rooms = 0;
  let other = 0;
  let centre = 0;
  /** @type {number | undefined} */
  let net = 0;
  /** @type {Map<string, number>} */
  const counts = new Map();
  /** @type {Set<string>} */
  const kinds = new Set();
  for (const { totals, rooms: spaces } of storeys) {
    rooms += totals.rooms;
    centre += totals.floor_area_m2;
    net = net === undefined || totals.net_floor_area_m2 === undefined ? undefined : net + totals.net_floor_area_m2;
    space: for (const { uses } of spaces) {
      if (!uses.length) continue;
      kinds.clear();
      for (const use of uses) {
        const kind = use === "circulation" ? "hall" : use;
        if (!plurals.has(kind)) continue space;
        kinds.add(kind);
      }
      other++;
      for (const kind of kinds) counts.set(kind, (counts.get(kind) ?? 0) + 1);
    }
  }

  const where = level === "all" ? ` · all ${storeys.length} storeys` : level === null ? "" : ` · level ${level}`;
  const lines = sourceLines(source);
  const prefix = `${lines} line${lines === 1 ? "" : "s"} of ArchLang → `;
  const plain = rooms - other;
  const roomText = `${plain} room${plain === 1 ? "" : "s"}`;
  // describe() rounds to 0.01 m². Round the sums once, after adding the storeys.
  if (level === "all") {
    centre = Math.round(centre * 100) / 100;
    if (net !== undefined) net = Math.round(net * 100) / 100;
  }
  if (!other) return { parts: ["", `${prefix}${roomText} · ${areaText(net, centre)}${where}`, "", ""], areas: "" };

  const words = [];
  for (const [kind, many] of plurals) {
    const n = counts.get(kind);
    if (n) words.push(n === 1 ? kind : many);
  }
  const spaces = `${other} ${plain ? "other " : ""}space${other === 1 ? "" : "s"}`;
  const count = plain ? `${roomText} · ${spaces}` : spaces;
  const netText = net === undefined ? "" : `floor area ${net} m² (net, all spaces) · `;
  const detail = ` · ${netText}floor area ${centre} m² (to wall centre lines, all spaces)${where}`;
  const areas = `all spaces · ${net === undefined ? "" : `${net} m² net, `}${centre} m² centreline`;
  return { parts: [prefix, count, ` (${words.join(", ")})`, detail], areas };
}

/**
 * A single storey, named when the drawing has level blocks.
 * @param {string} source
 * @param {Storey} summary
 * @param {number | null} level
 */
export function factsLine(source, summary, level) {
  return factsParts(source, [summary], level).parts.join("");
}

/**
 * The 3D preview's combined view. The top-level totals describe only the lowest storey.
 * @param {string} source
 * @param {readonly Storey[]} levels
 */
export function factsLineAll(source, levels) {
  return factsParts(source, levels, "all").parts.join("");
}
