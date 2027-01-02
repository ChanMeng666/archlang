/**
 * The resolver's AF3 sweep and the dependency report read the same references.
 * The drawing needs only ids. The report supplies the name and axis collectors
 * from statement-names.ts.
 */

import { REVEAL_FACES } from "../elements/reveal.js";
import type { Statement } from "../ast.js";
import { nonElementKind } from "../elements/drawing-facets.js";
import { exprChildren, type StatementReads } from "../cursor.js";
import type { Expr } from "../expr.js";
import { axisRead, splitDatum } from "../room-datums.js";

/** Only a dependency report needs the binding stack of nested function literals. */
interface Names {
  read(name: string, call: boolean): void;
  enter(params: readonly string[]): void;
  leave(params: readonly string[]): void;
}

/** Visit references once, in source order, with optional name and axis collection. */
export function walkReferences(exprs: readonly Expr[], ids: Set<string>, axes?: Set<string>, names?: Names): void {
  const go = (e: Expr): void => {
    if (e.t === "ref") {
      const axis = axisRead(e.name);
      const d = e.name.includes(".") ? splitDatum(e.name) : undefined;
      if (axis !== undefined) axes?.add(axis);
      else if (d) ids.add(d.room);
      else names?.read(e.name, false);
    } else if (e.t === "call") names?.read(e.callee, true);
    if (e.t === "fnlit") names?.enter(e.params);
    for (const c of exprChildren(e)) go(c);
    if (e.t === "fnlit") names?.leave(e.params);
  };
  for (const e of exprs) go(e);
}

/** The room of a dotted `<room>.<edge>` written outside an expression. */
const datumRoom = (name: string | undefined, ids: Set<string>): void => {
  const d = name !== undefined ? splitDatum(name) : undefined;
  if (d) ids.add(d.room);
};

/** Built-in references used to propagate an error value during resolution. */
export function statementIds(s: Statement, row: StatementReads | undefined): ReadonlySet<string> | undefined {
  if (!row) return undefined;
  const ids = new Set<string>(row.ids);
  walkReferences(row.exprs, ids);
  addStatementIds(s, ids);
  return ids;
}

/** Add the ids and axis labels named outside expressions. */
export function addStatementIds(s: Statement, ids: Set<string>, axes?: Set<string>): void {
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
        if (pos?.kind === "from" && "datum" in pos.from) {
          if (pos.jamb?.opening) ids.add(pos.jamb.opening);
          else datumRoom(pos.from.datum, ids);
        }
        if (pos?.kind === "axis") axes?.add(pos.label);
      }
      if ("between" in s && s.between) ids.add(s.between.a.id).add(s.between.b.id);
      if (s.kind === "door" && s.swingInto !== undefined) ids.add(s.swingInto);
      if (s.kind !== "opening" && s.reveal && !REVEAL_FACES.includes(s.reveal.from)) ids.add(s.reveal.from);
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
    // A roof window reads the roof it names (`roof <id>`); one found by its centre names none.
    case "roof_window":
      if (s.roof !== undefined) ids.add(s.roof);
      break;
    default:
      // These read nothing beyond their expressions.
      nonElementKind<
        | "column"
        | "stair"
        | "elevator"
        | "escalator"
        | "roof"
        | "void"
        | "outdoor"
        | "fence"
        | "walls"
        | "section"
        | "route"
      >(s.kind);
  }
}
