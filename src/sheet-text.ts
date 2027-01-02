/**
 * **`sheet text { … }`** — the words a sheet draws, and the decimal mark of its numbers, as the plan
 * writes them (issue #403).
 *
 * Authored, never shipped: the core holds no translation, only the English words a sheet has always
 * drawn ({@link SHEET_WORDS}). A key the plan does not write keeps its English word, so a plan with no
 * block is {@link PLAIN_SHEET_TEXT}, which returns the bytes every site returned before this module.
 *
 * It reaches the drawing and nothing else. `toScene` reads it from the resolved plan; `describe()` never
 * does, and a `lint()` message never quotes it. Only the two drafting rules that read the drawn sheet see
 * these strings, as they see any other drawn text (`W_ANNOTATION_OVERLAP`, `W_TITLE_OVERFLOW`).
 *
 * Pure: what it reads is the source. No environment, `Intl` or `toLocaleString`.
 *
 * The plan's decimal mark is `num-format.ts` `drawnDecimal`; only `toScene` reads the words, and
 * `PLAIN_SHEET_TEXT` is a plan with none.
 */

import type { Span } from "./diagnostics.js";
import { DOOR_KINDS, WINDOW_KINDS } from "./grammar/tokens.js";
import { OUTDOOR_KINDS } from "./ast.js";
import { FIXTURE_CATEGORIES } from "./elements/fixtures-glyphs.js";
import { FLOOR_PATTERNS, GROUND_MATERIALS, KNOWN_MATERIALS } from "./hatches.js";
import { type DecimalMark, drawnDecimal, fmtMm, plainDecimal } from "./num-format.js";
import { plainText } from "./text-safe.js";

/**
 * Every fixed word the sheet draws that has no word of its own in the language, by its stable key, with
 * the English drawn when the plan writes none. The five `title` fields keep their field word. A kind, a
 * material or a fixture category is its own key, and its own English ({@link vocabularyKeys}).
 *
 * The door and window tags (`D01`), axis bubbles and `m²` are handles and units, not words: no key.
 */
export const SHEET_WORDS = {
  project: "PROJECT",
  drawn_by: "DRAWN BY",
  date: "DATE",
  number: "DRAWING NO.",
  revision: "REVISION",
  scale: "SCALE",
  not_to_scale: "NOT TO SCALE",
  level: "LEVEL",
  room_schedule: "ROOM SCHEDULE",
  no: "NO.",
  name: "NAME",
  area: "AREA (CENTRELINE, m²)",
  net_area: "NET AREA (m²)",
  subtotal: "SUBTOTAL",
  total: "TOTAL",
  no_zone: "(no zone)",
  opening_schedule: "DOOR & WINDOW SCHEDULE",
  tag: "TAG",
  rooms: "ROOM(S)",
  width: "WIDTH",
  type: "TYPE",
  hand: "HAND",
  leaf: "LEAF",
  clear_opening: "CLEAR",
  outdoor_schedule: "OUTDOOR SCHEDULE",
  fixture_schedule: "FIXTURE SCHEDULE",
  fixture_room: "ROOM",
  family: "FAMILY",
  label: "LABEL",
  count: "COUNT",
  kind: "KIND",
  outdoor_area: "AREA (m²)",
  left: "left",
  right: "right",
  exterior: "exterior",
  window: "window",
  legend: "LEGEND",
  demolished: "demolished",
  new: "new",
  // RM9.63: the row is worded as an annotation, never as a structural statement.
  load_bearing: "load-bearing (annotation only)",
  floor: "floor",
  notes: "NOTES",
  // RM9.621: the `dims auto` line of wall thicknesses, which shares `exterior`.
  wall_thickness: "Wall thickness",
  interior: "interior",
  area_basis: "Room areas net of walls (* room outline)",
  net: "net",
  up: "UP",
  down: "DN",
  north: "N",
  route_ped: "pedestrian route",
  route_veh: "vehicle route",
  route_fire: "fire access route",
  route_service: "service route",
  roof_window: "roof window",
  woflv_areas: "WoFlV AREAS (m²)",
  woflv_from_2: "FROM 2 m",
  woflv_1_to_2: "1–2 m",
  woflv_under_1: "UNDER 1 m",
  woflv_counted: "COUNTED (WoFlV)",
} as const;

/** The entry that sets the decimal mark rather than a word. */
export const SHEET_DECIMAL_KEY = "decimal";

/** The most UTF-16 units a sheet word may hold: past it a table's column would be a sheet wide. */
export const MAX_SHEET_WORD = 40;

/** The words that stand in one fixed spot and so hold less: a table can widen, a tread cell cannot. */
const SHORT_WORDS: ReadonlySet<string> = new Set(["north", "up", "down"]);
const MAX_SHORT_WORD = 6;

/**
 * The closed words of the language that a sheet also draws: each is its own key. An `outdoor` kind
 * is drawn in the OUTDOOR SCHEDULE's KIND column; most are already ground materials, so only the
 * others are added, and a word such as `deck` stays one key wherever it is drawn.
 */
const vocabularyKeys = (): readonly string[] => [
  ...DOOR_KINDS,
  ...WINDOW_KINDS,
  ...KNOWN_MATERIALS,
  ...GROUND_MATERIALS,
  ...FLOOR_PATTERNS,
  ...FIXTURE_CATEGORIES,
  ...OUTDOOR_KINDS.filter((k) => !(GROUND_MATERIALS as readonly string[]).includes(k)),
];

/** Every key a `sheet text` block may write. A function, for the load order: see `parser.ts`. */
export const sheetTextKeys = (): readonly string[] => [
  SHEET_DECIMAL_KEY,
  ...Object.keys(SHEET_WORDS),
  ...vocabularyKeys(),
];

let keySet: ReadonlySet<string> | undefined;

/** May a `sheet text` block write this key? */
export const isSheetTextKey = (key: string): boolean => {
  keySet ??= new Set(sheetTextKeys());
  return keySet.has(key);
};

/** One `key "value"` line of a `sheet text` block. */
export interface SheetTextEntry {
  key: string;
  value: string;
  span: Span;
}

/**
 * Why `value` cannot be written for the valid `key`, or `null`. Each of these would otherwise be a
 * string silently lost, or a drawn string that breaks its row.
 */
export function sheetTextRefusal(key: string, value: string): string | null {
  if (key === SHEET_DECIMAL_KEY) {
    return value === "," || value === "." ? null : `\`decimal\` is "," or ".", not ${JSON.stringify(value)}`;
  }
  if (value === "") return `The sheet text for \`${key}\` is empty`;
  if (plainText(value) !== value) return `The sheet text for \`${key}\` holds a control character: a word is one line`;
  const most = SHORT_WORDS.has(key) ? MAX_SHORT_WORD : MAX_SHEET_WORD;
  return value.length > most
    ? `The sheet text for \`${key}\` is ${value.length} long, past the ${most} it may hold`
    : null;
}

/** What the drawing asks of a plan's wording. */
export interface SheetText {
  /** The word drawn for `key`: the plan's, else the English. An unkeyed word (`-`) is itself. */
  word(key: string): string;
  /** Did the plan write this key? A column widens only for a word the plan wrote. */
  has(key: string): boolean;
  /** A number already printed, with the plan's decimal mark. For drawn text only. */
  num(printed: string): string;
  /** A length in mm, as a drawn dimension prints it: `fmtMm`, with the plan's decimal mark. */
  mm(n: number): string;
  /** A number this sheet drew, with the decimal point again: lint messages stay English. */
  plain(drawn: string): string;
}

const ENGLISH: ReadonlyMap<string, string> = new Map(Object.entries(SHEET_WORDS));

/** The wording of a plan with no `sheet text`: the English, and the decimal point. */
export const PLAIN_SHEET_TEXT: SheetText = {
  word: (key) => ENGLISH.get(key) ?? key,
  has: () => false,
  num: (printed) => printed,
  mm: fmtMm,
  plain: (drawn) => drawn,
};

/** The wording a plan's `sheet text` entries ask for. */
export function sheetText(entries: readonly SheetTextEntry[] | undefined): SheetText {
  if (!entries) return PLAIN_SHEET_TEXT;
  const written = new Map(entries.map((e) => [e.key, e.value]));
  const mark: DecimalMark = written.get(SHEET_DECIMAL_KEY) === "," ? "," : ".";
  const num = (printed: string): string => drawnDecimal(printed, mark);
  return {
    word: (key) => written.get(key) ?? PLAIN_SHEET_TEXT.word(key),
    has: (key) => written.has(key),
    num,
    mm: (n) => num(fmtMm(n)),
    plain: (drawn) => plainDecimal(drawn, mark),
  };
}
