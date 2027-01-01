/**
 * RM9.925 — the shipped sources hold no cut of a text at a fixed length, in the forms below, but the listed ones:
 * `s.slice(0, 64)` can end inside an emoji, a letter with its marks or a rare Chinese character. Cut with
 * `echoName` (`src/element-name.ts`) or at `clusterCut` or `cutBack` (`src/text-metrics.ts`).
 *
 * A reader of syntax, not of types, so a list or a hash cut the same way is a row in ALLOW. It flags a call of
 * `slice`, `substring` or `substr` with
 *   - a fixed bound (a number of two digits or more, or an UPPER_CASE constant): `(0, 64)`, `(-80)`,
 *     `(s.length - 80)`, `(from, i + 30)`; or
 *   - a prefix, whatever its bound, with an ellipsis joined to it, one a condition chooses included.
 * A call whose bound is from `clusterCut`, `clusterEnd`, `inkEnd`, `cutPoints` or `cutBack` passes, and so does one followed
 * by `.map(` or `.join(", ")`, which only a list has. It does not see a bound in a lower-case variable with no
 * ellipsis beside it, an ellipsis added in another statement, or a loop that builds the prefix.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ROOTS = [
  "src",
  "playground/src",
  "playground/worker",
  "editors/vscode/src",
  ...readdirSync(join(ROOT, "packages")).map((p) => `packages/${p}/src`),
];

/** What is no cut of a text a person wrote: `file  call`, and why. */
const ALLOW: Readonly<Record<string, string>> = {
  "editors/vscode/src/handlers.ts  text.slice(Math.max(0, offset - NAME_REACH), offset)": "read for an ASCII name",
  "editors/vscode/src/handlers.ts  text.slice(offset, offset + NAME_REACH)": "read for an ASCII name",
  "packages/archlang-3d/src/check/verify.ts  xs.slice(0, 20)": "a list",
  'src/cli/commands-transform.ts  [ ...rows.filter(([d]) => d.severity === "error"), ...rows.filter(([d]) => d.severity !== "error"), ].slice(0, MAX_DIAGNOSTICS_LISTED)':
    "a list of diagnostics",
  "src/furnish.ts  items.slice(1, HOB_RUN)": "a list of pieces",
  "src/furnish.ts  items.slice(at + HOB_RUN)": "a list of pieces",
  "src/furnish.ts  items.slice(at, at + HOB_RUN)": "a list of pieces",
  "src/furnish.ts  items.slice(i + 1, HOB_RUN)": "a list of pieces",
  "src/geometry/box-tree.ts  under.slice(i + 1, i + FAN)": "a list of boxes",
  "src/plugin-input.ts  String(e instanceof Error ? e.message : e).slice(0, 1000)": "cut again by `echoName`",
  "src/markdown.ts  md.slice(block.range[0], block.range[0] + 64)": "read for its indent",
  "packages/archlang-3d/src/replay/video.ts  url.slice(0, 32)": "a data: URL the browser wrote, ASCII",
  "packages/mcp-worker/src/app.ts  [...kept].sort().slice(0, MAX_RESULT_CODES)": "a list of diagnostic codes",
  "packages/mcp-worker/src/app.ts  hex.slice(0, 32)": "a hash in hex",
  "playground/src/present3d.ts  [...existing, ...bookmarks].slice(0, MAX_VIEWS)": "a list of views",
  "playground/worker/app.ts  new Date().toISOString().slice(0, 10)": "a date",
  "playground/worker/event-core.ts  [...kept].sort().slice(0, MAX_EVENT_CODES)": "a list of diagnostic codes",
  "src/cli/combine-levels.ts  line.slice(0, kept)": "`kept` is the end of a cluster (`clusterEnd`)",
  "src/cli/io.ts  items.slice(0, ECHO_CAP)": "a list",
  "src/cli/review.ts  cropped.slice(0, REVIEW_MAX_CROPS)": "a list of findings",
  "src/cli/source-hash.ts  hash.slice(0, 12)": "a hash in hex",
  "src/describe/caption.ts  s.rooms.slice(0, CAPTION_ROOM_CAP)": "a list of rooms",
  "src/elements/route.ts  [...p.slice(1).keys()] .filter((i) => run(i) > 0) .sort((i, j) => run(j) - run(i) || i - j) .slice(0, LABEL_SEGMENTS)":
    "a list of segments",
  "src/overlays/headroom-labels.ts  gaps.slice(0, MAX_GAPS)": "a list of gaps",
  "src/parser.ts  site.slice(0, EXPECTED_PREFIX)": "a list of words",
  "src/repair.ts  levels.slice(0, STOREYS_NAMED)": "a list of storeys",
  'src/scene-annotations.ts  (accessible.idPrefix ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, ACC_ID_PREFIX_MAX)':
    "only ASCII is left",
};

const WHOLE = /\b(?:clusterCut|clusterEnd|inkEnd|cutPoints|cutBack)\(/;
const ELLIPSIS = /…|\.\.\.$|^\.\.\./;

/** The literal texts an expression can give: its own, or those a condition chooses between. */
function texts(e: ts.Expression): string[] {
  if (ts.isStringLiteralLike(e)) return [e.text];
  if (ts.isParenthesizedExpression(e)) return texts(e.expression);
  if (ts.isConditionalExpression(e)) return [...texts(e.whenTrue), ...texts(e.whenFalse)];
  if (ts.isBinaryExpression(e)) return [...texts(e.left), ...texts(e.right)];
  if (ts.isIdentifier(e) && /ellipsis|mark/i.test(e.text)) return ["…"];
  return [];
}

/** The literal texts joined to `node` by a template or a `+`. */
function beside(node: ts.Node): string[] {
  const out: string[] = [];
  for (let n = node; ; n = n.parent) {
    const p = n.parent;
    if (ts.isTemplateSpan(p)) {
      const spans = p.parent.templateSpans;
      const i = spans.indexOf(p);
      const [was, next] = [spans[i - 1], spans[i + 1]];
      out.push(p.literal.text, was ? was.literal.text : p.parent.head.text);
      if (next && p.literal.text === "") out.push(...texts(next.expression));
      if (was && was.literal.text === "") out.push(...texts(was.expression));
      return out;
    }
    if (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.PlusToken)
      out.push(...texts(p.left === n ? p.right : p.left));
    else if (
      !ts.isParenthesizedExpression(p) &&
      !(ts.isPropertyAccessExpression(p) && /^(?:trim|trimEnd|replace|join|concat)$/.test(p.name.text)) &&
      !(ts.isCallExpression(p) && p.expression === n)
    )
      return out;
  }
}

const fixed = (e: ts.Expression): boolean =>
  /^(?:\d{2,}|[A-Z][A-Z\d_]{2,})$/.test(e.getText().replaceAll(/_(?=\d)/g, ""));

/** `64`, `-80`, `s.length - 80` or `i + 30`. */
const bound = (e: ts.Expression): boolean =>
  fixed(e) ||
  (ts.isPrefixUnaryExpression(e) && e.operator === ts.SyntaxKind.MinusToken && fixed(e.operand)) ||
  (ts.isCallExpression(e) && /^Math\.(?:min|max)$/.test(e.expression.getText()) && e.arguments.some(offset)) ||
  offset(e);

/** `i + 30`. */
const offset = (e: ts.Expression): boolean =>
  ts.isBinaryExpression(e) && /^[+-]$/.test(e.operatorToken.getText()) && fixed(e.right);

/** Every flagged call of `text`, as its source on one line. */
function cutsIn(text: string): string[] {
  const out: string[] = [];
  const file = ts.createSourceFile("a.ts", text, ts.ScriptTarget.Latest, true);
  const visit = (n: ts.Node): void => {
    ts.forEachChild(n, visit);
    if (!ts.isCallExpression(n) || !ts.isPropertyAccessExpression(n.expression)) return;
    if (!/^(?:slice|substring|substr)$/.test(n.expression.name.text)) return;
    const args = [...n.arguments];
    if (args.some((a) => WHOLE.test(a.getText()))) return;
    // A list: its items are mapped, or joined with something between them.
    const next = n.parent;
    if (ts.isPropertyAccessExpression(next) && ts.isCallExpression(next.parent)) {
      const arg = next.parent.arguments[0];
      if (/^(?:map|flatMap|filter|some|every|reduce)$/.test(next.name.text)) return;
      if (next.name.text === "join" && arg && !/^(?:""|'')$/.test(arg.getText())) return;
    }
    const prefix = args.length === 2 && args[0]!.getText() === "0";
    if (args.some(bound) || (prefix && beside(n).some((s) => ELLIPSIS.test(s))))
      out.push(n.getText().replaceAll(/\s+/g, " "));
  };
  visit(file);
  return out;
}

describe("a text is cut between whole letters", () => {
  const files = ROOTS.flatMap((root) => {
    let names: string[] = [];
    try {
      names = readdirSync(join(ROOT, root), { recursive: true, encoding: "utf8" });
    } catch {
      return []; // a package with no src/
    }
    return names
      .map((f) => `${root}/${f.replaceAll("\\", "/")}`)
      .filter((f) => /\.[cm]?[jt]s$/.test(f) && !/\.d\.[cm]?ts$|\/generated\//.test(f));
  }).sort();
  const hits = files.flatMap((f) => {
    const text = readFileSync(join(ROOT, f), "utf8");
    return /\.(?:slice|substring|substr)\(/.test(text) ? cutsIn(text).map((cut) => `${f}  ${cut}`) : [];
  });

  it("reads the shipped sources", () => {
    for (const root of [
      "src",
      "packages/mcp-worker/src",
      "packages/archlang-3d/src",
      "playground/worker",
      "editors/vscode/src",
    ])
      expect(files.filter((f) => f.startsWith(`${root}/`)).length, root).toBeGreaterThan(3);
  });

  it("no cut by length but the listed ones, each once", () => {
    expect(
      hits.sort(),
      "a new cut: use echoName or clusterCut (a list or an ASCII text gets a row in ALLOW with its reason); " +
        "a row with no cut: remove it",
    ).toEqual(Object.keys(ALLOW).sort());
  });

  it.each([
    // The forms RM9.925 replaced.
    "profile.slice(0, 64)",
    "`${t.value.slice(0, 48)}…`",
    'what.slice(0, 80) + "…"',
    "`${name.slice(0, NAME_QUOTE_MAX)}…`",
    "`${s.slice(0, 117)}...`",
    "s.slice(0, MAX_ID)",
    // The others a new one could take.
    "`${s.substring(0, n).trimEnd()}…`",
    '(s.substr(0, n) + "...")',
    '[...s].slice(0, 40).join("")',
    "`${s.slice(0, max - 1)}…`",
    's.slice(0, n) + (s.length > n ? "…" : "")',
    '`${s.slice(0, n)}${s.length > n ? "…" : ""}`',
    "[...title.slice(0, 64)]",
    "path.slice(-80)",
    "path.slice(path.length - TAIL_MAX)",
    "before.slice(from, i + 30)",
    "text.slice(Math.max(0, at - 30), at)",
  ])("flags %s", (code) => {
    expect(cutsIn(code)).toHaveLength(1);
  });

  it.each([
    "`${s.slice(0, clusterCut(s, 64))}…`",
    'names.slice(0, LISTED).join(", ")',
    "rows.slice(0, 20).map(f)",
    "source.slice(0, at) + text",
    "s.slice(0, dot)",
    "s.slice(0, -1)",
    "s.slice(at + 1)",
    's.slice(0, n) + (open ? ")" : "")',
  ])("passes %s", (code) => {
    expect(cutsIn(code)).toEqual([]);
  });
});
