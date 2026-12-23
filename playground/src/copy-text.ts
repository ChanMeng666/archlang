/**
 * Writing text to the clipboard when it may not be ready yet (card RM9.447: Copy for LLM pressed
 * while the fix texts load). A browser lets a page write only while the press that asked for it is
 * fresh, and Safari counts a wait on the network as the end of it. So a text still to come is handed
 * over as a promise inside a `ClipboardItem`, in the press itself, and the browser waits for it. Pure
 * over the clipboard it is given (`playground/test/copy-text.test.ts`).
 */

type TextItem = new (data: Record<string, Promise<Blob>>) => ClipboardItem;

/** The text never came, so nothing was copied; `cause` is why. A refused write is not one. */
export class TextNotReady extends Error {
  constructor(cause: unknown) {
    super("the text to copy did not load", { cause });
  }
}

/**
 * Copy `text`. The write starts in the calling task, before any await, whichever form it takes. It
 * rejects with {@link TextNotReady} when a promised text rejects (at once, whatever the browser does
 * with its own pending write), and with the browser's error when the write is refused.
 */
export function copyText(
  text: string | Promise<string>,
  clipboard: Pick<Clipboard, "write" | "writeText"> = navigator.clipboard,
  Item: TextItem | undefined = globalThis.ClipboardItem as TextItem | undefined,
): Promise<void> {
  if (typeof text === "string") return clipboard.writeText(text);
  const ready = text.catch((err: unknown) => {
    throw new TextNotReady(err);
  });
  let write: Promise<void>;
  try {
    if (!Item) throw new TypeError("no ClipboardItem");
    const blob = ready.then((t) => new Blob([t], { type: "text/plain" }));
    // A browser that drops the item leaves this promise to nobody; its failure is reported below.
    blob.catch(() => {});
    write = clipboard.write([new Item({ "text/plain": blob })]);
  } catch {
    // An older browser, whose items hold no promise: write once the text is here, if it still may.
    write = ready.then((t) => clipboard.writeText(t));
  }
  // `ready` is first, so a load that failed is what is reported, not the write it took with it.
  return Promise.all([ready, write]).then(() => undefined);
}
