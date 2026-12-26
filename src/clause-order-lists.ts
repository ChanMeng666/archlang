/**
 * The statements whose clauses, and whose `id=`, come in any order: what the spec's text and the grammar are made from.
 * Apart because the playground takes whole files (`src/compile-path.ts`), and the parser reads the types alone.
 */

/**
 * The statements whose clauses after the placement come in any order: each calls
 * `readClauses` (`./clause-order.ts`) with its keyword (a `strip`'s room under `room`). The spec's sentence reads
 * this list, and `test/clause-order-byte-identity.test.ts` holds it to the calls in `src/`.
 */
export const ORDER_FREE_STATEMENTS = ["room", "furniture", "door", "window", "opening", "outdoor"] as const;

/**
 * The statements whose `id=` may also follow the kind word: each calls `idAfterKind` with
 * its keyword. The spec's rule 6 reads this list, and `test/clause-order-byte-identity.test.ts`
 * holds it to the calls in `src/`.
 */
export const ID_AFTER_KIND_STATEMENTS = ["furniture", "door", "window", "outdoor", "wall"] as const;
