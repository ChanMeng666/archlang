/**
 * What an element is called: the one reading of a `label`, shared by every place that names a room,
 * a surface, a zone or a piece of furniture.
 *
 * `label ""` draws no name, so it names nothing: it reads as no label, and the element goes by its
 * id (a piece of furniture by its category). The `label` FIELD of a result (`describe().rooms[]`,
 * Plan JSON) still says `""` where the author wrote it: that is what the source holds, not a name.
 * `test/id-readers.test.ts` refuses a `label ?? id` written anywhere else.
 */

/** The label as a name: `undefined` for no label and for `label ""`. */
export const writtenLabel = (e: { readonly label?: string }): string | undefined => e.label || undefined;

/** The element's label, or its id when it has none. Whole, for a reader that classifies the text or fills a table. */
export const nameOrId = (e: { readonly id: string; readonly label?: string }): string => writtenLabel(e) ?? e.id;

/** The longest name a diagnostic quotes: a longer one is cut, so a report stays far smaller than its plan. */
export const ECHO_NAME_MAX = 200;

/** A name as a diagnostic quotes it: cut at {@link ECHO_NAME_MAX} UTF-16 units, never inside a surrogate
 *  pair. A combining mark, or a part of a joined emoji, can still be cut from what it belongs to. */
export function echoName(name: string): string {
  if (name.length <= ECHO_NAME_MAX) return name;
  const last = name.charCodeAt(ECHO_NAME_MAX - 1);
  return `${name.slice(0, last >= 0xd800 && last <= 0xdbff ? ECHO_NAME_MAX - 1 : ECHO_NAME_MAX)}…`;
}

/** {@link writtenLabel} as a diagnostic quotes it. */
export const echoLabel = (e: { readonly label?: string }): string | undefined =>
  e.label ? echoName(e.label) : undefined;

/** Is the label too long for a diagnostic to quote whole? */
export const isCut = (e: { readonly label?: string }): boolean => (e.label?.length ?? 0) > ECHO_NAME_MAX;

/** A piece of furniture as a diagnostic names it: its label, else its category. */
export const pieceName = (f: { readonly category: string; readonly label?: string }): string =>
  echoLabel(f) ?? f.category;
