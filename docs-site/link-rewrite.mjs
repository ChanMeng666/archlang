// Repo-relative markdown links -> site links, for the SITE copies of the canonical docs
// (PAGES and ADRs in sync-docs.mjs). The canonical files link each other by repo path
// (`../CHANGELOG.md`, `language-reference.md#x`, `README.md`), which resolves on GitHub but 404s
// (or only works through a 301) once the file is copied into the site. Pure: no I/O; the repo
// is reached through the injected `kindOf`, and the mapping is DERIVED from the tables passed
// in (never retyped here), so a new page or root copy needs no edit in this file. A same-page
// `#fragment` that names no ATX heading of its page (`headingIds`) throws, so `docs:build` fails
// on it, even where GitHub has a target for it (`rewriteLinks` says which).
import { posix } from "node:path";

const GITHUB = "https://github.com/ChanMeng666/archlang";
const PUBLIC = "docs-site/public/";

// VitePress's heading-id rule, copied from vitepress 1.6.4 (`slugify` in dist/node, the one it hands
// markdown-it-anchor; this repo's config sets no custom one). GitHub keeps `_` in an anchor and
// VitePress turns it into `-`, so `error-codes.md#w_scale_overflow` must become `/errors#w-scale-overflow`.
// biome-ignore lint/suspicious/noControlCharactersInRegex: VitePress's own rule, copied verbatim
const rControl = /[\u0000-\u001f]/g;
const rSpecial = /[\s~`!@#$%^&*()\-_+=[\]{}|\\;:"'“”‘’<>,.?/]+/g;
const rCombining = /[̀-ͯ]/g;

/** The id VitePress gives a heading with this text (and so the fragment a site link must carry). */
export function slugify(str) {
  return str
    .normalize("NFKD")
    .replace(rCombining, "")
    .replace(rControl, "")
    .replace(rSpecial, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/^(\d)/, "_$1")
    .toLowerCase();
}

/**
 * Where markup was removed from a heading's prose: each end of a link's text, an inline tag. It
 * prints nothing, but for the flanking rules it stands for the ASCII punctuation the source has
 * there (`[`, `)`, `<`, `>`), so `[×](u)_b_` and `<span>×</span>_b_` are emphasis, as both parsers
 * read them. NUL never reaches a heading: CommonMark replaces it with U+FFFD.
 */
const EDGE = "\u0000";

/**
 * Drop inline HTML tags, leaving an `EDGE` for each. Character by character rather than by regex,
 * so no partial tag can survive a single pass (CodeQL js/incomplete-multi-character-sanitization).
 * A `>` outside a tag is text and stays (`a>_b_` is `a>b`: `a-b` in VitePress, `ab` on GitHub).
 */
function stripTags(s) {
  let out = "";
  let inTag = false;
  for (const ch of s) {
    if (ch === "<") {
      if (!inTag) out += EDGE;
      inTag = true;
    } else if (ch === ">") {
      if (!inTag) out += ch;
      inTag = false;
    } else if (!inTag) out += ch;
  }
  return out;
}

/** Prose outside code spans: links reduced to their text between two `EDGE`s, inline tags to an `EDGE`. */
const proseOf = (s) => stripTags(s.replace(/!?\[([^\]]*)\]\([^)]*\)/g, `${EDGE}$1${EDGE}`));

/** CommonMark's Unicode whitespace; the line's ends count as whitespace. */
const isSpace = (c) => c === undefined || /\s/u.test(c);
/**
 * Punctuation for the flanking rules, as each parser reads it. markdown-it 14 (VitePress) takes
 * Unicode P or S; cmark-gfm (GitHub) takes ASCII punctuation or Unicode P only, so beside a symbol
 * such as `×`, `€` or `©` an `_` is intraword on GitHub (`×_b_` stays text) and in VitePress it
 * can be emphasis (`×<em>b</em>`).
 */
const isPunctMd = (c) => c !== undefined && /[\p{P}\p{S}]/u.test(c);
const isPunctGh = (c) => c !== undefined && (/[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/.test(c) || /\p{P}/u.test(c));

/**
 * A heading's pieces (`{ code, text }`, code spans verbatim) as one string, with the emphasis
 * delimiters CommonMark's inline parser consumes dropped from the prose, and every other `*` and
 * stray backtick dropped as before. An `_` is emphasis only by CommonMark's flanking rules, so an
 * intraword `_` (`E_ACC_PLACEMENT`, `snake_case`) is text and stays, and `_(alias: …)_` is emphasis
 * and goes: GitHub's anchor is read off the rendered text (`archlang-md-alias-markdown` for
 * `` `archlang md` _(alias: `markdown`)_ ``), and so is VitePress's id. Delimiter runs are matched by
 * the spec's "process emphasis" procedure (nearest opener, two at a time when both runs have two,
 * the rule of three); a code span counts as its backtick for flanking, and removed markup (`EDGE`)
 * as the ASCII punctuation it was, since both parsers flank on the source. An `_` or `*` after an odd
 * run of backslashes is escaped text (`\_x_`), after an even run a delimiter (`\\_x_` is emphasis:
 * the backslash is the escaped character). `isPunct` is the parser's punctuation class
 * (`isPunctGh` or `isPunctMd`), the one place GitHub and VitePress read a heading differently here.
 * @param {Array<{ code: boolean, text: string }>} pieces
 * @param {(c: string | undefined) => boolean} isPunct
 */
function dropEmphasis(pieces, isPunct) {
  /** @type {Array<{ c: string, code: boolean, keep: boolean, text?: string }>} */
  const cells = [];
  for (const p of pieces) {
    if (p.code) cells.push({ c: "`", code: true, keep: true, text: p.text });
    else for (const c of p.text) cells.push({ c, code: false, keep: true });
  }
  /** A neighbour's character for flanking: removed markup reads as the ASCII punctuation it was. */
  const seen = (cell) => (cell?.c === EDGE ? ")" : cell?.c);
  const delims = [];
  for (let i = 0; i < cells.length; ) {
    const { c, code } = cells[i];
    let slashes = 0;
    while (slashes < i && !cells[i - 1 - slashes].code && cells[i - 1 - slashes].c === "\\") slashes++;
    if (code || (c !== "_" && c !== "*") || slashes % 2 === 1) {
      i++;
      continue;
    }
    let end = i;
    while (end < cells.length && !cells[end].code && cells[end].c === c) end++;
    const before = seen(cells[i - 1]);
    const after = seen(cells[end]);
    const left = !isSpace(after) && (!isPunct(after) || isSpace(before) || isPunct(before));
    const right = !isSpace(before) && (!isPunct(before) || isSpace(after) || isPunct(after));
    const open = c === "*" ? left : left && (!right || isPunct(before));
    const close = c === "*" ? right : right && (!left || isPunct(after));
    delims.push({ c, at: i, len: end - i, left: end - i, open, close });
    i = end;
  }
  const stack = [...delims];
  for (let k = 0; k < stack.length; ) {
    const closer = stack[k];
    if (!closer.close) {
      k++;
      continue;
    }
    let o = k - 1;
    for (; o >= 0; o--) {
      const op = stack[o];
      if (op.c !== closer.c || !op.open) continue;
      const odd = (op.close || closer.open) && (op.len + closer.len) % 3 === 0 && (op.len % 3 || closer.len % 3);
      if (!odd) break;
    }
    if (o < 0) {
      if (!closer.open) stack.splice(k, 1);
      else k++;
      continue;
    }
    const opener = stack[o];
    const n = opener.left >= 2 && closer.left >= 2 ? 2 : 1;
    for (let j = 0; j < n; j++) {
      cells[opener.at + opener.left - 1 - j].keep = false;
      cells[closer.at + closer.len - closer.left + j].keep = false;
    }
    opener.left -= n;
    closer.left -= n;
    stack.splice(o + 1, k - o - 1);
    k = o + 1;
    if (opener.left === 0) {
      stack.splice(o, 1);
      k = o;
    }
    if (closer.left === 0) stack.splice(k, 1);
  }
  let out = "";
  for (const cell of cells) {
    if (cell.code) out += cell.text;
    else if (cell.keep && cell.c !== "*" && cell.c !== "`" && cell.c !== EDGE) out += cell.c;
  }
  return out;
}

/**
 * The visible text of a markdown heading, as markdown-it-anchor reads it in VitePress 1.6.4 (the
 * `text` and `code_inline` tokens): a code span keeps its content verbatim (`<arch-plan>` stays,
 * so it slugs to `arch-plan`), with one surrounding space stripped as CommonMark does; outside code
 * spans links keep their text and inline tags and emphasis delimiters are dropped (`dropEmphasis`).
 * A backtick run with no closing run of the same length is literal text. `isPunct` picks whose
 * emphasis rule applies: GitHub's for the anchor, markdown-it's for the VitePress id.
 * @param {string} h
 * @param {(c: string | undefined) => boolean} isPunct
 */
function headingText(h, isPunct) {
  const pieces = [];
  let i = 0;
  let prose = "";
  while (i < h.length) {
    if (h[i] !== "`") {
      prose += h[i++];
      continue;
    }
    let n = i;
    while (n < h.length && h[n] === "`") n++;
    const run = h.slice(i, n);
    let close = -1;
    for (let j = n; j < h.length; ) {
      if (h[j] !== "`") {
        j++;
        continue;
      }
      let k = j;
      while (k < h.length && h[k] === "`") k++;
      if (k - j === run.length) {
        close = j;
        break;
      }
      j = k;
    }
    if (close < 0) {
      prose += run;
      i = n;
      continue;
    }
    let code = h.slice(n, close);
    if (code.length > 1 && code.startsWith(" ") && code.endsWith(" ") && code.trim()) code = code.slice(1, -1);
    pieces.push({ code: false, text: proseOf(prose) }, { code: true, text: code });
    prose = "";
    i = close + run.length;
  }
  pieces.push({ code: false, text: proseOf(prose) });
  return dropEmphasis(pieces, isPunct);
}

/** GitHub's anchor for a heading text (what the canonical docs' fragments are written in). */
const githubSlug = (text) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
    .replace(/ /g, "-");

/**
 * One step of a fenced-code scan: the fence still open after `line` (`null` for none), whether
 * `line` is itself a fence marker, and an opener's trimmed info string. The ONE fence rule: the
 * rewriter and the docs tests (`docs-fences`, `docs-site-links`, `plan-constructs`) all import it.
 * CommonMark's: a fence marker is a run of >= 3 backticks or tildes indented at most 3 spaces (4+
 * is indented code); a backtick opener's info string holds no backtick (```` ``` a`b ```` is
 * inline code, not a fence); a fence closes only on a bare run of the SAME character at least as
 * long, so a ```` ```` ```` block quoting a ```` ``` ```` fence is one block, not two.
 * @param {string | null} open
 * @param {string} line
 * @returns {{ open: string | null, marker: boolean, info?: string }}
 */
export function fenceStep(open, line) {
  const f = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line.replace(/\r$/, ""));
  if (open === null) {
    if (!f || (f[1][0] === "`" && f[2].includes("`"))) return { open: null, marker: false };
    return { open: f[1], marker: true, info: f[2].trim() };
  }
  if (f && f[1][0] === open[0] && f[1].length >= open.length && !f[2].trim()) return { open: null, marker: true };
  return { open, marker: false };
}

/** CommonMark's HTML block type 6 tag names (spec 0.31, as markdown-it 14 lists them). */
const BLOCK_TAGS =
  "address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|" +
  "fieldset|figcaption|figure|footer|form|frame|frameset|h1|h2|h3|h4|h5|h6|head|header|hr|html|iframe|legend|li|" +
  "link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|" +
  "thead|title|tr|track|ul";
const ATTRIBUTE = String.raw`(?:\s+[a-zA-Z_:][a-zA-Z0-9:._-]*(?:\s*=\s*(?:[^"'=<>\x60\x00-\x20]+|'[^']*'|"[^"]*"))?)`;

/**
 * CommonMark's HTML blocks (spec § 4.6), each `[start, end, interrupts a paragraph]` as markdown-it
 * and GitHub read them: a line that starts (after <= 3 spaces) with `start` opens a block of raw
 * HTML that runs to the line matching `end` (types 1–5) or to the next blank line (types 6 and 7).
 * Type 7, a line that is one whole open or close tag of any other name, cannot interrupt a paragraph.
 * VitePress's own block rule also opens one at any non-inline tag (a Vue component) mid-paragraph;
 * no published page has such a line before a heading (`test/docs-site-links.test.ts` compares every
 * page's ids with VitePress's).
 */
const HTML_BLOCKS = [
  [/^<(?:script|pre|style|textarea)(?=\s|>|$)/i, /<\/(?:script|pre|style|textarea)>/i, true],
  [/^<!--/, /-->/, true],
  [/^<\?/, /\?>/, true],
  [/^<![A-Za-z]/, />/, true],
  [/^<!\[CDATA\[/, /\]\]>/, true],
  [new RegExp(`^</?(?:${BLOCK_TAGS})(?=\\s|/?>|$)`, "i"), /^$/, true],
  [
    new RegExp(String.raw`^(?:<[A-Za-z][A-Za-z0-9-]*${ATTRIBUTE}*\s*\/?>|<\/[A-Za-z][A-Za-z0-9-]*\s*>)\s*$`),
    /^$/,
    false,
  ],
];

/**
 * An ATX heading line, also one that opens a blockquote or list item (`> ## Roof`, `- ## Roof`,
 * `1. ## Roof`: GitHub and VitePress both give it an id); group 1 is its text. Each marker and the
 * `#` run sit at most three spaces in, and a list marker is followed by one to four spaces (five
 * is indented code). A closing `#` run counts only after a space.
 */
const ATX = /^(?: {0,3}>[ \t]?| {0,3}(?:[-*+]|\d{1,9}[.)]) )* {0,3}#{1,6}[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
/** A thematic break (`---`, `* * *`), which ends a paragraph. */
const THEMATIC = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
/** A setext underline, which turns the paragraph above it into a heading and so ends it. */
const SETEXT = /^ {0,3}(?:=+|-+)[ \t]*$/;

/**
 * The heading lines of a markdown source: the ATX matches (`ATX`) outside fenced code, HTML blocks
 * (`HTML_BLOCKS`: a `## Roof` line under `<details>` with no blank line between is raw text on GitHub
 * and on the site alike) and indented code. HTML blocks are read where they open at a line's start
 * (<= 3 spaces), not after a `>` or list marker on the same line; deeper list nesting (a heading 4+
 * spaces in) is not read either.
 * @param {string} markdown
 * @returns {RegExpExecArray[]}
 */
function headingLines(markdown) {
  const out = [];
  let fence = null;
  /** The end test of the HTML block the scan is in, or null. */
  let html = null;
  /** Whether the line before continues a paragraph (a type 7 HTML block cannot interrupt one). */
  let para = false;
  for (const raw of markdown.split("\n")) {
    const line = raw.replace(/\r$/, "");
    // markdown-it tests a block's start and end on the line with its indent removed.
    const text = line.replace(/^[ \t]+/, "");
    if (html) {
      if (html.test(text)) html = null;
      para = false;
      continue;
    }
    const step = fenceStep(fence, line);
    const inside = fence !== null || step.marker;
    fence = step.open;
    if (inside || text === "") {
      para = false;
      continue;
    }
    const block = /^ {0,3}</.test(line) ? HTML_BLOCKS.find(([start]) => start.test(text)) : undefined;
    if (block && (block[2] || !para)) {
      if (!block[1].test(text)) html = block[1];
      para = false;
      continue;
    }
    if (!para && /^(?: {4}|\t)/.test(line)) continue; // indented code
    const h = ATX.exec(line);
    if (h) out.push(h);
    para = !(h || THEMATIC.test(line) || (para && SETEXT.test(line)));
  }
  return out;
}

/**
 * The headings of a markdown source as `{ vp, gh }` id pairs: the id VitePress 1.6.4 gives each
 * and the GitHub anchor. The ONE heading-id rule: the rewriter and the docs tests import it.
 *
 * - ATX headings (`#`..`######` after <= 3 spaces, also after a `>` or list marker on their line)
 *   outside fenced code, HTML blocks and indented code (`headingLines`); a closing `#` run counts
 *   only after a space.
 * - `vp` is `slug` (VitePress's `slugify` unless a test hands in the one read from VitePress
 *   itself) of the heading text (`headingText`: a code span verbatim, so `` `<arch-plan>` `` keeps
 *   its tag name; tags dropped only outside code spans), which KEEPS an em dash GitHub drops.
 *   `test/docs-site-links.test.ts` checks every published page's ids against VitePress's own
 *   markdown parser. A heading ending in an
 *   attribute block (`## Title {#custom-id}`, `{#a .b}`, `{.b}`) loses the block from its text, as
 *   markdown-it-attrs strips it; an `#id` in the block IS the id, as markdown-it-anchor keeps an
 *   explicit one. GitHub knows no attribute block, so `gh` slugs the whole text (`title-custom-id`).
 * - A repeat is suffixed `-1`, `-2`, ... until free, in one registry per spelling that the explicit
 *   ids share, so a later heading slugged to an explicit id is suffixed. An explicit id that repeats
 *   an earlier id is kept as written (VitePress refuses to build such a page).
 * @param {string} markdown
 * @param {(s: string) => string} [slug]
 * @returns {Array<{ vp: string, gh: string }>}
 */
export function headingIds(markdown, slug = slugify) {
  const out = [];
  const seenVp = new Set();
  const seenGh = new Set();
  const uniq = (seen, base) => {
    let id = base;
    for (let n = 1; seen.has(id); n++) id = `${base}-${n}`;
    seen.add(id);
    return id;
  };
  for (const h of headingLines(markdown)) {
    const attrs = /[ \t]*\{([^{}]*)\}$/.exec(h[1]);
    const custom = attrs ? /(?:^|\s)#([^\s#.{}]+)/.exec(attrs[1])?.[1] : undefined;
    const gh = uniq(seenGh, githubSlug(headingText(h[1], isPunctGh)));
    let vp;
    if (custom !== undefined) {
      vp = custom;
      seenVp.add(custom);
    } else vp = uniq(seenVp, slug(headingText(attrs ? h[1].slice(0, attrs.index) : h[1], isPunctMd)));
    out.push({ vp, gh });
  }
  return out;
}

/**
 * A `#fragment` written for GitHub, re-spelled as the VitePress heading id of the same heading in
 * `heads` (the target page's `headingIds`). A fragment that is already a VitePress id stays; one that
 * matches no heading falls back to VitePress's slug of the fragment text, or, with `missing` given,
 * calls it (a same-page link must name an ATX heading of its own page, so the build stops there).
 *
 * The fragment is read as a GitHub anchor before a VitePress id, on a link to this page and to
 * another alike: the canonical files are written to be read on GitHub, where a fragment is a GitHub
 * anchor, so where one heading's VitePress id is another's GitHub anchor (`## V12`, whose id is
 * `v12`, and `## v1.2`, whose GitHub anchor is `v12`), the site lands where GitHub does.
 * @param {string} frag
 * @param {Array<{ vp: string, gh: string }> | null} heads
 * @param {((raw: string) => never) | undefined} [missing]
 */
function siteFrag(frag, heads, missing) {
  if (frag.length < 2) return frag;
  let raw = frag.slice(1);
  try {
    raw = decodeURIComponent(raw);
  } catch {
    // keep the raw text
  }
  if (heads) {
    const hit = heads.find((h) => h.gh === raw.toLowerCase());
    if (hit) return `#${hit.vp}`;
    if (heads.some((h) => h.vp === raw)) return `#${raw}`;
    // A hand-typed anchor that only differs in punctuation (`v1-29` for GitHub's `v129`, one dash where
    // the heading has an em dash): accept it when exactly one heading is that text.
    const key = (x) => x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    const near = [...new Set(heads.filter((h) => key(h.vp) === key(raw)).map((h) => h.vp))];
    if (near.length === 1) return `#${near[0]}`;
  }
  if (missing) missing(raw);
  return `#${slugify(raw)}`;
}

/** A page's site route from its `dest` (`reference.md` -> `/reference`, `index.md` -> `/`). */
export function routeOfDest(dest) {
  const r = dest.replace(/\.md$/, "");
  return r === "index" ? "/" : `/${r}`;
}

/**
 * @param {string} markdown the canonical source text
 * @param {string} srcPath its repo-relative path (`docs/adr/0010-x.md`)
 * @param {{
 *   pages: ReadonlyArray<readonly [string, string]>,      PAGES + SITE_PAGES rows
 *   rootCopies: ReadonlyArray<readonly [string, string]>, ROOT_COPIES rows
 *   playground: string,                                   the PLAYGROUND origin
 *   kindOf: (repoPath: string) => "file" | "dir" | null,  what the repo holds at a path
 *   sourceOf?: (repoPath: string) => string | null,       a markdown source's text (resolves #fragments)
 * }} ctx
 */
export function rewriteLinks(markdown, srcPath, ctx) {
  const pageRoute = new Map(ctx.pages.map(([src, dest]) => [src, routeOfDest(dest)]));
  const rootPath = new Map(ctx.rootCopies.map(([src, dest]) => [src, `/${dest}`]));
  const dir = posix.dirname(srcPath);
  // One heading parse per target page, however many links name it (`/errors` links itself 284 times).
  const headsCache = new Map();
  const headsOf = (repoPath) => {
    if (!headsCache.has(repoPath)) {
      const source = ctx.sourceOf?.(repoPath);
      headsCache.set(repoPath, source ? headingIds(source) : null);
    }
    return headsCache.get(repoPath);
  };

  const map = (target) => {
    const m = /^(\S+?)(\s+(?:"[^"]*"|'[^']*'))?$/.exec(target.trim());
    if (!m) return target;
    let url = m[1];
    const angled = url.startsWith("<") && url.endsWith(">");
    if (angled) url = url.slice(1, -1);
    if (url === "" || url.startsWith("/") || /^[a-z][a-z0-9+.-]*:/i.test(url)) return target;
    // A same-page `#fragment` is written in GitHub's spelling, so the canonical file works where
    // GitHub renders it (`#e_acc_placement` on error-codes.md); the site copy carries the page's own
    // VitePress id (`#e-acc-placement`), exactly as a link to another page does. One that names no
    // ATX heading of the page (`headingIds`) stops the build. Mostly that is a link dead on GitHub
    // and on the site alike, but not always: only an ATX heading line (`headingLines`) counts, so a
    // target GitHub has (an `<a id>`, a setext heading, a heading 4+ spaces into a nested list,
    // `#top`) stops it too, and so does a link inside an HTML comment or indented code, which this
    // line scan does not skip. The page's headings come from `sourceOf`, else from the text being
    // rewritten.
    if (url.startsWith("#")) {
      const heads = headsOf(srcPath) ?? headingIds(markdown);
      const out = siteFrag(url, heads, (raw) => {
        throw new Error(
          `link-rewrite: ${srcPath} links #${raw} on the same page, but no ATX heading there has that GitHub anchor or VitePress id. ` +
            "An ATX heading (`#` to `######`) counts at most three spaces in, also after a `>` or list " +
            "marker on its line (`- ## Roof`), outside fenced code, indented code and HTML blocks that open at " +
            "a line's start (a `## Roof` line under `<details>` with no blank line between is text on GitHub " +
            "and on the site). Not read: an <a id>, a setext heading, a heading four or more spaces in (a " +
            "nested list item's), and #top. A link inside an HTML comment or indented code is checked too.",
        );
      });
      return (angled ? `<${out}>` : out) + (m[2] ?? "");
    }
    // `path?query#fragment`: the query is carried through, between the new path and the fragment.
    const hash = url.indexOf("#");
    const frag = hash < 0 ? "" : url.slice(hash);
    const pathAndQuery = hash < 0 ? url : url.slice(0, hash);
    const q = pathAndQuery.indexOf("?");
    const query = q < 0 ? "" : pathAndQuery.slice(q);
    const path = posix.normalize(posix.join(dir, q < 0 ? pathAndQuery : pathAndQuery.slice(0, q)));
    if (path.startsWith("..") || path === ".") return target;
    const bare = path.replace(/\/$/, "");
    let out;
    // A file VitePress publishes verbatim (`docs-site/public/x` is served at `/x`): a picture a
    // canonical doc shows by its repo path, so the same file renders on GitHub and on the site.
    if (bare.startsWith(PUBLIC)) out = `/${bare.slice(PUBLIC.length)}${query}${frag}`;
    else if (pageRoute.has(bare)) out = pageRoute.get(bare) + query + siteFrag(frag, headsOf(bare));
    else if (/^docs\/adr\/index\.md$/.test(bare) || bare === "docs/adr") out = `/adr${query}${siteFrag(frag, null)}`;
    else if (/^docs\/adr\/[^/]+\.md$/.test(bare))
      out = `/adr/${posix.basename(bare, ".md")}${query}${siteFrag(frag, headsOf(bare))}`;
    else if (rootPath.has(bare)) out = rootPath.get(bare) + query + siteFrag(frag, null);
    else if (bare === "playground/index.html") out = ctx.playground + query + frag;
    else {
      const kind = ctx.kindOf(bare);
      if (!kind) return target; // dead in the repo too: not ours to invent a target for
      out = `${GITHUB}/${kind === "dir" ? "tree" : "blob"}/main/${bare}${query}${frag}`;
    }
    return (angled ? `<${out}>` : out) + (m[2] ?? "");
  };

  /** A relative picture path under `docs-site/public/`, as its site path; `null` for any other. */
  const publicPicture = (url) => {
    if (url.startsWith("/") || url.startsWith("#") || /^[a-z][a-z0-9+.-]*:/i.test(url)) return null;
    return posix.normalize(posix.join(dir, url.split(/[?#]/)[0])).startsWith(PUBLIC) ? map(url) : null;
  };

  // Fenced code is literal text; inline code spans are skipped per line.
  let fence = null;
  return markdown
    .split("\n")
    .map((line) => {
      const step = fenceStep(fence, line);
      const inside = fence !== null || step.marker;
      fence = step.open;
      if (inside) return line;
      return line
        .split(/(`+[^`]*`+)/)
        .map((seg, i) =>
          i % 2 === 1
            ? seg
            : seg
                .replace(/\]\(([^()\s][^()]*(?:\([^()]*\)[^()]*)*)\)/g, (_, t) => `](${map(t)})`)
                // An inline `<img src="…">` (a sized picture in a table cell) is mapped too, but only
                // when it names a file `public/` serves; any other picture is left as it is.
                .replace(/<img src="([^"\s]+)"/g, (whole, t) => {
                  const out = publicPicture(t);
                  return out === null ? whole : `<img src="${out}"`;
                })
                .replace(/^(\s{0,3}\[[^\]]+\]:\s*)(\S+)/, (_, a, t) => a + map(t)),
        )
        .join("");
    })
    .join("\n");
}
