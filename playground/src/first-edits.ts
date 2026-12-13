/**
 * Edit mode's side of the page's first-edit events (telemetry.ts, card RM9.117): where the plan in
 * the editor came from (a bundled plan word for word, by its `examples/` basename or a sample's
 * name; the plan this visit's link opened, `share`; or neither), what counts as the user's edit,
 * and the wiring between the editor and the sender ({@link firstEdits}, {@link editorUpdate}). Edit
 * mode's only (it alone has an editor to edit in), so nothing here is on the view path; the example
 * sources are the chunk the app has loaded. A name is all that leaves this module: never the text,
 * a label or the link. Of the editor it imports only CodeMirror's state and history, never the
 * view, so a Node test runs it, over a real history, as edit mode does
 * (`playground/test/telemetry.test.ts`).
 */
import { invertedEffects } from "@codemirror/commands";
import { StateEffect, type Transaction } from "@codemirror/state";
import type { EditOrigin } from "../worker/event-core.js";
import type { PageEvents } from "./telemetry.js";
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
 * completion), `delete.*`, `move.*` (a line or a selection moved) and `indent.*` (a line
 * reindented, card RM9.120) events. A document set from outside carries none, and Undo/Redo carry
 * `undo`/`redo`.
 */
export const isUserEdit = (t: Pick<Transaction, "isUserEvent">): boolean =>
  t.isUserEvent("input") || t.isUserEvent("delete") || t.isUserEvent("move") || t.isUserEvent("indent");

/**
 * The mark on a document set from outside (`replaceDoc`/`setDoc` in edit-mode.ts). History keeps
 * it with that step ({@link setFromOutsideHistory}), so an Undo or a Redo that crosses the step
 * carries it too, and the first-edit events take it as a set document (card RM9.120): the text it
 * brings back is no user's edit of the text the user last typed in.
 */
export const setFromOutside = StateEffect.define<null>();

/**
 * The editor extension that keeps {@link setFromOutside} in the history: undoing or redoing a
 * marked step carries the mark again, however often it is crossed.
 */
export const setFromOutsideHistory = invertedEffects.of((tr) =>
  tr.effects.some((e) => e.is(setFromOutside)) ? [setFromOutside.of(null)] : [],
);

/** Whether `t` is an Undo or a Redo that crossed a document set from outside. */
const crossesSet = (t: Pick<Transaction, "isUserEvent" | "effects">): boolean =>
  (t.isUserEvent("undo") || t.isUserEvent("redo")) && t.effects.some((e) => e.is(setFromOutside));

/** What `editorUpdate` reads of CodeMirror's `ViewUpdate`. */
export interface EditorUpdate {
  docChanged: boolean;
  transactions: readonly Pick<Transaction, "docChanged" | "isUserEvent" | "effects">[];
  startState: { doc: { toString(): string } };
  state: { doc: { toString(): string } };
}

/**
 * The editor's update listener (editor-setup.ts): a changed document is told to `onDocChanged`,
 * and, first, when a user's edit changed it ({@link isUserEdit}), to `onUserEdit` with a way to
 * read the text before the update (read only when wanted: a keystroke copies no text), then, when
 * an Undo or a Redo crossed a document set from outside, to `onSetByHistory` with the text after it.
 */
export function editorUpdate(
  u: EditorUpdate,
  onDocChanged: (source: string) => void,
  onUserEdit?: (before: () => string) => void,
  onSetByHistory?: (text: string) => void,
): void {
  if (!u.docChanged) return;
  if (onUserEdit && u.transactions.some((t) => t.docChanged && isUserEdit(t)))
    onUserEdit(() => u.startState.doc.toString());
  const text = u.state.doc.toString();
  if (onSetByHistory && u.transactions.some(crossesSet)) onSetByHistory(text);
  onDocChanged(text);
}

/**
 * How long a lookup of where a text came from (a chunk to load, a fingerprint) is waited for before
 * it is given up and its text not counted (card RM9.120): `example_open` asks about the next
 * document, so a lookup that never answers holds back no later document of the load, and an edit
 * whose lookup gave up sends no `edit_ok`, so none goes without the `example_open` it is matched to.
 */
export const LOOKUP_GIVE_UP_MS = 10_000;

/**
 * Edit mode's wiring of the first-edit events into `events` (the page's sender): `holds` when the
 * editor opens on a document, `userEdit` for each user's edit, `replaced` when the document is set
 * from outside (a plan picked, a knob let go, Format, a fix, or Undo/Redo across one of those),
 * `compiled` for each compile that lands. `example_open` goes for the first document, in the order
 * they came, that is a bundled plan or the link's plan, however the lookups' answers are ordered;
 * a document or an edit whose lookup has not answered within `giveUpMs` is not counted.
 */
export function firstEdits(
  events: Pick<PageEvents, "opened" | "wouldArm" | "edited" | "editFrom" | "replaced" | "checked">,
  linkSrc: string | null,
  builtIns: Readonly<Record<string, string>> | undefined,
  nameOf: typeof bundledName = bundledName,
  giveUpMs: number = LOOKUP_GIVE_UP_MS,
) {
  const where = (text: string) => nameOf(text, builtIns).then((name) => originOf(text, name, linkSrc));
  /** `where(text)`, rejected once `giveUpMs` has passed without an answer. */
  const whereWithin = (text: string) =>
    new Promise<string | undefined>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("lookup given up")), giveUpMs);
      where(text).then(
        (origin) => {
          clearTimeout(timer);
          resolve(origin);
        },
        (err: unknown) => {
          clearTimeout(timer);
          reject(err);
        },
      );
    });
  let opened = false;
  /** The lookups for `example_open`, one after another, so the first document asked about decides. */
  let lookups: Promise<void> = Promise.resolve();
  function holds(text: string): void {
    if (opened) return;
    lookups = lookups
      .then(async () => {
        if (opened) return;
        const origin = await whereWithin(text);
        if (origin === undefined || opened) return;
        opened = true;
        events.opened(origin);
      })
      .catch(() => undefined); // a chunk that did not load: this document is not counted
  }
  return {
    holds,
    userEdit(before: () => string): void {
      if (!events.wouldArm()) return;
      const text = before();
      const n = events.edited(text);
      if (n !== undefined)
        void whereWithin(text).then(
          (origin) => events.editFrom(n, editOrigin(origin)),
          () => undefined,
        );
    },
    replaced(text: string): void {
      events.replaced();
      holds(text);
    },
    compiled(ok: boolean, source: string, current: string): void {
      events.checked(ok, source, current);
    },
  };
}
