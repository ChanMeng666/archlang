/**
 * The byte span of an element statement's `id=<name>` name, and of the one word a did-you-mean
 * fix rewrites (AF2), kept beside the AST. A leaf: the parser records spans here and the resolver
 * reads them, so reading one never loads the parser. Kept here for the same reason: the clause a call on a
 * roof's line may have been meant as ({@link roofClauseOf}).
 */

import type { Span } from "./diagnostics.js";

/**
 * The byte span of each element statement's `id=<name>` NAME, kept beside the AST rather than
 * in it, so the AST (and every projection of it, `arch ast --json` included) is unchanged. Read
 * by a diagnostic that is about the id itself (`E_WALL_ID_RESERVED`).
 */
const ID_SPANS = new WeakMap<object, Span>();

/** The span of a parsed element's authored `id=` name, when it has one. */
export function idSpanOf(node: object): Span | undefined {
  return ID_SPANS.get(node);
}

/** Record the span of a parsed element's authored `id=` name. */
export function recordIdSpan(node: object, span: Span): void {
  ID_SPANS.set(node, span);
}

/**
 * The byte span of the one word a did-you-mean fix rewrites (AF2), kept beside the AST for the
 * same reason: a furniture statement's kind word (keyed by its node), a relational room's
 * reference id (keyed by its `rel`), and each written point of a room's shape, its `at` or a vertex
 * of its straight `polygon` edges (keyed by the point).
 */
const WORD_SPANS = new WeakMap<object, Span>();

/** The span of the word recorded for `key`, when the parser recorded one. */
export function wordSpanOf(key: object): Span | undefined {
  return WORD_SPANS.get(key);
}

/** Record the span of the word a fix for `key` would rewrite. */
export function recordWordSpan(key: object, span: Span): void {
  WORD_SPANS.set(key, span);
}

/**
 * The clause a component call on a roof's line may have been meant as (`eaves (2400)`), written as one:
 * `eaves 2400` (`W_ROOF_WORD_PLACED`, card RM9.136). Keyed by the call's node.
 */
const ROOF_CLAUSES = new WeakMap<object, string>();

/** The clause recorded for a call, when the parser recorded one. */
export function roofClauseOf(call: object): string | undefined {
  return ROOF_CLAUSES.get(call);
}

/** Record the clause a call may have been meant as. */
export function recordRoofClause(call: object, clause: string): void {
  ROOF_CLAUSES.set(call, clause);
}
