/**
 * The figures a lint warning's sentence states, as data (card AF125): what was measured, the limit,
 * by how much it misses, and which elements it is about. Kept BESIDE the diagnostic in a `WeakMap`,
 * never on it, as the ruleset reference (`rule-ref.ts`) and the overprint (`overprint-ref.ts`) are:
 * `lint()` returns the same objects and `JSON.stringify(lint(src))` is unchanged.
 *
 * A rule passes the very strings its sentence prints ({@link citeValues}), and the field is that
 * string read as a number. So a field cannot say one figure and the sentence another, and a figure
 * the sentence does not state has no field.
 *
 * `lint()` carries an entry across its own copies ({@link carryValues}). Any other copy of a
 * diagnostic has none: read it where `lint()` ran. Pure.
 */

import type { DiagnosticObjectJson, DiagnosticReadingJson, DiagnosticValuesJson } from "../diagnostic-json.js";
import type { Diagnostic } from "../diagnostics.js";
import type { DeclaredObstacle } from "../furniture-relation.js";
import type { WallSegment } from "../geometry.js";

/** An element with an id, and whether its author wrote it. */
interface Named {
  kind: string;
  id: string;
  _idAuthored?: boolean;
  /** A column's own mark (`RColumn._idWritten`). */
  _idWritten?: true;
  /** An opening an `open between` clause draws keeps the mark on the clause. */
  _derived?: object | undefined;
  /** A stool an island's `seating` places: the island it belongs to, whose id it has. */
  _seat?: { of: Named };
}

/** What a field names: an element, the wall or room a rule holds only the id of with the list it is in, a door's
 *  swing, or an `open between` boundary, which has no id and along which nothing is built. */
export type Cited =
  Named | { kind: "wall" | "room"; id: string; among: readonly Named[] } | { swingOf: Named } | typeof OPEN_BOUNDARY;

/** An `open between` boundary. */
export const OPEN_BOUNDARY = { boundary: true } as const;

/** One measurement, each figure as the sentence prints it. */
export interface Reading {
  measured?: string | undefined;
  limit?: string | undefined;
  residual?: string | undefined;
  overlap?: string | undefined;
  /** The side the sentence measures. */
  side?: DiagnosticReadingJson["side"] | undefined;
  other?: Cited | undefined;
}

interface Entry extends Reading {
  subject: Cited;
  /** Every measurement the sentence lists, when it lists several. */
  readings?: readonly Reading[];
}

/** The most entries `readings` lists. The rest are counted in `readings_omitted`. */
export const MAX_READINGS = 16;
/** A longer id is left out: cut, it would name nothing. */
export const MAX_VALUE_ID = 256;

const VALUES = new WeakMap<Diagnostic, DiagnosticValuesJson>();

/** The ids each list's authors wrote, read once per list. */
const authoredIn = new WeakMap<readonly Named[], ReadonlySet<string>>();

function isAuthored(c: Extract<Cited, { kind: string }>): boolean {
  if (!("among" in c)) {
    const clause = c._derived as { idAuthored?: boolean } | undefined;
    return c._idAuthored === true || c._idWritten === true || clause?.idAuthored === true;
  }
  let known = authoredIn.get(c.among);
  if (!known) {
    known = new Set(c.among.filter((x) => x._idAuthored === true).map((x) => x.id));
    authoredIn.set(c.among, known);
  }
  return known.has(c.id);
}

/** An element by its kind and id. */
const elementJson = (c: Extract<Cited, { kind: string }>): DiagnosticObjectJson => ({
  kind: c.kind,
  ...(c.id.length > MAX_VALUE_ID ? { id_omitted: true } : { id: c.id }),
  authored: isAuthored(c),
});

function objectJson(c: Cited): DiagnosticObjectJson {
  if ("boundary" in c) return { kind: "open-boundary", authored: false };
  if ("swingOf" in c) return { ...elementJson(c.swingOf), part: "swing" };
  const island = "_seat" in c ? c._seat?.of : undefined;
  return island ? { ...elementJson(island), part: "stool" } : elementJson(c);
}

const readingJson = ({ measured, limit, residual, overlap, side, other }: Reading): DiagnosticReadingJson => ({
  ...(measured === undefined ? {} : { measured_mm: Number(measured) }),
  ...(limit === undefined ? {} : { limit_mm: Number(limit) }),
  ...(residual === undefined ? {} : { residual_mm: Number(residual) }),
  ...(overlap === undefined ? {} : { overlap_mm: Number(overlap) }),
  ...(side ? { side } : {}),
  ...(other ? { other: objectJson(other) } : {}),
});

/** Record what `d`'s sentence states; returns `d`, unchanged. */
export function citeValues<D extends Diagnostic>(d: D, entry: Entry): D {
  const all = entry.readings;
  VALUES.set(d, {
    subject: objectJson(entry.subject),
    ...readingJson(entry),
    ...(all ? { readings: all.slice(0, MAX_READINGS).map(readingJson) } : {}),
    ...(all && all.length > MAX_READINGS ? { readings_omitted: all.length - MAX_READINGS } : {}),
  });
  return d;
}

/** `to`, a copy of `from`, carrying `from`'s figures. Returns `to`. */
export function carryValues<D extends Diagnostic>(from: Diagnostic, to: D): D {
  const v = VALUES.get(from);
  if (v) VALUES.set(to, v);
  return to;
}

/**
 * The figures and elements a lint warning's sentence states (card AF125), for
 * `diagnosticToJson(source, d, { values: diagnosticValues })`. The catalogue says which fields a code
 * has (`ERROR_CATALOG[code].values`). `undefined` for a code that declares none, and for a copy, clone
 * or posted diagnostic: read it on the diagnostics `lint()` returned, where it ran.
 */
export function diagnosticValues(d: Diagnostic): DiagnosticValuesJson | undefined {
  return VALUES.get(d);
}

/** The wall a segment belongs to. */
export const wallOf = (walls: readonly Named[], seg: WallSegment): Cited => ({
  kind: "wall",
  id: seg.wallId,
  among: walls,
});

/** What stands in a zone or beside a piece. */
export function obstacleCited(walls: readonly Named[], o: DeclaredObstacle): Cited {
  if (o.kind === "wall") return wallOf(walls, o.seg);
  return o.kind === "furniture" ? o.piece : o.kind === "column" ? o.column : { swingOf: o.door };
}
