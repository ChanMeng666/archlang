/**
 * The replay's metrics strip (card G4): a line of plain facts under the picture, each shown when
 * the replay reaches the stage that draws it. Browser-safe and free of the core: the facts come in
 * as numbers (`facts.ts` reads them from the core's `describe()` and `lint()` for the same
 * source) and the strip is a pure function of `t` (`stripAt`), like every frame.
 *
 * The strip is a DOM layer over the canvas, never part of it: the canvas's pixels (and so the
 * key-frame hashes, `__frameHash`) are the same with and without it. Text depends on installed
 * fonts, which is why the hashed frames have none (`e2e/fixtures/README.md`).
 *
 * Wording is plain counts and areas, each area saying which convention it uses. It claims nothing
 * about the plan being good, compliant or checked: a warnings count is a count of what `lint()`
 * reported, nothing more.
 */
import { type ReplayEvent, PHASE } from "./timeline.js";

/**
 * The kinds of "other space", in the order the strip names them: what a reader does not call a
 * room. `hall` stands for the core's `hall` and `circulation` both.
 */
export const OTHER_SPACE_KINDS = ["hall", "entry", "storage", "utility", "garage"] as const;
export type OtherSpaceKind = (typeof OTHER_SPACE_KINDS)[number];

/** The `room` elements all of whose uses are {@link OTHER_SPACE_KINDS}. */
export interface OtherSpaces {
  count: number;
  /** How many of them have each kind; a space with two kinds counts under both, a kind none has is absent. */
  kinds: Partial<Record<OtherSpaceKind, number>>;
}

/** What the strip says. Areas are m²; `areaNet` is absent where the core cannot give it. */
export interface ReplayFacts {
  /** The storeys the combined view shows; absent in a single-storey view (nothing to count). */
  storeys?: number;
  /** Every `room` element, the other spaces included. */
  rooms: number;
  /** Those of `rooms` that are halls, storage and the like; absent when there are none. */
  otherSpaces?: OtherSpaces;
  doors: number;
  windows: number;
  /** Floor area measured to the wall centre lines (the core's `floor_area_m2`). */
  areaCentre: number;
  /** Floor area net of the wall solids (the core's `net_floor_area_m2`). */
  areaNet?: number;
  /** The number of warnings `lint()` reports for the plan. */
  warnings: number;
}

export interface StripItem {
  id: "storeys" | "rooms" | "other-spaces" | "area-net" | "area-centre" | "doors" | "windows" | "warnings";
  text: string;
}

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
/** One and several of each kind, as the strip's brackets say them. */
const KIND_WORDS: Record<OtherSpaceKind, readonly [string, string]> = {
  hall: ["hall", "halls"],
  entry: ["entry", "entries"],
  storage: ["storage", "storage"],
  utility: ["utility", "utility"],
  garage: ["garage", "garages"],
};
/** "15 other spaces (halls, storage, utility)"; without "other" where the plan has no room beside them. */
function spacesText(o: OtherSpaces, beside: boolean): string {
  const words = OTHER_SPACE_KINDS.flatMap((k) => {
    const n = o.kinds[k] ?? 0;
    return n > 0 ? [KIND_WORDS[k][n === 1 ? 0 : 1]] : [];
  });
  const other = beside ? "other " : "";
  return `${count(o.count, `${other}space`, `${other}spaces`)} (${words.join(", ")})`;
}
/** At most two decimals, none when whole: 56 → "56", 45.05 → "45.05". */
const m2 = (a: number): string => `${Number(a.toFixed(2))} m²`;

/** When a stage first shows (its earliest visible node), else `fallback`. */
function reveal(events: readonly ReplayEvent[], stage: ReplayEvent["stage"], fallback: number): number {
  let t: number | undefined;
  for (const e of events) if (e.stage === stage && !e.hidden && (t === undefined || e.appear < t)) t = e.appear;
  return t ?? fallback;
}

/**
 * The items showing at replay time `t`, in a fixed order: storeys (from the start), rooms, other
 * spaces and areas (when the first floor appears; the areas say "all spaces" where other spaces
 * show), doors and windows (when the first opening appears), warnings (when the core's drawing is
 * fully over the plan). A pure function of `facts`, the event table and `t`.
 */
export function stripAt(facts: ReplayFacts, events: readonly ReplayEvent[], t: number): StripItem[] {
  const rooms = reveal(events, "rooms", PHASE.drawn);
  const openings = reveal(events, "openings", PHASE.drawn);
  const out: StripItem[] = [];
  const add = (at: number, item: StripItem): void => {
    if (t >= at) out.push(item);
  };
  if (facts.storeys !== undefined)
    add(reveal(events, "brief", 0), { id: "storeys", text: count(facts.storeys, "storey", "storeys") });
  const other = facts.otherSpaces;
  const plain = facts.rooms - (other?.count ?? 0);
  if (!other || plain > 0) add(rooms, { id: "rooms", text: count(plain, "room", "rooms") });
  if (other) add(rooms, { id: "other-spaces", text: spacesText(other, plain > 0) });
  const all = other ? ", all spaces" : "";
  if (facts.areaNet !== undefined) add(rooms, { id: "area-net", text: `floor area ${m2(facts.areaNet)} (net${all})` });
  add(rooms, { id: "area-centre", text: `floor area ${m2(facts.areaCentre)} (to wall centre lines${all})` });
  add(openings, { id: "doors", text: count(facts.doors, "door", "doors") });
  add(openings, { id: "windows", text: count(facts.windows, "window", "windows") });
  add(PHASE.svgIn, {
    id: "warnings",
    text: facts.warnings === 0 ? "no warnings" : count(facts.warnings, "warning", "warnings"),
  });
  return out;
}
