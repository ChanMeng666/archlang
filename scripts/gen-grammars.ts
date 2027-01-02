/**
 * Generate the editor grammars, editor fixture names and drawing facts.
 * The grammars come from the one grammar source of truth
 * (`src/grammar/tokens.ts`):
 *   - editors/archlang.tmLanguage.json           (TextMate, for VS Code et al.)
 *   - playground/src/arch-language.js             (CodeMirror 6 StreamLanguage)
 *   - docs-site/.vitepress/theme/arch-highlight.js (framework-free source → HTML)
 *
 * Run `npm run gen:grammars` after editing a keyword. CI regenerates and asserts
 * no drift (`test/grammar-drift.test.ts`), so the editor grammars can never fall
 * out of sync with the parser. The render functions are pure (no fs) so the
 * drift test can call them in-memory.
 */

import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { FIXTURE_FAMILIES } from "../src/elements/fixtures-glyphs.js";
import { CATALOG, defaultFootprint, isUnderlay, orientationMatters } from "../src/fixtures-catalog.js";
import { cutPlaneLayer } from "../src/fixtures-catalog-facts.js";
import { CANONICAL_FIXTURES } from "../src/elements/fixture-families.js";
import { KEYWORDS } from "../src/grammar/tokens.js";
import { OPERATORS, RULES } from "../src/grammar/lexical-rules.js";
import { isDirectRun } from "./direct-run.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");

/** The regex metacharacters, the one source for `escapeRegex` and `escapeRegexLiteral`. */
const REGEX_META = ".*+?^${}()|[]\\";
const escapeWith = (meta: string, s: string): string =>
  Array.from(s, (c) => (meta.includes(c) ? `\\${c}` : c)).join("");
const escapeRegex = (s: string): string => escapeWith(REGEX_META, s);
const alt = (words: readonly string[]): string => words.join("|");

// Match the phrase together so neither word becomes a keyword on its own.
const JAMB = "to[ \\t]+jamb\\b";

const JAMB_ID = `[A-Za-z_][A-Za-z0-9_]*\\.(?:start|end)(?=[ \\t]+${JAMB})`;

/** The TextMate grammar JSON (string), generated from the token source. */
export function renderTmLanguage(): string {
  const grammar = {
    $schema: "https://raw.githubusercontent.com/martinring/tmlanguage/master/tmlanguage.json",
    name: "ArchLang",
    scopeName: "source.arch",
    fileTypes: ["arch"],
    patterns: [
      { include: "#comments" },
      { include: "#strings" },
      { include: "#id-binding" },
      { include: "#component-def" },
      { include: "#wall-list" },
      { include: "#numbers" },
      { include: "#keywords" },
      { include: "#constants" },
      { include: "#operators" },
    ],
    repository: {
      comments: { match: RULES.comment, name: "comment.line.number-sign.arch" },
      strings: {
        name: "string.quoted.double.arch",
        begin: '"',
        beginCaptures: { "0": { name: "punctuation.definition.string.begin.arch" } },
        end: '"|(?=$)',
        endCaptures: { "0": { name: "punctuation.definition.string.end.arch" } },
        patterns: [{ match: "\\\\.", name: "constant.character.escape.arch" }],
      },
      "id-binding": {
        match: `\\b(id)\\s*(=)\\s*(${RULES.ident})`,
        captures: {
          "1": { name: "keyword.other.arch" },
          "2": { name: "keyword.operator.assignment.arch" },
          "3": { name: "entity.name.tag.arch" },
        },
      },
      "component-def": {
        match: `\\b(component)\\s+(${RULES.ident})`,
        captures: {
          "1": { name: "keyword.control.arch" },
          "2": { name: "entity.name.function.arch" },
        },
      },
      "wall-list": {
        begin: "\\b(wall)\\s*(\\()",
        beginCaptures: { "1": { name: "storage.type.element.arch" } },
        end: "\\)|(?=[{}])",
        patterns: [
          { include: "#comments" },
          { match: RULES.ident, name: "variable.other.arch" },
          { include: "#operators" },
        ],
      },
      numbers: {
        patterns: [
          { match: `\\b${RULES.dimension}\\b`, name: "constant.numeric.dimension.arch" },
          { match: `\\b${RULES.number}\\b`, name: "constant.numeric.arch" },
        ],
      },
      keywords: {
        patterns: [
          { match: `\\b${JAMB_ID}`, name: "variable.other.arch" },
          { match: `\\b${JAMB}`, name: "keyword.other.arch" },
          { match: `\\b(${alt(KEYWORDS.control)})\\b`, name: "keyword.control.arch" },
          { match: `\\b(${alt(KEYWORDS.element)})\\b`, name: "storage.type.element.arch" },
          { match: `\\b(${alt(KEYWORDS.attribute)})\\b`, name: "keyword.other.arch" },
        ],
      },
      constants: { match: `\\b(${alt(KEYWORDS.enum)})\\b`, name: "constant.language.arch" },
      operators: { match: OPERATORS.map(escapeRegex).join("|"), name: "keyword.operator.arch" },
    },
  };
  return JSON.stringify(grammar, null, 2) + "\n";
}

const setLiteral = (words: readonly string[]): string => `new Set([${words.map((w) => `"${w}"`).join(", ")}])`;

/** The playground CodeMirror StreamLanguage (string), generated from the source. */
export function renderPlayground(): string {
  return `/**
 * CodeMirror 6 language support for ArchLang.
 *
 * GENERATED by scripts/gen-grammars.ts from src/grammar/tokens.ts — do not edit
 * by hand. A StreamLanguage tokenizer plus a HighlightStyle and a linter fed by
 * the compiler's own \`diagnostics\` (UTF-16 span offsets map directly to editor
 * positions, since the lexer indexes the source string).
 */
import { StreamLanguage, LanguageSupport, syntaxHighlighting, HighlightStyle } from "@codemirror/language";
import { linter } from "@codemirror/lint";
import { tags as t } from "@lezer/highlight";
// The compiler door's compile (card 3.19: compile() without the error card, which the gutter never draws).
import { compile } from "./compiler.js";
import { withPlan, worldFor } from "./lib-world.js";
import { EDIT_ADVICE, KEEP_MEASURES, SHEET_RENDERERS } from "./tools-core.js";
import { siteKeepReader } from "./site-keeps-core.js";
import { proseHtml } from "./prose.js";

const CONTROL = ${setLiteral(KEYWORDS.control)};
const ELEMENT = ${setLiteral(KEYWORDS.element)};
const ATTR = ${setLiteral(KEYWORDS.attribute)};
const ENUM = ${setLiteral(KEYWORDS.enum)};

const archStream = StreamLanguage.define({
  name: "arch",
  languageData: { commentTokens: { line: "#" } },

  // Where an \`id=<name>\` binding stands on this line: 1 after \`id\`, 2 after its \`=\`. The name that
  // follows is the author's, whatever word it spells (\`room id=section\`), as in the TextMate grammar.
  startState: () => ({ id: 0, walls: false }),

  token(stream, state) {
    if (stream.sol()) state.id = 0;
    if (stream.eatSpace()) return null;
    const binding = state.id;
    state.id = 0;

    // Comment to end of line.
    if (stream.match(/^#.*/)) return "comment";

    // String literal with \\" / \\\\ escapes (does not span lines).
    if (stream.peek() === '"') {
      stream.next();
      let escaped = false;
      let ch;
      while ((ch = stream.next()) != null) {
        if (escaped) { escaped = false; continue; }
        if (ch === "\\\\") { escaped = true; continue; }
        if (ch === '"') break;
      }
      return "string";
    }

    // Number, or a literal dimension WxH. Dimension first (it starts like a number),
    // and both come from RULES so the optional unit suffix stays in step.
    if (stream.match(/^${RULES.dimension}/)) return "number";
    if (stream.match(/^${RULES.number}/)) return "number";
    if (stream.match(/^\\.[0-9]+/)) return "number";

    // Arrow before minus; multi-char operators before single.
    if (binding === 1 && stream.match(/^=(?!=)/)) {
      state.id = 2;
      return "operator";
    }
    if (stream.match(/^(->|==|!=|<=|>=|&&|\\|\\||\\.\\.)/)) return "operator";
    if (stream.match(/^[+\\-*/%=:,<>!\\[\\]]/)) return "operator";
    if (binding === 3 && stream.peek() === "(") state.walls = true;
    if (state.walls && /[){}]/.test(stream.peek())) state.walls = false;
    if (stream.match(/^[(){}]/)) return "bracket";

    if (binding !== 2 && !state.walls && stream.match(/^${JAMB_ID}/)) return "variableName";
    if (binding !== 2 && !state.walls && stream.match(/^${JAMB}/)) return "propertyName";
    // Identifier / keyword.
    const id = stream.match(/^[A-Za-z_][A-Za-z0-9_]*/);
    if (id) {
      const word = id[0];
      if (binding === 2 || state.walls) return "variableName";
      if (word === "wall") state.id = 3;
      if (word === "id") state.id = 1;
      if (CONTROL.has(word)) return "keyword";
      if (ELEMENT.has(word)) return "typeName";
      if (ATTR.has(word)) return "propertyName";
      if (ENUM.has(word)) return "atom";
      return "variableName";
    }

    stream.next();
    return null;
  },
});

// Colours are CSS vars (valid style-mod values) so the shared token block owns
// them (playground/src/styles/tokens.css == docs-site/.vitepress/theme/style.css);
// the fallback hex repeats the same value, each checked ≥4.5:1 on BOTH light source
// grounds (--src-bg #eceef2 and --src-surface #fbfbfc). Change the palette in the
// token block — and mirror it in docs-site/.vitepress/config.ts's Shiki theme — not here.
const highlightStyle = HighlightStyle.define([
  { tag: t.keyword, color: "var(--syn-keyword, #6b3ae0)", fontWeight: "600" },
  { tag: t.typeName, color: "var(--syn-typename, #9a4a06)", fontWeight: "600" },
  { tag: t.propertyName, color: "var(--syn-propertyname, #14602a)" },
  { tag: t.atom, color: "var(--syn-atom, #0b57d0)" },
  { tag: t.number, color: "var(--syn-number, #0f6f7a)" },
  { tag: t.string, color: "var(--syn-string, #8a5a00)" },
  { tag: t.comment, color: "var(--syn-comment, #5a616e)", fontStyle: "italic" },
  { tag: t.operator, color: "var(--syn-operator, #464d59)" },
]);

export function archLanguage() {
  return new LanguageSupport(archStream, [syntaxHighlighting(highlightStyle)]);
}

/** The compiler's diagnostics of \`text\` as CodeMirror lint entries. */
export function archLintEntries(text, diagnostics) {
  const len = text.length;
  const out = [];
  for (const d of diagnostics) {
    const from = Math.max(0, Math.min(d.span?.start ?? 0, len));
    const to = Math.max(from, Math.min(d.span?.end ?? from, len));
    out.push({
      from,
      to: to > from ? to : Math.min(from + 1, len),
      severity: d.severity === "error" ? "error" : "warning",
      message: d.code ? \`\${d.message}  [\${d.code}]\` : d.message,
    });
  }
  return out;
}

/**
 * The compiler's diagnostics of \`text\`, as the linter below reads them unless it is handed
 * another source of them (the playground hands it its compile worker's, card MP6).
 */
export const compileDiagnostics = async (text) =>
  withPlan(text, () =>
    compile(text, { noCache: true, ...worldFor(text) }, siteKeepReader, undefined, KEEP_MEASURES, SHEET_RENDERERS, EDIT_ADVICE).diagnostics
  );

/**
 * A CodeMirror linter that surfaces the compiler's diagnostics inline. \`diagnosticsOf(text)\`
 * gives them, or a promise of them; a result for a document that has since changed is dropped.
 *
 * @param {(text: string) => ReadonlyArray<import("archlang").Diagnostic> | Promise<ReadonlyArray<import("archlang").Diagnostic>>} [diagnosticsOf]
 */
export function archLinter(diagnosticsOf = compileDiagnostics) {
  return linter(
    async (view) => {
      const text = view.state.doc.toString();
      return archLintEntries(text, await diagnosticsOf(text)).map((e) => ({
        ...e,
        renderMessage: () => {
          const el = document.createElement("span");
          el.innerHTML = proseHtml(e.message);
          return el;
        },
      }));
    },
    { delay: 250 },
  );
}
`;
}

/* ── The docs site's highlighter ────────────────────────────────────────────
   Regex fragments as RAW strings, so what is written here is exactly what lands
   in the generated file. Hand-escaping backslashes through a template literal is
   how a "port" of the tokenizer quietly stops matching what the lexer matches. */

/** `# …` to end of line. */
const HL_COMMENT = String.raw`(#[^\n]*)`;
/**
 * A double-quoted string with `\"`/`\\` escapes — with the CLOSING quote optional
 * and newlines excluded from the body. That optionality is a DELIBERATE divergence
 * from `RULES`: ArchLive re-highlights the source as a reader types it, and a
 * strict `"…"` makes a half-typed `label "Livi` flicker between "string" and
 * "stray quote + identifier" on every keystroke.
 */
const HL_STRING = String.raw`("(?:[^"\\\n]|\\.)*"?)`;
/** A bare `.5`, which neither `RULES.number` nor `RULES.dimension` covers. */
const HL_DOT_NUMBER = String.raw`\.[0-9]+`;
/** Identifier. Deliberately un-dotted (like the StreamLanguage's), so `west.perimeter`
 *  colours as two identifiers rather than one — the same as the playground shows. */
const HL_IDENT = "([A-Za-z_][A-Za-z0-9_]*)";
/**
 * `escapeRegex` for a regex LITERAL rather than a regex string. `/` is not a regex
 * metacharacter, so `escapeRegex` rightly leaves it alone — but it closes a `/…/`
 * literal, and OPERATORS contains one. The other two generators are unaffected: the
 * TextMate grammar carries its pattern as JSON, and the StreamLanguage's `/` sits
 * inside a character class. (Caught by the generated file failing to parse at all,
 * which is the good failure mode.)
 */
const escapeRegexLiteral = (s: string): string => escapeWith(`${REGEX_META}/`, s);

/**
 * The framework-free ArchLang → HTML highlighter the DOCS SITE paints source with
 * (string), generated from the same token source as the two editor grammars.
 */
export function renderHighlighter(): string {
  const token =
    `${HL_COMMENT}|${HL_STRING}|(${RULES.dimension}|${RULES.number}|${HL_DOT_NUMBER})` +
    `|(${OPERATORS.map(escapeRegexLiteral).join("|")})|(${JAMB})|(\\b${JAMB_ID})|${HL_IDENT}`;
  return `/**
 * ArchLang source → highlighted HTML. Framework-free, zero-dependency.
 *
 * GENERATED by scripts/gen-grammars.ts from src/grammar/tokens.ts — do not edit by
 * hand. Same keyword tables, same lexical rules and the same token→role mapping as
 * playground/src/arch-language.js's CodeMirror StreamLanguage. The roles are emitted
 * as \`ahl-<role>\` CLASSES whose suffix is exactly a --syn-* token name, so no colour
 * is written here at all: the palette stays in the shared brand token block and this
 * file can never become a fifth place a syntax colour has to be kept in step.
 *
 * Two consumers, both rendering the result through Vue's \`v-html\`:
 *   - CompileSeam.vue — the landing hero's plan text, which its two controls edit;
 *   - components/ArchLive.vue — the coloured <pre> under the transparent textarea.
 *
 * So it must be (a) XSS-safe by construction: every character it emits is escaped,
 * (b) pure and deterministic, because both call sites render during SSR, and (c)
 * sane on a TRUNCATED token — see HL_STRING in the generator.
 *
 * This REPLACED a hand-typed ~200-word keyword Set inside CompileSeam.vue that
 * carried a "keep this in step with src/grammar/tokens.ts" comment — the
 * hand-typed-self-description drift class v1.26.0 closed everywhere else. It was
 * already behind: four token roles against the palette's eight.
 */

const CONTROL = ${setLiteral(KEYWORDS.control)};
const ELEMENT = ${setLiteral(KEYWORDS.element)};
const ATTR = ${setLiteral(KEYWORDS.attribute)};
const ENUM = ${setLiteral(KEYWORDS.enum)};

/** Every class this module can emit — \`ahl-<name>\`, one per --syn-* token. */
export const TOKEN_CLASSES = ["comment", "string", "number", "operator", "keyword", "typename", "propertyname", "atom"];

/**
 * One scanning pass, alternatives in the StreamLanguage's own order: comment,
 * string, dimension-before-number, multi-char-before-single operator, identifier.
 * No alternative matches the empty string, so the exec loop always advances.
 * \`(\`/\`)\`/\`{\`/\`}\` are deliberately absent — the StreamLanguage tags them
 * \`bracket\`, which its HighlightStyle gives no colour, so they stay ground-coloured
 * here too rather than gaining one the playground does not have.
 */
const TOKEN = /${token}/g;

function esc(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function span(cls, text) {
  return '<span class="ahl-' + cls + '">' + esc(text) + "</span>";
}

/**
 * Highlight ArchLang \`source\` as HTML. Everything is escaped, including the runs
 * BETWEEN tokens, so the result is safe to inject.
 *
 * @param {string} source
 * @returns {string}
 */
export function highlightArch(source) {
  let out = "";
  let last = 0;
  let m;
  // Where an \`id=<name>\` binding stands: 1 after \`id\`, 2 after its \`=\`. The name that follows is the
  // author's, whatever word it spells (\`room id=section\`), as in the TextMate grammar.
  let walls = false;
  let id = 0;
  TOKEN.lastIndex = 0; // module-level and /g — never trust the cursor a prior call left
  while ((m = TOKEN.exec(source)) !== null) {
    const gap = source.slice(last, m.index);
    if (/[){}]/.test(gap)) walls = false;
    else if (id === 3 && gap.includes("(")) walls = true;
    out += esc(gap);
    const binding = /[^ \\t]/.test(gap) ? 0 : id;
    id = 0;
    if (m[1]) out += span("comment", m[1]);
    else if (m[2]) out += span("string", m[2]);
    else if (m[3]) out += span("number", m[3]);
    else if (m[4]) {
      out += span("operator", m[4]);
      if (binding === 1 && m[4] === "=") id = 2;
    } else if (m[5]) {
      out += walls || binding === 2 ? esc(m[5]) : span("propertyname", m[5]);
    } else if (m[6]) out += esc(m[6]);
    else if (m[7]) {
      const w = m[7];
      if (!walls && binding !== 2) id = w === "id" ? 1 : w === "wall" ? 3 : 0;
      if (binding === 2 || walls) out += esc(w);
      else if (CONTROL.has(w)) out += span("keyword", w);
      else if (ELEMENT.has(w)) out += span("typename", w);
      else if (ATTR.has(w)) out += span("propertyname", w);
      else if (ENUM.has(w)) out += span("atom", w);
      else out += esc(w);
    }
    last = TOKEN.lastIndex;
  }
  return out + esc(source.slice(last));
}
`;
}

/** Only the facts that affect layout or drawing. Keep lint and editing facts off the drawing path. */
function drawingFacts(word: string): string {
  const spec = CATALOG[word];
  if (!spec) throw new Error(`No fixture specification for ${word}`);
  const fields: string[] = [];
  const size = defaultFootprint(word);
  if (size) fields.push(`footprint: { along: ${size.along}, depth: ${size.depth} }`);
  if (spec.symmetric) fields.push("symmetric: true");
  if (orientationMatters(word)) fields.push("oriented: true");
  if (isUnderlay(word)) fields.push("underlay: true");
  if (cutPlaneLayer(word) === "overhead") fields.push("overhead: true");
  if (spec.open) fields.push("open: true");
  return fields.length ? `{ ${fields.join(", ")} }` : "{}";
}

/** One drawing row per family. A word with different drawing facts needs its own row. */
function drawingRows(): string[] {
  return FIXTURE_FAMILIES.map(([family, ...aliases]) => {
    const facts = drawingFacts(family);
    for (const word of aliases) {
      if (drawingFacts(word) !== facts) throw new Error(`Drawing facts differ for ${family} and ${word}`);
    }
    return `  ${facts}, // ${family}`;
  });
}

/**
 * Only names cross into the separately bundled error catalogue. Generate the
 * vocabulary before gen:errors loads that catalogue, in the same legend order.
 */
export function renderFixtureNames(): string {
  return [
    "/** Canonical fixture names for the error catalogue. Generated by scripts/gen-grammars.ts. */",
    "export const CANONICAL_FIXTURES: readonly string[] = [",
    ...CANONICAL_FIXTURES.map((word) => "  " + JSON.stringify(word) + ","),
    "];",
    "",
  ].join("\n");
}

export function renderFixtureDrawing(): string {
  return [
    "/** Drawing facts in legend order. Generated by scripts/gen-grammars.ts. */",
    'import type { DrawingFacts } from "../fixture-dimensions.js";',
    "",
    "export const FIXTURE_DRAWING: readonly DrawingFacts[] = [",
    ...drawingRows(),
    "];",
    "",
  ].join("\n");
}

/** Write the three grammars and the two fixture projections to disk (CLI entry). */
export function main(): void {
  writeFileSync(resolve(ROOT, "editors/archlang.tmLanguage.json"), renderTmLanguage());
  writeFileSync(resolve(ROOT, "playground/src/arch-language.js"), renderPlayground());
  writeFileSync(resolve(ROOT, "docs-site/.vitepress/theme/arch-highlight.js"), renderHighlighter());
  writeFileSync(resolve(ROOT, "src/grammar/fixture-names.ts"), renderFixtureNames());
  writeFileSync(resolve(ROOT, "src/grammar/fixture-drawing.ts"), renderFixtureDrawing());
  process.stdout.write("✓ generated editor grammars from src/grammar/tokens.ts\n");
}

// Run only when invoked directly (not when imported by the drift test).
if (isDirectRun(import.meta.url)) main();
