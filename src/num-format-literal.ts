/**
 * A number literal printed losslessly: `arch fmt` and the DXF's coordinates.
 * Apart because the playground takes whole files (`src/compile-path.ts`), and no drawing prints one.
 */
import { fmtSource, plainDigits } from "./num-format.js";

/**
 * A number literal as `arch fmt` writes it back: LOSSLESS, so the printed text always reads back
 * as exactly `n` (M.8). {@link fmtSource} whenever that already reads back as `n` — so every value
 * on the 0.001 mm lattice keeps the historical bytes — else the shortest decimal that does
 * ({@link plainDigits}): `0.0004` stays `0.0004` and `1.0005` stays `1.0005`, where `fmtSource`
 * wrote `0` and `1.001`. It differs from `fmtSource` exactly where `fmtSource` would have moved
 * the value. Non-finite → `"0"`, the `fmt3` backstop (the lexer never yields one).
 */
export function fmtLiteral(n: number): string {
  const s = fmtSource(n);
  return !Number.isFinite(n) || Number(s) === n ? s : plainDigits(n);
}
