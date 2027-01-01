/**
 * The hosted ArchLang MCP Worker's request handler (docs/adr/0026-hosted-mcp-worker.md);
 * `worker.ts` is the entry that hands it the assets bundled at build time.
 *
 *   POST /mcp                   stateless Streamable-HTTP MCP: no sign-in, no sessions, JSON replies
 *   GET  /svg/<payload>         a `#z=` payload compiled to `image/svg+xml`, fresh for five minutes
 *   GET  /v/<render>/svg/<p>    the same drawing pinned to one compiler, immutable
 *   GET  /dxf/<payload>         a `#z=` payload compiled to a DXF file download, the lowest storey, fresh for five minutes
 *   GET  /dxf/L<level>/<p>      one storey of a plan with several, by its level number
 *   GET  /v/<render>/dxf/<p>    the same file pinned to one compiler, immutable
 *   GET  /v/<render>/dxf/L<level>/<p>   one storey's file pinned to one compiler, immutable
 *   POST /check                 a plan linted: the `arch lint --json` document (card CR10)
 *   GET  /                      the `read_me` text
 *   GET  /.well-known/openai-apps-challenge   OpenAI's domain-verification token as text; 404 while unset
 *
 * `npm run gen:mcp-http-contract` reads these routes from `route()` below, and this table for their
 * summaries, into the OpenAPI contract `packages/mcp-worker/http-contract.openapi.json` (card AF49).
 *
 * Bounded before any compile work, by counts, never by a clock: a body over
 * {@link BODY_CAP_BYTES}, a JSON-RPC batch over {@link MAX_BATCH_MESSAGES}, or any tool argument
 * (or `/check` source) over {@link SOURCE_CAP_BYTES} is refused before compile work. An address
 * over its message rate gets `E_RATE_LIMITED` as data. `compile()`'s own budgets stay counts; a
 * Worker that runs out of CPU anyway fails with the platform's 5xx, which is never presented as a
 * diagnostic.
 *
 * Nothing logs a body or a source. Each MCP message writes one Analytics Engine data point holding
 * its method and tool name, and each `/check` one holding `check` and its profile name, each from a
 * fixed list. A call of a tool whose result carries diagnostics (`RESULT_TOOLS`) writes one more,
 * after it ran: `result`, the tool, its outcome and the catalogued codes of its diagnostics (card
 * FW1). There is no other telemetry and no cookie.
 */
import { clusterCut } from "../../../src/text-cuts.js";
import { dxfFileName } from "./dxf-file-name.js";
import {
  compile,
  type Diagnostic,
  diagnosticToJson,
  ERROR_CATALOG,
  inputTooLarge,
  LINT_PROFILE_NAMES,
  lintReport,
  rateLimited,
  toDxf,
  utf8ByteLength,
} from "@chanmeng666/archlang";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { decodePlanHashWeb } from "@chanmeng666/archlang/share";
import { hostedDiagnostic } from "./hosted-fixes.js";
import {
  BODY_CAP_BYTES,
  CHECK_PER_PERIOD,
  MAX_BATCH_MESSAGES,
  MCP_PER_PERIOD,
  MCP_PAYLOAD_CAP_CHARS,
  RATE_PERIOD_SECONDS,
  SOURCE_CAP_BYTES,
  SVG_PER_PERIOD,
} from "./limits.js";
import { createHostedServer, type HostedAssets, readMe } from "./server.js";

/** The pinned image path `/v/<render version>/svg/<payload>`: one compiler, so its bytes never change. */
export const IMMUTABLE = "public, max-age=31536000, immutable";
/**
 * The unpinned `/svg/<payload>`: the plan is in the URL but the compiler is not, and a release can
 * move a drawing, so downstream caches (browsers, image proxies) revalidate after five minutes.
 */
export const FRESH = "public, max-age=300, stale-while-revalidate=86400";

/**
 * OpenAI's plugin-portal domain verification: the portal shows a token and fetches it from this
 * path on the MCP host, expecting the exact token as plain text. The token is a public
 * verification string, not a secret, so it is a plain `vars` entry in wrangler.jsonc; while that is
 * empty the path is a 404 like any unknown one. Nothing is logged or counted here.
 */
export const OPENAI_CHALLENGE_PATH = "/.well-known/openai-apps-challenge";

const CORS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, HEAD, POST, OPTIONS",
  "access-control-allow-headers":
    "content-type, accept, if-none-match, mcp-protocol-version, mcp-session-id, last-event-id",
  "access-control-expose-headers": "etag, content-location, x-archlang-check-scope",
  "access-control-max-age": "86400",
};

function withHeaders(res: Response, extra: Record<string, string>): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(extra)) headers.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

const jsonResponse = (body: unknown, status: number, extra: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...CORS, ...extra },
  });

/** The `{ ok:false, diagnostics }` envelope every tool result uses, around one diagnostic. */
const envelope = (d: Diagnostic) => ({ ok: false, diagnostics: [hostedDiagnostic(diagnosticToJson("", d))] });

/**
 * The caller's address, for the rate limiters only: it is never stored or logged. Many callers can
 * share one address — a connector platform calls from its own cloud egress — so the per-address
 * ceilings are set high, as an abuse guard; the spend bound is `limits.cpu_ms` plus the owner's
 * billing alert (ADR 0026).
 */
const addressOf = (req: Request): string => req.headers.get("cf-connecting-ip") ?? "unknown";

/** `true` when `limiter` (absent in local dev) lets this address through. */
async function allowed(limiter: RateLimit | undefined, req: Request): Promise<boolean> {
  if (!limiter) return true;
  try {
    return (await limiter.limit({ key: addressOf(req) })).success;
  } catch {
    return true; // a limiter fault never takes the service down
  }
}

// ---------------------------------------------------------------------------
// telemetry: method + tool name, from fixed lists, nothing else
// ---------------------------------------------------------------------------

/** The MCP methods a client sends (requests and notifications), as the 2025-06-18 schema names them. */
export const KNOWN_METHODS: ReadonlySet<string> = new Set([
  "initialize",
  "ping",
  "tools/list",
  "tools/call",
  "resources/list",
  "resources/read",
  "resources/templates/list",
  "resources/subscribe",
  "resources/unsubscribe",
  "prompts/list",
  "prompts/get",
  "completion/complete",
  "logging/setLevel",
  "notifications/initialized",
  "notifications/cancelled",
  "notifications/progress",
  "notifications/roots/list_changed",
]);

/** The tools this server registers; a test holds this list to its own `tools/list`. */
export const KNOWN_TOOLS: ReadonlySet<string> = new Set([
  "compile",
  "describe",
  "lint",
  "validate",
  "score",
  "repair",
  "fix",
  "finish",
  "suggest",
  "complete",
  "explain",
  "reference",
  "link",
  "impact",
  "edit",
  "reroll",
  "fmt",
  "ast",
  "read_me",
]);

/** A listed name, or the fixed bucket: a client-chosen string never reaches the dataset. */
const listed = (v: unknown, known: ReadonlySet<string>): string =>
  typeof v === "string" && known.has(v) ? v : "(other)";

/** Why a request was refused before any work: the `tool` field of a `refused` data point. */
export type Refusal =
  | "rate-limited /mcp"
  | "rate-limited /svg/"
  | "rate-limited /dxf/"
  | "too-large body"
  | "too-many messages"
  | "too-large argument"
  | "too-large payload"
  | "rate-limited /check"
  | "too-large /check";

/** One data point for a refusal: method `refused`, tool the reason, both from fixed lists. */
function countRefusal(env: Env, reason: Refusal): void {
  try {
    env.ANALYTICS?.writeDataPoint({ blobs: ["refused", reason], indexes: ["refused"] });
  } catch {
    /* telemetry never fails a request */
  }
}

/** Drop an unread request body before answering early (an unread body can fail the response). */
async function discardBody(req: Request): Promise<void> {
  try {
    await req.body?.cancel();
  } catch {
    /* already consumed or closed */
  }
}

function count(env: Env, messages: unknown[]): void {
  if (!env.ANALYTICS) return;
  for (const m of messages) {
    const msg = (m ?? {}) as { method?: unknown; params?: { name?: unknown } };
    const method = msg.method === undefined ? "(response)" : listed(msg.method, KNOWN_METHODS);
    const tool = method === "tools/call" ? listed(msg.params?.name, KNOWN_TOOLS) : "";
    try {
      env.ANALYTICS.writeDataPoint({ blobs: [method, tool], indexes: [method] });
    } catch {
      /* telemetry never fails a request */
    }
  }
}

// ---------------------------------------------------------------------------
// telemetry: a diagnosing tool's outcome and codes, from the catalogue, nothing else (card FW1)
// ---------------------------------------------------------------------------

/**
 * The tools whose result carries the plan's `diagnostics`: each such call writes one more point,
 * after the tool has run. `fix`, `finish`, `repair` and `score` return an edited source, a change
 * log or an intent verdict, not the plan's diagnostics, so they write none.
 */
export const RESULT_TOOLS: ReadonlySet<string> = new Set(["compile", "describe", "lint", "validate"]);

/** The most codes one result point holds. */
export const MAX_RESULT_CODES = 20;

/** How a diagnosing call ended: it ran clean or with warnings, it found an error, or it was refused (it never ran, or a fault the tool caught). */
export type ResultOutcome = "ok" | "error" | "refused";

/**
 * The catalogued codes in `diagnostics`: only a string the core's catalogue has (`ERROR_CATALOG`),
 * each once, sorted, at most {@link MAX_RESULT_CODES}. Anything else in the list is dropped.
 */
export function resultCodes(diagnostics: unknown): string[] {
  if (!Array.isArray(diagnostics)) return [];
  const kept = new Set<string>();
  for (const d of diagnostics) {
    const code = (d as { code?: unknown } | null)?.code;
    if (typeof code === "string" && Object.hasOwn(ERROR_CATALOG, code)) kept.add(code);
  }
  return [...kept].sort().slice(0, MAX_RESULT_CODES);
}

/**
 * A JSON-RPC reply to a diagnosing call, read as its outcome and codes: a protocol error, or a
 * result marked `isError` (arguments the tool's schema refused, or since RM9.18 a fault `guarded`
 * caught, whose payload says `error_kind: "internal"`), counts as refused; otherwise the
 * JSON payload's `ok: false`, or an error-severity diagnostic in it, is an error.
 */
export function readResult(reply: unknown): { outcome: ResultOutcome; codes: string[] } {
  const r = (reply ?? {}) as { error?: unknown; result?: { isError?: unknown; content?: unknown } };
  if (r.error !== undefined || r.result === undefined) return { outcome: "refused", codes: [] };
  let payload: { ok?: unknown; diagnostics?: unknown } | undefined;
  if (Array.isArray(r.result.content)) {
    const text = r.result.content.find((c) => (c as { type?: unknown })?.type === "text") as
      | { text?: unknown }
      | undefined;
    try {
      const raw = text?.text;
      payload = typeof raw === "string" ? JSON.parse(raw) : undefined;
    } catch {
      payload = undefined;
    }
  }
  const codes = resultCodes(payload?.diagnostics);
  if (r.result.isError === true) return { outcome: "refused", codes };
  const rawDiagnostics: unknown = payload?.diagnostics;
  const diagnostics: unknown[] = Array.isArray(rawDiagnostics) ? rawDiagnostics : [];
  const errored =
    payload?.ok === false || diagnostics.some((d) => (d as { severity?: unknown } | null)?.severity === "error");
  return { outcome: errored ? "error" : "ok", codes };
}

/** The diagnosing calls in a body, by their JSON-RPC id (as JSON text), with the tool each names. */
function diagnosingCalls(messages: unknown[]): Map<string, string> {
  const calls = new Map<string, string>();
  for (const m of messages) {
    const msg = (m ?? {}) as { id?: unknown; method?: unknown; params?: { name?: unknown } };
    const tool = msg.params?.name;
    if (msg.method !== "tools/call" || msg.id === undefined || typeof tool !== "string" || !RESULT_TOOLS.has(tool))
      continue;
    calls.set(JSON.stringify(msg.id), tool);
  }
  return calls;
}

/** One `result` point per diagnosing call answered in `body`: `[result, tool, outcome, codes]`. */
function countResults(env: Env, calls: Map<string, string>, body: string): void {
  try {
    const parsed: unknown = JSON.parse(body);
    for (const reply of Array.isArray(parsed) ? parsed : [parsed]) {
      const tool = calls.get(JSON.stringify((reply as { id?: unknown } | null)?.id));
      if (tool === undefined) continue;
      const { outcome, codes } = readResult(reply);
      env.ANALYTICS?.writeDataPoint({ blobs: ["result", tool, outcome, codes.join(";")], indexes: ["result"] });
    }
  } catch {
    /* telemetry never fails a request */
  }
}

// ---------------------------------------------------------------------------
// /mcp
// ---------------------------------------------------------------------------

/**
 * Read at most `cap` bytes of the body: the raw bytes, or the number of bytes read when it stopped
 * (more than `cap`; `exact` false), or the declared length when that alone is over.
 */
async function readCapped(req: Request, cap: number): Promise<Uint8Array | { bytes: number; exact: boolean }> {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > cap) return { bytes: declared, exact: true };
  if (!req.body) return new Uint8Array();
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > cap) {
      await reader.cancel().catch(() => {});
      return { bytes: total, exact: false };
    }
    chunks.push(value);
  }
  const all = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return all;
}

/**
 * The diagnostic a `tools/call` earns for an argument over the cap, else `undefined`. EVERY
 * argument is measured — a source, `plan_json`, an intent, a brief, a graph, a profile name —
 * a string by its UTF-8 bytes, anything else by its JSON.
 */
export function oversizeArgument(message: unknown): Diagnostic | undefined {
  const m = (message ?? {}) as { method?: unknown; params?: { arguments?: Record<string, unknown> } };
  if (m.method !== "tools/call") return undefined;
  for (const [name, value] of Object.entries(m.params?.arguments ?? {})) {
    if (value === undefined || typeof value === "number" || typeof value === "boolean") continue;
    if (typeof value === "string") {
      const d = inputTooLarge(value, SOURCE_CAP_BYTES, name);
      if (d) return d;
      continue;
    }
    // Depth first, without recursion: a deeply nested argument would overflow JSON.stringify's
    // stack. Too deep is refused as too large (it cannot be a reasonable plan, intent or graph).
    if (tooDeep(value, MAX_ARGUMENT_DEPTH))
      return {
        ...inputTooLarge(SOURCE_CAP_BYTES + 1, SOURCE_CAP_BYTES, name, false)!,
        message: `${name} is nested more than ${MAX_ARGUMENT_DEPTH} levels deep; this host accepts at most ${MAX_ARGUMENT_DEPTH}`,
      };
    let text: string;
    try {
      text = JSON.stringify(value) ?? "";
    } catch {
      return inputTooLarge(SOURCE_CAP_BYTES + 1, SOURCE_CAP_BYTES, name, false);
    }
    const d = inputTooLarge(text, SOURCE_CAP_BYTES, name);
    if (d) return d;
  }
  return undefined;
}

/** The deepest nesting a tool argument may have; a real `plan_json` or intent is a handful of levels. */
export const MAX_ARGUMENT_DEPTH = 64;

/** Whether `value` nests deeper than `limit` arrays/objects, walked with an explicit stack. */
export function tooDeep(value: unknown, limit: number): boolean {
  const stack: Array<[unknown, number]> = [[value, 1]];
  while (stack.length > 0) {
    const [v, depth] = stack.pop()!;
    if (v === null || typeof v !== "object") continue;
    if (depth > limit) return true;
    for (const child of Array.isArray(v) ? v : Object.values(v)) {
      if (child !== null && typeof child === "object") stack.push([child, depth + 1]);
    }
  }
  return false;
}

/**
 * Answer every over-cap `tools/call` in the body without starting the server: a normal tool result
 * (`isError`) whose text is the usual `{ ok:false, diagnostics }` envelope, so a model reads it as
 * it reads any failed compile. A batch with one over-cap call is refused whole; a body of
 * notifications only (nothing to answer) gets 202 and no body, as Streamable HTTP specifies.
 */
function refuseOversize(parsed: unknown): Response | undefined {
  const messages = Array.isArray(parsed) ? parsed : [parsed];
  const found = messages.map(oversizeArgument);
  if (found.every((d) => d === undefined)) return undefined;
  const replies = messages
    .map((m, i) => {
      const id = (m as { id?: unknown })?.id;
      if (id === undefined) return undefined; // a notification gets no reply
      const d = found[i];
      if (d)
        return {
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: JSON.stringify(envelope(d), null, 2) }], isError: true },
        };
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32600, message: "batch refused: another call in it is over the input cap" },
      };
    })
    .filter((r) => r !== undefined);
  if (replies.length === 0) return new Response(null, { status: 202, headers: CORS });
  return jsonResponse(Array.isArray(parsed) ? replies : replies[0], 200);
}

/** The common `/mcp` rate refusal, used by the envelope charge and each additional batch charge. */
function mcpRateLimited(env: Env): Response {
  countRefusal(env, "rate-limited /mcp");
  const d = rateLimited("/mcp", MCP_PER_PERIOD, RATE_PERIOD_SECONDS);
  return jsonResponse(
    { jsonrpc: "2.0", id: null, error: { code: -32000, message: d.message, data: envelope(d) } },
    429,
    { "retry-after": String(RATE_PERIOD_SECONDS) },
  );
}

async function handleMcp(req: Request, env: Env, origin: string, assets: HostedAssets): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST")
    return jsonResponse(
      {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32000, message: "Method not allowed: this server is stateless; POST JSON-RPC to /mcp." },
      },
      405,
      { allow: "POST, OPTIONS" },
    );

  if (!(await allowed(env.RATE_MCP, req))) {
    await discardBody(req);
    return mcpRateLimited(env);
  }

  const body = await readCapped(req, BODY_CAP_BYTES);
  if ("bytes" in body) {
    await discardBody(req);
    countRefusal(env, "too-large body");
    const d = inputTooLarge(body.bytes, BODY_CAP_BYTES, "request body", body.exact) as Diagnostic;
    return jsonResponse(
      { jsonrpc: "2.0", id: null, error: { code: -32600, message: d.message, data: envelope(d) } },
      413,
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return jsonResponse(
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error: invalid JSON" } },
      400,
    );
  }
  const messages = Array.isArray(parsed) ? parsed : [parsed];
  if (messages.length > MAX_BATCH_MESSAGES) {
    countRefusal(env, "too-many messages");
    return jsonResponse(
      {
        jsonrpc: "2.0",
        id: null,
        error: {
          code: -32600,
          message: `Batch has ${messages.length} messages; this host accepts at most ${MAX_BATCH_MESSAGES} per request`,
        },
      },
      400,
    );
  }
  // The first message used the envelope's early charge above. Charge every additional message
  // before argument scans, telemetry or server construction, so a batch cannot bypass the guard.
  for (let i = 1; i < messages.length; i++) {
    if (!(await allowed(env.RATE_MCP, req))) return mcpRateLimited(env);
  }
  const refused = refuseOversize(parsed);
  if (refused) {
    countRefusal(env, "too-large argument");
    return refused;
  }
  count(env, messages);
  const calls = env.ANALYTICS ? diagnosingCalls(messages) : new Map<string, string>();

  const server = createHostedServer(origin, assets);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless: no session id is issued or checked
    enableJsonResponse: true, // one JSON reply per POST, no SSE stream to hold open
  });
  await server.connect(transport);
  try {
    const res = await transport.handleRequest(req, { parsedBody: parsed });
    if (calls.size === 0) return withHeaders(res, { ...CORS, "cache-control": "no-store" });
    // A diagnosing call's reply is read for its outcome and codes; the bytes sent are the same.
    const text = await res.text();
    countResults(env, calls, text);
    return withHeaders(new Response(text, { status: res.status, statusText: res.statusText, headers: res.headers }), {
      ...CORS,
      "cache-control": "no-store",
    });
  } finally {
    void server.close();
  }
}

// ---------------------------------------------------------------------------
// /svg/<payload> and /v/<render version>/svg/<payload>
// ---------------------------------------------------------------------------

const SVG_BASE: Record<string, string> = {
  "content-type": "image/svg+xml; charset=utf-8",
  "x-content-type-options": "nosniff",
  // The drawing needs nothing external; nothing in it may run or load.
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:",
  ...CORS,
};

/** A strong validator for one drawing: the compiler that drew it and the plan it drew. */
async function etagOf(renderVersion: string, payload: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${renderVersion}\n${payload}`));
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `"${hex.slice(0, 32)}"`;
}

/**
 * RFC 9110 §13.1.2: `If-None-Match` uses the WEAK comparison and may be a list or `*`. An edge
 * that recompresses turns a strong tag weak (`W/"…"`), and the 304 must still fire.
 */
export function matchesIfNoneMatch(header: string | null, etag: string): boolean {
  if (header === null) return false;
  const opaque = (t: string) => t.trim().replace(/^W\//, "");
  if (header.trim() === "*") return true;
  return header.split(",").some((t) => opaque(t) === opaque(etag));
}

/** Whether a path segment's `%` escapes decode (a malformed one, `%E0%A4%A`, would throw). */
function wellFormedSegment(segment: string): boolean {
  try {
    decodeURIComponent(segment);
    return true;
  } catch {
    return false;
  }
}

/** The two image paths, parsed: the payload, and the render version a pinned path names. */
export function parseSvgPath(pathname: string): { payload: string; pinned?: string } | undefined {
  const pin = /^\/v\/([^/]+)\/svg\/(.*)$/.exec(pathname);
  const raw = pin ? pin[2]! : pathname.startsWith("/svg/") ? pathname.slice("/svg/".length) : undefined;
  if (raw === undefined) return undefined;
  const payload = raw.endsWith(".svg") ? raw.slice(0, -".svg".length) : raw;
  // The raw segment is compared with the encoded render version: decoding a malformed escape
  // (`%E0%A4%A`) would throw, and a user's URL must never become a 500.
  return pin ? { payload, pinned: pin[1]! } : { payload };
}

async function handleSvg(
  req: Request,
  url: URL,
  env: Env,
  ctx: ExecutionContext,
  assets: HostedAssets,
  path: { payload: string; pinned?: string },
): Promise<Response> {
  if (req.method !== "GET" && req.method !== "HEAD")
    return jsonResponse({ ok: false, error: "use GET" }, 405, { allow: "GET, HEAD" });
  const head = req.method === "HEAD";
  const bodyless = (res: Response) => (head ? new Response(null, res) : res);
  const { payload, pinned } = path;
  const rv = assets.renderVersion;

  // A pinned URL from an older compiler: those bytes are no longer drawn here, so send the reader
  // to the unpinned URL, briefly cacheable, rather than present new bytes under an old pin.
  // A pin segment that is not even a well-formed escape names no render version at all.
  if (pinned !== undefined && !wellFormedSegment(pinned))
    return jsonResponse({ ok: false, error: "not a render version: /v/<render version>/svg/<payload>" }, 404);
  if (pinned !== undefined && pinned !== encodeURIComponent(rv))
    return new Response(null, {
      status: 302,
      headers: { location: `/svg/${payload}`, "cache-control": "public, max-age=300", ...CORS },
    });

  const oversize = inputTooLarge(payload.length, MCP_PAYLOAD_CAP_CHARS, "payload");
  if (oversize) {
    countRefusal(env, "too-large payload");
    return jsonResponse(envelope(oversize), 413);
  }
  if (!/^[A-Za-z0-9_-]+$/.test(payload))
    return jsonResponse({ ok: false, error: "not a #z= payload: expected base64url after /svg/" }, 400);

  const pinnedPath = `/v/${encodeURIComponent(rv)}/svg/${payload}`;
  const etag = await etagOf(rv, payload);
  const headers = {
    ...SVG_BASE,
    "cache-control": pinned === undefined ? FRESH : IMMUTABLE,
    etag,
    ...(pinned === undefined ? { "content-location": pinnedPath } : {}),
  };
  const validator = req.headers.get("if-none-match")?.trim() ?? null;
  const wildcard = validator === "*";
  if (!wildcard && matchesIfNoneMatch(validator, etag)) return new Response(null, { status: 304, headers });

  // The edge-cache key is the PINNED path, whichever route asked: a new compiler is a new key, so
  // a deploy can never serve a drawing the previous compiler made.
  const key = new Request(new URL(pinnedPath, url.origin).toString(), { method: "GET" });
  const cache = typeof caches !== "undefined" ? caches.default : undefined;
  const hit = await cache?.match(key);
  if (hit && wildcard) return new Response(null, { status: 304, headers });
  if (hit) return bodyless(new Response(hit.body, { status: 200, headers }));

  // A miss compiles: that is what the per-address limit meters.
  if (!(await allowed(env.RATE_SVG, req))) {
    countRefusal(env, "rate-limited /svg/");
    const d = rateLimited("/svg/", SVG_PER_PERIOD, RATE_PERIOD_SECONDS);
    return jsonResponse(envelope(d), 429, { "retry-after": String(RATE_PERIOD_SECONDS) });
  }

  const decoded = await decodePlanHashWeb(payload, { maxBytes: SOURCE_CAP_BYTES });
  if (!decoded.ok) {
    if (decoded.code === "source_too_large") {
      countRefusal(env, "too-large payload");
      return jsonResponse(envelope(inputTooLarge(SOURCE_CAP_BYTES + 1, SOURCE_CAP_BYTES, "source", false)!), 413);
    }
    return jsonResponse({ ok: false, error: "not a #z= payload: it does not inflate (deflate-raw)" }, 400);
  }
  const source = decoded.source;

  const { svg, diagnostics } = compile(source, { noCache: true });
  if (diagnostics.some((d) => d.severity === "error"))
    return jsonResponse({ ok: false, diagnostics: diagnostics.map((d) => diagnosticToJson(source, d)) }, 422);

  // Stored under the pinned key with the pinned (immutable) lifetime; each route sets its own
  // headers on the way out.
  if (cache) ctx.waitUntil(cache.put(key, new Response(svg, { headers: { ...SVG_BASE, "cache-control": IMMUTABLE } })));
  if (wildcard) return new Response(null, { status: 304, headers });
  return bodyless(new Response(svg, { status: 200, headers }));
}

// ---------------------------------------------------------------------------
// /dxf/<payload>, /dxf/L<level>/<payload> and their pinned /v/<render version>/dxf/… forms
// ---------------------------------------------------------------------------

/** The content type of a DXF download, the one the playground's own DXF download uses. */
export const DXF_CONTENT_TYPE = "application/dxf";

const DXF_BASE: Record<string, string> = {
  "content-type": DXF_CONTENT_TYPE,
  "x-content-type-options": "nosniff",
  // A file to save, never a page: nothing in it may run or load, wherever it is opened.
  "content-security-policy": "default-src 'none'; sandbox",
  ...CORS,
};

export { dxfFileName };

/**
 * The four DXF paths, parsed: the payload, the render version a pinned path names, and the level of
 * a path that asks for one storey. The level sits before the payload so the payload stays the last
 * segment, as on the image paths.
 */
export function parseDxfPath(pathname: string): { payload: string; pinned?: string; level?: string } | undefined {
  const pinLevel = /^\/v\/([^/]+)\/dxf\/L([^/]+)\/(.*)$/.exec(pathname);
  const pin = pinLevel ? null : /^\/v\/([^/]+)\/dxf\/(.*)$/.exec(pathname);
  const level = pinLevel || pin ? null : /^\/dxf\/L([^/]+)\/(.*)$/.exec(pathname);
  const raw = pinLevel
    ? pinLevel[3]!
    : pin
      ? pin[2]!
      : level
        ? level[2]!
        : pathname.startsWith("/dxf/")
          ? pathname.slice("/dxf/".length)
          : undefined;
  if (raw === undefined) return undefined;
  const payload = raw.endsWith(".dxf") ? raw.slice(0, -".dxf".length) : raw;
  if (pinLevel) return { payload, pinned: pinLevel[1]!, level: pinLevel[2]! };
  if (pin) return { payload, pinned: pin[1]! };
  return level ? { payload, level: level[1]! } : { payload };
}

/** What a `/dxf/L<level>/…` for a storey the plan does not have says: the levels it has. */
export const noSuchStorey = (level: string, levels: readonly number[]): string =>
  levels.length === 0
    ? `this plan has one storey and no level ${level}: GET /dxf/<payload>`
    : `this plan has no level ${level}: its levels are ${levels.join(", ")}`;

/**
 * `GET /dxf/<payload>`: the plan as a DXF file, the bytes `archlang compile -f dxf` writes with the
 * same compiler (`toDxf` with room areas). Everything else is `/svg/`'s: the payload and its caps,
 * the refusals, the pinned path, the validator and the edge-cache key. A plan with several storeys
 * answers its lowest here, as `/svg/` does, and each storey at `/dxf/L<level>/<payload>`; a level
 * the plan does not have is a 404 that names the ones it has.
 */
async function handleDxf(
  req: Request,
  url: URL,
  env: Env,
  ctx: ExecutionContext,
  assets: HostedAssets,
  path: { payload: string; pinned?: string; level?: string },
): Promise<Response> {
  if (req.method !== "GET" && req.method !== "HEAD")
    return jsonResponse({ ok: false, error: "use GET" }, 405, { allow: "GET, HEAD" });
  const head = req.method === "HEAD";
  const bodyless = (res: Response) => (head ? new Response(null, res) : res);
  const { payload, pinned, level } = path;
  const rv = assets.renderVersion;

  // Only the canonical spelling of a safe integer can identify a storey unambiguously.
  if (level !== undefined && (!/^(0|-?[1-9][0-9]{0,15})$/.test(level) || !Number.isSafeInteger(Number(level))))
    return jsonResponse({ ok: false, error: "not a level number: /dxf/L<level>/<payload>" }, 404);
  const tail = level === undefined ? payload : `L${level}/${payload}`;

  // As on /svg/: a pin that is no render version at all, then a pin from an older compiler.
  if (pinned !== undefined && !wellFormedSegment(pinned))
    return jsonResponse({ ok: false, error: "not a render version: /v/<render version>/dxf/<payload>" }, 404);
  if (pinned !== undefined && pinned !== encodeURIComponent(rv))
    return new Response(null, {
      status: 302,
      headers: { location: `/dxf/${tail}`, "cache-control": "public, max-age=300", ...CORS },
    });

  const oversize = inputTooLarge(payload.length, MCP_PAYLOAD_CAP_CHARS, "payload");
  if (oversize) {
    countRefusal(env, "too-large payload");
    return jsonResponse(envelope(oversize), 413);
  }
  if (!/^[A-Za-z0-9_-]+$/.test(payload))
    return jsonResponse({ ok: false, error: "not a #z= payload: expected base64url after /dxf/" }, 400);

  const pinnedPath = `/v/${encodeURIComponent(rv)}/dxf/${tail}`;
  // The validator names the format and the storey too: the same payload is another file on each.
  const etag = await etagOf(rv, `dxf/${tail}`);
  const headers = {
    ...DXF_BASE,
    "content-disposition": `attachment; filename="${dxfFileName(level)}"`,
    "cache-control": pinned === undefined ? FRESH : IMMUTABLE,
    etag,
    ...(pinned === undefined ? { "content-location": pinnedPath } : {}),
  };
  const validator = req.headers.get("if-none-match")?.trim() ?? null;
  const wildcard = validator === "*";
  if (!wildcard && matchesIfNoneMatch(validator, etag)) return new Response(null, { status: 304, headers });

  // The edge-cache key is the PINNED path, level included, whichever route asked.
  const key = new Request(new URL(pinnedPath, url.origin).toString(), { method: "GET" });
  const cache = typeof caches !== "undefined" ? caches.default : undefined;
  const hit = await cache?.match(key);
  if (hit && wildcard) return new Response(null, { status: 304, headers });
  if (hit) return bodyless(new Response(hit.body, { status: 200, headers }));

  // A miss compiles: that is what the per-address limit meters, in the bucket /svg/ misses fill too.
  if (!(await allowed(env.RATE_SVG, req))) {
    countRefusal(env, "rate-limited /dxf/");
    const d = rateLimited("/dxf/ and /svg/", SVG_PER_PERIOD, RATE_PERIOD_SECONDS);
    return jsonResponse(envelope(d), 429, { "retry-after": String(RATE_PERIOD_SECONDS) });
  }

  const decoded = await decodePlanHashWeb(payload, { maxBytes: SOURCE_CAP_BYTES });
  if (!decoded.ok) {
    if (decoded.code === "source_too_large") {
      countRefusal(env, "too-large payload");
      return jsonResponse(envelope(inputTooLarge(SOURCE_CAP_BYTES + 1, SOURCE_CAP_BYTES, "source", false)!), 413);
    }
    return jsonResponse({ ok: false, error: "not a #z= payload: it does not inflate (deflate-raw)" }, 400);
  }
  const source = decoded.source;

  const { scene, pages, diagnostics } = compile(source, { noCache: true });
  if (diagnostics.some((d) => d.severity === "error") || scene === undefined)
    return jsonResponse({ ok: false, diagnostics: diagnostics.map((d) => diagnosticToJson(source, d)) }, 422);

  // No level: the lowest storey (the only one of a plan without `level` blocks), as /svg/ draws.
  let storey = scene;
  if (level !== undefined) {
    const page = pages?.find((p) => String(p.level) === level);
    if (page === undefined)
      return jsonResponse({ ok: false, error: noSuchStorey(level, pages?.map((p) => p.level) ?? []) }, 404);
    storey = page.scene;
  }
  const dxf = toDxf(storey, { roomAreas: true });

  if (cache) ctx.waitUntil(cache.put(key, new Response(dxf, { headers: { ...DXF_BASE, "cache-control": IMMUTABLE } })));
  if (wildcard) return new Response(null, { status: 304, headers });
  return bodyless(new Response(dxf, { status: 200, headers }));
}

// ---------------------------------------------------------------------------
// POST /check
// ---------------------------------------------------------------------------

/**
 * What a `POST /check` body asks for, or why it cannot be read. JSON (`content-type:
 * application/json`) is `{ source, profile?, strict? }`; any other body is the source itself, with
 * `?profile=` and `?strict=1` in the query. Every text is measured like a tool argument.
 */
export function checkRequest(
  body: string | Uint8Array,
  contentType: string | null,
  query: URLSearchParams,
): { source: string; profile?: string; strict: boolean } | { status: 400 | 413; body: unknown } {
  let source: unknown;
  let profile: unknown;
  let strict: unknown;
  let sourceBytes: number | undefined;
  const mediaType = (contentType ?? "").split(";", 1)[0]!.trim().toLowerCase();
  // The contract generator reads the media type from startsWith. Require an exact match.
  if (mediaType.length === "application/json".length && mediaType.startsWith("application/json")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(typeof body === "string" ? body : new TextDecoder().decode(body));
    } catch {
      return { status: 400, body: { ok: false, error: "not JSON: send { source, profile?, strict? }" } };
    }
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed))
      return { status: 400, body: { ok: false, error: "the body must be an object: { source, profile?, strict? }" } };
    ({ source, profile, strict } = parsed as Record<string, unknown>);
  } else {
    if (typeof body === "string") source = body;
    else {
      sourceBytes = body.byteLength;
      source = new TextDecoder("utf-8", { ignoreBOM: true }).decode(body);
    }
    profile = query.get("profile") ?? undefined;
    const s = query.get("strict");
    strict = s === null ? undefined : s === "1" || s === "true" ? true : s === "0" || s === "false" ? false : s;
  }
  if (typeof source !== "string") return { status: 400, body: { ok: false, error: "source must be a string" } };
  if (profile !== undefined && typeof profile !== "string")
    return { status: 400, body: { ok: false, error: "profile must be a string" } };
  for (const [name, value] of [
    ["source", Math.max(sourceBytes ?? 0, utf8ByteLength(source))],
    ["profile", profile],
  ] as const) {
    if (value === undefined) continue;
    const d = inputTooLarge(value, SOURCE_CAP_BYTES, name);
    if (d) return { status: 413, body: envelope(d) };
  }
  if (profile !== undefined && !LINT_PROFILE_NAMES.includes(profile))
    return {
      status: 400,
      body: {
        ok: false,
        // The name is echoed cut to 64 characters: it is the caller's text.
        error: `unknown lint profile ${JSON.stringify(profile.slice(0, clusterCut(profile, 64)))} (available: ${LINT_PROFILE_NAMES.join(", ")})`,
      },
    };
  if (strict !== undefined && typeof strict !== "boolean")
    return { status: 400, body: { ok: false, error: "strict must be true or false" } };
  return { source, ...(profile !== undefined ? { profile } : {}), strict: strict ?? false };
}

/**
 * What a `/check` report vouches for, sent with each report as its `x-archlang-check-scope` header,
 * a structured-field dictionary (RFC 9651). `checked` is what ran: `lint`. `unchecked` lists what the
 * report cannot vouch for: `compile`, the errors and warnings only compiling raises (two overlapping
 * rooms, `W_ROOM_OVERLAP`, and the drawing budget, `E_DRAWING_LIMIT`, among them); `keep`, whether
 * the plan holds its `keep` conditions; and `intent`, whether it meets a brief. `tools` names the MCP
 * tools at `/mcp` that check them: `validate` with `strict: true` reports what only compiling raises,
 * a broken hard keep included (the default grade, `W_KEEP_VIOLATED`), and checks the brief given as
 * its `intent`; it does not report a broken soft keep, so `describe` gives `holds` for each keep of
 * any grade.
 */
export const CHECK_SCOPE = "checked=lint, unchecked=(compile keep intent), tools=(validate describe)";

/**
 * `POST /check`: the plan linted, answered with the document `arch lint --json` prints for it
 * (`lintReport`, the same keys and bytes; `rule` on each warning a ruleset number drives, card
 * RM1.6b). A checked plan is a 200 whatever it holds: `ok` says whether it passed. Imports are not
 * read (the hosted server reads no files), so each `import` is `E_IMPORT_NOT_FOUND`, as the CLI
 * reports a missing module. It is lint alone: `ok` says the lint passed, not that the plan compiles
 * clean, holds its `keep` conditions or meets a brief. The report leaves out the errors and warnings
 * only compiling raises (`W_ROOM_OVERLAP`, the drawing budget's `E_DRAWING_LIMIT` and a broken hard
 * keep's `W_KEEP_VIOLATED` among them), and no intent is read (a JSON body's other keys are ignored).
 * For those, call the MCP tool `validate` at `/mcp` with `strict: true` and the brief as its
 * `intent`. It reports a broken hard keep (the default grade) but not a soft one: `describe` gives
 * `holds` for each keep of any grade. The report's `x-archlang-check-scope` header says so.
 */
async function handleCheck(req: Request, url: URL, env: Env): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") {
    await discardBody(req);
    return jsonResponse({ ok: false, error: "use POST" }, 405, { allow: "POST, OPTIONS" });
  }
  if (!(await allowed(env.RATE_CHECK, req))) {
    await discardBody(req);
    countRefusal(env, "rate-limited /check");
    const d = rateLimited("/check", CHECK_PER_PERIOD, RATE_PERIOD_SECONDS);
    return jsonResponse(envelope(d), 429, { "retry-after": String(RATE_PERIOD_SECONDS) });
  }
  const body = await readCapped(req, BODY_CAP_BYTES);
  if ("bytes" in body) {
    await discardBody(req);
    countRefusal(env, "too-large /check");
    return jsonResponse(envelope(inputTooLarge(body.bytes, BODY_CAP_BYTES, "request body", body.exact)!), 413);
  }
  const ask = checkRequest(body, req.headers.get("content-type"), url.searchParams);
  if ("status" in ask) {
    if (ask.status === 413) countRefusal(env, "too-large /check");
    return jsonResponse(ask.body, ask.status);
  }
  try {
    env.ANALYTICS?.writeDataPoint({ blobs: ["check", ask.profile ?? ""], indexes: ["check"] });
  } catch {
    /* telemetry never fails a request */
  }
  return jsonResponse(lintReport(ask.source, { profile: ask.profile, strict: ask.strict }), 200, {
    "x-archlang-check-scope": CHECK_SCOPE,
  });
}

// ---------------------------------------------------------------------------
// entry
// ---------------------------------------------------------------------------

/** The Worker, `{ fetch }`, over the given assets. */
export function makeWorker(assets: HostedAssets) {
  return {
    async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
      // Measurement only (scripts/measure-cpu.mjs against `wrangler dev --var MEASURE_CPU:1`): the
      // handler's elapsed time as a response header. Unset in wrangler.jsonc, so never deployed.
      const t0 = env.MEASURE_CPU === "1" ? performance.now() : undefined;
      const res = await route(req, env, ctx, assets);
      // The download handlers already drop successful HEAD bodies. Cover every other
      // response here too, including early refusals and unexpected errors.
      if (t0 === undefined) return req.method === "HEAD" && res.body !== null ? new Response(null, res) : res;
      // Read the body inside the timed span: a streamed reply is still being produced until then.
      const body = await res.arrayBuffer();
      const ms = performance.now() - t0;
      const headers = new Headers(res.headers);
      headers.set("x-archlang-handler-ms", ms.toFixed(3));
      return new Response(req.method === "HEAD" || res.status === 304 ? null : body, { status: res.status, headers });
    },
  };
}

async function route(req: Request, env: Env, ctx: ExecutionContext, assets: HostedAssets): Promise<Response> {
  const url = new URL(req.url);
  try {
    if (url.pathname === "/mcp") return await handleMcp(req, env, url.origin, assets);
    if (url.pathname === "/check") return await handleCheck(req, url, env);
    const svg = parseSvgPath(url.pathname);
    if (svg) return await handleSvg(req, url, env, ctx, assets, svg);
    const dxf = parseDxfPath(url.pathname);
    if (dxf) return await handleDxf(req, url, env, ctx, assets, dxf);
    if (url.pathname === "/" && (req.method === "GET" || req.method === "HEAD"))
      return new Response(req.method === "HEAD" ? null : readMe(url.origin, assets), {
        headers: {
          "content-type": "text/markdown; charset=utf-8",
          "cache-control": "no-cache",
          "x-robots-tag": "noindex",
          ...CORS,
        },
      });
    if (url.pathname === OPENAI_CHALLENGE_PATH && (req.method === "GET" || req.method === "HEAD")) {
      const token = env.OPENAI_APPS_CHALLENGE;
      if (token)
        return new Response(req.method === "HEAD" ? null : token, {
          headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
        });
    }
    return new Response("not found\n", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  } catch {
    // A bug in this Worker, never a user's input (inputs get diagnostics). The error is not
    // logged: its message could quote a source.
    return jsonResponse({ ok: false, error: "internal error" }, 500);
  }
}
