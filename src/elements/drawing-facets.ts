/** The part of the element table used on the drawing path. */
import type { ElementKind, Statement } from "../ast.js";
import type { KindFacets } from "./facets.js";

// The drawing reads only this column. Keep the other columns with the reports and
// editor, with a type check that every row still gives exactly the same answer.
export const LABEL_FIELDS = { furniture: "category", outdoor: "surface" } as const satisfies Partial<
  Record<ElementKind, NonNullable<KindFacets["label"]>>
>;
type LabelFields = typeof LABEL_FIELDS;
export type LabelColumn = {
  [K in ElementKind]: { label: K extends keyof LabelFields ? LabelFields[K] : null };
};

export function labelField(kind: string): KindFacets["label"] {
  return Object.hasOwn(LABEL_FIELDS, kind) ? LABEL_FIELDS[kind as keyof LabelFields] : null;
}

/**
 * A statement switch must account for every element kind. Callers can list the
 * kinds that do nothing here as an explicit union instead of emitting empty
 * cases. Never infer that list from the value being checked, or a newly added
 * kind would silently pass.
 */
export function nonElementKind<Skipped extends ElementKind = never>(
  _kind: Exclude<Statement["kind"], ElementKind> | NoInfer<Skipped>,
): void {
  // Type-level only.
}
