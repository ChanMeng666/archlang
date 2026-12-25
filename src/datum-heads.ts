/**
 * The head height a cased opening takes, for the manifest.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */

import { STOREY_HEIGHT } from "./datum.js";

/**
 * Head height of a leaf-less cased opening when neither the statement nor its host wall
 * declares anything — i.e. a full-height opening in a default-height storey.
 *
 * The *rule* is "as tall as the wall it sits in"; this constant is only what that rule
 * evaluates to in the default case, and a consumer should read the resolved number rather
 * than this one.
 */
export const CASED_OPENING_HEAD = STOREY_HEIGHT;
