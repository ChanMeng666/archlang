/**
 * What a move or a new width of one opening takes with it (RM9.911): the openings measured from its
 * jamb (`at 400 from sky.end to jamb`), and those measured from them in turn. Lint-only.
 *
 * A measured opening stands on the same straight segment as its anchor, so a move shifts every one
 * by the same distance along the host. A new width shifts each side by its own amount. An opening that is
 * itself measured to a near jamb keeps that jamb. Any other keeps its centre.
 *
 * The index is built once per storey, and only when a cut is an anchor. Names are cut and counted,
 * so a long chain or a long id adds a bounded sentence.
 */

import { toMatrix } from "../algebra/d4.js";
import type { Diagnostic } from "../diagnostics.js";
import { echoName } from "../element-name.js";
import type { WallSegment } from "../geometry.js";
import { maxOf, minOf } from "../many.js";
import type { LintContext } from "./context.js";
import { type Hosted, KIND_WORD } from "./element-phrases.js";

const EPS = 1e-6;

/** How many carried openings a sentence names before it counts the rest, and how far it counts. */
const MAX_NAMED = 3;
export const MAX_COUNTED = 100;

/** The most carried openings a move is searched for. Past it the warning names them and quotes no place. */
export const MAX_CARRIED = 20;
const MAX_NAME = 60;

interface Index {
  byId: Map<string, Hosted>;
  /** The openings measured directly from each anchor, by the anchor's id. */
  from: Map<string, Hosted[]>;
}

const INDEX = new WeakMap<LintContext, Index>();

/** The id of the opening `el` is measured from: the written name is local to its component. */
function anchorId(el: Hosted): string | undefined {
  const name = el._jamb?.opening;
  return name === undefined || el._instance === undefined ? name : `${el._instance}.${name}`;
}

function indexOf(ctx: LintContext): Index {
  let index = INDEX.get(ctx);
  if (!index) {
    index = { byId: new Map(), from: new Map() };
    for (const e of ctx.ir.elements) {
      if (e.kind !== "door" && e.kind !== "window" && e.kind !== "opening") continue;
      if (e._jambAnchor) index.byId.set(e.id, e);
      const id = anchorId(e);
      if (id === undefined) continue;
      const mine = index.from.get(id);
      if (mine) mine.push(e);
      else index.from.set(id, [e]);
    }
    INDEX.set(ctx, index);
  }
  return index;
}

/** Every opening that moves when `el` does, nearest first. Empty unless another is measured from it.
 * A caller that only names them passes how many it reads. */
export function carriedBy(ctx: LintContext, el: Hosted, most = Infinity): Hosted[] {
  if (!el._jambAnchor) return [];
  const { from } = indexOf(ctx);
  // Each opening has one anchor, already placed when it is read, so no chain returns to its start.
  const out: Hosted[] = [];
  for (let at: Hosted | undefined = el, i = 0; at; at = out[i++])
    for (const e of from.get(at.id) ?? []) {
      if (out.length >= most) return out;
      out.push(e);
    }
  return out;
}

/** Does moving `el` move `other`? Reads up from `other`, so a long chain after it costs nothing. */
export function carries(ctx: LintContext, el: Hosted, other: Hosted): boolean {
  if (!el._jambAnchor) return false;
  const { byId } = indexOf(ctx);
  // Only as far as a chain that a move is searched for.
  for (let at: Hosted | undefined = other, i = 0; at && i <= MAX_CARRIED; i++) {
    const id = anchorId(at);
    if (id === undefined) return false;
    if (id === el.id) return true;
    at = byId.get(id);
  }
  return false;
}

/** +1 when `el` lies towards `seg.b` from the mark it is measured from, -1 when towards `seg.a`. */
function side(ctx: LintContext, el: Hosted, seg: WallSegment): number {
  const r = el._jamb;
  const frame = ctx.frameOf(el);
  if (!r || !frame) return 0;
  const [a, b, c, d] = toMatrix(frame);
  const [x, y] = r.run.vertical ? [b, d] : [a, c];
  return Math.sign(x * (seg.b.x - seg.a.x) + y * (seg.b.y - seg.a.y)) * r.direction;
}

/** Does `el` still lie, with the opening it is measured from, on the run its position is written
 *  on once it has moved by `shift` along `seg`? The compiler refuses it otherwise. */
export function staysOnRun(
  ctx: LintContext,
  el: Hosted,
  seg: WallSegment,
  shift: number,
  anchorWidth = indexOf(ctx).byId.get(anchorId(el) ?? "")?.width,
): boolean {
  const r = el._jamb;
  const s = side(ctx, el, seg);
  if (!r || !s || anchorWidth === undefined) return false;
  const near = r.hook + s * r.direction * shift;
  const ends = [near - r.direction * anchorWidth, near + r.direction * (r.gap + el.width)];
  return minOf(ends) >= r.run.r0 - EPS && maxOf(ends) <= r.run.r1 + EPS;
}

/** How far each carried opening moves along `seg` when `el` is written `width` wide. */
export function resizeShifts(ctx: LintContext, el: Hosted, seg: WallSegment, width: number): Map<Hosted, number> {
  const grow = width - el.width;
  const own = side(ctx, el, seg);
  // The near jamb stays where it is measured to. A centre stays half-way between both.
  const hi = own > 0 ? grow : own < 0 ? 0 : grow / 2;
  const { from } = indexOf(ctx);
  const out = new Map<Hosted, number>();
  for (const e of from.get(el.id) ?? []) {
    const shift = side(ctx, e, seg) > 0 ? hi : hi - grow;
    if (Math.abs(shift) <= EPS) continue;
    for (const x of [e, ...carriedBy(ctx, e)]) out.set(x, shift);
  }
  return out;
}

const cutName = (id: string) =>
  id.length > MAX_NAME
    ? echoName(id)
        .slice(0, MAX_NAME)
        .replace(/[\ud800-\udbff]$/, "") + "…"
    : id;

/** The carried openings as a sentence names them: `window "next"`, at most three and a count. */
export function carriedNames(els: readonly Hosted[]): string {
  const named = els.slice(0, MAX_NAMED).map((e) => {
    // An opening with no id is found by where it stands.
    const at = e._idAuthored === true ? "" : ` at (${Math.round(e.at.x)}, ${Math.round(e.at.y)})`;
    return `${KIND_WORD[e.kind]} "${cutName(e.id)}"${at}`;
  });
  const more = els.length - named.length;
  if (more > 0) named.push(els.length >= MAX_COUNTED ? `at least ${more} more` : `${more} more`);
  return named.length < 2 ? (named[0] ?? "") : `${named.slice(0, -1).join(", ")} and ${named.at(-1)!}`;
}

/** Words of a remedy that moves or resizes an opening. */
const CHANGES = /\b(?:move|widen|narrow|narrower|width|slide it along)\b/i;

/**
 * The line a warning gains when one of its hints would move or resize an anchor. It is read off the
 * finished diagnostic, so a rule that words its own remedy cannot leave it out. A hint that already
 * names what it carries keeps its exact distances and gains nothing.
 */
export function carryHint(ctx: LintContext): (d: Diagnostic) => string | undefined {
  let anchors: { at: Map<string, Hosted[]>; ids: Map<string, Hosted> } | undefined | null;
  const read = () => {
    const at = new Map<string, Hosted[]>();
    const ids = new Map<string, Hosted>();
    for (const e of ctx.ir.elements) {
      if ((e.kind !== "door" && e.kind !== "window" && e.kind !== "opening") || !e._jambAnchor) continue;
      ids.set(e.id, e);
      if (!e.span) continue;
      const k = `${e._file ?? ""}:${e.span.start}:${e.span.end}`;
      const mine = at.get(k);
      if (mine) mine.push(e);
      else at.set(k, [e]);
    }
    return ids.size ? { at, ids } : null;
  };
  return (d) => {
    if (anchors === undefined) anchors = read();
    if (!anchors || !d.hints?.some((h) => CHANGES.test(h)) || d.hints.some((h) => h.includes("also moves"))) return;
    const found = new Set(d.span ? anchors.at.get(`${d.file ?? ""}:${d.span.start}:${d.span.end}`) : []);
    for (const h of d.hints)
      for (const m of h.matchAll(/["`]([^"`]+)["`]/g)) {
        const e = anchors.ids.get(m[1]!);
        if (e) found.add(e);
      }
    if (found.size === 0) return;
    const lines = [...found]
      .slice(0, 2)
      .map((e) => `${KIND_WORD[e.kind]} "${cutName(e.id)}" also moves ${carriedNames(carriedBy(ctx, e, MAX_COUNTED))}`);
    return `Moving ${lines.join(", and moving ")}, measured from its jamb; a new width can too. Check where that lands.`;
  };
}
