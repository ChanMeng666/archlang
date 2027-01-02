/**
 * Text printers for the LEAF (non-block) statement kinds — the element statements
 * and the `set …` settings line. This is the one place `format.ts`'s pretty-printer,
 * an element's own `resolve()` (a lint fix's replacement text) and Plan JSON's
 * decompiler are meant to converge on, so a rewritten door/window/dim/… statement
 * can never drift from what `arch fmt` would have printed for it.
 *
 * Dependency-light ON PURPOSE: no `./parser.js`, and nothing that imports it either
 * (not `./format.js`). An element module (`src/elements/*.ts`) sits downstream of
 * the parser through the registry (`parser → registry → defs → <element> →
 * fix-producers`), so importing the parser here — even transitively through
 * `format.ts` — would close that into a cycle the moment a fix producer imports
 * this module.
 */

import { CLEAR_ZONES } from "./ast.js";
import type {
  ExprPoint,
  FloorClause,
  FurnitureAllow,
  FurnitureDrain,
  FurnitureSeating,
  FurnitureSection,
  FurnitureSections,
  FurnitureNode,
  FurniturePlace,
  RoofEdges,
  RoofDormer,
  RoofSlope,
  RoomRel,
  Statement,
  StairNode,
  StairPiece,
  StripNode,
  StripRoomChild,
  WallArcNode,
  WallNode,
} from "./ast.js";
import { type Expr, wasBracketed } from "./expr.js";
import { concat, type Doc, group, hardline, indent, join, line } from "./doc.js";
import { segmentExprText, segmentSelectText } from "./segment-select.js";
// Expression re-emission lives in one place (shared with the fix producers) so
// the formatter and `arch fix` render an expression byte-identically. A bare number
// prints through the same lossless literal printer.
import { exprToSource as exprStr, numLiteral as numStr } from "./expr-source.js";
import { ptStr, openingText, dimText, keepFormText } from "./statement-print-placed.js";

/** A `sections` block up to its `{`, shared with the formatter, which weaves comments into the block. */
export const sectionsHeadStr = (s: FurnitureSections): string => `sections height ${exprStr(s.height)} `;

/** One line of a `sections` block, shared with the formatter. */
export const sectionStr = (s: FurnitureSection): string => `${s.kind} height ${exprStr(s.height)}`;

/** A piece and its `sections` block on the lines under it. */
export const sectionedDoc = (own: Doc, block: Doc): Doc => concat([own, indent(concat([hardline, block]))]);

/** An island's `seating` clause, after a space. */
function seatingStr(s: FurnitureSeating): string {
  const edge = s.side ?? `edge from ${ptStr(s.from!)} to ${ptStr(s.to!)}`;
  const behind = s.behind ? ` clear behind ${exprStr(s.behind)}` : "";
  return ` seating ${edge} stools ${exprStr(s.stools)} overhang ${exprStr(s.overhang)}${behind}`;
}

/** A shower's `drain channel` clause, after a space. */
const drainStr = (d: FurnitureDrain): string =>
  ` drain channel ${d.edge}${d.offset ? ` offset ${exprStr(d.offset)}` : ""}${d.length ? ` length ${exprStr(d.length)}` : ""}`;

/**
 * Every {@link Statement} kind {@link statementText} prints — everything except
 * the five BLOCK kinds (`for`/`if`/`while`/`level`/`zone`, whose body weaves
 * nested comments through `format.ts`'s own `blockDoc`) and `error` (re-emitted
 * verbatim from the source span it failed to parse, which this module never sees).
 */
export type LeafStatement = Exclude<Statement, { kind: "for" | "while" | "if" | "level" | "zone" | "error" }>;

// ---- shared leaf helpers (single-line; precedence-correct parenthesisation) ----

function sizeStr(size: { w: Expr; h: Expr }): string {
  // A `WxH` literal when both are plain numbers; `<expr> x <expr>` otherwise.
  if (size.w.t === "num" && size.h.t === "num") return `${exprStr(size.w)}x${exprStr(size.h)}`;
  return `${sideStr(size.w)} x ${sideStr(size.h)}`;
}

/** One side of a size, in parentheses where the author wrote a sum or a product in them (RM9.594). */
const sideStr = (e: Expr): string => (wasBracketed(e) ? `(${exprStr(e)})` : exprStr(e));

/**
 * A board size, with any width that is not a plain number kept in parentheses
 * (`floor boards (BW) x 7000`), so the printed size reads back as the size. The parser takes a size
 * only from a number, `(`, `-` or a name that is no clause word, no statement keyword of the registry
 * in use and no assignment (`boardsSizeAt`, `src/elements/room.ts`); a parenthesised width always
 * reads back, whatever its first token and whatever the registry.
 */
function boardsSizeStr(size: { w: Expr; h: Expr }): string {
  if (size.w.t === "num") return sizeStr(size);
  return `(${exprStr(size.w)}) x ${sideStr(size.h)}`;
}

/**
 * A board `along`: the axis word or a plain number bare, any other angle in parentheses. The parser
 * reads a leading `x` or `y` as the axis (`along (y - 15)` printed bare would read as `along y`), so
 * an expression never prints bare.
 */
function boardsAlongStr(along: Expr | "x" | "y"): string {
  if (typeof along === "string") return along;
  return along.t === "num" ? exprStr(along) : `(${exprStr(along)})`;
}

/**
 * A room's `floor` clause with its leading space, or nothing: the word, and for `floor boards` its
 * measures in the canonical order `<w>x<l> joint along origin`.
 */
function floorOffsetStr(e: Expr | undefined): string {
  return e === undefined ? "" : ` floor_offset ${exprStr(e)}`;
}

function floorStr(f: FloorClause | undefined): string {
  if (f === undefined) return "";
  const b = f.boards;
  if (b === undefined) return ` floor ${f.word}`;
  let out = ` floor ${f.word} ${boardsSizeStr(b.size)}`;
  if (b.joint !== undefined) out += ` joint ${exprStr(b.joint)}`;
  if (b.along !== undefined) out += ` along ${boardsAlongStr(b.along)}`;
  if (b.origin !== undefined) out += ` origin ${ptStr(b.origin)}`;
  return out;
}

/** A fixture's wall-anchored clause: `against wall <id> [segment n] [offset d] [side l|r]`. */
function againstStr(ag: NonNullable<FurnitureNode["against"]>): string {
  let out = `against wall ${ag.wall}`;
  if (ag.segmentSelect !== undefined) out += ` segment ${segmentSelectText(ag.segmentSelect)}`;
  else if (ag.segment !== undefined) out += ` segment ${segmentExprText(exprStr(ag.segment))}`;
  if (ag.offset !== undefined) out += ` offset ${exprStr(ag.offset)}`;
  if (ag.side) out += ` side ${ag.side}`;
  return out;
}

/** A fixture's room-relative placement clause: `in <room> centered|anchor …`.
 *  `flush` prints before `inset` — the one order the grammar accepts, since it
 *  re-bases what `inset` is measured from. */
function placeStr(place: FurniturePlace, room: string): string {
  const flush = place.flush ? " flush" : "";
  if (place.mode === "centered") return `in ${room} centered${flush}`;
  const inset = place.inset !== undefined ? ` inset ${exprStr(place.inset)}` : "";
  return `in ${room} anchor ${place.anchor}${flush}${inset}`;
}

/** The `rail` clause of either stair form, words as written; empty when there is none. */
function stairRailStr(s: StairNode): string {
  return s.rail?.length ? ` rail ${s.rail.join(" ")}` : "";
}

/** A block `stair` up to its `{`, shared with the formatter, which weaves comments into the block. */
export function stairHeadStr(s: StairNode): string {
  return `stair ${s.id ? `id=${s.id} ` : ""}dir ${s.dir}${s.width !== undefined ? ` width ${exprStr(s.width)}` : ""}${stairRailStr(s)}`;
}

/** One line of a block `stair`, shared with the formatter. */
export function stairPieceStr(p: StairPiece): string {
  return `${p.kind} at ${ptStr(p.at)} size ${sizeStr(p.size)}${p.risers !== undefined ? ` risers ${exprStr(p.risers)}` : ""}${p.winders !== undefined ? ` winders ${exprStr(p.winders)}` : ""}${p.turn ? ` turn ${p.turn}` : ""}`;
}

/** A `wall` up to its body, shared with the formatter, which weaves comments into the point list. */
export function wallHeadStr(s: WallNode): string {
  let head = `wall ${s.id ? `id=${s.id} ` : ""}${s.category} thickness ${exprStr(s.thickness)}`;
  if (s.material !== undefined) {
    head += ` material ${s.material}`;
    if (s.materialScale !== undefined) head += ` scale ${exprStr(s.materialScale)}`;
    if (s.materialAngle !== undefined) head += ` angle ${exprStr(s.materialAngle)}`;
  }
  // Keep the vertical datum after the material, in grammar order, so
  // `fmt` stays a fixed point. Dropping it would silently return a 2200 parapet as a
  // full-height wall.
  if (s.height !== undefined) head += ` height ${exprStr(s.height)}`;
  // `status` (B3a) follows `height`, as the parser reads it; dropping it would return a
  // demolished wall as a standing one.
  if (s.status !== undefined) head += ` status ${s.status}`;
  // `retaining` (BW15.4) prints after `status` in either reading.
  if (s.retaining !== undefined) head += ` retaining ${s.retaining.side}`;
  // `load_bearing` (RM9.63) may stand among the head clauses, before a measured face.
  if (s.loadBearing) head += " load_bearing";
  if (s.face) head += ` face ${s.face.side}`;
  return head;
}

/**
 * An `arc` clause: `arc (x,y) radius R [cw|ccw] [major]`. Before a bare point (`pointNext`) a radius
 * that ends in a name keeps parentheses, or `radius R (0,0)` would read back as the call `R(0,0)`.
 */
function arcStr(p: ExprPoint, arc: WallArcNode, pointNext: boolean): string {
  const r = exprStr(arc.radius);
  const words = `${arc.dir ? ` ${arc.dir}` : ""}${arc.major ? " major" : ""}`;
  const call = pointNext && words === "" && arc.radius.t !== "num" && /\b[A-Za-z_]\w*$/.test(r);
  return `arc ${ptStr(p)} radius ${call ? `(${r})` : r}${words}`;
}

/** One text per point of a `wall`'s list, `close` last when it closes; shared with the formatter. */
export function wallPointStrs(s: WallNode): string[] {
  // A curved edge re-emits as `arc (x,y) radius R [cw|ccw] [major]` — the canonical
  // clause order, so formatting is idempotent (a `fmt` of a `fmt` is a fixed point).
  const pts = s.points.map((p, i) => {
    const arc = i > 0 ? s.arcs?.[i - 1] : undefined;
    if (!arc) return ptStr(p);
    return arcStr(p, arc, i + 1 < s.points.length && !s.arcs?.[i]);
  });
  if (s.closed) pts.push("close");
  return pts;
}

/** A `strip` up to its `{`, shared with the formatter, which weaves comments into the block. */
export function stripHeadStr(s: StripNode): string {
  const horiz = s.dir === "right" || s.dir === "left";
  let head = `strip ${s.dir} at ${ptStr(s.at)} gap ${exprStr(s.gap)}`;
  if (s.cross !== undefined) head += ` ${horiz ? "height" : "width"} ${exprStr(s.cross)}`;
  return head;
}

/** One strip room child: `room [id=] size <main>[x<cross>] [label …] [uses …]`. */
export function stripRoomStr(r: StripRoomChild): string {
  const id = r.id ? `id=${r.id} ` : "";
  let size: string;
  if (r.cross !== undefined) {
    size =
      r.main.t === "num" && r.cross.t === "num"
        ? `${exprStr(r.main)}x${exprStr(r.cross)}`
        : `${exprStr(r.main)} x ${exprStr(r.cross)}`;
  } else {
    size = exprStr(r.main);
  }
  const label = r.label ? ` label ${exprStr(r.label)}` : "";
  const uses = r.uses?.length ? ` uses ${r.uses.join(" ")}` : "";
  return `room ${id}size ${size}${label}${uses}${floorStr(r.floor)}${floorOffsetStr(r.floorOffset)}`;
}

/** A room's relational placement clause: `DIR ref [align E] [gap n]`.
 *  An out-of-set alignment word (`alignBad`, the `E_ROOM_ALIGN` case) is re-emitted
 *  VERBATIM: `arch fmt` reformats source, it does not silently delete the token whose
 *  wrongness is the whole subject of the diagnostic the author still has to read. */
function relStr(rel: RoomRel): string {
  let out = `${rel.dir} ${rel.ref}`;
  if (rel.align) out += ` align ${rel.align}`;
  else if (rel.alignBad) out += ` align ${rel.alignBad.word}`;
  if (rel.gap !== undefined) out += ` gap ${exprStr(rel.gap)}`;
  return out;
}

/** A `set` override value: a bare keyword when it is a single-identifier string. */
function setValStr(e: Expr): string {
  // A bare name before a comma or closing parenthesis reads back as text, even for `(out)`.
  if (e.t === "ref") return `(${exprStr(e)})`;
  if (e.t === "str" && e.parts.length === 1 && typeof e.parts[0] === "string" && /^[A-Za-z_]\w*$/.test(e.parts[0])) {
    return e.parts[0];
  }
  return exprStr(e);
}

/** A roof's declared planes, in their one written order; nothing when it declares none. */
function roofSlopeStr(sl: RoofSlope | RoofEdges | undefined): string {
  if (!sl) return "";
  const form =
    "words" in sl ? `edges ${sl.words.join(" ")}` : `${sl.dir === "x" || sl.dir === "y" ? "ridge" : "rise"} ${sl.dir}`;
  const opt = (w: string, e: Expr | undefined) => (e ? ` ${w} ${exprStr(e)}` : "");
  return ` ${form} pitch ${exprStr(sl.pitch)}${opt("eaves", sl.eaves)}${opt("ceiling", sl.ceiling)}${opt("slope", sl.slope)}${opt("flat", sl.flat)}${(
    sl.sides ?? []
  )
    .map((d) => ` ${d.side}${opt("pitch", d.pitch)}${opt("eaves", d.eaves)}${opt("ceiling", d.ceiling)}`)
    .join("")}`;
}

/** A roof's dormers. A second coordinate that starts with a sign or a bracket would run on from the first: it is bracketed. */
function dormersStr(ds: readonly RoofDormer[] | undefined): string {
  return (ds ?? [])
    .map((d) => {
      const [from, to] = [exprStr(d.from), exprStr(d.to)];
      const apart = /^[-+([]/.test(to);
      const [a, b] = [apart && /\b[A-Za-z_]\w*$/.test(from) ? `(${from})` : from, /^[-+[]/.test(to) ? `(${to})` : to];
      return ` dormer ${d.side} ${a} ${b} eaves ${exprStr(d.eaves)} pitch ${exprStr(d.pitch)}${d.ceiling ? ` ceiling ${exprStr(d.ceiling)}` : ""}`;
    })
    .join("");
}

/**
 * Print one non-block statement, canonically. `format.ts` embeds the result directly
 * into its wider Doc tree (so a `wall`'s point list still wraps at the pretty-printer's
 * column width); a caller that needs a stand-alone replacement string — a lint fix, a
 * decompiler — gets one for free, because every OTHER leaf kind's Doc here is already
 * flat (no `group`/`line`): only `wall` and `strip` ever contain a break point.
 */
export function statementText(s: LeafStatement): Doc {
  const id = "id" in s && s.id ? `id=${s.id} ` : "";
  switch (s.kind) {
    case "wall": {
      const head = wallHeadStr(s);
      // A pairwise form (ADR 0028 §4) stands where the point list would.
      if (s.relation) {
        return s.relation.kind === "between"
          ? `${head} between ${s.relation.a.id} and ${s.relation.b.id}`
          : `${head} around [${s.relation.rooms.map((r) => r.id).join(" ")}]`;
      }
      const pts = wallPointStrs(s);
      // Flat: `{ (0,0) (1,1) close }`; broken: one point per indented line.
      const body = group(concat(["{", indent(concat([line, join(line, pts)])), line, "}"]));
      return concat([head, " ", body]);
    }
    case "room": {
      // A ring's `arc` (card ARC2) re-emits on the vertex it arrives at, as a wall's does.
      const shape = s.seed
        ? `from walls at ${ptStr(s.seed.point)}`
        : s.polygon
          ? `polygon ${s.polygon
              .map((p, i) => {
                const arc = i > 0 ? s.arcs?.[i - 1] : undefined;
                if (!arc) return ptStr(p);
                return arcStr(p, arc, i + 1 < s.polygon!.length && !s.arcs?.[i]);
              })
              .join(" ")}`
          : s.circle
            ? `circle at ${ptStr(s.circle.c)} radius ${exprStr(s.circle.r)}`
            : `${s.at ? `at ${ptStr(s.at)}` : relStr(s.rel!)}${s.size ? ` size ${sizeStr(s.size)}` : ""}`;
      // `clear` (ADR 0039) stands where `size` does, its `faces` clauses after it.
      const clear = `${s.clear ? ` clear ${sizeStr(s.clear)}` : ""}${(s.faces ?? []).map((f) => ` faces ${f.edge} ${f.as}`).join("")}`;
      const label = s.label ? ` label ${exprStr(s.label)}${s.labelAt ? ` at ${ptStr(s.labelAt)}` : ""}` : "";
      return `room ${id}${shape}${clear}${label}${s.uses?.length ? ` uses ${s.uses.join(" ")}` : ""}${floorStr(s.floor)}${floorOffsetStr(s.floorOffset)}`;
    }
    case "door":
    case "window":
    case "opening":
      return openingText(s);
    case "furniture": {
      const pos = s.polygon
        ? `polygon ${s.polygon.map(ptStr).join(" ")}`
        : s.back
          ? `back ${s.back.points.map(ptStr).join(" ")} depth ${exprStr(s.back.depth)}${s.back.side ? ` side ${s.back.side}` : ""}`
          : s.againstEdge
            ? `against ${s.againstEdge.edge}${s.againstEdge.offset !== undefined ? ` offset ${exprStr(s.againstEdge.offset)}` : ""}`
            : s.against
              ? againstStr(s.against)
              : s.place
                ? placeStr(s.place, s.room!)
                : `at ${ptStr(s.at!)}`;
      const roomTail = s.place ? "" : s.room ? ` in ${s.room}` : "";
      // ADR 0029: `rotate` before `facing` (the pair parses so that resolve can refuse it), then
      // the `clear` zones in their canonical order, then the trailing `in`.
      const facing = s.facing ? ` facing ${s.facing.target}` : "";
      const allowed = (list: readonly FurnitureAllow[] | undefined): string =>
        (list ?? [])
          .map((a) => ` allow ${a.kind}${a.within !== undefined ? ` within ${exprStr(a.within)}` : ""}`)
          .join("");
      const clear = CLEAR_ZONES.map((zone) => {
        const depth = s.clear?.[zone];
        return depth === undefined ? "" : ` clear ${zone} ${exprStr(depth)}${allowed(s.clear?.[`${zone}Allow`])}`;
      }).join("");
      const corners = s.clear?.corners ? ` clear corners${allowed(s.clear.cornersAllow)}` : "";
      const own = `furniture ${id}${s.category} ${pos}${s.size ? ` size ${sizeStr(s.size)}` : ""}${s.label ? ` label ${exprStr(s.label)}` : ""}${s.rotate ? ` rotate ${exprStr(s.rotate)}` : ""}${facing}${s.mirror ? " mirror" : ""}${clear}${corners}${s.seating ? seatingStr(s.seating) : ""}${s.drain ? drainStr(s.drain) : ""}${roomTail}`;
      if (!s.sections) return own;
      const lines: Doc[] = s.sections.items.map(sectionStr);
      const block = lines.length
        ? concat(["{", indent(concat([hardline, join(hardline, lines)])), hardline, "}"])
        : "{ }";
      return sectionedDoc(own, concat([sectionsHeadStr(s.sections), block]));
    }
    case "strip": {
      const head = stripHeadStr(s);
      if (s.rooms.length === 0) return concat([head, " { }"]);
      const roomLines: Doc[] = s.rooms.map(stripRoomStr);
      return concat([head, " {", indent(concat([hardline, join(hardline, roomLines)])), hardline, "}"]);
    }
    case "dim":
      return dimText(s);
    case "column":
      return `column ${id}at ${ptStr(s.at)} size ${sizeStr(s.size)}`;
    case "stair": {
      if (s.pieces) {
        if (s.pieces.length === 0) return concat([stairHeadStr(s), " { }"]);
        const lines: Doc[] = s.pieces.map(stairPieceStr);
        return concat([stairHeadStr(s), " {", indent(concat([hardline, join(hardline, lines)])), hardline, "}"]);
      }
      return `stair ${id}at ${ptStr(s.at!)} size ${sizeStr(s.size!)} dir ${s.dir}${s.width !== undefined ? ` width ${exprStr(s.width)}` : ""}${stairRailStr(s)}`;
    }
    case "elevator":
      return `elevator ${id}at ${ptStr(s.at)} size ${sizeStr(s.size)}`;
    case "escalator":
      return `escalator ${id}at ${ptStr(s.at)} size ${sizeStr(s.size)} dir ${s.dir}`;
    case "roof":
      // Both spellings must round-trip. Printing the `overhang` form's derived ring
      // instead would freeze a plan's outline against later edits to the wall it follows,
      // and dropping the `wall` clause would silently re-point the roof at whichever ring
      // the inference picks.
      return (
        (s.polygon
          ? `roof polygon ${s.polygon.map(ptStr).join(" ")}`
          : `roof overhang ${exprStr(s.overhang!)}${s.verge ? ` verge ${exprStr(s.verge)}` : ""}${s.wall ? ` wall ${s.wall}` : s.walls ? ` wall (${s.walls.map((w) => w.id).join(", ")})` : ""}`) +
        roofSlopeStr(s.edges ?? s.slope) +
        (s.eaves ? ` eaves ${exprStr(s.eaves)}` : "") +
        dormersStr(s.dormers) +
        (s.status !== undefined ? ` status ${s.status}` : "")
      );
    case "void": {
      // Both spellings and the `rail` clause come back as written (edge numbers through
      // the source printer, so `fmt` re-parses to the same edges).
      const shape = s.polygon
        ? `polygon ${s.polygon.map(ptStr).join(" ")}`
        : `at ${ptStr(s.at!)} size ${sizeStr(s.size!)}`;
      const rail = s.rail?.length
        ? ` rail ${s.rail.map((w) => (typeof w === "number" ? numStr(w) : w)).join(" ")}`
        : "";
      return `void ${id}${shape}${rail}`;
    }
    case "outdoor": {
      // Every clause the author wrote must come back, in the grammar's own order. The
      // `rail` clause in particular: dropping it would turn an authored `rail none` into
      // a DERIVED railing on three edges — `fmt` silently returning a different drawing.
      const shape = s.polygon
        ? `polygon ${s.polygon.map(ptStr).join(" ")}`
        : `at ${ptStr(s.at!)} size ${sizeStr(s.size!)}`;
      const label = s.label ? ` label ${exprStr(s.label)}` : "";
      const rail = s.rail?.length ? ` rail ${s.rail.join(" ")}` : "";
      const st = s.steps;
      const steps = st
        ? ` steps ${st.dir} ${st.side} risers ${exprStr(st.risers)} going ${exprStr(st.going)}${st.drop ? ` drop ${exprStr(st.drop)}` : ""}`
        : "";
      return `outdoor ${id}${s.surface} ${shape}${label}${rail}${steps}`;
    }
    case "fence": {
      // The style word leads, and it is printed ALWAYS — including the default. `picket`
      // and an omitted word are semantically identical, so printing it is lossless, and
      // printing it unconditionally keeps `fmt` a fixed point with one less branch.
      const pts = s.points.map(ptStr).join(" ");
      return `fence ${id}${s.style} { ${pts}${s.closed ? " close" : ""} }`;
    }
    case "walls": // One canonical `except` clause holds every excluded room, in source order, so a
      // formatted statement re-parses to the same list.
      {
        // The pair clauses follow, in source order (a duplicate pair stays a duplicate).
        const body = [
          ...(s.except.length > 0 ? [`except ${s.except.map((x) => x.id).join(" ")}`] : []),
          ...(s.pairs ?? []).map((c) =>
            c.kind === "open"
              ? `open ${c.id ? `id=${c.id.id} ` : ""}between ${c.a.id} and ${c.b.id}${c.width ? ` width ${exprStr(c.width)}` : ""}`
              : `between ${c.a.id} and ${c.b.id} thickness ${exprStr(c.thickness)}`,
          ),
        ];
        return `walls from rooms exterior ${exprStr(s.exterior)} partition ${exprStr(s.partition)}${
          s.status !== undefined ? ` status ${s.status}` : ""
        }${body.length > 0 ? ` { ${body.join(" ")} }` : ""}`;
      }
    case "section":
      return `section ${s.name} ${ptStr(s.from)}->${ptStr(s.to)} look ${s.look}`;
    case "route": {
      const label = s.label ? ` label ${exprStr(s.label)}` : "";
      return `route ${id}${s.routeKind} ${s.points.map(ptStr).join(" ")}${label}`;
    }
    case "roof_window":
      return `roof_window ${id}at ${ptStr(s.at)} width ${exprStr(s.width)} length ${exprStr(s.length)}${s.roof !== undefined ? ` roof ${s.roof}` : ""}${s.status !== undefined ? ` status ${s.status}` : ""}`;
    case "let":
      return s.value.t === "fnlit"
        ? `let ${s.name}(${s.value.params.join(", ")}) = ${exprStr(s.value.body)}`
        : `let ${s.name} = ${exprStr(s.value)}`;
    case "assign":
      return `${s.name} = ${exprStr(s.value)}`;
    case "instance":
      return `${s.name}(${s.args.map(exprStr).join(", ")})`;
    case "place":
      // `place C(a) as name at (x,y) [rotate n] [mirror x|y]` — the clause order is the
      // grammar's, so a formatted `place` re-parses to the same frame.
      return `place ${s.name}(${s.args.map(exprStr).join(", ")}) as ${s.alias} at ${ptStr(s.at)}${
        s.rotate ? ` rotate ${s.rotate}` : ""
      }${s.mirror ? ` mirror ${s.mirror}` : ""}`;
    case "set":
      return `set ${s.target}(${s.over.map((o) => `${o.key}: ${setValStr(o.value)}`).join(", ")})`;
    case "keep":
      return `keep ${keepFormText(s)}${s.grade ? ` ${s.grade}` : ""}`;
  }
}
