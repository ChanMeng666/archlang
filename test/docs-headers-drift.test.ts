/**
 * The `.md` Content-Type rules in `docs-site/public/_headers` are GENERATED from the
 * PAGES + SITE_PAGES tables (`npm run gen:docs-headers`). This regenerates them in memory
 * and fails on any difference, and pins the property the generator exists for: no glob,
 * so a missing `/x.md` (a 404 HTML page) can never be labelled `text/markdown`.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import docsWorker from "../docs-site/worker/index.js";
import { markdownRoutes, RAW_FILE_RULES, renderHeaders } from "../scripts/gen-docs-headers.js";

const HEADERS = "docs-site/public/_headers";
const routes = markdownRoutes(readFileSync("docs-site/sync-docs.mjs", "utf8"));
const headers = readFileSync(HEADERS, "utf8").replace(/\r\n/g, "\n");

describe("docs-site/public/_headers", () => {
  it("equals the generator output (run `npm run gen:docs-headers`)", () => {
    expect(headers).toBe(renderHeaders(headers, routes));
  });

  it("labels /guide.md, /agents.md and every PAGES route text/markdown", () => {
    for (const r of ["guide.md", "agents.md", "spec.md", "index.md"]) expect(routes).toContain(r);
    for (const r of routes) {
      expect(headers).toContain(`/${r}\n  Content-Type: text/markdown; charset=utf-8`);
    }
  });

  it("de-indexes every raw .md copy and the raw .arch/.glb files, nothing else (GS-D7, docs/seo.md § 5)", () => {
    for (const r of routes) {
      expect(headers).toContain(`/${r}\n  Content-Type: text/markdown; charset=utf-8\n  X-Robots-Tag: noindex\n`);
    }
    // Closed-world, as below: only the generated `.md` rules and the raw plan/model file rules carry
    // the header, so /llms.txt, /llms-full.txt, the JSON schemas and every HTML route stay indexable.
    const tagged: string[] = [];
    let path: string | null = null;
    for (const line of headers.split("\n")) {
      if (/^\s*(#|$)/.test(line)) continue;
      if (!/^\s/.test(line)) path = line.trim();
      else if (path && /^\s+X-Robots-Tag:/i.test(line)) tagged.push(path);
    }
    expect(tagged.sort()).toEqual([...routes.map((r) => `/${r}`), ...RAW_FILE_RULES.map((r) => r.path)].sort());
    expect(RAW_FILE_RULES.map((r) => r.path)).toEqual([
      "/examples/*.arch",
      "/gallery/*.arch",
      "/recipes/*.arch",
      "/3d/*.glb",
    ]);
    // One splat per path (Cloudflare `_headers`), and a rule cap of 100.
    for (const r of RAW_FILE_RULES) expect(r.path.split("*").length - 1).toBe(1);
    expect(headers.split("\n").filter((l) => l.startsWith("/")).length).toBeLessThan(100);
  });

  it("serves the gallery plans' `.arch` sources as UTF-8 text (an unknown extension otherwise downloads)", () => {
    // scripts/smoke.mjs asserts the header itself after a deploy; the local preview applies no _headers.
    expect(headers).toContain("\n/examples/*.arch\n  Content-Type: text/plain; charset=utf-8\n");
  });

  it("serves the downloadable recipes as UTF-8 source and keeps them out of the search index", () => {
    expect(headers).toContain(
      "\n/recipes/*.arch\n  Content-Type: text/plain; charset=utf-8\n  X-Robots-Tag: noindex\n",
    );
  });

  it("only the generated routes carry a markdown Content-Type (no glob, no placeholder)", () => {
    // Closed-world: every path whose rule block types the response as markdown, wherever in the
    // file it sits. A glob or `:placeholder` rule would match a missing page too, and its 404
    // HTML would go out labelled markdown.
    const typed: string[] = [];
    let path: string | null = null;
    for (const line of headers.split("\n")) {
      if (/^\s*(#|$)/.test(line)) continue;
      if (!/^\s/.test(line)) path = line.trim();
      else if (path && /^\s+Content-Type:.*markdown/i.test(line)) typed.push(path);
    }
    expect(typed.sort()).toEqual(routes.map((r) => `/${r}`).sort());
  });
});

describe("docs Worker fallback (ADR 0034)", () => {
  const immutable = "public, max-age=31536000, immutable";
  const validators = { "if-none-match": '"404-page"', "if-modified-since": "Wed, 02 Dec 2026 12:00:00 GMT" };

  it("keeps the year-long cache for static hits", () => {
    expect(headers).toContain(`\n/assets/*\n  Cache-Control: ${immutable}\n`);
  });

  // Model the asset binding, including the path-based cache header on a VitePress 404.
  async function ask(method: string, path: string, status: number) {
    const request = new Request(`https://archlang.uk${path}`, { method });
    const content = status === 404 ? "<h1>404 — Not Found</h1>" : "export {}";
    const body = method === "HEAD" || status === 304 ? null : content;
    const original = {
      "access-control-allow-origin": "*",
      "cache-control": path.startsWith("/assets/") ? immutable : "public, max-age=0, must-revalidate",
      "content-type": status === 404 ? "text/html; charset=utf-8" : "application/javascript",
      etag: '"from-assets"',
    };
    const asset = new Response(body, { status, statusText: "From assets", headers: original });
    const fetch = vi.fn(async (_request: Request) => asset);
    const response = await docsWorker.fetch(request, { ASSETS: { fetch } });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]![0]).toBe(request);
    expect(response.status).toBe(status);
    expect(response.statusText).toBe("From assets");
    if (body === null) expect(response.body).toBeNull();
    else expect(await response.text()).toBe(body);
    const received: Record<string, string> = {};
    response.headers.forEach((value, name) => {
      received[name] = value;
    });
    return { asset, response, original, received };
  }

  it.each([
    ["GET", "/assets/app.gone.js"],
    ["GET", "/assets/chunks/%40search.gone.js?v=1"],
    ["HEAD", "/assets/guide.md.gone.lean.js?retry"],
  ])("%s %s keeps the 404 and changes only Cache-Control", async (method, path) => {
    const { original, received } = await ask(method, path, 404);
    expect(received).toEqual({ ...original, "cache-control": "no-store" });
  });

  it.each([
    ["GET", "etag"],
    ["HEAD", "date"],
    ["GET", "both"],
  ])("%s ignores the 404 page's validators (%s) only on the binding request", async (method, condition) => {
    const headers = new Headers({ ...validators, accept: "*/*" });
    if (condition === "etag") headers.delete("if-modified-since");
    if (condition === "date") headers.delete("if-none-match");
    const request = new Request("https://archlang.uk/assets/app.gone.js?v=2", { method, headers });
    const fetch = vi.fn(async (lookup: Request) => {
      // Cloudflare checks 404.html's ETag before returning its 404 status.
      const cached = lookup.headers.get("if-none-match") === validators["if-none-match"];
      return new Response(cached || method === "HEAD" ? null : "<h1>404</h1>", {
        status: cached ? 304 : 404,
        headers: { etag: validators["if-none-match"], "cache-control": immutable },
      });
    });
    const response = await docsWorker.fetch(request, { ASSETS: { fetch } });
    expect(fetch).toHaveBeenCalledTimes(1);
    const lookup = fetch.mock.calls[0]![0];
    expect(lookup.url).toBe(request.url);
    expect(lookup.method).toBe(method);
    expect(lookup.headers.get("accept")).toBe("*/*");
    expect(lookup.headers.has("if-none-match")).toBe(false);
    expect(lookup.headers.has("if-modified-since")).toBe(false);
    expect(request.headers.get("if-none-match")).toBe(headers.get("if-none-match"));
    expect(request.headers.get("if-modified-since")).toBe(headers.get("if-modified-since"));
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("etag")).toBe(validators["if-none-match"]);
    if (method === "HEAD") expect(response.body).toBeNull();
    else expect(await response.text()).toBe("<h1>404</h1>");
  });

  it.each([
    ["GET", "/assets/style.css"],
    ["HEAD", "/other/app.js"],
    ["POST", "/assets/app.js"],
  ])("%s %s forwards both validators intact", async (method, path) => {
    const request = new Request(`https://archlang.uk${path}`, { method, headers: validators });
    const status = method === "POST" ? 405 : 304;
    const asset = new Response(null, { status, headers: { "cache-control": immutable } });
    const fetch = vi.fn(async (_request: Request) => asset);
    expect(await docsWorker.fetch(request, { ASSETS: { fetch } })).toBe(asset);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]![0]).toBe(request);
    expect(request.headers.get("if-none-match")).toBe(validators["if-none-match"]);
    expect(request.headers.get("if-modified-since")).toBe(validators["if-modified-since"]);
  });

  it.each([
    ["GET", "/assets/app.here.js", 200],
    ["HEAD", "/assets/app.here.js", 200],
    // Defensive pass-through if the binding ever returns a 304 without a validator.
    ["GET", "/assets/app.js", 304],
    ["GET", "/assets/app.js", 307],
    ["GET", "/assets/app.js", 500],
    ["POST", "/assets/app.js", 404],
    ["POST", "/assets/app.js", 405],
    ["GET", "/assets/app.JS", 404],
    ["GET", "/assets/app.js.map", 404],
    ["GET", "/assets/style.css?file=x.js", 404],
    ["HEAD", "/assets/font.woff2", 404],
    ["GET", "/assetsx/app.js", 404],
    ["GET", "/nested/assets/app.js", 404],
    ["GET", "/missing", 404],
  ] as const)("%s %s passes a %i through untouched", async (method, path, status) => {
    const { asset, response, original, received } = await ask(method, path, status);
    expect(response).toBe(asset);
    expect(received).toEqual(original);
  });
});
