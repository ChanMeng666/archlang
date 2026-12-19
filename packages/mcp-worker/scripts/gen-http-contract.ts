/**
 * Generate `packages/mcp-worker/http-contract.openapi.json`: the hosted Worker's HTTP routes as an
 * OpenAPI 3.1 document, for a client author who sends HTTP to `mcp.archlang.uk` without an MCP
 * client (card AF49, ruling RM-D304). Run with `npm run gen:mcp-http-contract`; the docs site
 * serves the file at `/mcp-http.openapi.json` (`docs-site/sync-docs.mjs`, `ROOT_COPIES`).
 *
 * Nothing in it is retyped. The routes are read from `route()` in `src/app.ts` as written, its
 * `if` branches in order, with no route table: a branch's `url.pathname` comparison is a path, a
 * path parser (`parseSvgPath`) gives its templates from its own patterns and names their parameters
 * by calling it, and the handler a branch calls is walked, with every function of the file it
 * reaches, for each reply it returns: the status, the headers it sets, the body's shape, and the
 * method or path parameter its `if` guards on. The methods are what each handler's 405 sets in
 * `allow` (or what an inline branch tests), the request parameters what `checkRequest` reads and
 * checks, the caps the `src/limits.ts` constants the route's code reads (described by their own
 * doc comments), the rate limits the Workers bindings the route charges, with the numbers
 * `wrangler.jsonc` declares for them, and the codes, messages and diagnostic keys are what the
 * core's own functions return. A reply this walk cannot read stops the generator with its line,
 * rather than leaving the reply out. Only the headings and the sentences that join these are
 * written here.
 *
 * Why OpenAPI and not a smaller JSON of our own (the card's comparison): the reader is a client
 * author, and OpenAPI is what their tools read (client generators, request builders, mock
 * servers), so they need neither our format nor an SDK; it states methods, parameters, statuses,
 * headers and body schemas natively, and its schemas are JSON Schema 2020-12, the dialect of
 * `plan.schema.json`. What it has no field for (a rate binding, a byte cap, the status of an
 * unlisted method or path) sits in `x-archlang-*` extensions, which OpenAPI provides for exactly
 * that. It is the larger file (about 51 KB as written, 5 KB gzipped, where a sketch of our own with
 * routes, methods, statuses, caps and rates alone was 6 KB, 1 KB gzipped), but it is a static file
 * on the docs site, not part of the metered Worker's bundle, so size did not decide it.
 *
 * `packages/mcp-worker/test/http-contract.test.ts` regenerates it in memory and compares it with
 * the committed file, and drives the Worker with requests built from it; `check:drift` runs it too.
 * Runs from source under tsx with `packages/mcp/scripts/tsconfig.gen.json`, so it needs no build.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as core from "@chanmeng666/archlang";
import ts from "typescript";
import { parseSvgPath } from "../src/app.js";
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
  /** `packages/mcp-worker/src/limits.ts`, read for each constant's doc comment. */
  limitsSource: string;
  /** The values of `src/limits.ts`'s exports. */
  limits: Readonly<Record<string, unknown>>;
  /** `packages/mcp-worker/wrangler.jsonc`. */
  wrangler: string;
  /** `packages/mcp/server.json`, whose remote names the host. */
  serverJson: string;
}

/** The inputs as the repository holds them. */
export function readInputs(): ContractInputs {
  return {
    app: read("packages/mcp-worker/src/app.ts"),
    limitsSource: read("packages/mcp-worker/src/limits.ts"),
    limits: limitsModule as Record<string, unknown>,
    wrangler: read("packages/mcp-worker/wrangler.jsonc"),
    serverJson: read("packages/mcp/server.json"),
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

/**
 * A card or ruling id of this repository's plans (`CR10`, `RM1.6b`, `RM-D304`): the contract is
 * public, and a reader outside the repository cannot follow one, so none may appear in it.
 */
export const INTERNAL_ID = /\b(?:RM|AF|CR|SR|PS|TR|BW|DS|EMB|HX|ST|FS)[-\d.]+/;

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
  headers: Record<string, string | null>;
  /** The diagnostic code the body carries, when it is a refusal of the core's. */
  code?: string;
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

class Reader {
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
    if (!ts.isCallExpression(e)) return undefined;
    const name = calleeName(e);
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

  /** The JSON Schema of a reply body as the source writes it (`{}` where it states no shape). */
  schema(expr: ts.Expression, bind: Bind = new Map()): Schema {
    const e = sub(strip(expr), bind);
    if (ts.isTemplateExpression(e)) return { type: "string" };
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
      const items = e.elements.map((x) => this.schema(x, bind));
      const one = new Set(items.map((s) => JSON.stringify(s)));
      return { type: "array", ...(one.size === 1 ? { items: items[0]! } : {}) };
    }
    if (ts.isPropertyAccessExpression(e) && e.name.text === "message" && this.refusal(e.expression, bind))
      return { type: "string" };
    if (ts.isCallExpression(e)) {
      const name = calleeName(e);
      const callee = strip(e.expression);
      // `list.map((d) => …)`: an array of what the callback returns.
      if (ts.isPropertyAccessExpression(callee) && callee.name.text === "map" && e.arguments.length === 1) {
        const cb = strip(e.arguments[0]!);
        if (ts.isArrowFunction(cb) && !ts.isBlock(cb.body)) return { type: "array", items: this.schema(cb.body, bind) };
      }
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
      return {};
    }
    // A stated string is a string (the reply's description quotes it); any other stated value is itself.
    const v = this.value(e);
    if (typeof v === "string") return { type: "string" };
    if (v !== undefined) return { const: v as Json };
    return {};
  }

  /** The description a reply body states: an `error` text, a JSON-RPC message, or a refusal's code and message. */
  describe(body: ts.Expression | undefined, bind: Bind = new Map()): { text?: string; code?: string } {
    if (!body) return {};
    const e = sub(strip(body), bind);
    const refused = (r: { code: string; message: string }) => ({ text: `${r.code}: ${r.message}`, code: r.code });
    if (ts.isObjectLiteralExpression(e)) {
      for (const p of e.properties) {
        if (!ts.isPropertyAssignment(p) || !ts.isIdentifier(p.name)) continue;
        if (p.name.text !== "error" && p.name.text !== "message") continue;
        const t = this.text(p.initializer);
        if (t !== undefined) return { text: t };
        const inner = strip(p.initializer);
        if (ts.isObjectLiteralExpression(inner)) return this.describe(inner, bind);
        if (ts.isPropertyAccessExpression(inner)) {
          const r = this.refusal(inner.expression, bind);
          if (r) return refused(r);
        }
      }
      return {};
    }
    if (ts.isCallExpression(e) && e.arguments[0]) {
      // A function of this file around one diagnostic (`envelope(d)`): that diagnostic.
      const local = this.src.fns.get(calleeName(e) ?? "");
      const r = local ? this.refusal(e.arguments[0], bind) : undefined;
      if (r) return refused(r);
    }
    return {};
  }

  /** The header names (and stated values) of a headers object, the `CORS` spread left out. */
  headers(e: ts.Expression | undefined): Record<string, string | null> {
    const out: Record<string, string | null> = {};
    if (!e) return out;
    e = strip(e);
    if (ts.isIdentifier(e)) {
      if (e.text === "CORS") return out;
      const init = declOf(e);
      return init ? this.headers(init) : out;
    }
    if (ts.isConditionalExpression(e)) return { ...this.headers(e.whenTrue), ...this.headers(e.whenFalse) };
    if (!ts.isObjectLiteralExpression(e)) return out;
    for (const p of e.properties) {
      if (ts.isSpreadAssignment(p)) Object.assign(out, this.headers(p.expression));
      else if (ts.isPropertyAssignment(p) && (ts.isStringLiteral(p.name) || ts.isIdentifier(p.name))) {
        const v = this.value(p.initializer);
        out[p.name.text] = typeof v === "string" ? v : null;
      } else if (ts.isShorthandPropertyAssignment(p)) out[p.name.text] = null;
    }
    return out;
  }

  /** The `content-type` a headers object sets, through its spreads. */
  contentType(e: ts.Expression | undefined): string | undefined {
    const v = this.headersWithCors(e)["content-type"];
    return typeof v === "string" ? v : undefined;
  }

  private headersWithCors(e: ts.Expression | undefined): Record<string, string | null> {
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
    headers: Record<string, string | null>,
    contentType: string | undefined,
  ): Reply {
    const bodyless = !body || strip(body).kind === ts.SyntaxKind.NullKeyword;
    const d = this.describe(body);
    let schema: Schema | undefined;
    if (!bodyless) {
      schema = this.schema(body!);
      if (!contentType?.includes("json") && Object.keys(schema).length === 0) schema = { type: "string" };
    }
    return {
      status,
      needs: [],
      headers,
      ...(bodyless ? {} : { contentType, schema }),
      ...(d.text !== undefined ? { description: d.text } : {}),
      ...(d.code !== undefined ? { code: d.code } : {}),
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
      let headers: ts.Expression | undefined;
      for (const p of i.properties) {
        const name = p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) ? p.name.text : undefined;
        const v = ts.isPropertyAssignment(p) ? p.initializer : ts.isShorthandPropertyAssignment(p) ? p.name : undefined;
        if (name === "status" && v) {
          const s = this.value(v);
          if (typeof s === "number") status = s;
          // `status: res.status`: the reply of something outside this file, sent on.
          else if (ts.isPropertyAccessExpression(strip(v))) status = "passthrough";
          else this.src.fail(p, "a status this generator cannot read");
        }
        if (name === "headers" && v) headers = v;
      }
      return [this.site(status, body, this.headers(headers), this.contentType(headers))];
    }
    if (ts.isIdentifier(e)) {
      const init = declOf(e);
      if (!init) this.src.fail(e, `a returned ${e.text} this generator cannot trace`);
      return this.reply(init, params, stack);
    }
    if (ts.isCallExpression(e)) {
      const name = calleeName(e);
      // A method of an object from outside this file (`transport.handleRequest`): its reply, sent on.
      if (ts.isPropertyAccessExpression(strip(e.expression)))
        return [{ status: "passthrough", needs: [], headers: {} }];
      if (name === "jsonResponse") {
        const [body, status, extra] = e.arguments;
        if (!body || !status) this.src.fail(e, "a jsonResponse without its body and status");
        const s = strip(status);
        // `jsonResponse(x.body, x.status)`: x is one of the records a function of this file returns.
        if (ts.isPropertyAccessExpression(s) && ts.isIdentifier(s.expression)) return this.records(s.expression, extra);
        const v = this.value(status);
        if (typeof v !== "number") this.src.fail(e, "a jsonResponse status this generator cannot read");
        return [this.site(v, body, this.headers(extra), this.jsonType(e))];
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

  /** The `{ status, body }` records the function that made `x` returns, one reply each. */
  private records(x: ts.Identifier, extra: ts.Expression | undefined): Reply[] {
    const init = declOf(x);
    const call = init ? strip(init) : undefined;
    const from = call && ts.isCallExpression(call) ? calleeName(call) : undefined;
    if (!from) this.src.fail(x, "a status record this generator cannot trace");
    const recFn = this.src.fn(from, x);
    const out: Reply[] = [];
    walk(recFn.body!, (n) => {
      if (!ts.isReturnStatement(n) || !n.expression) return;
      const lit = strip(n.expression);
      if (!ts.isObjectLiteralExpression(lit)) return;
      const prop = (k: string) =>
        lit.properties.find(
          (p): p is ts.PropertyAssignment => ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === k,
        );
      const st = prop("status");
      const b = prop("body");
      if (!st || !b) return;
      const v = this.value(st.initializer);
      if (typeof v !== "number") this.src.fail(st, "a status this generator cannot read");
      out.push(this.site(v, b.initializer, this.headers(extra), this.jsonType(x)));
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

function readRoutes(r: Reader): { routes: Route[]; unknown: Reply; fault: Reply[] } {
  const src: Source = r.src;
  const route = src.fn("route", src.sf);
  const tryStmt = (route.body as ts.Block).statements.find(ts.isTryStatement);
  if (!tryStmt) src.fail(route, "route() without its try block");
  const routes: Route[] = [];
  const parsers = new Map<string, ts.FunctionLikeDeclaration>();
  let unknown: Reply[] | undefined;
  for (const st of tryStmt.tryBlock.statements) {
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
      // The one path parser this generator can call; another would have to be imported here.
      if (!src.exported.has(pname) || pname !== "parseSvgPath")
        src.fail(parser, `the path parser ${pname} is not the one this generator calls`);
      templates = parserTemplates(src, parser, parseSvgPath);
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
      if (!other || !allow) src.fail(handler, "a handler whose 405 states no allow header");
      methods = allow
        .split(",")
        .map((m) => m.trim())
        .filter((m) => m !== "OPTIONS");
    } else {
      if (c.methods.length === 0) src.fail(st, "an inline route() branch that tests no method");
      methods = c.methods;
    }
    routes.push({
      templates,
      methods,
      ...(handler ? { handler } : {}),
      ...(parser ? { parser } : {}),
      other: other ?? { status: 0, needs: [], headers: {} },
      replies: replies.filter((x) => !x.otherMethods),
      branch: st,
    });
  }
  if (unknown?.length !== 1) src.fail(route, "route() without one reply for an unknown path");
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
          if (k !== undefined) query.set(k, left.text);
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
      if (k !== undefined) query.set(k, n.name.text);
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
  const queryParams: Json[] = [...query].map(([key, variable]) => {
    const lits = compared.get(variable);
    const schema: Schema = lits ? { type: "string", enum: [...lits] } : field(variable);
    if (schema.type === undefined) schema.type = "string";
    return { name: key, in: "query", required: false, schema };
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
  return { jsonType, properties, required, queryParams, textField };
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
  for (const f of fns) {
    if (f === addressOf) continue; // the rate key, stated with the rate below
    walk(
      f,
      (n) => {
        if (ts.isIdentifier(n) && src.imports.get(n.text) === "./limits.js") limitNames.add(n.text);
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
  const limits = [...limitNames].filter((n) => !rateArgs.has(n)).sort();
  return { limits, rate, maxItems, pattern, maxLength, reqHeaders, requestFn };
}

// ---------------------------------------------------------------------------
// the document
// ---------------------------------------------------------------------------

const OPERATION_METHODS = ["get", "head", "post", "options"] as const;

const operationId = (method: string, path: string): string =>
  method.toLowerCase() +
  (path
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join("") || "Root");

/** The route table in the doc comment that opens `app.ts`: `METHOD /path   what it answers`, by path shape. */
function headerTable(src: Source): Map<string, { method: string; text: string }> {
  const first = src.sf.statements[0]!;
  const ranges = ts.getLeadingCommentRanges(src.sf.text, first.getFullStart()) ?? [];
  const out = new Map<string, { method: string; text: string }>();
  for (const range of ranges)
    for (const line of src.sf.text.slice(range.pos, range.end).split("\n")) {
      const m = /^\s*\*\s+([A-Z]+)\s+(\/\S*)\s{2,}(\S.*)$/.exec(line);
      if (m) out.set(m[2]!.replace(/<[^>]+>/g, "{}"), { method: m[1]!, text: publicText(m[3]!) });
    }
  return out;
}

/** The replies of one status, as one OpenAPI response. */
function response(status: number, rs: Reply[], bodies: boolean): Schema {
  const texts = [...new Set(rs.map((x) => x.description).filter((t): t is string => t !== undefined))];
  const headers: Record<string, Json> = {};
  for (const x of rs)
    for (const [k, v] of Object.entries(x.headers)) {
      if (k === "content-type") continue;
      headers[k] = v === null ? { schema: { type: "string" } } : { schema: { type: "string", const: v } };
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
  const codes = [...new Set(rs.map((x) => x.code).filter((c): c is string => c !== undefined))];
  return {
    description: texts.length > 0 ? texts.join(" Or: ") : (REASON[status] ?? String(status)),
    ...(Object.keys(headers).length > 0 ? { headers } : {}),
    ...(Object.keys(content).length > 0 ? { content } : {}),
    ...(codes.length > 0 ? { "x-archlang-codes": codes } : {}),
  };
}

/** A reply as the `x-archlang-*` extensions state one: status, headers, content type. */
const brief = (x: Reply): Record<string, Json> => ({
  status: x.status as number,
  ...(x.headers.allow ? { allow: x.headers.allow } : {}),
  ...(x.contentType ? { contentType: x.contentType } : {}),
  ...(x.description !== undefined ? { description: x.description } : {}),
  ...(x.schema ? { schema: x.schema } : {}),
});

/** The contract as data. */
export function buildContract(inputs: ContractInputs): Record<string, Json> {
  const src: Source = new Source("app.ts", inputs.app);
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
          const schema: Schema = { type: "string" };
          const tested = needs.pattern.get(p);
          if (tested !== undefined) schema.pattern = tested;
          if (needs.maxLength.has(p)) schema.maxLength = needs.maxLength.get(p)!;
          return {
            name: p,
            in: "path",
            required: true,
            schema,
            ...(suffix && i === t.params.length - 1
              ? { description: `May end in \`${suffix}\`, which is dropped before the checks.` }
              : {}),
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
        const responses: Record<string, Json> = {};
        for (const s of [...statuses.keys()].sort((a, b) => a - b))
          responses[String(s)] = response(s, statuses.get(s)!, M !== "HEAD");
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
              "text/plain": { schema: { type: "string" } },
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
        if (needs.rate.length > 0) {
          op["x-archlang-rate-limit"] = needs.rate.map((x) => x.binding as string).join(", ");
          for (const x of needs.rate)
            rates[x.binding as string] = Object.fromEntries(Object.entries(x).filter(([k]) => k !== "binding")) as Json;
        }
        if (passthrough)
          op["x-archlang-passthrough"] =
            "Any other reply is the MCP Streamable HTTP transport's own (a request it refuses gets the transport's status), sent on unchanged.";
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

  // The shapes the refusals share, from the core's own output.
  const sampleDiagnostic = hostedDiagnostic(core.diagnosticToJson("", core.rateLimited("/", 1, 1)));
  const sampleReport = core.lintReport("");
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
        "Generated from the Worker's source (packages/mcp-worker/src/app.ts; its caps in src/limits.ts; its rate bindings in wrangler.jsonc), " +
        "it states only what that code does. The rate limits are the Workers rate-limiting bindings the repository declares. " +
        "A zone firewall rule outside the repository also guards the host; a request it blocks gets Cloudflare's own reply, which this contract does not describe.",
    },
    servers: [{ url: origin }],
    "x-archlang-unknown-path": brief(unknown),
    "x-archlang-limits": Object.fromEntries(
      [...limitsUsed].sort().map((n) => {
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
          required: Object.keys(sampleReport),
          additionalProperties: true,
        },
      },
    },
  };
}

/** The file's bytes; an internal id left in any text stops it (`INTERNAL_ID`). */
export function renderContract(contract: Record<string, Json>): string {
  const text = `${JSON.stringify(contract, null, 2)}\n`;
  const leak = INTERNAL_ID.exec(text);
  if (leak) throw new Error(`gen-http-contract: the public contract would name ${leak[0]}; reword its source comment`);
  return text;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  writeFileSync(resolve(REPO, CONTRACT_PATH), renderContract(buildContract(readInputs())));
  console.log(`wrote ${CONTRACT_PATH}`);
}
