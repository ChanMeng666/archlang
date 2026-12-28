/**
 * What a storey's `zone … fill "#rrggbb"` paints (RM9.80b): the colour each zone path gives the `outdoor`
 * surfaces written in it, and the legend rows of the zones that colour at least one.
 *
 * A surface belongs to the innermost zone the AUTHOR wrote, as in the OUTDOOR SCHEDULE (`groupingZone`,
 * `src/sheet-tables.ts`): a `place`d instance is walked through, and a written zone with no `fill` stops the
 * search, so its parent's colour never reaches a surface it holds. Derived once per storey by the resolver,
 * before the sheet is fitted, and carried on the IR ({@link ResolvedPlan._zoneFills}): the paint, the
 * legend, the sheet fit and the drawing budget all read this one answer. A storey whose zones write no
 * `fill` has none.
 *
 * Every zone, element, path and name character this reads, and every entry and row it makes, is charged to
 * the step meter first (`chargeSteps`, `src/expr.ts`).
 */
import { writtenLabel } from "./element-name.js";
import { chargeSteps } from "./expr.js";
import type { RZone } from "./ir/types.js";
import { charsIn, cutAt, LEGEND_NAME } from "./sheet-tables.js";
import { fitEnd } from "./text-metrics.js";

/** A legend row's facts: one zone whose colour is on the drawing. */
export interface ZoneFillRow {
  /** The zone's dotted path: its identity, whatever its label or colour. */
  path: string;
  /** The name as drawn: the first declaration's label, else the path, cut to the legend's column. */
  name: string;
  /** The colour, `#rrggbb` in lowercase. */
  fill: string;
}

export interface ZoneFills {
  /** By the zone path a surface carries (`_zone`), an instance's own included. */
  tints: ReadonlyMap<string, string>;
  /** In first zone declaration order. */
  rows: readonly ZoneFillRow[];
}

/** Characters a legend name keeps, and the most of a longer one that is read to cut it. */
const NAME_CELLS = charsIn(LEGEND_NAME);
const NAME_POINTS = 64;

/**
 * `name` as `clip` (`src/sheet-tables.ts`) cuts it to the legend's name column, reading at most
 * {@link NAME_POINTS} characters of it: a name that goes on past them is cut even where what was read fits
 * (a run of marks that take no width).
 */
export function legendZoneName(name: string): string {
  let end = 0;
  for (let n = 0; n < NAME_POINTS && end < name.length; n++) end += name.codePointAt(end)! > 0xffff ? 2 : 1;
  chargeSteps(end);
  const read = name.slice(0, end);
  if (end === name.length && fitEnd(read, 0, NAME_CELLS) >= read.length) return read;
  return `${read.slice(0, cutAt(read, fitEnd(read, 0, NAME_CELLS - 3)))}...`;
}

/**
 * Derive {@link ZoneFills}: two passes over the zones and one over the elements, never zones × surfaces.
 * Every visit, every path read or cut, and every index entry or row is charged to the step meter before it is made.
 */
export function zoneFills(zones: readonly RZone[], elements: readonly { kind: string; _zone?: string }[]): ZoneFills {
  // The innermost written zone at each path. A zone's parent is always declared before it.
  const owners = new Map<string, RZone>();
  for (const z of zones) {
    chargeSteps(2);
    let owner: RZone | undefined = z;
    if (z.instance === true) {
      chargeSteps(z.path.length);
      const cut = z.path.lastIndexOf(".");
      owner = cut < 0 ? undefined : owners.get(z.path.slice(0, cut));
    }
    if (owner) owners.set(z.path, owner);
  }
  const tints = new Map<string, string>();
  const used = new Set<RZone>();
  for (const e of elements) {
    chargeSteps(1);
    if (e.kind !== "outdoor" || e._zone === undefined) continue;
    chargeSteps(e._zone.length);
    const owner = owners.get(e._zone);
    if (owner?.fill === undefined || tints.has(e._zone)) continue;
    chargeSteps(2);
    tints.set(e._zone, owner.fill);
    used.add(owner);
  }
  const rows: ZoneFillRow[] = [];
  for (const z of zones) {
    chargeSteps(1);
    if (!used.has(z)) continue;
    chargeSteps(1);
    rows.push({ path: z.path, name: legendZoneName(writtenLabel(z) ?? z.path), fill: z.fill! });
  }
  return { tints, rows };
}
