/**
 * The statement-order oracle: write a plan's statements in another order and nothing it says changes.
 *
 * A plan's top-level statements that name their own id (`room id=a …`, `wall id=w …`) read the same
 * wherever they stand: rooms are placed before walls, walls before openings (ADR 0028), and a reference
 * finds its target by name. So a permutation of those statements among their own slots is the same
 * plan, and every fact about it must agree up to the order the facts are LISTED in: `describe()`'s
 * arrays follow the source, and a drawing paints in source order.
 *
 * {@link reorder} permutes the statements in the source text (each keeps its own bytes);
 * {@link orderFreeFacts} is what is compared: `describe()` with every id-keyed array sorted, `lint()`
 * as a multiset of code + message + hints, and the drawing as a multiset of primitives, label
 * positions included. Statements with an auto id (`door_1`) keep their slots, since their names
 * count the statements before them.
 */

import type { PlanNode, Statement } from "../../src/ast.js";
import { compile, describe, ELEMENT_KIND_STAGES, lint, parse, type Scene, type World } from "../../src/index.js";
import { canonPrim } from "./d4-oracle.js";

/** Deterministic 32-bit generator (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The top-level statements a permutation may move: elements whose id is written in their own text. */
export function movable(plan: PlanNode, src: string, kinds?: ReadonlySet<string>): Statement[] {
  return plan.body.filter((s) => {
    if (!s.span || !(s.kind in ELEMENT_KIND_STAGES) || (kinds && !kinds.has(s.kind))) return false;
    const id = (s as { id?: string }).id;
    if (!id) return false;
    return new RegExp(`(^|[^\\w.])${escapeRe(id)}($|[^\\w.])`).test(src.slice(s.span.start, s.span.end));
  });
}

/** `src` with its movable statements written in `order` (indices into `movable(...)`), each in a slot one held. */
export function reorder(src: string, slots: readonly Statement[], order: readonly number[]): string {
  const sorted = [...slots].sort((a, b) => a.span!.start - b.span!.start);
  let out = "";
  let at = 0;
  sorted.forEach((slot, i) => {
    const from = sorted[order[i]!]!;
    out += src.slice(at, slot.span!.start) + src.slice(from.span!.start, from.span!.end);
    at = slot.span!.end;
  });
  return out + src.slice(at);
}

/** A seeded shuffle of `0..n-1`. */
export function shuffled(n: number, rand: () => number): number[] {
  const p = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [p[i], p[j]] = [p[j]!, p[i]!];
  }
  return p;
}

/**
 * `describe()` with listing order removed: object keys are sorted (a map keyed by room id follows
 * the source) and an array of rows or of strings is sorted by content. A ring's vertices are rows
 * too, so a ring reads as its vertex set here; the drawing's facts carry its edges.
 */
export function unordered(v: unknown): unknown {
  if (Array.isArray(v)) {
    const items = v.map(unordered);
    if (items.length < 2 || !items.every((x) => typeof x === "string" || (typeof x === "object" && x !== null)))
      return items;
    const keyed = items.map((x) => [JSON.stringify(x), x] as const);
    return keyed.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([, x]) => x);
  }
  if (typeof v === "object" && v !== null)
    return Object.fromEntries(
      Object.entries(v)
        .filter(([k]) => !LISTED_KEYS.has(k))
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, x]) => [k, unordered(x)]),
    );
  return typeof v === "string" ? pairNames(v) : v;
}

/** Keys that say where a row stands in the source: the caption's room list and a schedule row's number. */
const LISTED_KEYS: ReadonlySet<string> = new Set(["caption", "no"]);

/**
 * A wall `walls from rooms` derives between two rooms is named `<first written>|<second>`, and its
 * cased opening `…:open` after it. The name is a label of the pair, so it is read as the pair here.
 */
export const pairNames = (s: string): string =>
  s.replace(/([\w.]+)\|([\w.]+)/g, (_m, a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`));

/** Every leaf path where two canonical values differ, as `path: a -> b`. */
export function leafDiff(a: unknown, b: unknown, path = "", out: string[] = []): string[] {
  if (JSON.stringify(a) === JSON.stringify(b)) return out;
  const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;
  if (isObj(a) && isObj(b) && Array.isArray(a) === Array.isArray(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) leafDiff(a[k], b[k], `${path}.${k}`, out);
  } else out.push(`${path}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`);
  return out;
}

export interface OrderFreeFacts {
  describe: string;
  lint: string[];
  diagnostics: string[];
  scene: string[];
}

/**
 * The drawing with paint order removed: every primitive an element draws, its room label where the
 * label pass left it, the wall fabric and the `dims auto` chains. The marks listed in source order
 * (schedule rows, legend, title block) are not element facts and are left out.
 */
function sceneFacts(scene: Scene): string[] {
  const out: string[] = [];
  for (const n of scene.nodes) {
    const owner =
      n.elementId ??
      (n.layer === "wallFill" || n.layer === "wallFace" || n.layer === "dims" ? `@${n.layer}` : undefined);
    if (owner === undefined || n.prim.t === "hatch") continue;
    out.push(
      `${pairNames(owner)} ${n.layer} ${canonPrim(n.prim)}${n.prim.t === "text" ? ` ${JSON.stringify(n.prim.value)}` : ""}`,
    );
  }
  return out.sort();
}

/** Everything a plan says, with the order of listing removed. */
export function orderFreeFacts(src: string, world?: World): OrderFreeFacts {
  const opts = world ? { world } : {};
  const out = compile(src, { ...opts, annotate: true });
  const msg = (d: { code?: string; message: string; hints?: readonly string[] }) =>
    pairNames(`${d.code} | ${d.message} | ${(d.hints ?? []).join(" / ")}`);
  return {
    describe: JSON.stringify(unordered(describe(src, opts))),
    lint: lint(src, opts).map(msg).sort(),
    diagnostics: out.diagnostics.map(msg).sort(),
    scene: out.scene ? sceneFacts(out.scene) : [],
  };
}

export { parse };
