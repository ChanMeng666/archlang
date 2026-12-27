/**
 * Generate `packages/mcp-worker/http-contract.openapi.json`: the hosted Worker's HTTP routes as an
 * OpenAPI 3.1 document, for a client author who sends HTTP to `mcp.archlang.uk` without an MCP
 * client (card AF49, ruling RM-D304). Run with `npm run gen:mcp-http-contract`; the docs site
 * serves the file at `/mcp-http.openapi.json` (`docs-site/sync-docs.mjs`, `ROOT_COPIES`).
 *
 * Nothing in it is retyped. The routes are read from `route()` in `src/app.ts` as written, its
 * `if` branches in order: a branch's `url.pathname` comparison is a path, a path parser
 * (`parseSvgPath`) gives its templates from its own patterns and names their parameters by calling
 * it, and the handler a branch calls is walked, with every function of the file it reaches, for
 * each reply it returns: the status, the headers it sets (a header that depends on a path
 * parameter, per path; a header set from a documented constant, described by its doc comment), the
 * body's shape, and the method or path parameter its `if` guards on. An
 * inline branch that can end without returning falls through, and the reply it falls through to
 * is stated with the condition that sends it. The methods are what each handler's 405 sets in
 * `allow` (or what an inline branch tests), the request parameters what `checkRequest` reads and
 * checks (a text body held to the cap of the field it fills; a query parameter read only in the
 * `else` of the JSON content-type test is described as ignored for a JSON body), the caps the
 * `src/limits.ts` constants the route's code reads and the numbers of `app.ts`'s own that a guard
 * returning a refusal tests the request against (`MAX_ARGUMENT_DEPTH`), each described by its own
 * doc comment, the rate limits the Workers bindings the route charges, with the numbers
 * `wrangler.jsonc` declares for them, and the codes, messages and diagnostic keys are what the
 * core's own functions return. Where `/mcp` hands a request to the MCP SDK's transport, what the
 * transport sends is read from the SDK module the Worker imports: the passthrough statuses stated
 * are the transport's Accept and Content-Type checks (its `Accept` requirement, its 406 and 415,
 * with their JSON-RPC bodies); every other refusal it can reach (an unsupported protocol version
 * among them) is stated by its status: one the Worker does not send (404) as a passthrough response,
 * its code and message stated when all its refusals with that status agree, while a status the
 * Worker states that the transport also sends (400) and its answer to the messages (200) each get an
 * open passthrough alternative under the content type the transport sends it with (read from its
 * `Content-Type`; `anyOf` where the Worker's own replies share that type, since its bodies fit the
 * open alternative too). A reply, a `return` or a body this walk cannot read stops the
 * generator with its line, rather than leaving it out; the one value stated as any JSON is one the
 * code itself types `unknown` (`UNTYPED`).
 *
 * The route table in the doc comment that opens `app.ts` supplies one thing: each route's summary,
 * its first clause only (the rest of a line restates facts the contract derives from the code, such
 * as a cache lifetime or a 404). It is cross-checked both ways against `route()`: a path either
 * lists that the other does not, or a method the route does not answer, stops the generator.
 *
 * Why OpenAPI and not a smaller JSON of our own (the card's comparison): the reader is a client
 * author, and OpenAPI is what their tools read (client generators, request builders, mock
 * servers), so they need neither our format nor an SDK; it states methods, parameters, statuses,
 * headers and body schemas natively, and its schemas are JSON Schema 2020-12, the dialect of
 * `plan.schema.json`. What it has no field for (a rate binding, a byte cap, the status of an
 * unlisted method or path) sits in `x-archlang-*` extensions, which OpenAPI provides for exactly
 * that. It is the larger file (tens of KB as written, where a format of our own drafted for the
 * comparison and not kept, with routes, methods, statuses, caps and rates only, was a few KB), but
 * it is a static file on the docs site, not part of the metered Worker's bundle, so size did not
 * decide it.
 *
 * `packages/mcp-worker/test/http-contract.test.ts` regenerates it in memory and compares it with
 * the committed file, and drives the Worker with requests built from it; `check:drift` runs it too.
 * Runs from source under tsx with `packages/mcp/scripts/tsconfig.gen.json`, so it needs no build.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as core from "@chanmeng666/archlang";
import ts from "typescript";
import { parseDxfPath, parseSvgPath } from "../src/app.js";
import { hostedDiagnostic } from "../src/hosted-fixes.js";
import * as limitsModule from "../src/limits.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..", "..");
/** The committed artifact, repo-relative. */
export const CONTRACT_PATH = "packages/mcp-worker/http-contract.openapi.json";
/** Where the docs site serves it (its `ROOT_COPIES` row, which a test holds to this). */
export const CONTRACT_ROUTE = "/mcp-http.openapi.json";

const read = (rel: string): string => readFileSync(resolve(REPO, rel), "utf8").replace(/\r\n/g, "\n");

/** What the contract is derived from: the sources as text, and the modules whose values it states. */
export interface ContractInputs {
  /** `packages/mcp-worker/src/app.ts`. */
  app: string;
  /** The entry wrapper that adds response headers when bundling the Worker. */
  build: string;
  /** `packages/mcp-worker/src/limits.ts`, read for each constant's doc comment. */
  limitsSource: string;
  /** The values of `src/limits.ts`'s exports. */
  limits: Readonly<Record<string, unknown>>;
  /** `packages/mcp-worker/wrangler.jsonc`. */
  wrangler: string;
  /** `packages/mcp/server.json`, whose remote names the host. */
  serverJson: string;
  /**
   * The source of each `@modelcontextprotocol/sdk` module `app.ts` imports, by its import specifier,
   * as the Worker's bundle resolves it (the `import` condition): read for the transport's own checks.
   */
  sdk: Readonly<Record<string, string>>;
}

/** The registry of id prefixes; the public contract may name none of its ids (`internalIdPattern`). */
export const IDS_PATH = "docs/agents/ids.md";

const SDK_PACKAGE = "@modelcontextprotocol/sdk";

/** The file an ESM import of `specifier` loads from `fromDir`: its package's `exports`, `import` condition. */
function resolveImport(specifier: string, fromDir: string): string {
  const pkgName = specifier
    .split("/")
    .slice(0, specifier.startsWith("@") ? 2 : 1)
    .join("/");
  // Any file of the package locates its root; the exports map then picks the ESM file.
  let dir = dirname(createRequire(join(fromDir, "package.json")).resolve(specifier));
  while (
    !existsSync(join(dir, "package.json")) ||
    JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).name !== pkgName
  ) {
    const up = dirname(dir);
    if (up === dir) throw new Error(`gen-http-contract: no package root for ${specifier}`);
    dir = up;
  }
  const exportsMap = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).exports as Record<string, unknown>;
  const sub = `.${specifier.slice(pkgName.length)}`;
  const pick = (target: unknown, star = ""): string | undefined => {
    const t = typeof target === "string" ? target : (target as Record<string, unknown> | undefined)?.import;
    // Node replaces every `*` of the target with the matched part.
    return typeof t === "string" ? t.split("*").join(star) : undefined;
  };
  let target = Object.hasOwn(exportsMap, sub) ? pick(exportsMap[sub]) : undefined;
  for (const key of Object.keys(exportsMap)) {
    if (target !== undefined) break;
    const star = key.indexOf("*");
    if (star < 0) continue;
    const [pre, post] = [key.slice(0, star), key.slice(star + 1)];
    if (sub.startsWith(pre) && sub.endsWith(post) && sub.length >= key.length - 1)
      target = pick(exportsMap[key], sub.slice(pre.length, sub.length - post.length));
  }
  if (target === undefined) throw new Error(`gen-http-contract: ${specifier} has no import export`);
  return join(dir, target);
}

/** The inputs as the repository holds them. */
export function readInputs(): ContractInputs {
  const app = read("packages/mcp-worker/src/app.ts");
  const sdk: Record<string, string> = {};
  for (const st of ts.createSourceFile("app.ts", app, ts.ScriptTarget.Latest).statements) {
    if (!ts.isImportDeclaration(st)) continue;
    const spec = (st.moduleSpecifier as ts.StringLiteral).text;
    if (spec.startsWith(`${SDK_PACKAGE}/`))
      sdk[spec] = readFileSync(resolveImport(spec, resolve(REPO, "packages/mcp-worker")), "utf8").replace(
        /\r\n/g,
        "\n",
      );
  }
  return {
    app,
    build: read("packages/mcp-worker/scripts/build.mjs"),
    limitsSource: read("packages/mcp-worker/src/limits.ts"),
    limits: limitsModule as Record<string, unknown>,
    wrangler: read("packages/mcp-worker/wrangler.jsonc"),
    serverJson: read("packages/mcp/server.json"),
    sdk,
  };
}

// ---------------------------------------------------------------------------
// reading the source
// ---------------------------------------------------------------------------

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
type Schema = { [k: string]: Json };

/** The core's refusals, raised once each to read the code they carry (the code is the core's). */
const RAISE: Readonly<Record<string, () => core.Diagnostic | undefined>> = {
  inputTooLarge: () => core.inputTooLarge(2, 1),
  rateLimited: () => core.rateLimited("/", 1, 1),
};

/** The core and hosted functions whose result is one diagnostic as JSON, with the index of the diagnostic argument. */
const DIAGNOSTIC_JSON: Readonly<Record<string, number>> = { diagnosticToJson: 1, hostedDiagnostic: 0 };

/** Parameters of a function of this file bound to the arguments of the call being read. */
type Bind = Map<string, ts.Expression>;

/** `e`, or what a bound parameter stands for. */
const sub = (e: ts.Expression, bind: Bind): ts.Expression =>
  ts.isIdentifier(e) && bind.has(e.text) ? bind.get(e.text)! : e;

const DIAGNOSTIC_REF = "#/components/schemas/Diagnostic";
const LINT_REPORT_REF = "#/components/schemas/LintReport";

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");

/**
 * An id of this repository's plans and backlog (`CR10`, `RM1.6b`, `RM-D304`, `HX.3`, `PS-F1`): the
 * contract is public, and a reader outside the repository cannot follow one, so none may appear in
 * it. Read from the registry `docs/agents/ids.md`: its Shapes table gives each form's separator (the
 * text between `PFX` and `<n>`, and any `also` shape) and the section that lists the form's prefixes.
 */
export function internalIdPattern(idsMd: string): RegExp {
  const lines = idsMd.replace(/\r\n/g, "\n").split("\n");
  const cells = (line: string) =>
    line
      .split("|")
      .slice(1, -1)
      .map((c) => c.trim());
  /** The rows of the table under `## <heading>`. */
  const table = (heading: string): string[][] => {
    const at = lines.indexOf(`## ${heading}`);
    if (at < 0) throw new Error(`gen-http-contract: ${IDS_PATH} has no section ${heading}`);
    const rows: string[][] = [];
    for (let i = at + 1; i < lines.length && !lines[i]!.startsWith("## "); i++)
      if (lines[i]!.startsWith("|") && !/^\|[-| ]+\|$/.test(lines[i]!)) rows.push(cells(lines[i]!));
    return rows.slice(1); // the header row
  };
  const alternatives: string[] = [];
  for (const [, shape, , section] of table("Shapes")) {
    const sep = /`PFX([^<`]*)<n>/.exec(shape ?? "");
    if (!sep || !section) throw new Error(`gen-http-contract: a Shapes row of ${IDS_PATH} this generator cannot read`);
    const prefixes = table(section).map(([first]) => /^`([A-Z][A-Za-z]*)`$/.exec(first ?? "")?.[1]);
    if (prefixes.length === 0 || prefixes.some((p) => p === undefined))
      throw new Error(`gen-http-contract: the ${section} table of ${IDS_PATH} has a row this generator cannot read`);
    alternatives.push(`(?:${prefixes.join("|")})${escapeRegExp(sep[1]!)}\\d`);
    for (const also of shape!.matchAll(/also (?:a bare )?`([A-Z]+)([^<`]*)<n>/g))
      alternatives.push(`${also[1]}${escapeRegExp(also[2]!)}\\d`);
  }
  // The rest of the id after its first digit, so a refusal names the whole id (`CR10`, `RM1.6b`).
  return new RegExp(`\\b(?:${alternatives.join("|")})\\w*(?:\\.\\w+)*`);
}

/**
 * A comment's prose as the public contract states it: a parenthetical or trailing clause that cites
 * a card, a ruling or an ADR is dropped (`(card CR10)`, `, card RM1.6b`, `(ADR 0026)`).
 */
export function publicText(text: string): string {
  return text
    .replace(/\s*\((?:cards?|rulings?|ADR)\b[^()]*\)/g, "")
    .replace(/[,;]\s*(?:cards?|rulings?)\s+[A-Z][\w.-]*/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** The standard reason phrase (RFC 9110), the description of a reply that states nothing itself. */
const REASON: Readonly<Record<number, string>> = {
  200: "OK",
  202: "Accepted",
  204: "No Content",
  302: "Found",
  304: "Not Modified",
  400: "Bad Request",
  404: "Not Found",
  405: "Method Not Allowed",
  413: "Content Too Large",
  422: "Unprocessable Content",
  429: "Too Many Requests",
  500: "Internal Server Error",
};

/**
 * A header's value: stated (a string), not stated by the source (`null`), or one that depends on
 * whether a path parameter is present (`pinned === undefined ? FRESH : IMMUTABLE`), `false` where
 * the header is not sent.
 */
type HeaderValue = string | null | { param: string; ifSet: string | null | false; ifUnset: string | null | false };
type Headers = Record<string, HeaderValue>;

/** The headers as they are on a path with `params`: each parameter-dependent value settled. */
function headersAt(h: Headers, params: readonly string[]): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const [k, v] of Object.entries(h)) {
    const at = v !== null && typeof v === "object" ? (params.includes(v.param) ? v.ifSet : v.ifUnset) : v;
    if (at !== false) out[k] = at;
  }
  return out;
}

/** One reply a route can send, read from the source. */
interface Reply {
  /** The status, or `passthrough`: the MCP transport's own reply, sent on. */
  status: number | "passthrough";
  /** The method an `if` before it tests (`req.method === "OPTIONS"`), if any. */
  only?: string;
  /** Sent when the method is not one the route answers: its 405. */
  otherMethods?: boolean;
  /** The path parameters an `if` before it requires (`pinned !== undefined`). */
  needs: string[];
  contentType?: string;
  schema?: Schema;
  description?: string;
  headers: Headers;
  /** The diagnostic codes the body carries, when it is a refusal of the core's. */
  codes?: string[];
  /** The Worker variables (`env.X`) whose being unset or empty sends this reply: a fall-through. */
  unset?: string[];
  /**
   * For a `passthrough`: the class of the transport object, the method called on it, and the keys
   * of the options object the call passes (`{ parsedBody }`).
   */
  via?: { cls: string; method: string; optionKeys: string[] };
}

class Source {
  readonly sf: ts.SourceFile;
  readonly fns = new Map<string, ts.FunctionLikeDeclaration>();
  readonly exported = new Set<string>();
  /** Local name → the module it is imported from. */
  readonly imports = new Map<string, string>();

  constructor(
    readonly file: string,
    text: string,
  ) {
    this.sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    for (const st of this.sf.statements) {
      const isExported = ts.getModifiers(st as ts.HasModifiers)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
      if (ts.isFunctionDeclaration(st) && st.name) {
        this.fns.set(st.name.text, st);
        if (isExported) this.exported.add(st.name.text);
      } else if (ts.isVariableStatement(st)) {
        for (const d of st.declarationList.declarations) {
          if (!ts.isIdentifier(d.name) || !d.initializer) continue;
          const init = strip(d.initializer);
          if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) this.fns.set(d.name.text, init);
          if (isExported) this.exported.add(d.name.text);
        }
      } else if (ts.isImportDeclaration(st) && st.importClause?.namedBindings) {
        const from = (st.moduleSpecifier as ts.StringLiteral).text;
        const nb = st.importClause.namedBindings;
        if (ts.isNamedImports(nb)) for (const el of nb.elements) this.imports.set(el.name.text, from);
      }
    }
  }

  at(node: ts.Node): string {
    return `${this.file}:${this.sf.getLineAndCharacterOfPosition(node.getStart(this.sf)).line + 1}`;
  }

  fail(node: ts.Node, what: string): never {
    throw new Error(`gen-http-contract: ${what} at ${this.at(node)}`);
  }

  fn(name: string, node: ts.Node): ts.FunctionLikeDeclaration {
    const f = this.fns.get(name);
    if (!f) this.fail(node, `no function ${name} in this file`);
    return f;
  }

  /** The text of a doc comment directly above `node`, its first paragraph, `{@link X}` as `X`. */
  doc(node: ts.Node): string | undefined {
    const ranges = ts.getLeadingCommentRanges(this.sf.text, node.getFullStart()) ?? [];
    const last = ranges.filter((r) => this.sf.text.startsWith("/**", r.pos)).at(-1);
    if (!last) return undefined;
    const lines = this.sf.text
      .slice(last.pos + 3, last.end - 2)
      .split("\n")
      .map((l) => l.replace(/^\s*\* ?/, "").trimEnd());
    const para: string[] = [];
    for (const l of lines) {
      if (l.trim() === "") {
        if (para.length > 0) break;
        continue;
      }
      para.push(l.trim());
    }
    return publicText(para.join(" ").replace(/\{@link\s+([^}\s]+)\s*\}/g, "$1"));
  }
}

/** The expression under parentheses, `await`, `!`, `as` and `satisfies`. */
function strip(e: ts.Expression): ts.Expression {
  for (;;) {
    if (
      ts.isParenthesizedExpression(e) ||
      ts.isAwaitExpression(e) ||
      ts.isNonNullExpression(e) ||
      ts.isAsExpression(e) ||
      ts.isSatisfiesExpression(e)
    )
      e = e.expression;
    else return e;
  }
}

const calleeName = (e: ts.CallExpression | ts.NewExpression): string | undefined => {
  const c = strip(e.expression);
  return ts.isIdentifier(c) ? c.text : undefined;
};

/** Every node under `root` (itself included), not entering nested functions unless `deep`. */
function walk(root: ts.Node, visit: (n: ts.Node) => void, deep = false): void {
  const go = (n: ts.Node): void => {
    visit(n);
    n.forEachChild((c) => {
      if (!deep && ts.isFunctionLike(c)) return;
      go(c);
    });
  };
  go(root);
}

/** Whether a binding name (a parameter or a declaration) binds `name`. */
function binds(n: ts.BindingName, name: string): boolean {
  if (ts.isIdentifier(n)) return n.text === name;
  return n.elements.some((el) => !ts.isOmittedExpression(el) && binds(el.name, name));
}

/**
 * What `id` names, by scope: the initializer of the `const`/`let` that declares it in the nearest
 * enclosing block (or the file), or `undefined` when a parameter, a destructuring or a declaration
 * without an initializer binds it (the source does not state its value).
 */
function declOf(id: ts.Identifier): ts.Expression | undefined {
  const name = id.text;
  for (let p: ts.Node | undefined = id.parent; p; p = p.parent) {
    if (ts.isFunctionLike(p) && p.parameters.some((par) => binds(par.name, name))) return undefined;
    const stmts = ts.isBlock(p) || ts.isSourceFile(p) ? p.statements : undefined;
    if (!stmts) continue;
    for (const st of stmts) {
      if (!ts.isVariableStatement(st)) continue;
      for (const d of st.declarationList.declarations) {
        if (ts.isIdentifier(d.name) && d.name.text === name) return d.initializer;
        if (!ts.isIdentifier(d.name) && binds(d.name, name)) return undefined;
      }
    }
  }
  return undefined;
}

/** `p === undefined` or `p !== undefined`, `p` a path parameter: which, and whether `true` means present. */
function paramTest(
  cond: ts.Expression,
  params: readonly string[],
): { param: string; setWhenTrue: boolean } | undefined {
  const c = strip(cond);
  if (!ts.isBinaryExpression(c)) return undefined;
  const [l, r] = [strip(c.left), strip(c.right)];
  if (!ts.isIdentifier(l) || !params.includes(l.text) || !ts.isIdentifier(r) || r.text !== "undefined")
    return undefined;
  if (c.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken) return { param: l.text, setWhenTrue: false };
  if (c.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken) return { param: l.text, setWhenTrue: true };
  return undefined;
}

/**
 * The one value the contract states as any JSON (`{}`): one the code itself types `unknown`, read
 * through an assertion such as `(m as { id?: unknown })?.id` — the request's own JSON-RPC id, sent
 * back as it came.
 */
const UNTYPED: Schema = {};

/** The schema of a body sent with a content type other than JSON: text. */
const TEXT: Schema = { type: "string" };

/** Whether `e` reads `k` through an `as { k?: unknown }` assertion. */
function typedUnknown(e: ts.Expression): boolean {
  if (!ts.isPropertyAccessExpression(e)) return false;
  let x: ts.Expression = e.expression;
  while (ts.isParenthesizedExpression(x)) x = x.expression;
  if (!ts.isAsExpression(x) || !ts.isTypeLiteralNode(x.type)) return false;
  const member = x.type.members.find(
    (m): m is ts.PropertySignature => ts.isPropertySignature(m) && m.name.getText() === e.name.text,
  );
  return member?.type?.kind === ts.SyntaxKind.UnknownKeyword;
}

/** The schemas, each once: one, or `oneOf`. */
function oneOf(schemas: Schema[]): Schema {
  const seen = new Map<string, Schema>();
  for (const s of schemas) {
    for (const x of s.oneOf && Object.keys(s).length === 1 ? (s.oneOf as Schema[]) : [s])
      seen.set(JSON.stringify(x), x);
  }
  const list = [...seen.values()];
  return list.length === 1 ? list[0]! : { oneOf: list };
}

class Reader {
  /**
   * Each response header set from a constant of `app.ts` that has a doc comment: that comment, the
   * header's description (`x-archlang-check-scope`, from `CHECK_SCOPE`).
   */
  readonly headerDocs = new Map<string, string>();

  constructor(
    readonly src: Source,
    readonly limits: Readonly<Record<string, unknown>>,
  ) {}

  /** What an identifier names: a limits or core import's value, else its declaration's initializer. */
  private named(id: ts.Identifier): { value: unknown } | { expr: ts.Expression } | undefined {
    const from = this.src.imports.get(id.text);
    if (from === "./limits.js") return { value: this.limits[id.text] };
    if (from === "@chanmeng666/archlang") return { value: (core as Record<string, unknown>)[id.text] };
    const init = declOf(id);
    return init ? { expr: init } : undefined;
  }

  /** A value the source states outright: a literal, a limits or core constant, `String(x)`, `a + b`. */
  value(e: ts.Expression): unknown {
    e = strip(e);
    if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return e.text;
    if (ts.isNumericLiteral(e)) return Number(e.text);
    if (e.kind === ts.SyntaxKind.TrueKeyword) return true;
    if (e.kind === ts.SyntaxKind.FalseKeyword) return false;
    if (e.kind === ts.SyntaxKind.NullKeyword) return null;
    if (ts.isPrefixUnaryExpression(e) && e.operator === ts.SyntaxKind.MinusToken) {
      const v = this.value(e.operand);
      return typeof v === "number" ? -v : undefined;
    }
    if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const a = this.value(e.left);
      const b = this.value(e.right);
      return typeof a === "number" && typeof b === "number" ? a + b : undefined;
    }
    if (ts.isCallExpression(e) && calleeName(e) === "String" && e.arguments.length === 1) {
      const v = this.value(e.arguments[0]!);
      return v === undefined ? undefined : String(v);
    }
    if (ts.isIdentifier(e)) {
      const n = this.named(e);
      if (!n) return undefined;
      return "value" in n ? n.value : this.value(n.expr);
    }
    return undefined;
  }

  /** A string or template's text, each `${…}` as `…`. */
  text(e: ts.Expression): string | undefined {
    e = strip(e);
    if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return e.text;
    if (ts.isTemplateExpression(e)) return e.head.text + e.templateSpans.map((s) => `…${s.literal.text}`).join("");
    return undefined;
  }

  /**
   * The diagnostic a core refusal call makes: its code, and its message. The message is the call's
   * own when the source states every argument; when only the measured size is the request's, it is
   * the message for a size past the stated cap; otherwise the catalogue's.
   */
  refusal(e: ts.Expression, bind: Bind = new Map()): { code: string; message: string } | undefined {
    e = sub(strip(e), bind);
    if (ts.isConditionalExpression(e)) return this.refusal(e.whenTrue, bind) ?? this.refusal(e.whenFalse, bind);
    if (ts.isIdentifier(e)) {
      const init = declOf(e);
      return init ? this.refusal(init) : undefined;
    }
    // `found[i]`: an item of a list of refusals.
    if (ts.isElementAccessExpression(e)) return this.refusal(e.expression, bind);
    // `{ ...inputTooLarge(…)!, message: … }`: the refusal it spreads, its message reworded.
    if (ts.isObjectLiteralExpression(e)) {
      const spread = e.properties.find(ts.isSpreadAssignment);
      const r = spread ? this.refusal(spread.expression, bind) : undefined;
      if (!r) return undefined;
      const own = e.properties.find(
        (p): p is ts.PropertyAssignment =>
          ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === "message",
      );
      const text = own ? this.text(own.initializer) : undefined;
      return { code: r.code, message: text ?? r.message };
    }
    if (!ts.isCallExpression(e)) return undefined;
    const name = calleeName(e);
    // `messages.map(oversizeArgument)`: each item is what that function of this file returns.
    const callee = strip(e.expression);
    if (ts.isPropertyAccessExpression(callee) && callee.name.text === "map" && e.arguments.length === 1) {
      const f = strip(e.arguments[0]!);
      const local = ts.isIdentifier(f) ? this.src.fns.get(f.text) : undefined;
      if (!local?.body) return undefined;
      const found: Array<{ code: string; message: string }> = [];
      let other = false;
      walk(local.body, (n) => {
        if (!ts.isReturnStatement(n) || !n.expression) return;
        const x = strip(n.expression);
        if (ts.isIdentifier(x) && x.text === "undefined") return; // no refusal for this item
        const r = this.refusal(x);
        if (r) found.push(r);
        else other = true;
      });
      if (found.length === 0) return undefined;
      if (other) this.src.fail(local, "a list of refusals with an item this generator cannot read");
      const codes = new Set(found.map((r) => r.code));
      if (codes.size > 1) this.src.fail(local, `a list of refusals with more than one code (${[...codes].join(", ")})`);
      const messages = new Set(found.map((r) => r.message));
      const code = found[0]!.code;
      return { code, message: messages.size === 1 ? found[0]!.message : core.ERROR_CATALOG[code]!.message };
    }
    if (name === undefined || this.src.imports.get(name) !== "@chanmeng666/archlang" || !Object.hasOwn(RAISE, name))
      return undefined;
    const code = RAISE[name]!()?.code;
    if (!code) this.src.fail(e, `${name} raised no code`);
    const args = e.arguments.map((a) => this.value(a));
    const fn = (core as Record<string, unknown>)[name] as (...a: unknown[]) => core.Diagnostic | undefined;
    let message: string | undefined;
    if (args.every((a) => a !== undefined)) message = fn(...args)?.message;
    else if (
      name === "inputTooLarge" &&
      typeof args[1] === "number" &&
      (e.arguments.length < 3 || typeof args[2] === "string")
    )
      message = core.inputTooLarge(args[1] + 1, args[1], (args[2] as string | undefined) ?? "source", false)?.message;
    return { code, message: message ?? core.ERROR_CATALOG[code]!.message };
  }

  /**
   * The JSON Schema of a JSON reply body as the source writes it. A body, or a part of one, that
   * this cannot read stops the generator; the one value stated as any JSON is `UNTYPED`.
   */
  schema(expr: ts.Expression, bind: Bind = new Map()): Schema {
    const e = sub(strip(expr), bind);
    if (ts.isTemplateExpression(e)) return { type: "string" };
    if (ts.isConditionalExpression(e)) return oneOf([this.schema(e.whenTrue, bind), this.schema(e.whenFalse, bind)]);
    if (ts.isObjectLiteralExpression(e)) {
      const properties: Record<string, Json> = {};
      for (const p of e.properties) {
        if (ts.isPropertyAssignment(p) && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)))
          properties[p.name.text] = this.schema(p.initializer, bind);
        else if (ts.isShorthandPropertyAssignment(p)) properties[p.name.text] = this.schema(p.name, bind);
        else this.src.fail(p, "a reply body property this generator cannot read");
      }
      return { type: "object", properties, required: Object.keys(properties) };
    }
    if (ts.isArrayLiteralExpression(e)) {
      if (e.elements.length === 0) return { type: "array", maxItems: 0 };
      return { type: "array", items: oneOf(e.elements.map((x) => this.schema(x, bind))) };
    }
    if (ts.isPropertyAccessExpression(e) && e.name.text === "message" && this.refusal(e.expression, bind))
      return { type: "string" };
    if (typedUnknown(e)) return UNTYPED;
    // `replies[0]`: an item of the list.
    if (ts.isElementAccessExpression(e)) {
      const list = this.schema(e.expression, bind);
      if (list.type !== "array" || list.items === undefined)
        this.src.fail(e, "an item of a list this generator cannot read");
      return list.items as Schema;
    }
    if (ts.isCallExpression(e)) {
      const name = calleeName(e);
      const callee = strip(e.expression);
      // `JSON.stringify(x, …)`: a string holding x as JSON.
      if (
        ts.isPropertyAccessExpression(callee) &&
        ts.isIdentifier(callee.expression) &&
        callee.expression.text === "JSON" &&
        callee.name.text === "stringify" &&
        e.arguments[0]
      )
        return {
          type: "string",
          contentMediaType: "application/json",
          contentSchema: this.schema(e.arguments[0], bind),
        };
      // `list.map((d) => …)`: an array of what the callback returns.
      if (ts.isPropertyAccessExpression(callee) && callee.name.text === "map" && e.arguments.length === 1) {
        const cb = strip(e.arguments[0]!);
        if (ts.isArrowFunction(cb) && !ts.isBlock(cb.body)) return { type: "array", items: this.schema(cb.body, bind) };
        if (ts.isArrowFunction(cb) && ts.isBlock(cb.body)) {
          const items: Schema[] = [];
          // `.map(…).filter((r) => r !== undefined)`: what drops the callback's `undefined` items.
          const after = e.parent;
          const filtered =
            ts.isPropertyAccessExpression(after) &&
            after.name.text === "filter" &&
            ts.isCallExpression(after.parent) &&
            (() => {
              const f = after.parent.arguments[0] && strip(after.parent.arguments[0]);
              if (!f || !ts.isArrowFunction(f) || ts.isBlock(f.body) || f.parameters.length !== 1) return false;
              const p = f.parameters[0]!.name;
              const b = strip(f.body);
              return (
                ts.isIdentifier(p) &&
                ts.isBinaryExpression(b) &&
                b.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken &&
                ts.isIdentifier(strip(b.left)) &&
                (strip(b.left) as ts.Identifier).text === p.text &&
                ts.isIdentifier(strip(b.right)) &&
                (strip(b.right) as ts.Identifier).text === "undefined"
              );
            })();
          walk(cb.body, (n) => {
            if (!ts.isReturnStatement(n)) return;
            if (!n.expression) this.src.fail(n, "a list item this generator cannot read");
            const x = strip(n.expression);
            if (ts.isIdentifier(x) && x.text === "undefined") {
              if (!filtered) this.src.fail(n, "a list item left undefined with no filter after the map that drops it");
              return; // dropped by the `filter` after it
            }
            items.push(this.schema(x, bind));
          });
          if (items.length === 0) this.src.fail(cb, "a list callback that returns nothing");
          return { type: "array", items: oneOf(items) };
        }
        this.src.fail(e, "a list callback this generator cannot read");
      }
      // `list.filter((r) => r !== undefined)`: the list, its dropped items left out.
      if (ts.isPropertyAccessExpression(callee) && callee.name.text === "filter")
        return this.schema(callee.expression, bind);
      if (name === "lintReport") return { $ref: LINT_REPORT_REF };
      if (name !== undefined && Object.hasOwn(DIAGNOSTIC_JSON, name)) {
        const arg = e.arguments[DIAGNOSTIC_JSON[name]!];
        if (!arg) this.src.fail(e, `${name} without its diagnostic`);
        const inner = sub(strip(arg), bind);
        if (ts.isCallExpression(inner) && Object.hasOwn(DIAGNOSTIC_JSON, calleeName(inner) ?? ""))
          return this.schema(inner, bind);
        const r = this.refusal(inner, bind);
        return r ? { $ref: DIAGNOSTIC_REF, properties: { code: { const: r.code } } } : { $ref: DIAGNOSTIC_REF };
      }
      // A function of this file whose body is an expression: that expression, its parameters bound.
      const local = name !== undefined ? this.src.fns.get(name) : undefined;
      if (local && ts.isArrowFunction(local) && !ts.isBlock(local.body)) {
        const inner: Bind = new Map();
        local.parameters.forEach((p, i) => {
          if (ts.isIdentifier(p.name) && e.arguments[i]) inner.set(p.name.text, sub(e.arguments[i]!, bind));
        });
        return this.schema(local.body, inner);
      }
      this.src.fail(e, `a reply body from ${name ?? "a call"} this generator cannot read`);
    }
    // A stated string is a string (the reply's description quotes it); any other stated value is itself.
    const v = this.value(e);
    if (typeof v === "string") return { type: "string" };
    if (v !== undefined) return { const: v as Json };
    // A value the source declares: what it is declared as.
    if (ts.isIdentifier(e)) {
      const init = declOf(e);
      if (init) return this.schema(init);
    }
    this.src.fail(e, "a reply body this generator cannot read");
  }

  /**
   * The descriptions a reply body states: an `error` text, a JSON-RPC message, or a refusal's code
   * and message; one per form the body can take (a conditional, a list's items), in order.
   */
  describe(body: ts.Expression | undefined, bind: Bind = new Map()): { texts: string[]; codes: string[] } {
    const out = { texts: [] as string[], codes: [] as string[] };
    const add = (d: { text?: string; code?: string }) => {
      if (d.text !== undefined && !out.texts.includes(d.text)) out.texts.push(d.text);
      if (d.code !== undefined && !out.codes.includes(d.code)) out.codes.push(d.code);
    };
    const refused = (r: { code: string; message: string }) => ({ text: `${r.code}: ${r.message}`, code: r.code });
    // One form of the body: the first thing it states.
    const one = (x: ts.Expression): { text?: string; code?: string } => {
      const e = sub(strip(x), bind);
      if (ts.isObjectLiteralExpression(e)) {
        for (const p of e.properties) {
          if (!ts.isPropertyAssignment(p) || !ts.isIdentifier(p.name)) continue;
          const inner = strip(p.initializer);
          // A JSON-RPC result's text content (`result.content[].text`): what it holds.
          if (p.name.text === "result" || p.name.text === "content" || p.name.text === "text") {
            const found = forms(inner);
            if (found.length > 0) return found[0]!;
            continue;
          }
          if (p.name.text !== "error" && p.name.text !== "message") continue;
          const t = this.text(p.initializer);
          if (t !== undefined) return { text: t };
          if (ts.isObjectLiteralExpression(inner)) return one(inner);
          if (ts.isPropertyAccessExpression(inner)) {
            const r = this.refusal(inner.expression, bind);
            if (r) return refused(r);
          }
        }
        return {};
      }
      if (ts.isCallExpression(e) && e.arguments[0]) {
        const callee = strip(e.expression);
        // `JSON.stringify(x)`: what x states.
        if (ts.isPropertyAccessExpression(callee) && callee.name.text === "stringify")
          return forms(e.arguments[0])[0] ?? {};
        // A function of this file around one diagnostic (`envelope(d)`): that diagnostic.
        const local = this.src.fns.get(calleeName(e) ?? "");
        const r = local ? this.refusal(e.arguments[0], bind) : undefined;
        if (r) return refused(r);
      }
      return {};
    };
    // Every form the body can take.
    const forms = (x: ts.Expression): Array<{ text?: string; code?: string }> => {
      const e = sub(strip(x), bind);
      if (ts.isConditionalExpression(e)) return [...forms(e.whenTrue), ...forms(e.whenFalse)];
      if (ts.isElementAccessExpression(e)) return forms(e.expression);
      if (ts.isArrayLiteralExpression(e)) return e.elements.flatMap((el) => forms(el));
      if (ts.isIdentifier(e) && !bind.has(e.text)) {
        const init = declOf(e);
        return init ? forms(init) : [];
      }
      if (ts.isCallExpression(e)) {
        const callee = strip(e.expression);
        if (ts.isPropertyAccessExpression(callee) && callee.name.text === "filter") return forms(callee.expression);
        const cb = e.arguments[0] && strip(e.arguments[0]);
        if (ts.isPropertyAccessExpression(callee) && callee.name.text === "map" && cb && ts.isArrowFunction(cb)) {
          if (!ts.isBlock(cb.body)) return forms(cb.body);
          const list: Array<{ text?: string; code?: string }> = [];
          walk(cb.body, (n) => {
            if (ts.isReturnStatement(n) && n.expression) list.push(...forms(n.expression));
          });
          return list;
        }
      }
      const d = one(e);
      return d.text === undefined && d.code === undefined ? [] : [d];
    };
    if (body) for (const d of forms(body)) add(d);
    return out;
  }

  /** The header names (and stated values) of a headers object, the `CORS` spread left out. */
  headers(e: ts.Expression | undefined, params: readonly string[] = []): Headers {
    const out: Headers = {};
    if (!e) return out;
    e = strip(e);
    if (ts.isIdentifier(e)) {
      if (e.text === "CORS") return out;
      const init = declOf(e);
      return init ? this.headers(init, params) : out;
    }
    if (ts.isConditionalExpression(e)) {
      const [a, b] = [this.headers(e.whenTrue, params), this.headers(e.whenFalse, params)];
      const test = paramTest(e.condition, params);
      if (!test) return { ...a, ...b };
      // `pinned === undefined ? { … } : {}`: each header as it is with and without the parameter.
      const [set, unset] = test.setWhenTrue ? [a, b] : [b, a];
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
        const flat = (h: Headers) => (Object.hasOwn(h, k) ? (h[k] as string | null) : false);
        out[k] = { param: test.param, ifSet: flat(set), ifUnset: flat(unset) };
      }
      return out;
    }
    if (!ts.isObjectLiteralExpression(e)) return out;
    for (const p of e.properties) {
      if (ts.isSpreadAssignment(p)) Object.assign(out, this.headers(p.expression, params));
      else if (ts.isPropertyAssignment(p) && (ts.isStringLiteral(p.name) || ts.isIdentifier(p.name))) {
        const init = strip(p.initializer);
        const test = ts.isConditionalExpression(init) ? paramTest(init.condition, params) : undefined;
        if (test && ts.isConditionalExpression(init)) {
          const [whenTrue, whenFalse] = [this.value(init.whenTrue), this.value(init.whenFalse)];
          const str = (v: unknown) => (typeof v === "string" ? v : null);
          out[p.name.text] = test.setWhenTrue
            ? { param: test.param, ifSet: str(whenTrue), ifUnset: str(whenFalse) }
            : { param: test.param, ifSet: str(whenFalse), ifUnset: str(whenTrue) };
          continue;
        }
        const v = this.value(p.initializer);
        out[p.name.text] = typeof v === "string" ? v : null;
        if (ts.isIdentifier(init)) this.headerDoc(p.name.text, init, v);
      } else if (ts.isShorthandPropertyAssignment(p)) out[p.name.text] = null;
    }
    return out;
  }

  /**
   * Record the doc comment of the module-level `const` that `id` names, as `header`'s description. A
   * header set from such a constant states its value and that comment, or the generator stops: one
   * imported from another file, one whose value it cannot read, or one with no doc comment would
   * otherwise lose its value or its description without a word. A value local to the request (a
   * `const` inside the handler) is stated as a string, as before.
   */
  private headerDoc(header: string, id: ts.Identifier, value: unknown): void {
    const from = this.src.imports.get(id.text);
    if (from !== undefined)
      this.src.fail(id, `the ${header} header is set from ${id.text}, imported from ${from}; declare it in this file`);
    const statement = declOf(id)?.parent?.parent?.parent;
    if (!statement || !ts.isVariableStatement(statement) || statement.parent !== this.src.sf) return;
    if (typeof value !== "string")
      this.src.fail(id, `the ${header} header is set from ${id.text}, a value this generator cannot read`);
    const doc = this.src.doc(statement);
    if (doc === undefined) this.src.fail(id, `the ${header} header is set from ${id.text}, which has no doc comment`);
    const had = this.headerDocs.get(header);
    if (had !== undefined && had !== doc) this.src.fail(id, `two descriptions for the ${header} header`);
    this.headerDocs.set(header, doc);
  }

  /** The `content-type` a headers object sets, through its spreads. */
  contentType(e: ts.Expression | undefined): string | undefined {
    const v = this.headersWithCors(e)["content-type"];
    return typeof v === "string" ? v : undefined;
  }

  private headersWithCors(e: ts.Expression | undefined): Headers {
    if (e && ts.isIdentifier(strip(e)) && (strip(e) as ts.Identifier).text === "CORS") {
      const init = declOf(strip(e) as ts.Identifier);
      return init ? this.headers(init) : {};
    }
    return this.headers(e);
  }

  /** The guards on the way from `fn`'s body to `node`: a tested method, a 405 branch, required parameters. */
  guards(
    node: ts.Node,
    fn: ts.FunctionLikeDeclaration,
    params: readonly string[],
  ): Pick<Reply, "only" | "otherMethods" | "needs"> {
    const out: Pick<Reply, "only" | "otherMethods" | "needs"> = { needs: [] };
    for (let p: ts.Node = node; p !== fn && p.parent; p = p.parent) {
      const parent = p.parent;
      if (!ts.isIfStatement(parent) || parent.thenStatement !== p) continue;
      walk(parent.expression, (n) => {
        if (!ts.isBinaryExpression(n)) return;
        const left = strip(n.left);
        const op = n.operatorToken.kind;
        if (ts.isPropertyAccessExpression(left) && left.name.text === "method" && ts.isStringLiteral(n.right)) {
          if (op === ts.SyntaxKind.EqualsEqualsEqualsToken) out.only = n.right.text;
          if (op === ts.SyntaxKind.ExclamationEqualsEqualsToken) out.otherMethods = true;
        }
        if (
          ts.isIdentifier(left) &&
          params.includes(left.text) &&
          op === ts.SyntaxKind.ExclamationEqualsEqualsToken &&
          ts.isIdentifier(n.right) &&
          n.right.text === "undefined"
        )
          out.needs.push(left.text);
      });
    }
    return out;
  }

  /** Every reply `fn` returns, through the functions of this file it returns from. */
  replies(fn: ts.FunctionLikeDeclaration, params: readonly string[], stack: ts.Node[] = []): Reply[] {
    if (stack.includes(fn)) this.src.fail(fn, "a reply that recurses");
    if (!fn.body || !ts.isBlock(fn.body)) this.src.fail(fn, "a reply function without a block body");
    const out: Reply[] = [];
    walk(fn.body, (n) => {
      if (!ts.isReturnStatement(n) || !n.expression) return;
      const x = strip(n.expression);
      if (ts.isIdentifier(x) && x.text === "undefined") return; // no reply: the caller goes on
      const g = this.guards(n, fn, params);
      for (const r of this.reply(n.expression, params, [...stack, fn]))
        out.push({
          ...r,
          ...((r.only ?? g.only) ? { only: r.only ?? g.only } : {}),
          ...(r.otherMethods || g.otherMethods ? { otherMethods: true } : {}),
          needs: [...new Set([...g.needs, ...r.needs])],
        });
    });
    return out;
  }

  private site(
    status: Reply["status"],
    body: ts.Expression | undefined,
    headers: Headers,
    contentType: string | undefined,
  ): Reply {
    const bodyless = !body || strip(body).kind === ts.SyntaxKind.NullKeyword;
    // The transport's own reply is sent on, not read here.
    if (status === "passthrough") return { status, needs: [], headers };
    const d = this.describe(body);
    let schema: Schema | undefined;
    // A body sent as text (any content type but JSON) is a string, whatever expression makes it.
    if (!bodyless) schema = contentType?.includes("json") ? this.schema(body!) : TEXT;
    return {
      status,
      needs: [],
      headers,
      ...(bodyless ? {} : { contentType, schema }),
      ...(d.texts.length > 0 ? { description: d.texts.join(" Or: ") } : {}),
      ...(d.codes.length > 0 ? { codes: d.codes } : {}),
    };
  }

  /** The content type `jsonResponse` sets. */
  private jsonType(at: ts.Node): string | undefined {
    let found: string | undefined;
    walk(
      this.src.fn("jsonResponse", at),
      (n) => {
        if (ts.isPropertyAssignment(n) && ts.isIdentifier(n.name) && n.name.text === "headers")
          found = this.contentType(n.initializer) ?? found;
      },
      true,
    );
    return found;
  }

  /** The replies one returned expression makes. */
  reply(expr: ts.Expression, params: readonly string[], stack: ts.Node[]): Reply[] {
    const e = strip(expr);
    if (ts.isConditionalExpression(e))
      return [...this.reply(e.whenTrue, params, stack), ...this.reply(e.whenFalse, params, stack)];
    if (ts.isNewExpression(e) && calleeName(e) === "Response") {
      const [body, init] = e.arguments ?? [];
      if (init === undefined) return [this.site(200, body, {}, undefined)];
      const i = strip(init);
      if (!ts.isObjectLiteralExpression(i)) this.src.fail(e, "a Response whose init this generator cannot read");
      let status: Reply["status"] = 200;
      let via: Reply["via"];
      let headers: ts.Expression | undefined;
      for (const p of i.properties) {
        const name = p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) ? p.name.text : undefined;
        const v = ts.isPropertyAssignment(p) ? p.initializer : ts.isShorthandPropertyAssignment(p) ? p.name : undefined;
        if (name === "status" && v) {
          const s = this.value(v);
          const sv = strip(v);
          if (typeof s === "number") status = s;
          // `status: res.status`: the reply of something outside this file, sent on.
          else if (ts.isPropertyAccessExpression(sv) && ts.isIdentifier(sv.expression)) {
            const init = declOf(sv.expression);
            const from = init ? this.reply(init, params, stack) : [];
            via = from.find((x) => x.status === "passthrough")?.via;
            if (!via) this.src.fail(p, "a status from a reply this generator cannot trace");
            status = "passthrough";
          } else this.src.fail(p, "a status this generator cannot read");
        }
        if (name === "headers" && v) headers = v;
      }
      return [
        {
          ...this.site(status, body, this.headers(headers, params), this.contentType(headers)),
          ...(via ? { via } : {}),
        },
      ];
    }
    if (ts.isIdentifier(e)) {
      const init = declOf(e);
      if (!init) this.src.fail(e, `a returned ${e.text} this generator cannot trace`);
      return this.reply(init, params, stack);
    }
    if (ts.isCallExpression(e)) {
      const name = calleeName(e);
      // A method of an object from outside this file (`transport.handleRequest`): its reply, sent on.
      const callee = strip(e.expression);
      if (ts.isPropertyAccessExpression(callee)) {
        const obj = strip(callee.expression);
        const made = ts.isIdentifier(obj) ? declOf(obj) : undefined;
        const ctor = made && strip(made);
        const cls = ctor && ts.isNewExpression(ctor) ? calleeName(ctor) : undefined;
        if (!cls) this.src.fail(e, "a reply from an object this generator cannot trace to its class");
        const opts = e.arguments[1] && strip(e.arguments[1]);
        const optionKeys =
          opts && ts.isObjectLiteralExpression(opts)
            ? opts.properties.map((p) =>
                p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name))
                  ? p.name.text
                  : this.src.fail(p, "an option this generator cannot read"),
              )
            : [];
        return [{ status: "passthrough", needs: [], headers: {}, via: { cls, method: callee.name.text, optionKeys } }];
      }
      if (name === "jsonResponse") {
        const [body, status, extra] = e.arguments;
        if (!body || !status) this.src.fail(e, "a jsonResponse without its body and status");
        const s = strip(status);
        // `jsonResponse(x.body, x.status)`: x is one of the records a function of this file returns.
        if (ts.isPropertyAccessExpression(s) && ts.isIdentifier(s.expression))
          return this.records(e, s.expression, s.name.text, body, extra, params);
        const v = this.value(status);
        if (typeof v !== "number") this.src.fail(e, "a jsonResponse status this generator cannot read");
        return [this.site(v, body, this.headers(extra, params), this.jsonType(e))];
      }
      if (name !== undefined) {
        const local = this.src.fns.get(name) ?? this.localFn(e);
        if (!local) this.src.fail(e, `a reply from ${name}, which this file does not define`);
        // A wrapper (`withHeaders(res, …)`, `bodyless(res)`): its first parameter is the reply.
        const first = local.parameters[0];
        if (
          first?.type &&
          ts.isTypeReferenceNode(first.type) &&
          first.type.typeName.getText(this.src.sf) === "Response"
        ) {
          if (!e.arguments[0]) this.src.fail(e, "a wrapper called without its reply");
          return this.reply(e.arguments[0], params, stack);
        }
        return this.replies(local, params, stack);
      }
    }
    this.src.fail(e, "a reply this generator cannot read");
  }

  /** A function declared in an enclosing block (`const bodyless = (res: Response) => …`). */
  private localFn(call: ts.CallExpression): ts.FunctionLikeDeclaration | undefined {
    const c = strip(call.expression);
    if (!ts.isIdentifier(c)) return undefined;
    const init = declOf(c);
    const f = init && strip(init);
    return f && (ts.isArrowFunction(f) || ts.isFunctionExpression(f)) ? f : undefined;
  }

  /**
   * The `{ status, body }` records the function that made `x` returns, one reply each. The call
   * `jsonResponse(x.body, x.status)` must sit under `if ("status" in x)`: that key tells a record
   * from the value the caller goes on with. Every `return` of the function is then read: an object
   * with the key is a record whose status and body must be readable, one without it is that value,
   * and anything else stops the generator.
   */
  private records(
    call: ts.CallExpression,
    x: ts.Identifier,
    statusKey: string,
    bodyArg: ts.Expression,
    extra: ts.Expression | undefined,
    params: readonly string[],
  ): Reply[] {
    const b0 = strip(bodyArg);
    if (!ts.isPropertyAccessExpression(b0) || !ts.isIdentifier(b0.expression) || b0.expression.text !== x.text)
      this.src.fail(call, "a jsonResponse whose body is not the same record's");
    const bodyKey = b0.name.text;
    let guarded = false;
    for (let p: ts.Node | undefined = call.parent; p && !guarded; p = p.parent) {
      if (!ts.isIfStatement(p)) continue;
      const c = strip(p.expression);
      guarded =
        ts.isBinaryExpression(c) &&
        c.operatorToken.kind === ts.SyntaxKind.InKeyword &&
        ts.isStringLiteral(c.left) &&
        c.left.text === statusKey &&
        ts.isIdentifier(strip(c.right)) &&
        (strip(c.right) as ts.Identifier).text === x.text;
    }
    if (!guarded) this.src.fail(call, `a record reply not guarded by "${statusKey}" in ${x.text}`);
    const init = declOf(x);
    const made = init ? strip(init) : undefined;
    const from = made && ts.isCallExpression(made) ? calleeName(made) : undefined;
    if (!from) this.src.fail(x, "a status record this generator cannot trace");
    const recFn = this.src.fn(from, x);
    if (!recFn.body || !ts.isBlock(recFn.body)) this.src.fail(recFn, "a record function without a block body");
    /** Whether an object literal has `key`, through conditional spreads of object literals. */
    const hasKey = (lit: ts.ObjectLiteralExpression, key: string): boolean =>
      lit.properties.some((p) => {
        if (ts.isSpreadAssignment(p)) {
          const s = strip(p.expression);
          const sides = ts.isConditionalExpression(s) ? [strip(s.whenTrue), strip(s.whenFalse)] : [s];
          return sides.some((side) => {
            if (!ts.isObjectLiteralExpression(side)) this.src.fail(p, "a spread this generator cannot read");
            return hasKey(side, key);
          });
        }
        return p.name !== undefined && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) && p.name.text === key;
      });
    const out: Reply[] = [];
    walk(recFn.body, (n) => {
      if (!ts.isReturnStatement(n)) return;
      if (!n.expression) this.src.fail(n, `a return of ${from} with no value`);
      const lit = strip(n.expression);
      if (!ts.isObjectLiteralExpression(lit))
        this.src.fail(n, `a return of ${from} this generator cannot read as a record`);
      if (!hasKey(lit, statusKey)) return; // the value the caller goes on with, not a reply
      const prop = (k: string) =>
        lit.properties.find(
          (p): p is ts.PropertyAssignment => ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === k,
        );
      const st = prop(statusKey);
      const b = prop(bodyKey);
      if (!st || !b) this.src.fail(n, `a record of ${from} without a plain ${statusKey} and ${bodyKey}`);
      const v = this.value(st.initializer);
      if (typeof v !== "number") this.src.fail(st, "a status this generator cannot read");
      out.push(this.site(v, b.initializer, this.headers(extra, params), this.jsonType(x)));
    });
    if (out.length === 0) this.src.fail(x, `${from} returns no status record`);
    return out;
  }

  /** Every function of this file `fn` reaches by name, itself included. */
  closure(fn: ts.FunctionLikeDeclaration): ts.FunctionLikeDeclaration[] {
    const out: ts.FunctionLikeDeclaration[] = [];
    const go = (f: ts.FunctionLikeDeclaration) => {
      if (out.includes(f)) return;
      out.push(f);
      walk(
        f,
        (n) => {
          if (!ts.isIdentifier(n)) return;
          const g = this.src.fns.get(n.text);
          if (g && g !== f) go(g);
        },
        true,
      );
    };
    go(fn);
    return out;
  }
}

// ---------------------------------------------------------------------------
// the routes
// ---------------------------------------------------------------------------

interface Route {
  /** OpenAPI path templates and the parameter names each has. */
  templates: Array<{ path: string; params: string[] }>;
  /** The methods answered, OPTIONS aside. */
  methods: string[];
  /** The handler function, when the branch calls one. */
  handler?: ts.FunctionLikeDeclaration;
  /** The reply to any other method: the handler's 405, or the unknown-path reply. */
  other: Reply;
  replies: Reply[];
  /** The path parser, when the branch reads one (for its suffix). */
  parser?: ts.FunctionLikeDeclaration;
  branch: ts.Node;
}

/** The path parsers of `app.ts` this generator calls to name a template's parameters, by name. */
const PATH_PARSERS: Readonly<Record<string, (pathname: string) => unknown>> = { parseSvgPath, parseDxfPath };

/** `^…$` with literal characters and plain groups → a template with each group a `{}` slot. */
function regexTemplate(src: Source, re: ts.RegularExpressionLiteral): string[] {
  const body = re.text.slice(1, re.text.lastIndexOf("/"));
  if (!body.startsWith("^") || !body.endsWith("$")) src.fail(re, "a path pattern that is not anchored");
  const parts: string[] = [""];
  for (let i = 1; i < body.length - 1; i++) {
    const c = body[i]!;
    if (c === "\\") parts[parts.length - 1] += body[++i] ?? "";
    else if (c === "(") {
      const close = body.indexOf(")", i);
      if (close < 0 || body.slice(i + 1, close).includes("("))
        src.fail(re, "a path pattern this generator cannot read");
      parts.push("");
      i = close;
    } else if (".*+?[]{}|^$".includes(c)) src.fail(re, "a path pattern this generator cannot read");
    else parts[parts.length - 1] += c;
  }
  return parts;
}

/** The templates a path parser accepts, each named by calling the parser on it. */
function parserTemplates(
  src: Source,
  parser: ts.FunctionLikeDeclaration,
  call: (p: string) => unknown,
): Route["templates"] {
  const shapes: string[][] = [];
  walk(parser, (n) => {
    if (ts.isRegularExpressionLiteral(n)) shapes.push(regexTemplate(src, n));
    if (
      ts.isCallExpression(n) &&
      ts.isPropertyAccessExpression(n.expression) &&
      n.expression.name.text === "startsWith"
    ) {
      const lit = n.arguments[0];
      if (lit && ts.isStringLiteral(lit)) shapes.push([lit.text, ""]);
    }
  });
  if (shapes.length === 0) src.fail(parser, "a path parser with no pattern");
  return shapes.map((parts) => {
    const tokens = parts.slice(1).map((_, i) => `T${i + 1}x`);
    const sample = parts.map((p, i) => (i === 0 ? p : `${tokens[i - 1]}${p}`)).join("");
    const parsed = call(sample) as Record<string, unknown> | undefined;
    if (!parsed) src.fail(parser, `the parser refuses its own pattern ${sample}`);
    const names = tokens.map((t) => {
      const k = Object.keys(parsed).find((key) => parsed[key] === t);
      if (!k) src.fail(parser, `no field of the parser's result carries ${t} of ${sample}`);
      return k;
    });
    return {
      path: parts.map((p, i) => (i === 0 ? p : `{${names[i - 1]}}${p}`)).join(""),
      params: names,
    };
  });
}

/** The literal paths and methods a `route()` condition tests. */
function condition(r: Reader, cond: ts.Expression): { path?: string; methods: string[]; via?: string } {
  const out: { path?: string; methods: string[]; via?: string } = { methods: [] };
  walk(cond, (n) => {
    if (!ts.isBinaryExpression(n) || n.operatorToken.kind !== ts.SyntaxKind.EqualsEqualsEqualsToken) return;
    const left = strip(n.left);
    if (!ts.isPropertyAccessExpression(left)) return;
    const v = r.value(n.right);
    if (left.name.text === "pathname" && typeof v === "string") out.path = v;
    if (left.name.text === "method" && typeof v === "string") out.methods.push(v);
  });
  const c = strip(cond);
  if (ts.isIdentifier(c)) out.via = c.text;
  return out;
}

/**
 * Whether control can leave `st` other than by a `return` or a `throw` (fall through to what follows
 * it). A statement this cannot follow stops the generator.
 */
function completes(src: Source, st: ts.Statement): boolean {
  if (ts.isReturnStatement(st) || ts.isThrowStatement(st)) return false;
  if (ts.isBlock(st)) return st.statements.every((s) => completes(src, s));
  if (ts.isIfStatement(st))
    return completes(src, st.thenStatement) || (st.elseStatement ? completes(src, st.elseStatement) : true);
  if (ts.isVariableStatement(st) || ts.isExpressionStatement(st) || ts.isEmptyStatement(st)) return true;
  src.fail(st, "a statement in an inline route() branch this generator cannot follow");
}

/**
 * The Worker variables whose being unset or empty lets control fall out of `st`: each `if (x)`
 * without an `else` that returns, `x` declared as `env.NAME`. Any other condition there stops the
 * generator: it could not say when the fall-through happens.
 */
function fallThroughWhen(src: Source, st: ts.Statement): string[] {
  const out: string[] = [];
  const visit = (s: ts.Statement): void => {
    if (ts.isBlock(s)) for (const x of s.statements) visit(x);
    if (!ts.isIfStatement(s) || completes(src, s.thenStatement)) return;
    if (s.elseStatement) src.fail(s, "a fall-through under an if/else this generator cannot state");
    const c = strip(s.expression);
    const init = ts.isIdentifier(c) ? declOf(c) : undefined;
    const v = init && strip(init);
    if (!v || !ts.isPropertyAccessExpression(v) || !ts.isIdentifier(v.expression) || v.expression.text !== "env")
      src.fail(s, "a fall-through condition this generator cannot state");
    out.push(v.name.text);
  };
  visit(st);
  if (out.length === 0) src.fail(st, "a fall-through this generator cannot state");
  return out;
}

function readRoutes(r: Reader): { routes: Route[]; unknown: Reply; fault: Reply[] } {
  const src: Source = r.src;
  const route = src.fn("route", src.sf);
  const tryStmt = (route.body as ts.Block).statements.find(ts.isTryStatement);
  if (!tryStmt) src.fail(route, "route() without its try block");
  const routes: Route[] = [];
  const parsers = new Map<string, ts.FunctionLikeDeclaration>();
  let unknown: Reply[] | undefined;
  /** Inline branches that can fall through: their path, and the statement after them. */
  const fallThroughs: Array<{ path: string; from: number; rt: Route; when: string[] }> = [];
  for (const [index, st] of tryStmt.tryBlock.statements.entries()) {
    if (ts.isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) {
        const init = d.initializer && strip(d.initializer);
        if (!ts.isIdentifier(d.name) || !init || !ts.isCallExpression(init)) continue;
        const name = calleeName(init);
        const arg = init.arguments[0] && strip(init.arguments[0]);
        if (name && arg && ts.isPropertyAccessExpression(arg) && arg.name.text === "pathname")
          parsers.set(d.name.text, src.fn(name, init));
      }
      continue;
    }
    if (ts.isReturnStatement(st) && st.expression) {
      unknown = r.reply(st.expression, [], [route]);
      continue;
    }
    if (!ts.isIfStatement(st)) src.fail(st, "a route() statement this generator cannot read");
    const c = condition(r, st.expression);
    let templates: Route["templates"];
    let parser: ts.FunctionLikeDeclaration | undefined;
    if (c.path !== undefined) templates = [{ path: c.path, params: [] }];
    else if (c.via !== undefined && parsers.has(c.via)) {
      parser = parsers.get(c.via)!;
      const pname = [...src.fns].find(([, f]) => f === parser)![0];
      // The path parsers this generator can call; another would have to be imported here.
      const callable = PATH_PARSERS[pname];
      if (!src.exported.has(pname) || callable === undefined)
        src.fail(parser, `the path parser ${pname} is not one this generator calls`);
      templates = parserTemplates(src, parser, callable);
    } else src.fail(st, "a route() branch that tests no path");
    const params = [...new Set(templates.flatMap((t) => t.params))];
    // The branch calls a handler of this file, or answers inline (its condition then names the methods).
    const ret = ts.isReturnStatement(st.thenStatement) ? st.thenStatement : undefined;
    const call = ret?.expression ? strip(ret.expression) : undefined;
    const handlerName = call && ts.isCallExpression(call) ? calleeName(call) : undefined;
    const handler = handlerName !== undefined ? src.fn(handlerName, st) : undefined;
    let replies: Reply[];
    if (handler) replies = r.replies(handler, params, [route]);
    else {
      replies = [];
      walk(st.thenStatement, (n) => {
        if (ts.isReturnStatement(n) && n.expression) replies.push(...r.reply(n.expression, params, [route]));
      });
    }
    const other = replies.find((x) => x.otherMethods);
    let methods: string[];
    if (handler) {
      const allow = other?.headers.allow;
      if (!other || typeof allow !== "string") src.fail(handler, "a handler whose 405 states no allow header");
      methods = allow
        .split(",")
        .map((m) => m.trim())
        .filter((m) => m !== "OPTIONS");
    } else {
      if (c.methods.length === 0) src.fail(st, "an inline route() branch that tests no method");
      methods = c.methods;
    }
    const rt: Route = {
      templates,
      methods,
      ...(handler ? { handler } : {}),
      ...(parser ? { parser } : {}),
      other: other ?? { status: 0, needs: [], headers: {} },
      replies: replies.filter((x) => !x.otherMethods),
      branch: st,
    };
    routes.push(rt);
    // An inline branch that can end without returning falls through to what route() does next.
    if (!handler && completes(src, st.thenStatement)) {
      if (c.path === undefined) src.fail(st, "a fall-through from a route without a literal path");
      fallThroughs.push({ path: c.path, from: index + 1, rt, when: fallThroughWhen(src, st.thenStatement) });
    }
  }
  if (unknown?.length !== 1) src.fail(route, "route() without one reply for an unknown path");
  // What a fall-through reaches: the first later statement that answers its path.
  for (const ft of fallThroughs) {
    let reached: Reply[] | undefined;
    for (const st of tryStmt.tryBlock.statements.slice(ft.from)) {
      if (ts.isVariableStatement(st)) continue;
      if (ts.isReturnStatement(st) && st.expression) {
        reached = r.reply(st.expression, [], [route]);
        break;
      }
      if (!ts.isIfStatement(st)) src.fail(st, "a statement after a fall-through this generator cannot read");
      const c = condition(r, st.expression);
      if (c.path !== undefined && c.path !== ft.path) continue;
      const viaParser = c.via !== undefined ? parsers.get(c.via) : undefined;
      const viaName = viaParser && [...src.fns].find(([, f]) => f === viaParser)?.[0];
      const viaCall = viaName !== undefined ? PATH_PARSERS[viaName] : undefined;
      if (c.path === undefined && viaCall !== undefined && viaCall(ft.path) === undefined) continue;
      src.fail(st, `a fall-through from ${ft.path} into a branch this generator cannot rule out`);
    }
    if (!reached) src.fail(tryStmt, `the fall-through from ${ft.path} reaches no reply`);
    for (const x of reached) ft.rt.replies.push({ ...x, unset: ft.when });
  }
  // A method an inline branch does not test falls through to the unknown-path reply.
  for (const rt of routes) if (rt.other.status === 0) rt.other = unknown[0]!;
  const fault: Reply[] = [];
  if (tryStmt.catchClause)
    walk(tryStmt.catchClause.block, (n) => {
      if (ts.isReturnStatement(n) && n.expression) fault.push(...r.reply(n.expression, [], [route]));
    });
  return { routes, unknown: unknown[0]!, fault };
}

// ---------------------------------------------------------------------------
// what each route reads: request fields, caps, rate limits
// ---------------------------------------------------------------------------

const isCallOf = (n: ts.Node, method: string): n is ts.CallExpression & { expression: ts.PropertyAccessExpression } =>
  ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === method;

/** `query.get("<key>")`: the key, when `n` reads the query. */
function queryKey(n: ts.Node): string | undefined {
  if (!isCallOf(n, "get")) return undefined;
  const obj = n.expression.expression;
  const k = n.arguments[0];
  return ts.isIdentifier(obj) && obj.text === "query" && k && ts.isStringLiteral(k) ? k.text : undefined;
}

/** The JSON body and query a request-reading function (`checkRequest`) takes, with the checks it makes. */
function readRequest(r: Reader, fn: ts.FunctionLikeDeclaration) {
  const src: Source = r.src;
  let names: string[] | undefined;
  let jsonType: string | undefined;
  const types = new Map<string, string>();
  const enums = new Map<string, Json[]>();
  const optional = new Set<string>();
  const query = new Map<string, string>(); // query key → the variable it lands in
  const compared = new Map<string, Set<string>>(); // variable → the strings it is compared with
  const caps = new Map<string, number>(); // field → the cap `inputTooLarge` holds it to
  // query key → the content type of the test (`…startsWith("application/json")`) in whose `else` alone it is read
  const textOnly = new Map<string, string>();
  const jsonTest = (e: ts.Expression): string | undefined => {
    let t: string | undefined;
    walk(e, (m) => {
      const lit = isCallOf(m, "startsWith") ? m.arguments[0] : undefined;
      if (lit && ts.isStringLiteral(lit) && lit.text.includes("/")) t = lit.text;
    });
    return t;
  };
  const readsQuery = (m: ts.Node, k: string) => {
    // Up from the read: the `else` of `if (…startsWith("application/json"))` reads it for a text body only.
    let tested: string | undefined;
    for (let c: ts.Node = m; c !== fn && c.parent; c = c.parent)
      if (ts.isIfStatement(c.parent) && c.parent.elseStatement === c) tested ??= jsonTest(c.parent.expression);
    if (tested !== undefined && !query.has(k)) textOnly.set(k, tested);
    else if (tested === undefined) textOnly.delete(k);
  };
  const isUndefined = (e: ts.Expression) => ts.isIdentifier(e) && e.text === "undefined";
  walk(fn.body!, (n) => {
    if (ts.isBinaryExpression(n)) {
      const left = strip(n.left);
      const op = n.operatorToken.kind;
      // `({ source, profile, strict } = parsed as …)`: the JSON fields; `profile = query.get(…) ?? …`
      if (op === ts.SyntaxKind.EqualsToken && ts.isObjectLiteralExpression(left))
        names = left.properties.map((p) =>
          ts.isShorthandPropertyAssignment(p) ? p.name.text : src.fail(p, "a body field this generator cannot read"),
        );
      if (op === ts.SyntaxKind.EqualsToken && ts.isIdentifier(left))
        walk(n.right, (m) => {
          const k = queryKey(m);
          if (k !== undefined) {
            readsQuery(m, k);
            query.set(k, left.text);
          }
        });
      if (op === ts.SyntaxKind.EqualsEqualsEqualsToken && ts.isIdentifier(left) && ts.isStringLiteral(n.right)) {
        if (!compared.has(left.text)) compared.set(left.text, new Set());
        compared.get(left.text)!.add(n.right.text);
      }
      // `typeof x !== "string"`
      if (ts.isTypeOfExpression(left) && ts.isStringLiteral(n.right)) {
        const x = strip(left.expression);
        if (ts.isIdentifier(x)) types.set(x.text, n.right.text);
      }
      // `x !== undefined && …`: x may be left out
      if (op === ts.SyntaxKind.ExclamationEqualsEqualsToken && ts.isIdentifier(left) && isUndefined(n.right))
        optional.add(left.text);
    }
    // `const s = query.get("strict")`
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer) {
      const k = queryKey(strip(n.initializer));
      if (k !== undefined) {
        readsQuery(n, k);
        query.set(k, n.name.text);
      }
    }
    // `LIST.includes(x)`: x is one of the list
    if (isCallOf(n, "includes")) {
      const list = r.value(n.expression.expression);
      const x = n.arguments[0] && strip(n.arguments[0]);
      if (Array.isArray(list) && x && ts.isIdentifier(x)) enums.set(x.text, list as Json[]);
    }
    // `…startsWith("application/json")`: the content type of the JSON form
    if (isCallOf(n, "startsWith")) {
      const lit = n.arguments[0];
      if (lit && ts.isStringLiteral(lit) && lit.text.includes("/")) jsonType = lit.text;
    }
    // `for (const [name, value] of [["source", source], …])` held to a cap by `inputTooLarge`
    if (ts.isForOfStatement(n)) {
      let cap: number | undefined;
      walk(n.statement, (m) => {
        if (ts.isCallExpression(m) && calleeName(m) === "inputTooLarge" && m.arguments[1]) {
          const v = r.value(m.arguments[1]);
          if (typeof v === "number") cap = v;
        }
      });
      const list = strip(n.expression);
      if (cap !== undefined && ts.isArrayLiteralExpression(list))
        for (const el of list.elements) {
          const pair = strip(el);
          if (ts.isArrayLiteralExpression(pair) && pair.elements[0] && ts.isStringLiteral(pair.elements[0]))
            caps.set(pair.elements[0].text, cap);
        }
    }
  });
  if (!names || !jsonType) src.fail(fn, "a request reader with no JSON body fields");
  const field = (name: string): Schema => {
    const s: Schema = {};
    const t = types.get(name);
    if (t) s.type = t;
    const en = enums.get(name);
    if (en) s.enum = en;
    const cap = caps.get(name);
    if (cap !== undefined) s["x-archlang-max-bytes"] = cap;
    return s;
  };
  const properties: Record<string, Json> = {};
  for (const n of names) properties[n] = field(n);
  const required = names.filter((n) => !optional.has(n));
  const queryParams: Json[] = [...query].map(([key, variable]): Json => {
    const lits = compared.get(variable);
    const schema: Schema = lits ? { type: "string", enum: [...lits] } : field(variable);
    if (schema.type === undefined) schema.type = "string";
    const tested = textOnly.get(key);
    if (tested === undefined) return { name: key, in: "query", required: false, schema };
    if (tested !== jsonType) src.fail(fn, "a query read under a content-type test other than the JSON body's");
    const description = `Read only when the body is not ${jsonType}; when it is, this parameter is ignored.`;
    return { name: key, in: "query", required: false, description, schema };
  });
  // The text form: the whole body is the field that takes the body (`source = body`).
  let textField: string | undefined;
  walk(fn.body!, (n) => {
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      const [left, right] = [strip(n.left), strip(n.right)];
      const p0 = fn.parameters[0]?.name;
      if (ts.isIdentifier(left) && ts.isIdentifier(right) && p0 && ts.isIdentifier(p0) && right.text === p0.text)
        textField = left.text;
    }
  });
  // The text form's cap: the one its field is held to (the text is that field, measured the same way).
  const textCap = textField !== undefined ? caps.get(textField) : undefined;
  return { jsonType, properties, required, queryParams, textField, textCap };
}

/** Each `src/limits.ts` export with the first paragraph of its doc comment. */
function limitDocs(limitsSource: string): Map<string, string> {
  const src = new Source("limits.ts", limitsSource);
  const docs = new Map<string, string>();
  for (const st of src.sf.statements) {
    const doc = src.doc(st);
    if (!doc) continue;
    if (ts.isVariableStatement(st))
      for (const d of st.declarationList.declarations) if (ts.isIdentifier(d.name)) docs.set(d.name.text, doc);
    if (ts.isExportDeclaration(st) && st.exportClause && ts.isNamedExports(st.exportClause))
      for (const el of st.exportClause.elements) docs.set(el.name.text, doc);
  }
  return docs;
}

/** `wrangler.jsonc` as data (`//` line comments removed; none sits inside a string). */
const jsonc = (text: string): Record<string, unknown> => JSON.parse(text.replace(/^\s*\/\/.*$/gm, ""));

/** Request headers a route reads that the contract states elsewhere: the body's type and length. */
const FRAMING_HEADERS = new Set(["content-type", "content-length"]);

/** What the code a route runs reads: caps, the rate bindings it charges, and request checks. */
function readNeeds(
  r: Reader,
  rt: Route,
  bindings: Map<string, { limit: number; period: number }>,
  docs: Map<string, string>,
) {
  const src: Source = r.src;
  const fns = rt.handler ? r.closure(rt.handler) : [];
  const limitNames = new Set<string>();
  const rate: Schema[] = [];
  let maxItems: number | undefined;
  const pattern = new Map<string, string>(); // parameter → the pattern it is tested against
  const maxLength = new Map<string, number>(); // parameter → `inputTooLarge(p.length, CAP)`
  const reqHeaders = new Set<string>();
  let requestFn: ts.FunctionLikeDeclaration | undefined;
  const addressOf = src.fns.get("addressOf");
  // The constants this file declares, by name: a guard may hold the request to one (`MAX_ARGUMENT_DEPTH`).
  const fileConsts = new Map<string, ts.VariableStatement>();
  for (const st of src.sf.statements)
    if (ts.isVariableStatement(st))
      for (const d of st.declarationList.declarations) if (ts.isIdentifier(d.name)) fileConsts.set(d.name.text, st);
  const ownCaps = new Map<string, { value: number; description?: string }>();
  for (const f of fns) {
    if (f === addressOf) continue; // the rate key, stated with the rate below
    walk(
      f,
      (n) => {
        if (ts.isIdentifier(n) && src.imports.get(n.text) === "./limits.js") limitNames.add(n.text);
        // A number of this file's own that a guard returning a refusal tests the request against
        // (`if (tooDeep(value, MAX_ARGUMENT_DEPTH)) return …`): a cap like the limits constants.
        if (ts.isIfStatement(n)) {
          let refuses = false;
          walk(n.thenStatement, (m) => {
            if (ts.isReturnStatement(m)) refuses = true;
          });
          if (refuses)
            walk(n.expression, (m) => {
              const st = ts.isIdentifier(m) ? fileConsts.get(m.text) : undefined;
              const v = st && r.value(m as ts.Identifier);
              if (st && typeof v === "number") {
                const description = src.doc(st);
                ownCaps.set((m as ts.Identifier).text, { value: v, ...(description ? { description } : {}) });
              }
            });
        }
        if (ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === "env") {
          const b = bindings.get(n.name.text);
          if (b && !rate.some((x) => x.binding === n.name.text))
            rate.push({ binding: n.name.text, limit: b.limit, periodSeconds: b.period });
        }
        // `list.length > CAP`, CAP a limits constant: the most items a batch may hold.
        if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.GreaterThanToken) {
          const left = strip(n.left);
          const right = strip(n.right);
          const v = r.value(right);
          if (
            ts.isPropertyAccessExpression(left) &&
            left.name.text === "length" &&
            ts.isIdentifier(right) &&
            src.imports.get(right.text) === "./limits.js" &&
            typeof v === "number"
          )
            maxItems = v;
        }
        if (isCallOf(n, "test")) {
          const re = strip(n.expression.expression);
          const arg = n.arguments[0] && strip(n.arguments[0]);
          if (ts.isRegularExpressionLiteral(re) && arg && ts.isIdentifier(arg))
            pattern.set(arg.text, re.text.slice(1, re.text.lastIndexOf("/")));
        }
        if (ts.isCallExpression(n) && calleeName(n) === "inputTooLarge" && n.arguments[0] && n.arguments[1]) {
          const a = strip(n.arguments[0]);
          const v = r.value(n.arguments[1]);
          if (
            ts.isPropertyAccessExpression(a) &&
            a.name.text === "length" &&
            ts.isIdentifier(a.expression) &&
            typeof v === "number"
          )
            maxLength.set(a.expression.text, v);
        }
        if (isCallOf(n, "get")) {
          const h = n.expression.expression;
          const k = n.arguments[0];
          if (
            ts.isPropertyAccessExpression(h) &&
            h.name.text === "headers" &&
            k &&
            ts.isStringLiteral(k) &&
            !FRAMING_HEADERS.has(k.text)
          )
            reqHeaders.add(k.text);
        }
        // A function given the query (`checkRequest(body, type, url.searchParams)`) states the request's fields.
        if (ts.isCallExpression(n)) {
          const g = src.fns.get(calleeName(n) ?? "");
          if (g?.parameters.some((p) => ts.isIdentifier(p.name) && p.name.text === "query")) requestFn = g;
        }
      },
      true,
    );
  }
  // Each binding's numbers as the route's own refusal states them must be the binding's.
  const rateArgs = new Set<string>();
  for (const x of rate)
    for (const f of fns)
      walk(
        f,
        (m) => {
          if (!ts.isCallExpression(m) || calleeName(m) !== "rateLimited" || !m.arguments[1] || !m.arguments[2]) return;
          const [lim, per] = [r.value(m.arguments[1]), r.value(m.arguments[2])];
          if (lim !== x.limit || per !== x.periodSeconds)
            src.fail(
              m,
              `rateLimited states ${String(lim)} per ${String(per)} s where ${String(x.binding)} binds ${String(x.limit)} per ${String(x.periodSeconds)} s`,
            );
          const stated = strip(m.arguments[1]);
          if (ts.isIdentifier(stated) && docs.has(stated.text)) x.description = docs.get(stated.text)!;
          for (const a of m.arguments) {
            const id = strip(a);
            if (ts.isIdentifier(id)) rateArgs.add(id.text);
          }
        },
        true,
      );
  let keyHeader: string | undefined;
  if (addressOf && rate.length > 0)
    walk(
      addressOf,
      (n) => {
        if (isCallOf(n, "get") && n.arguments[0] && ts.isStringLiteral(n.arguments[0])) keyHeader = n.arguments[0].text;
      },
      true,
    );
  if (keyHeader) for (const x of rate) x.key = `the caller's address (${keyHeader})`;
  // The caps: the limits constants the route reads, less the numbers its rate binding states.
  const limits = [...limitNames, ...ownCaps.keys()].filter((n) => !rateArgs.has(n)).sort();
  return { limits, ownCaps, rate, maxItems, pattern, maxLength, reqHeaders, requestFn };
}

// ---------------------------------------------------------------------------
// the document
// ---------------------------------------------------------------------------

/** A request-header check of the MCP transport: the reply it sends when the header fails it. */
interface TransportCheck {
  header: string;
  status: number;
  code: number;
  message: string;
  /** The media types the header must name (`accept.includes("…")`), when the check reads them. */
  includes: string[];
}

/** What the MCP SDK's transport can send for one HTTP method, read from its module. */
interface Transport {
  /** Its checks of the `Accept` and `Content-Type` request headers. */
  checks: TransportCheck[];
  /** The other statuses its handler can refuse with (`createJsonErrorResponse`), each once, ascending. */
  others: number[];
  /** The code and message every refusal with that status states, when they all state the same ones. */
  otherSays: (status: number) => { code: number; message: string } | undefined;
  /** The 2xx statuses of the JSON replies it builds (`new Response(JSON.stringify(…), { status })`): its answers. */
  answers: number[];
  /** The content type those answers are sent with (their `headers`' `Content-Type`). */
  answerType: string;
  /** The content type and body schema of its JSON-RPC error reply, for a code and message (open when absent). */
  errorType: string;
  errorBody: (code?: number, message?: string) => Schema;
}

/** A numeric literal, negative ones included. */
function numberLiteral(e: ts.Expression | undefined): number | undefined {
  const x = e && strip(e);
  if (x && ts.isNumericLiteral(x)) return Number(x.text);
  if (x && ts.isPrefixUnaryExpression(x) && x.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(x.operand))
    return -Number(x.operand.text);
  return undefined;
}

/**
 * What the MCP SDK's transport sends for `httpMethod`, read from its module: `cls`'s `entry` method
 * dispatches the method (`case "POST": return this.handlePostRequest(…)`); that handler's leading
 * `if`s that test a header it read (`req.headers.get("accept")`) each return
 * `this.createJsonErrorResponse(status, code, message)` (the checks); every other
 * `createJsonErrorResponse` the handler and the methods it calls on `this` reach is another refusal,
 * where a branch the Worker's options rule out (`if (options?.parsedBody !== undefined) … else …`, the
 * Worker passing `parsedBody`) is not reached. The error body is read from `createJsonErrorResponse`
 * itself. A shape this cannot read stops it.
 */
function transportChecks(
  file: string,
  text: string,
  cls: string,
  entry: string,
  httpMethod: string,
  optionKeys: readonly string[],
): Transport {
  const src: Source = new Source(file, text);
  const klass = src.sf.statements.find(
    (s): s is ts.ClassDeclaration => ts.isClassDeclaration(s) && s.name?.text === cls,
  );
  if (!klass) src.fail(src.sf, `no class ${cls}`);
  const method = (name: string): ts.MethodDeclaration => {
    const m = klass.members.find(
      (x): x is ts.MethodDeclaration => ts.isMethodDeclaration(x) && x.name.getText(src.sf) === name,
    );
    if (!m?.body) src.fail(klass, `no method ${name} in ${cls}`);
    return m;
  };
  let handlerName: string | undefined;
  walk(method(entry).body!, (n) => {
    if (!ts.isCaseClause(n) || !ts.isStringLiteral(n.expression) || n.expression.text !== httpMethod) return;
    const ret = n.statements.find(ts.isReturnStatement);
    const call = ret?.expression && strip(ret.expression);
    if (call && ts.isCallExpression(call) && ts.isPropertyAccessExpression(call.expression))
      handlerName = call.expression.name.text;
  });
  if (!handlerName) src.fail(klass, `${cls}.${entry} dispatches no ${httpMethod}`);
  const handler = method(handlerName);
  const tryStmt = handler.body!.statements.find(ts.isTryStatement);
  const stmts = tryStmt ? tryStmt.tryBlock.statements : handler.body!.statements;
  const headerOf = new Map<string, string>();
  const out: TransportCheck[] = [];
  const checkCalls = new Set<ts.Node>();
  for (const st of stmts) {
    if (ts.isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) {
        const init = d.initializer && strip(d.initializer);
        if (!ts.isIdentifier(d.name) || !init || !isCallOf(init, "get")) continue;
        const on = strip(init.expression.expression);
        const k = init.arguments[0];
        if (ts.isPropertyAccessExpression(on) && on.name.text === "headers" && k && ts.isStringLiteral(k))
          headerOf.set(d.name.text, k.text.toLowerCase());
      }
      continue;
    }
    if (!ts.isIfStatement(st)) continue;
    let header: string | undefined;
    const includes: string[] = [];
    walk(st.expression, (n) => {
      if (ts.isIdentifier(n) && headerOf.has(n.text)) header = headerOf.get(n.text);
      if (isCallOf(n, "includes")) {
        const on = strip(n.expression.expression);
        const lit = n.arguments[0];
        if (ts.isIdentifier(on) && headerOf.has(on.text) && lit && ts.isStringLiteral(lit)) includes.push(lit.text);
      }
    });
    if (header === undefined) continue;
    let reply: ts.CallExpression | undefined;
    walk(st.thenStatement, (n) => {
      if (ts.isReturnStatement(n) && n.expression && isCallOf(strip(n.expression), "createJsonErrorResponse"))
        reply = strip(n.expression) as ts.CallExpression;
    });
    const [s, c, m] = reply?.arguments ?? [];
    const status = numberLiteral(s);
    const code = numberLiteral(c);
    if (!reply || status === undefined || code === undefined || !m || !ts.isStringLiteral(m))
      src.fail(st, `a ${header} check whose reply this generator cannot read`);
    out.push({ header, status, code, message: m.text, includes });
    checkCalls.add(reply);
  }
  if (out.length === 0) src.fail(handler, `${cls}.${handlerName} checks no request header`);

  // Every other refusal the handler reaches, through the methods it calls on `this`.
  const optionsParam = handler.parameters[1]?.name;
  const ruledOut = (cond: ts.Expression): boolean => {
    const c = strip(cond);
    if (!ts.isBinaryExpression(c) || c.operatorToken.kind !== ts.SyntaxKind.ExclamationEqualsEqualsToken) return false;
    const [l, r] = [strip(c.left), strip(c.right)];
    return (
      ts.isIdentifier(r) &&
      r.text === "undefined" &&
      ts.isPropertyAccessExpression(l) &&
      ts.isIdentifier(l.expression) &&
      optionsParam !== undefined &&
      ts.isIdentifier(optionsParam) &&
      l.expression.text === optionsParam.text &&
      optionKeys.includes(l.name.text)
    );
  };
  const others = new Set<number>();
  // status → each refusal's code and message, as literals (`undefined` where one is not a literal)
  const said = new Map<number, Array<{ code: number; message: string } | undefined>>();
  const seen = new Set<ts.MethodDeclaration>();
  const visitMethod = (md: ts.MethodDeclaration): void => {
    if (seen.has(md)) return;
    seen.add(md);
    const go = (n: ts.Node): void => {
      if (n !== md && ts.isFunctionLike(n)) return;
      // The Worker always passes this option: only the branch that reads it is reached.
      if (md === handler && ts.isIfStatement(n) && ruledOut(n.expression)) {
        go(n.expression);
        go(n.thenStatement);
        return;
      }
      if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
        const on = n.expression.expression;
        if (on.kind === ts.SyntaxKind.ThisKeyword) {
          const name = n.expression.name.text;
          if (name === "createJsonErrorResponse") {
            if (!checkCalls.has(n)) {
              const st = numberLiteral(n.arguments[0]);
              if (st === undefined) src.fail(n, "a refusal whose status this generator cannot read");
              others.add(st);
              const [, c, m] = n.arguments;
              const code = numberLiteral(c);
              const lit = m && strip(m);
              said.set(st, [
                ...(said.get(st) ?? []),
                code !== undefined && lit && ts.isStringLiteral(lit) ? { code, message: lit.text } : undefined,
              ]);
            }
          } else {
            const callee = klass.members.find(
              (x): x is ts.MethodDeclaration => ts.isMethodDeclaration(x) && x.name.getText(src.sf) === name,
            );
            if (callee?.body) visitMethod(callee);
          }
        }
      }
      n.forEachChild(go);
    };
    go(md);
  };
  visitMethod(handler);

  // The `Content-Type` an object literal of headers sets.
  const contentType = (o: ts.Expression | undefined): string | undefined => {
    const x = o && strip(o);
    if (!x || !ts.isObjectLiteralExpression(x)) return undefined;
    let t: string | undefined;
    for (const h of x.properties)
      if (ts.isPropertyAssignment(h) && h.name.getText(src.sf).replace(/['"]/g, "").toLowerCase() === "content-type") {
        const v = strip(h.initializer);
        if (ts.isStringLiteral(v)) t = v.text;
      }
    return t;
  };
  // The 2xx statuses of the JSON replies the class builds, and their content type: its answers to the messages.
  const answers = new Set<number>();
  const answerTypes = new Set<string>();
  walk(
    klass,
    (n) => {
      if (!ts.isNewExpression(n) || calleeName(n) !== "Response") return;
      const [b, init] = n.arguments ?? [];
      const body = b && strip(b);
      if (!body || !isCallOf(body, "stringify") || !init || !ts.isObjectLiteralExpression(strip(init))) return;
      const props = (strip(init) as ts.ObjectLiteralExpression).properties;
      let status: number | undefined;
      for (const p of props)
        if (ts.isPropertyAssignment(p) && p.name.getText(src.sf) === "status") status = numberLiteral(p.initializer);
      if (status === undefined || status < 200 || status >= 300) return;
      answers.add(status);
      // `headers` given inline, or (`{ status: 200, headers }`) the object the enclosing block declares.
      const h = props.find((p) => p.name?.getText(src.sf) === "headers");
      const type =
        h && ts.isPropertyAssignment(h)
          ? contentType(
              ts.isIdentifier(strip(h.initializer)) ? declOf(strip(h.initializer) as ts.Identifier) : h.initializer,
            )
          : h && ts.isShorthandPropertyAssignment(h)
            ? contentType(declOf(h.name))
            : undefined;
      if (type === undefined) src.fail(n, "an answer whose content type this generator cannot read");
      answerTypes.add(type);
    },
    true,
  );
  if (answerTypes.size !== 1) src.fail(klass, `answers in ${answerTypes.size} content types`);

  // The error reply: `new Response(JSON.stringify({ … }), { status, headers: { "Content-Type": … } })`.
  const errFn = method("createJsonErrorResponse");
  const [, codeParam, messageParam] = errFn.parameters.map((p) => (ts.isIdentifier(p.name) ? p.name.text : ""));
  let errorType: string | undefined;
  let errorLit: ts.ObjectLiteralExpression | undefined;
  walk(errFn.body!, (n) => {
    if (!ts.isReturnStatement(n) || !n.expression) return;
    const x = strip(n.expression);
    if (!ts.isNewExpression(x) || calleeName(x) !== "Response") return;
    const [b, init] = x.arguments ?? [];
    const body = b && strip(b);
    const arg = body && isCallOf(body, "stringify") ? body.arguments[0] && strip(body.arguments[0]) : undefined;
    if (arg && ts.isObjectLiteralExpression(arg)) errorLit = arg;
    const i = init && strip(init);
    if (i && ts.isObjectLiteralExpression(i))
      for (const p of i.properties)
        if (ts.isPropertyAssignment(p) && p.name.getText(src.sf) === "headers") errorType = contentType(p.initializer);
  });
  if (!errorLit || !errorType) src.fail(errFn, "an error reply this generator cannot read");
  const lit = errorLit;
  const errorBody = (code?: number, message?: string): Schema => {
    const value = (e: ts.Expression, at: ts.Node): Schema => {
      const x = strip(e);
      if (ts.isStringLiteral(x)) return { const: x.text };
      if (x.kind === ts.SyntaxKind.NullKeyword) return { const: null };
      if (ts.isIdentifier(x) && x.text === codeParam) return code === undefined ? { type: "number" } : { const: code };
      if (ts.isIdentifier(x) && x.text === messageParam)
        return message === undefined ? { type: "string" } : { const: message };
      if (ts.isIdentifier(x)) {
        // `const error = { code, message }`, declared in the function.
        let init: ts.Expression | undefined;
        walk(errFn.body!, (d) => {
          if (ts.isVariableDeclaration(d) && ts.isIdentifier(d.name) && d.name.text === x.text) init = d.initializer;
        });
        if (init) return value(init, at);
      }
      if (ts.isObjectLiteralExpression(x)) {
        const properties: Record<string, Json> = {};
        for (const p of x.properties) {
          if (ts.isShorthandPropertyAssignment(p)) properties[p.name.text] = value(p.name, p);
          else if (ts.isPropertyAssignment(p))
            properties[p.name.getText(src.sf).replace(/['"]/g, "")] = value(p.initializer, p);
          else src.fail(p, "an error reply field this generator cannot read");
        }
        return { type: "object", properties, required: Object.keys(properties) };
      }
      src.fail(at, "an error reply field this generator cannot read");
    };
    return value(lit, lit);
  };
  return {
    checks: out,
    others: [...others].sort((a, b) => a - b),
    otherSays: (status) => {
      const all = said.get(status) ?? [];
      const first = all[0];
      return first && all.every((x) => x?.code === first.code && x.message === first.message) ? first : undefined;
    },
    answers: [...answers].sort((a, b) => a - b),
    answerType: [...answerTypes][0]!,
    errorType,
    errorBody,
  };
}

const OPERATION_METHODS = ["get", "head", "post", "options"] as const;

const operationId = (method: string, path: string): string =>
  method.toLowerCase() +
  (path
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join("") || "Root");

/**
 * A line's first clause: up to its first `,`, `;` or `:` outside backticks. The rest of a route
 * table line restates what the contract derives from the code (a cache lifetime, a 404), so only
 * the first clause becomes the summary.
 */
export function firstClause(text: string): string {
  let code = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === "`") code = !code;
    else if (!code && (c === "," || c === ";" || c === ":")) return text.slice(0, i).trim();
  }
  return text.trim();
}

/**
 * The route table in the doc comment that opens `app.ts`: `METHOD /path   what it answers`, by path
 * shape. It supplies each route's summary (its first clause) and nothing else; `buildContract`
 * cross-checks its paths and methods against `route()` both ways.
 */
function headerTable(src: Source): Map<string, { method: string; text: string }> {
  const first = src.sf.statements[0]!;
  const ranges = ts.getLeadingCommentRanges(src.sf.text, first.getFullStart()) ?? [];
  const out = new Map<string, { method: string; text: string }>();
  for (const range of ranges)
    for (const line of src.sf.text.slice(range.pos, range.end).split("\n")) {
      const m = /^\s*\*\s+([A-Z]+)\s+(\/\S*)\s{2,}(\S.*)$/.exec(line);
      if (m) out.set(m[2]!.replace(/<[^>]+>/g, "{}"), { method: m[1]!, text: firstClause(publicText(m[3]!)) });
    }
  return out;
}

/** The replies of one status on a path with `params`, as one OpenAPI response. */
function response(
  status: number,
  rs: Reply[],
  bodies: boolean,
  params: readonly string[],
  headerDocs: ReadonlyMap<string, string>,
): Schema {
  const texts = [
    ...new Set(
      rs
        .map((x) =>
          x.unset
            ? // Control falls through only when every guard is false: each variable unset or empty.
              `${x.description ?? REASON[status] ?? String(status)}: sent while ${
                x.unset.length === 1
                  ? `the Worker variable ${x.unset[0]} is`
                  : `the Worker variables ${x.unset.join(" and ")} are all`
              } unset or empty`
            : x.description,
        )
        .filter((t): t is string => t !== undefined),
    ),
  ];
  const headers: Record<string, Json> = {};
  for (const x of rs)
    for (const [k, v] of Object.entries(headersAt(x.headers, params))) {
      if (k === "content-type") continue;
      headers[k] = {
        ...(headerDocs.has(k) ? { description: headerDocs.get(k)! } : {}),
        schema: v === null ? { type: "string" } : { type: "string", const: v },
      };
    }
  const byType = new Map<string, Schema[]>();
  for (const x of rs) {
    if (!bodies || !x.schema || !x.contentType) continue;
    const list = byType.get(x.contentType) ?? [];
    if (!list.some((s) => JSON.stringify(s) === JSON.stringify(x.schema))) list.push(x.schema);
    byType.set(x.contentType, list);
  }
  const content: Record<string, Json> = {};
  for (const [type, schemas] of byType)
    content[type] = { schema: schemas.length === 1 ? schemas[0]! : { oneOf: schemas } };
  const codes = [...new Set(rs.flatMap((x) => x.codes ?? []))];
  const unset = [...new Set(rs.flatMap((x) => x.unset ?? []))];
  return {
    description: texts.length > 0 ? texts.join(" Or: ") : (REASON[status] ?? String(status)),
    ...(Object.keys(headers).length > 0 ? { headers } : {}),
    ...(Object.keys(content).length > 0 ? { content } : {}),
    ...(codes.length > 0 ? { "x-archlang-codes": codes } : {}),
    ...(unset.length > 0 ? { "x-archlang-when-unset": unset } : {}),
  };
}

/** A reply as the `x-archlang-*` extensions state one: status, headers, content type. */
const brief = (x: Reply): Record<string, Json> => ({
  status: x.status as number,
  ...(typeof x.headers.allow === "string" ? { allow: x.headers.allow } : {}),
  ...(x.contentType ? { contentType: x.contentType } : {}),
  ...(x.description !== undefined ? { description: x.description } : {}),
  ...(x.schema ? { schema: x.schema } : {}),
});

/** The outer esbuild entry adds the field to every response of this operation, even errors.
 * Refuse an unfamiliar wrapper instead of silently dropping the field or guessing its scope. */
function workerBuildHeader(build: string): string {
  const match =
    /if \(req\.method === "POST" && new URL\(req\.url\)\.pathname === "\/mcp"\)\s*response\.headers\.set\("([a-z0-9-]+)", __ARCHLANG_WORKER_BUILD_ID__\);/.exec(
      build,
    );
  if (!match || !build.includes('createHash("sha256").update(bundle.contents).digest("hex")'))
    throw new Error("gen-http-contract: cannot read the POST /mcp build header in scripts/build.mjs");
  return match[1]!;
}

/** The contract as data. */
export function buildContract(inputs: ContractInputs): Record<string, Json> {
  const src: Source = new Source("app.ts", inputs.app);
  const buildHeader = workerBuildHeader(inputs.build);
  const r = new Reader(src, inputs.limits);
  const { routes, unknown, fault } = readRoutes(r);
  const docs = limitDocs(inputs.limitsSource);
  const wrangler = jsonc(inputs.wrangler);
  const bindings = new Map(
    ((wrangler.ratelimits ?? []) as Array<{ name: string; simple: { limit: number; period: number } }>).map((b) => [
      b.name,
      b.simple,
    ]),
  );
  const remote = (JSON.parse(inputs.serverJson) as { remotes?: Array<{ url: string }> }).remotes?.[0]?.url;
  if (!remote) throw new Error("gen-http-contract: packages/mcp/server.json declares no remote");
  const origin = new URL(remote).origin;
  const table = headerTable(src);
  const listed = new Set<string>();
  const limitsUsed = new Set<string>();
  /** The caps `app.ts` declares itself, read by a guard (not in `src/limits.ts`). */
  const ownLimits = new Map<string, { value: number; description?: string }>();
  const rates: Record<string, Json> = {};

  const paths: Record<string, Json> = {};
  for (const rt of routes) {
    const needs = readNeeds(r, rt, bindings, docs);
    let suffix: string | undefined;
    if (rt.parser)
      walk(rt.parser, (n) => {
        if (isCallOf(n, "endsWith") && n.arguments[0] && ts.isStringLiteral(n.arguments[0]))
          suffix = n.arguments[0].text;
      });
    for (const t of rt.templates) {
      const shape = t.path.replace(/\{[^}]+\}/g, "{}");
      const row = table.get(shape);
      if (!row) src.fail(rt.branch, `${t.path} has no line in the route table that opens app.ts`);
      if (!rt.methods.includes(row.method)) src.fail(rt.branch, `the route table says ${row.method} ${t.path}`);
      listed.add(shape);
      const item: Record<string, Json> = { summary: row.text, "x-archlang-other-methods": brief(rt.other) };
      if (t.params.length > 0)
        item.parameters = t.params.map((p, i) => {
          let schema: Schema = { type: "string" };
          const tested = needs.pattern.get(p);
          if (tested !== undefined) schema.pattern = tested;
          if (needs.maxLength.has(p)) schema.maxLength = needs.maxLength.get(p)!;
          const suffixed = suffix !== undefined && i === t.params.length - 1;
          // The parser drops the suffix before the checks, so the parameter is either form: the
          // checked value, or the checked value and the suffix (its pattern and length grown by it).
          if (suffixed && (schema.pattern !== undefined || schema.maxLength !== undefined)) {
            const bare = { ...schema };
            delete bare.type;
            const withSuffix: Schema = {};
            if (typeof schema.pattern === "string") {
              if (!schema.pattern.endsWith("$"))
                src.fail(rt.parser!, `a pattern for ${p} that is not anchored at its end`);
              withSuffix.pattern = `${schema.pattern.slice(0, -1)}${escapeRegExp(suffix!)}$`;
            }
            if (typeof schema.maxLength === "number") withSuffix.maxLength = schema.maxLength + suffix!.length;
            schema = { type: "string", anyOf: [bare, withSuffix] };
          }
          return {
            name: p,
            in: "path",
            required: true,
            schema,
            ...(suffixed ? { description: `May end in \`${suffix}\`, which is dropped before the checks.` } : {}),
          };
        });
      const answered = [...rt.methods, ...(rt.replies.some((x) => x.only === "OPTIONS") ? ["OPTIONS"] : [])];
      for (const m of OPERATION_METHODS) {
        const M = m.toUpperCase();
        if (!answered.includes(M)) continue;
        const rs = rt.replies.filter(
          (x) =>
            (M === "OPTIONS" ? x.only === "OPTIONS" : x.only === undefined) &&
            x.needs.every((n) => t.params.includes(n)),
        );
        const passthrough = rs.some((x) => x.status === "passthrough");
        const statuses = new Map<number, Reply[]>();
        for (const x of [...rs, ...(M === "OPTIONS" ? [] : fault)]) {
          if (x.status === "passthrough") continue;
          statuses.set(x.status, [...(statuses.get(x.status) ?? []), x]);
        }
        // The transport's own replies: its header checks, its other refusals and its answers.
        // The transport the passthrough replies come from: one call, however many replies send it on.
        const vias = [
          ...new Map(
            rs
              .flatMap((x) => (x.status === "passthrough" ? [x] : []))
              .map((x) => {
                if (!x.via) src.fail(rt.branch, "a passthrough with no transport");
                return [JSON.stringify(x.via), x.via] as const;
              }),
          ).values(),
        ];
        if (vias.length > 1) src.fail(rt.branch, "more than one transport call in one operation");
        const transports: Transport[] = vias.map((via) => {
          const spec = src.imports.get(via.cls);
          const text = spec !== undefined ? inputs.sdk[spec] : undefined;
          if (spec === undefined || text === undefined)
            src.fail(rt.branch, `the module of ${via.cls} is not among the SDK sources read`);
          return transportChecks(spec, text, via.cls, via.method, M, via.optionKeys);
        });
        const transport = transports[0];
        const checks = transport?.checks ?? [];
        const responses: Record<string, Json> = {};
        for (const s of [...statuses.keys()].sort((a, b) => a - b))
          responses[String(s)] = response(s, statuses.get(s)!, M !== "HEAD", t.params, r.headerDocs);
        for (const ch of checks) {
          if (Object.hasOwn(responses, String(ch.status)))
            src.fail(rt.branch, `the transport's ${ch.status} would share a status with this Worker's own`);
          responses[String(ch.status)] = {
            description: `${ch.message} (JSON-RPC error ${ch.code}): the MCP transport's own reply to the ${ch.header} header, sent on`,
            content: { [transport!.errorType]: { schema: transport!.errorBody(ch.code, ch.message) } },
            "x-archlang-passthrough": true,
            "x-archlang-request-header": ch.header,
          };
        }
        // A status this Worker states that the transport also sends: its body may be the transport's,
        // under the content type the transport sends it with. Where that is one the Worker's own replies
        // use too, `anyOf`, not `oneOf`: the transport's alternative is open, so the Worker's bodies match it.
        // A status the Worker does not state is the transport's alone: a response marked passthrough.
        const openTo = (status: number, media: string, alt: Schema, says: string) => {
          const res = responses[String(status)] as Record<string, Json> | undefined;
          if (!res) {
            const { "x-archlang-passthrough": _, ...body } = alt;
            responses[String(status)] = {
              description: says,
              content: { [media]: { schema: body as Json } },
              "x-archlang-passthrough": true,
            };
            return;
          }
          const content = res.content as Record<string, { schema: Schema }> | undefined;
          if (!content) return;
          const own = content[media]?.schema;
          content[media] = { schema: own ? ({ anyOf: [alt, own] } as Schema) : alt };
          res.description = `${says} Or this Worker's own: ${res.description as string}`;
        };
        if (transport) {
          for (const s of transport.answers)
            openTo(
              s,
              transport.answerType,
              {
                "x-archlang-passthrough": true,
                description:
                  "The MCP transport's answer to the messages: a JSON-RPC response, or an array of them for a batch.",
                type: ["object", "array"],
              },
              "The MCP transport's answer to the messages, sent on.",
            );
          for (const s of transport.others) {
            if (checks.some((ch) => ch.status === s)) continue;
            const one = transport.otherSays(s);
            openTo(
              s,
              transport.errorType,
              { "x-archlang-passthrough": true, ...transport.errorBody(one?.code, one?.message) },
              one
                ? `${one.message} (JSON-RPC error ${one.code}): a refusal of the MCP transport's own, sent on.`
                : "A JSON-RPC error of the MCP transport's own, sent on.",
            );
          }
        }
        // (Status keys are integer-like, so the object lists them in ascending order as JSON.)
        if (t.path === "/mcp" && M === "POST") {
          for (const res of Object.values(responses) as Schema[]) {
            res.headers ??= {};
            const headers = res.headers as Record<string, Json>;
            headers[buildHeader] = {
              description:
                "SHA-256 of the deployed Worker module excluding the first-line build ID declaration. Includes the handler, viewer and bundled resources.",
              schema: { type: "string", pattern: "^[0-9a-f]{64}$" },
            };
          }
        }
        const op: Record<string, Json> = { operationId: operationId(M, t.path) };
        if (M === "OPTIONS") {
          op.summary = "CORS preflight";
          op.responses = responses;
          item[m] = op;
          continue;
        }
        const d = rt.handler ? src.doc(rt.handler) : undefined;
        if (d) op.description = d;
        const params: Json[] = [...needs.reqHeaders]
          .sort()
          .map((h) => ({ name: h, in: "header", required: false, schema: { type: "string" } }));
        if (M === "POST" && needs.requestFn) {
          const req = readRequest(r, needs.requestFn);
          params.push(...req.queryParams);
          op.requestBody = {
            required: true,
            description: `JSON with the fields below; any other content type is the ${req.textField ?? "body"} itself, with the other fields in the query.`,
            content: {
              [req.jsonType]: { schema: { type: "object", properties: req.properties, required: req.required } },
              "text/plain": {
                schema: {
                  type: "string",
                  ...(req.textCap !== undefined ? { "x-archlang-max-bytes": req.textCap } : {}),
                },
              },
            },
          };
        } else if (M === "POST" && passthrough) {
          op.requestBody = {
            required: true,
            description:
              "One JSON-RPC 2.0 message, or a batch of them, as the Model Context Protocol's Streamable HTTP transport takes them.",
            content: {
              "application/json": {
                schema: {
                  oneOf: [
                    { type: "object" },
                    {
                      type: "array",
                      items: { type: "object" },
                      ...(needs.maxItems !== undefined ? { maxItems: needs.maxItems } : {}),
                    },
                  ],
                },
              },
            },
          };
        } else if (M === "POST") src.fail(rt.branch, "a POST route whose request this generator cannot read");
        if (params.length > 0) op.parameters = params;
        if (needs.limits.length > 0) op["x-archlang-limits"] = needs.limits;
        for (const n of needs.limits) limitsUsed.add(n);
        for (const [n, cap] of needs.ownCaps) ownLimits.set(n, cap);
        if (needs.rate.length > 0) {
          op["x-archlang-rate-limit"] = needs.rate.map((x) => x.binding as string).join(", ");
          for (const x of needs.rate)
            rates[x.binding as string] = Object.fromEntries(Object.entries(x).filter(([k]) => k !== "binding")) as Json;
        }
        if (passthrough && transport) {
          const names = (h: string) => h.replace(/(^|-)([a-z])/g, (_, sep: string, c: string) => sep + c.toUpperCase());
          const checked = [...new Set(checks.map((ch) => names(ch.header)))].join(" and ");
          const checkStatuses = [...new Set(checks.map((ch) => ch.status))].join(" and ");
          const unlisted = transport.others.filter((st) => !checks.some((ch) => ch.status === st));
          // Every status named here is one the responses above list.
          for (const st of [...checks.map((ch) => ch.status), ...unlisted, ...transport.answers])
            if (!Object.hasOwn(responses, String(st))) src.fail(rt.branch, `the transport's ${st} is not stated`);
          op["x-archlang-passthrough"] =
            "The MCP Streamable HTTP transport's response bodies are sent on unchanged, each marked x-archlang-passthrough " +
            "(a response, or a schema beside this Worker's own): " +
            `its ${checked} checks (${checkStatuses}), ` +
            `its other JSON-RPC errors (${unlisted.join(" and ")}; an unsupported protocol version among them) ` +
            `and its answer to the messages (${transport.answers.join(" and ")}).`;
        }
        const accept = checks.filter((ch) => ch.header === "accept" && ch.includes.length > 0);
        if (accept.length > 1) src.fail(rt.branch, "more than one Accept check in the transport");
        if (accept[0]) {
          op["x-archlang-accept"] = accept[0].includes;
          const says = `The Accept header must name ${accept[0].includes.join(" and ")}; without them the MCP transport answers ${accept[0].status}.`;
          op.description = op.description ? `${op.description as string} ${says}` : says;
        }
        op.responses = responses;
        item[m] = op;
      }
      paths[t.path] = item;
    }
  }
  for (const shape of table.keys())
    if (!listed.has(shape))
      throw new Error(
        `gen-http-contract: the route table that opens app.ts lists ${shape}, which route() does not answer`,
      );

  // How far to trust the rate limits: a limiter function that lets a request through when it
  // faults (its `catch` returns `true`), and the CPU limit wrangler.jsonc sets.
  const limiterFns = new Set<ts.FunctionLikeDeclaration>();
  walk(
    src.sf,
    (n) => {
      if (!ts.isCallExpression(n)) return;
      const charges = n.arguments.some((a) => {
        const x = strip(a);
        return (
          ts.isPropertyAccessExpression(x) &&
          ts.isIdentifier(x.expression) &&
          x.expression.text === "env" &&
          Object.hasOwn(rates, x.name.text)
        );
      });
      const f = charges ? src.fns.get(calleeName(n) ?? "") : undefined;
      if (charges && !f) src.fail(n, "a rate binding charged outside a function of this file");
      if (f) limiterFns.add(f);
    },
    true,
  );
  if (Object.keys(rates).length > 0 && limiterFns.size === 0) src.fail(src.sf, "rate bindings no function charges");
  const failsOpen =
    limiterFns.size > 0 &&
    [...limiterFns].every((f) => {
      let open = false;
      walk(f, (n) => {
        if (ts.isTryStatement(n) && n.catchClause)
          walk(n.catchClause.block, (m) => {
            if (ts.isReturnStatement(m) && m.expression?.kind === ts.SyntaxKind.TrueKeyword) open = true;
          });
      });
      return open;
    });
  const cpuLimited = typeof (wrangler.limits as { cpu_ms?: unknown } | undefined)?.cpu_ms === "number";
  const hedge =
    "These rate limits are approximate: the platform counts them per location, not globally" +
    (failsOpen ? ", and the Worker lets a request through when its limiter faults" : "") +
    "." +
    (cpuLimited
      ? " Separately, the Worker's CPU limit (limits.cpu_ms in wrangler.jsonc) can end a request with the platform's own 5xx, which this contract does not describe."
      : "");

  // The shapes the refusals share, from the core's own output.
  const sampleDiagnostic = hostedDiagnostic(core.diagnosticToJson("", core.rateLimited("/", 1, 1)));
  // A failed lint has error_kind. Only fields also present on a passing plan are unconditional.
  const sampleReport = core.lintReport("");
  const passingReport = core.lintReport('plan "OK" {}');
  const typed = (o: object): Record<string, Json> =>
    Object.fromEntries(
      Object.entries(o).map(([k, v]): [string, Json] => [
        k,
        k === "diagnostics"
          ? { type: "array", items: { $ref: DIAGNOSTIC_REF } }
          : { type: Array.isArray(v) ? "array" : typeof v },
      ]),
    );

  return {
    openapi: "3.1.0",
    info: {
      title: "ArchLang hosted HTTP routes",
      version: "1",
      description:
        `The routes the hosted ArchLang server answers at ${origin}, for a client that sends HTTP without an MCP client. ` +
        `Generated from the Worker's source (packages/mcp-worker/src/app.ts and the entry wrapper in scripts/build.mjs; its caps in src/limits.ts${ownLimits.size > 0 ? `, and ${[...ownLimits.keys()].sort().join(", ")} in app.ts` : ""}; its rate bindings in wrangler.jsonc), ` +
        "it states only what that code does. The rate limits are the Workers rate-limiting bindings the repository declares. " +
        `${hedge} ` +
        "A zone firewall rule outside the repository also guards the host; a request it blocks gets Cloudflare's own reply, which this contract does not describe.",
    },
    servers: [{ url: origin }],
    "x-archlang-unknown-path": brief(unknown),
    "x-archlang-limits": Object.fromEntries(
      [...limitsUsed].sort().map((n) => {
        const own = ownLimits.get(n);
        if (own) return [n, own];
        const v = r.limits[n];
        if (typeof v !== "number") throw new Error(`gen-http-contract: ${n} is not a number in src/limits.ts`);
        return [n, { value: v, ...(docs.has(n) ? { description: docs.get(n)! } : {}) }];
      }),
    ),
    "x-archlang-rate-limits": rates,
    paths,
    components: {
      schemas: {
        Diagnostic: {
          type: "object",
          description:
            "A diagnostic as the core's diagnosticToJson writes it, its fix worded for the hosted server; a diagnostic of a plan can carry more keys. The codes: https://archlang.uk/errors",
          properties: typed(sampleDiagnostic),
          additionalProperties: true,
        },
        LintReport: {
          type: "object",
          description: "The document `archlang lint --json` prints for the same source and options.",
          properties: typed(sampleReport),
          required: Object.keys(sampleReport).filter((key) => Object.hasOwn(passingReport, key)),
          additionalProperties: true,
        },
      },
    },
  };
}

/** The file's bytes; an internal id left in any text stops it (`internalIdPattern`). */
export function renderContract(
  contract: Record<string, Json>,
  internalId: RegExp = internalIdPattern(read(IDS_PATH)),
): string {
  const text = `${JSON.stringify(contract, null, 2)}\n`;
  const leak = internalId.exec(text);
  if (leak) throw new Error(`gen-http-contract: the public contract would name ${leak[0]}; reword its source comment`);
  return text;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  writeFileSync(resolve(REPO, CONTRACT_PATH), renderContract(buildContract(readInputs())));
  console.log(`wrote ${CONTRACT_PATH}`);
}
