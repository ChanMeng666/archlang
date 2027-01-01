/**
 * Go to definition and rename for room, wall and opening anchor ids (RM9.53, design
 * `docs/plans/product-roadmap/design/rm9.53-id-navigation.md`).
 *
 * Built from resolved lookups, never from tokens: the plan is resolved once with the resolver's
 * reference sink open (`collectIdScopes`, `src/id-spans.ts`), and each lookup that found an
 * element by id is tied to that element's `id=<name>` span. A declaration is its span, so a
 * `level`'s `hall` and another level's `hall` are two symbols, and `west.main` in the importing
 * plan is a use of the component body's `main`.
 *
 * A rename is refused, with a reason, rather than guessed: when the plan has an error (a
 * reference may not have resolved, an `import` included, which the editor does not read), when a
 * use has no recorded position, and when the renamed plan does not resolve to the same index
 * (the new name is taken, or captures another reference). `label`, `title` and `notes` strings
 * and comments are never references, so they are never edited (RM-D200).
 *
 * The index holds only what the resolution looked up, and so does the proof. Text the resolution
 * never ran makes no lookup: an `if` not taken, a loop of no turns, a component nobody places, the
 * arm of an `if` expression or of `&&`/`||` that was not evaluated. The old or the new name
 * written there, as a word of such a statement or as a segment of such a dotted name, refuses the
 * rename ({@link stray}).
 *
 * Step meter: not on the `compile()` path. A request resolves the plan (twice for a rename, once
 * per text for a definition), each under the resolver's own budget. Each candidate spelling in
 * a lookup costs a binary search of the comments, plus, for each group, the ids declared in it and below it
 * (`idDeclsOf`); a rename adds one pass over the tokens and the expressions.
 */

import { an } from "./article.js";
import type { AttachPos, PlanNode, Statement } from "./ast.js";
import { jambProbes } from "./opening-relation.js";
import { classifyLabelUses } from "./vocabulary.js";
import { matchesLivingDining } from "./analyze/room-uses.js";
import { namesOpenAir } from "./vocabulary-match.js";
import { nonResidentialWord } from "./vocabulary-words.js";
import { type Diagnostic, type FixEdit, offsetToLineCol, type Span } from "./diagnostics.js";
import type { Registry } from "./registry.js";
import { BUILTIN_REGISTRY } from "./element-docs.js";
import { parse } from "./parser.js";
import { echoName, writtenLabel } from "./element-name.js";
import type { RRoom } from "./ir.js";
import { type Comment, lex } from "./lexer.js";
import { isLexWord } from "./lex-word.js";
import { statementReads } from "./cursor-reads.js";
import { eachExpr, eachStatement, statementBodies } from "./cursor-walk.js";
import { resolveParsed } from "./resolve-plan.js";
import { resolveAllUnmemoised } from "./resolve-full.js";
import { NULL_WORLD } from "./world.js";
import { collectIdScopes, idSpanOf, type IdScope, refSpanOf } from "./id-spans.js";

/** Kinds always indexed. An opening joins them when another cut reads its jamb. */
const RENAMED_KINDS: readonly string[] = ["room", "wall"];

/** One indexed id, with every place that names it. */
export interface IdSymbol {
  name: string;
  kind: string;
  /** The `id=<name>` name's span. */
  decl: Span;
  /** The id's source range in each reference, in source order, without the declaration. */
  uses: Span[];
  /** Why a rename of this id is refused, when one of its uses cannot be edited. */
  blocked?: string;
  /** The ids declared beside it: one set per group that declares it, shared by that group's symbols. */
  siblings: ReadonlySet<string>[];
}

interface IdIndex {
  plan: PlanNode;
  /** Every category a resolved wall carries: a reference may name a wall by it (`on exterior`). */
  categories: Set<string>;
  symbols: IdSymbol[];
  diagnostics: Diagnostic[];
  /** Where each reference the resolution looked up begins (the whole dotted name's first byte). */
  read: Set<number>;
  /** Per instance, the full id and the label as a name (an empty label gives no name). */
  rooms: { span: Span; id: string; label?: string }[];
  /** Where each statement expansion ran begins. */
  reached: Set<number>[];
}

const key = (s: Span): string => `${s.start}:${s.end}`;
const WORD = /[\p{L}\p{N}_]/u;

/**
 * Where `ref` is written in `[span.start, span.end)` as a whole dotted name: `hall` in `hall.top`
 * and in `facing hall`, never in `hallway` or `west.hall`.
 */
function locate(source: string, span: Span, ref: string, comments: readonly Comment[]): number[] {
  const text = source.slice(span.start, span.end);
  const found: number[] = [];
  for (let i = text.indexOf(ref); i >= 0; i = text.indexOf(ref, i + 1)) {
    // A lookup can span a whole clause. Find the first comment ending after
    // the match without scanning every earlier comment for each lookup.
    const pos = span.start + i;
    let lo = 0;
    let hi = comments.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (comments[mid]!.span.end <= pos) lo = mid + 1;
      else hi = mid;
    }
    if (lo < comments.length && comments[lo]!.span.start <= pos) {
      i = comments[lo]!.span.end - span.start - 1;
      continue;
    }
    const before = pos === 0 ? "" : source[pos - 1]!;
    const after = source[pos + ref.length] ?? "";
    if (before !== "." && !WORD.test(before) && !WORD.test(after)) found.push(pos);
  }
  return found;
}

let last: { source: string; registry: Registry; index: IdIndex | undefined } | undefined;

/** The reference index of `source`: resolved unmemoised, and kept for the next request on the same text. */
function idIndex(source: string, registry: Registry): IdIndex | undefined {
  if (last && last.source === source && last.registry === registry) return last.index;
  const index = buildIndex(source, registry);
  last = { source, registry, index };
  return index;
}

/** A plugin that throws while the plan is resolved leaves no index: no id is navigated or renamed. */
function buildIndex(source: string, registry: Registry): IdIndex | undefined {
  try {
    return indexOf(source, registry);
  } catch (e) {
    if (registry === BUILTIN_REGISTRY) throw e;
    return undefined;
  }
}

function indexOf(source: string, registry: Registry): IdIndex | undefined {
  const parsed = registry === BUILTIN_REGISTRY ? parse(source) : parse(source, registry);
  const plan = parsed.plan;
  if (!plan) return undefined;
  const { value, scopes, reached } = collectIdScopes(() =>
    resolveParsed(source, parsed, registry, NULL_WORLD, resolveAllUnmemoised),
  );
  // The two categories `walls from rooms` gives the walls it derives, then every authored one.
  const categories = new Set<string>(["exterior", "partition"]);
  const rooms: IdIndex["rooms"] = [];
  for (const ir of value.levels.length > 0 ? value.levels.map((l) => l.ir) : value.ir ? [value.ir] : [])
    for (const e of ir.elements) {
      if (e.kind === "wall") categories.add(e.category);
      if (e.kind === "room" && e._file === undefined && e.span)
        rooms.push({ span: e.span, id: e.id, label: writtenLabel(e as RRoom) });
    }
  const read = new Set<number>();
  // The datum reader reports the entire `against` clause for diagnostics. Only the edge
  // token names its room. A comment or an offset expression can repeat the same spelling.
  const edges = new Map<number, Span>();
  let hasAnchor = false;
  eachStatement(plan, (s) => {
    if (s.kind === "door" || s.kind === "window" || s.kind === "opening") {
      const pos = (s.attach ?? ("between" in s ? s.between : undefined))?.pos;
      if (pos?.kind === "from" && pos.jamb?.opening) hasAnchor = true;
    }
    // `on center.top at center`: the placement is read through its whole span, and the position
    // words there can spell the room's name. Only the edge token names it (RM9.712).
    if ("attach" in s && s.attach?.span && s.attach.wallSpan) edges.set(s.attach.span.start, s.attach.wallSpan);
    if (s.kind !== "furniture" || !s.againstEdge) return;
    const edge = refSpanOf(s, "againstEdge");
    if (edge) edges.set(s.againstEdge.span.start, edge);
  });
  const symbols = symbolsOf(source, scopes, read, edges, plan.comments, hasAnchor);
  return { plan, symbols, diagnostics: value.diagnostics, categories, rooms, read, reached };
}

/**
 * The symbols of `source` from what its resolution's groups declared and looked up: each use is
 * tied to the declaration its group's name for it resolves to, and narrowed to the id's own bytes.
 * A use that cannot be edited blocks its symbol. Exported for the tests that feed it groups no
 * plan of the built-in language produces (a use in an imported file, a lookup with no span).
 */
export function symbolsOf(
  source: string,
  scopes: readonly IdScope[],
  read?: Set<number>,
  edges?: ReadonlyMap<number, Span>,
  comments: readonly Comment[] = lex(source).comments,
  hasAnchor = false,
): IdSymbol[] {
  // Offer rename for openings only when the resolver actually read a jamb.
  // Use declaration spans so a component shared by several scopes stays one symbol.
  const anchors = new Set<Span>();
  if (hasAnchor)
    for (const scope of scopes) {
      for (const u of scope.uses) {
        if (u.kind !== "jamb") continue;
        const d = scope.decls.get(u.ref);
        if (d?.span && (d.kind === "door" || d.kind === "window" || d.kind === "opening")) anchors.add(d.span);
      }
    }
  const symbols = new Map<string, IdSymbol>();
  /** Which declaration each use span names: one, or the rename of both is refused. */
  const owner = new Map<string, IdSymbol>();
  const unsure: { s: IdSymbol; spans: Span[] }[] = [];
  const block = (s: IdSymbol, why: string): void => {
    s.blocked ??= why;
  };
  for (const scope of scopes) {
    const own = new Set([...scope.decls.keys()].filter((k) => !k.includes(".")));
    for (const [name, d] of scope.decls) {
      if (!d.span || (!RENAMED_KINDS.includes(d.kind) && !anchors.has(d.span))) continue;
      let s = symbols.get(key(d.span));
      if (!s) {
        s = { name: d.local, kind: d.kind, decl: d.span, uses: [], siblings: [] };
        symbols.set(key(d.span), s);
        if (d.file !== undefined) block(s, `"${d.local}" is declared in the imported file "${d.file}"`);
        else if (source.slice(d.span.start, d.span.end) !== d.local)
          block(s, `the declaration of "${d.local}" is not written as that name`);
      }
      if (name === d.local) s.siblings.push(own);
    }
    for (const u of scope.uses) {
      const d = scope.decls.get(u.ref);
      if (!d) continue;
      // Every lookup that found something, of any kind, was read where it is written once.
      const written = u.span && (edges?.get(u.span.start) ?? u.span);
      const at = written && u.file === undefined ? locate(source, written, u.ref, comments) : [];
      if (at.length === 1) read?.add(at[0]!);
      if (
        !d.span ||
        (!RENAMED_KINDS.includes(d.kind) && !anchors.has(d.span)) ||
        (u.kind !== "" && u.kind !== "jamb" && u.kind !== d.kind)
      )
        continue;
      const s = symbols.get(key(d.span))!;
      if (u.file !== undefined) {
        block(s, `"${d.local}" is referenced from the imported file "${u.file}"`);
        continue;
      }
      const spans = at.map((p) => ({ start: p + u.ref.length - d.local.length, end: p + u.ref.length }));
      if (spans.length !== 1) {
        // No place, or a clause that writes the name more than once (`on r.top at 900 from r.left`,
        // read through one span): editable only if each place is itself a noted reference.
        if (spans.length === 0) block(s, `a reference to "${d.local}" has no position that can be edited`);
        else unsure.push({ s, spans });
        continue;
      }
      const span = spans[0]!;
      const k = key(span);
      const held = owner.get(k);
      if (held === s) continue;
      if (held) {
        const why = `one reference names "${d.local}" of two different declarations`;
        block(held, why);
        block(s, why);
        continue;
      }
      owner.set(k, s);
      s.uses.push(span);
    }
  }
  for (const { s, spans } of unsure) {
    if (spans.some((sp) => owner.get(key(sp)) !== s))
      block(s, `a reference to "${s.name}" has no position that can be edited`);
  }
  const list = [...symbols.values()].sort((a, b) => a.decl.start - b.decl.start);
  for (const s of list) s.uses.sort((a, b) => a.start - b.start);
  return list;
}

const inside = (s: Span, off: number): boolean => off >= s.start && off <= s.end;

function symbolAt(index: IdIndex, offset: number): IdSymbol | undefined {
  return index.symbols.find((s) => inside(s.decl, offset) || s.uses.some((u) => inside(u, offset)));
}

/** Every indexed id of `source` with its references, in source order (RM9.53). */
export function idSymbols(source: string, registry: Registry = BUILTIN_REGISTRY): IdSymbol[] {
  return idIndex(source, registry)?.symbols ?? [];
}

/**
 * The `id=<name>` span of the indexed id at `offset`: on a reference that resolved, or on a
 * declaration, which is its own definition whether or not the resolution reached it.
 */
export function idDefinition(source: string, offset: number, registry: Registry): Span | undefined {
  const index = idIndex(source, registry);
  if (!index) return undefined;
  const sym = symbolAt(index, offset);
  if (sym) return sym.decl;
  const named = idNameAt(index.plan, offset);
  return named && RENAMED_KINDS.includes(named.kind) ? named.span : undefined;
}

/**
 * Every function the compiler reads a room's name with, which is its `label` or, with none, its
 * id (`nameOrId`, `src/element-name.ts`): a room's uses and the alias they were read from (`classifyLabelUses`: lint
 * rules, `keep`, headroom, the alias warning), open air (`namesOpenAir`), whether the plan is a
 * dwelling (`nonResidentialWord`, `src/analyze/dwelling.ts`) and the circulation targets
 * (`matchesLivingDining`, `src/analyze/nav-grid.ts`). `test/id-readers.test.ts` holds every
 * `nameOrId` of `src/` against this list.
 */
export const ID_TEXT_READERS = { classifyLabelUses, matchesLivingDining, namesOpenAir, nonResidentialWord };

/** What a room with no `label` is read as under the id `id`: equal for two ids that read alike. */
function readAs(id: string): string {
  return JSON.stringify([
    classifyLabelUses(id),
    matchesLivingDining(id),
    namesOpenAir(id),
    namesOpenAir(id, "headroom"),
    namesOpenAir(id, "daylight"),
    nonResidentialWord(id),
  ]);
}

/** A rename's edits, or why it was refused. */
export type RenameOutcome = { edits: FixEdit[] } | { refused: string };

/** One authored `id=<name>`: its span, the kind it names, the node that holds it, and its statement. */
interface IdName {
  span: Span;
  kind: string;
  node: { id?: string; label?: unknown; uses?: readonly unknown[] };
  statement: Statement;
}

/** Visit every `id=<name>` the plan writes: each statement's own, and each room's of a `strip`. */
export function eachIdName(plan: PlanNode, visit: (n: IdName) => void): void {
  eachStatement(plan, (s) => {
    const span = idSpanOf(s);
    if (span) visit({ span, kind: s.kind, node: s, statement: s });
    // A plugin's strip that fails its check has no rooms to read.
    if (s.kind === "strip" && statementReads(s))
      for (const r of s.rooms) {
        const sp = idSpanOf(r);
        if (sp) visit({ span: sp, kind: "room", node: r, statement: s });
      }
  });
}

/** The authored `id=` name that holds `offset`. */
function idNameAt(plan: PlanNode, offset: number): IdName | undefined {
  let hit: IdName | undefined;
  eachIdName(plan, (n) => {
    if (inside(n.span, offset)) hit = n;
  });
  return hit;
}

/** Why a statement the resolution did not run is one. */
type NotRun = "never" | "stacked";

/**
 * The statements whose lookups the resolution did not make, each with why. A statement no plan's
 * expansion ran; one inside an `if` or a loop that a storey's expansion ran without running it
 * (the same component placed on another storey may take that `if`, and names that storey's ids);
 * and a `keep stacked`, which stands outside every `level` and is read across them.
 */
function notRun(index: IdIndex): { span: Span; why: NotRun }[] {
  const out: { span: Span; why: NotRun }[] = [];
  const everywhere = (at: number): boolean => index.reached.every((r) => r.has(at));
  const anywhere = (at: number): boolean => index.reached.some((r) => r.has(at));
  const go = (body: Statement[], parent: Statement | undefined): void => {
    for (const s of body) {
      const at = s.span?.start;
      // A `level` is split into its own plan before expansion: its statements are run, it is not.
      if (s.kind !== "level" && s.span && at !== undefined) {
        if (s.kind === "keep" && s.form === "stacked" && !anywhere(at)) out.push({ span: s.span, why: "stacked" });
        else if (!anywhere(at)) out.push({ span: s.span, why: "never" });
        else if (parent?.span && parent.kind !== "level" && !everywhere(at)) {
          // Run in one plan's expansion and not in another that ran the statement around it.
          const around = parent.span.start;
          if (index.reached.some((r) => r.has(around) && !r.has(at))) out.push({ span: s.span, why: "never" });
        }
      }
      for (const b of statementBodies(s)) go(b, s);
    }
  };
  go(index.plan.body, undefined);
  for (const c of index.plan.components.values()) go(c.body, undefined);
  return out;
}

/**
 * Where `name` is written in text the resolution never ran, so that no lookup could show whether
 * it is a reference: a word of a statement expansion did not reach ({@link notRun}), or a segment
 * of a dotted name in an expression that was not evaluated. Why the rename is refused, or undefined.
 */
function stray(index: IdIndex, source: string, name: string): string | undefined {
  const line = (at: number): number => offsetToLineCol(source, at).line;
  const has = (word: string): boolean => word === name || word.split(".").includes(name);
  const spans = notRun(index);
  if (spans.length > 0) {
    spans.sort((a, b) => a.span.start - b.span.start);
    let k = 0;
    let end = -1;
    let why: NotRun = "never";
    for (const t of lex(source).tokens) {
      for (; k < spans.length && spans[k]!.span.start <= t.start; k++)
        if (spans[k]!.span.end > end) {
          end = spans[k]!.span.end;
          why = spans[k]!.why;
        }
      if (t.start < end && t.type === "ident" && has(t.value))
        return why === "stacked"
          ? `"${name}" is named by the \`keep stacked\` on line ${line(t.start)}, which reads that id on each of its storeys, so one storey's cannot be renamed alone`
          : `"${name}" is written on line ${line(t.start)}, in a statement the plan does not run as it stands (an \`if\` not taken, a loop of no turns, or a component never placed), so it may be a reference that cannot be seen`;
    }
  }
  let found: number | undefined;
  eachExpr(index.plan, (e) => {
    if (found === undefined && e.t === "ref" && e.span && e.name.includes(".") && has(e.name))
      if (!index.read.has(e.span.start)) found = e.span.start;
  });
  return found === undefined
    ? undefined
    : `"${name}" is written on line ${line(found)}, in an expression that was not evaluated as the plan stands, so it may be a reference that cannot be seen`;
}

const errorsOf = (ds: readonly Diagnostic[]): Diagnostic[] => ds.filter((d) => d.severity === "error");
const codesOf = (ds: readonly Diagnostic[]): string =>
  ds
    .map((d) => `${d.severity}:${d.code ?? ""}`)
    .sort()
    .join(" ");

/** The index as one string, each position moved by `move`, so two texts' indexes can be compared. */
function shape(symbols: readonly IdSymbol[], move: (s: Span) => Span, rename?: (s: IdSymbol) => string): string {
  return symbols
    .map((s) => {
      const d = move(s.decl);
      const uses = s.uses.map((u) => key(move(u))).join(",");
      return `${rename?.(s) ?? s.name}@${key(d)}[${uses}]${s.blocked === undefined ? "" : "!"}`;
    })
    .join(";");
}

/**
 * Rename the indexed id at `offset` to `newName`: the edits, or the reason none is offered.
 * `undefined` when `offset` is on no element id, so the caller may try another kind of name.
 */
export function renameId(
  source: string,
  offset: number,
  newName: string,
  registry: Registry,
): RenameOutcome | undefined {
  const index = idIndex(source, registry);
  if (!index) return undefined;
  const target = symbolAt(index, offset);
  if (!target) {
    // On an `id=` name the index does not hold: say why, and never rename a binding of that name.
    const named = idNameAt(index.plan, offset);
    if (!named) return undefined;
    if (!RENAMED_KINDS.includes(named.kind))
      return {
        refused: `only the id of a room, of a wall or of an opening that another is measured from can be renamed, and this is the id of ${an(`\`${named.kind}\``)}`,
      };
    const sp = named.statement.span;
    if (index.plan.imports.length === 0 && sp && !index.reached.some((r) => r.has(sp.start)))
      return {
        refused:
          "this statement is not run as the plan stands (an `if` not taken, a loop of no turns, or a component never placed), so its references cannot be found",
      };
    return { refused: "this id did not resolve, so its references cannot be found" };
  }
  const old = target.name;
  if (newName === old) return { refused: `"${old}" is already its name` };
  if (!isLexWord(newName) || newName.includes("."))
    return { refused: `"${newName}" is not a name an \`id=\` can declare` };
  if (index.plan.imports.length > 0)
    return { refused: "the plan has an `import`, which the editor does not read, so a reference may be out of sight" };
  const errors = errorsOf(index.diagnostics);
  if (errors.length > 0)
    return {
      refused: `the plan has an error, so a reference to "${old}" may not have resolved: ${errors[0]!.message}`,
    };
  if (target.blocked !== undefined) return { refused: target.blocked };
  if (target.siblings.some((own) => own.has(newName)))
    return { refused: `"${newName}" is already declared in the same scope` };
  // A wall is also named by its category (`on exterior`): a wall id that is a category, before or
  // after, would change which walls such a reference names without any error.
  if (target.kind === "wall" && (index.categories.has(old) || index.categories.has(newName)))
    return {
      refused: `"${index.categories.has(old) ? old : newName}" is also a wall category here, and a reference may mean either`,
    };

  // Only the final segment is edited. Keep each placement's prefix: the dot in
  // `west.kitchen` and the underscore in `west.x_kitchen` split words differently.
  if (target.kind === "room") {
    const named = idNameAt(index.plan, target.decl.start);
    const missing = named?.node.label === undefined;
    const changed = (id: string, next: string) => ({
      refused: `this room ${missing ? "has no `label`" : "has an empty `label`"}, so its id is read for what the room is, and "${echoName(next)}" reads differently from "${echoName(id)}"; give the room a \`label\` first`,
    });
    let matched = false;
    for (const room of index.rooms) {
      if (!inside(room.span, target.decl.start)) continue;
      matched = true;
      if (room.label !== undefined) continue;
      const id = room.id;
      const next = id.slice(0, -old.length) + newName;
      if (readAs(id) !== readAs(next)) return changed(id, next);
    }
    // A plugin replacing `room` may omit the resolved span. In that case
    // retain the original check on the declaration without a label.
    if (!matched && named) {
      const template = named.statement.kind === "room" ? named.statement.label : undefined;
      const empty = template?.t === "str" && template.parts.length === 1 && template.parts[0] === "";
      if ((missing || empty) && readAs(old) !== readAs(newName)) return changed(old, newName);
    }
  }
  const unseen = stray(index, source, old) ?? stray(index, source, newName);
  if (unseen !== undefined) return { refused: unseen };

  const spans = [target.decl, ...target.uses].sort((a, b) => a.start - b.start);
  const edits: FixEdit[] = spans.map((span) => ({ span, newText: newName }));
  // Proof, not trust: the renamed text must resolve to the same index, with the same diagnostics.
  let renamed = "";
  let at = 0;
  for (const s of spans) {
    renamed += source.slice(at, s.start) + newName;
    at = s.end;
  }
  renamed += source.slice(at);
  const delta = newName.length - old.length;
  const edited = new Set(spans.map(key));
  const starts = spans.map((e) => e.start);
  /** Where `s` stands in the renamed text: moved by one `delta` per edit before it (a binary search). */
  const move = (s: Span): Span => {
    let lo = 0;
    let hi = starts.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (starts[mid]! < s.start) lo = mid + 1;
      else hi = mid;
    }
    const start = s.start + lo * delta;
    return { start, end: start + (s.end - s.start) + (edited.has(key(s)) ? delta : 0) };
  };
  const after = buildIndex(renamed, registry);
  if (!after) return { refused: `the plan could no longer be read with "${newName}"` };
  const fresh = errorsOf(after.diagnostics);
  if (fresh.length > 0) return { refused: `"${newName}" cannot be used here: ${fresh[0]!.message}` };
  if (
    codesOf(after.diagnostics) !== codesOf(index.diagnostics) ||
    shape(after.symbols, (s) => s) !== shape(index.symbols, move, (s) => (s === target ? newName : s.name))
  )
    return { refused: `"${newName}" would change what another reference in the plan means` };
  return { edits };
}

/** A throwaway opening asks the same resolver as a real one. Intersect the
 * available local ids across copies without retaining their geometry. */
export function jambNames(plan: PlanNode, pos: AttachPos, registry: Registry): string[] {
  const probe: { choices?: Set<string> } = {};
  jambProbes.set(pos, probe);
  try {
    resolveAllUnmemoised(plan, registry, NULL_WORLD);
    return [...(probe.choices ?? [])];
  } finally {
    jambProbes.delete(pos);
  }
}
