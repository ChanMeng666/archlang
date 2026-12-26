/**
 * What `planJsonToArch` settles for a document and says: a repeated id and a contradicted door swing (RM3.1).
 *
 * - `W_JSON_RENAMED_ID` (backlog U.7): two rows that declare one id. Ids share one namespace in a
 *   plan, so the source would be refused (`E_DUP_ID`). The first room that declares it keeps the id
 *   (else the first row); each other one takes the first free `<id>_2`, `<id>_3`, …, and one warning lists the renames.
 * - `W_JSON_SWING_CONFLICT` (PS0.20): a door that carries both `swing` and `swing_building`, where
 *   the side the building-relative word resolves to on its wall is not the `swing` written beside
 *   it. `swing_building` is the one read; the warning says which side is drawn.
 *
 * Invariant: neither changes the document it is given (renamed rows are copies). The rename is
 * linear in the rows. The swing check resolves the emitted source once, and only for a document in
 * which some door carries both keys; that resolution is bounded by the step budget like any other,
 * and its own diagnostics are dropped (compiling the source raises them).
 */

import { resolvePlan } from "../resolve-full.js";
import type { Diagnostic } from "../diagnostics.js";
import { instanceBodiesOf } from "../ir/side-table-reads.js";
import type { ResolvedElement } from "../ir.js";
import { ROW_ORDER } from "./place-order.js";
import type { InstanceMark, KeepJson, PlanBodyJson, PlanJson } from "./types.js";

/** A renamed wall: its new id, and whether the row that kept the old one is an opening or a piece, which
 *  the `<x>` of a `keep offset` can name as well as a wall. */
interface Moved {
  id: string;
  point: boolean;
}

type IdRow = InstanceMark & { id?: string };
/** The rows that declare an id, in the order the source reads them; a dimension has none. */
const ID_ROWS = ROW_ORDER.filter((k) => k !== "dims");
/** How many renames, or doors, one warning spells out before it counts the rest. */
const LISTED = 12;

const rest = (n: number): string => (n > LISTED ? `, and ${n - LISTED} more` : "");

/** The stem of the id the plan gives a row that writes none (`<stem>_<n>`, counted per kind). */
const AUTO: Record<(typeof ID_ROWS)[number] | "dims", (row: Record<string, unknown>) => [group: string, stem: string]> =
  {
    walls: (r) => ["wall", typeof r.category === "string" ? r.category : "partition"],
    rooms: () => ["room", "room"],
    outdoor: (r) => ["outdoor", String(r.kind)],
    openings: (r) => [String(r.kind), String(r.kind)],
    furniture: (r) => ["furniture", typeof r.category === "string" && r.category !== "" ? r.category : "furniture"],
    columns: () => ["column", "column"],
    fences: () => ["fence", "fence"],
    dims: () => ["dim", "dim"],
  };

/**
 * One frame (the root, or a component body) with every id declared once; `renames` grows, and
 * `rewrites` with the path of each wall reference that was moved to a renamed wall. `into` takes
 * the walls that were moved, for a reference from outside the frame.
 */
function uniqueIds<T extends PlanBodyJson>(
  frame: T,
  base: string,
  renames: string[],
  rewrites: string[],
  into?: Map<string, Moved>,
): T {
  const taken = new Set<string>();
  const declared = (id: unknown): id is string => typeof id === "string" && id !== "";
  const each = (visit: (row: IdRow, path: string, put: (row: IdRow) => void) => void): void => {
    for (const key of ID_ROWS) {
      const rows = (frame[key] ?? []) as IdRow[];
      rows.forEach((row, i) => {
        if (row.instance === undefined) visit(row, `${base}/${key}/${i}`, (r) => (out(key)[i] = r));
      });
      // `walls from rooms { open id=… }` declares an id too, read after the walls.
      if (key === "walls")
        (frame.walls_from_rooms?.open ?? []).forEach((c, i) => {
          visit(c, `${base}/walls_from_rooms/open/${i}`, (r) => {
            opens()[i] = r as typeof c;
          });
        });
    }
  };
  // Copies, made only when a row is renamed.
  let copy: T | undefined;
  const out = (key: (typeof ID_ROWS)[number]): IdRow[] => {
    copy ??= { ...frame };
    if (copy[key] === frame[key]) (copy as Record<string, unknown>)[key] = [...(frame[key] ?? [])];
    return copy[key] as IdRow[];
  };
  const opens = (): NonNullable<NonNullable<PlanBodyJson["walls_from_rooms"]>["open"]> => {
    copy ??= { ...frame };
    const wfr = frame.walls_from_rooms!;
    if (copy.walls_from_rooms === wfr) copy.walls_from_rooms = { ...wfr, open: [...(wfr.open ?? [])] };
    return copy.walls_from_rooms!.open!;
  };
  // Every id any row declares is taken first, so a new name is no later row's own.
  each((row) => {
    if (declared(row.id)) taken.add(row.id);
  });
  // The row that keeps a repeated id: the first ROOM that declares it, since a room is what a
  // reference names (a door's `relation`, a fixture's `room`, an `open between`), else the first row.
  const keeper = new Map<string, IdRow>();
  const rooms = new Set<IdRow>((frame.rooms ?? []) as IdRow[]);
  each((row) => {
    if (!declared(row.id)) return;
    const held = keeper.get(row.id);
    if (held === undefined || (rooms.has(row) && !rooms.has(held))) keeper.set(row.id, row);
  });
  let rows = 0;
  each((row) => {
    if (declared(row.id)) rows++;
  });
  if (rows === keeper.size) return frame;
  // The ids the plan gives the rows that write none are taken too: `room_2` is the second room's.
  const counts = new Map<string, number>();
  for (const key of [...ID_ROWS, "dims"] as const)
    for (const row of (frame[key] ?? []) as IdRow[]) {
      if (row.instance !== undefined) continue;
      const [group, stem] = AUTO[key](row as Record<string, unknown>);
      const n = (counts.get(group) ?? 0) + 1;
      counts.set(group, n);
      if (!declared(row.id)) taken.add(`${stem}_${n}`);
    }
  const walls = new Set<IdRow>((frame.walls ?? []) as IdRow[]);
  /** The new name of the first wall that declared an id no wall keeps. */
  const moved = new Map<string, Moved>();
  const points = new Set<IdRow>([...(frame.openings ?? []), ...(frame.furniture ?? [])] as IdRow[]);
  const next = new Map<string, number>();
  each((row, path, put) => {
    if (!declared(row.id) || keeper.get(row.id) === row) return;
    if (walls.has(row) && !walls.has(keeper.get(row.id)!) && !moved.has(row.id))
      moved.set(row.id, { id: "", point: points.has(keeper.get(row.id)!) });
    const was = row.id;
    let n = next.get(row.id) ?? 2;
    while (taken.has(`${row.id}_${n}`)) n++;
    next.set(row.id, n + 1);
    const id = `${row.id}_${n}`;
    taken.add(id);
    renames.push(`${path}/id "${row.id}" is now "${id}"`);
    const wall = moved.get(was);
    if (wall?.id === "") wall.id = id;
    put({ ...row, id });
  });
  for (const [was, now] of moved) into?.set(was, now);
  return followWalls(copy ?? frame, base, moved, rewrites);
}

/**
 * `frame` with each reference that can only name a wall (`wall`, `on.wall`, `against_wall`, and a
 * target of an `align`, `offset` or `fixed` keep) moved to the wall's new name; `rewrites` grows by the path of each. With no wall left under the id the
 * reference would name nothing (`E_ATTACH_WALL_REF`). A category word still names its walls, and
 * is left. A bare id in those keeps is a wall's, but the first one of an `offset` may be the
 * opening or the piece that kept the id, and is then left too; `<wall> segment <n>` never is.
 */
function followWalls<T extends PlanBodyJson>(
  frame: T,
  base: string,
  moved: ReadonlyMap<string, Moved>,
  rewrites: string[],
): T {
  if (moved.size === 0) return frame;
  const categories = new Set(
    ((frame.walls ?? []) as Array<{ category?: unknown }>).map((w) => w.category ?? "partition"),
  );
  const follows = (ref: unknown): ref is string => typeof ref === "string" && moved.has(ref) && !categories.has(ref);
  let copy: T | undefined;
  const put = (key: "openings" | "furniture", i: number, row: IdRow): void => {
    copy ??= { ...frame };
    if (copy[key] === frame[key]) (copy as Record<string, unknown>)[key] = [...(frame[key] ?? [])];
    (copy[key] as IdRow[])[i] = row;
  };
  type Opening = IdRow & { wall?: unknown; on?: { wall?: unknown } };
  ((frame.openings ?? []) as Opening[]).forEach((row, i) => {
    if (row.instance !== undefined) return;
    let to = row;
    if (follows(row.wall)) {
      to = { ...to, wall: moved.get(row.wall)!.id };
      rewrites.push(`${base}/openings/${i}/wall`);
    }
    if (row.on !== null && typeof row.on === "object" && follows(row.on.wall)) {
      to = { ...to, on: { ...row.on, wall: moved.get(row.on.wall)!.id } };
      rewrites.push(`${base}/openings/${i}/on/wall`);
    }
    if (to !== row) put("openings", i, to);
  });
  type Piece = IdRow & { against_wall?: unknown };
  ((frame.furniture ?? []) as Piece[]).forEach((row, i) => {
    if (row.instance !== undefined || !follows(row.against_wall)) return;
    put("furniture", i, { ...row, against_wall: moved.get(row.against_wall)!.id } as IdRow);
    rewrites.push(`${base}/furniture/${i}/against_wall`);
  });
  ((Array.isArray(frame.keeps) ? frame.keeps : []) as unknown as Array<Record<string, unknown> | null>).forEach(
    (k, i) => {
      if (k === null || typeof k !== "object" || !Array.isArray(k.targets)) return;
      if (k.form !== "align" && k.form !== "offset" && k.form !== "fixed") return;
      const targets = (k.targets as unknown[]).map((t, n) => {
        if (typeof t !== "string") return t;
        const at = t.indexOf(" segment ");
        const wall = moved.get(at < 0 ? t : t.slice(0, at));
        if (!wall || (at < 0 && wall.point && k.form === "offset" && n === 0)) return t;
        rewrites.push(`${base}/keeps/${i}/targets/${n}`);
        return at < 0 ? wall.id : wall.id + t.slice(at);
      });
      if (targets.every((t, n) => t === (k.targets as unknown[])[n])) return;
      copy ??= { ...frame };
      if (copy.keeps === frame.keeps) copy.keeps = [...(frame.keeps ?? [])];
      copy.keeps![i] = { ...k, targets } as unknown as KeepJson;
    },
  );
  return copy ?? frame;
}

/**
 * `model` with every declared id unique within its frame, and the warning that lists the renames
 * (none when no id was declared twice, and then `model` itself is returned).
 */
export function renameRepeatedIds(model: PlanJson): { model: PlanJson; note?: Diagnostic } {
  const renames: string[] = [];
  const rewrites: string[] = [];
  let out = uniqueIds(model, "", renames, rewrites);
  /** The walls each body moved, by component and body (`0` is `body`, `n` is `variants[n - 1]`). */
  const movedIn = new Map<string, Map<string, Moved>>();
  const mark = (name: string, n: number): Map<string, Moved> => {
    const m = new Map<string, Moved>();
    movedIn.set(`${n} ${name}`, m);
    return m;
  };
  const components = (model.components ?? []).map((c, i) => {
    const body = uniqueIds(c.body, `/components/${i}/body`, renames, rewrites, mark(c.name, 0));
    const variants = c.variants?.map((b, n) =>
      uniqueIds(b, `/components/${i}/variants/${n}`, renames, rewrites, mark(c.name, n + 1)),
    );
    return body === c.body && (variants ?? []).every((b, n) => b === c.variants![n])
      ? c
      : { ...c, body, ...(variants ? { variants } : {}) };
  });
  if (components.some((c, i) => c !== model.components![i])) out = { ...out, components };
  // The root names a wall of an instance by the instance's name (`x.k`), so it follows too.
  const across = new Map<string, Moved>();
  for (const p of model.instances ?? [])
    for (const [was, now] of movedIn.get(`${p.variant ?? 0} ${p.component}`) ?? [])
      across.set(`${p.name}.${was}`, { ...now, id: `${p.name}.${now.id}` });
  out = followWalls(out, "", across, rewrites);
  if (renames.length === 0) return { model };
  const n = renames.length;
  const refs =
    rewrites.length === 0
      ? "A reference to such an id (a door's `relation`, a fixture's `room`) still means the row that keeps it: the first room that declares it, else the first row."
      : `A reference that names a room (a door's \`relation\`, a fixture's \`room\`) still means the room that keeps the id. One that names a wall (\`wall\`, \`on.wall\`, \`against_wall\`${rewrites.some((p) => p.includes("/keeps/")) ? ", a keep's target" : ""}) was rewritten to follow a renamed wall: ${rewrites
          .slice(0, LISTED)
          .join(", ")}${rest(rewrites.length)}.`;
  return {
    model: out,
    note: {
      severity: "warning",
      code: "W_JSON_RENAMED_ID",
      message: `plan JSON: ${n} id${n === 1 ? " is" : "s are"} declared by more than one row, and a plan declares an id once, so ${
        n === 1 ? "the other row was" : "each other row was"
      } renamed: ${renames.slice(0, LISTED).join("; ")}${rest(n)}. ${refs}`,
    },
  };
}

type Door = { kind?: unknown; swing?: unknown; swing_building?: unknown } & InstanceMark;
const both = (o: Door): boolean =>
  o.kind === "door" && o.instance === undefined && o.swing !== undefined && o.swing_building !== undefined;
const doorsOf = (frame: PlanBodyJson): Door[] =>
  ((frame.openings ?? []) as Door[]).filter((o) => o.kind === "door" && o.instance === undefined);

/**
 * The warning for the doors of `model` whose `swing` is not the side their `swing_building`
 * resolves to in `source` (the source `model` was emitted as), or nothing. A frame whose doors do
 * not resolve one for one (an error in the source) is left to the compile that reports it.
 */
export function swingConflicts(model: PlanJson, source: string): Diagnostic | undefined {
  const bodies = (model.components ?? []).flatMap((c) => [c.body, ...(c.variants ?? [])]);
  if (![model, ...bodies].some((f) => ((f.openings ?? []) as Door[]).some(both))) return undefined;
  const { ir } = resolvePlan(source);
  if (!ir) return undefined;
  const found: string[] = [];
  const check = (frame: PlanBodyJson, base: string, resolved: readonly ResolvedElement[] | undefined): void => {
    const rows = doorsOf(frame);
    const doors = (resolved ?? []).filter((e) => e.kind === "door" && e._instance === undefined);
    if (doors.length !== rows.length) return;
    const paths = new Map(((frame.openings ?? []) as Door[]).map((o, i) => [o, `${base}/openings/${i}`]));
    rows.forEach((o, i) => {
      const drawn = (doors[i] as { swing?: string }).swing;
      if (both(o) && drawn !== undefined && o.swing !== drawn)
        found.push(
          `${paths.get(o)} says \`swing: "${String(o.swing)}"\` and \`swing_building: "${String(o.swing_building)}"\`, which is \`${drawn}\` on its wall`,
        );
    });
  };
  check(model, "", ir.elements);
  // A body is checked in its own frame, where its first instance resolved it. The first
  // instance of each body is found in one pass over the instances, not one per body.
  const local = instanceBodiesOf(ir);
  const firstOf = new Map<string, string>();
  for (const p of model.instances ?? []) {
    const key = `${p.variant ?? 0} ${p.component}`;
    if (!firstOf.has(key)) firstOf.set(key, p.name);
  }
  (model.components ?? []).forEach((c, i) => {
    [c.body, ...(c.variants ?? [])].forEach((body, n) => {
      const first = firstOf.get(`${n} ${c.name}`);
      const at = n === 0 ? `/components/${i}/body` : `/components/${i}/variants/${n - 1}`;
      if (first !== undefined) check(body, at, local.get(first)?.local);
    });
  });
  if (found.length === 0) return undefined;
  const n = found.length;
  return {
    severity: "warning",
    code: "W_JSON_SWING_CONFLICT",
    message: `plan JSON: ${n === 1 ? "a door carries" : `${n} doors carry`} a \`swing\` that is not the side ${
      n === 1 ? "its" : "their"
    } \`swing_building\` resolves to. \`swing_building\` is the one read, so ${
      n === 1 ? "the door is" : "each is"
    } drawn on that side and \`swing\` is ignored: ${found.slice(0, LISTED).join("; ")}${rest(n)}.`,
  };
}
