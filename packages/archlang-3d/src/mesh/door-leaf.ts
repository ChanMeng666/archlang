/**
 * A door leaf's thickness (mm), the slot its lining leaves for it: a drafting default, ledgered `door-leaf-40`.
 * Alone in its module, with no import: the mesh builder and the preview in a page (`door-lift.ts`) both read it, and
 * the page carries no mesh builder (`test/browser-safety.test.ts`).
 */
export const LEAF_MM = 40;
