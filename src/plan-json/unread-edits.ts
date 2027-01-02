/**
 * What an edited document says that its way back does not draw (RM9.953).
 *
 * Some rows state a position twice. The clause is the placement: an opening's `relation`, or its `on` measured
 * to a jamb; a fixture's `centered`, `anchor`, `against_wall`, `against_edge` or `facing`; a dimension's
 * `measure`. The numbers beside it are where it came to, for a reader, and the clause is what is written back
 * (a derived number written as `at (x,y)` would be snapped again). An edit to those numbers alone therefore
 * moves nothing. A row marked `instance` is output only, and is not compared.
 *
 * {@link unreadEdits} compares such numbers with the document the way back exports, and names each row where
 * the two differ. It cannot tell an edited number from one left behind when a room or a wall moved, so each
 * warning says what to do in both cases.
 *
 * Invariant: never changes what is emitted. It resolves the emitted source once, and only for a document that
 * holds such a row; that resolution is bounded by the step budget, and its own diagnostics are left to the
 * compile of the source, as for `swingConflicts`. The comparison is linear in the document.
 */

import type { Diagnostic } from "../diagnostics.js";
import { fmt3 } from "../num-format.js";
import { planToJson } from "./to-json.js";
import { printed } from "./from-json.js";
import type { DimJson, FurnitureJson, OpeningJson, PlanBodyJson, PlanJson, PointJson, RoomJson } from "./types.js";
import { ROW_ORDER, type RowKey } from "./place-order.js";

type Row = { id?: string; instance?: string };

/** How many rows one warning spells out before it counts the rest. */
const LISTED = 12;
/** Each number of the document can be rounded to a thousandth by itself, as a polygon's reported extent is. */
const near = (a: number, b: number): boolean => Math.abs(a - b) <= 0.0015;
const isNum = (v: unknown): v is number => typeof v === "number";

/** The clause that places an opening whose `x` and `y` are only reported. */
function openingClause(o: OpeningJson): string | undefined {
  if (o.relation) return "relation";
  return o.on && / to jamb$/.test(o.on.at) ? "on" : undefined;
}

/** The clause that places a fixture, in the order the emitter reads them. */
function pieceClause(f: FurnitureJson): string | undefined {
  if (f.polygon) return undefined;
  if (f.against_edge) return "against_edge";
  if (f.against_wall) return "against_wall";
  if (!f.room) return undefined;
  return f.centered ? "centered" : f.anchor ? "anchor" : undefined;
}

const curved = (r: RoomJson): boolean => !!r.polygon && (r.arcs ?? []).some((a) => a !== null);

/** Whether the row holds a value that its placement only reports. */
const reports: Partial<Record<RowKey, (row: never) => boolean>> = {
  openings: (o: OpeningJson) => openingClause(o) !== undefined && isNum(o.x) && isNum(o.y),
  furniture: (f: FurnitureJson) => (pieceClause(f) ?? f.facing) !== undefined && isNum(f.x) && isNum(f.y),
  dims: (d: DimJson) => d.measure !== undefined,
  rooms: curved,
};

const at = (x: number, y: number): string => `(${fmt3(x)},${fmt3(y)})`;
const named = (path: string, row: Row): string => `${path}${row.id ? ` ("${printed(row.id)}")` : ""}`;

/** A row whose numbers differ, and what they say against what is drawn. */
interface Differs {
  path: string;
  says: string;
}

/** The rows found, by what the warning says of them. */
class Found {
  readonly position: Differs[] = [];
  readonly turn: Differs[] = [];
  readonly box: Differs[] = [];
  readonly measure: Differs[] = [];

  /** The own rows of one frame against the same frame of the way back, row by row. */
  frame(said: PlanBodyJson, drawn: PlanBodyJson, base: string): void {
    const pairs = <K extends RowKey>(key: K, visit: (row: never, back: never, path: string) => void): void => {
      const back = ((drawn[key] ?? []) as Row[]).filter((r) => r.instance === undefined);
      const rows = ((said[key] ?? []) as Row[]).flatMap((row, i) => (row.instance === undefined ? [{ row, i }] : []));
      // The source writes one row each, in this order. A frame that did not resolve so is the compile's to report.
      if (rows.length !== back.length) return;
      rows.forEach(({ row, i }, n) => {
        if (reports[key]?.(row as never)) visit(row as never, back[n] as never, `${base}/${key}/${i}`);
      });
    };
    const moved = (row: { x?: number; y?: number }, back: { x?: number; y?: number }): boolean =>
      !near(row.x!, back.x!) || !near(row.y!, back.y!);
    pairs("openings", (o: OpeningJson, back: OpeningJson, path) => {
      if (moved(o, back))
        this.position.push({
          path,
          says: `${named(path, o)} says ${at(o.x!, o.y!)}, and \`${openingClause(o)}\` puts it at ${at(back.x!, back.y!)}`,
        });
    });
    pairs("furniture", (f: FurnitureJson, back: FurnitureJson, path) => {
      const clause = pieceClause(f);
      if (clause && moved(f, back))
        this.position.push({
          path,
          says: `${named(path, f)} says ${at(f.x!, f.y!)}, and \`${clause}\` puts it at ${at(back.x!, back.y!)}`,
        });
      const by = f.facing !== undefined ? "facing" : clause?.startsWith("against") ? clause : undefined;
      if (by && isNum(f.rotate) && f.rotate !== (back.rotate ?? 0))
        this.turn.push({
          path,
          says: `${named(path, f)} says ${fmt3(f.rotate)}, and \`${by}\` turns it to ${back.rotate ?? 0}`,
        });
    });
    pairs("rooms", (r: RoomJson, back: RoomJson, path) => {
      if ((["x", "y", "width", "height"] as const).some((k) => isNum(r[k]) && !near(r[k], back[k])))
        this.box.push({
          path,
          says: `${named(path, r)} spans ${at(back.x, back.y)}->${at(back.x + back.width, back.y + back.height)}`,
        });
    });
    pairs("dims", (d: DimJson, back: DimJson, path) => {
      const ends = (p: { from: PointJson; to: PointJson }): string =>
        `${at(p.from.x, p.from.y)}->${at(p.to.x, p.to.y)}`;
      if (moved(d.from, back.from) || moved(d.to, back.to))
        this.measure.push({ path, says: `${path} says ${ends(d)}, and its \`measure\` comes to ${ends(back)}` });
    });
  }
}

const bodiesOf = (c: { body: PlanBodyJson; variants?: PlanBodyJson[] }): PlanBodyJson[] => [
  c.body,
  ...(c.variants ?? []),
];

/** One warning for each way the document states what its way back does not read. `source` is what it was emitted as. */
export function unreadEdits(model: PlanJson, source: string): Diagnostic[] {
  const frames: PlanBodyJson[] = [model, ...(model.components ?? []).flatMap(bodiesOf)];
  const own = frames.some((f) =>
    ROW_ORDER.some((key) =>
      ((f[key] ?? []) as Row[]).some((r) => r.instance === undefined && reports[key]?.(r as never)),
    ),
  );
  if (!own) return [];
  const { json } = planToJson(source);
  if (!json) return [];
  const found = new Found();
  found.frame(model, json, "");
  // A body is read where its first instance resolved it: the way back may number the bodies otherwise.
  const backOf = new Map((json.instances ?? []).map((p) => [p.name, p]));
  const backBody = new Map((json.components ?? []).map((c) => [c.name, bodiesOf(c)]));
  const firstOf = new Map<string, PlanBodyJson | undefined>();
  for (const p of model.instances ?? []) {
    const key = `${p.variant ?? 0} ${p.component}`;
    if (!firstOf.has(key)) firstOf.set(key, backBody.get(p.component)?.[backOf.get(p.name)?.variant ?? 0]);
  }
  (model.components ?? []).forEach((c, i) => {
    bodiesOf(c).forEach((body, n) => {
      const back = firstOf.get(`${n} ${c.name}`);
      if (back) found.frame(body, back, n === 0 ? `/components/${i}/body` : `/components/${i}/variants/${n - 1}`);
    });
  });

  const out: Diagnostic[] = [];
  // The form of every `W_JSON_IGNORED_FIELD`: the first row's path, what is ignored and why, the way out.
  const say = (rows: readonly Differs[], field: string, why: string, todo: string): void => {
    if (rows.length === 0) return;
    const more = rows.length > LISTED ? `; and ${rows.length - LISTED} more` : "";
    const list = rows.slice(0, LISTED).map((r) => r.says);
    out.push({
      severity: "warning",
      code: "W_JSON_IGNORED_FIELD",
      message: `plan JSON ${rows[0]!.path}/${field}: ${why}: ${list.join("; ")}${more}. ${todo}`,
    });
  };
  say(
    found.position,
    "x",
    "`x` and `y` ignored because the placement clause beside them sets another point",
    "To move the element, edit the clause (`relation.at` or `on.at` of an opening; `offset`, `inset` or `anchor` of a fixture), or remove the clause to place it at `x`, `y`. If something else was edited, such as a width or a room, give `x` and `y` the point named here.",
  );
  say(
    found.turn,
    "rotate",
    "`rotate` ignored because a wall, an edge or `facing` sets another turn",
    "Remove that clause and place the piece by `x` and `y` to turn it, or give `rotate` the turn named here.",
  );
  say(
    found.box,
    "x",
    "`x`, `y`, `width` and `height` ignored because `polygon` sets another extent",
    "Edit `polygon` and `arcs`, then make the four numbers agree, or remove them.",
  );
  say(
    found.measure,
    "from",
    "`from` and `to` ignored because `measure` comes to other points",
    "Edit `measure.from` and `measure.to`, then make the row agree, or remove `measure` to draw `from` and `to` as they are.",
  );
  return out;
}
