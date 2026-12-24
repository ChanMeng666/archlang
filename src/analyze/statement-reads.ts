/**
 * What one statement's resolution reads: names, ids and axis labels. The resolver's AF3 sweep
 * ({@link statementReadIds}) and `describe --facts depends` (`depends.ts`, whose header says what
 * each id is) read it here. Apart from the fact itself (card RM9.500), which no compile computes.
 */

import type { Statement } from "../ast.js";
import { nonElementKind } from "../elements/facets.js";
import { BUILTIN_NAMES } from "../builtins.js";
import { exprChildren, statementReads } from "../cursor.js";
import type { Expr } from "../expr.js";
import type { ElementDef } from "../registry.js";
import { axisRead, splitDatum } from "../room-datums.js";

/** What one statement reads, in its own frame. */
export interface Reads {
  names: ReadonlySet<string>;
  ids: ReadonlySet<string>;
  axes: ReadonlySet<string>;
  /** The ids a plugin declared (`ElementReads.ids`), checked against the storey's elements. */
  declared?: readonly string[];
}

const BUILTINS: ReadonlySet<string> = new Set(BUILTIN_NAMES);

/** The names an expression reads (minus those its own function literals bind), and the rooms
 *  of the datums it reads. */
export function walkExprs(exprs: readonly Expr[], names: Set<string>, ids: Set<string>, axes?: Set<string>): void {
  /** The names a function literal around the node binds, each with how many literals bind it. */
  const bound = new Map<string, number>();
  const go = (e: Expr): void => {
    if (e.t === "ref") {
      const axis = axisRead(e.name);
      const d = e.name.includes(".") ? splitDatum(e.name) : undefined;
      if (axis !== undefined) axes?.add(axis);
      else if (d) ids.add(d.room);
      else if (!bound.has(e.name)) names.add(e.name);
    } else if (e.t === "call" && !BUILTINS.has(e.callee) && !bound.has(e.callee)) names.add(e.callee);
    // A function literal's parameters are bound inside it: counted in and out, never copied, so
    // nested literals cost their own parameters only (RM9.287).
    const params = e.t === "fnlit" ? e.params : [];
    for (const p of params) bound.set(p, (bound.get(p) ?? 0) + 1);
    for (const c of exprChildren(e)) go(c);
    for (const p of params) {
      const n = bound.get(p)! - 1;
      if (n === 0) bound.delete(p);
      else bound.set(p, n);
    }
  };
  for (const e of exprs) go(e);
}

/** The room of a dotted `<room>.<edge>` written outside an expression. */
const datumRoom = (name: string | undefined, ids: Set<string>): void => {
  const d = name !== undefined ? splitDatum(name) : undefined;
  if (d) ids.add(d.room);
};

/** What `s` reads: `plugin`'s declared `reads` when its kind has a plugin def, else the core's
 *  own reading; `undefined` when nothing proves it, `null` when it is malformed
 *  (`statementReads`). */
export function readsOf(s: Statement, plugin?: ElementDef): Reads | null | undefined {
  const r = statementReads(s, plugin);
  if (!r) return r;
  const names = new Set<string>();
  const ids = new Set<string>(r.ids);
  const axes = new Set<string>();
  walkExprs(r.exprs, names, ids, axes);
  if (plugin) return { names, ids, axes, declared: r.ids };
  switch (s.kind) {
    case "room":
      if (s.rel) ids.add(s.rel.ref);
      break;
    case "wall":
      if (s.relation?.kind === "between") ids.add(s.relation.a.id).add(s.relation.b.id);
      else if (s.relation) for (const r of s.relation.rooms) ids.add(r.id);
      break;
    case "door":
    case "window":
    case "opening": {
      datumRoom(s.attach?.wall, ids);
      for (const pos of [s.attach?.pos, "between" in s ? s.between?.pos : undefined]) {
        if (pos?.kind === "from" && "datum" in pos.from) datumRoom(pos.from.datum, ids);
        if (pos?.kind === "axis") axes.add(pos.label);
      }
      if ("between" in s && s.between) ids.add(s.between.a.id).add(s.between.b.id);
      if (s.kind === "door" && s.swingInto !== undefined) ids.add(s.swingInto);
      if (s.kind === "door" && s.landing) ids.add(s.landing.stair);
      break;
    }
    case "furniture":
      datumRoom(s.againstEdge?.edge, ids);
      if (s.against?.segmentSelect?.kind === "containing") datumRoom(s.against.segmentSelect.edge, ids);
      if (s.facing) ids.add(s.facing.target);
      // `in <room>` places a room-relative piece, and picks an `against wall` piece's face
      // when no `side` is written; on an `at (x,y)` piece it only says whose it is.
      if (s.room !== undefined && (s.place || (s.against && s.against.side === undefined))) ids.add(s.room);
      break;
    case "dim":
      if (s.curve) {
        ids.add(s.curve.ref);
        if (s.curve.segmentSelect?.kind === "containing") datumRoom(s.curve.segmentSelect.edge, ids);
      }
      break;
    // These read nothing beyond their expressions.
    case "column":
    case "stair":
    case "elevator":
    case "escalator":
    case "roof":
    case "void":
    case "outdoor":
    case "fence":
    case "walls":
    case "section":
    case "route":
      break;
    // A roof window reads the roof it names (`roof <id>`); one found by its centre names none.
    case "roof_window":
      if (s.roof !== undefined) ids.add(s.roof);
      break;
    default:
      nonElementKind(s.kind);
  }
  return { names, ids, axes };
}

/** The ids one statement's resolution reads (its `on`, before namespacing), for the resolver's
 *  AF3 sweep: a statement that reads an element dropped for the error value goes with it.
 *  `plugin` is its kind's plugin def (`pluginDefOf`): one that declares no `reads`, or a
 *  malformed one, names no id the sweep can prove, so the sweep takes none with it (AF27); nor
 *  does one whose declared id names nothing, which the sweep checks against the storey. */
export function statementReadIds(s: Statement, plugin?: ElementDef): ReadonlySet<string> {
  return readsOf(s, plugin)?.ids ?? new Set();
}
