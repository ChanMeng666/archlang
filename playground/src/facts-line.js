// @ts-check
/**
 * The facts line's words (room-facts.ts re-exports them): "57 lines of ArchLang → 3 rooms · total
 * floor area 45.05 m² inside the walls", from describe()'s rooms and totals on screen. Pure, no
 * DOM, every figure describe()'s.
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

/** The spaces the line counts beside the rooms, each with its word (hall and circulation are one). */
const kindWords = new Map([
  ["hall", "hall"],
  ["circulation", "hall"],
  ["entry", "entry"],
  ["storage", "storage"],
  ["utility", "utility"],
  ["garage", "garage"],
]);

/**
 * @param {string} kind a value of `kindWords`
 * @param {boolean} many
 */
function kindNoun(kind, many) {
  const noun = /^[su]/.test(kind) ? `${kind} space` : kind;
  if (many) return noun === "entry" ? "entries" : `${noun}s`;
  return `${noun === "entry" ? "an" : "a"} ${noun}`;
}

/** "A", "A and B", "A, B and C". @param {string[]} items */
const listed = (items) => [items.slice(0, -1).join(", "), ...items.slice(-1)].filter(Boolean).join(" and ");

/** @param {[string, number]} entry */
const times = ([name, n]) => (n === 1 ? name : `${name} ×${n}`);

/**
 * Why the other spaces are not among the rooms: "Entry is a hall, so it is not counted as a room". It
 * says what kind each name is, unless the name is the kind's own word. Where that leaves a space out
 * (such a one, one with no name, or one past those the line names), the kinds say it for all of them:
 * "halls are not counted as rooms".
 *
 * @param {Map<string, Map<string, number>>} said the names to explain, by kind
 * @param {Set<string>} kinds every kind among the other spaces
 * @param {boolean} all whether `said` holds every other space
 */
function whyText(said, kinds, all) {
  let count = 0;
  const each = [...said].map(([kind, names]) => {
    const n = [...names.values()].reduce((a, b) => a + b);
    count += n;
    return `${listed([...names].map(times))} ${n > 1 ? "are" : "is"} ${kindNoun(kind, n > 1)}`;
  });
  const what = listed(each);
  if (all) return `${what}, so ${count > 1 ? "they are not counted as rooms" : "it is not counted as a room"}`;
  return `${what && `${what}; `}${listed([...kinds].map((k) => kindNoun(k, true)))} are not counted as rooms`;
}

/** How many different names the line says, how much of one, and how far into a label it reads. */
const NAMES = 4;
const NAME_LENGTH = 32;
const LABEL_READ = 256;

/**
 * A space's own name as one short run of text, or "" when its label draws none. Line breaks and
 * other control characters become a space, and the invisible direction marks go: an override in a
 * label would otherwise turn the rest of the sentence round. A right-to-left name is isolated (U+2068
 * and U+2069), so it keeps its place in the list.
 *
 * @param {string | undefined} label
 * @returns {string}
 */
function shortName(label) {
  if (!label) return "";
  const clean = label
    .slice(0, LABEL_READ)
    .replace(/[\u061c\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069]/g, "")
    .replace(/[\s\p{Cc}]+/gu, " ")
    .trim();
  const letters = [...clean];
  const name =
    letters.length > NAME_LENGTH
      ? `${letters
          .slice(0, NAME_LENGTH - 1)
          .join("")
          .trimEnd()}…`
      : clean;
  return /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/.test(name) ? `\u2068${name}\u2069` : name;
}

/**
 * The full line joins the source, the counts, the names of the other spaces and the floor area.
 * `area` is the figure alone, which fits beside the counts on a phone; it names its storey first, so
 * a narrow row that is cut never passes one storey's area off as the house's.
 *
 * A space is "other" when all its uses are (describe()'s uses, which include any inference from a
 * label). It is called what the drawing calls it, in the drawing's order; a space with no name on the
 * drawing is called by its kind. The area is one figure and says where it is measured: inside the
 * walls (describe()'s net area), or to the wall centre lines when a storey on screen has no net area.
 * The Facts tab has both (takeoff-panel.ts). The last part says why the other spaces are not rooms, and
 * is empty when there are none.
 *
 * @param {string} source
 * @param {readonly Storey[]} storeys
 * @param {number | null | "all"} level
 * @returns {{parts: [string, string, string, string, string], area: string}}
 */
export function factsParts(source, storeys, level) {
  let rooms = 0;
  let other = 0;
  let centre = 0;
  /** @type {number | undefined} */
  let net = 0;
  /** @type {Map<string, number>} */
  const names = new Map();
  let unnamed = 0;
  /** @type {Map<string, Map<string, number>>} */
  const said = new Map();
  /** @type {Set<string>} */
  const kinds = new Set();
  let all = true;
  for (const { totals, rooms: spaces } of storeys) {
    rooms += totals.rooms;
    centre += totals.floor_area_m2;
    net = net === undefined || totals.net_floor_area_m2 === undefined ? undefined : net + totals.net_floor_area_m2;
    for (const { uses, label } of spaces) {
      if (!uses.length || !uses.every((use) => kindWords.has(use))) continue;
      other++;
      const own = [...new Set(uses.map((use) => /** @type {string} */ (kindWords.get(use))))];
      const called = shortName(label);
      const name = called || own.join(" and ");
      if (names.has(name) || names.size < NAMES) names.set(name, (names.get(name) ?? 0) + 1);
      else {
        unnamed++;
        all = false;
      }
      // A space of several kinds is told by one: its name's own word, else its first use.
      const word = own.find((kind) => kind === called.toLowerCase());
      const told = word ?? own[0];
      for (const kind of called ? [told] : own) kinds.add(kind);
      if (!called || word) all = false;
      else if (names.has(name)) {
        const same = said.get(told) ?? new Map();
        said.set(told, same.set(name, (same.get(name) ?? 0) + 1));
      }
    }
  }

  const storey = level === "all" ? `all ${storeys.length} storeys` : level === null ? "" : `level ${level}`;
  const lines = sourceLines(source);
  const prefix = `${lines} line${lines === 1 ? "" : "s"} of ArchLang → `;
  const plain = rooms - other;
  const roomText = `${plain} room${plain === 1 ? "" : "s"}`;
  const spaceText = `${other} ${plain ? "other " : ""}space${other === 1 ? "" : "s"}`;
  const count = !other ? roomText : plain ? `${roomText} · ${spaceText}` : spaceText;
  const list = [...names].map(times).join(", ");
  const nameText = other ? ` (${list}${unnamed ? ` and ${unnamed} more` : ""})` : "";
  // describe() rounds to 0.01 m². Round the sum once, after adding the storeys.
  const sum = Math.round((net ?? centre) * 100) / 100;
  const area = `${sum} m² ${net === undefined ? "to wall centre lines" : "inside the walls"}`;
  const detail = ` · total floor area ${area}${storey && ` · ${storey}`}`;
  const why = other ? ` · ${whyText(said, kinds, all)}` : "";
  return { parts: [prefix, count, nameText, detail, why], area: storey ? `${storey}: ${area}` : area };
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
