/**
 * Counted landings, `GET /api/r/<ref>` (worker/landing-core.ts): a listed ref is counted once and
 * sent to its row's target; anything else is sent to the docs home, uncounted; the request never
 * picks the destination; privacy signals, the rate limit and a HEAD write nothing; a point holds
 * the ref, `human` or `bot` and the day, and nothing that names the visitor. Driven like
 * share-worker.test.ts: `fetch(Request, env)` on the handler, over in-memory fakes.
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { compile, diagnosticToJson, ERROR_CATALOG, inputTooLarge, rateLimited } from "archlang";
import { describe, expect, it } from "vitest";
import { makeShareWorker } from "../worker/app.js";
import { LANDING_ROWS } from "../worker/landing-refs.js";
import {
  BOT_TOKENS,
  isLandingRow,
  isLandingTarget,
  LANDING_FALLBACK,
  LANDING_ORIGINS,
  LANDING_PREFIX,
  LANDING_REFS,
  landingClass,
  landingPoint,
  landingTable,
  landingTarget,
  REF_SHAPE,
} from "../worker/landing-core.js";
import type { Env, ExecutionContext } from "../worker/types.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");
const ORIGIN = "https://playground.archlang.uk";
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const IP = "203.0.113.9";
const CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
/** A browser's navigation, as Chrome sends it. */
const BROWSER = { "user-agent": CHROME, "sec-fetch-mode": "navigate", "cf-connecting-ip": IP };

const CORE = { compile, diagnosticToJson, ERROR_CATALOG, inputTooLarge, rateLimited };
const worker = makeShareWorker(CORE);

const ROWS = LANDING_ROWS;
const LISTED = ROWS.map((r) => r.ref);

/**
 * A planted table whose targets differ from the fallback, so a test sees WHICH page a landing
 * goes to: the docs reference page, and the playground's front page.
 */
const PLANTED = landingTable([
  { ref: "docs-ref", to: "https://archlang.uk/reference" },
  { ref: "pg", to: "https://playground.archlang.uk/" },
]);
const planted = makeShareWorker(CORE, {}, PLANTED);

function fakeEnv(over: Partial<Env> = {}) {
  const points: { blobs?: string[]; indexes?: string[] }[] = [];
  const others: unknown[] = [];
  const keys: string[] = [];
  const env: Env = {
    ASSETS: { fetch: async () => new Response(null, { status: 404, headers: { "x-from": "assets" } }) },
    LANDINGS: { writeDataPoint: (p) => points.push(p) },
    EVENTS: { writeDataPoint: (p) => others.push(p) },
    SHARE_ANALYTICS: { writeDataPoint: (p) => others.push(p) },
    RATE_LANDING: {
      limit: async ({ key }) => {
        keys.push(key);
        return { success: true };
      },
    },
    ...over,
  };
  return { env, points, others, keys };
}

const land = (env: Env, path: string, headers: Record<string, string> = BROWSER, method = "GET", w = worker) =>
  w.fetch(new Request(`${ORIGIN}${path}`, { method, headers }), env);

/** The redirect every landing answers, counted or not. */
function expectRedirect(res: Response, to: string) {
  expect(res.status).toBe(302);
  expect(res.headers.get("location")).toBe(to);
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(res.headers.get("x-robots-tag")).toBe("noindex");
  expect(res.headers.get("strict-transport-security")).toBe("max-age=63072000");
  expect(res.headers.get("set-cookie")).toBeNull();
}

/** One of sync-docs.mjs's literal `["src", "dest"],` tables, sliced by index (no lazy regex). */
function tupleTable(src: string, name: string): string[][] {
  const start = src.indexOf(`const ${name} = [`);
  expect(start, name).toBeGreaterThanOrEqual(0);
  const end = src.indexOf("\n];", start);
  const rows = [...src.slice(start, end).matchAll(/\["([^"]+)", "([^"]+)"\]/g)].map((m) => [m[1]!, m[2]!]);
  expect(rows.length, name).toBeGreaterThan(0);
  return rows;
}

describe("the allowlist (landing-refs.ts)", () => {
  it("is well-formed rows, each ref once, every one of them in the Worker's table", () => {
    expect(Array.isArray(ROWS)).toBe(true);
    expect(ROWS.length).toBeGreaterThan(0);
    for (const row of ROWS) expect(isLandingRow(row), JSON.stringify(row)).toBe(true);
    expect(new Set(LISTED).size).toBe(ROWS.length);
    expect(LANDING_REFS.size).toBe(ROWS.length);
    for (const row of ROWS) expect(LANDING_REFS.get(row.ref)).toBe(row.to);
  });

  it("sends a ref only to a docs page the site publishes or to the playground's front page", () => {
    const sync = read("docs-site/sync-docs.mjs");
    const pages = [...tupleTable(sync, "PAGES"), ...tupleTable(sync, "SITE_PAGES")].map(([, dest]) =>
      dest === "index.md" ? "/" : `/${dest!.replace(/\.md$/, "")}`,
    );
    const allowed = new Set([
      ...pages.map((p) => `https://archlang.uk${p}`),
      "https://archlang.uk/",
      "https://playground.archlang.uk/",
    ]);
    for (const row of ROWS) expect(allowed.has(row.to), row.to).toBe(true);
  });

  it("a target must be a normal https URL on the two sites: no other host, query, fragment or credentials", () => {
    expect(LANDING_ORIGINS).toEqual(["https://archlang.uk", "https://playground.archlang.uk"]);
    for (const ok of ["https://archlang.uk/", "https://archlang.uk/start", "https://playground.archlang.uk/"])
      expect(isLandingTarget(ok), ok).toBe(true);
    for (const bad of [
      // The playground's front page only: its script answers /api/* and /s/*, so another target
      // there could be this route itself (a redirect loop) or a short link.
      "https://playground.archlang.uk/api/r/readme",
      "https://playground.archlang.uk/api/share",
      "https://playground.archlang.uk/s/abcdefgh",
      "https://playground.archlang.uk/embed.html",
      "https://playground.archlang.uk/index.html",
      "/",
      "//evil.example/",
      "https://evil.example/",
      "https://archlang.uk.evil.example/",
      "http://archlang.uk/",
      "https://archlang.uk",
      "https://archlang.uk/?x=1",
      "https://archlang.uk/#x",
      "https://user:pw@archlang.uk/",
      "https://archlang.uk//evil.example/",
      "https://ARCHLANG.uk/",
      "javascript:alert(1)",
      "",
      42,
      null,
    ])
      expect(isLandingTarget(bad), String(bad)).toBe(false);
  });

  it("drops a malformed row and keeps the first of a repeated ref", () => {
    const t = landingTable([
      { ref: "ok", to: "https://archlang.uk/" },
      { ref: "ok", to: "https://archlang.uk/start" },
      { ref: "Bad", to: "https://archlang.uk/" },
      { ref: "-x", to: "https://archlang.uk/" },
      { ref: "x".repeat(33), to: "https://archlang.uk/" },
      { ref: "far", to: "https://evil.example/" },
      { ref: "extra", to: "https://archlang.uk/", note: "no" },
      "ok",
      null,
    ]);
    expect([...t]).toEqual([["ok", "https://archlang.uk/"]]);
    expect(landingTable({ ref: "ok", to: "https://archlang.uk/" }).size).toBe(0);
    expect(REF_SHAPE.test("x-bio")).toBe(true);
  });
});

describe("GET /api/r/<ref>", () => {
  it("a listed ref: one point, and a 302 to its row's target", async () => {
    for (const row of ROWS) {
      const { env, points, others, keys } = fakeEnv();
      expectRedirect(await land(env, `${LANDING_PREFIX}${row.ref}`), row.to);
      expect(points).toEqual([landingPoint(row.ref, "human", points[0]!.blobs![2]!)]);
      expect(points[0]!.blobs![2]).toMatch(DAY);
      expect(others).toEqual([]);
      expect(keys).toEqual([IP]);
    }
  });

  it("goes to the row's own target, not the fallback: a planted table sends each ref to its page", async () => {
    for (const [ref, to] of PLANTED) {
      expect(to).not.toBe(LANDING_FALLBACK);
      const { env, points } = fakeEnv();
      expectRedirect(await land(env, `${LANDING_PREFIX}${ref}`, BROWSER, "GET", planted), to);
      expect(points.map((p) => p.blobs![0])).toEqual([ref]);
    }
    // A ref the planted table does not list (the repository's own included) is the fallback.
    const { env, points } = fakeEnv();
    expectRedirect(await land(env, `${LANDING_PREFIX}${LISTED[0]}`, BROWSER, "GET", planted), LANDING_FALLBACK);
    expect(points).toEqual([]);
  });

  it("a `to` query naming another allowed page, or a hostile one, never moves the redirect", async () => {
    const { env, points } = fakeEnv();
    for (const q of [
      "?to=https://archlang.uk/start",
      "?to=https://playground.archlang.uk/",
      "?to=https://archlang.uk/reference",
      "?to=https://evil.example/",
      "?to=//evil.example/",
      "?to=%2F%2Fevil.example%2F",
      "?ref=pg",
    ]) {
      expectRedirect(
        await land(env, `${LANDING_PREFIX}docs-ref${q}`, BROWSER, "GET", planted),
        "https://archlang.uk/reference",
      );
      expectRedirect(
        await land(env, `${LANDING_PREFIX}pg${q}`, BROWSER, "GET", planted),
        "https://playground.archlang.uk/",
      );
    }
    expect(points).toHaveLength(14);
  });

  it("with an execution context, the redirect leaves first and the count is written after it", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const { env, points } = fakeEnv({
      RATE_LANDING: {
        limit: async () => {
          await gate;
          return { success: true };
        },
      },
    });
    const pending: Promise<unknown>[] = [];
    const ctx: ExecutionContext = { waitUntil: (p) => pending.push(p) };
    const res = await planted.fetch(new Request(`${ORIGIN}${LANDING_PREFIX}docs-ref`, { headers: BROWSER }), env, ctx);
    expectRedirect(res, "https://archlang.uk/reference");
    expect(pending).toHaveLength(1);
    expect(points).toEqual([]);
    release();
    await Promise.all(pending);
    expect(points.map((p) => p.blobs!.slice(0, 2))).toEqual([["docs-ref", "human"]]);
    // A failing write inside waitUntil rejects nothing.
    const failing = fakeEnv({
      LANDINGS: {
        writeDataPoint: () => {
          throw new Error("down");
        },
      },
    });
    const later: Promise<unknown>[] = [];
    await planted.fetch(new Request(`${ORIGIN}${LANDING_PREFIX}pg`, { headers: BROWSER }), failing.env, {
      waitUntil: (p) => later.push(p),
    });
    expect(later).toHaveLength(1);
    await expect(Promise.all(later)).resolves.toBeDefined();
  });

  it("the planted table is exactly its two rows", () => {
    expect([...PLANTED]).toEqual([
      ["docs-ref", "https://archlang.uk/reference"],
      ["pg", "https://playground.archlang.uk/"],
    ]);
    expect(PLANTED.size).toBe(2);
  });

  it("with an execution context, a HEAD, a GPC or DNT signal and an unknown ref schedule nothing", async () => {
    const cases: [string, string, Record<string, string>, string][] = [
      ["HEAD", "docs-ref", BROWSER, "https://archlang.uk/reference"],
      ["GET", "docs-ref", { ...BROWSER, "sec-gpc": "1" }, "https://archlang.uk/reference"],
      ["GET", "docs-ref", { ...BROWSER, dnt: "1" }, "https://archlang.uk/reference"],
      ["GET", "zz-unknown", BROWSER, LANDING_FALLBACK],
    ];
    for (const [method, ref, headers, to] of cases) {
      const { env, points, keys } = fakeEnv();
      const scheduled: Promise<unknown>[] = [];
      const res = await planted.fetch(new Request(`${ORIGIN}${LANDING_PREFIX}${ref}`, { method, headers }), env, {
        waitUntil: (p) => scheduled.push(p),
      });
      expectRedirect(res, to);
      expect(scheduled, `${method} ${ref}`).toHaveLength(0);
      expect(points).toEqual([]);
      expect(keys).toEqual([]);
    }
  });

  it("a table handed to makeShareWorker goes through landingTable: a hostile row is dropped", async () => {
    const hand = new Map([
      ["good", "https://archlang.uk/reference"],
      ["evil", "https://evil.example/"],
    ]);
    const w = makeShareWorker(CORE, {}, hand);
    const { env, points } = fakeEnv();
    expectRedirect(await land(env, `${LANDING_PREFIX}evil`, BROWSER, "GET", w), LANDING_FALLBACK);
    expect(points).toEqual([]);
    expectRedirect(await land(env, `${LANDING_PREFIX}good`, BROWSER, "GET", w), "https://archlang.uk/reference");
    expect(points).toHaveLength(1);
  });

  it("the request never picks the destination: a query (a `to`, a `ref`, a tracker's) is ignored", async () => {
    const ref = LISTED[0]!;
    const { env, points } = fakeEnv();
    for (const q of ["?to=https://evil.example/", "?ref=other", "?utm_source=x&to=//evil.example"])
      expectRedirect(await land(env, `${LANDING_PREFIX}${ref}${q}`), landingTarget(ref)!);
    expect(points).toHaveLength(3);
    for (const p of points) expect(p.blobs![0]).toBe(ref);
  });

  it("an unknown ref: no point, no limiter call, and a 302 to the docs home", async () => {
    const { env, points, keys } = fakeEnv();
    const ref = LISTED[0]!;
    for (const path of [
      "zz-unknown",
      "",
      ref.toUpperCase(),
      `${ref}/`,
      `${ref}/x`,
      encodeURIComponent("https://evil.example/"),
      "..%2F..%2Fapi%2Fshare",
      "%72eadme",
    ]) {
      expectRedirect(await land(env, `${LANDING_PREFIX}${path}`), LANDING_FALLBACK);
    }
    expect(LANDING_FALLBACK).toBe("https://archlang.uk/");
    expect(points).toEqual([]);
    expect(keys).toEqual([]);
  });

  it("Sec-GPC: 1 or DNT: 1: the same redirect, no point", async () => {
    const ref = LISTED[0]!;
    const signals: Record<string, string>[] = [{ "sec-gpc": "1" }, { dnt: "1" }, { "sec-gpc": " 1 " }];
    for (const signal of signals) {
      const { env, points, keys } = fakeEnv();
      expectRedirect(await land(env, `${LANDING_PREFIX}${ref}`, { ...BROWSER, ...signal }), landingTarget(ref)!);
      expect(points).toEqual([]);
      expect(keys).toEqual([]);
    }
  });

  it("an address over its rate: the same redirect, no point; a limiter fault never refuses the visitor", async () => {
    const ref = LISTED[0]!;
    const over = fakeEnv({ RATE_LANDING: { limit: async () => ({ success: false }) } });
    expectRedirect(await land(over.env, `${LANDING_PREFIX}${ref}`), landingTarget(ref)!);
    expect(over.points).toEqual([]);
    const broken = fakeEnv({
      RATE_LANDING: {
        limit: async () => {
          throw new Error("down");
        },
      },
    });
    expectRedirect(await land(broken.env, `${LANDING_PREFIX}${ref}`), landingTarget(ref)!);
  });

  it("a HEAD is never counted; another method is 405 and writes nothing", async () => {
    const ref = LISTED[0]!;
    const { env, points } = fakeEnv();
    expectRedirect(await land(env, `${LANDING_PREFIX}${ref}`, BROWSER, "HEAD"), landingTarget(ref)!);
    for (const method of ["POST", "PUT", "DELETE"]) {
      const res = await land(env, `${LANDING_PREFIX}${ref}`, BROWSER, method);
      expect(res.status, method).toBe(405);
      expect(res.headers.get("allow")).toBe("GET, HEAD");
      expect(res.headers.get("location")).toBeNull();
    }
    expect(points).toEqual([]);
  });

  it("no binding, or a failing one, still redirects", async () => {
    const ref = LISTED[0]!;
    const none = fakeEnv({ LANDINGS: undefined, RATE_LANDING: undefined });
    expectRedirect(await land(none.env, `${LANDING_PREFIX}${ref}`), landingTarget(ref)!);
    const failing = fakeEnv({
      LANDINGS: {
        writeDataPoint: () => {
          throw new Error("down");
        },
      },
    });
    expectRedirect(await land(failing.env, `${LANDING_PREFIX}${ref}`), landingTarget(ref)!);
  });

  it("a point holds the ref, the class and the day: no address, user agent, cookie, referrer or id", async () => {
    const ref = LISTED[0]!;
    const { env, points } = fakeEnv();
    await land(env, `${LANDING_PREFIX}${ref}?id=abc123`, {
      ...BROWSER,
      cookie: "session=s3cr3t",
      referer: "https://news.example/item?id=42",
      "x-forwarded-for": IP,
    });
    expect(points).toHaveLength(1);
    const p = points[0]!;
    expect(Object.keys(p).sort()).toEqual(["blobs", "indexes"]);
    expect(p.blobs).toHaveLength(3);
    expect(p.blobs!.slice(0, 2)).toEqual([ref, "human"]);
    expect(p.indexes).toEqual([ref]);
    const text = JSON.stringify(p);
    for (const leak of [IP, "Chrome", "Mozilla", "s3cr3t", "news.example", "abc123", "navigate"])
      expect(text, leak).not.toContain(leak);
  });

  it("the run_worker_first list is unchanged: the route lives under /api/*", () => {
    expect(LANDING_PREFIX.startsWith("/api/")).toBe(true);
    const w = JSON.parse(read("playground/wrangler.jsonc").replace(/^\s*\/\/.*$/gm, ""));
    expect(w.assets.run_worker_first).toEqual(["/s/*", "/api/*"]);
  });
});

describe("human or bot (headers only; the zone has no Bot Management)", () => {
  it("classes a browser's navigation human", () => {
    expect(landingClass(CHROME, "navigate")).toBe("human");
    expect(
      landingClass(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
        "navigate",
      ),
    ).toBe("human");
    expect(landingClass("Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0", "navigate")).toBe(
      "human",
    );
  });

  it("classes crawlers, unfurlers, libraries, a missing agent and a browser without fetch metadata as bot", () => {
    for (const ua of [
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "Twitterbot/1.0",
      "LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)",
      "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
      "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
      "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
      "WhatsApp/2.23.20.0",
      "TelegramBot (like TwitterBot)",
      "curl/8.5.0",
      "Wget/1.21",
      "python-requests/2.32.3",
      "node-fetch/1.0",
      "Go-http-client/2.0",
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36",
    ]) {
      expect(landingClass(ua, "navigate"), ua).toBe("bot");
    }
    expect(landingClass(null, "navigate")).toBe("bot");
    expect(landingClass("   ", "navigate")).toBe("bot");
    expect(landingClass(CHROME, null)).toBe("bot");
    expect(landingClass(CHROME, "")).toBe("bot");
    expect(landingClass(CHROME, "navigate", true)).toBe("bot");
    expect(BOT_TOKENS.every((t) => t === t.toLowerCase())).toBe(true);
  });

  it("the Worker writes a bot's landing under `bot`, and reads a verified-bot flag only when present", async () => {
    const ref = LISTED[0]!;
    const { env, points } = fakeEnv();
    await land(env, `${LANDING_PREFIX}${ref}`, { "user-agent": "Twitterbot/1.0" });
    await land(env, `${LANDING_PREFIX}${ref}`, {});
    const verified = new Request(`${ORIGIN}${LANDING_PREFIX}${ref}`, { headers: BROWSER });
    Object.defineProperty(verified, "cf", { value: { botManagement: { verifiedBot: true } } });
    await worker.fetch(verified, env);
    await land(env, `${LANDING_PREFIX}${ref}`);
    expect(points.map((p) => p.blobs![1])).toEqual(["bot", "bot", "bot", "human"]);
  });
});
