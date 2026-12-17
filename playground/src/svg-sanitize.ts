/**
 * The one way a compiled SVG string becomes a DOM node in a browser surface. The compiler emits
 * only `circle defs desc g line mask path pattern polygon rect svg text title tspan`, all in the SVG
 * namespace, so none of what is removed here is ever in a real drawing (the examples round-trip in
 * `playground/test/svg-sanitize.test.ts` pins that); this is the second layer behind the
 * compiler's escaping, not a general-purpose sanitiser for hostile SVG.
 *
 * Two paths, one result:
 *  - fast: text that is plainly the compiler's own vocabulary ({@link isPlainSvg}: only those
 *    tags, one SVG `xmlns`, no `on*`, no `href`, no non-local CSS URL, no entity tricks) can
 *    contain nothing to remove,
 *    so it is parsed once, as `innerHTML` always was, and no tree walk is spent on it;
 *  - full: anything else is parsed as XML and cleaned. It removes every element outside the SVG
 *    namespace (an XHTML `iframe`, `embed`, `object`, `form`...); the SVG `script`,
 *    `foreignObject`, `style`, `set`, `animate*` and `discard` elements (SMIL
 *    `<set attributeName="href" to="javascript:...">` rewrites a link after parsing); every `on*`
 *    attribute; every `href`/`xlink:href` that is not a fragment, a relative path or an
 *    `http:`, `https:` or `mailto:` URL; and non-local CSS URLs in presentation attributes.
 *
 * Three byte-identical copies exist, because the surfaces cannot share an import (the web
 * component is published with the core as its only peer, the MCP viewer is its own esbuild
 * bundle): `playground/src/`, `packages/web-component/src/` and `packages/mcp-worker/src/viewer/`.
 * `playground/test/svg-sanitize.test.ts` holds them equal; change all three.
 */

const SVG_NS = "http://www.w3.org/2000/svg";

/** SVG elements removed with their subtrees (lower-cased local names). */
const BLOCKED = new Set([
  "script",
  "foreignobject",
  "style",
  "set",
  "animate",
  "animatemotion",
  "animatetransform",
  "animatecolor",
  "discard",
]);

/** Attributes whose value is a URL (`href`, `xlink:href`). */
const isHref = (name: string): boolean => /(^|:)href$/i.test(name);

/**
 * Whether a link value may stay: a fragment, a relative path, or `http:`/`https:`/`mailto:`.
 * URL parsing skips C0 controls and spaces, leading and inside (a tab splits nothing), so they are
 * stripped first; every other scheme (`javascript:`, `data:`, `vbscript:`, `blob:`...) goes.
 */
const isSafeLink = (value: string): boolean => {
  const v = Array.from(value)
    .filter((c) => c.charCodeAt(0) > 0x20)
    .join("")
    .toLowerCase();
  return v === "" || v.startsWith("#") || /^(https?|mailto):/.test(v) || !/^[a-z][a-z0-9+.-]*:/.test(v);
};

/** Presentation attributes whose CSS values can dereference a URL when the SVG enters a document. */
const URL_PRESENTATION = new Set([
  "fill",
  "stroke",
  "style",
  "filter",
  "mask",
  "clip-path",
  "marker",
  "marker-start",
  "marker-mid",
  "marker-end",
  "cursor",
  "color-profile",
]);
const LOCAL_FRAGMENT_URL = /^url\(#[A-Za-z0-9_][A-Za-z0-9_.:-]*\)$/;
const LOCAL_FRAGMENT_URLS = /url\(#[A-Za-z0-9_][A-Za-z0-9_.:-]*\)/g;
/** CSS functions that fetch: `url(…)`, and `image-set(…)` / `-webkit-image-set(…)`, which also take a bare string. */
const CSS_FETCH = /url\(|image-set\(/;
const CSS_ESCAPED_NEWLINE = /\\(?:\r\n|[\n\r\f])/g;
const CSS_ESCAPE = /\\(?:([0-9a-f]{1,6})[ \t\r\n\f]?|([^\r\n\f0-9a-f]))/gi;

/**
 * Drop CSS comments in one linear pass (a lazy `/\*…*\/` regex is quadratic on many unclosed
 * openers). An unclosed `/*` is kept as text, so what follows it is still scanned.
 */
const stripCssComments = (value: string): string => {
  let out = "";
  let at = 0;
  for (;;) {
    const open = value.indexOf("/*", at);
    const close = open === -1 ? -1 : value.indexOf("*/", open + 2);
    if (close === -1) return out + value.slice(at);
    out += value.slice(at, open);
    at = close + 2;
  }
};

// biome-ignore lint/suspicious/noControlCharactersInRegex: matching control characters is the point
const CONTROLS = /[\u0000-\u0020\u007f]/g;
/**
 * Drop whitespace and control characters (U+0000–U+0020, U+007F), which CSS can put inside `url (`.
 * One regex pass by UTF-16 unit (no surrogate is in the range, so no pair is split), not a string
 * built a character at a time: the fast path reads a whole drawing twice on every swap (card RM9.198).
 */
const stripControls = (value: string): string => value.replace(CONTROLS, "");

/** Undo CSS escapes and drop whitespace and control characters, optionally comments first. */
const normalizeCss = (value: string, dropComments: boolean): string =>
  stripControls(
    (dropComments ? stripCssComments(value) : value)
      .replace(CSS_ESCAPED_NEWLINE, "")
      .replace(CSS_ESCAPE, (_whole, hex: string | undefined, escaped: string | undefined) => {
        if (hex === undefined) return escaped ?? "";
        const point = Number.parseInt(hex, 16);
        return point === 0 || point > 0x10ffff ? "\uFFFD" : String.fromCodePoint(point);
      }),
  ).toLowerCase();

/**
 * CSS identifier escapes, comments and whitespace can conceal a fetching function from a literal
 * scan. The text is read twice, with and without comments: a `/*` inside a CSS string is text, so
 * stripping it alone could hide a real `url(` that follows it.
 */
const hasCssUrl = (value: string): boolean =>
  CSS_FETCH.test(normalizeCss(value, true)) || CSS_FETCH.test(normalizeCss(value, false));

/** The compiler writes local refs exactly as `url(#id)`; every other URL form takes the full path. */
const hasUnsafeCssUrl = (value: string): boolean => hasCssUrl(value.replace(LOCAL_FRAGMENT_URLS, ""));

/** Keep inert values and exact compiler-local refs, but never a URL-bearing `style` declaration. */
const isSafePresentation = (name: string, value: string): boolean => {
  const attr = name.toLowerCase();
  if (!URL_PRESENTATION.has(attr) || !hasCssUrl(value)) return true;
  return attr !== "style" && LOCAL_FRAGMENT_URL.test(value);
};

/** The tags the compiler writes. */
const COMPILER_TAGS = "svg|g|defs|desc|title|text|tspan|path|rect|line|circle|pattern|polygon|mask";
const FOREIGN_TAG = new RegExp(`<(?!/?(?:${COMPILER_TAGS})[\\s/>])`);
/** The two namespace declarations the compiler writes (the SVG one, and Inkscape's for layer names). */
const SVG_XMLNS =
  /\sxmlns="http:\/\/www\.w3\.org\/2000\/svg"|\sxmlns:inkscape="http:\/\/www\.inkscape\.org\/namespaces\/inkscape"/g;
const SVG_OPEN = `<svg xmlns="http://www.w3.org/2000/svg"`;
const SUSPECT = /\bon[a-z]+\s*=|href|xmlns|&#|javascript|data:/i;

/**
 * Whether `text` is, by a few linear scans, only what the compiler writes: it opens with `<svg xmlns="http://www.w3.org/2000/svg"`,
 * every tag is a compiler tag, its only namespace declarations are the SVG and Inkscape ones, and nothing in it
 * could be an event handler or a link. Anything else (including a label that merely contains
 * "one=" or "href") fails this and takes the full path, which is always correct.
 */
export function isPlainSvg(text: string): boolean {
  const body = text.replace(SVG_XMLNS, "");
  return text.startsWith(SVG_OPEN) && !FOREIGN_TAG.test(text) && !SUSPECT.test(body) && !hasUnsafeCssUrl(body);
}

/** The parser and the document that adopts the result; the browser's own unless a test passes others. */
export interface SvgEnv {
  parser: DOMParser;
  doc: Document;
}

/**
 * The root element of `text` as SVG, adopted into `env.doc`, with the elements and attributes
 * listed above removed, and no comment, processing instruction or CDATA section left (see
 * {@link plainNodes}). Undefined when `text` is not a well-formed `<svg>` document in the SVG
 * namespace, or when the DOM refuses the import (the fast path trusts the compiler to be well-formed
 * and checks only its shape).
 */
export function sanitizeSvg(
  text: string,
  env: SvgEnv = { parser: new DOMParser(), doc: document },
): SVGSVGElement | undefined {
  performance.mark("rm9198:plain0"); // RM9198-TEMP
  if (isPlainSvg(text)) {
    performance.mark("rm9198:plain1"); // RM9198-TEMP
    const holder = env.doc.createElement("template");
    holder.innerHTML = text;
    performance.mark("rm9198:parsed"); // RM9198-TEMP
    const first = holder.content.firstElementChild;
    return first && first.localName === "svg" && first.namespaceURI === SVG_NS
      ? (first as unknown as SVGSVGElement)
      : undefined;
  }
  const parsed = env.parser.parseFromString(text, "image/svg+xml");
  const root = parsed.documentElement;
  if (root.nodeName !== "svg" || root.namespaceURI !== SVG_NS || parsed.getElementsByTagName("parsererror").length > 0)
    return undefined;
  for (const el of Array.from(root.querySelectorAll("*"))) {
    if (el.namespaceURI !== SVG_NS || BLOCKED.has(el.localName.toLowerCase())) el.remove();
  }
  for (const el of Array.from(root.querySelectorAll("*")).concat(root)) {
    for (const a of Array.from(el.attributes)) {
      if (/^on/i.test(a.name) || (isHref(a.name) && !isSafeLink(a.value)) || !isSafePresentation(a.name, a.value))
        el.removeAttribute(a.name);
    }
  }
  plainNodes(root, parsed);
  try {
    return env.doc.importNode(root, true) as unknown as SVGSVGElement;
  } catch (e) {
    // A DOM refusal is a refusal; anything else is a programming error and surfaces.
    if (isDomRefusal(e)) return undefined;
    throw e;
  }
}

/** The names of the DOM exceptions `importNode` raises (`DOMException` itself may belong to another realm). */
const DOM_REFUSALS = new Set(["NotSupportedError", "HierarchyRequestError", "InvalidStateError", "WrongDocumentError"]);
const isDomRefusal = (e: unknown): boolean =>
  typeof e === "object" && e !== null && DOM_REFUSALS.has((e as { name?: unknown }).name as string);

/**
 * Leave only elements and text under `root`: comments and processing instructions are removed, and
 * a CDATA section becomes a text node with the same data (the compiler writes none). jsdom's
 * `importNode` throws on a CDATA section; the spec's clones without throwing, so this and the guard
 * above are a refusal layer either way. Iterative, so hostile nesting cannot overflow the stack here.
 */
function plainNodes(root: Node, parsed: Document): void {
  const stack: Node[] = [root];
  for (let node = stack.pop(); node; node = stack.pop()) {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 1) stack.push(child);
      else if (child.nodeType === 4) node.replaceChild(parsed.createTextNode(child.nodeValue ?? ""), child);
      else if (child.nodeType !== 3) node.removeChild(child);
    }
  }
}
