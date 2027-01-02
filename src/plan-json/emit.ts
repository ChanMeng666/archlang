/**
 * Canonical `.arch` emission from validated Plan JSON, and the two entry points built on it,
 * `planJsonToArch` and `planFromJson` (validate, emit, run the real parser) (moved verbatim from
 * `src/plan-json.ts`, which re-exports every name it exported).
 *
 * Invariant: numbers print at full precision with no exponent (`plainDigits`), so a resolved
 * number round-trips. It charges nothing to the step meter; it only parses.
 */

import { CLEAR_ZONES } from "../ast.js";
import type { PlanNode, UseKind } from "../ast.js";
import { mod360 } from "../algebra/d4.js";
import type { Diagnostic } from "../diagnostics.js";
import { TITLE_FIELDS } from "../grammar/tokens.js";
import { parse } from "../parser.js";
import { roomUses } from "../analyze/room-uses.js";
import { DEFAULT_MATERIAL } from "../hatches.js";
import { roomTypeForUses } from "./room-types.js";
import { usesForRoomType } from "./room-type-uses.js";
import type {
  PointJson,
  WallArcJson,
  WallPointJson,
  InstanceMark,
  RoomJson,
  OpeningJson,
  FurnitureJson,
  PlanBodyJson,
  ComponentJson,
  WallsFromRoomsJson,
  PlanJson,
} from "./types.js";
import { needsCategoryPrefix, Validator, validatePlanJson } from "./from-json.js";
import { keepSource } from "./keep-json.js";
import { dimLines, MAX_CONDITIONS } from "./shared-dims.js";
import { num, q } from "./source-tokens.js";
import { noteUnknownKeys, omitNullOptions } from "./unknown-keys.js";
import { placeOrder } from "./place-order.js";
import { renameRepeatedIds, swingConflicts } from "./import-notes.js";
import { planToJson } from "./to-json.js";
import { unreadEdits } from "./unread-edits.js";

/** The parameter of a component printed with several bodies (`ComponentJson.variants`). */
const VARIANT = "variant";

/** Whether a row that names `id` in its `defaults` is written without one (RM9.1024). Set for one
 *  emission at a time: `emitArch` is synchronous and sets it on entry. */
let bare = false;
/** A row's `id=`: none for one with no id, or whose id the plan gave it where `bare` is set. */
const idAttr = (row: { id?: string; defaults?: readonly string[] }): string =>
  row.id && !(bare && row.defaults?.includes("id")) ? `id=${row.id} ` : "";

/** The lists whose rows may name `id` in `defaults`. */
const ID_LISTS = ["rooms", "walls", "openings", "furniture", "outdoor"] as const;
const bodiesOf = (c: ComponentJson): PlanBodyJson[] => [c.body, ...(c.variants ?? [])];
const namesIdDefault = (p: PlanJson): boolean =>
  [p, ...(p.components ?? []).flatMap(bodiesOf)].some((f) =>
    ID_LISTS.some((k) => (f[k] ?? []).some((r) => r.defaults?.includes("id"))),
  );

/**
 * Does each row of `frame` that names `id` in `defaults` get that id in `back`, the same frame of the
 * bare source resolved? Row for row among the frame's own rows of a list, which the way back keeps in
 * order. Only those rows are held: a row with no `id` at all, one a `place` made and any other change
 * to the document are not this check's to speak of.
 */
function sameIds(frame: PlanBodyJson, back: PlanBodyJson): boolean {
  return ID_LISTS.every((k) => {
    const own = (rows: ReadonlyArray<{ id?: string; instance?: string; defaults?: readonly string[] }>) =>
      rows.filter((r) => r.instance === undefined);
    const got = own(back[k] ?? []);
    return own(frame[k] ?? []).every((r, i) => !r.defaults?.includes("id") || got[i]?.id === r.id);
  });
}

/**
 * The source of a document, its unwritten ids left unwritten where that gives each such row the id it
 * has (RM9.1024). The plan numbers a statement with no id by its place among its kind, so a document
 * whose rows were removed or reordered could come back with other ids, and a reference would then
 * name another element. So the bare source is resolved once and the ids of those rows are compared,
 * in the root and in the body of each component the document places (a body is read where its first
 * instance resolved it, as `unreadEdits` reads it; one that is placed nowhere has no statement
 * resolved, and nothing to compare). On a difference every id is written, as before, and a warning
 * says so. A bare source that does not resolve is left to the compile to report, unless writing the
 * ids is what makes it resolve. One more resolve of a source the step budget bounds, only for a
 * document that names an `id`.
 */
function emitChecked(p: PlanJson): { source: string; note?: Diagnostic } {
  const written = emitArch(p, false);
  if (!namesIdDefault(p)) return { source: written };
  const source = emitArch(p, true);
  const back = planToJson(source).json;
  if (!back) return planToJson(written).json ? { source: written, note: ID_NOTE } : { source };
  const backOf = new Map((back.instances ?? []).map((i) => [i.name, i]));
  const backBody = new Map((back.components ?? []).map((c) => [c.name, bodiesOf(c)]));
  const first = new Map<string, PlanBodyJson | undefined>();
  for (const i of p.instances ?? []) {
    const key = `${i.variant ?? 0} ${i.component}`;
    if (!first.has(key)) first.set(key, backBody.get(i.component)?.[backOf.get(i.name)?.variant ?? 0]);
  }
  const same =
    sameIds(p, back) &&
    (p.components ?? []).every((c) =>
      bodiesOf(c).every((body, n) => {
        const got = first.get(`${n} ${c.name}`);
        return got === undefined || sameIds(body, got);
      }),
    );
  return same ? { source } : { source: written, note: ID_NOTE };
}

const ID_NOTE: Diagnostic = {
  severity: "warning",
  code: "W_JSON_IGNORED_FIELD",
  message:
    "plan JSON: a `defaults` that names `id` ignored, because the statements left without an id would not get the ids these rows have. Every id is written, as if the plan had written it. To leave an id unwritten, keep the rows of its list in the order the export wrote them, with none before it removed; to keep the ids as they are and end this warning, remove `id` from each `defaults`.",
};

/** Emit canonical `.arch` source for a validated {@link PlanJson}. */
function emitArch(p: PlanJson, unwritten = false): string {
  bare = unwritten;
  const L: string[] = [];
  L.push(`plan ${q(p.plan ?? "")} {`);
  L.push(`  units mm`);
  if (typeof p.grid === "number" && p.grid > 0) L.push(`  grid ${num(p.grid)}`);
  // The sheet, and then the scale unless the sheet fitted it: writing a fitted scale back would
  // turn an auto-fitted plan into an authored one.
  if (p.paper) L.push(`  paper ${p.paper.size} ${p.paper.orientation ?? "landscape"}`);
  if (p.scale !== undefined && !p.paper?.scale_auto) L.push(`  scale ${p.scale}`);
  if (p.north !== undefined) {
    L.push(`  north ${typeof p.north === "string" ? p.north : num(p.north.deg)}`);
  }
  // The round-trip half of `site`: without this line a plan that went through Plan JSON
  // would come back with no orientation and every derived fact changed with it.
  if (p.site) {
    L.push(`  site { street ${p.site.street} hemisphere ${p.site.hemisphere ?? "north"} }`);
  }
  // The round-trip half of `dims auto`. Without this line the chains vanish and the
  // drawing extent shrinks around them — a silently smaller sheet, no diagnostic.
  if (p.dims_auto !== undefined) L.push(`  dims auto ${p.dims_auto}`);
  if (p.schedule_fixtures) L.push("  schedule fixtures");
  // The round-trip half of the vertical datum. Without this line every wall in the
  // re-emitted source silently inherits the 3000 default, and a 2400 storey comes back as
  // a 3000 one with no diagnostic — the `dims auto` failure above, one layer down.
  // A default (`defaults`, RM9.995) is written only where nothing else in the document writes a
  // height: the plan then still reads as one that states heights, which is what its rows report.
  // There the number itself is written, so a changed one takes effect; elsewhere it is left out and
  // `unreadEdits` reports a changed one.
  if (p.storey_height !== undefined && (!p.defaults?.includes("storey_height") || !writesHeight(p)))
    L.push(`  height ${num(p.storey_height)}`);

  // Each component as its resolved body and each instance as its `place` (PS3.9), printed where
  // its marked rows stand among the root rows (RM3.1, `place-order.ts`): a `place` expands where it
  // is written, so the rows come back in the order the document holds them. The components go
  // first, before every root row, where a plan usually declares them.
  const instances = p.components && p.instances ? p.instances : [];
  const { slots } = placeOrder(p, instances);
  const definitions = new Map(
    (p.components ?? []).map((c) => [c.name, { parameter: !!c.variants?.length, placed: new Map<number, number>() }]),
  );
  for (const i of instances) {
    const { placed } = definitions.get(i.component)!;
    placed.set(i.variant ?? 0, (placed.get(i.variant ?? 0) ?? 0) + 1);
  }
  const left = { conditions: MAX_CONDITIONS };
  let printed = 0;
  let rows = 0;
  if (instances.length > 0)
    for (const c of p.components ?? []) {
      // A component whose instances resolved to several bodies takes one parameter, which
      // selects the body: `0` is `body`, `n` is `variants[n - 1]`. The selection halves the
      // range at each step, so a `place` evaluates about 2·log2(n) conditions, not n: a plan
      // of n places of n bodies stays within the step budget its source compiled in.
      const bodies = [c.body, ...(c.variants ?? [])];
      const { placed } = definitions.get(c.name)!;
      L.push(`  component ${c.name}(${bodies.length > 1 ? VARIANT : ""}) {`);
      const select = (lo: number, hi: number, pad: string): void => {
        if (hi - lo === 1) {
          const body: string[] = [];
          emitRows(bodies[lo]!, body, left, undefined, placed.get(lo) ?? 0);
          for (const line of body) L.push(`${pad}${line}`);
          return;
        }
        const mid = (lo + hi) >> 1;
        L.push(`${pad}  if ${VARIANT} < ${mid} {`);
        select(lo, mid, `${pad}  `);
        L.push(`${pad}  }`);
        L.push(`${pad}  if ${VARIANT} >= ${mid} {`);
        select(mid, hi, `${pad}  `);
        L.push(`${pad}  }`);
      };
      select(0, bodies.length, "  ");
      L.push(`  }`);
    }
  const places = (upTo: number, out = L): void => {
    for (; printed < instances.length && slots[printed]! <= upTo; printed++) {
      const i = instances[printed]!;
      const frame = `${i.rotate ? ` rotate ${i.rotate}` : ""}${i.mirror ? ` mirror ${i.mirror}` : ""}`;
      const arg = definitions.get(i.component)!.parameter ? String(i.variant ?? 0) : "";
      out.push(`  place ${i.component}(${arg}) as ${i.name} at (${num(i.at.x)},${num(i.at.y)})${frame}`);
    }
  };
  emitRows(p, L, left, (out) => places(rows++, out));
  places(Infinity);

  if (p.title) {
    L.push(`  title {`);
    for (const word of TITLE_FIELDS) {
      const v = p.title[word];
      if (v !== undefined) L.push(`    ${word} ${q(v)}`);
    }
    L.push(`  }`);
  }

  L.push(`}`);
  L.push("");
  return L.join("\n");
}

/**
 * Does a statement the document comes back as write a height: a wall's own, a window's `sill` or an
 * opening's own `head`, in the root or in a component's body (placed or not, as the plan is read)?
 * Where none does, the document's `storey_height` is written even if `defaults` names it. One pass
 * over the rows.
 */
function writesHeight(p: PlanJson): boolean {
  const frames: PlanBodyJson[] = [p, ...(p.components ?? []).flatMap((c) => [c.body, ...(c.variants ?? [])])];
  return frames.some(
    (f) =>
      (f.walls ?? []).some((w) => own(w) && typeof w.height === "number" && !w.defaults?.includes("height")) ||
      (f.openings ?? []).some(
        (o) =>
          own(o) &&
          ((o.kind === "window" && o.sill !== undefined) || (o.head !== undefined && !o.defaults?.includes("head"))),
      ),
  );
}

/** A row the source states itself: not a flattened instance row, which its `place` re-creates. */
const own = (r: InstanceMark): boolean => r.instance === undefined;

/**
 * The root's (or a component body's) rows as `.arch` statements, one line each, in `ROW_ORDER`
 * (`place-order.ts`). `before` is called before each row's line is pushed, with the lines
 * it may add to. `left` is the document's (`dimLines`), and `placed` how many `place`s read these rows.
 */
function emitRows(
  p: PlanBodyJson,
  L: string[],
  left: { conditions: number },
  before: (out: string[]) => void = () => {},
  placed = 1,
): void {
  const row = (): void => before(L);
  // The parser reads even an unselected branch, where a bare category named `id` looks like
  // the start of `id=`. Keep that unused declaration as a comment. Once placed it is emitted
  // verbatim and the parser reports the missing prefix, just as for handwritten source.
  const prefix = (r: { category?: string; id?: string }): string =>
    !placed && needsCategoryPrefix(r.category, r.id) ? "  # Unplaced:" : "";
  for (const w of (p.walls ?? []).filter(own)) {
    row();
    const parts = [
      `${prefix(w)}  wall`,
      `${idAttr(w)}${w.category ?? "partition"}`.trim(),
      `thickness ${num(w.thickness ?? 100)}`,
    ];
    if (w.material && w.material !== DEFAULT_MATERIAL) {
      parts.push(`material ${w.material}`);
      if (typeof w.material_scale === "number") parts.push(`scale ${num(w.material_scale)}`);
      if (typeof w.material_angle === "number") parts.push(`angle ${num(w.material_angle)}`);
    }
    // Last before the body, the grammar's own order.
    // Not one the wall inherited (`defaults`, RM9.995): written, it would come home the wall's own.
    if (typeof w.height === "number" && !w.defaults?.includes("height")) parts.push(`height ${num(w.height)}`);
    // Then `status` (B3a), the grammar's own order.
    if (typeof w.status === "string") parts.push(`status ${w.status}`);
    // A measured run stands for the centreline beside it, which it gives again (RM9.928).
    if (w.face) parts.push(`face ${w.face.side}`);
    // Its two points take no `arc`: the reader names one as ignored.
    const measured = w.face?.points.map(({ x, y }) => ({ x, y }));
    const pts = (measured ?? w.points ?? []).map(wallPoint).join(" ");
    parts.push(`{ ${pts}${w.closed && !w.face ? " close" : ""} }`);
    L.push(parts.join(" "));
  }
  // The round-trip half of `walls_from_rooms`: the statement, never the walls it derives. Before
  // every opening, but where the document counts the openings it is written after (RM9.595).
  const statement = p.walls_from_rooms && wallsFromRooms(p.walls_from_rooms);
  const after = p.walls_from_rooms?.after_openings ?? 0;
  if (statement && after === 0) L.push(statement);

  for (const r of (p.rooms ?? []).filter(own)) {
    row();
    // A polygon room round-trips through its RING, never its bounding box — emitting
    // `at`+`size` for it would quietly turn an L-shaped gallery back into a rectangle.
    const shape = r.circle
      ? `circle at (${num(r.circle.x)},${num(r.circle.y)}) radius ${num(r.circle.radius)}`
      : r.polygon && r.arcs?.some((a) => a !== null)
        ? `polygon ${roomRingSource(r.polygon, r.arcs)}`
        : r.polygon && r.polygon.length >= 3
          ? `polygon ${r.polygon.map((pt) => `(${num(pt.x)},${num(pt.y)})`).join(" ")}`
          : `at (${num(r.x)},${num(r.y)}) size ${num(r.width)}x${num(r.height)}`;
    let line = `  room ${idAttr(r)}${shape}`;
    if (r.label !== undefined) line += ` label ${q(r.label)}`;
    // After `label`, before `uses`: one of the two places the grammar reads it.
    if (r.floor !== undefined) line += ` floor ${r.floor}`;
    const b = r.floor_boards;
    if (b !== undefined)
      line += ` floor boards ${num(b.width)}x${num(b.length)} joint ${num(b.joint)} along ${num(b.along)} origin (${num(b.origin.x)},${num(b.origin.y)})`;
    const uses = usesForRoom(r);
    if (uses.length > 0) line += ` uses ${uses.join(" ")}`;
    if (r.floor_offset !== undefined) line += ` floor_offset ${num(r.floor_offset)}`;
    L.push(line);
  }

  // The ground after the rooms (RM3.1): the two share the `floor` pass, and a plan writes its
  // garden round its rooms.
  for (const o of (p.outdoor ?? []).filter(own)) {
    row();
    const shape =
      o.polygon && o.polygon.length >= 3
        ? `polygon ${o.polygon.map((pt) => `(${num(pt.x)},${num(pt.y)})`).join(" ")}`
        : `at (${num(o.x ?? 0)},${num(o.y ?? 0)}) size ${num(o.width ?? 0)}x${num(o.height ?? 0)}`;
    let line = `  outdoor ${idAttr(o)}${o.kind} ${shape}`;
    if (o.label !== undefined) line += ` label ${q(o.label)}`;
    // An empty list is the written `rail none`, a rail that is there and rails nothing.
    if (o.rail) line += ` rail ${o.rail.length > 0 ? o.rail.join(" ") : "none"}`;
    const st = o.steps;
    if (st) {
      line += ` steps ${st.dir} ${st.side} risers ${num(st.risers)} going ${num(st.going)}`;
      if (st.drop !== undefined) line += ` drop ${num(st.drop)}`;
    }
    L.push(line);
  }

  const openings = (p.openings ?? []).filter(own);
  for (const [i, o] of openings.entries()) {
    row();
    L.push(emitOpening(o));
    if (statement && after === i + 1) L.push(statement);
  }
  if (statement && after > openings.length) L.push(statement);

  for (const f of (p.furniture ?? []).filter(own)) {
    row();
    L.push(prefix(f) + emitFurniture(f));
  }

  for (const c of (p.columns ?? []).filter(own)) {
    row();
    L.push(`  column ${idAttr(c)}at (${num(c.x)},${num(c.y)}) size ${num(c.width)}x${num(c.height)}`);
  }

  // The fences after the columns (RM3.1): the three share the `furniture` pass.
  for (const f of (p.fences ?? []).filter(own)) {
    row();
    const pts = (f.points ?? []).map((pt) => `(${num(pt.x)},${num(pt.y)})`).join(" ");
    L.push(`  fence ${idAttr(f)}${f.style ?? "picket"} { ${pts}${f.closed ? " close" : ""} }`);
  }

  // A `dim diameter` is written back where this frame has the circular room it names (RM9.989); any
  // other row with the key is its two points, as before.
  const round = new Set((p.rooms ?? []).filter((r) => own(r) && r.circle).map((r) => r.id));
  const dimRows = (p.dims ?? []).filter(own).map((d) => {
    if (d.diameter === undefined || round.has(d.diameter)) return d;
    const { diameter: _d, ...points } = d;
    return points;
  });
  dimLines(dimRows, L, before, left, placed);
  // Last: a keep draws nothing and reads the frame it is written in once everything stands.
  for (const k of p.keeps ?? []) L.push(`  ${keepSource(k)}`);
}

/** The `walls from rooms` statement as one source line. */
function wallsFromRooms(s: WallsFromRoomsJson): string {
  const body = [
    ...(s.except && s.except.length > 0 ? [`except ${s.except.join(" ")}`] : []),
    ...(s.open ?? []).map(
      (c) =>
        `open ${c.id !== undefined ? `id=${c.id} ` : ""}between ${c.between[0]} and ${c.between[1]}${
          c.width !== undefined ? ` width ${num(c.width)}` : ""
        }`,
    ),
    ...(s.between ?? []).map((c) => `between ${c.between[0]} and ${c.between[1]} thickness ${num(c.thickness)}`),
  ];
  const ex = body.length > 0 ? ` { ${body.join(" ")} }` : "";
  const status = typeof s.status === "string" ? ` status ${s.status}` : "";
  return `  walls from rooms exterior ${num(s.exterior)} partition ${num(s.partition)}${status}${ex}`;
}

/** A wall vertex as source: a point, or the `arc` clause of the edge arriving at it. */
function wallPoint(pt: WallPointJson): string {
  const at = `(${num(pt.x)},${num(pt.y)})`;
  if (!pt.arc) return at;
  return `arc ${at} radius ${num(pt.arc.radius)}${pt.arc.dir ? ` ${pt.arc.dir}` : ""}${pt.arc.major ? " major" : ""}`;
}

/**
 * An arc-edged room ring as source (card ARC2): each vertex as a wall point carrying the arc of the
 * edge arriving at it (`arcs[i − 1]`), the first bare; a curved closing edge (the last `arcs` entry) is
 * written last, as `arc (x0,y0) …` back onto the first vertex.
 */
function roomRingSource(ring: readonly PointJson[], arcs: ReadonlyArray<WallArcJson | null>): string {
  // Vertex `i` is reached by edge `i − 1`; the closing edge (the last) returns to the first vertex.
  const at = (i: number): WallPointJson => {
    const pt = ring[i % ring.length]!;
    const arc = arcs[i - 1];
    return arc ? { x: pt.x, y: pt.y, arc } : { x: pt.x, y: pt.y };
  };
  const out = ring.map((_, i) => wallPoint(at(i)));
  if (arcs[ring.length - 1]) out.push(wallPoint(at(ring.length)));
  return out.join(" ");
}

/**
 * The `uses` tags to emit for a room: explicit `uses` win; else none when the label
 * already reads as the `room_type`; else derive from `room_type`.
 *
 * {@link planToJson} writes `uses` only when the source authored it, so a room whose use
 * came from its label ("Hall" → `hall`) arrives with a `room_type` alone. Several uses share
 * one `room_type` (hall/circulation/entry → `Entrance`, wc/bath → `Bathroom`), so turning it
 * into its primary use would rewrite `label "Hall"` as `uses entry`: another room for
 * `describe()` and every rule that reads uses. When the label (or, as {@link roomUses} reads,
 * the id) already maps to this `room_type`, the regenerated source writes no `uses` and the
 * label says it again, exactly as the source did. A label that reads as nothing, or as a
 * different `room_type`, still takes `room_type`'s use: `room_type` is the authority there.
 */
function usesForRoom(r: RoomJson): UseKind[] {
  if (r.uses && r.uses.length > 0) return r.uses;
  if (!r.room_type) return [];
  const fromLabel = roomUses({ id: r.id ?? "", ...(r.label !== undefined ? { label: r.label } : {}) });
  if (fromLabel.size > 0 && roomTypeForUses(fromLabel) === r.room_type) return [];
  return usesForRoomType(r.room_type);
}

function emitOpening(o: OpeningJson): string {
  const kw = o.kind;
  let line = `  ${kw} ${idAttr(o)}`;
  // The KIND word leads, after any `id=` — `door pocket on w1 at 40% width 900`.
  if (o.kind === "door" && o.door_kind) line += `${o.door_kind} `;
  if (o.kind === "window" && o.window_kind) line += `${o.window_kind} `;
  const rel = o.relation;
  if (rel) {
    line += rel.between ? `between ${rel.between[0]} and ${rel.between[1]}` : `on ${rel.edge}`;
    if (rel.at !== undefined) line += ` at ${rel.at}`;
  } else if (o.on) line += `on ${o.on.wall} at ${o.on.at}`;
  else line += `at (${num(o.x ?? 0)},${num(o.y ?? 0)})`;
  line += ` width ${num(o.width)}`;
  if (!o.on && !rel && o.wall) line += ` wall ${o.wall}`;
  if (o.kind === "door") {
    if (o.hinge) line += ` hinge ${o.hinge}`;
    if (o.swing_building) line += ` swing ${o.swing_building}`;
    else if (o.swing) line += ` swing ${o.swing}`;
    if (o.slide) line += ` slide ${o.slide}`;
    if (o.open !== undefined) line += ` open ${num(o.open)}`;
    if (o.lift) line += ` lift ${o.lift}${o.lift === "high" ? ` ${num(o.lift_high!)}` : ""}`;
    if (o.leaf !== undefined) line += ` leaf ${num(o.leaf)}`;
    if (o.clear_opening !== undefined) line += ` clear opening ${num(o.clear_opening)}`;
  }
  // The validator above holds a window's `hinge` to a kind that takes it.
  if (o.kind === "window" && o.hinge) line += ` hinge ${o.hinge}`;
  // The vertical clauses trail every other one, in `sill` then `head` order — the
  // grammar's, so the emitted line re-parses. `sill` is a window's alone; the validator
  // above refuses it anywhere else, so this needs no second check.
  if (o.kind === "window" && o.sill !== undefined) line += ` sill ${num(o.sill)}`;
  // Not a default (`defaults`, RM9.995).
  if (o.head !== undefined && !o.defaults?.includes("head")) line += ` head ${num(o.head)}`;
  if (o.reveal) line += ` reveal ${o.reveal.from} ${num(o.reveal.mm)}`;
  if (o.frame !== undefined) line += ` frame ${num(o.frame)}`;
  return line;
}

function emitSeating(f: FurnitureJson): string {
  const s = f.seating?.[0];
  if (!s) return "";
  const at = (p: PointJson): string => `(${num(p.x)},${num(p.y)})`;
  const edge = f.polygon ? `edge from ${at(s.from!)} to ${at(s.to!)}` : s.side!;
  const behind = s.clear_behind === undefined ? "" : ` clear behind ${num(s.clear_behind)}`;
  return ` seating ${edge} stools ${num(s.stools)} overhang ${num(s.overhang)}${behind}`;
}

function emitDrain({ drain: d }: FurnitureJson): string {
  if (!d) return "";
  const offset = d.offset ? ` offset ${num(d.offset)}` : "";
  return ` drain channel ${d.edge}${offset}${d.length === undefined ? "" : ` length ${num(d.length)}`}`;
}

function emitSections(f: FurnitureJson): string {
  const s = f.sections;
  if (!s) return "";
  return ` sections height ${num(s.height)} { ${s.items.map((i) => `${i.kind} height ${num(i.height)}`).join(" ")} }`;
}

function emitFurniture(f: FurnitureJson): string {
  let line = `  furniture ${idAttr(f)}${f.category}`;
  const labelClause = f.label !== undefined ? ` label ${q(f.label)}` : "";
  if (f.back) {
    line += ` back ${f.back.map((p) => `(${num(p.x)},${num(p.y)})`).join(" ")} depth ${num(f.depth!)}`;
    if (f.side === "right") line += " side right";
    line += labelClause;
    if (f.clear_front !== undefined) line += ` clear front ${num(f.clear_front)}`;
    for (const a of f.clear_allow?.front ?? []) line += ` allow ${a.kind}`;
    if (f.room) line += ` in ${f.room}`;
    return line;
  }
  if (f.polygon) {
    line += ` polygon ${f.polygon.map((p) => `(${num(p.x)},${num(p.y)})`).join(" ")}`;
    line += labelClause + emitSeating(f);
    if (f.room) line += ` in ${f.room}`;
    return line;
  }
  let placedIn = false;
  // `against wall`'s `size` is WALL-relative (along × depth) while `width`/`height`
  // carry the plan-axis footprint, so a piece the resolver turned a quarter has them
  // swapped; `rotate` is that quarter-turn, and un-turning by it recovers the pair the
  // author wrote. A payload with no `rotate` — every hand-written one — is unswapped,
  // so this reads exactly as it always did.
  let sizeW = f.width;
  let sizeH = f.height;
  if ((f.against_wall || f.against_edge) && (f.rotate === 90 || f.rotate === 270)) {
    sizeW = f.height;
    sizeH = f.width;
  }
  if (f.against_edge) {
    // The edge names the room, so no trailing `in` (ADR 0029 §2).
    line += ` against ${f.against_edge}`;
    if (typeof f.offset === "number") line += ` offset ${num(f.offset)}`;
    placedIn = true;
  } else if (f.against_wall) {
    line += ` against wall ${f.against_wall}`;
    if (typeof f.segment_select === "string") line += ` segment ${f.segment_select}`;
    else if (typeof f.segment === "number") line += ` segment ${num(f.segment)}`;
    if (typeof f.offset === "number") line += ` offset ${num(f.offset)}`;
    if (f.side) line += ` side ${f.side}`;
  } else if (f.centered && f.room) {
    line += ` in ${f.room} centered`;
    placedIn = true;
  } else if (f.anchor && f.room) {
    // `flush` before `inset` — it re-bases it (room centerline → wall face), and the
    // parser refuses the other order outright.
    line += ` in ${f.room} anchor ${f.anchor}`;
    if (f.flush) line += " flush";
    if (typeof f.inset === "number") line += ` inset ${num(f.inset)}`;
    placedIn = true;
  } else {
    line += ` at (${num(f.x ?? 0)},${num(f.y ?? 0)})`;
  }
  if (typeof sizeW === "number" && typeof sizeH === "number") line += ` size ${num(sizeW)}x${num(sizeH)}`;
  line += labelClause;
  if (typeof f.facing === "string") line += ` facing ${f.facing}`;
  else if (typeof f.rotate === "number" && !f.against_wall && !f.against_edge)
    line += ` rotate ${num(mod360(f.rotate))}`;
  if (f.mirror === true) line += " mirror";
  for (const zone of CLEAR_ZONES) {
    const depth = f[`clear_${zone}`];
    if (typeof depth !== "number") continue;
    line += ` clear ${zone} ${num(depth)}`;
    for (const a of f.clear_allow?.[zone] ?? [])
      line += ` allow ${a.kind}${a.within !== undefined ? ` within ${num(a.within)}` : ""}`;
  }
  if (f.clear_corners === true)
    line += ` clear corners${(f.clear_allow?.corners ?? []).map((a) => ` allow ${a.kind}`).join("")}`;
  line += emitSeating(f);
  // The trailing `in <room>` is what an `against wall` piece with no explicit `side`
  // infers its wall FACE from, so it has to survive — it used to be suppressed here,
  // which was invisible only because nothing ever emitted `against_wall` alongside it.
  if (!placedIn && f.room) line += ` in ${f.room}`;
  return line + emitDrain(f) + emitSections(f);
}

/**
 * Validate `json` and emit the canonical `.arch` source it represents (no throw).
 * On a shape/kind error, `source` is absent and `diagnostics` names the JSON path. A key the format
 * does not have is ignored and named by a `W_JSON_UNKNOWN_KEY` warning, with or without a `source`.
 * A known field unused in this placement is reported separately by `W_JSON_IGNORED_FIELD`.
 * Exposed so tools can offer a JSON → `.arch` conversion.
 */
export function planJsonToArch(json: unknown): { source?: string; diagnostics: Diagnostic[] } {
  const val = new Validator();
  const input = omitNullOptions(json);
  const model = validatePlanJson(input, val);
  if (model) val.reportIgnored();
  noteUnknownKeys(input, val);
  if (!model || val.hasError()) return { diagnostics: val.capped() };
  const renamed = renameRepeatedIds(model);
  if (renamed.note) val.push(renamed.note);
  const emitted = emitChecked(renamed.model);
  const source = emitted.source;
  if (emitted.note) val.push(emitted.note);
  const swings = swingConflicts(renamed.model, source);
  if (swings) val.push(swings);
  for (const d of unreadEdits(renamed.model, source)) val.push(d);
  return { source, diagnostics: val.diags };
}

/**
 * Build a {@link PlanNode} from a JSON plan (the RPLAN/DStruct2Design shape). Never
 * throws: shape problems are returned as catalogued `E_JSON_SCHEMA` / `E_JSON_KIND`
 * diagnostics whose message names the offending JSON path. Internally it emits
 * canonical `.arch` text and runs the real parser (reusing every parse-time check),
 * and also returns that `source` for callers that want to compile it. The `W_JSON_UNKNOWN_KEY`
 * warnings are about the JSON, so compiling `source` does not raise them again; the parser's are.
 *
 * Not supported (documented): scripting (`let`/`for`/`if`/`component`) and `import`, but for a
 * placed component and its `place`s (`components`/`instances`); and a
 * `mirror: true` door, dimension or dotted-id piece, which only a `place` frame can state (`E_JSON_MIRROR`).
 */
export function planFromJson(json: unknown): { ast?: PlanNode; source?: string; diagnostics: Diagnostic[] } {
  const { source, diagnostics } = planJsonToArch(json);
  if (source === undefined) return { diagnostics };
  const { plan, diagnostics: parseDiags } = parse(source);
  return { ast: plan, source, diagnostics: [...diagnostics, ...parseDiags] };
}
