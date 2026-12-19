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
 *   the contract says (its caps, its parameter patterns and enums, its rate bindings, its `allow`);
 *   a status the contract states with no request here fails. Only the 500 has none: it is the
 *   Worker's own fault, never a reply to an input.
 * - **A client that reads only the contract** completes a check and tells a rate refusal from it.
 */
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { encodePlanHash } from "../../../src/cli/share-codec.mjs";
import { makeWorker } from "../src/app.js";
import { resourcePaths } from "../scripts/resource-paths.mjs";
import {
  buildContract,
  CONTRACT_PATH,
  CONTRACT_ROUTE,
  type ContractInputs,
  publicText,
  readInputs,
  renderContract,
} from "../scripts/gen-http-contract.js";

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
  // Written here, not imported from the generator, so a narrowed pattern there cannot pass this.
  const ID = /\b(?:RM|AF|CR|SR|PS|TR|BW|DS|EMB|HX|ST|FS)[-\d.]+/;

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
      " *   GET  /                      the `read_me` text, see CR10",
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
      edit('{ allow: "GET, HEAD" }', '{ allow: "GET, HEAD, OPTIONS" }'),
      edit("{ status: 202, headers: CORS }", "{ status: 200, headers: CORS }"),
    ])
      expect(derived(over)).not.toBe(now);
  }, 30_000);

  it("a cap or a rate", () => {
    expect(
      derived({ limits: { ...base.limits, BODY_CAP_BYTES: (base.limits.BODY_CAP_BYTES as number) + 1 } }),
    ).not.toBe(now);
    expect(derived({ limits: { ...base.limits, MAX_BATCH_MESSAGES: 9 } })).not.toBe(now);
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
const MCP_ACCEPT = "application/json, text/event-stream";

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
  const payload = encodePlanHash(TINY);
  for (const [path, item] of Object.entries(c.paths as Doc)) {
    const params = (item.parameters ?? []) as Doc[];
    const fill = (values: Record<string, string>) => path.replace(/\{([^}]+)\}/g, (_, n: string) => values[n]!);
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
      } else if (jsonRpc) {
        const send = (b: string) =>
          new Request(url(path), { method: M, headers: { "content-type": JSON_TYPE, accept: MCP_ACCEPT }, body: b });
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
      } else {
        good = () => new Request(url(ok), { method: M });
        const p = params.find((x) => x.schema.pattern);
        if (p) {
          out.push({ key: k(400), req: new Request(url(fill({ payload: "a~b", pinned: RV })), { method: M }) });
          out.push({
            key: k(413),
            req: new Request(url(fill({ payload: "A".repeat(p.schema.maxLength + 1), pinned: RV })), { method: M }),
          });
          out.push({
            key: k(422),
            req: new Request(url(fill({ payload: encodePlanHash(BROKEN), pinned: RV })), { method: M }),
            inflate: true,
          });
          out.push({ key: k(304), req: new Request(url(ok), { method: M, headers: { "if-none-match": "*" } }) });
        }
        if (params.some((x) => x.name === "pinned")) {
          out.push({ key: k(302), req: new Request(url(fill({ payload, pinned: "0.0.0-other" })), { method: M }) });
          out.push({ key: k(404), req: new Request(url(fill({ payload, pinned: "%E0%A4%A" })), { method: M }) });
        }
      }
      // 200: the request that succeeds (a configured token where the route serves one).
      out.push({
        key: k(200),
        req: good(),
        env: { OPENAI_APPS_CHALLENGE: "token" },
        inflate: !fields && !jsonRpc && params.length > 0,
      });
      // 413: a body one byte past the cap, where the route reads a body.
      if (op.requestBody && (op["x-archlang-limits"] as string[]).includes("BODY_CAP_BYTES")) {
        const cap = limits.BODY_CAP_BYTES.value as number;
        out.push({
          key: k(413),
          req: new Request(url(path), {
            method: M,
            headers: { "content-type": "text/plain", accept: MCP_ACCEPT },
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
    for (const c of cases(contract)) {
      if (c.inflate && !HAS_DEFLATE_RAW) continue;
      const status = Number(c.key.split(" ").at(-1));
      const res = await worker.fetch(c.req, c.env ?? {}, ctx);
      expect(res.status, c.key).toBe(status);
      await c.check?.(res);
      exercised.add(c.key);
    }
    const unexercised = statedKeys(contract).filter(
      (k) => !exercised.has(k) && !k.endsWith(" 500") && (HAS_DEFLATE_RAW || !/ (200|422) /.test(k)),
    );
    expect(unexercised).toEqual([]);
    for (const k of [
      "OTHER /check 405",
      "POST /check 413",
      "POST /check 429",
      "POST /check 400",
      "POST /mcp 413",
      "POST /mcp 429",
    ])
      expect(exercised).toContain(k);
  }, 60_000);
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
