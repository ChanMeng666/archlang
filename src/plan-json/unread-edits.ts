/**
 * What an edited document says that its way back does not draw (RM9.953).
 *
 * Some rows state a position twice. The clause is the placement: an opening's `relation` or its `on`; a fixture's `centered`, `anchor`, `against_wall`, `against_edge` or `facing`; a dimension's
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
import type {
  DimJson,
  FurnitureJson,
  OpeningJson,
  PlanBodyJson,
  PlanJson,
  PointJson,
  RoomJson,
  WallJson,
} from "./types.js";
import { ROW_ORDER, type RowKey } from "./place-order.js";

type Row = { id?: string; instance?: string };

/** How many rows one warning spells out before it counts the rest. */
const LISTED = 12;
/** Each number of the document can be rounded to a thousandth by itself, as a polygon's reported extent is. */
const near = (a: number, b: number): boolean => Math.abs(a - b) <= 0.0015;
const isNum = (v: unknown): v is number => typeof v === "number";
const isTurn = (v: unknown): boolean => v === 0 || v === 90 || v === 180 || v === 270;

/** The clause that places an opening whose `x` and `y` are only reported. */
function openingClause(o: OpeningJson): string | undefined {
  if (o.relation) return "relation";
  return o.on ? "on" : undefined;
}

/** The clause that places a fixture, in the order the emitter reads them. */
function pieceClause(f: FurnitureJson): string | undefined {
  // `back` is compared by itself: it gives the whole outline.
  if (f.back) return undefined;
  if (f.polygon) return undefined;
  if (f.against_edge) return "against_edge";
  if (f.against_wall) return "against_wall";
  if (!f.room) return undefined;
  return f.centered ? "centered" : f.anchor ? "anchor" : undefined;
}

/** Where to edit each placement to move what it places. */
const EDIT: Readonly<Record<string, string>> = {
  relation: "`relation.at`",
  on: "`on.at`",
  centered: "`centered` (it has no offset)",
  anchor: "`anchor` or `inset`",
  against_wall: "`segment`, `side` or `offset` beside `against_wall`",
  segment_select: "`segment_select`, `side` or `offset` beside `against_wall`",
  against_edge: "`offset` beside `against_edge`",
};

/** A wall segment chosen by `segment_select`, whose index in `segment` is then only reported. */
const selected = (f: FurnitureJson): boolean =>
  pieceClause(f) === "against_wall" && f.segment_select !== undefined && isNum(f.segment);

const curved = (r: RoomJson): boolean => !!r.polygon && (r.arcs ?? []).some((a) => a !== null);

/** A height the row reports and `defaults` names as not written: the way back leaves it the default. */
const defaultHead = (o: OpeningJson): boolean => isNum(o.head) && !!o.defaults?.includes("head");
const defaultHeight = (w: WallJson): boolean => isNum(w.height) && !!w.defaults?.includes("height");
const placed = (o: OpeningJson): boolean => openingClause(o) !== undefined && isNum(o.x) && isNum(o.y);

/** Whether the row holds a value that its placement, or its `defaults`, only reports. */
const reports: Partial<Record<RowKey, (row: never) => boolean>> = {
  openings: (o: OpeningJson) => placed(o) || defaultHead(o),
  walls: defaultHeight,
  furniture: (f: FurnitureJson) =>
    f.back !== undefined || ((pieceClause(f) ?? f.facing) !== undefined && isNum(f.x) && isNum(f.y)) || selected(f),
  dims: (d: DimJson) => d.measure !== undefined || d.diameter !== undefined,
  rooms: (r: RoomJson) => curved(r) || r.circle !== undefined,
};

const at = (x: number, y: number): string => `(${fmt3(x)},${fmt3(y)})`;
const box = (r: RoomJson): string =>
  `\`x\` ${fmt3(r.x)}, \`y\` ${fmt3(r.y)}, \`width\` ${fmt3(r.width)}, \`height\` ${fmt3(r.height)}`;
const named = (path: string, row: Row): string => `${path}${row.id ? ` ("${printed(row.id)}")` : ""}`;

/** A row whose numbers differ, and what they say against what is drawn. */
interface Differs {
  path: string;
  says: string;
  /** What keeps the row as it is drawn: the values to give it. */
  keeps: string;
  /** The clause that places it. */
  clause?: string;
}

/** The rows found, by what the warning says of them. */
class Found {
  readonly position: Differs[] = [];
  readonly turn: Differs[] = [];
  readonly segment: Differs[] = [];
  readonly box: Differs[] = [];
  readonly measure: Differs[] = [];
  readonly back: Differs[] = [];
  readonly unwritten: Differs[] = [];
  readonly round: Differs[] = [];
  readonly across: Differs[] = [];

  /**
   * A height `defaults` names, against what the way back came to (absent where it reports none): the
   * default, since the field was not written. A `storey_height` that was written all the same, because
   * the document writes no other height, comes back as the number said and is not reported.
   */
  height(path: string, row: { id?: string }, field: string, said: number, back: number | undefined): void {
    if (back === undefined || near(said, back)) return;
    this.unwritten.push({
      path: `${path}/${field}`,
      says: `${named(`${path}/${field}`, row)} says ${fmt3(said)}, and the default is ${fmt3(back)}`,
      keeps: fmt3(back),
    });
  }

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
    pairs("walls", (w: WallJson, back: WallJson, path) => this.height(path, w, "height", w.height!, back.height));
    pairs("openings", (o: OpeningJson, back: OpeningJson, path) => {
      if (defaultHead(o)) this.height(path, o, "head", o.head!, back.head);
      if (placed(o) && moved(o, back))
        this.position.push({
          path,
          says: `${named(path, o)} says ${at(o.x!, o.y!)}, and \`${openingClause(o)}\` puts it at ${at(back.x!, back.y!)}`,
          keeps: at(back.x!, back.y!),
          clause: openingClause(o),
        });
    });
    pairs("furniture", (f: FurnitureJson, back: FurnitureJson, path) => {
      if (f.back) {
        const ring = (r: FurnitureJson): string => (r.polygon ?? []).map((p) => at(p.x, p.y)).join(" ");
        const [said, drawn] = [f.polygon ?? [], back.polygon ?? []];
        const off: string[] = [];
        if (f.polygon && (said.length !== drawn.length || said.some((p, i) => moved(p, drawn[i]!))))
          off.push("polygon");
        for (const k of ["x", "y", "width", "height"] as const) if (isNum(f[k]) && !near(f[k], back[k]!)) off.push(k);
        if (isNum(f.rotate) && f.rotate !== (back.rotate ?? 0)) off.push("rotate");
        if (off.length === 0) return;
        const box = `\`x\` ${fmt3(back.x!)}, \`y\` ${fmt3(back.y!)}, \`width\` ${fmt3(back.width!)}, \`height\` ${fmt3(back.height!)}`;
        const turn = f.rotate !== undefined || back.rotate ? `, \`rotate\` ${back.rotate ?? 0}` : "";
        const keeps = off.includes("polygon")
          ? drawn.length
            ? `\`polygon\` ${ring(back)}`
            : "no `polygon`"
          : `${box}${turn}`;
        this.back.push({ path, says: `${named(path, f)} comes to ${keeps}`, keeps });
        return;
      }
      const clause = pieceClause(f);
      if (selected(f) && f.segment !== back.segment)
        this.segment.push({
          path,
          says: `${named(path, f)} says ${fmt3(f.segment!)}, and \`segment_select\` chooses ${back.segment}`,
          keeps: String(back.segment),
        });
      if (clause && isNum(f.x) && isNum(f.y) && moved(f, back))
        this.position.push({
          path,
          says: `${named(path, f)} says ${at(f.x!, f.y!)}, and \`${clause}\` puts it at ${at(back.x!, back.y!)}`,
          keeps: at(back.x!, back.y!),
          clause: selected(f) ? "segment_select" : clause,
        });
      const by = f.facing !== undefined ? "facing" : clause?.startsWith("against") ? clause : undefined;
      // A turn the validator has already called ignored is not named twice (`from-json.ts` has the same conditions).
      const read = isTurn(f.rotate) && isNum(f.width) && isNum(f.height);
      if (by && read && f.rotate !== (back.rotate ?? 0)) {
        // At a wall or an edge `rotate` also says which of `width` and `height` runs along it.
        const sized = near(f.width!, back.width!) && near(f.height!, back.height!);
        const keeps = `\`rotate\` ${back.rotate ?? 0}${sized ? "" : `, \`width\` ${fmt3(back.width!)}, \`height\` ${fmt3(back.height!)}`}`;
        this.turn.push({
          path,
          says: `${named(path, f)} says ${f.rotate}, and \`${by}\` gives ${keeps}${sized ? "" : " (there `rotate` also tells which of the two runs along it)"}`,
          keeps,
          clause: by,
        });
      }
    });
    pairs("rooms", (r: RoomJson, back: RoomJson, path) => {
      const boxed = (["x", "y", "width", "height"] as const).some((k) => isNum(r[k]) && !near(r[k], back[k]));
      if (r.circle) {
        // The 48 vertices beside a `circle` are its own, in order: a ring of another length, or with a
        // vertex elsewhere, says another room.
        const ring = r.polygon;
        const drawn = back.polygon ?? [];
        const bent =
          ring !== undefined &&
          (ring.length !== drawn.length || ring.some((p, i) => !near(p.x, drawn[i]!.x) || !near(p.y, drawn[i]!.y)));
        if (boxed || bent)
          this.round.push({
            path,
            says: `${named(path, r)} is the circle at ${at(r.circle.x, r.circle.y)} of radius ${fmt3(r.circle.radius)}, which comes to ${box(back)}`,
            keeps: box(back),
          });
        return;
      }
      if (boxed)
        this.box.push({
          path,
          says: `${named(path, r)} comes to ${box(back)}`,
          keeps: box(back),
        });
    });
    pairs("dims", (d: DimJson, back: DimJson, path) => {
      const ends = (p: { from: PointJson; to: PointJson }): string =>
        `${at(p.from.x, p.from.y)}->${at(p.to.x, p.to.y)}`;
      if (d.diameter !== undefined && back.diameter === d.diameter) {
        // `dim diameter <room>` writes none of them back: each is compared with what the room gives.
        const offset = isNum(d.offset) && !near(d.offset, back.offset ?? 0);
        if (
          moved(d.from, back.from) ||
          moved(d.to, back.to) ||
          offset ||
          (d.text !== undefined && d.text !== back.text)
        )
          this.across.push({
            path,
            says: `${path} says ${ends(d)}${isNum(d.offset) ? ` offset ${fmt3(d.offset)}` : ""}${d.text === undefined ? "" : ` "${d.text}"`}, and the diameter of \`${d.diameter}\` comes to ${ends(back)} offset ${fmt3(back.offset ?? 0)} "${back.text ?? ""}"`,
            keeps: `${ends(back)}, offset ${fmt3(back.offset ?? 0)}`,
          });
        return;
      }
      if (d.measure === undefined) return;
      if (moved(d.from, back.from) || moved(d.to, back.to))
        this.measure.push({
          path,
          says: `${path} says ${ends(d)}, and its \`measure\` comes to ${ends(back)}`,
          keeps: ends(back),
        });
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
  const storey = isNum(model.storey_height) && !!model.defaults?.includes("storey_height");
  if (!own && !storey) return [];
  const { json } = planToJson(source);
  if (!json) return [];
  const found = new Found();
  found.frame(model, json, "");
  if (storey) found.height("", {}, "storey_height", model.storey_height!, json.storey_height);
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
  // One warning for each cause, however many rows it has. It names both ways out: for an edit to the numbers
  // themselves, and for numbers left behind by an edit to something else (a width, a wall, a room).
  const say = (
    rows: readonly Differs[],
    field: string,
    why: string,
    edited: string,
    left?: string,
    other = "a width, a wall or a room",
  ): void => {
    if (rows.length === 0) return;
    const [first] = rows as [Differs];
    const more = rows.length > LISTED ? `; and ${rows.length - LISTED} more` : "";
    const list = rows.slice(0, LISTED).map((r) => r.says);
    const set =
      rows.length === 1
        ? `set ${left ? `${left} to ` : ""}${first.keeps}`
        : `set ${left ?? "the numbers"} of each row to the values named for it, as ${first.keeps} for ${first.path}`;
    out.push({
      severity: "warning",
      code: "W_JSON_IGNORED_FIELD",
      message: `plan JSON ${first.path}${field ? `/${field}` : ""}: ${why}: ${list.join("; ")}${more}. If you changed ${edited}. If you changed something else, such as ${other}: ${set}.`,
    });
  };
  const clauses = (rows: readonly Differs[], text: (clause: string) => string): string =>
    [...new Set(rows.map((r) => r.clause!))].map(text).join(", ");
  say(
    found.position,
    "x",
    "`x` and `y` ignored because the placement clause beside them sets another point",
    `\`x\` or \`y\` to move the element: edit ${clauses(found.position, (c) => EDIT[c]!)}, or remove the clause to place it at \`x\`, \`y\``,
    "`x` and `y`",
  );
  say(
    found.turn,
    "rotate",
    "`rotate` ignored as a turn because a wall, an edge or `facing` sets another",
    `\`rotate\` to turn the piece: remove ${clauses(found.turn, (c) => `\`${c}\``)} and place it by \`x\` and \`y\``,
  );
  say(
    found.segment,
    "segment",
    "`segment` ignored because `segment_select` chooses another",
    "`segment` to move the piece: edit `segment_select`, or remove it to use `segment`",
    "`segment`",
  );
  say(
    found.box,
    "x",
    "`x`, `y`, `width` and `height` ignored because `polygon` sets another extent",
    "them to move or resize the room: edit `polygon` and `arcs`, or remove the four numbers",
  );
  say(
    found.back,
    "back",
    "`polygon`, `x`, `y`, `width`, `height` and `rotate` ignored because `back` draws another outline",
    "them to move or reshape the piece: edit `back`, `depth` or `side`, or remove `back`, `depth` and `side` to draw the outline",
  );
  say(
    found.unwritten,
    "",
    "a height ignored because `defaults` beside it names its field, which leaves the default",
    "the number to set a height: remove the field's name from `defaults` beside it",
    "the number",
    "`storey_height` or the wall's `height`",
  );
  say(
    found.round,
    "polygon",
    "`polygon`, `x`, `y`, `width` and `height` ignored because `circle` sets the room",
    "them to move or reshape the room: edit `circle`, or remove `circle` to read the `polygon`",
    "the four numbers, and `polygon` to the ring the circle gives,",
  );
  say(
    found.across,
    "from",
    "`from`, `to`, `offset` and `text` ignored because `diameter` names the circular room they measure",
    "them: move or resize the room's `circle`, or remove `diameter` to draw the points, the offset and the text as they are",
    "`from`, `to`, `offset` and `text`",
  );
  say(
    found.measure,
    "from",
    "`from` and `to` ignored because `measure` comes to other points",
    "`from` or `to`: edit `measure.from` and `measure.to`, or remove `measure` to draw them as they are",
    "`from` and `to`",
  );
  return out;
}
