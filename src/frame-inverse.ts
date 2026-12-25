/**
 * The inverse of an instance's frame, for `repair()`.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */
import { type Frame, det } from "./frame.js";

/** The inverse frame (global → local). Exact: `M⁻¹ = adj(M)/det`, and `det = ±1`. */
export function inverse(f: Frame): Frame {
  const dt = det(f);
  const a = f.d / dt;
  const b = -f.b / dt;
  const c = -f.c / dt;
  const d = f.a / dt;
  return {
    a,
    b,
    c,
    d,
    tx: -(a * f.tx + b * f.ty),
    ty: -(c * f.tx + d * f.ty),
    prefix: "",
    component: f.component,
    rotate: 0,
  };
}
