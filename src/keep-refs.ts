/**
 * The ids a `keep` reads, for `describe --facts keeps` and `impact`.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */

import type { KeepNode, KeepRef } from "./ast.js";
import { refsOf } from "./keep.js";

/** The refs a keep names, in the order it names them (read by `impact` and the static facts). */
export const keepRefsOf = (n: KeepNode): KeepRef[] => refsOf(n);
