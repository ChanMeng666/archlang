/**
 * What an edited document says that its way back does not draw (RM9.953).
 *
 * Some rows state a position twice. The clause is the placement: an opening's `relation`, or its `on` measured
 * to a jamb; a fixture's `centered`, `anchor`, `against_wall`, `against_edge` or `facing`; a dimension's
 * `measure`. The numbers beside it are where it came to, for a reader, and the clause is what is written back
 * (a derived number written as `at (x,y)` would be snapped again). An edit to those numbers alone therefore
 * moves nothing, and so does an edit to a row marked `instance`, which its component draws again.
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
import { num } from "./source-tokens.js";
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

/** Do the values the document gives a marked row stand in the row its component draws? Only what the document
 *  gives is read; what neither says, or one says as its default, agrees. */
function agrees(said: unknown, drawn: unknown): boolean {
  if (isNum(said) && isNum(drawn)) return near(said, drawn);
  if (typeof said !== "object" || said === null || typeof drawn !== "object" || drawn === null)
    return said === drawn || (!said && !drawn);
  if (Array.isArray(said) !== Array.isArray(drawn)) return false;
  if (Array.isArray(said) && said.length !== (drawn as unknown[]).length) return false;
  return Object.entries(said).every(([k, v]) => agrees(v, (drawn as Record<string, unknown>)[k]));
}

const at = (x: number, y: number): string => `(${num(x)},${num(y)})`;
const named = (path: string, row: Row): string => `${path}${row.id ? ` ("${printed(row.id)}")` : ""}`;

/** The rows found, by what the warning says of them. */
class Found {
  readonly position: string[] = [];
  readonly turn: string[] = [];
  readonly box: string[] = [];
  readonly measure: string[] = [];
  readonly instance: string[] = [];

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
    const moved = (row: Row & { x?: number; y?: number }, back: { x?: number; y?: number }): boolean =>
      !near(row.x!, back.x!) || !near(row.y!, back.y!);
    pairs("openings", (o: OpeningJson, back: OpeningJson, path) => {
      if (moved(o, back))
        this.position.push(
          `${named(path, o)} says ${at(o.x!, o.y!)}, and \`${openingClause(o)}\` puts it at ${at(back.x!, back.y!)}`,
        );
    });
    pairs("furniture", (f: FurnitureJson, back: FurnitureJson, path) => {
      const clause = pieceClause(f);
      if (clause && moved(f, back))
        this.position.push(
          `${named(path, f)} says ${at(f.x!, f.y!)}, and \`${clause}\` puts it at ${at(back.x!, back.y!)}`,
        );
      const by = f.facing !== undefined ? "facing" : clause?.startsWith("against") ? clause : undefined;
      if (by && isNum(f.rotate) && f.rotate !== (back.rotate ?? 0))
        this.turn.push(`${named(path, f)} says ${num(f.rotate)}, and \`${by}\` turns it to ${back.rotate ?? 0}`);
    });
    pairs("rooms", (r: RoomJson, back: RoomJson, path) => {
      if ((["x", "y", "width", "height"] as const).some((k) => isNum(r[k]) && !near(r[k], back[k])))
        this.box.push(named(path, r));
    });
    pairs("dims", (d: DimJson, back: DimJson, path) => {
      const ends = (p: { from: PointJson; to: PointJson }): string => `${at(p.from.x, p.from.y)}->${at(p.to.x, p.to.y)}`;
      if (!agrees(d.from, back.from) || !agrees(d.to, back.to))
        this.measure.push(`${path} says ${ends(d)}, and its \`measure\` comes to ${ends(back)}`);
    });
  }

  /** The rows marked `instance`, by the id their component gives them; a dimension has none, so by its turn. */
  marked(said: PlanJson, drawn: PlanJson): void {
    for (const key of ROW_ORDER) {
      const turns = (): ((row: Row) => string) => {
        const n = new Map<string, number>();
        return (row) => {
          if (key !== "dims") return row.id ?? "";
          const k = (n.get(row.instance!) ?? 0) + 1;
          n.set(row.instance!, k);
          return `${row.instance} ${k}`;
        };
      };
      const nameBack = turns();
      const back = new Map<string, Row>();
      for (const row of (drawn[key] ?? []) as Row[]) if (row.instance !== undefined) back.set(nameBack(row), row);
      const name = turns();
      ((said[key] ?? []) as Row[]).forEach((row, i) => {
        if (row.instance === undefined) return;
        const other = back.get(name(row));
        if (!other || !agrees(row, other)) this.instance.push(named(`/${key}/${i}`, row));
      });
    }
  }
}

const bodiesOf = (c: { body: PlanBodyJson; variants?: PlanBodyJson[] }): PlanBodyJson[] => [c.body, ...(c.variants ?? [])];

/** One warning for each way the document states what its way back does not read. `source` is what it was emitted as. */
export function unreadEdits(model: PlanJson, source: string): Diagnostic[] {
  const frames: PlanBodyJson[] = [model, ...(model.components ?? []).flatMap(bodiesOf)];
  const own = frames.some((f) =>
    ROW_ORDER.some((key) =>
      ((f[key] ?? []) as Row[]).some((r) => r.instance === undefined && reports[key]?.(r as never)),
    ),
  );
  const marks = ROW_ORDER.some((key) => ((model[key] ?? []) as Row[]).some((r) => r.instance !== undefined));
  if (!own && !marks) return [];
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
  // A way back that carries no instance is flattened, and has other rows.
  if (json.instances) found.marked(model, json);

  const out: Diagnostic[] = [];
  const say = (rows: readonly string[], what: string, todo: string): void => {
    if (rows.length === 0) return;
    const rest = rows.length > LISTED ? `; and ${rows.length - LISTED} more` : "";
    out.push({
      severity: "warning",
      code: "W_JSON_IGNORED_FIELD",
      message: `plan JSON: ${what}: ${rows.slice(0, LISTED).join("; ")}${rest}. ${todo}`,
    });
  };
  say(
    found.position,
    "`x` and `y` are not read beside a placement clause, and differ from where the clause puts the element",
    "To move it, edit the clause (`relation.at` or `on.at` of an opening; `offset`, `inset` or `anchor` of a fixture), or remove the clause to place it at `x`, `y`. If it moved because something else was edited, give `x` and `y` the point named here, or remove both.",
  );
  say(
    found.turn,
    "`rotate` does not turn a piece that a wall, an edge or `facing` turns, and differs from that turn",
    "Place the piece by `x` and `y` without that clause to turn it, or give `rotate` the turn named here.",
  );
  say(
    found.box,
    "`x`, `y`, `width` and `height` are not read beside a `polygon`, and differ from its extent",
    "Edit `polygon` and `arcs`, then make the four numbers agree, or remove them.",
  );
  say(
    found.measure,
    "`from` and `to` are not read beside a `measure`, and differ from what it comes to",
    "Edit `measure.from` and `measure.to`, then make the row agree, or remove `measure` to draw `from` and `to` as they are.",
  );
  say(
    found.instance,
    "a row marked `instance` is not read, and differs from what its component draws",
    "Edit the component's `body` in `components`, or the instance in `instances`. If you did, remove these rows: they are drawn again.",
  );
  return out;
}
