/**
 * The hosted `POST /check` (card CR10), driven as the platform drives it: `fetch(Request, env, ctx)`
 * on the handler (`src/app.ts`). It must answer what `arch lint --json` prints for the same input,
 * byte for byte, over every plan of the public check set (`test/check-set/`), and refuse a bad or
 * oversized request, or an address over its rate, as data before any lint work.
 */
import { webcrypto } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { compile, LINT_PROFILE_NAMES } from "../../../src/index.js";
import { loadCases } from "../../../test/check-set/run.mjs";
import { runArch } from "../../../test/helpers/cli.js";
import { HOSTED_REFUSAL_FIXES } from "../src/hosted-fixes.js";
import { CHECK_SCOPE, checkRequest, KNOWN_TOOLS, makeWorker } from "../src/app.js";
import { BODY_CAP_BYTES, CHECK_PER_PERIOD, RATE_PERIOD_SECONDS, SOURCE_CAP_BYTES } from "../src/limits.js";
import { readMe } from "../src/server.js";
import {
  ADVISED_BRIEF,
  KEEP_SHORT,
  KEEP_SHORT_ADVISORY,
  KEEP_SHORT_SOFT,
  MISSED_BRIEF,
  NOTES_TOO_LONG,
  ROOMS_OVERLAP,
  STUDY_SHUT,
} from "./keep-short.js";
import { CUT_GLYPHS, cutRows } from "../../../test/tables/cut-glyphs.js";
import { replyText } from "../../mcp/src/wording.js";

/** What the CLI answers, in the words this server says it. */
const inToolWords = <T>(reply: T): T => JSON.parse(replyText(reply)) as T;

// Node 18 has no global `crypto`, which the MCP transport calls (as in worker.test.ts); the scope
// tests below call `validate` over `/mcp`.
if (!(globalThis as { crypto?: unknown }).crypto) {
  Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
}

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..", "..");
// `/check` reads no resource and no viewer; the assets only have to exist.
const worker = makeWorker({
  resources: {} as never,
  viewerHtml: "",
  version: "0.0.0-test",
  renderVersion: "0.0.0-test",
});
const points: Array<{ blobs?: string[]; indexes?: string[] }> = [];
const env = { ANALYTICS: { writeDataPoint: (p: (typeof points)[number]) => points.push(p) } };
const ctx = { waitUntil: () => {} };
const URL_ = "https://mcp.test/check";
const exhausted: RateLimit = { limit: async () => ({ success: false }) };

const TINY = 'plan "Smoke" {\n  room at (0,0) size 4000x3000 label "Room"\n}\n';

function check(body: BodyInit, headers: Record<string, string> = {}, query = "", e: Env = env): Promise<Response> {
  return worker.fetch(new Request(`${URL_}${query}`, { method: "POST", headers, body }), e, ctx);
}
const checkJson = (body: unknown, e: Env = env) =>
  check(JSON.stringify(body), { "content-type": "application/json" }, "", e);

async function cliStdout(file: string, profile: string | null, strict = false): Promise<string> {
  const args = ["lint", file, "--json", ...(profile ? ["--profile", profile] : []), ...(strict ? ["--strict"] : [])];
  return (await runArch(args)).stdout;
}

describe("POST /check answers what `arch lint --json` prints", () => {
  it("on every plan and twin of the public check set, under its profile", async () => {
    const cases = loadCases();
    expect(cases.length).toBeGreaterThan(0);
    for (const c of cases) {
      for (const file of [c.planPath, c.twinPath]) {
        const source = readFileSync(file, "utf8");
        const res = await checkJson(c.profile ? { source, profile: c.profile } : { source });
        expect(res.status, file).toBe(200);
        expect(`${await res.text()}\n`, file).toBe(await cliStdout(file, c.profile));
      }
    }
  }, 60_000);

  it("with --strict, and as a plain body with the options in the query", async () => {
    const file = join(REPO, "examples", "two-bed.arch");
    const source = readFileSync(file, "utf8");
    const profile = "uk-residential-advisory";
    const want = await cliStdout(file, profile, true);
    const viaJson = await checkJson({ source, profile, strict: true });
    expect(`${await viaJson.text()}\n`).toBe(want);
    const plain = await check(source, { "content-type": "text/plain" }, `?profile=${profile}&strict=1`);
    expect(`${await plain.text()}\n`).toBe(want);
    expect(plain.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(plain.headers.get("access-control-allow-origin")).toBe("*");
    expect(plain.headers.get("cache-control")).toBe("no-store");
  });

  it("keeps a leading BOM in source offsets and accepts a BOM on the JSON envelope", async () => {
    const source = '\uFEFFplan "宅" { ? }';
    const want = (await runArch(["lint", "-", "--json"], { input: source })).stdout;
    for (const res of [
      await check(source, { "content-type": "text/plain" }),
      await checkJson({ source }),
      await check("\uFEFF" + JSON.stringify({ source }), { "content-type": "application/json" }),
    ]) {
      expect(res.status).toBe(200);
      const text = await res.text();
      expect(text + "\n").toBe(want);
      const { code, span } = JSON.parse(text).diagnostics[0];
      expect(code).toBe("E_PARSE");
      expect(source.slice(span[0], span[1])).toBe("?");
    }
  });

  it("selects the JSON form only for the exact media type, ignoring case and parameters", async () => {
    const want = (await runArch(["lint", "-", "--json"], { input: TINY })).stdout;
    for (const [type, body] of [
      ["text/plain", TINY],
      ["application/json-patch+json", TINY],
      ["application/jsonx; charset=utf-8", TINY],
      ["Application/JSON ; charset=UTF-8", JSON.stringify({ source: TINY })],
    ] as const) {
      const res = await check(body, { "content-type": type });
      expect(res.status, type).toBe(200);
      expect((await res.text()) + "\n", type).toBe(want);
    }
  });

  it("reports the same spelling diagnostics over /mcp, /check and the CLI", async () => {
    for (const theme of ["Rendered", "rendered"]) {
      for (const kind of ["grand_pianno", "grand_piano"]) {
        const source = `plan "p" { theme ${theme} furniture ${kind} at (0,0) size 1500x1500 }`;
        const cli = JSON.parse((await runArch(["lint", "-", "--json"], { input: source })).stdout);
        const tool = await callTool("lint", { source });
        expect(tool.ok).toBe(true);
        expect(tool.diagnostics).toEqual(inToolWords(cli.diagnostics));
        expect(await (await checkJson({ source })).json()).toEqual(cli);
      }
    }
  });

  it("a plan that does not compile is still a 200 whose report is not ok", async () => {
    const res = await checkJson({ source: 'plan "Broken" {\n  room at (0,0 size 4000x3000\n}\n' });
    expect(res.status).toBe(200);
    const doc = (await res.json()) as { ok: boolean; diagnostics: Array<{ code: string }> };
    expect(doc.ok).toBe(false);
    expect(doc.diagnostics.map((d) => d.code)).toEqual(["E_PARSE"]);
  });
});

describe("POST /check refuses as data, before any lint work", () => {
  it("answers OPTIONS for CORS and refuses another method", async () => {
    const pre = await worker.fetch(new Request(URL_, { method: "OPTIONS" }), env, ctx);
    expect(pre.status).toBe(204);
    expect(pre.headers.get("access-control-allow-methods")).toContain("POST");
    const get = await worker.fetch(new Request(URL_), env, ctx);
    expect(get.status).toBe(405);
    expect(get.headers.get("allow")).toBe("POST, OPTIONS");
  });

  it("a malformed request is a 400 naming what is wrong", async () => {
    const bad = async (res: Promise<Response>) => {
      const r = await res;
      expect(r.status).toBe(400);
      return ((await r.json()) as { ok: boolean; error: string }).error;
    };
    expect(await bad(check("{", { "content-type": "application/json" }))).toMatch(/^not JSON/);
    expect(await bad(checkJson([TINY]))).toMatch(/must be an object/);
    expect(await bad(checkJson({ plan: TINY }))).toBe("source must be a string");
    expect(await bad(checkJson({ source: TINY, strict: "yes" }))).toBe("strict must be true or false");
    expect(await bad(check(TINY, {}, "?strict=maybe"))).toBe("strict must be true or false");
    expect(await bad(checkJson({ source: TINY, profile: "mars-residential" }))).toBe(
      `unknown lint profile "mars-residential" (available: ${LINT_PROFILE_NAMES.join(", ")})`,
    );
    expect(await bad(checkJson({ source: TINY, profile: "x".repeat(500) }))).toContain(`"${"x".repeat(64)}"`);
    for (const [, glyph] of CUT_GLYPHS)
      for (const { text, kept } of cutRows(glyph, 64, (s) => s.split("")))
        expect(await bad(checkJson({ source: TINY, profile: text }))).toContain(`profile "${kept}" (`);
  });

  it("refuses non-string profiles with a fixed message and no coercion", async () => {
    for (const profile of [{ toString: 0 }, {}, ["residential-basic"], null, 42, false]) {
      const res = await checkJson({ source: TINY, profile });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ ok: false, error: "profile must be a string" });
    }
    expect((await checkJson({ source: TINY, profile: "residential-basic" })).status).toBe(200);
  });

  it("input validation", async () => {
    for (const prefix of ["", "\uFEFF"]) {
      const start = prefix + TINY;
      const source = start + " ".repeat(SOURCE_CAP_BYTES - Buffer.byteLength(start));
      const at = await check(source, { "content-type": "text/plain" });
      expect(at.status).toBe(200);
      expect(await at.json()).toMatchObject({ ok: true });
      const over = await check(source + " ", { "content-type": "text/plain" });
      expect(over.status).toBe(413);
      expect(await over.json()).toMatchObject({ ok: false, diagnostics: [{ code: "E_INPUT_TOO_LARGE" }] });
    }
    for (const [size, status] of [
      [SOURCE_CAP_BYTES - 2, 200],
      [SOURCE_CAP_BYTES - 1, 413],
    ] as const) {
      const input = new Uint8Array(size).fill(32);
      input.set(new TextEncoder().encode(TINY + "\n# "));
      input[size - 1] = 0xff;
      const res = await check(input, { "content-type": "text/plain" });
      expect(res.status).toBe(status);
      if (status === 200) expect(await res.json()).toMatchObject({ ok: true });
      else expect(await res.json()).toMatchObject({ ok: false, diagnostics: [{ code: "E_INPUT_TOO_LARGE" }] });
    }
  });

  it("a source or a body over its cap is 413 E_INPUT_TOO_LARGE", async () => {
    const big = await checkJson({ source: "x".repeat(SOURCE_CAP_BYTES + 1) });
    expect(big.status).toBe(413);
    const d = ((await big.json()) as { diagnostics: Array<{ code: string }> }).diagnostics;
    expect(d.map((x) => x.code)).toEqual(["E_INPUT_TOO_LARGE"]);
    const body = await check("x".repeat(BODY_CAP_BYTES + 1));
    expect(body.status).toBe(413);
    expect(((await body.json()) as { diagnostics: Array<{ code: string }> }).diagnostics[0]!.code).toBe(
      "E_INPUT_TOO_LARGE",
    );
  });

  it("an address over its /check rate gets 429 with the diagnostic and Retry-After", async () => {
    const res = await checkJson({ source: TINY }, { RATE_CHECK: exhausted });
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe(String(RATE_PERIOD_SECONDS));
    expect(((await res.json()) as { diagnostics: unknown[] }).diagnostics).toEqual([
      {
        code: "E_RATE_LIMITED",
        severity: "error",
        message: `too many /check requests from this address: this host answers at most ${CHECK_PER_PERIOD} every ${RATE_PERIOD_SECONDS} s`,
        fix: HOSTED_REFUSAL_FIXES.E_RATE_LIMITED!.hosted,
      },
    ]);
  });

  it("checkRequest reads the JSON and the plain forms alike", () => {
    const q = new URLSearchParams("profile=uk-residential-advisory&strict=true");
    expect(checkRequest(TINY, "text/plain", q)).toEqual({
      source: TINY,
      profile: "uk-residential-advisory",
      strict: true,
    });
    expect(checkRequest(JSON.stringify({ source: TINY }), "application/json; charset=utf-8", q)).toEqual({
      source: TINY,
      strict: false,
    });
  });
});

describe("telemetry: one data point per check, its profile from the fixed list", () => {
  it("records [check, profile] and nothing from the plan; a refusal records its reason", async () => {
    points.length = 0;
    await checkJson({ source: TINY });
    await checkJson({ source: TINY, profile: "cn-residential-advisory" });
    await checkJson({ source: TINY, profile: "not-a-profile" });
    await checkJson({ source: "x".repeat(SOURCE_CAP_BYTES + 1) });
    await checkJson({ source: TINY }, { ...env, RATE_CHECK: exhausted });
    expect(points).toEqual([
      { blobs: ["check", ""], indexes: ["check"] },
      { blobs: ["check", "cn-residential-advisory"], indexes: ["check"] },
      { blobs: ["refused", "too-large /check"], indexes: ["refused"] },
      { blobs: ["refused", "rate-limited /check"], indexes: ["refused"] },
    ]);
  });
});

/** A tool called over the Worker's `/mcp`, as a hosted client calls it: its result's JSON text. */
async function callTool(name: string, args: Record<string, unknown>): Promise<Record<string, any>> {
  const res = await worker.fetch(
    new Request("https://mcp.test/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    }),
    env,
    ctx,
  );
  expect(res.status).toBe(200);
  const msg = (await res.json()) as { result: { content: Array<{ text: string }> } };
  return JSON.parse(msg.result.content[0]!.text) as Record<string, any>;
}

/** `CHECK_SCOPE` read as the dictionary its doc comment says it is. */
function scopeOf(header: string | null): { checked: string; unchecked: string[]; tools: string[] } {
  const m = /^checked=([a-z]+), unchecked=\(([a-z ]+)\), tools=\(([a-z_ ]+)\)$/.exec(header ?? "");
  expect(m, `x-archlang-check-scope: ${header}`).not.toBeNull();
  return { checked: m![1]!, unchecked: m![2]!.split(" "), tools: m![3]!.split(" ") };
}

const SCOPE = "x-archlang-check-scope";
const codes = (doc: { diagnostics: Array<{ code: string }> }) => doc.diagnostics.map((d) => d.code);
/** The CLI's `lint - --json --strict` for `source`, which a strict /check must equal byte for byte. */
const cliStrict = async (source: string) =>
  (await runArch(["lint", "-", "--json", "--strict"], { input: source })).stdout;

describe("a /check report says what it does not check (card AF50)", () => {
  it("strict /check passes the draft whose keep is broken, byte for byte the CLI's lint; strict validate reports W_KEEP_VIOLATED", async () => {
    const res = await checkJson({ source: KEEP_SHORT, strict: true });
    expect(res.status).toBe(200);
    const body = await res.text();
    // The body is still `arch lint --json --strict` for the same source: the scope travels in a header.
    expect(`${body}\n`).toBe(await cliStrict(KEEP_SHORT));
    const doc = JSON.parse(body) as { ok: boolean; diagnostics: unknown[] };
    expect(doc).toMatchObject({ ok: true, strict: true, diagnostics: [] });
    expect(res.headers.get(SCOPE)).toBe(CHECK_SCOPE);
    expect(res.headers.get("access-control-expose-headers")).toContain(SCOPE);
    // The tool the header names first finds what the report cannot show.
    const v = await callTool(scopeOf(res.headers.get(SCOPE)).tools[0]!, { source: KEEP_SHORT, strict: true });
    expect(v.ok).toBe(false);
    expect(codes(v as never)).toEqual(["W_KEEP_VIOLATED"]);
    expect(v.next.code).toBe("W_KEEP_VIOLATED");
  }, 60_000);

  it.each([
    ["soft", KEEP_SHORT_SOFT],
    ["advisory", KEEP_SHORT_ADVISORY],
  ])(
    "a keep graded %s that does not hold: strict /check and strict validate are both clean; describe says holds: false",
    async (grade, source) => {
      const [validate, describeTool] = scopeOf(CHECK_SCOPE).tools as [string, string];
      const res = await checkJson({ source, strict: true });
      const body = await res.text();
      expect(`${body}\n`).toBe(await cliStrict(source));
      expect(JSON.parse(body)).toMatchObject({ ok: true, diagnostics: [] });
      expect(res.headers.get(SCOPE)).toBe(CHECK_SCOPE);
      const v = await callTool(validate, { source, strict: true });
      expect(v).toMatchObject({ ok: true, diagnostics: [] });
      const d = await callTool(describeTool, { source });
      expect(d.keeps).toEqual([
        expect.objectContaining({ keep: "min clear lounge 3600", grade, holds: false, measured_mm: 3450 }),
      ]);
    },
    60_000,
  );

  it("what only compiling raises: strict /check is clean on two overlapping rooms, strict validate reports W_ROOM_OVERLAP", async () => {
    const res = await checkJson({ source: ROOMS_OVERLAP, strict: true });
    const body = await res.text();
    expect(`${body}\n`).toBe(await cliStrict(ROOMS_OVERLAP));
    expect(JSON.parse(body)).toMatchObject({ ok: true, diagnostics: [] });
    expect(res.headers.get(SCOPE)).toBe(CHECK_SCOPE);
    expect(compile(ROOMS_OVERLAP, { noCache: true }).diagnostics.map((x) => x.code)).toContain("W_ROOM_OVERLAP");
    const v = await callTool(scopeOf(CHECK_SCOPE).tools[0]!, { source: ROOMS_OVERLAP, strict: true });
    expect(v.ok).toBe(false);
    expect(codes(v as never)).toEqual(["W_ROOM_OVERLAP"]);
  }, 60_000);

  it("what only drawing refuses: strict /check is clean on notes past the lines a drawing holds, validate reports E_DRAWING_LIMIT", async () => {
    const res = await checkJson({ source: NOTES_TOO_LONG, strict: true });
    const body = await res.text();
    expect(`${body}\n`).toBe(await cliStrict(NOTES_TOO_LONG));
    expect(JSON.parse(body)).toMatchObject({ ok: true, diagnostics: [] });
    expect(res.headers.get(SCOPE)).toBe(CHECK_SCOPE);
    const v = await callTool(scopeOf(CHECK_SCOPE).tools[0]!, { source: NOTES_TOO_LONG, strict: true });
    expect(v.ok).toBe(false);
    expect(codes(v as never)).toEqual(["E_DRAWING_LIMIT"]);
  }, 60_000);

  it("a missing door between two rooms and a room out of reach only advise: validate says ok and lists both", async () => {
    const v = await callTool(scopeOf(CHECK_SCOPE).tools[0]!, { source: STUDY_SHUT, intent: ADVISED_BRIEF });
    expect(v.ok).toBe(true);
    expect(v.intent.ok).toBe(true);
    expect(v.intent.violations.map((x: { code: string; gate: boolean }) => [x.code, x.gate])).toEqual([
      ["E_INTENT_NOT_ADJACENT", false],
      ["E_INTENT_UNREACHABLE", false],
    ]);
    // The text that sends a reader to `validate` says so.
    expect(readMe("https://mcp.test")).toContain("so read `intent.violations` as well");
  }, 60_000);

  it("the header's scope is the code's: compile, keep and intent are left out, and the named tools check them", async () => {
    const scope = scopeOf(CHECK_SCOPE);
    expect(scope).toEqual({
      checked: "lint",
      unchecked: ["compile", "keep", "intent"],
      tools: ["validate", "describe"],
    });
    // Each tool is one this server registers; the first takes what the report leaves out.
    for (const t of scope.tools) expect(KNOWN_TOOLS.has(t), t).toBe(true);
    const list = await worker.fetch(
      new Request("https://mcp.test/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
      }),
      env,
      ctx,
    );
    const tool = (
      (await list.json()) as { result: { tools: Array<{ name: string; inputSchema: any }> } }
    ).result.tools.find((t) => t.name === scope.tools[0]);
    expect(Object.keys(tool!.inputSchema.properties)).toEqual(expect.arrayContaining(["source", "strict", "intent"]));
    // keep: no broken hard keep of the keep corpus reaches a /check report, strict or not.
    const dir = join(REPO, "test", "keep-corpus");
    let broken = 0;
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".arch"))) {
      const source = readFileSync(join(dir, f), "utf8");
      if (!compile(source, { noCache: true }).diagnostics.some((d) => d.code === "W_KEEP_VIOLATED")) continue;
      broken++;
      for (const strict of [true, false]) {
        const doc = (await (await checkJson({ source, strict })).json()) as { diagnostics: Array<{ code: string }> };
        expect(codes(doc), `${f} strict=${strict}`).not.toContain("W_KEEP_VIOLATED");
      }
    }
    expect(broken, "keep-corpus plans with a broken keep").toBeGreaterThan(0);
    // intent: /check reads none (a JSON body's other keys are ignored), where validate fails the brief.
    const plain = await (await checkJson({ source: KEEP_SHORT, strict: true })).text();
    const briefed = await (await checkJson({ source: KEEP_SHORT, strict: true, intent: MISSED_BRIEF })).text();
    expect(briefed).toBe(plain);
    const v = await callTool(scope.tools[0]!, { source: KEEP_SHORT, intent: MISSED_BRIEF });
    expect(v.ok).toBe(false);
    expect(v.intent.ok).toBe(false);
  }, 60_000);

  it("every report carries the scope, a failing one and a plain-text one too", async () => {
    const failing = await checkJson({ source: 'plan "Broken" {\n  room at (0,0 size 4000x3000\n}\n' });
    expect(failing.status).toBe(200);
    expect(((await failing.json()) as { ok: boolean }).ok).toBe(false);
    expect(failing.headers.get(SCOPE)).toBe(CHECK_SCOPE);
    const plain = await check(KEEP_SHORT, { "content-type": "text/plain" }, "?strict=1");
    expect(plain.status).toBe(200);
    expect(`${await plain.text()}\n`).toBe(await cliStrict(KEEP_SHORT));
    expect(plain.headers.get(SCOPE)).toBe(CHECK_SCOPE);
  }, 60_000);

  it("only a report carries the scope; a refusal, a 405 and the preflight check nothing", async () => {
    expect((await checkJson({ source: TINY, strict: "yes" })).headers.get(SCOPE)).toBeNull();
    expect((await checkJson({ source: "x".repeat(SOURCE_CAP_BYTES + 1) })).headers.get(SCOPE)).toBeNull();
    expect((await checkJson({ source: TINY }, { RATE_CHECK: exhausted })).headers.get(SCOPE)).toBeNull();
    const get = await worker.fetch(new Request(URL_), env, ctx);
    expect(get.status).toBe(405);
    expect(get.headers.get(SCOPE)).toBeNull();
    const pre = await worker.fetch(new Request(URL_, { method: "OPTIONS" }), env, ctx);
    expect(pre.status).toBe(204);
    expect(pre.headers.get(SCOPE)).toBeNull();
  });

  it("the hosted landing page states the scope and names the tools", () => {
    const line = readMe("https://mcp.test")
      .split("\n")
      .find((l) => l.startsWith("- A plan checked without MCP"));
    const scope = scopeOf(CHECK_SCOPE);
    expect(line).toContain("It is lint alone");
    for (const want of [
      "compiles clean",
      "only compiling raises",
      "`keep`",
      "hard keep",
      "soft",
      "`holds`",
      "W_KEEP_VIOLATED",
      "brief",
      "intent",
      ...scope.tools.map((t) => `\`${t}\``),
      "`strict: true`",
      SCOPE,
    ])
      expect(line, want).toContain(want);
  });
});
