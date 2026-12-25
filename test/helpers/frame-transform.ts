/**
 * Two readings of a frame that only tests take (`src/frame.ts`).
 */
import type { ResolvedElement } from "../../src/ir.js";
import type { ElementDef } from "../../src/registry.js";
import { type Frame, tryTransformElement } from "../../src/frame.js";

/** Is this frame the identity (no transform at all)? */
export function isIdentity(f: Frame): boolean {
  return f.a === 1 && f.b === 0 && f.c === 0 && f.d === 1 && f.tx === 0 && f.ty === 0;
}

/**
 * {@link tryTransformElement} that THROWS (a `TypeError`) when the element cannot be
 * carried, instead of returning a {@link TransformRefusal}. It exists for tests
 * (`test/frame.test.ts` drives every built-in kind through it) and has no caller in `src/`:
 * production code — the resolver behind `compile()` — calls `tryTransformElement` and turns
 * a refusal into `E_INSTANCE_NO_TRANSFORM`, because a user-source problem is returned,
 * never thrown.
 */
export function transformElement(f: Frame, el: ResolvedElement, def?: ElementDef): ResolvedElement {
  const out = tryTransformElement(f, el, def);
  if (out === "none") throw new TypeError(`transformElement: element kind "${el.kind}" has no transform()`);
  if (out === "inherited-threw")
    throw new TypeError(`transformElement: the inherited built-in "${el.kind}" transform() threw`);
  return out;
}
