/**
 * What the viewer saves, what the files are called, and the routes a file can take out of the page
 * (`page.ts` wires them to the buttons).
 *
 * Two files, each named for its own bytes:
 *  - the drawing, `archlang-plan-<8 hex>[-L<level>][-draft].svg`: the compiler's own text exactly as
 *    the result carried it, the 8 hex being the start of the SHA-256 of THOSE bytes, so two drawings
 *    never share a name, not even one source drawn with and without an overlay;
 *  - the call's `.arch` original, `archlang-plan-<8 hex>[-draft].arch`: the input's own text, the 8 hex
 *    being the start of the result's `source_hash`, which `pairing.ts` has checked against that text.
 *    It exists only for a paired result of a `source` call; the viewer never rebuilds a source from a
 *    drawing or from Plan JSON.
 * `-draft` says the file was taken while its findings were not proven empty: any finding listed
 * (compile diagnostics or lint, error or warning alike), or the list still loading. Nothing is added to
 * the bytes.
 *
 * Three routes, chosen at the click, and none says "saved" for what it cannot see:
 *  - host: the host's `downloadFile` capability (MCP Apps `ui/download-file`; the SDK's `App.downloadFile`
 *    does not check the capability itself, so the page does, from `getHostCapabilities().downloadFile`).
 *    The result's `isError` is the host's only word: absent, it is "no error", never "written to disk";
 *    set, the host refused or the person cancelled; a rejected request is a failure, and so is no
 *    answer within {@link DOWNLOAD_ANSWER_MS};
 *  - local: a Blob and an `a[download]`, only in a page that is the top-level document. A browser gives
 *    no signal that a download happened, so the page says it asked;
 *  - manual: in a framed page whose host did not offer `downloadFile`. A sandboxed frame without
 *    `allow-downloads` drops an `a[download]` silently and the page cannot see its own sandbox, so no
 *    download is attempted; the file's text is shown selected, with its name, to save by hand.
 */

/**
 * How long the viewer waits for the host's answer to `ui/download-file`. The SDK gives up after 60 s,
 * but this answer can wait for a person: the host may ask them to confirm the download and where to
 * keep it. Past 60 s the page would say "No answer" and open the by-hand text beside a dialog that is
 * still open. Ten minutes covers that and still ends, so a host that never answers gives the button
 * back and the person gets the text.
 */
export const DOWNLOAD_ANSWER_MS = 600_000;

export type FileKind = "svg" | "arch";

/** One file, frozen at the click: what was shown then, under the name it then had. */
export interface SaveFile {
  kind: FileKind;
  name: string;
  mime: string;
  text: string;
}

export const MIME: Record<FileKind, string> = { svg: "image/svg+xml", arch: "text/plain" };

const HEX64 = /^[0-9a-f]{64}$/;

/** A file's name from the start of its own SHA-256 (`hash`, 64 lowercase hex), the storey a drawing is of, and the draft mark. */
export function fileName(kind: FileKind, o: { hash?: string; level?: number; draft: boolean }): string {
  const id = o.hash !== undefined && HEX64.test(o.hash) ? `-${o.hash.slice(0, 8)}` : "";
  const level = kind === "svg" && o.level !== undefined ? `-L${o.level}` : "";
  return `archlang-plan${id}${level}${o.draft ? "-draft" : ""}.${kind}`;
}

/**
 * Whether a file of `text` is what `shown` (the sanitised element `svgElement` built from it) draws:
 * the text opens with `<svg`, parses as XML, and the sanitiser removed no element, no attribute, no
 * comment and no processing instruction (inside the root or after it). A comment draws nothing, but the
 * file would carry text the person was never shown; the compiler writes neither. A CDATA section is not
 * counted: the sanitiser keeps its text.
 * The compiler's own output is never changed by it (`svg-sanitize.ts`), so a real drawing passes;
 * one that was cleaned does not, and is then not offered, because its bytes would not be the drawing
 * on show. `svgElement` adds a `width` and a `height` to a sizeless root; those are not counted.
 */
export function keepsEverything(text: string, shown: Element, parser: DOMParser): boolean {
  const body = text.trimStart(); // as the page does before it draws
  if (!body.startsWith("<svg")) return false;
  const doc = parser.parseFromString(body, "image/svg+xml");
  const root = doc.documentElement;
  if (root.nodeName !== "svg" || doc.getElementsByTagName("parsererror").length > 0) return false;
  // NodeFilter.SHOW_PROCESSING_INSTRUCTION | NodeFilter.SHOW_COMMENT; the sanitiser leaves none of either.
  if (doc.createTreeWalker(doc, 0x40 | 0x80).nextNode()) return false;
  const tally = (r: Element) => {
    let elements = 1;
    let attributes = r.attributes.length;
    for (const e of Array.from(r.querySelectorAll("*"))) {
      elements++;
      attributes += e.attributes.length;
    }
    return { elements, attributes };
  };
  const was = tally(root);
  const now = tally(shown);
  const sized = ["width", "height"].filter((a) => !root.hasAttribute(a) && shown.hasAttribute(a)).length;
  return was.elements === now.elements && was.attributes === now.attributes - sized;
}

/** What `ui/download-file` carries for one file: an embedded text resource, never a link to a URL holding the source. */
export function hostContents(f: SaveFile) {
  return [{ type: "resource" as const, resource: { uri: `file:///${f.name}`, mimeType: f.mime, text: f.text } }];
}

/** Whether `win` is the top-level document, the only page where an `a[download]` is tried. */
export function isTopLevel(win: Window): boolean {
  return win.parent === win;
}

/**
 * Hands a file to the browser with a Blob and an `a[download]`. The previous Blob URL is released at
 * the next save, never on a timer, so one stays alive at most until the page goes.
 */
export function localSaver(doc: Document): (f: SaveFile) => void {
  const win = doc.defaultView as Window & typeof globalThis;
  let last: string | undefined;
  return (f) => {
    const url = win.URL.createObjectURL(new win.Blob([f.text], { type: f.mime }));
    if (last !== undefined) win.URL.revokeObjectURL(last);
    last = url;
    const a = doc.createElement("a");
    a.href = url;
    a.download = f.name;
    a.hidden = true;
    doc.body.append(a);
    a.click();
    a.remove();
  };
}
