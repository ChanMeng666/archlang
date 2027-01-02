/**
 * Counts, not clocks (AGENTS.md: "budgets are counts, never time").
 *
 * 1. No test asserts on a wall clock: a `Date.now()` / `performance.now()` / `hrtime` read inside an
 *    `expect(` argument, or captured into a name that a later `expect(` uses, is a flake waiting
 *    for a loaded runner. Assert on the work count (steps, probes, drawing units) instead. A
 *    smoke bound that cannot be a count, or a wait helper, goes in `CLOCK_ALLOWED` with the reason.
 * 2. Per-test timeouts above 120 s need an owner's exception in `SLOW_ALLOWED`, one row per file.
 *    The scan reads literal milliseconds and products. A scaled timeout option must show its
 *    upper bound at the property itself, as in `timeout: Math.min(120_000, ms)`. An opaque option
 *    counts as unbounded, including a shorthand property. The scan checks literal keys and
 *    direct or logical assignments. It does not resolve dynamic keys or positional variables.
 *
 * The scan derives the file set from the same globs as `vitest.config.ts`.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "..");
const TEST_ROOTS = [
  "test",
  "playground/test",
  "editors/vscode/test",
  ...readdirSync(join(ROOT, "packages")).map((p) => `packages/${p}/test`),
];

function walk(rel: string, out: string[] = []): string[] {
  let names: string[];
  try {
    names = readdirSync(join(ROOT, rel));
  } catch {
    return out;
  }
  for (const n of names) {
    if (n === "node_modules") continue;
    const r = posix.join(rel, n);
    if (statSync(join(ROOT, r)).isDirectory()) walk(r, out);
    else if (n.endsWith(".test.ts")) out.push(r);
  }
  return out;
}

const SELF = "test/no-clock-assertions.test.ts";
const FILES = TEST_ROOTS.flatMap((r) => walk(r))
  .filter((f) => f !== SELF)
  .sort();

const CLOCK_CALL = /\b(?:Date\.now|performance\.now)\s*\(|\bhrtime\b/;
/** `const t0 = Date.now()`, `let t = performance.now()` or a bare `t0 = Date.now()`. */
const CAPTURE =
  /(?:\b(?:const|let|var)\s+)?\b([A-Za-z_$][\w$]*)\s*=[^=][^;\n]*?(?:\b(?:Date\.now|performance\.now)\s*\(|\bhrtime\b)/;

/** `s` as a literal inside a RegExp: every metacharacter, backslash included, escaped. */
const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const isComment = (l: string) => /^\s*(\/\/|\*|\/\*)/.test(l);

/** The argument text of the call whose `(` is at `open` (strings skipped), across lines. */
function argText(text: string, open: number): string {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'" || c === "`") {
      for (i++; i < text.length && text[i] !== c; i++) if (text[i] === "\\") i++;
    } else if (c === "(") depth++;
    else if (c === ")" && --depth === 0) return text.slice(open, i + 1);
  }
  return text.slice(open);
}

/**
 * The 1-based line of every `expect(` whose argument (possibly over several lines) reads a clock, or
 * uses a name captured from a clock EARLIER in the file: the stamp is always taken before the
 * assertion, so any later `expect(` that mentions the name counts, however far down it sits.
 *
 * Blind spot, accepted: a clock read inside a helper (`const took = () => performance.now() - t0`,
 * or a function that returns the elapsed time) is not followed; the helper's call site is not seen
 * as a clock. The guard is a tripwire for the direct forms, not a proof.
 */
function clockAssertions(text: string): number[] {
  // Without a clock read there is neither a direct hit nor a captured name; almost every file ends here.
  if (!CLOCK_CALL.test(text)) return [];
  const lines = text.split("\n");
  const hits = new Set<number>();
  const captured: { name: string; line: number }[] = [];
  lines.forEach((l, i) => {
    if (isComment(l)) return;
    const cap = CAPTURE.exec(l);
    if (cap?.[1]) captured.push({ name: cap[1], line: i });
  });
  const lineOf = (offset: number) => text.slice(0, offset).split("\n").length;
  for (const m of text.matchAll(/\bexpect\s*\(/g)) {
    const line = lineOf(m.index);
    if (isComment(lines[line - 1] ?? "")) continue;
    const arg = argText(text, m.index + m[0].length - 1);
    if (CLOCK_CALL.test(arg)) hits.add(line);
    for (const c of captured) {
      if (c.line < line - 1 && new RegExp(`(?<![\\w$.])${escapeRegExp(c.name)}(?![\\w$])`).test(arg)) hits.add(line);
    }
  }
  return [...hits].sort((a, b) => a - b);
}

/** Honest remaining clock uses: file -> why a count cannot stand in. */
const CLOCK_ALLOWED: Record<string, string> = {
  "test/diagnostics-volume.test.ts":
    "the one time-based check for the uncapped path, by ruling: offsetToLineCol called outside compile() has no 500-diagnostic cap and no work counter, so a 10 s smoke over 200,000 calls is what catches the quadratic scan; the 30 s flood smoke beside it is a backstop for the counted caps",
  "test/rectilinear-sides.test.ts":
    "30 s smoke that a pathological rectilinear input returns at all; the step budget is the real bound and is asserted elsewhere in the suite",
  "packages/archlang-3d/test/mesh.test.ts":
    "2 s smoke on the 3D mesh builder, which lives outside the core's step meter and exports no count",
};

/** Per-test timeouts above 120 s, one row per file: the test sweeps a corpus or a generated family. */
const SLOW_ALLOWED: Record<string, string> = {
  "test/cli-commands.test.ts":
    "the three `watch` tests spawn the CLI and wait for a save to be recompiled and reported",
  "test/cli-validate-next.test.ts":
    "every example x variant through the CLI validate path, output compared with and without `next`",
  "test/drawing-budget.test.ts": "corpus sweep: drawn units against the drawing budget for every example",
  "test/repair-fix-corpus.test.ts":
    "every example through the CLI repair and fix paths, both streams in human and JSON mode, digested",
  "test/finish-furnish-bounds.test.ts":
    "a generated-rows property plus the wet-room sweep (its counts), each candidate compile-checked",
  "test/finish-levels.test.ts":
    "the compile-check count over every storey of the corpus, and a generated-storeys property",
  "test/finish-sheet-degrade.test.ts": "sheet-stage candidates measured on every example and every planted refusal",
  "test/fuzz.test.ts":
    "three round-trip properties (finish fixpoint, finish never worse, repair idempotent) at the nightly's FC_SCALE=10, 300 s each",
  "test/huge-coordinates.test.ts":
    "one case: transit-hall scaled x1000 must be refused with E_OUT_OF_RANGE, never thrown",
  "test/keep-byte-identity.test.ts": "digest and evaluation steps of every corpus file (the weak keep law)",
  "test/label-fit.test.ts":
    "the label-fit rule over the corpus: moves only reported labels, and agrees with the passes before it",
  "test/label-placement-oracle.test.ts":
    "oracle against the placer on every corpus storey, on named families and on a pile of identical rooms",
  "test/label-wrap.test.ts": "the wrap law over the corpus, and a 120-run generated narrow-room property",
  "test/lint-hint-paste.test.ts": "applies each lint hint and re-lints, walk round included, across the corpus",
  "test/lint-layers.test.ts": "lints the corpus checking every warning is among its rule's codes",
  "test/lint-summary.test.ts":
    "the lint summary key and `lint --json` equality with lint(), byte for byte, over the corpus",
  "test/net-area-oracle-corpus.test.ts":
    "the net-area oracle over every room of the corpus (its work count is pinned in the test)",
  "test/polygon-overlap-oracle.test.ts": "every pair of rings in each corpus plan, with each eps a caller passes",
  "test/repair-no-worse.test.ts":
    "the no-worse law and its census over every corpus plan; 122 s under the nightly's coverage",
  "test/shaft-equivariance.test.ts": "one test per bound: shaft facts under the D4 group, each over a corpus plan",
  "test/sheet-annotations.test.ts":
    "900 crowded opening tags placed at every scale finish tries; 247 s under the nightly's coverage",
  "test/stages.test.ts": "the stage of every diagnostic over every example, and the held-back counts per stage",
  "test/step-budget.test.ts":
    "every clean corpus plan spends at most 1/100 of the step budget, every error demo at most 1/10",
  "test/suggest.test.ts":
    "each suggestion's first candidate pasted and re-linted over the corpus; 128 s under the nightly's coverage",
  "test/taste-budget.test.ts": "the taste charge against its budget on every corpus plan, and the skip behaviour",
  "test/taste-digests.test.ts":
    "taste digests: a profile that inherits generic must report generic's numbers, over the corpus",
  "test/taste-invisible.test.ts": "every corpus file's payload equals the one taken before taste ran",
  "test/taste-separation.test.ts": "twin pairs over the corpus ledger, both ways",
  "test/taste.test.ts": "every room a taste message names is named by its label, over the corpus",
  "playground/test/glb-export.test.ts": "every example built into a GLB by the page and by the CLI, bytes compared",
};

const NUM = /(?:(?:timeout|testTimeout)\s*:|\},|setTimeout\()\s*(\d[\d_]*(?:\s*\*\s*\d[\d_]*)*)\s*[,)}]/g;
const isTimeout = (name: string) => name === "timeout" || name === "testTimeout";

/** A product is readable only when every factor is a literal. */
function product(text: string): number {
  return text
    .replaceAll("_", "")
    .split("*")
    .map((x) => Number(x.trim()))
    .reduce((a, b) => a * b, 1);
}

/** Read the cap on the whole expression. A nested min followed by more arithmetic is no bound. */
function optionLimit(value: ts.Expression): number {
  if (ts.isNumericLiteral(value)) return Number(value.text);
  if (ts.isCallExpression(value) && value.expression.getText() === "Math.min") {
    const cap = value.arguments[0];
    if (cap && ts.isNumericLiteral(cap)) return Number(cap.text);
  }
  const text = value.getText();
  return /^\d[\d_]*(?:\s*\*\s*\d[\d_]*)+$/.test(text) ? product(text) : Infinity;
}

/** Follow only the target pattern. A default value or a loop's iterable can still create options. */
function destructuringTarget(obj: ts.ObjectLiteralExpression): boolean {
  let part: ts.Node = obj;
  for (;;) {
    const parent: ts.Node = part.parent;
    if (ts.isBinaryExpression(parent))
      return parent.operatorToken.kind === ts.SyntaxKind.EqualsToken && parent.left === part;
    if (ts.isForOfStatement(parent) || ts.isForInStatement(parent)) return parent.initializer === part;
    if (ts.isPropertyAssignment(parent) && parent.initializer === part) part = parent.parent;
    else if (ts.isArrayLiteralExpression(parent) || ts.isSpreadElement(parent)) part = parent;
    else return false;
  }
}

/** In slow-tests-reporter.test.ts the task factory returns a simulated result and onInit receives
 * a simulated runner config. Both shorthands are reporter data. Neither sets a test limit. */
function reporterData(node: ts.ShorthandPropertyAssignment): boolean {
  const obj = node.parent;
  const parent = obj.parent;
  if (node.name.text === "timeout" && ts.isParenthesizedExpression(parent) && ts.isArrowFunction(parent.parent)) {
    return (
      obj.properties.some(
        (p) =>
          ts.isPropertyAssignment(p) &&
          p.name.getText() === "type" &&
          ts.isStringLiteral(p.initializer) &&
          p.initializer.text === "test",
      ) && obj.properties.some((p) => p.name?.getText() === "result")
    );
  }
  if (node.name.text !== "testTimeout" || !ts.isPropertyAssignment(parent) || parent.name.getText() !== "config")
    return false;
  const call = parent.parent.parent;
  return (
    ts.isCallExpression(call) &&
    ts.isPropertyAccessExpression(call.expression) &&
    call.expression.name.text === "onInit"
  );
}

function literalTimeout(key: ts.Node): boolean {
  return ts.isStringLiteralLike(key) && isTimeout(key.text);
}

function writesTimeout(node: ts.BinaryExpression): boolean {
  const op = node.operatorToken.kind;
  if (
    op !== ts.SyntaxKind.EqualsToken &&
    op !== ts.SyntaxKind.QuestionQuestionEqualsToken &&
    op !== ts.SyntaxKind.BarBarEqualsToken &&
    op !== ts.SyntaxKind.AmpersandAmpersandEqualsToken
  )
    return false;
  const target = node.left;
  return ts.isPropertyAccessExpression(target)
    ? isTimeout(target.name.text)
    : ts.isElementAccessExpression(target) && literalTimeout(target.argumentExpression);
}

/** The timeout bounds (ms) above `limit`, including options whose maximum cannot be read. */
function slowTimeouts(text: string, limit = 120_000): number[] {
  const out: number[] = [];
  const options = new Set(Array.from(text.matchAll(/\b(?:timeout|testTimeout)\b/g), (m) => m.index));
  for (const m of text.matchAll(NUM)) {
    options.delete(m.index);
    const v = product(m[1]!);
    if (v > limit) out.push(v);
  }
  // Parse only files with a name the literal scan did not settle. Ignore reads, comments and types.
  if (options.size) {
    const file = ts.createSourceFile("test.ts", text, ts.ScriptTarget.Latest, true);
    function visit(node: ts.Node) {
      let value: ts.Expression | undefined;
      if (ts.isPropertyAssignment(node)) {
        const key = node.name;
        const timeout =
          (ts.isIdentifier(key) && isTimeout(key.text) && options.has(key.getStart())) ||
          literalTimeout(ts.isComputedPropertyName(key) ? key.expression : key);
        if (timeout && !destructuringTarget(node.parent)) value = node.initializer;
      } else if (ts.isShorthandPropertyAssignment(node) && isTimeout(node.name.text)) {
        if (!destructuringTarget(node.parent) && !reporterData(node)) value = node.name;
      } else if (ts.isBinaryExpression(node) && writesTimeout(node)) {
        value = node.right;
      }
      if (value) {
        const cap = optionLimit(value);
        if (cap > limit) out.push(cap);
      }
      ts.forEachChild(node, visit);
    }
    visit(file);
  }
  return out;
}

const read = (f: string) => readFileSync(join(ROOT, f), "utf8");

describe("counts, not clocks", () => {
  it("the detector sees a clock bound and a captured stamp (red on a violation)", () => {
    expect(clockAssertions("expect(Date.now() - t0).toBeLessThan(2000);")).toEqual([1]);
    expect(
      clockAssertions("const t0 = performance.now();\nwork();\nexpect(performance.now() - t0).toBeLessThan(5);"),
    ).toEqual([3]);
    expect(clockAssertions("const t = Date.now();\nwork();\nconst dt = 3;\nexpect(t).toBe(1);")).toEqual([4]);
    expect(clockAssertions("expect(\n  performance.now() - t0,\n).toBeLessThan(5);")).toEqual([1]);
    expect(clockAssertions("let t0;\nt0 = Date.now();\nwork();\nexpect(t0).toBe(1);")).toEqual([4]);
    expect(clockAssertions("// expect(Date.now())\nconst end = Date.now() + 5;\nwhile (Date.now() < end) {}")).toEqual(
      [],
    );
  });

  it("reserves the RM-D308 exception for the three named round trips", () => {
    const source = read("test/fuzz.test.ts");
    expect(slowTimeouts(source)).toEqual([300_000, 300_000, 300_000]);
    const approved: string[] = [];
    function visit(node: ts.Node) {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "it") {
        const [name, , limit] = node.arguments;
        if (name && ts.isStringLiteral(name) && limit && ts.isNumericLiteral(limit) && Number(limit.text) === 300_000) {
          approved.push(name.text);
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(ts.createSourceFile("fuzz.test.ts", source, ts.ScriptTarget.Latest));
    expect(approved).toEqual([
      "is idempotent — a second call changes nothing",
      "is a fixpoint — finish(finish(s)) === finish(s), with and without reissue",
      "is never worse — no error, no new diagnostic code, no authored byte lost",
    ]);
  });

  it("keeps both reroll oracle properties within the ordinary allowance", () => {
    expect(slowTimeouts(read("test/reroll-findrun-oracle.test.ts"))).toEqual([]);
  });

  it("the timeout scan sees a long timeout", () => {
    expect(slowTimeouts("it('x', () => {}, 300_000);")).toEqual([300_000]);
    expect(slowTimeouts("it('x', { timeout: 60_000 }, () => {});")).toEqual([]);
    expect(slowTimeouts("it('x', { timeout: 3 * 60_000 }, () => {});")).toEqual([180_000]);
  });

  it("reads a scaled option's cap and flags a missing or excessive cap even at a small scale", () => {
    const scaled = (value: string) => `const options = { timeout: ${value} }; it('x', options, () => {});`;
    const safe = scaled("Math.min(120_000, Math.round(msPerRun * numRuns))");
    expect(slowTimeouts(safe)).toEqual([]);
    expect(slowTimeouts(safe, 119_999)).toEqual([120_000]);
    expect(slowTimeouts(scaled("Math.min(120_001, msPerRun * numRuns)"))).toEqual([120_001]);
    expect(slowTimeouts(scaled("Math.min(120_000, ms) * 2"))).toEqual([Infinity]);
    expect(slowTimeouts(scaled("xml.timeout"))).toEqual([Infinity]);
  });

  it("treats a shorthand timeout as opaque, but ignores destructuring and reporter measurements", () => {
    expect(slowTimeouts("const timeout = getLimit(); it('x', { retry: 1, timeout }, run);")).toEqual([Infinity]);
    expect(slowTimeouts("vi.setConfig({ testTimeout });")).toEqual([Infinity]);
    expect(slowTimeouts("const opts = () => ({ timeout });")).toEqual([Infinity]);
    expect(slowTimeouts("const { timeout } = task;")).toEqual([]);
    expect(slowTimeouts("({ timeout } = task);")).toEqual([]);
    expect(slowTimeouts("const task = (timeout) => ({ type: 'test', timeout, result: { duration } });")).toEqual([]);
    expect(slowTimeouts("reporter.onInit({ config: { root, testTimeout } });")).toEqual([]);
  });

  it("distinguishes destructuring targets from options created by defaults and iterables", () => {
    expect(slowTimeouts("({ opts: { timeout } } = task);")).toEqual([]);
    expect(slowTimeouts("for ({ timeout } of tasks) {}")).toEqual([]);
    expect(slowTimeouts("for ({ timeout } in tasks) {}")).toEqual([]);
    expect(slowTimeouts("for ({ opts: [{ timeout: ms, testTimeout }] } of tasks) {}")).toEqual([]);
    expect(slowTimeouts("({ opts = { timeout } } = task);")).toEqual([Infinity]);
    expect(slowTimeouts("for (const task of [{ timeout }]) {}")).toEqual([Infinity]);
  });

  it("reads quoted timeout keys and checks the whole value, including the boundary", () => {
    expect(slowTimeouts('it("x", { "timeout": 120_001 }, run);')).toEqual([120_001]);
    expect(slowTimeouts("const opts = { 'timeout': 2 * 60_000 };")).toEqual([]);
    expect(slowTimeouts('vi.setConfig({ "testTimeout": ms });')).toEqual([Infinity]);
    expect(slowTimeouts('type Opts = { "timeout": number }; // { "timeout": ms }')).toEqual([]);
  });

  it("checks logical assignments and literal bracket keys without guessing dynamic keys", () => {
    expect(slowTimeouts("options.timeout ??= 300_000;")).toEqual([300_000]);
    expect(slowTimeouts('options["timeout"] = 300_000;')).toEqual([300_000]);
    expect(slowTimeouts('const opts = { ["timeout"]: 300_000 };')).toEqual([300_000]);
    expect(slowTimeouts('options["testTimeout"] ||= Math.min(120_001, ms);')).toEqual([120_001]);
    expect(slowTimeouts('options["testTimeout"] ||= Math.min(120_000, ms);')).toEqual([]);
    expect(slowTimeouts("options.timeout &&= ms;")).toEqual([Infinity]);
    expect(slowTimeouts('const ms = options["timeout"] ?? 300_000;')).toEqual([]);
    expect(slowTimeouts("const opts = { [timeout]: 300_000 }; opts[timeout] = 300_000;")).toEqual([]);
  });

  it("checks writes to a timeout property without counting a read or comparison", () => {
    expect(slowTimeouts("options.timeout = 3 * 60_000;")).toEqual([180_000]);
    expect(slowTimeouts("options.timeout = Math.min(120_000, ms);")).toEqual([]);
    expect(slowTimeouts("options.timeout = Math.min(120_000, ms) * 2;")).toEqual([Infinity]);
    expect(slowTimeouts("options.testTimeout = ms;")).toEqual([Infinity]);
    expect(slowTimeouts("const same = options.timeout === 300_000;")).toEqual([]);
    expect(slowTimeouts("const opts = { timeout: 120_001 }; opts.timeout = 120_002;")).toEqual([120_001, 120_002]);
  });

  it("no test asserts on a wall clock outside the allow-list", () => {
    const found = FILES.filter((f) => !(f in CLOCK_ALLOWED)).flatMap((f) =>
      clockAssertions(read(f)).map((line) => `${f}:${line}`),
    );
    expect(
      found,
      "a clock bound is a latent flake: assert on the work count (steps, probes, drawing units). If it truly cannot be a count, add the file to CLOCK_ALLOWED with the reason.",
    ).toEqual([]);
  }, 30_000);

  it("every allow-list row still names a file that reads a clock inside an assertion", () => {
    const stale = Object.keys(CLOCK_ALLOWED).filter((f) => !FILES.includes(f) || clockAssertions(read(f)).length === 0);
    expect(stale, "remove the row: the file no longer asserts on a clock (or no longer exists)").toEqual([]);
  });

  it("every per-test timeout above 120 s is allow-listed, and every row is still needed", () => {
    const slow = FILES.filter((f) => slowTimeouts(read(f)).length > 0);
    expect(
      slow.filter((f) => !(f in SLOW_ALLOWED)),
      "a test that needs more than 120 s is a finding: make it faster, or add the file to SLOW_ALLOWED with the reason",
    ).toEqual([]);
    expect(
      Object.keys(SLOW_ALLOWED).filter((f) => !slow.includes(f)),
      "remove the row: the file has no timeout above 120 s any more",
    ).toEqual([]);
  });
});
