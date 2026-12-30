/**
 * `checkGraph` (T3b) — compare an intended adjacency dict to which rooms a compiled plan
 * joins (first moved from `src/plan-json.ts`, which re-exports every name it exported).
 *
 * Invariant: it builds each storey's graph (interior doors and cased openings) the way `describe()` builds `input_graph`
 * (`buildDoorAccessGraph`, then `buildInputGraph`). It charges nothing to the step meter itself;
 * the resolve it calls does.
 */

import { writtenLabel } from "../element-name.js";
import { resolvePlan } from "../resolve-full.js";
import type { RRoom, RDoor, ROpening, ResolvedPlan } from "../ir.js";
import { DEFAULT_TOL, type AnalyzeOptions } from "../analyze.js";
import { buildDoorAccessGraph } from "../analyze/access-graph.js";
import { roomUses } from "../analyze/room-uses.js";
import { roomToward, type VerticalStop, verticalConnections } from "../vertical-links.js";
import { openRunsOf } from "../analyze/access-graph.js";
import { storeyGroundOf } from "../analyze/ground-walk.js";
import { openRunsStop } from "../analyze/storey-walk.js";
import { roomTypeForUses } from "./room-types.js";
import { buildInputGraph } from "./input-graph.js";

/** An intended name that fits more than one room. */
export interface AmbiguousRoom {
  /** The name as the intent writes it. */
  name: string;
  /** What to write instead, one spelling per matching room: its id, or `L<level>/<id>`
   *  where another storey uses that id too. */
  write: string[];
}

/** The result of comparing an intended adjacency graph against a compiled plan. */
export interface GraphCheck {
  /** True when every intended room resolves and the intended and actual
   *  graphs match exactly (no missing and no extra connections). */
  ok: boolean;
  /** Intended room names that did not resolve to any room in the plan. */
  missing_rooms: string[];
  /** Intended names that fit multiple rooms. Present only when there is one. */
  ambiguous_rooms?: AmbiguousRoom[];
  /** Resolved ids of rooms that were asked to connect to themselves, once each. */
  self_connections?: string[];
  /** Intended connections absent from the plan (as resolved room-id pairs). */
  missing_connections: [string, string][];
  /** Connections present in the plan but not requested (as resolved room-id pairs). */
  extra_connections: [string, string][];
  /** Intended connections between two rooms of a storey whose demolished walls were too many to read
   *  (`describe().access.open_runs_omitted`), and which no door or opening makes: not known to be
   *  missing, so not listed there. Present only when there is one, and `ok` is then false. */
  unread_connections?: [string, string][];
}

/**
 * Compare an intended room-adjacency dict (`{ room: [neighbours…] }`) against the connectivity of the
 * compiled `source`: interior doors and cased openings, and a stair, lift or escalator between storeys.
 *
 * Room-name matching, in priority order: exact **id**,
 * else case-insensitive **label**, else case-insensitive **room_type**. Comparisons
 * are undirected; output pairs use the plan's resolved room ids and are ordered by
 * room source order, so results are deterministic. On a fatal compile error every
 * intended room is reported missing.
 *
 * **Multi-storey** (`level <n> { … }`): the graph is the WHOLE BUILDING's, not
 * page 1's — storeys are scanned in ascending level order and their rooms pooled in that
 * order, which is also the rank used for output ordering. A room id is unique in its storey only
 * (RM9.549): one that repeats on several storeys names no single room, so an intent that writes it bare
 * gets it back in `ambiguous_rooms`, and `L<level>/<id>` (`L1/hall`, `L-1/store`) is how to write and
 * how the output pairs name such a room. That spelling reads any room of a multi-storey plan, takes an id
 * only (never a label) and is case-sensitive; a room whose id does not repeat is printed by the bare id.
 * A shared label is ambiguous even on one storey. Its choices follow level then source order.
 * A room type still picks the first room on each storey, then the lowest storey's, unless
 * several storeys match and one of those rooms has an id that repeats.
 *
 * Nodes stay rooms: a `stair`/`elevator`/
 * `escalator` drawn with the same id on two storeys contributes ONE extra undirected edge
 * per adjacent pair of its storeys, **between the rooms it is boarded in on each of them**
 * (`roomToward`: for a stair or an escalator the room beyond the edge of the end used on that side, not
 * through a solid wall; for a lift the room over its footprint centre). A run
 * boarded in no room on one of the two storeys contributes no edge there, and a run that appears on only one storey
 * contributes nothing at all (that is `W_STAIR_UNMATCHED`).
 */
export function checkGraph(source: string, intent: Record<string, string[]>, opts: AnalyzeOptions = {}): GraphCheck {
  const intentKeys = Object.keys(intent);
  const { ir, levels } = resolvePlan(source, opts);
  if (!ir) {
    return { ok: false, missing_rooms: [...intentKeys], missing_connections: [], extra_connections: [] };
  }
  // Single-storey: the plan IS the building. Multi-storey: pool every storey's rooms in
  // ascending level order, so an intended edge may span floors.
  const storeys: { level?: number; ir: ResolvedPlan }[] = levels.length > 0 ? levels : [{ ir }];
  /** A room is its index here, its rank: the id alone does not tell two storeys' rooms apart. */
  const rooms: { id: string; level: number | undefined }[] = [];
  /** Per storey, its rooms' indices by id; and over the building, every index an id has. */
  const byStorey: Map<string, number>[] = [];
  const byId = new Map<string, number[]>();
  /** All rooms by label, but only the first of each type per storey. */
  const byLabel = new Map<string, number[]>();
  const byType = new Map<string, number[]>();
  const index = (m: Map<string, number[]>, key: string, i: number): void => {
    const matches = m.get(key);
    if (matches) matches.push(i);
    else m.set(key, [i]);
  };
  for (const { level, ir: plan } of storeys) {
    const here = new Map<string, number>();
    byStorey.push(here);
    for (const r of plan.elements) {
      if (r.kind !== "room" || here.has(r.id)) continue;
      const i = rooms.length;
      rooms.push({ id: r.id, level });
      here.set(r.id, i);
      index(byId, r.id, i);
      const label = writtenLabel(r);
      if (label !== undefined) index(byLabel, label.toLowerCase(), i);
      const type = roomTypeForUses(roomUses(r)).toLowerCase();
      const last = byType.get(type)?.at(-1);
      if (last === undefined || rooms[last]!.level !== level) index(byType, type, i);
    }
  }
  const repeats = (i: number): boolean => byId.get(rooms[i]!.id)!.length > 1;
  const onLevel = (i: number): string => `L${rooms[i]!.level}/${rooms[i]!.id}`;
  const shown = (i: number): string => (repeats(i) ? onLevel(i) : rooms[i]!.id);
  const byLevelId = new Map<string, number>(levels.length > 0 ? rooms.map((_, i) => [onLevel(i), i]) : []);

  const missingRooms = new Set<string>();
  // Each label has one list of choices, even if the intent repeats it in many cases.
  // Keep the first spelling for the diagnostic. Exact ids have their own lists.
  const ambiguous = new Map<readonly number[], AmbiguousRoom>();

  // Resolve an intent name → a room's index, or null with the name noted as missing or ambiguous.
  const resolveName = (name: string): number | null => {
    const unclear = (fits: number[]): null => {
      if (!ambiguous.has(fits)) ambiguous.set(fits, { name, write: fits.map(shown) });
      return null;
    };
    const ids = byId.get(name);
    if (ids) return ids.length > 1 ? unclear(ids) : ids[0]!;
    const lower = name.toLowerCase();
    const levelled = byLevelId.get(name);
    // The spelling `ambiguous_rooms` gives must read back as that room, so it goes before a label;
    // one that no repeated id needs goes last, where it can take no name from another room.
    if (levelled !== undefined && repeats(levelled)) return levelled;
    const labelled = byLabel.get(lower);
    const fits = labelled ?? byType.get(lower) ?? (levelled === undefined ? [] : [levelled]);
    if (fits.length === 0) missingRooms.add(name);
    // Never check an edge against an arbitrary room sharing the label.
    if (fits.length > 1 && (labelled || fits.some(repeats))) return unclear(fits);
    return fits[0] ?? null;
  };

  /** Undirected edges, each once, its ends in rank order. */
  type Edges = Map<string, [number, number]>;
  const addEdge = (edges: Edges, a: number | undefined, b: number | undefined): void => {
    if (a === undefined || b === undefined || a === b) return;
    const pair: [number, number] = a <= b ? [a, b] : [b, a];
    edges.set(`${pair[0]},${pair[1]}`, pair);
  };

  const intended: Edges = new Map();
  const self = new Set<number>();
  for (const key of intentKeys) {
    const from = resolveName(key);
    for (const nb of intent[key] ?? []) {
      const to = resolveName(nb);
      if (from === null || to === null) continue;
      // Different spellings can resolve to the same room. Actual adjacency still excludes loops.
      if (from === to) self.add(from);
      else addEdge(intended, from, to);
    }
  }

  // Actual interior adjacency, as the same undirected pairs — per storey, then the
  // cross-storey edges each vertical shaft contributes.
  const actual: Edges = new Map();
  const unreadRooms: ReadonlySet<number>[] = [];
  storeys.forEach(({ ir: p }, s) => {
    if (openRunsStop(p, DEFAULT_TOL)) unreadRooms.push(new Set(byStorey[s]!.values()));
    const pr = p.elements.filter((e): e is RRoom => e.kind === "room");
    const pd = p.elements.filter((e): e is RDoor => e.kind === "door");
    const po = p.elements.filter((e): e is ROpening => e.kind === "opening");
    const graph = buildInputGraph(
      pr,
      pd,
      po,
      DEFAULT_TOL,
      buildDoorAccessGraph(pr, pd, DEFAULT_TOL, undefined, po, openRunsOf(p, DEFAULT_TOL), storeyGroundOf(p)),
    );
    const here = byStorey[s]!;
    for (const a of Object.keys(graph)) for (const b of graph[a] ?? []) addEdge(actual, here.get(a), here.get(b));
  });
  if (levels.length > 0) {
    const storeyOf = new Map(levels.map((l, s) => [l.level, byStorey[s]!]));
    const roomAt = (stop: VerticalStop, side: "below" | "above"): number | undefined => {
      const id = roomToward(stop, side);
      return id === null ? undefined : storeyOf.get(stop.level)?.get(id);
    };
    for (const c of verticalConnections(levels.map((l) => ({ level: l.level, ir: l.ir })))) {
      // One edge per ADJACENT pair of the shaft's storeys: a lift serving 1/2/3 links
      // 1–2 and 2–3, never 1–3 (you pass through the intervening floor's room).
      for (let i = 1; i < c.stops.length; i++)
        addEdge(actual, roomAt(c.stops[i - 1]!, "above"), roomAt(c.stops[i]!, "below"));
    }
  }

  /** The edges of `a` that `b` lacks, in rank order. */
  const lacking = (a: Edges, b: Edges): [number, number][] =>
    [...a]
      .filter(([k]) => !b.has(k))
      .map(([, pair]) => pair)
      .sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  /** As the ids the output prints. */
  const named = (pairs: [number, number][]): [string, string][] => pairs.map(([x, y]) => [shown(x), shown(y)]);
  const isUnread = (pair: [number, number]): boolean => unreadRooms.some((s) => pair.every((i) => s.has(i)));
  const absent = lacking(intended, actual);
  const missing = named(absent.filter((p) => !isUnread(p)));
  const unread = named(absent.filter(isUnread));
  const extra = named(lacking(actual, intended));

  return {
    ok:
      missingRooms.size === 0 &&
      ambiguous.size === 0 &&
      self.size === 0 &&
      missing.length === 0 &&
      extra.length === 0 &&
      unread.length === 0,
    missing_rooms: [...missingRooms],
    ...(ambiguous.size > 0 ? { ambiguous_rooms: [...ambiguous.values()] } : {}),
    ...(self.size ? { self_connections: Array.from(self, shown) } : {}),
    missing_connections: missing,
    extra_connections: extra,
    ...(unread.length > 0 ? { unread_connections: unread } : {}),
  };
}
