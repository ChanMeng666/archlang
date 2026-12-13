/**
 * Where the plan in the editor came from, for the page's first-edit events (telemetry.ts, card
 * RM9.117): a bundled plan word for word (an `examples/` basename or a sample's name), the plan
 * this visit's link opened (`share`), or neither. Edit mode's only (it alone has an editor to edit
 * in), so nothing here is on the view path; the example sources are the chunk the app has loaded.
 * A name is all that leaves this module: never the text, a label or the link. What counts as the
 * user's edit is here too ({@link isUserEdit}, which editor-setup.ts asks), so a Node test reads it
 * without the editor's modules.
 */
import type { Transaction } from "@codemirror/state";
import type { EditOrigin } from "../worker/event-core.js";
import { builtInNameFor, lfSource, sourceDigest } from "./source-digest.js";

/**
 * The origin of `src`, given the bundled plan it is word for word (`name`, if any) and the plan
 * this visit's link opened (`linkSrc`, null for none): that name, else `share` when `src` is the
 * link's plan, else undefined. A link to a bundled plan opens that plan, so it is known by its name.
 */
export function originOf(src: string, name: string | undefined, linkSrc: string | null): string | undefined {
  return name ?? (linkSrc !== null && lfSource(linkSrc) === lfSource(src) ? "share" : undefined);
}

/** An origin as `edit_ok` carries it: a bundled plan is `example`, the link's plan `share`, else `blank`. */
export const editOrigin = (origin: string | undefined): EditOrigin =>
  origin === undefined ? "blank" : origin === "share" ? "share" : "example";

/**
 * The name of the bundled plan `src` is word for word, if any: an example or a sample by its text,
 * a showcase plan whose source has not loaded by its fingerprint (`builtIns`, the page's
 * `#planData`, as main.ts knows one).
 */
export async function bundledName(src: string, builtIns: Readonly<Record<string, string>> | undefined) {
  const [examples, samples] = await Promise.all([import("./examples.js"), import("./samples.js")]);
  const name = examples.exampleNameFor(src) ?? samples.sampleNameFor(src);
  if (name !== undefined || !builtIns) return name;
  try {
    return builtInNameFor(await sourceDigest(src), builtIns);
  } catch {
    return undefined; // no Web Crypto: no plan is known by its fingerprint
  }
}

/**
 * A transaction the user made by editing: CodeMirror's `input.*` (typing, paste, drop, a
 * completion), `delete.*` and `move.*` (a line or a selection moved) events. A document set from
 * outside carries none, and Undo/Redo carry `undo`/`redo`.
 */
export const isUserEdit = (t: Pick<Transaction, "isUserEvent">): boolean =>
  t.isUserEvent("input") || t.isUserEvent("delete") || t.isUserEvent("move");
