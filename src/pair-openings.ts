/**
 * Doors, windows and cased openings with no written id, paired by the place they stand (RM9.509), for
 * `impact` and `diffPlans` alike (RM9.575). What only an order pairs is marked `by_number`.
 * The step meter pays for comparing the openings of `diffPlans`' two sides, a plugin's values included,
 * before their keys are built; when it runs out, whatever is on both sides counts as different.
 */
import type { StatementIndex } from "./analyze/depends.js";
import { chargeSteps, withStepMeter } from "./expr.js";
import {
  asDrawn,
  elementKey,
  type IdDeltas,
  idDeltas,
  idWritten,
  reservePluginValue,
  sameFingerprint,
} from "./id-deltas.js";
import type { ResolvedElement, ResolvedLevel, ResolvedPlan, ROpening } from "./ir.js";
import { isPluginElement } from "./ir/side-tables.js";
import type { PlanNode } from "./ast.js";

/** What the pairing reads of one storey of one side. */
export interface OpeningSide {
  ir: ResolvedPlan | null;
  index?: StatementIndex;
  /** The kind of each id, walls included: the first of a repeated one. */
  kind: ReadonlyMap<string, string>;
  /** The kinds a plugin replaced. */
  pluginKinds: ReadonlySet<string>;
}

/** The part of a change row the mark is decided by. */
interface NumberedRow {
  id?: string;
  derived?: true;
  change: string;
  by_number?: true;
}

/** What a report says of the kinds with a `by_number` row; undefined without one. */
export function numberedNote(rows: readonly { kind: string; by_number?: true }[]): string | undefined {
  const kinds = ["door", "window", "opening", "outdoor"].filter((k) => rows.some((c) => c.by_number && c.kind === k));
  return kinds.length > 0
    ? `(each ${kinds.join(", ")} with no id= that nothing else tells apart is paired by the order written: a row above may compare two different ones; write id= on them, or see Automatic ids)`
    : undefined;
}

/** The private key of a before-side element whose id another took. */
export const removedKey = (id: string): string => `removed\u0000${id}`;

export type PlainOpening = Extract<ResolvedElement, { kind: "door" | "window" | "opening" | "outdoor" }>;
export type IdRow = Exclude<IdDeltas, { status: string }>[number];

/** `id_deltas` by storey and old id; undefined when it settles nothing. Linear in its rows. */
export function idRows(
  deltas: IdDeltas | undefined,
): ((level: number | null) => ReadonlyMap<string, IdRow>) | undefined {
  if (deltas && !Array.isArray(deltas)) return undefined;
  const byLevel = new Map<number | null, Map<string, IdRow>>();
  for (const d of deltas ?? []) {
    const on = byLevel.get(d.level) ?? new Map<string, IdRow>();
    byLevel.set(d.level, on.set(d.before, d));
  }
  return (level) => byLevel.get(level) ?? new Map();
}

/** How {@link pairOpenings} paired the doors, windows and cased openings of one storey. */
export interface OpeningMatch {
  /** Before id to after id, or to `null` for one that is gone: only those that do not pair by their id. */
  moves: Map<string, string | null>;
  /** The rows that only an order pairs, by {@link rowKey}, each with its kind and instance. */
  guessed: Map<string, string>;
  partner: Map<PlainOpening, PlainOpening>;
  /** The openings of each side that no written id of another kind stands for. */
  placed: { before: PlainOpening[]; after: PlainOpening[] };
}

/** A row's own key: a removed opening's old number can also be the new number of another row. */
export const rowKey = (id: string, removed: boolean): string => (removed ? removedKey(id) : id);

/** A plugin's own door, window or cased opening on either side: it pairs by number (RM9.509). */
const pluginKind = (A: OpeningSide, B: OpeningSide, kind: string): boolean =>
  A.pluginKinds.has(kind) || B.pluginKinds.has(kind);

/** The openings a statement of their own makes: an `open between` pairs as the diff says. With `outdoor`,
 *  the outdoor surfaces too: `impact` pairs them the same way, and `diffPlans` has no row for one. */
function plainOpenings(s: OpeningSide, other: OpeningSide, outdoor: boolean): PlainOpening[] {
  return ((s.ir?.elements ?? []) as ResolvedElement[]).filter(
    (e): e is PlainOpening =>
      (e.kind === "door" ||
        e.kind === "window" ||
        (outdoor && e.kind === "outdoor") ||
        (e.kind === "opening" && !(e as ROpening)._derived)) &&
      !pluginKind(s, other, e.kind),
  );
}

/**
 * Pair the doors, windows and cased openings with no written id as `id_deltas` does (RM9.509). An id with no row there kept its element, and a
 * `matched` one has a new number. What it leaves `undecided` pairs in the order written, among
 * the openings of its kind and instance that are left (no guess where one is left on each side); where it matched none of these, by number as before.
 * With `outdoor`, outdoor surfaces with no written id pair by the same rule (RM2.3).
 * So does a group where an automatic number on one side is another kind's id on the other. `rows` undefined: nothing was compared.
 * Linear in the elements.
 */
export function pairOpenings(
  A: OpeningSide,
  B: OpeningSide,
  rows: ReadonlyMap<string, IdRow> | undefined,
  outdoor = false,
): OpeningMatch | undefined {
  if (!rows) return undefined;
  const groups = new Map<string, { a: PlainOpening[]; b: PlainOpening[] }>();
  const [before, after] = [plainOpenings(A, B, outdoor), plainOpenings(B, A, outdoor)];
  for (const [side, es] of [
    ["a", before],
    ["b", after],
  ] as const)
    for (const e of es) {
      const series = `${e.kind}\u0000${e._instance ?? ""}`;
      const g = groups.get(series) ?? { a: [], b: [] };
      groups.set(series, g);
      g[side].push(e);
    }
  // A written id that names another kind of element now, or an `open between`, is still that id: it pairs by it,
  // as a lock does.
  const kindAfter = new Map(after.map((e) => [e.id, e.kind]));
  const otherKind = (e: PlainOpening): boolean =>
    idWritten(e, A.index) && B.kind.has(e.id) && kindAfter.get(e.id) !== e.kind;
  // A finding on such an id is compared by it on both sides, and so is one on an id that named such an element
  // before. Read here, while the before side has its own ids.
  const ids = new Set(before.map((e) => e.id));
  const byName = new Set([
    ...before.filter(otherKind).map((e) => e.id),
    ...after.filter((e) => A.kind.has(e.id) && !ids.has(e.id)).map((e) => e.id),
  ]);
  const partner = new Map<PlainOpening, PlainOpening>();
  const guessed = new Map<string, string>();
  const moves = new Map<string, string | null>();
  for (const [series, { a, b }] of groups) {
    const free = new Map(b.map((e) => [e.id, e]));
    const pair = (x: PlainOpening, y: PlainOpening): void => {
      partner.set(x, y);
      free.delete(y.id);
    };
    const [mine, theirs] = [new Set(a.map((e) => e.id)), new Set(b.map((e) => e.id))];
    /** Whether the id named another kind of element before, and whether it names one now. */
    const was = (e: PlainOpening): boolean => !mine.has(e.id) && A.kind.has(e.id);
    const becomes = (e: PlainOpening): boolean => !theirs.has(e.id) && B.kind.has(e.id);
    const matched = a.flatMap((e) => {
      const row = rows.get(e.id);
      return row?.status === "matched" ? [[e, row.after] as const] : [];
    });
    const targets = new Set(matched.map(([, id]) => id));
    const follow =
      matched.length > 0 &&
      matched.every(([, id]) => free.has(id)) &&
      b.every((e) => !was(e) || (idWritten(e, B.index) && !targets.has(e.id))) &&
      a.every((e) => !becomes(e) || idWritten(e, A.index));
    if (follow) for (const [e, id] of matched) pair(e, free.get(id)!);
    for (const e of a) if (!rows.has(e.id) && free.has(e.id)) pair(e, free.get(e.id)!);
    // By its id where either side wrote it, and where nothing in the group has a new number.
    let left = a.filter((e) => !partner.has(e) && (!follow || rows.get(e.id)?.status !== "removed"));
    const open = left.length > 0;
    // Where one is left on each side there is no other to take it for.
    const lone = left.length === 1 && free.size === 1;
    const guess = (x: PlainOpening, y: PlainOpening): void => {
      pair(x, y);
      if (!lone) guessed.set(rowKey(y.id, false), series);
    };
    for (const e of left) {
      const y = free.get(e.id);
      if (y && (!follow || idWritten(e, A.index) || idWritten(y, B.index))) guess(e, y);
    }
    left = left.filter((e) => !partner.has(e));
    if (follow) {
      const next = [...free.values()].filter((e) => !idWritten(e, B.index));
      const numbered = left.filter((e) => !idWritten(e, A.index));
      for (let i = 0; i < Math.min(numbered.length, next.length); i++) guess(numbered[i]!, next[i]!);
    }
    // Where nothing is re-keyed, a number that is a written id of another kind now has one row for both.
    for (const e of left)
      if (!partner.has(e)) {
        const shared = !follow && B.kind.has(e.id) && !idWritten(e, A.index);
        guessed.set(rowKey(e.id, !shared), series);
      }
    if (open)
      for (const e of free.values()) if (!was(e) || !idWritten(e, B.index)) guessed.set(rowKey(e.id, false), series);
    if (follow)
      for (const e of a) {
        const to = partner.get(e)?.id ?? null;
        if (to !== e.id && !(to === null && otherKind(e))) moves.set(e.id, to);
      }
  }
  const placed = (es: PlainOpening[]) => es.filter((e) => !byName.has(e.id));
  return { moves, guessed, partner, placed: { before: placed(before), after: placed(after) } };
}

/**
 * Mark the rows of the openings that only an order pairs (RM9.491): those `id_deltas` leaves undecided, when at
 * least one that is on both sides has a row. Without `match`, and for a plugin's own kind, nothing was compared
 * by place, and the mark goes to the openings with no written id where the sides use other numbers for that kind
 * within one instance, as when one was added or taken away. Linear in the elements.
 */
export function markNumbered(
  A: OpeningSide,
  B: OpeningSide,
  changed: readonly NumberedRow[],
  match: OpeningMatch | undefined,
): void {
  if (match) {
    const seriesOf = (c: NumberedRow) =>
      c.id === undefined || c.derived ? undefined : match.guessed.get(rowKey(c.id, c.change === "removed"));
    const rows = new Set<string | undefined>();
    for (const c of changed) if (c.change !== "added" && c.change !== "removed") rows.add(seriesOf(c));
    for (const c of changed) {
      const series = seriesOf(c);
      if (series !== undefined && rows.has(series)) c.by_number = true;
    }
  }
  const numbers = (s: OpeningSide): Map<string, string> => {
    const out = new Map<string, string>();
    for (const e of (s.ir?.elements ?? []) as ResolvedElement[])
      if ((e.kind === "door" || e.kind === "window" || e.kind === "opening") && !idWritten(e, s.index))
        if ((e.kind !== "opening" || !e._derived) && (!match || pluginKind(A, B, e.kind)))
          out.set(e.id, `${e.kind}\u0000${e._instance ?? ""}`);
    return out;
  };
  const [was, now] = [numbers(A), numbers(B)];
  const shifted = new Set<string>();
  for (const [x, y] of [
    [was, now],
    [now, was],
  ] as const)
    for (const [id, series] of x) if (y.get(id) !== series) shifted.add(series);
  const seriesOf = (c: NumberedRow) =>
    c.id === undefined || c.derived ? undefined : (now.get(c.id) ?? was.get(c.id) ?? undefined);
  const guessed = new Set<string | undefined>();
  for (const c of changed) {
    const series = seriesOf(c);
    if (series !== undefined && shifted.has(series) && c.change !== "added" && c.change !== "removed")
      guessed.add(series);
  }
  if (guessed.size === 0) return;
  for (const c of changed) {
    const series = seriesOf(c);
    if (series !== undefined && guessed.has(series)) c.by_number = true;
  }
}

/** No row of an opening reads how the furniture paired, so {@link placedOpenings} neither pairs it nor pays for it. */
const NO_FURNITURE: NonNullable<Parameters<typeof idDeltas>[2]> = {
  partner: new Map(),
  groups: new Map(),
  written: () => undefined,
  loops: { value: { a: new Map(), b: new Map() } },
};

/** One side of a {@link placedOpenings}: its resolve, and the index of its statements. */
interface Resolve {
  ir: ResolvedPlan | null;
  levels: readonly ResolvedLevel[];
  plan?: PlanNode;
}

const isOpening = (e: ResolvedElement): e is PlainOpening =>
  e.kind === "door" || e.kind === "window" || (e.kind === "opening" && !e._derived);

function openingSide({ ir }: Resolve, index: StatementIndex | undefined): OpeningSide {
  const kind = new Map<string, string>();
  const pluginKinds = new Set<string>();
  for (const e of (ir?.elements ?? []) as ResolvedElement[]) {
    if (e.kind === "walls" || e.kind === "wall" || kind.has(e.id)) continue;
    kind.set(e.id, e.kind);
    if (index?.plugin(e.kind)) pluginKinds.add(e.kind);
  }
  for (const w of ir?.walls ?? []) if (!kind.has(w.id)) kind.set(w.id, "wall");
  return { ir, index, kind, pluginKinds };
}

/**
 * The same pairing for `diffPlans` (RM9.575), which has no private keys to move: the lowest storeys' openings,
 * and how to mark the rows made from it. Undefined when every opening has a written id, and then nothing here
 * was paid for. Linear in the elements beside `id_deltas`' own passes, which its step meter bounds.
 */
export function placedOpenings(
  a: Resolve,
  b: Resolve,
  indexOf: (side: Resolve) => StatementIndex | undefined,
):
  | {
      moves: ReadonlyMap<string, string | null>;
      mark: (rows: ({ id: string; kind: string } & NumberedRow)[]) => void;
    }
  | undefined {
  const openings = ({ ir }: Resolve) => ((ir?.elements ?? []) as ResolvedElement[]).filter(isOpening);
  const [before, after] = [openings(a), openings(b)];
  // The resolver flags a written id of a door or a window; a cased opening's is on its statement.
  if (![...before, ...after].some((e) => (e as { _idAuthored?: boolean })._idAuthored !== true)) return undefined;
  const [ia, ib] = [indexOf(a), indexOf(b)];
  if (before.every((e) => idWritten(e, ia)) && after.every((e) => idWritten(e, ib))) return undefined;
  const [A, B] = [openingSide(a, ia), openingSide(b, ib)];
  // `impact` compares the lowest storeys by place only under one number.
  const lowest = (s: Resolve) => s.levels.filter((l) => l.ir === s.ir);
  const [low, high] = [lowest(a), lowest(b)];
  const same = low[0]?.level === high[0]?.level;
  const rows = same
    ? idRows(idDeltas({ ...a, levels: low, index: ia }, { ...b, levels: high, index: ib }, NO_FURNITURE))
    : undefined;
  const match = pairOpenings(A, B, rows?.(low[0]?.level ?? null));
  const moves = match?.moves ?? new Map<string, string | null>();
  const mark = (made: ({ id: string; kind: string } & NumberedRow)[]): void => {
    // `impact` has a row for whatever differs, as a door that slid along its wall. The mark is decided by those
    // rows too, so that both say it of the same openings.
    const byId = new Map(after.map((e) => [e.id, e]));
    const own = (e: PlainOpening, s: OpeningSide, id: string): string => {
      const plugin = s.pluginKinds.has(e.kind);
      if (plugin || isPluginElement(e)) reservePluginValue(e);
      else chargeSteps(32);
      const { host: _host, ...rest } = { ...(plugin ? e : asDrawn(e)), id } as typeof e & { host?: unknown };
      return elementKey((plugin || isPluginElement(e) ? { ...e, id } : rest) as ResolvedElement, plugin);
    };
    const differ: NumberedRow[] = [];
    const read = withStepMeter(0, () => {
      for (const e of before) {
        const to = moves.get(e.id);
        const y = to === null ? undefined : byId.get(to ?? e.id);
        if (y && y.kind === e.kind && !sameFingerprint(own(e, A, y.id), own(y, B, y.id), pluginKind(A, B, e.kind)))
          differ.push({ id: y.id, change: "changed" });
      }
    });
    // Out of steps: whatever is on both sides may differ.
    if ("signal" in read) for (const e of after) differ.push({ id: e.id, change: "changed" });
    // One row of `impact` stands for a number that is now the written id of another kind: here it is gone, and
    // the other one, whose id is written, was added.
    const gone = (r: { id: string; change: string }) =>
      r.change === "removed" && B.kind.has(r.id) && !moves.has(r.id) && !match?.guessed.has(rowKey(r.id, true));
    const written = new Set(after.filter((e) => idWritten(e, ib)).map((e) => e.id));
    // The same row the other way round: a number that was the written id of another kind.
    const came = (r: { id: string; kind: string; change: string }) =>
      r.change === "added" && !written.has(r.id) && (A.kind.get(r.id) ?? r.kind) !== r.kind;
    const shown = made.filter((r) => !(r.change === "added" && A.kind.has(r.id) && written.has(r.id)));
    const asked = shown.map((r): NumberedRow => ({ id: r.id, change: gone(r) || came(r) ? "changed" : r.change }));
    markNumbered(A, B, [...differ, ...asked], match);
    asked.forEach((x, i) => {
      if (x.by_number) shown[i]!.by_number = true;
    });
  };
  return { moves, mark };
}
