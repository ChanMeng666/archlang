/**
 * The `x` and `y` fields that are not absolute plan positions (card RM9.580; the move law in
 * `test/helpers/hostile-laws.ts`).
 *
 * The move law holds every field named `x` or `y` to exactly the move along its axis: a position
 * that comes back unchanged is the old position. A field listed here is measured from something
 * that moves with the plan, so it may also stay as it is; it is still held to "nothing, or the
 * move along one axis". Keyed by `parent.key`, each with what it is measured from.
 */
export const RELATIVE_FIELDS: Readonly<Record<string, string>> = {
  "step.x": "`symmetry.repeats[].step` is the offset from one repeat to the next",
  "step.y": "`symmetry.repeats[].step` is the offset from one repeat to the next",
};
