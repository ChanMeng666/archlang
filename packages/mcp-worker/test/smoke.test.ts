/** Exercise the deploy script against simulated edges without requiring a built core. */
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { importSource } from "../../../test/helpers/tmp.js";

const script = readFileSync(new URL("../../../scripts/smoke.mjs", import.meta.url), "utf8");
// Load its assertions, HTTP helpers and the MCP drawing probe only.
type Kind = { type: string; what: string };
const { checkStudio, DXF_KIND } = await importSource<{
  checkStudio(base: string, path: string, want: string, deployed: string, kind?: Kind): Promise<string[]>;
  DXF_KIND: Kind;
}>(
  [
    script.slice(script.indexOf("const ATTEMPTS"), script.indexOf("function docsChecks")),
    script.slice(script.indexOf("async function checkStudio"), script.indexOf("async function mcpChecks")),
    "export { checkStudio, DXF_KIND };",
  ].join("\n"),
);

const base = "https://worker.invalid";
const path = "/svg/studio";
const svg = "<svg/>";
const probe = () => checkStudio(base, path, svg, "new");
/** The Worker behind `base`: each unpinned request takes the next version, and its drawing if one is given. */
function edge(versions: string[], pinned: () => Response, drawings: string[] = []) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push(`${init.redirect} ${url}`);
    if (url !== base + path) return pinned();
    return new Response(drawings.shift() ?? svg, {
      headers: {
        "content-location": `/v/${versions.shift()}${path}`,
        "cache-control": "public, max-age=300",
        "content-type": "image/svg+xml",
        etag: '"tag"',
      },
    });
  });
  return calls;
}
const redirect = (status = 302) => new Response(null, { status, headers: { location: path } });
const immutable = () => new Response(svg, { headers: { "cache-control": "public, immutable" } });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("refreshes the Worker pin after a version redirect before fetching the immutable bytes", async () => {
  vi.useFakeTimers();
  let old = true;
  const calls = edge(["old", "new"], () => {
    if (!old) return immutable();
    old = false;
    return redirect();
  });
  const result = probe();
  await vi.advanceTimersByTimeAsync(4999);
  expect(calls).toEqual([`follow ${base}${path}`, `manual ${base}/v/old${path}`]);
  await vi.advanceTimersByTimeAsync(1);
  await expect(result).resolves.toEqual([expect.stringContaining("pinned new immutable")]);
  expect(calls.slice(2)).toEqual([`follow ${base}${path}`, `manual ${base}/v/new${path}`]);
});

it("stops at 120 s when the pins never match", async () => {
  vi.useFakeTimers();
  const calls = edge(Array(25).fill("old"), () => redirect());
  const check = expect(probe()).rejects.toThrow(/old returned HTTP 302 .* on attempt 25, after 120s/);
  await vi.advanceTimersByTimeAsync(120_000);
  await check;
  expect(calls).toHaveLength(50);
});

it("rejects a non-immutable 200 even when the SVG matches", async () => {
  const calls = edge(["new"], () => new Response(svg, { headers: { "cache-control": "max-age=300" } }));
  await expect(probe()).rejects.toThrow("not immutable");
  expect(calls).toHaveLength(2);
});

it.each([301, 303, 307, 308])("never follows a %i from the pinned copy, and fails when it stays", async (status) => {
  vi.useFakeTimers();
  const calls = edge(Array(25).fill("new"), () => redirect(status));
  const check = expect(probe()).rejects.toThrow(`new returned HTTP ${status} (location ${path}) on attempt 25`);
  await vi.advanceTimersByTimeAsync(120_000);
  await check;
  expect(calls).toHaveLength(50);
  expect(calls.filter((_, i) => i % 2)).toEqual(Array(25).fill(`manual ${base}/v/new${path}`));
});

const other = "<svg>other</svg>";

it("asks again when the Worker before the deployed one draws other bytes", async () => {
  vi.useFakeTimers();
  const calls = edge(["old", "new"], immutable, [other]);
  const result = probe();
  await vi.advanceTimersByTimeAsync(4999);
  expect(calls).toEqual([`follow ${base}${path}`]);
  await vi.advanceTimersByTimeAsync(1);
  await expect(result).resolves.toEqual([expect.stringContaining("pinned new immutable")]);
  expect(calls.slice(1)).toEqual([`follow ${base}${path}`, `manual ${base}/v/new${path}`]);
});

it("fails at 120 s when another version keeps drawing other bytes, naming both versions", async () => {
  vi.useFakeTimers();
  const calls = edge(Array(25).fill("old"), immutable, Array(25).fill(other));
  const check = expect(probe()).rejects.toThrow(/version old\) .*deployed version is new on attempt 25/);
  await vi.advanceTimersByTimeAsync(120_000);
  await check;
  expect(calls).toHaveLength(25);
});

it("rejects other bytes from the deployed version at once", async () => {
  const calls = edge(["new"], immutable, [other]);
  await expect(probe()).rejects.toThrow("is not compile()'s SVG");
  expect(calls).toHaveLength(1);
});

it("does not pass on another version that draws the same bytes", async () => {
  vi.useFakeTimers();
  const calls = edge(Array(25).fill("old"), immutable);
  const check = expect(probe()).rejects.toThrow("serves version old, but the deployed version is new on attempt 25");
  await vi.advanceTimersByTimeAsync(120_000);
  await check;
  expect(calls).toHaveLength(50);
});

it("passes when the previous Worker stops answering after 55 s", async () => {
  vi.useFakeTimers();
  const calls = edge([...Array(11).fill("old"), "new"], immutable, Array(11).fill(other));
  const result = probe();
  await vi.advanceTimersByTimeAsync(55_000);
  await expect(result).resolves.toEqual([expect.stringContaining("pinned new immutable")]);
  expect(calls).toHaveLength(13);
});

const dxfPath = "/dxf/studio";
const dxf = "0\nSECTION\n2\nENTITIES\n0\nENDSEC\n0\nEOF\n";
/** The Worker's two answers for a DXF download: the unpinned file, then its pinned copy. */
function dxfEdge(unpinned: Record<string, string>, body = dxf) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push(`${init.redirect} ${url}`);
    if (url !== base + dxfPath) return new Response(dxf, { headers: { "cache-control": "public, immutable" } });
    return new Response(body, {
      headers: {
        "content-location": `/v/new${dxfPath}`,
        "cache-control": "public, max-age=300",
        "content-type": "application/dxf",
        "content-disposition": 'attachment; filename="floorplan.dxf"',
        etag: '"tag"',
        ...unpinned,
      },
    });
  });
  return calls;
}

it("probes the DXF download with its own kind: the type, the filename, the bytes and the pinned copy", async () => {
  const calls = dxfEdge({});
  await expect(checkStudio(base, dxfPath, dxf, "new", DXF_KIND)).resolves.toEqual([
    expect.stringContaining("= toDxf(); pinned new immutable"),
  ]);
  expect(calls).toEqual([`follow ${base}${dxfPath}`, `manual ${base}/v/new${dxfPath}`]);
});

it("a DXF probe refuses an image type, a file that is no attachment, and other bytes", async () => {
  dxfEdge({ "content-type": "image/svg+xml" });
  await expect(checkStudio(base, dxfPath, dxf, "new", DXF_KIND)).rejects.toThrow("application/dxf");
  dxfEdge({ "content-disposition": "inline" });
  await expect(checkStudio(base, dxfPath, dxf, "new", DXF_KIND)).rejects.toThrow("content-disposition");
  dxfEdge({}, dxf.replace("ENDSEC", "ENDSEC\n999\nother"));
  await expect(checkStudio(base, dxfPath, dxf, "new", DXF_KIND)).rejects.toThrow("is not toDxf()'s DXF");
  // Without the kind the same answer is judged as an image, which it is not.
  dxfEdge({});
  await expect(checkStudio(base, dxfPath, dxf, "new")).rejects.toThrow();
});

it("reads the deployed version from the file the Worker's build writes", async () => {
  const build = readFileSync(new URL("../scripts/build.mjs", import.meta.url), "utf8");
  // The path as the build spells it: its DIST folder and the name it writes the bundled version to.
  expect(build).toContain("__RENDER_VERSION__: JSON.stringify(RENDER_VERSION)");
  const folder = /^const DIST = join\(PKG, "([^"]+)"\);$/m.exec(build)?.[1];
  const name = /^writeFileSync\(join\(DIST, "([^"]+)"\), RENDER_VERSION\);$/m.exec(build)?.[1];
  expect(folder).toBeDefined();
  expect(name).toBeDefined();
  const { builtRenderVersion } = await importSource<{
    builtRenderVersion(files: Record<string, string>): string;
  }>(
    [
      'const ROOT = "/repo";',
      'const join = (...parts) => parts.join("/");',
      "let disk = {};",
      "const readFileSync = (path) => { if (path in disk) return disk[path]; throw new Error(path); };",
      script.slice(script.indexOf("function builtRenderVersion"), script.indexOf("async function mcpChecks")),
      "const read = (files) => { disk = files; return builtRenderVersion(); };",
      "export { read as builtRenderVersion };",
    ].join("\n"),
  );
  expect(builtRenderVersion({ [`/repo/packages/mcp-worker/${folder}/${name}`]: "1.2.3-abc\n" })).toBe("1.2.3-abc");
  expect(() => builtRenderVersion({})).toThrow("npm run mcp-worker:build");
});

it("names the full upload even for a Worker-only change at a fixed render version", async () => {
  const build = readFileSync(new URL("../scripts/build.mjs", import.meta.url), "utf8");
  const module = /outfile: join\(DIST, "([^"]+)"\)/.exec(build)?.[1];
  expect(module).toBeDefined();
  const { identify } = await importSource<{ identify(bytes: Uint8Array): string }>(
    [
      'import { createHash } from "node:crypto";',
      'const ROOT = "/repo";',
      'const join = (...parts) => parts.join("/");',
      "let upload;",
      `const readFileSync = (path) => {
        if (path === "/repo/packages/mcp-worker/dist/${module}") return upload;
        if (path.endsWith("/render-version.txt")) return "1.2.3-abc";
        throw new Error(path);
      };`,
      script.slice(script.indexOf("function builtRenderVersion"), script.indexOf("async function mcpChecks")),
      "export function identify(bytes) { upload = bytes; return builtWorkerId(); }",
    ].join("\n"),
  );
  for (const message of ["v1", "第二版"]) {
    const bytes = new TextEncoder().encode(`export default {fetch: () => new Response("${message}")};`);
    const expected = Buffer.from(await webcrypto.subtle.digest("SHA-256", bytes)).toString("hex");
    const prefix = `const __ARCHLANG_WORKER_BUILD_ID__="${expected}";\n`;
    const stamped = Buffer.concat([Buffer.from(prefix), bytes]);
    expect(identify(stamped)).toBe(expected);
    expect(() => identify(bytes)).toThrow("no build ID");
    expect(() => identify(Buffer.concat([stamped, Buffer.from(" ")]))).toThrow("does not match");
    expect(() => identify(Buffer.from(prefix))).toThrow("empty");
  }
  expect(() => identify(new Uint8Array())).toThrow("empty");
  expect(script.slice(script.indexOf("async function mcpChecks"))).toContain("builtWorkerId()");
});

// Run all six checks and the CLI's failure reporting. Only the local build and HTTP are fixtures.
const payload = "export default {fetch: () => new Response('studio')};\n";
const buildId = Buffer.from(await webcrypto.subtle.digest("SHA-256", new TextEncoder().encode(payload))).toString(
  "hex",
);
const upload = `const __ARCHLANG_WORKER_BUILD_ID__="${buildId}";\n${payload}`;
const smoke = await importSource<{ run(): Promise<{ exit: number; log: string }> }>(
  [
    'import { createHash } from "node:crypto";',
    'const ROOT = "/repo", join = (...parts) => parts.join("/");',
    `const readFileSync = (file) => file.endsWith("/worker.js") ? Buffer.from(${JSON.stringify(upload)}) :
       file.endsWith("/render-version.txt") ? "new" : "studio";`,
    `const encodePlanHash = () => "studio", compile = () => ({svg: "${svg}"}), toDxf = () => ${JSON.stringify(dxf)};`,
    'let log = ""; const sink = { write(text) { log += text; } }; const process = { stdout: sink, stderr: sink };',
    script.slice(script.indexOf("const ATTEMPTS"), script.indexOf("function docsChecks")),
    script.slice(script.indexOf("function mcpCall"), script.indexOf("async function mcpChecks")),
    "async function mcpChecks() {",
    script.slice(
      script.indexOf("  const studio =", script.indexOf("async function mcpChecks")),
      script.indexOf("const SITES"),
    ),
    "const SITES = { mcp: mcpChecks };",
    script.slice(script.indexOf("export async function runSmoke"), script.indexOf("if (process.argv[1]")),
    `export async function run() { log = ""; const exit = await runSmoke({site: "mcp", base: "${base}"}); return {exit, log}; }`,
  ].join("\n"),
);

function rollout(which: (method: string) => string | null, instructions = "archlang://spec") {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url === base + "/")
      return new Response("readme", { headers: { "content-type": "text/markdown", "x-robots-tag": "noindex" } });
    if (url === base + "/mcp") {
      const { method } = JSON.parse(String(init.body)) as { method: string };
      calls.push(method);
      const headers = new Headers({ "content-type": "application/json" });
      const id = which(method);
      if (id !== null) headers.set("X-ArchLang-Worker-Build", id);
      const result = {
        serverInfo: { name: "archlang", version: "0.1.2" },
        instructions,
        protocolVersion: "2025-06-18",
        tools: ["compile", "describe", "lint", "validate", "link", "read_me"].map((name) => ({ name })),
        content: [{ type: "text", text: JSON.stringify({ dxf: { url: base + dxfPath, storeys: 1 } }) }],
      };
      return new Response(JSON.stringify({ result }), { headers });
    }
    const isDxf = url.endsWith(dxfPath);
    return new Response(isDxf ? dxf : svg, {
      headers: {
        "content-type": isDxf ? "application/dxf" : "image/svg+xml",
        "content-disposition": 'attachment; filename="floorplan.dxf"',
        "cache-control": url.includes("/v/") ? "immutable" : "max-age=300",
        "content-location": "/v/new" + (isDxf ? dxfPath : path),
        etag: '"tag"',
      },
    });
  });
  return calls;
}

it.each([null, ""])(
  "fails normally when an old Worker has no build ID (%s), with a bounded rollout wait per RPC",
  async (id) => {
    vi.useFakeTimers();
    const calls = rollout(() => id);
    const result = smoke.run();
    await vi.advanceTimersByTimeAsync(360_000);
    const { exit, log } = await result;
    expect(exit).toBe(1);
    expect(log).toContain("FAIL  /mcp initialize");
    expect(log).toContain("the live Worker has no build ID yet");
    expect(log).toContain("3/6 checks passed");
    expect(calls).toHaveLength(75);
    for (const rpc of ["initialize", "tools/list", "tools/call"])
      expect(calls.filter((c) => c === rpc)).toHaveLength(25);
  },
);

it.each(["initialize", "tools/list", "tools/call"])("refuses a stale %s at an identical core version", async (rpc) => {
  vi.useFakeTimers();
  const otherId = "f".repeat(64);
  rollout((method) => (method === rpc ? otherId : buildId));
  const result = smoke.run();
  await vi.advanceTimersByTimeAsync(120_000);
  const { exit, log } = await result;
  expect(exit).toBe(1);
  expect(log).toContain(otherId);
  expect(log).toContain("line endings");
  expect(log).toContain("dependencies");
  expect(log).toContain(buildId);
  expect(log).toContain("5/6 checks passed");
});

it("reports an unnumbered edge even after a stale ID, then validates the new handshake", async () => {
  vi.useFakeTimers();
  const series = ["a".repeat(64), null, buildId];
  const calls = rollout(() => (series.length ? (series.shift() ?? null) : buildId));
  const result = smoke.run();
  await vi.advanceTimersByTimeAsync(10_000);
  const { exit, log } = await result;
  expect(exit).toBe(0);
  expect(log).toContain("the live Worker has no build ID yet");
  expect(log).toContain("server 0.1.2, protocol 2025-06-18");
  expect(log).toContain("6/6 checks passed");
  expect(calls).toEqual(["initialize", "initialize", "initialize", "tools/list", "tools/call"]);
});

it("limits stale responses even if the wall clock moves back during the rollout", async () => {
  vi.useFakeTimers();
  const calls = rollout(() => null);
  const result = smoke.run();
  await vi.advanceTimersByTimeAsync(60_000);
  vi.setSystemTime(Date.now() - 60_000);
  await vi.advanceTimersByTimeAsync(300_000);
  expect((await result).exit).toBe(1);
  expect(calls).toHaveLength(75);
});

it("gives each RPC its full window even after the drawing checks", async () => {
  vi.useFakeTimers();
  const attempts = new Map<string, number>();
  const calls = rollout((rpc) => {
    const n = (attempts.get(rpc) ?? 0) + 1;
    attempts.set(rpc, n);
    return n === 25 ? buildId : "f".repeat(64);
  });
  const result = smoke.run();
  await vi.advanceTimersByTimeAsync(360_000);
  expect((await result).exit).toBe(0);
  expect(calls).toHaveLength(75);
});

it("a matching build cannot mask invalid MCP instructions", async () => {
  const calls = rollout(() => buildId, "");
  const { exit, log } = await smoke.run();
  expect(exit).toBe(1);
  expect(log).toContain("initialize carries no ArchLang instructions");
  expect(calls).toHaveLength(3);
});

it.each(["x".repeat(60_000), buildId.slice(0, 63), buildId + ", " + buildId])(
  "rejects a malformed Worker ID without echoing arbitrary header text",
  async (id) => {
    const calls = rollout(() => id);
    const { exit, log } = await smoke.run();
    expect(exit).toBe(1);
    expect(log).toContain("invalid Worker build ID");
    expect(log.length).toBeLessThan(2000);
    expect(calls).toHaveLength(3);
  },
);
