/**
 * The lock check (preview-and-remodel card B1, decision D6): `impact(before, after, { lock })`
 * and `arch impact --against old.arch --lock <id,…>`. A lock names elements that must not
 * change between two versions of a plan; it is checked, never written in the source (no
 * syntax: `keep locked` is parked, card B2).
 *
 * **Named before locked.** A lock names an element by the `id=` its author wrote. An assigned
 * id (`room_3`, `window_2`) is positional: it shifts when a statement is inserted ahead of it
 * (PS0.23), so a lock on it could follow another element. Such a lock, and one naming no
 * element `impact` compares, is refused with `E_LOCK_UNNAMED`, and the hint says to write `id=`.
 *
 * **What a violation is.** Losing or gaining the written id takes precedence over a paired
 * change row. For an id on both sides use the lowest storey's non-derived row when present.
 * A new label alone is harmless on a room, a furniture piece, an outdoor surface and a route,
 * and it hides nothing: every other resolved field is still compared, so a lock's verdict is
 * the one the same edit gets with the label left as it was. A plugin's element is compared by
 * all its fields. With no actionable row, impact checks the locked element itself: a wall can
 * move within diff's tolerance, change height, or change its material or hatch, and an opening or a placed element can turn in
 * place. Hosted openings are separate from their wall. Each violation carries the spans on the
 * sides that exist.
 *
 * **Another rule is a change** (RM9.917). An element that stands where it stood is a violation when the
 * clause that places it says something else (`at center` → `at 2000 from start`, `at (4000,0)` → `right-of a`),
 * also when the `place` round it does, or when a name that clause reads is given by another expression
 * (`let HALF = 2000` → `W / 2`). `src/analyze/placement-rule.ts` says which two writings are one rule.
 * The plain row-only {@link checkLocks} is given no rules and reads none.
 *
 * Pure, synchronous, deterministic. After indexing the rows, each locked id costs map
 * lookups and at most a linear comparison of that element's geometry and fields.
 * Its points, and a plugin's whole value, are charged to the step meter before they are compared.
 */

import { an } from "./article.js";
import { chargeSteps, withStepMeter } from "./expr.js";
import { near as suggestions } from "./opening-measure.js";
import { keyOf, reservePluginValue, sameFingerprint } from "./id-deltas.js";
import { asideDetail, geometryChange, pieceDetail } from "./impact-geometry.js";
import type { ResolvedElement, RRoom } from "./ir.js";
import { roomAsRewritten } from "./room-rewriting.js";
import type { Span } from "./diagnostics.js";

/** Where an element's statement stands on one side: its UTF-16 span, in `file` when imported. */
export interface LockSpan {
  span: [number, number];
  /** The imported module the span is measured in; absent for the plan's own file. */
  file?: string;
}

/** One locked element that changed. */
export interface LockViolation {
  code: "E_LOCKED_ELEMENT_CHANGED";
  /** The locked id. */
  id: string;
  kind: string;
  change: "moved" | "resized" | "rehosted" | "rethickened" | "swing" | "changed" | "vanished" | "appeared" | "reshaped";
  /** How it changed, as `impact` phrases it (`moved 100 mm right`, `swing in → out`). */
  detail: string;
  message: string;
  /** Its statement on the before side; absent when it appeared. */
  before?: LockSpan;
  /** Its statement on the after side; absent when it vanished. */
  after?: LockSpan;
}

/** One lock that cannot be checked. */
export interface LockRefusal {
  code: "E_LOCK_UNNAMED";
  id: string;
  message: string;
  hint: string;
  /** The element the name resolves to on each side, when it resolves to one. */
  before?: LockSpan;
  after?: LockSpan;
}

/** `ImpactReport.lock`: present only when a lock was asked for. */
export interface ImpactLock {
  /** Checked, with no violation and no refusal. */
  ok: boolean;
  /** Both sides resolved and the comparison completed within its step budget. */
  checked: boolean;
  /** The locked ids, deduplicated, in the order given. */
  locked: string[];
  /** Checked ids also present above the lowest storey. Those upper occurrences were not checked. */
  lowest_only?: string[];
  violations: LockViolation[];
  refused: LockRefusal[];
}

/** One element of one side as the lock reads it. */
export interface LockElement {
  kind: string;
  /** The author wrote its `id=` (an assigned positional id is false). */
  written: boolean;
  span?: LockSpan;
  /** A door's `hinge`/`swing`, as `<hinge> <swing>`. */
  swing?: string;
}

/** One side: the lowest storey's elements and authored walls by id, and all ids on higher
 *  storeys, including those that also occur on the lowest. */
export interface LockSide {
  elements: ReadonlyMap<string, LockElement>;
  upper: ReadonlySet<string>;
}

/** @internal Only impact has resolved bodies. The public row-only check still accepts plain sides. */
export interface ResolvedLockElement extends LockElement {
  resolved?: ResolvedElement;
  /** A plugin made it: its fields are its author's, `label` included. */
  plugin?: true;
}

export interface ResolvedLockSide extends LockSide {
  elements: ReadonlyMap<string, ResolvedLockElement>;
}

/** @internal How the placement rule of an element on both sides changed (RM9.917), as its row says it. */
type RuleOf = (before: ResolvedElement, after: ResolvedElement) => string | undefined;

/** The part of an `ImpactChange` the lock reads. */
interface ChangeLike {
  id?: string;
  kind: string;
  derived?: true;
  change: string;
  detail: string;
}

/** `a,b , c,a` → `["a", "b", "c"]`: split on commas, trimmed, empties dropped, first wins. */
export function parseLockList(text: string): string[] {
  return [...new Set(text.split(",").map((s) => s.trim()))].filter((s) => s !== "");
}

/** A span as the lock reports it. */
export function lockSpanOf(span: Span | undefined, file: string | undefined): LockSpan | undefined {
  if (!span) return undefined;
  return { span: [span.start, span.end], ...(file !== undefined ? { file } : {}) };
}

const word = (kind: string): string => (kind === "walls" ? "wall" : kind);

/** The core kinds whose `label` is a name: printed, and read by nothing the lock guards. */
const NAMED: ReadonlySet<string> = new Set(["room", "furniture", "outdoor", "route"]);

/** Whether two versions of an element differ in nothing but `label`, by the same reading of the
 *  resolved fields as impact's own rows. Charged for the points it reads before reading them. */
function sameButLabel(a: ResolvedLockElement, b: ResolvedLockElement): boolean {
  if (a.kind !== b.kind) return false;
  const [p, q] = [a, b].map((side) => {
    const e = side.resolved as ResolvedElement & { poly?: unknown[]; edges?: unknown[]; points?: unknown[] };
    if (side.plugin) reservePluginValue(e);
    else chargeSteps(1 + (e.poly?.length ?? 0) + (e.edges?.length ?? 0) + (e.points?.length ?? 0));
    // A room's ring as every rewriting reads it (PS0.22): written another way is no change of the room.
    const read = e.kind === "room" && !side.plugin ? roomAsRewritten(e as RRoom) : e;
    return keyOf({ ...read, label: undefined }, side.plugin === true);
  });
  return sameFingerprint(p!, q!, a.plugin || b.plugin);
}

/** A piece's written `clear` and `facing` and whether a route is shown, which a new label's row hides. */
function asideChange(a: ResolvedLockElement, b: ResolvedLockElement): string | undefined {
  const [p, q] = [a.resolved, b.resolved];
  if (a.plugin || b.plugin || !p || !q) return undefined;
  if (p.kind === "furniture" && q.kind === "furniture") return pieceDetail(p, q) || undefined;
  return p.kind === "route" ? asideDetail(p, q) || undefined : undefined;
}

/** The change of an id on both sides: its row, or what the row leaves out or a new label hides. */
function changeOf(
  row: ChangeLike | undefined,
  a: ResolvedLockElement,
  b: ResolvedLockElement,
): ChangeLike | ReturnType<typeof geometryChange> {
  const relabeled = row?.change === "relabeled";
  if (!a.resolved || !b.resolved) return relabeled ? undefined : row;
  // Impact's "changed" row does not say what changed: a new label alone gives one too, except
  // on a room, whose "relabeled" row in turn does not say what else changed.
  const named = NAMED.has(b.kind) && !a.plugin && !b.plugin;
  const labelOnly = relabeled || (row?.change === "changed" && named) ? sameButLabel(a, b) : false;
  if (row && !relabeled && !labelOnly) return row;
  const moved = geometryChange(a.resolved, b.resolved);
  return moved ?? (relabeled && !labelOnly ? { kind: b.kind, change: "changed", detail: "changed" } : undefined);
}

/**
 * Check `ids` between two sides. A side is null when it did not resolve: nothing is compared
 * then (`checked: false`), so the lock is not `ok`.
 */
export function checkLocks(
  ids: readonly string[],
  before: LockSide | null,
  after: LockSide | null,
  changed: readonly ChangeLike[],
  rule?: RuleOf,
): ImpactLock {
  // An independent meter for the extra geometry scans. Never certify a partial comparison.
  const result = withStepMeter(0, () => compareLocks(ids, before, after, changed, rule));
  return "value" in result ? result.value : compareLocks(ids, null, null, []);
}

function compareLocks(
  ids: readonly string[],
  before: ResolvedLockSide | null,
  after: ResolvedLockSide | null,
  changed: readonly ChangeLike[],
  rule?: RuleOf,
): ImpactLock {
  const locked = [...new Set(ids)];
  /** Both sides' elements, for a did-you-mean: made once, and only for a name neither side has. */
  let names: Map<string, ResolvedLockElement> | undefined;
  const out: ImpactLock = {
    ok: false,
    checked: before !== null && after !== null,
    locked,
    violations: [],
    refused: [],
  };
  if (!before || !after) return out;
  const byId = new Map<string, ChangeLike>();
  for (const c of changed) if (c.id !== undefined && c.derived !== true) byId.set(c.id, c);
  for (const id of locked) {
    const a = before.elements.get(id);
    const b = after.elements.get(id);
    const spans = { ...(a?.span ? { before: a.span } : {}), ...(b?.span ? { after: b.span } : {}) };
    if (!a && !b) {
      const upper = before.upper.has(id) || after.upper.has(id);
      if (!upper) names ??= new Map([...before.elements, ...after.elements]);
      const near = names && !upper ? suggestions()?.hint(id, names, ([k, e]) => [e.written && k]) : undefined;
      out.refused.push({
        code: "E_LOCK_UNNAMED",
        id,
        message: upper
          ? `The lock "${id}" names an element above the lowest storey, which a lock does not check.`
          : `The lock "${id}" names no element in either version of the plan.`,
        hint: upper
          ? "Lock elements of the lowest storey."
          : `${near ? `${near} ` : ""}A lock names an element by the id= written on it: write id=${id} on the element you mean, or lock an id the plan writes.`,
      });
      continue;
    }
    const auto = (a && !a.written) || (b && !b.written);
    if (auto) {
      const kind = word((b ?? a)!.kind);
      out.refused.push({
        code: "E_LOCK_UNNAMED",
        id,
        message: `The lock "${id}" names ${an(kind)} whose id was assigned, not written: an assigned id shifts when a statement is inserted ahead of it or the rooms around it change, so the lock could follow another ${kind}.`,
        hint: `Write an id on the ${kind} in both versions (e.g. id=entry) and lock that name.`,
        ...spans,
      });
      continue;
    }
    if (before.upper.has(id) || after.upper.has(id)) {
      out.lowest_only ??= [];
      out.lowest_only.push(id);
    }
    // A change row can follow a renamed room by label. A lock follows only its written id.
    const oneSided = !a ? "added" : !b ? "removed" : undefined;
    const row = byId.get(id);
    const aside = oneSided ? undefined : asideChange(a!, b!);
    let c: ChangeLike | ReturnType<typeof changeOf> = oneSided
      ? { kind: (a ?? b)!.kind, change: oneSided, detail: oneSided }
      : (changeOf(row, a!, b!) ?? (aside ? { kind: b!.kind, change: "changed", detail: aside } : undefined));
    if (!c && rule && a?.resolved && b?.resolved) {
      // Where it stood, and put there by something else: the next edit can part the two.
      const detail = rule(a.resolved, b.resolved);
      if (detail) c = { kind: b.kind, change: "changed", detail };
    }
    if (!c) continue;
    const kind = word((b ?? a)!.kind);
    const swung = a?.swing !== undefined && b?.swing !== undefined && a.swing !== b.swing;
    const swingPhrase = swung ? `swing ${a!.swing} → ${b!.swing}` : "";
    const change: LockViolation["change"] =
      c.change === "added"
        ? "appeared"
        : c.change === "removed"
          ? "vanished"
          : c.change === "changed" && c.detail === "changed" && swung
            ? "swing"
            : (c.change as LockViolation["change"]);
    const detail =
      change === "vanished"
        ? "vanished"
        : change === "appeared"
          ? "appeared"
          : change === "swing"
            ? swingPhrase
            : swung
              ? `${c.detail}; ${swingPhrase}`
              : aside && !c.detail.endsWith(aside)
                ? `${c.detail}; ${aside}`
                : c.detail;
    out.violations.push({
      code: "E_LOCKED_ELEMENT_CHANGED",
      id,
      kind: c.kind,
      change,
      detail,
      message: `Locked ${kind} "${id}" ${detail}.`,
      ...spans,
    });
  }
  out.ok = out.violations.length === 0 && out.refused.length === 0;
  return out;
}
