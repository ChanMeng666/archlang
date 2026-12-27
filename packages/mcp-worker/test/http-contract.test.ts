/**
 * The hosted Worker's HTTP contract (card AF49): `http-contract.openapi.json`, the OpenAPI document
 * `npm run gen:mcp-http-contract` derives from `src/app.ts`, `src/limits.ts` and `wrangler.jsonc`.
 *
 * - **Drift.** The committed file is exactly what the generator derives now (`check:drift` runs it
 *   too), and the docs site serves it (`docs-site/sync-docs.mjs`, `ROOT_COPIES`).
 * - **Red on change.** A route, a cap, a rate or a refusal's status or shape changed in the source,
 *   in memory, changes the contract or stops the generator: an edit that is not regenerated fails
 *   the drift test above.
 * - **Requests built from it.** Each status the contract states for each route and method, 405, 413,
 *   429 and an unknown lint profile among them, is what the Worker answers, driven the way the
 *   platform drives it (`fetch(Request, env, ctx)` on `src/app.ts`), to a request built from what
 *   the contract says (its caps, its parameter patterns and enums, its rate bindings, its `allow`,
 *   the `Accept` its `/mcp` transport requires, the Worker variable whose absence sends a 404);
 *   a status the contract states with no request here fails. Only the 500 has none: it is the
 *   Worker's own fault, never a reply to an input. Where the runtime cannot inflate (no
 *   `deflate-raw`), exactly the statuses whose only requests inflate are left unexercised.
 * - **A client that reads only the contract** completes a check and tells a rate refusal from it,
 *   and, from a clean report on a draft whose `keep` is broken, cannot conclude that its
 *   requirements are met: the report's scope header and the contract say what it left out (card AF50).
 */
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { describe, expect, it } from "vitest";
import { encodePlanHash } from "../../../src/cli/share-codec.mjs";
import { sha256 } from "../../../test/helpers/digest.js";
import { CHECK_SCOPE, FRESH, IMMUTABLE, makeWorker } from "../src/app.js";
import { resourcePaths } from "../scripts/resource-paths.mjs";
import {
  buildContract,
  CONTRACT_PATH,
  CONTRACT_ROUTE,
  type ContractInputs,
  firstClause,
  IDS_PATH,
  publicText,
  readInputs,
  renderContract,
} from "../scripts/gen-http-contract.js";
import { KEEP_SHORT } from "./keep-short.js";

// Node 18 has no global `crypto`, which the MCP transport and the /svg/ ETag use (as in worker.test.ts).
if (!(globalThis as { crypto?: unknown }).crypto) {
  Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
}

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..", "..");
const read = (rel: string) => readFileSync(join(REPO, rel), "utf8").replace(/\r\n/g, "\n");

// The contract read as untyped JSON, as a client would read it.
type Doc = Record<string, any>;
const contract = JSON.parse(read(CONTRACT_PATH)) as Doc;

const paths = resourcePaths(read("packages/mcp/src/server.ts"));
const resources = Object.fromEntries(Object.entries(paths).map(([n, rel]) => [n, read(rel)])) as never;
const RV = "0.0.0-test";
const worker = makeWorker({ resources, viewerHtml: "<!doctype html>", version: RV, renderVersion: RV });
const ctx = { waitUntil: () => {} };
const ORIGIN = "https://mcp.test";
const exhausted: RateLimit = { limit: async () => ({ success: false }) };

const TINY = 'plan "Smoke" {\n  room at (0,0) size 4000x3000 label "Room"\n}\n';
const BROKEN = 'plan "Bad" { room at (0,0) size 0x0 }';
/** Two storeys, levels 1 and 2: what a path that names a level is asked for. */
const STOREYS =
  'plan "Two" {\n  level 1 { room at (0,0) size 4000x3000 label "Hall" }\n  level 2 { room at (0,0) size 4000x3000 label "Loft" }\n}\n';

const HAS_DEFLATE_RAW = (() => {
  try {
    new DecompressionStream("deflate-raw");
    return true;
  } catch {
    return false;
  }
})();

describe("the committed contract", () => {
  it("is what the generator derives from the source now (refresh: npm run gen:mcp-http-contract)", () => {
    expect(read(CONTRACT_PATH)).toBe(renderContract(buildContract(readInputs())));
  }, 30_000);

  it("is served by the docs site at its route", () => {
    expect(read("docs-site/sync-docs.mjs")).toContain(`["${CONTRACT_PATH}", "${CONTRACT_ROUTE.slice(1)}"]`);
  });

  it("is OpenAPI 3.1 naming the hosted origin, and states no limit the repository does not bind", () => {
    expect(contract.openapi).toBe("3.1.0");
    const remote = JSON.parse(read("packages/mcp/server.json")).remotes[0].url as string;
    expect(contract.servers).toEqual([{ url: new URL(remote).origin }]);
    const wrangler = JSON.parse(read("packages/mcp-worker/wrangler.jsonc").replace(/^\s*\/\/.*$/gm, ""));
    const bound = Object.fromEntries(
      (wrangler.ratelimits as Array<{ name: string; simple: { limit: number; period: number } }>).map((b) => [
        b.name,
        b.simple,
      ]),
    );
    for (const [name, rate] of Object.entries(contract["x-archlang-rate-limits"] as Doc))
      expect({ limit: rate.limit, period: rate.periodSeconds }, name).toEqual(bound[name]);
    expect(contract.info.description).toMatch(/firewall rule outside the repository/);
  });
});

describe("the contract is public: it names no card or ruling id", () => {
  // Read from the id registry here, not imported from the generator, so a narrowed pattern there
  // cannot pass this: every registered prefix, followed by any separator and a digit.
  const prefixes = [...new Set([...read(IDS_PATH).matchAll(/^\| `([A-Z][A-Za-z]*)` \|/gm)].map((m) => m[1]!))].sort(
    (a, b) => b.length - a.length,
  );
  const ID = new RegExp(`\\b(?:${prefixes.join("|")})(?:[-.]?[A-Z]?)\\d`);

  it("the registry's prefixes are read (a renamed table would leave none)", () => {
    expect(prefixes).toEqual(expect.arrayContaining(["RM", "AF", "CR", "HX", "EMB"]));
    for (const id of ["CR10", "RM1.6b", "RM-D304", "HX.3", "PS-F1", "EMB.2"]) expect(id).toMatch(ID);
  });

  it("the committed file holds none, nor the internal shorthand for the file reader", () => {
    expect(ID.exec(read(CONTRACT_PATH))?.[0]).toBeUndefined();
    expect(read(CONTRACT_PATH)).not.toMatch(/\bWorld\b/);
  });

  it("a cited card or ruling is dropped from the prose the generator reads", () => {
    expect(publicText("a plan linted: the `arch lint --json` document (card CR10)")).toBe(
      "a plan linted: the `arch lint --json` document",
    );
    expect(publicText("the same keys; `rule` on each warning a ruleset number drives, card RM1.6b). Next.")).toBe(
      "the same keys; `rule` on each warning a ruleset number drives). Next.",
    );
    expect(publicText("the spend bound (ADR 0026) holds")).toBe("the spend bound holds");
  });

  it("an id the filter does not drop stops the generator", () => {
    const base = readInputs();
    const app = base.app.replace(
      " *   GET  /                      the `read_me` text",
      // In the summary's first clause: the rest of a line is not copied into the contract.
      " *   GET  /                      the `read_me` text (see CR10)",
    );
    expect(app).not.toBe(base.app);
    expect(() => renderContract(buildContract({ ...base, app }))).toThrow(/would name CR10/);
  }, 30_000);
});

describe("a change to a route, a cap, a rate or a refusal does not pass unregenerated", () => {
  const base = readInputs();
  const derived = (over: Partial<ContractInputs>) => renderContract(buildContract({ ...base, ...over }));
  const now = derived({});
  const edit = (from: string, to: string): Partial<ContractInputs> => {
    expect(base.app.split(from).length, from).toBe(2);
    return { app: base.app.replace(from, to) };
  };

  it("derives the build header on every POST /mcp status from the upload wrapper", () => {
    const header = "x-archlang-worker-build";
    const paths = JSON.parse(now).paths;
    for (const res of Object.values(paths["/mcp"].post.responses) as Doc[]) {
      expect(res.headers?.[header]?.schema).toEqual({ type: "string", pattern: "^[0-9a-f]{64}$" });
    }
    expect(JSON.stringify(paths["/mcp"].options)).not.toContain(header);
    expect(JSON.stringify(paths["/check"])).not.toContain(header);
    const renamed = derived({ build: base.build.replace(header, "x-archlang-other-build") });
    expect(renamed).toContain("x-archlang-other-build");
    expect(renamed).not.toContain(header);
    expect(() => derived({ build: base.build.replace('req.method === "POST"', 'req.method === "GET"') })).toThrow(
      /build header/,
    );
  });

  it("describes the lint refusal kind without requiring it on successful reports", () => {
    const schema = JSON.parse(now).components.schemas.LintReport;
    expect(schema.properties.error_kind).toEqual({ type: "string" });
    expect(schema.required).toEqual(["summary", "ok", "strict", "diagnostics"]);
  });

  it("a refusal's status, its body or its headers", () => {
    // Each edit is one the Worker could ship; each moves the contract.
    for (const over of [
      edit(
        'jsonResponse({ ok: false, error: "use POST" }, 405,',
        'jsonResponse({ ok: false, message: "use POST" }, 405,',
      ),
      edit(
        'rateLimited("/check", CHECK_PER_PERIOD, RATE_PERIOD_SECONDS);\n    return jsonResponse(envelope(d), 429,',
        'rateLimited("/check", CHECK_PER_PERIOD, RATE_PERIOD_SECONDS);\n    return jsonResponse(envelope(d), 503,',
      ),
      edit(
        '{ status: 400, body: { ok: false, error: "strict must be true or false" } }',
        '{ status: 422, body: { ok: false, error: "strict must be true or false" } }',
      ),
      // The image route's 405 and the DXF route's are the same words: each is edited where its handler starts.
      edit(
        '{ allow: "GET, HEAD" });\n  const head = req.method === "HEAD";\n  const bodyless = (res: Response) => (head ? new Response(null, res) : res);\n  const { payload, pinned } = path;',
        '{ allow: "GET, HEAD, OPTIONS" });\n  const head = req.method === "HEAD";\n  const bodyless = (res: Response) => (head ? new Response(null, res) : res);\n  const { payload, pinned } = path;',
      ),
      edit(
        '{ allow: "GET, HEAD" });\n  const head = req.method === "HEAD";\n  const bodyless = (res: Response) => (head ? new Response(null, res) : res);\n  const { payload, pinned, level } = path;',
        '{ allow: "GET, HEAD, OPTIONS" });\n  const head = req.method === "HEAD";\n  const bodyless = (res: Response) => (head ? new Response(null, res) : res);\n  const { payload, pinned, level } = path;',
      ),
      edit('"content-type": DXF_CONTENT_TYPE,', '"content-type": "image/vnd.dxf",'),
      edit("{ status: 202, headers: CORS }", "{ status: 200, headers: CORS }"),
    ])
      expect(derived(over)).not.toBe(now);
  }, 30_000);

  it("a header set from a constant states its value and doc comment, or the generator stops", () => {
    const header = '"x-archlang-check-scope": CHECK_SCOPE,';
    const declared = 'export const CHECK_SCOPE = "';
    // Read: the value and the constant's doc comment, on the 200 that sets it.
    const stated = JSON.parse(now).paths["/check"].post.responses["200"].headers["x-archlang-check-scope"];
    expect(stated.schema.const).toBe(CHECK_SCOPE);
    expect(stated.description).toMatch(/^What a `\/check` report vouches for/);
    // Imported from another file: neither its value nor its comment is read here.
    expect(() => derived(edit(header, '"x-archlang-check-scope": BODY_CAP_BYTES,'))).toThrow(
      /x-archlang-check-scope header is set from BODY_CAP_BYTES, imported from \.\/limits\.js/,
    );
    // A value the generator cannot read.
    expect(() => derived(edit(declared, 'export const CHECK_SCOPE = ["checked=lint"].join("") + "'))).toThrow(
      /set from CHECK_SCOPE, a value this generator cannot read/,
    );
    // No doc comment: the header would lose its description.
    const doc = base.app.slice(
      base.app.indexOf("/**\n * What a `/check` report vouches for"),
      base.app.indexOf(declared),
    );
    expect(doc.startsWith("/**") && doc.trimEnd().endsWith("*/")).toBe(true);
    expect(() => derived(edit(doc, ""))).toThrow(/set from CHECK_SCOPE, which has no doc comment/);
  }, 30_000);

  it("a cap or a rate", () => {
    expect(
      derived({ limits: { ...base.limits, BODY_CAP_BYTES: (base.limits.BODY_CAP_BYTES as number) + 1 } }),
    ).not.toBe(now);
    expect(derived({ limits: { ...base.limits, MAX_BATCH_MESSAGES: 9 } })).not.toBe(now);
    // The nesting depth a tool argument may have, declared in app.ts itself: its value moves the contract.
    const deeper = JSON.parse(
      derived(edit("export const MAX_ARGUMENT_DEPTH = 64;", "export const MAX_ARGUMENT_DEPTH = 65;")),
    );
    expect(deeper["x-archlang-limits"].MAX_ARGUMENT_DEPTH.value).toBe(65);
    expect(deeper.paths["/mcp"].post["x-archlang-limits"]).toContain("MAX_ARGUMENT_DEPTH");
    // A binding whose number the code's own refusal does not state stops the generator.
    expect(() =>
      derived({
        wrangler: base.wrangler.replace(
          '"limit": 600, "period": 60 } },\n    { "name": "RATE_SVG"',
          '"limit": 601, "period": 60 } },\n    { "name": "RATE_SVG"',
        ),
      }),
    ).toThrow(/RATE_MCP binds 601/);
  }, 30_000);

  it("a route added, removed or renamed", () => {
    // A path route() answers that the route table does not list, or the reverse, stops the generator.
    expect(() => derived(edit('if (url.pathname === "/check")', 'if (url.pathname === "/lint")'))).toThrow(
      /\/lint has no line/,
    );
    expect(() =>
      derived(edit('    if (url.pathname === "/check") return await handleCheck(req, url, env);\n', "")),
    ).toThrow(/lists \/check, which route\(\) does not answer/);
    // With its line, a new route is in the contract.
    const added = derived({
      app: base.app
        .replace(" *   POST /check  ", " *   POST /lint                  linted again\n *   POST /check  ")
        .replace(
          '    if (url.pathname === "/check")',
          '    if (url.pathname === "/lint") return await handleCheck(req, url, env);\n    if (url.pathname === "/check")',
        ),
    });
    expect(JSON.parse(added).paths["/lint"].post.operationId).toBe("postLint");
  }, 30_000);

  it("a reply the generator cannot read stops it rather than leaving the reply out", () => {
    expect(() =>
      derived(edit('return jsonResponse({ ok: false, error: "use POST" }, 405,', "return somewhereElse(405,")),
    ).toThrow(/somewhereElse, which this file does not define/);
  }, 30_000);

  it("a return of a record function it cannot read as a record, or an unguarded record reply, stops it", () => {
    expect(() =>
      derived(
        edit(
          'return { status: 400, body: { ok: false, error: "strict must be true or false" } };',
          'return refuse("strict must be true or false");',
        ),
      ),
    ).toThrow(/cannot read as a record/);
    // The key that tells a record from the request the caller goes on with must guard the reply.
    expect(() => derived(edit('if ("status" in ask) {', "if (ask) {"))).toThrow(/not guarded by "status" in ask/);
  }, 30_000);

  it("a body it cannot read stops it; the one value stated as any JSON is one the code types unknown", () => {
    expect(() =>
      derived(
        edit(
          'jsonResponse({ ok: false, error: "use POST" }, 405,',
          "jsonResponse({ ok: false, error: reason() }, 405,",
        ),
      ),
    ).toThrow(/reply body from reason this generator cannot read/);
    // The request's JSON-RPC id, typed `unknown` by the code, is any JSON; typed otherwise, unreadable.
    const refusal = JSON.parse(now).paths["/mcp"].post.responses["200"];
    const own = ownSchema(refusal);
    const shape = own.oneOf.find((x: Doc) => x.type === "object");
    expect(shape.properties.id).toEqual({});
    expect(() => derived(edit("(m as { id?: unknown })?.id", "(m as { id?: number })?.id"))).toThrow(
      /reply body this generator cannot read/,
    );
  }, 30_000);

  it("an inline branch that can fall through states the reply it falls to, and when", () => {
    const at = (text: string) => JSON.parse(text).paths["/.well-known/openai-apps-challenge"];
    for (const m of ["get", "head"])
      expect(at(now)[m].responses["404"]["x-archlang-when-unset"]).toEqual(["OPENAI_APPS_CHALLENGE"]);
    // Answered unconditionally, the branch no longer falls through: no 404 on it.
    const always = at(derived(edit("      if (token)\n        return new Response", "      return new Response")));
    expect(always.get.responses["404"]).toBeUndefined();
    // A condition it cannot state stops it.
    expect(() => derived(edit("      if (token)\n", "      if (token && token.length > 8)\n"))).toThrow(
      /fall-through condition this generator cannot state/,
    );
  }, 30_000);

  it("a fall-through past two guards is sent only while both variables are unset", () => {
    const two = JSON.parse(
      derived(
        edit(
          "      if (token)\n",
          "      const other = env.OTHER_TOKEN;\n      if (other) return new Response(other);\n      if (token)\n",
        ),
      ),
    ).paths["/.well-known/openai-apps-challenge"].get.responses["404"];
    expect(two["x-archlang-when-unset"]).toEqual(["OTHER_TOKEN", "OPENAI_APPS_CHALLENGE"]);
    expect(two.description).toContain("OTHER_TOKEN and OPENAI_APPS_CHALLENGE are all unset or empty");
  }, 30_000);

  it("a list callback's undefined item with no filter after the map stops it", () => {
    expect(() => derived(edit("    .filter((r) => r !== undefined);", ";"))).toThrow(
      /left undefined with no filter after the map/,
    );
  }, 30_000);

  it("the cache lifetimes are the code's own, each on its path", () => {
    const c = JSON.parse(now);
    for (const m of ["get", "head"])
      for (const s of ["200", "304"]) {
        expect(c.paths["/svg/{payload}"][m].responses[s].headers["cache-control"].schema.const).toBe(FRESH);
        expect(c.paths["/v/{pinned}/svg/{payload}"][m].responses[s].headers["cache-control"].schema.const).toBe(
          IMMUTABLE,
        );
        // The pinned copy's location is named on the unpinned path only.
        expect(c.paths["/svg/{payload}"][m].responses[s].headers["content-location"]).toBeDefined();
        expect(c.paths["/v/{pinned}/svg/{payload}"][m].responses[s].headers["content-location"]).toBeUndefined();
      }
  });

  it("the MCP transport's header checks are read from the SDK module the Worker imports", () => {
    const [spec, text] = Object.entries(base.sdk).find(([, t]) => t.includes("handlePostRequest"))!;
    const swap = (from: string, to: string) => {
      expect(text.includes(from), from).toBe(true);
      return derived({ sdk: { ...base.sdk, [spec]: text.split(from).join(to) } });
    };
    expect(JSON.parse(now).paths["/mcp"].post["x-archlang-accept"]).toEqual(["application/json", "text/event-stream"]);
    expect(
      JSON.parse(swap("createJsonErrorResponse(406,", "createJsonErrorResponse(407,")).paths["/mcp"].post.responses[
        "407"
      ],
    ).toBeDefined();
    expect(() =>
      swap(
        "createJsonErrorResponse(415, -32000, 'Unsupported Media Type: Content-Type must be application/json')",
        "createJsonErrorResponse(415, -32000, unsupported)",
      ),
    ).toThrow(/content-type check whose reply this generator cannot read/);
    // The transport's answer is stated under the content type its headers set: no charset now; with
    // the Worker's own type, one entry holding both (anyOf).
    const ok200 = (text: string) => JSON.parse(text).paths["/mcp"].post.responses["200"].content as Doc;
    expect(Object.keys(ok200(now)).sort()).toEqual(["application/json", "application/json; charset=utf-8"]);
    expect(ok200(now)["application/json"].schema["x-archlang-passthrough"]).toBe(true);
    const shared = ok200(
      swap(
        "const headers = {\n                        'Content-Type': 'application/json'\n",
        "const headers = {\n                        'Content-Type': 'application/json; charset=utf-8'\n",
      ),
    );
    expect(Object.keys(shared)).toEqual(["application/json; charset=utf-8"]);
    expect(shared["application/json; charset=utf-8"].schema.anyOf[0]["x-archlang-passthrough"]).toBe(true);
  }, 30_000);

  it("a query parameter is stated as ignored for a JSON body only while the code reads it for a text body only", () => {
    const query = (text: string) =>
      Object.fromEntries(
        (JSON.parse(text).paths["/check"].post.parameters as Doc[]).map((p) => [p.name, p.description]),
      );
    const said = "Read only when the body is not application/json; when it is, this parameter is ignored.";
    expect(query(now)).toEqual({ profile: said, strict: said });
    // `profile` read from the query for both kinds of body: no longer said to be ignored.
    const both = derived(
      edit("  let strict: unknown;\n", '  let strict: unknown;\n  profile = query.get("profile") ?? undefined;\n'),
    );
    expect(query(both)).toEqual({ profile: undefined, strict: said });
  });

  it("a summary is the first clause of its route table line", () => {
    expect(firstClause("a `#z=` payload compiled to `image/svg+xml`, fresh for five minutes")).toBe(
      "a `#z=` payload compiled to `image/svg+xml`",
    );
    expect(firstClause("the token as text; 404 while unset")).toBe("the token as text");
    expect(firstClause("a `a: b` form: more")).toBe("a `a: b` form");
  });
});

/** One request, built from the contract, and the status the contract says it gets. */
interface Case {
  key: string;
  req: Request;
  env?: Env;
  inflate?: boolean;
  check?: (res: Response) => Promise<void> | void;
}

const JSON_TYPE = "application/json";

/**
 * Whether `v` fits schema `s`, for the keywords this contract uses: a minimal structural check (no
 * JSON Schema validator is a dependency here). A `$ref` is not followed; its sibling keywords are.
 */
function fits(s: Doc, v: unknown): boolean {
  if (s.anyOf && !(s.anyOf as Doc[]).some((x) => fits(x, v))) return false;
  if (s.oneOf && (s.oneOf as Doc[]).filter((x) => fits(x, v)).length !== 1) return false;
  if ("const" in s && JSON.stringify(s.const) !== JSON.stringify(v)) return false;
  if (s.type !== undefined) {
    const kind = v === null ? "null" : Array.isArray(v) ? "array" : typeof v;
    if (!([] as string[]).concat(s.type).some((t) => t === kind || (t === "integer" && Number.isInteger(v))))
      return false;
  }
  if (v !== null && typeof v === "object" && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    for (const k of (s.required ?? []) as string[]) if (!(k in o)) return false;
    for (const [k, sub] of Object.entries((s.properties ?? {}) as Doc)) if (k in o && !fits(sub, o[k])) return false;
  }
  if (Array.isArray(v)) {
    if (s.maxItems !== undefined && v.length > s.maxItems) return false;
    if (s.items && !v.every((x) => fits(s.items, x))) return false;
  }
  if (typeof v === "string" && s.contentMediaType === "application/json" && s.contentSchema) {
    try {
      if (!fits(s.contentSchema, JSON.parse(v))) return false;
    } catch {
      return false;
    }
  }
  return true;
}

/** The body of `res` fits the schema the operation states for its status and its content type. */
async function fitsStated(op: Doc, res: Response): Promise<void> {
  const stated = op.responses[String(res.status)] as Doc;
  const type = res.headers.get("content-type");
  const listed = (stated.content as Doc)[type ?? ""] as Doc | undefined;
  expect(listed, `${res.status} lists ${type} (it lists ${Object.keys(stated.content).join(", ")})`).toBeDefined();
  const body = (await res.json()) as unknown;
  expect(fits(listed!.schema, body), `${res.status} body ${JSON.stringify(body).slice(0, 200)}`).toBe(true);
}

/** The schema of a stated response's body that is this Worker's own, not the MCP transport's (passthrough). */
function ownSchema(stated: Doc): Doc {
  const own = Object.values(stated.content as Doc)
    .flatMap((x: Doc) => (x.schema.anyOf ?? [x.schema]) as Doc[])
    .filter((x) => !x["x-archlang-passthrough"]);
  expect(own.length).toBe(1);
  return own[0]!;
}

/**
 * The responses that are the MCP transport's alone (marked passthrough, not a request-header check):
 * refusals no request to this Worker reaches, since it builds a fresh transport for each request.
 */
function transportOnly(c: Doc): string[] {
  const keys: string[] = [];
  for (const [path, item] of Object.entries(c.paths as Doc))
    for (const m of ["get", "head", "post", "options"])
      for (const [s, r] of Object.entries((item[m]?.responses ?? {}) as Doc))
        if (r["x-archlang-passthrough"] && !r["x-archlang-request-header"])
          keys.push(`${m.toUpperCase()} ${path} ${s}`);
  return keys;
}

/** The Accept header an operation's transport requires, as the contract lists it. */
const acceptOf = (op: Doc): Record<string, string> =>
  op["x-archlang-accept"] ? { accept: (op["x-archlang-accept"] as string[]).join(", ") } : {};

/** Each operation's responses, as `METHOD path status` keys, and each path's other-method reply. */
function statedKeys(c: Doc): string[] {
  const keys: string[] = [];
  for (const [path, item] of Object.entries(c.paths as Doc)) {
    for (const m of ["get", "head", "post", "options"])
      if (item[m]) for (const s of Object.keys(item[m].responses)) keys.push(`${m.toUpperCase()} ${path} ${s}`);
    keys.push(`OTHER ${path} ${item["x-archlang-other-methods"].status}`);
  }
  keys.push(`ANY unknown-path ${c["x-archlang-unknown-path"].status}`);
  return keys;
}

/** The requests the contract describes, each with the status it states. */
function cases(c: Doc): Case[] {
  const out: Case[] = [];
  const limits = c["x-archlang-limits"] as Doc;
  for (const [path, item] of Object.entries(c.paths as Doc)) {
    const params = (item.parameters ?? []) as Doc[];
    // A path that names a storey is asked for level 1 of a plan that has one.
    const storey = params.some((x) => x.name === "level");
    const payload = encodePlanHash(storey ? STOREYS : TINY);
    const fill = (values: Record<string, string>) =>
      path.replace(/\{([^}]+)\}/g, (_, n: string) => ({ level: "1", ...values })[n]!);
    const ok = fill({ payload, pinned: RV });
    const url = (p: string) => `${ORIGIN}${p}`;
    const other = item["x-archlang-other-methods"];
    const allowed = ["GET", "HEAD", "POST", "OPTIONS"].filter((m) => item[m.toLowerCase()]);
    const notAllowed = ["PUT", "DELETE", "PATCH", "POST", "GET"].find((m) => !allowed.includes(m))!;
    out.push({
      key: `OTHER ${path} ${other.status}`,
      req: new Request(url(ok), { method: notAllowed }),
      check: (res) => {
        if (other.allow) expect(res.headers.get("allow")).toBe(other.allow);
      },
    });
    for (const m of ["get", "head", "post", "options"]) {
      const op = item[m];
      if (!op) continue;
      const M = m.toUpperCase();
      const k = (s: number) => `${M} ${path} ${s}`;
      // The Worker variables a status is sent without: set for every other request.
      const vars = Object.fromEntries(
        Object.values(op.responses as Doc)
          .flatMap((r: Doc) => (r["x-archlang-when-unset"] ?? []) as string[])
          .map((v) => [v, "token"]),
      ) as Env;
      if (M === "OPTIONS") {
        out.push({ key: k(204), req: new Request(url(ok), { method: M }) });
        continue;
      }
      const body = op.requestBody?.content as Doc | undefined;
      const fields = body?.[JSON_TYPE]?.schema?.properties as Doc | undefined;
      const jsonRpc = body?.[JSON_TYPE]?.schema?.oneOf as Doc[] | undefined;
      // The request that succeeds, and the same request changed one way.
      let good: () => Request;
      if (fields) {
        const send = (o: Doc) =>
          new Request(url(path), { method: M, headers: { "content-type": JSON_TYPE }, body: JSON.stringify(o) });
        good = () => send({ source: TINY });
        // An unknown lint profile: a name the contract's enum does not hold.
        const profiles = fields.profile.enum as string[];
        out.push({ key: k(400), req: send({ source: TINY, profile: `${profiles.join("-")}-x` }) });
        out.push({ key: k(413), req: send({ source: "#".repeat(fields.source["x-archlang-max-bytes"] + 1) }) });
        // A body of any other type is the source itself, held to the cap the contract states for it:
        // one byte past it is refused, at it is checked (the body's own, larger cap is not the one).
        const textCap = body?.["text/plain"]?.schema?.["x-archlang-max-bytes"] as number;
        expect(textCap, "the text body's cap").toBeTypeOf("number");
        const sendText = (text: string) =>
          new Request(url(path), { method: M, headers: { "content-type": "text/plain" }, body: text });
        out.push({
          key: k(413),
          req: sendText("#".repeat(textCap + 1)),
          check: async (res) => {
            const d = ((await res.json()) as Doc).diagnostics[0];
            expect(op.responses["413"]["x-archlang-codes"]).toContain(d.code);
            expect(d.message).toContain(String(textCap));
          },
        });
        out.push({ key: k(200), req: sendText("#".repeat(textCap)) });
        // Each query parameter is stated as read only for a body that is not JSON: a value it refuses
        // is ignored beside a JSON body (200) and read beside a text one (400).
        const query = ((op.parameters ?? []) as Doc[]).filter((x) => x.in === "query");
        expect(query.length, "the query parameters").toBeGreaterThan(0);
        for (const q of query) {
          expect(q.description, q.name).toContain(`not ${JSON_TYPE};`);
          const at = url(`${path}?${q.name}=${(q.schema.enum as string[]).join("-")}-x`);
          out.push({
            key: k(200),
            req: new Request(at, {
              method: M,
              headers: { "content-type": JSON_TYPE },
              body: JSON.stringify({ source: TINY }),
            }),
          });
          out.push({
            key: k(400),
            req: new Request(at, { method: M, headers: { "content-type": "text/plain" }, body: TINY }),
          });
        }
      } else if (jsonRpc) {
        const send = (b: string, headers: Record<string, string> = { "content-type": JSON_TYPE, ...acceptOf(op) }) =>
          new Request(url(path), { method: M, headers, body: b });
        const msg = (id?: number) => ({
          jsonrpc: "2.0",
          ...(id === undefined ? {} : { id }),
          method: id === undefined ? "notifications/initialized" : "ping",
        });
        good = () => send(JSON.stringify(msg(1)));
        out.push({ key: k(202), req: send(JSON.stringify(msg())) });
        out.push({ key: k(400), req: send("{") });
        const most = jsonRpc.find((s) => s.type === "array")?.maxItems as number;
        out.push({ key: k(400), req: send(JSON.stringify(Array.from({ length: most + 1 }, (_, i) => msg(i + 1)))) });
        // The transport's own refusals of a request header, each header failed one way.
        for (const [s, r] of Object.entries(op.responses as Doc)) {
          const header = r["x-archlang-request-header"] as string | undefined;
          if (!header) continue;
          const headers: Record<string, string> = { "content-type": JSON_TYPE, ...acceptOf(op) };
          if (header === "accept") headers.accept = (op["x-archlang-accept"] as string[]).slice(0, -1).join(", ");
          else if (header === "content-type") headers["content-type"] = "text/plain";
          else throw new Error(`no request here fails the ${header} header`);
          out.push({
            key: k(Number(s)),
            req: send(JSON.stringify(msg(1)), headers),
            check: (res) => fitsStated(op, res),
          });
        }
        // An over-cap tool argument: a JSON-RPC result marked isError around the stated refusal,
        // and in a batch, the other call refused with the stated JSON-RPC error.
        const cap = limits.SOURCE_CAP_BYTES.value as number;
        const call = (id: number) => ({
          jsonrpc: "2.0",
          id,
          method: "tools/call",
          params: { name: "lint", arguments: { source: "#".repeat(cap + 1) } },
        });
        const stated = op.responses["200"] as Doc;
        // The Worker's own refusal shapes, beside the transport's open answer.
        const own = ownSchema(stated);
        const shapes = (own.oneOf as Doc[]).filter((x) => x.type === "object");
        const errorCode = shapes.find((x) => x.properties.error)!.properties.error.properties.code.const as number;
        const readRefusal = (reply: Doc) => {
          expect(reply.result.isError).toBe(true);
          const payload = JSON.parse(reply.result.content[0].text) as Doc;
          expect(payload.ok).toBe(false);
          expect(stated["x-archlang-codes"]).toContain(payload.diagnostics[0].code);
        };
        out.push({
          key: k(200),
          req: send(JSON.stringify(call(1))),
          check: async (res) => {
            await fitsStated(op, res.clone());
            readRefusal((await res.json()) as Doc);
          },
        });
        out.push({
          key: k(200),
          req: send(JSON.stringify([call(1), msg(2)])),
          check: async (res) => {
            await fitsStated(op, res.clone());
            const [first, second] = (await res.json()) as Doc[];
            readRefusal(first!);
            expect(second!.error.code).toBe(errorCode);
          },
        });
        // A tool argument nested one level past the stated depth is refused as over the cap, though
        // small; one at the depth is not.
        expect(op["x-archlang-limits"]).toContain("MAX_ARGUMENT_DEPTH");
        const depth = limits.MAX_ARGUMENT_DEPTH.value as number;
        const deepCall = (levels: number) => {
          let deep: Doc = {};
          for (let i = 1; i < levels; i++) deep = { a: deep };
          return {
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: { name: "lint", arguments: { source: TINY, deep } },
          };
        };
        out.push({
          key: k(200),
          req: send(JSON.stringify(deepCall(depth + 1))),
          check: async (res) => {
            await fitsStated(op, res.clone());
            const reply = (await res.json()) as Doc;
            readRefusal(reply);
            expect(JSON.parse(reply.result.content[0].text).diagnostics[0].message).toContain(
              `more than ${depth} levels`,
            );
          },
        });
        out.push({
          key: k(200),
          req: send(JSON.stringify(deepCall(depth))),
          check: async (res) => expect(await res.text()).not.toContain("E_INPUT_TOO_LARGE"),
        });
        // The transport's normal answer (a ping) fits the stated 200: its open, passthrough alternative.
        out.push({
          key: k(200),
          req: good(),
          check: async (res) => {
            await fitsStated(op, res.clone());
            expect(fits(stated.content[res.headers.get("content-type")!].schema, "not JSON-RPC")).toBe(false);
          },
        });
        // A refusal of the transport's own that the contract does not enumerate: an unsupported
        // protocol version. Only that its status is one the contract states, with a body that fits.
        out.push({
          key: k(400),
          req: send(JSON.stringify(msg(1)), {
            "content-type": JSON_TYPE,
            ...acceptOf(op),
            "mcp-protocol-version": "1999-01-01",
          }),
          check: (res) => fitsStated(op, res),
        });
      } else {
        good = () => new Request(url(ok), { method: M });
        const p = params.find((x) => x.schema.anyOf);
        if (p) {
          const [bare, suffixed] = p.schema.anyOf as Doc[];
          out.push({ key: k(400), req: new Request(url(fill({ payload: "a~b", pinned: RV })), { method: M }) });
          out.push({
            key: k(413),
            req: new Request(url(fill({ payload: "A".repeat(bare!.maxLength + 1), pinned: RV })), { method: M }),
          });
          // The suffixed form the schema allows is one the Worker answers.
          const withSuffix = `${payload}${path.includes("/dxf/") ? ".dxf" : ".svg"}`;
          expect(withSuffix).toMatch(new RegExp(suffixed!.pattern));
          expect(payload).toMatch(new RegExp(bare!.pattern));
          out.push({
            key: k(200),
            req: new Request(url(fill({ payload: withSuffix, pinned: RV })), { method: M }),
            inflate: true,
          });
          out.push({
            key: k(422),
            req: new Request(url(fill({ payload: encodePlanHash(BROKEN), pinned: RV })), { method: M }),
            inflate: true,
          });
          // A wildcard must establish that the drawing exists, which inflates the plan on a cache miss.
          out.push({
            key: k(304),
            req: new Request(url(ok), { method: M, headers: { "if-none-match": "*" } }),
            inflate: true,
          });
          // An exact validator must match before the compile quota or inflation, even on Node 18.
          // As in etagOf, the pin is the render version. Only DXF includes the format and optional level.
          const drawing = path.includes("/dxf/") ? `dxf/${storey ? "L1/" : ""}${payload}` : payload;
          const etag = `"${sha256(`${RV}\n${drawing}`).slice(0, 32)}"`;
          out.push({
            key: k(304),
            req: new Request(url(ok), { method: M, headers: { "if-none-match": etag } }),
            env: { RATE_SVG: exhausted },
            check: (res) => {
              expect(res.headers.get("etag")).toBe(etag);
            },
          });
        }
        if (params.some((x) => x.name === "pinned")) {
          out.push({ key: k(302), req: new Request(url(fill({ payload, pinned: "0.0.0-other" })), { method: M }) });
          out.push({ key: k(404), req: new Request(url(fill({ payload, pinned: "%E0%A4%A" })), { method: M }) });
        }
        if (storey) {
          // 404 twice over: a level that is no number, and one the plan does not have.
          expect(params.find((x) => x.name === "level")!.schema.pattern).toBeDefined();
          expect("x").not.toMatch(new RegExp(params.find((x) => x.name === "level")!.schema.pattern));
          out.push({ key: k(404), req: new Request(url(fill({ payload, pinned: RV, level: "x" })), { method: M }) });
          out.push({
            key: k(404),
            req: new Request(url(fill({ payload, pinned: RV, level: "7" })), { method: M }),
            inflate: true,
          });
        }
      }
      // 200: the request that succeeds (the contract's Worker variables set).
      out.push({
        key: k(200),
        req: good(),
        env: vars,
        inflate: !fields && !jsonRpc && params.length > 0,
      });
      // A status sent while a Worker variable is unset: the same request without it.
      for (const [s, r] of Object.entries(op.responses as Doc))
        if (r["x-archlang-when-unset"]) out.push({ key: k(Number(s)), req: good(), env: {} });
      // 413: a body one byte past the cap, where the route reads a body.
      if (op.requestBody && (op["x-archlang-limits"] as string[]).includes("BODY_CAP_BYTES")) {
        const cap = limits.BODY_CAP_BYTES.value as number;
        out.push({
          key: k(413),
          req: new Request(url(path), {
            method: M,
            headers: { "content-type": "text/plain", ...acceptOf(op) },
            body: "x".repeat(cap + 1),
          }),
        });
      }
      // 429: the same good request, from an address its rate binding has refused.
      const binding = op["x-archlang-rate-limit"] as string | undefined;
      if (binding) {
        const rate = c["x-archlang-rate-limits"][binding];
        out.push({
          key: k(429),
          req: good(),
          env: { [binding]: exhausted } as Env,
          check: async (res) => {
            expect(res.headers.get("retry-after")).toBe(String(rate.periodSeconds));
            expect(op.responses["429"].headers["retry-after"].schema.const).toBe(String(rate.periodSeconds));
            // A HEAD reply's body is the platform's to drop; the codes are read off the GET.
            if (M === "HEAD") return;
            const text = await res.text();
            for (const code of op.responses["429"]["x-archlang-codes"]) expect(text).toContain(code);
          },
        });
      }
    }
  }
  out.push({
    key: `ANY unknown-path ${c["x-archlang-unknown-path"].status}`,
    req: new Request(`${ORIGIN}/no-such-route`),
  });
  return out;
}

describe("requests built from the contract get the statuses it states, on the Worker", () => {
  it("every stated status, 405, 413, 429 and an unknown profile among them, and no status without a request", async () => {
    const exercised = new Set<string>();
    // The keys whose request was skipped because it inflates and this runtime cannot.
    const skipped = new Set<string>();
    for (const c of cases(contract)) {
      if (c.inflate && !HAS_DEFLATE_RAW) {
        skipped.add(c.key);
        continue;
      }
      const status = Number(c.key.split(" ").at(-1));
      const res = await worker.fetch(c.req, c.env ?? {}, ctx);
      expect(res.status, c.key).toBe(status);
      await c.check?.(res);
      exercised.add(c.key);
    }
    // The transport's own refusals no request to the Worker reaches are sent by the transport below.
    const unexercised = statedKeys(contract).filter(
      (k) => !exercised.has(k) && !k.endsWith(" 500") && !skipped.has(k) && !transportOnly(contract).includes(k),
    );
    expect(unexercised).toEqual([]);
    // Skipping the wildcard must never hide a missing exact-validator request.
    for (const key of statedKeys(contract)) if (key.endsWith(" 304")) expect(exercised).toContain(key);
    for (const k of [
      "OTHER /check 405",
      "POST /check 413",
      "POST /check 429",
      "POST /check 400",
      "POST /mcp 406",
      "POST /mcp 413",
      "POST /mcp 415",
      "POST /mcp 429",
      "GET /.well-known/openai-apps-challenge 404",
    ])
      expect(exercised).toContain(k);
  }, 60_000);
});

describe("the MCP transport's own replies, as the contract states them", () => {
  const op = contract.paths["/mcp"].post as Doc;

  it("every status the passthrough note names is a stated response", () => {
    const named = (op["x-archlang-passthrough"] as string).match(/\b[1-5]\d\d\b/g) ?? [];
    expect(named.length).toBeGreaterThan(0);
    for (const s of named) expect(Object.keys(op.responses), s).toContain(s);
  });

  it("a refusal of the transport's own that no request to the Worker reaches is its reply as stated", async () => {
    expect(transportOnly(contract)).toEqual(["POST /mcp 404"]);
    // The Worker's transport, closed: what it sends once its session is gone.
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await transport.close();
    const ping = { jsonrpc: "2.0", id: 1, method: "ping" };
    const res = await transport.handleRequest(
      new Request(`${ORIGIN}/mcp`, {
        method: "POST",
        headers: { "content-type": JSON_TYPE, ...acceptOf(op) },
        body: JSON.stringify(ping),
      }),
      { parsedBody: ping },
    );
    expect(res.status).toBe(404);
    await fitsStated(op, res);
  });
});

/** A client written against the contract alone: it finds the check, sends a source, and reads the reply. */
async function contractCheck(c: Doc, source: string, env: Env) {
  const [path, item] = Object.entries(c.paths as Doc).find(([, i]) =>
    i.post?.requestBody?.content?.[JSON_TYPE]?.schema?.required?.includes("source"),
  )!;
  const op = item.post;
  const res = await worker.fetch(
    new Request(`${ORIGIN}${path}`, {
      method: "POST",
      headers: { "content-type": JSON_TYPE },
      body: JSON.stringify({ source }),
    }),
    env,
    ctx,
  );
  const stated = op.responses[String(res.status)];
  expect(stated, `the contract states ${res.status}`).toBeDefined();
  const body = (await res.json()) as Doc;
  const schema = (Object.values(stated.content as Doc)[0] as Doc).schema;
  if (schema.$ref === "#/components/schemas/LintReport") {
    for (const key of c.components.schemas.LintReport.required) expect(body).toHaveProperty(key);
    return { report: body };
  }
  const codes = (stated["x-archlang-codes"] ?? []) as string[];
  const header = Object.keys(stated.headers ?? {}).find((h) => h === "retry-after");
  if (codes.includes("E_RATE_LIMITED") && header && codes.includes(body.diagnostics?.[0]?.code))
    return { rateLimited: true, retryAfter: res.headers.get(header) };
  return { other: res.status };
}

describe("a client that reads only the contract", () => {
  it("completes a check, and recognises the rate limit", async () => {
    const done = await contractCheck(contract, TINY, {});
    expect(done.report?.ok).toBe(true);
    const binding = Object.values(contract.paths as Doc).find((i) => i.post?.requestBody?.content?.["text/plain"])!
      .post["x-archlang-rate-limit"] as string;
    const refused = await contractCheck(contract, TINY, { [binding]: exhausted } as Env);
    expect(refused).toEqual({
      rateLimited: true,
      retryAfter: String(contract["x-archlang-rate-limits"][binding].periodSeconds),
    });
  }, 30_000);
});

describe("a client that reads only the /check reply and the contract (card AF50)", () => {
  it("cannot conclude that a clean strict report means the keep and the brief are met", async () => {
    const [path, item] = Object.entries(contract.paths as Doc).find(([, i]) =>
      i.post?.requestBody?.content?.[JSON_TYPE]?.schema?.required?.includes("source"),
    )!;
    const op = item.post as Doc;
    const res = await worker.fetch(
      new Request(`${ORIGIN}${path}`, {
        method: "POST",
        headers: { "content-type": JSON_TYPE },
        body: JSON.stringify({ source: KEEP_SHORT, strict: true }),
      }),
      {},
      ctx,
    );
    const report = (await res.json()) as Doc;
    // The reply alone: a clean strict lint.
    expect(report.ok).toBe(true);
    expect(report.diagnostics).toEqual([]);
    // The header the contract states for that reply is on it, with the value it states.
    const stated = op.responses[String(res.status)].headers as Doc;
    const names = Object.keys(stated);
    expect(names).toEqual(["x-archlang-check-scope"]);
    const [name] = names as [string];
    expect(res.headers.get(name)).toBe(stated[name].schema.const);
    expect(stated[name].schema.const).toBe(CHECK_SCOPE);
    // What the reply and the contract say: lint ran; what only compiling raises, the keeps and the
    // brief did not; the tools that check them.
    const scope = /unchecked=\(([a-z ]+)\), tools=\(([a-z_ ]+)\)$/.exec(res.headers.get(name)!)!;
    expect(scope[1]!.split(" ")).toEqual(["compile", "keep", "intent"]);
    const tools = scope[2]!.split(" ");
    expect(tools).toEqual(["validate", "describe"]);
    const tool = tools[0]!;
    for (const text of [op.description as string, stated[name].description as string]) {
      for (const want of [
        "only compiling raises",
        "W_ROOM_OVERLAP",
        "E_DRAWING_LIMIT",
        "`keep`",
        "hard keep",
        "soft",
        "`holds`",
        "brief",
        "intent",
        ...tools.map((t) => `\`${t}\``),
        "`strict: true`",
        "/mcp",
      ])
        expect(text, want).toContain(want);
      expect(text).not.toMatch(/requirements? (?:are |is )?met|meets the brief/i);
    }
    expect(op.description).toContain("W_KEEP_VIOLATED");
    expect(op.description).toMatch(/lint alone/);
    // So the client that wants the keep checked calls that tool at /mcp, which the contract lists.
    const mcp = contract.paths["/mcp"].post as Doc;
    const call = await worker.fetch(
      new Request(`${ORIGIN}/mcp`, {
        method: "POST",
        headers: { "content-type": JSON_TYPE, ...acceptOf(mcp) },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: tool, arguments: { source: KEEP_SHORT, strict: true } },
        }),
      }),
      {},
      ctx,
    );
    const out = JSON.parse(((await call.json()) as Doc).result.content[0].text) as Doc;
    expect(out.ok).toBe(false);
    expect(out.diagnostics.map((d: Doc) => d.code)).toEqual(["W_KEEP_VIOLATED"]);
  }, 30_000);
});
