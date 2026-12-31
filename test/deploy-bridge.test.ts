/**
 * `scripts/deploy-bridge.mjs` and `scripts/probe-deploy.mjs` (RM9.442): the playground's two-version
 * deploy. The law: whichever version answers a page, and whichever other version live beside it
 * answers the files that page reaches, no request is a 404. The control shows a one-step deploy breaks it.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import * as bridgeScript from "../scripts/deploy-bridge.mjs";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import * as docsBridge from "../scripts/docs-bridge.mjs";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { probe } from "../scripts/probe-deploy.mjs";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { compareStaticRow, staticRequests } from "../scripts/playground-static-sweep.mjs";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { docsChecks, MAX_DOCS_SCRIPTS } from "../scripts/smoke.mjs";

const { arrived, entryOf, hashedNames, main, MAX_FILES, PAGES, prepare, settle } = bridgeScript;
const BASE = "https://play.example";
const yml = readFileSync(new URL("../.github/workflows/deploy.yml", import.meta.url), "utf8");
const matrix = (key: string) => `\${{ matrix.${key} }}`;
type Files = Record<string, string>;

/** A build: two pages, each with an entry; a lazy chunk, a stylesheet and its font behind them. */
const build = (h: string): Files => ({
  "index.html": `<script type="module" crossorigin src="./assets/index-${h}AAAA.js"></script>`,
  "embed.html": `<script type="module" src="./assets/embed-${h}BBBB.js"></script>`,
  _headers: `# ${h}`,
  [`assets/index-${h}AAAA.js`]: `import("./lazy-${h}CCCC.js");const d=["assets/panel-${h}_-DD.css"]`,
  [`assets/embed-${h}BBBB.js`]: `new URL("worker-${h}EEEE.js",import.meta.url)`,
  [`assets/lazy-${h}CCCC.js`]: "0",
  [`assets/worker-${h}EEEE.js`]: "0",
  [`assets/panel-${h}_-DD.css`]: "@font-face{src:url(./mono-400-SAMEfont.woff2)}",
  "assets/mono-400-SAMEfont.woff2": "font",
});

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
function scratch(files: Files): string {
  const dir = mkdtempSync(join(tmpdir(), "deploy-bridge-"));
  dirs.push(dir);
  mkdirSync(join(dir, "assets"));
  for (const [name, body] of Object.entries(files)) writeFileSync(join(dir, name), body);
  return dir;
}
function read(dir: string): Files {
  const names = readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? readdirSync(join(dir, e.name)).map((f) => `${e.name}/${f}`) : [e.name],
  );
  return Object.fromEntries(names.map((n) => [n, readFileSync(join(dir, n), "utf8")]));
}
const serve = (files: Files) => async (url: string) => {
  const body = files[new URL(url).pathname.slice(1)];
  return new Response(body ?? "", { status: body === undefined ? 404 : 200 });
};

/** Every file a page served by `from` reaches that `to` does not have. */
function lost(from: Files, to: Files): string[] {
  const out = new Set<string>();
  const seen = new Set<string>();
  const queue = PAGES.map((p: string) => from[p]!);
  while (queue.length > 0) {
    for (const name of hashedNames(queue.pop()!) as string[]) {
      if (seen.has(name)) continue;
      seen.add(name);
      if (to[`assets/${name}`] === undefined) out.add(name);
      if (from[`assets/${name}`] !== undefined) queue.push(from[`assets/${name}`]!);
    }
  }
  return [...out];
}

async function run(live: Files, next: Files, fetchImpl: unknown = serve(live)) {
  const dist = scratch(next);
  const out = join(scratch({}), "bridge");
  const result = await prepare({ base: BASE, dist, out }, { fetchImpl, retryMs: 0 });
  return { result, dist, out };
}

describe("the bridge version", () => {
  const live = build("old1");
  const next = build("new2");

  it("control: in a one-step deploy each version lacks the other's scripts", () => {
    expect(lost(live, next)).toContain("index-old1AAAA.js");
    expect(lost(next, live)).toContain("embed-new2BBBB.js");
  });

  it("leaves no request without a file, whichever two adjacent versions answer", async () => {
    const { result, dist, out } = await run(live, next);
    expect(result.bridge).toBe(true);
    const [bridge, final] = [read(out), read(dist)];
    for (const [a, b] of [
      [live, bridge],
      [bridge, final],
    ] as const) {
      expect(lost(a, b)).toEqual([]);
      expect(lost(b, a)).toEqual([]);
    }
  });

  it("changes no page in the bridge, and only adds files to the new build", async () => {
    const { result, dist, out } = await run(live, next);
    const [bridge, final] = [read(out), read(dist)];
    for (const p of PAGES) expect(bridge[p]).toBe(live[p]);
    expect(final).toMatchObject(next);
    expect(bridge._headers).toBe(next._headers);
    const added = Object.keys(final).filter((n) => !(n in next));
    expect(added.sort()).toEqual(result.carried.map((n: string) => `assets/${n}`).sort());
    expect(added).toHaveLength(5); // two entries, the lazy chunk, the worker, the stylesheet; the font is shared
  });

  it("carries one generation: a file only the build before the live one named is dropped", async () => {
    const withLeftover = { ...live, "assets/index-gone0000.js": "0" };
    const { dist } = await run(withLeftover, next);
    expect(Object.keys(read(dist))).not.toContain("assets/index-gone0000.js");
  });

  it("makes no bridge when the live pages are already the new build's", async () => {
    const { result, dist } = await run(next, next);
    expect(result).toMatchObject({ bridge: false, carried: [] });
    expect(read(dist)).toEqual(next);
  });

  it("reports a name the live site does not serve, and still carries the rest", async () => {
    const { "assets/lazy-old1CCCC.js": _gone, ...holed } = live;
    const { result } = await run(holed, next);
    expect(result.bridge).toBe(true);
    expect(result.missing).toEqual(["lazy-old1CCCC.js"]);
    expect(result.carried).toHaveLength(4);
  });

  it("touches nothing when the live site cannot be read, or reaches too many files", async () => {
    const dist = scratch(next);
    const args = { base: BASE, dist, out: join(dist, "..", "never") };
    const down = async () => new Response("", { status: 503 });
    await expect(prepare(args, { fetchImpl: down, retryMs: 0 })).rejects.toThrow("HTTP 503");
    const noPage = serve({ "index.html": "" });
    await expect(prepare(args, { fetchImpl: noPage, retryMs: 0 })).rejects.toThrow("embed.html: HTTP 404");
    const names = Array.from({ length: MAX_FILES + 1 }, (_, i) => `"./f-${String(i).padStart(8, "0")}.js"`);
    const flood = serve({ ...live, "index.html": names.join() });
    await expect(prepare(args, { fetchImpl: flood, retryMs: 0 })).rejects.toThrow(`more than ${MAX_FILES}`);
    expect(read(dist)).toEqual(next);
  });

  it("makes no bridge from a page whose own script is not served", async () => {
    const { "assets/index-old1AAAA.js": _gone, ...holed } = live;
    const dist = scratch(next);
    const args = { base: BASE, dist, out: join(dist, "never") };
    await expect(prepare(args, { fetchImpl: serve(holed), retryMs: 0 })).rejects.toThrow("index-old1AAAA.js");
    expect(read(dist)).toEqual(next);
  });

  it("makes no bridge when a page names no script in the hashed form it can follow", async () => {
    const dist = scratch(next);
    const args = { base: BASE, dist, out: join(dist, "never") };
    for (const src of ["./assets/embed.js", "./assets/embed.0a1b2c3d4e5f.js", "/js/embed-old1BBBB.js"]) {
      const odd = { ...live, "embed.html": `<script src="${src}"></script>` };
      await expect(prepare(args, { fetchImpl: serve(odd), retryMs: 0 })).rejects.toThrow("no hashed entry script");
    }
    expect(read(dist)).toEqual(next);
  });

  it("stops reading at its time cap and touches nothing", async () => {
    const dist = scratch(next);
    const hang = (_url: string, { signal }: { signal: AbortSignal }) =>
      new Promise((_, no) => {
        signal.addEventListener("abort", () => no(new Error("aborted")));
      });
    const args = { base: BASE, dist, out: join(dist, "never") };
    await expect(prepare(args, { fetchImpl: hang, retryMs: 0, capMs: 20 })).rejects.toThrow("out of time");
    expect(read(dist)).toEqual(next);
  });

  it("never takes a name that leaves assets/", () => {
    expect(hashedNames('"../../x/evil-12345678.js" "..-12345678.js" "a/../b-12345678.js"')).toEqual([
      "evil-12345678.js",
      "b-12345678.js",
    ]);
  });
});

const clock = () => {
  let t = 0;
  return {
    now: () => t,
    wait: async (ms: number) => {
      t += ms;
    },
  };
};

describe("settle", () => {
  const args = () => ({ base: BASE, dist: scratch(build("new2")) });
  const times = { quietMs: 9_000, capMs: 60_000, pollMs: 3_000 };

  it("waits for an unbroken quiet spell: a late miss starts the count again", async () => {
    const c = clock();
    // Up from 3 s, one miss at 9 s (another edge server, still on the old version), up from 12 s.
    const fetchImpl = async () => new Response("", { status: c.now() < 3_000 || c.now() === 9_000 ? 404 : 200 });
    const r = await settle(args(), { ...times, ...c, fetchImpl });
    expect(r).toMatchObject({ settled: true, misses: 2 });
    expect(r.names).toHaveLength(2);
    expect(c.now()).toBe(21_000);
  });

  it("gives up at the cap instead of holding the deploy", async () => {
    const c = clock();
    const fetchImpl = async () => {
      throw new Error("no network");
    };
    expect(await settle(args(), { ...times, ...c, fetchImpl })).toMatchObject({ settled: false });
    expect(c.now()).toBe(60_000);
  });

  it("keeps the playground's status-only verdict and single summary on success or timeout", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      for (const status of [200, 404]) {
        const fetchImpl = async () => new Response("", { status, headers: { "content-type": "text/html" } });
        const result = await main(["settle", "--base", BASE, "--dist", args().dist], { ...clock(), fetchImpl });
        expect(result).toBe(0);
      }
      expect(log.mock.calls).toEqual([
        ["settled: 2 scripts of the new build, 0 polls with a miss"],
        [
          "::warning::the bridge did not settle (at most 120 s; 2 scripts of the new build, 40 polls with a miss); deploying anyway.",
        ],
      ]);
    } finally {
      log.mockRestore();
    }
  });
});

describe("settle without a script to ask for", () => {
  it("is not settled, though nothing answered wrong", async () => {
    const dist = scratch({ ...build("new2"), "embed.html": "<p>no script</p>" });
    const fetchImpl = async () => new Response("", { status: 200 });
    expect(await settle({ base: BASE, dist }, { ...clock(), fetchImpl })).toMatchObject({ settled: false });
  });
});

describe("arrived", () => {
  // `main` prints workflow commands; on stdout in CI they would become annotations.
  beforeEach(() => void vi.spyOn(console, "log").mockImplementation(() => {}));
  afterEach(() => void vi.restoreAllMocks());
  const [live, next] = [build("old1"), build("new2")];
  /** The site at `/`: `pages` answer the two pages, `files` the rest. */
  const site = (pages: Files, files: Files) => (url: string) =>
    serve({ ...files, "": pages["index.html"]!, "embed.html": pages["embed.html"]! })(url);
  const cli = (dist: string, deps: object) => main(["arrived", "--base", BASE, "--dist", dist], deps);

  it("fails the job when the old pages are served for ever, though all their files answer", async () => {
    const c = clock();
    const dist = scratch(next);
    const fetchImpl = site(live, { ...live, ...next });
    expect(await cli(dist, { ...c, fetchImpl })).toBe(1);
    expect(c.now()).toBeGreaterThan(110_000);
    expect(c.now()).toBeLessThanOrEqual(120_000);
    const r = await arrived({ base: BASE, dist }, { ...clock(), fetchImpl });
    expect(r.wrong.join()).toContain("/ names /assets/index-old1AAAA.js, not /assets/index-new2AAAA.js");
  });

  it("fails when only one page is new, and when a new page's script is not served", async () => {
    const dist = scratch(next);
    const half = { ...next, "embed.html": live["embed.html"]! };
    expect(await cli(dist, { ...clock(), fetchImpl: site(half, { ...live, ...next }) })).toBe(1);
    expect(await cli(dist, { ...clock(), fetchImpl: site(next, live) })).toBe(1);
  });

  it.each(["index.html", "embed.html"])("waits for an HTML-only edit of %s with the same entry", async (path) => {
    const c = clock();
    const edited = { ...live, [path]: `<title>Changed</title>${live[path]}` };
    const fetchImpl = (url: string) => site(c.now() < 6_000 ? live : edited, live)(url);
    expect(await cli(scratch(edited), { ...c, fetchImpl })).toBe(0);
    expect(c.now()).toBe(6_000);
  });

  const marked = { ...next, "deploy-id.txt": "123-2\n" };
  // Use the workflow's actual switch. With the old invocation, the timeout still failed the job
  // but the smoke spy below never ran.
  const verify = (dist: string, deps: object) => {
    const command = /run: node scripts\/deploy-bridge\.mjs (arrived .+)/.exec(yml)![1]!;
    const args = command
      .replace(matrix("url"), BASE)
      .replace(`${matrix("dir")}/dist`, "DIST")
      .split(" ");
    args[args.indexOf("DIST")] = dist;
    return main(args, deps);
  };

  it("runs smoke once after the full arrival timeout and stays red even when smoke passes", async () => {
    const c = clock();
    const smoke = vi.fn(async () => 0);
    const fetchImpl = vi.fn(site(live, { ...live, ...marked }));
    expect(await verify(scratch(marked), { ...c, fetchImpl, smoke })).toBe(1);
    expect(c.now()).toBe(117_000);
    expect(fetchImpl.mock.calls.filter(([url]) => url === `${BASE}/`)).toHaveLength(40);
    expect(smoke).toHaveBeenCalledExactlyOnceWith({ site: "playground", base: BASE });
    expect(smoke.mock.invocationCallOrder[0]).toBeGreaterThan(fetchImpl.mock.invocationCallOrder.at(-1)!);
  });

  it("requires this deploy's marker even for unchanged pages, then keeps smoke's verdict", async () => {
    const dist = scratch(marked);
    const c = clock();
    const old = { ...next, "deploy-id.txt": "123-1\n" };
    const fetchImpl = (url: string) => site(next, c.now() < 3_000 ? next : c.now() < 6_000 ? old : marked)(url);
    const smoke = vi.fn(async () => 0);
    expect(await verify(dist, { ...c, fetchImpl, smoke })).toBe(0);
    expect(c.now()).toBe(6_000);
    expect(smoke).toHaveBeenCalledTimes(1);
    expect(await verify(dist, { ...c, fetchImpl, smoke: async () => 1 })).toBe(1);
    const stale = vi.fn(site(next, old));
    const started = performance.now();
    expect(await verify(dist, { ...clock(), fetchImpl: stale, smoke })).toBe(1);
    expect(stale).toHaveBeenCalledTimes(40 * 5);
    console.info(`arrival with a stale marker, 200 mock GETs: ${(performance.now() - started).toFixed(1)} ms`);
  });

  it("fails closed and still runs smoke if the job omitted the marker", async () => {
    const smoke = vi.fn(async () => 0);
    expect(await verify(scratch(next), { ...clock(), fetchImpl: site(next, next), smoke })).toBe(1);
    expect(smoke).toHaveBeenCalledTimes(1);
  });

  it("passes once both new pages and their scripts answer", async () => {
    const c = clock();
    const fetchImpl = (url: string) => site(c.now() < 9_000 ? live : next, { ...live, ...next })(url);
    expect(await cli(scratch(next), { ...c, fetchImpl })).toBe(0);
    expect(c.now()).toBe(9_000);
  });

  it("fails when the new build's own page names no script", async () => {
    const dist = scratch({ ...next, "index.html": "<p>empty</p>" });
    expect(await cli(dist, { ...clock(), fetchImpl: site(next, next) })).toBe(1);
  });
});

function docsBuild(hash: string, second = "showcase"): Files {
  const map = JSON.stringify({ "index.md": hash, [`${second}.md`]: hash });
  const html = (slug: string) =>
    `A declarative language for floor plans.<div id="hero-plan"></div><script type="module" src="/assets/app.${hash}.js"></script>` +
    `<link rel="modulepreload" href="/assets/${slug}.md.${hash}.lean.js">` +
    `<link rel="preload stylesheet" href="/assets/style.${hash}.css" as="style">` +
    `<link href="/assets/hint.${hash}.woff2" rel="preload" as="font">` +
    `<script>window.__VP_HASH_MAP__=JSON.parse(${JSON.stringify(map)});</script>`;
  return {
    "index.html": html("index"),
    "404.html": html("index"),
    [`${second}.html`]: html(second),
    "hashmap.json": map,
    [`assets/app.${hash}.js`]: `import("./@localSearchIndexroot.${hash}.js")`,
    [`assets/@localSearchIndexroot.${hash}.js`]: `import{a}from"./lazy.${hash}.js"`,
    [`assets/lazy.${hash}.js`]: "export const a=1",
    [`assets/index.md.${hash}.lean.js`]: "1",
    [`assets/index.md.${hash}.js`]: "2",
    [`assets/${second}.md.${hash}.lean.js`]: "3",
    [`assets/${second}.md.${hash}.js`]: "4",
    [`assets/style.${hash}.css`]: `@font-face{src:url(/assets/text.${hash}.woff2),url('./fallback.${hash}.woff')}`,
    [`assets/hint.${hash}.woff2`]: "preload",
    [`assets/text.${hash}.woff2`]: "regular",
    [`assets/fallback.${hash}.woff`]: "fallback",
  };
}

const docsFile = (path: string) =>
  path === "/" ? "index.html" : path.includes(".") ? decodeURIComponent(path.slice(1)) : `${path.slice(1)}.html`;
function mime(path: string) {
  if (path.endsWith(".js")) return "text/javascript";
  if (path.endsWith(".css")) return "text/css";
  if (path.endsWith(".woff2")) return "font/woff2";
  if (path.endsWith(".woff")) return "font/woff";
  return "text/html";
}
const docsServer = (files: Files) => async (url: string) => {
  const path = new URL(url).pathname;
  const rule = files._redirects?.split("\n").find((line) => line.startsWith(`${path} `));
  if (rule) return new Response(null, { status: 301, headers: { location: rule.split(" ")[1]! } });
  const body = files[docsFile(path)];
  return new Response(body, { status: body === undefined ? 404 : 200, headers: { "content-type": mime(path) } });
};

describe("docs bridge (RM9.444)", () => {
  const live: Files = { ...docsBuild("ZKakIM__"), "assets/unused.AAAAAAAA.js": "older", "private.txt": "unused" };
  const next = docsBuild("CppkvRv5");
  const args = () => ({ base: "https://docs.example", dist: scratch(next), out: join(scratch({}), "bridge") });
  beforeEach(() => void vi.spyOn(console, "log").mockImplementation(() => {}));
  afterEach(() => void vi.restoreAllMocks());
  const lines = () => vi.mocked(console.log).mock.calls.map(([line]) => String(line));

  it.each([
    { pattern: "persistent", distinct: 1, failures: 17 },
    { pattern: "rotating", distinct: 17, failures: 1 },
  ])(
    "identifies a $pattern HTML fallback despite a partial last poll (RM9.698)",
    async ({ pattern, distinct, failures }) => {
      // 239 files in 30 batches at 130 ms each, then 3 s between polls. Both
      // scenarios end with the same file and identical counts for every poll.
      const files = { ...next };
      for (let i = 0; i < 228; i++) {
        const name = `extra-${i}.abcdefgh.js`;
        files[`assets/${name}`] = "0";
        files["assets/lazy.CppkvRv5.js"] += `;import("./${name}")`;
      }
      const c = clock();
      let reads = 0;
      let fallbacks = 0;
      const serve = docsServer(files);
      const fetchImpl = async (url: string) => {
        const poll = Math.floor(reads / 239);
        if ((reads++ % 239) % 8 === 0) await c.wait(130);
        const index = pattern === "persistent" ? 227 : 211 + (poll % 17);
        if (!url.endsWith(`/extra-${index}.abcdefgh.js`)) return serve(url);
        fallbacks++;
        return new Response("<html>fallback</html>", { headers: { "content-type": "text/html" } });
      };
      await expect(docsBridge.main(["settle", BASE, scratch(files)], { ...c, fetchImpl })).rejects.toThrow(
        "keeping the bridge live",
      );
      expect(reads).toBe(17 * 239 + 168);
      expect(fallbacks).toBe(17);
      expect(lines()).toEqual([
        ...Array.from({ length: 17 }, (_, i) => `docs bridge: poll ${i + 1}: 1 missing, checked 239/239 in 3900 ms`),
        "docs bridge: poll 18: 0 missing, checked 168/239 in 2730 ms",
        "docs bridge: 239 new build assets, 17 polls with a miss",
        `docs bridge: timeout, 1 missing at last check, 0 never checked, distinct files with misses: ${distinct}`,
        `docs bridge: /assets/extra-227.abcdefgh.js: HTTP 200, content-type text/html (wrong content type), failed reads: ${failures}`,
      ]);
    },
    30_000,
  );

  it("bounds poll lines, file samples and header text without truncating the counts", async () => {
    const a = args();
    const type = "text/plain; ##[warning]" + "x".repeat(60_000);
    const fetchImpl = async () => new Response("missing", { status: 404, headers: { "content-type": type } });
    await expect(
      docsBridge.main(["settle", a.base, a.dist], { ...clock(), fetchImpl, pollMs: 1, capMs: 42 }),
    ).rejects.toThrow("did not settle");
    const log = lines();
    expect(log).toHaveLength(40 + 2 + 10);
    expect(log[39]).toBe("docs bridge: poll 40: 11 missing, checked 11/11 in 0 ms");
    expect(log[40]).toBe("docs bridge: 11 new build assets, 42 polls with a miss");
    expect(log[41]).toBe(
      "docs bridge: timeout, 11 missing at last check, 0 never checked, distinct files with misses: 11",
    );
    expect(new Set(log.slice(42)).size).toBe(10);
    for (const line of log.slice(42)) expect(line).toContain("HTTP 404, content-type text/plain; ??[warning]");
    expect(log.join("\n")).not.toContain("##[");
    expect(Buffer.byteLength(log.join("\n"))).toBeLessThan(6_000);
  });

  it("reports only the latest failures, including redirects, empty bodies and interrupted reads", async () => {
    const a = args();
    const c = clock();
    const fetchImpl = async (url: string, { redirect }: RequestInit) => {
      if (!c.now()) return new Response(null, { status: 503 });
      if (url.endsWith(".css")) return new Response(" ", { headers: { "content-type": "text/css" } });
      if (url.includes("/%40") && redirect === "manual") return new Response(null, { status: 307 });
      if (url.endsWith(".woff")) throw new Error("private details");
      if (url.endsWith("/lazy.CppkvRv5.js")) {
        const res = new Response("0", { headers: { "content-type": "application/javascript" } });
        await res.text(); // A second read rejects even though the headers arrived.
        return res;
      }
      return docsServer(next)(url);
    };
    await expect(docsBridge.main(["settle", a.base, a.dist], { ...c, fetchImpl, capMs: 6_000 })).rejects.toThrow(
      "did not settle",
    );
    expect(lines()).toEqual([
      "docs bridge: poll 1: 11 missing, checked 11/11 in 0 ms",
      "docs bridge: poll 2: 4 missing, checked 11/11 in 0 ms",
      "docs bridge: 11 new build assets, 2 polls with a miss",
      "docs bridge: timeout, 4 missing at last check, 0 never checked, distinct files with misses: 11",
      "docs bridge: /assets/style.CppkvRv5.css: HTTP 200, content-type text/css (empty body), failed reads: 2",
      "docs bridge: /assets/@localSearchIndexroot.CppkvRv5.js: HTTP 307, content-type (none) (expected 200), failed reads: 2",
      "docs bridge: /assets/fallback.CppkvRv5.woff: HTTP n/a, content-type (none) (fetch failed), failed reads: 2",
      "docs bridge: /assets/lazy.CppkvRv5.js: HTTP 200, content-type application/javascript (body read failed), failed reads: 2",
    ]);
  });

  it("separates misses in a partial first poll from assets never checked", async () => {
    const a = args();
    const c = clock();
    const fetchImpl = async (url: string) => {
      if (!url.endsWith("/app.CppkvRv5.js")) return docsServer(next)(url);
      await c.wait(120_000);
      return new Response(null, { status: 404 });
    };
    await expect(docsBridge.main(["settle", a.base, a.dist], { ...c, fetchImpl })).rejects.toThrow("did not settle");
    expect(lines()).toContain("docs bridge: poll 1: 1 missing, checked 8/11 in 120000 ms");
    expect(lines()).toContain("docs bridge: 11 new build assets, 1 polls with a miss");
    expect(lines()).toContain(
      "docs bridge: timeout, 1 missing at last check, 3 never checked, distinct files with misses: 1",
    );
    expect(lines()).toContain(
      "docs bridge: /assets/app.CppkvRv5.js: HTTP 404, content-type (none) (expected 200), failed reads: 1",
    );
  });

  it("samples the last failures of up to ten recovered files if the quiet period runs out", async () => {
    const a = args();
    const c = clock();
    const fetchImpl = (url: string) => {
      if (c.now() === 0) return new Response(null, { status: 503 });
      if (c.now() === 3_000 && url.endsWith(".css"))
        return new Response("fallback", { headers: { "content-type": "text/html" } });
      return docsServer(next)(url);
    };
    await expect(docsBridge.main(["settle", a.base, a.dist], { ...c, fetchImpl, capMs: 9_000 })).rejects.toThrow(
      "keeping the bridge live",
    );
    expect(lines().slice(3, 5)).toEqual([
      "docs bridge: 11 new build assets, 2 polls with a miss",
      "docs bridge: timeout, 0 missing at last check, 0 never checked, distinct files with misses: 11",
    ]);
    const sample = lines().slice(5);
    expect(sample).toHaveLength(10);
    expect(new Set(sample).size).toBe(10);
    expect(sample).toContain(
      "docs bridge: recovered, last failure for /assets/style.CppkvRv5.css: HTTP 200, content-type text/html (wrong content type), failed reads: 2",
    );
    expect(sample).toContain(
      "docs bridge: recovered, last failure for /assets/app.CppkvRv5.js: HTTP 503, content-type (none) (expected 200), failed reads: 1",
    );
  });

  it("clears a recovered miss and still waits for a full quiet period", async () => {
    const a = args();
    const c = clock();
    const fetchImpl = (url: string) =>
      !c.now() && url.endsWith(".css") ? new Response(null, { status: 404 }) : docsServer(next)(url);
    await docsBridge.main(["settle", a.base, a.dist], { ...c, fetchImpl });
    expect(c.now()).toBe(48_000);
    expect(lines()).toHaveLength(18);
    expect(lines()[0]).toBe("docs bridge: poll 1: 1 missing, checked 11/11 in 0 ms");
    expect(lines()[16]).toBe("docs bridge: poll 17: 0 missing, checked 11/11 in 0 ms");
    expect(lines()[17]).toBe("docs bridge: 11 new build assets, 1 polls with a miss");
  });

  it("replays the old page then the new page across both uploads on a local HTTP server", async () => {
    let serving: Files = live;
    const requests: string[] = [];
    const server = createServer((req, res) => {
      const path = req.url!;
      requests.push(path);
      if (path.includes("@")) {
        res.writeHead(307, { location: path.replaceAll("@", "%40") });
        res.end();
        return;
      }
      const body = serving[docsFile(path)];
      res.writeHead(body === undefined ? 404 : 200, { "content-type": mime(path) });
      res.end(body);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("missing test port");
      const base = `http://127.0.0.1:${address.port}`;
      const { dist, out } = args();
      const entry = async () => entryOf(await (await fetch(`${base}/`)).text());
      const status = async (path: string) => {
        const response = await fetch(base + path);
        await response.arrayBuffer();
        return response.status;
      };
      const old = await entry();
      expect(old).toBe("/assets/app.ZKakIM__.js");
      const raw = "/assets/@localSearchIndexroot.ZKakIM__.js";
      const redirected = await fetch(base + raw, { redirect: "manual" });
      expect(redirected.status).toBe(307);
      expect(redirected.headers.get("location")).toBe("/assets/%40localSearchIndexroot.ZKakIM__.js");
      requests.length = 0;
      const six = () => Promise.all(Array.from({ length: 6 }, () => status(old)));
      serving = next;
      expect(await six()).toEqual(Array(6).fill(404)); // one upload, as in run 51391892543
      serving = live;
      const result = await docsBridge.prepareDocs({ base, dist, out });
      expect(result).toMatchObject({
        bridge: true,
        pages: 3,
        carried: 11,
        counts: { scripts: 7, stylesheets: 1, fonts: 3 },
      });
      expect(requests).toContain("/assets/%40localSearchIndexroot.ZKakIM__.js");
      serving = read(out);
      expect(await entry()).toBe(old);
      expect(await six()).toEqual(Array(6).fill(200));
      expect(serving["hashmap.json"]).toBe(live["hashmap.json"]);
      for (const page of ["index.html", "showcase.html", "404.html"]) expect(serving[page]).toBe(live[page]);
      // A bridge page may still fetch its stylesheet from the original edge.
      expect(live["assets/style.CppkvRv5.css"]).toBeUndefined();
      expect(serving["index.html"]).toContain("/assets/style.ZKakIM__.css");
      const c = clock();
      await docsBridge.main(["settle", base, dist], c);
      expect(c.now()).toBe(45_000);
      expect(requests).toContain("/assets/%40localSearchIndexroot.CppkvRv5.js");
      expect(requests.some((path) => path.includes("@"))).toBe(false);
      const staged = serving;
      serving = read(dist);
      expect(await six()).toEqual(Array(6).fill(200));
      expect(await entry()).toBe("/assets/app.CppkvRv5.js");
      expect(serving["index.html"]).toContain("/assets/style.CppkvRv5.css");
      await docsBridge.main(["arrived", base, dist], clock());
      for (const files of [staged, serving]) {
        for (const [path, body] of Object.entries({ ...next, ...live })) {
          if (path.startsWith("assets/") && !path.includes("unused")) expect(files[path], path).toBe(body);
        }
        expect(Object.keys(files)).not.toContain("private.txt");
        expect(Object.keys(files)).not.toContain("assets/unused.AAAAAAAA.js");
        expect(files["assets/style.ZKakIM__.css"]).toBe(live["assets/style.ZKakIM__.css"]);
      }
    } finally {
      server.closeAllConnections();
      server.close();
    }
  }, 30_000);

  it("serves removed nested routes until the switch and withholds new ones until their scripts settle", async () => {
    const a = args();
    const before: Files = {};
    for (const [path, body] of Object.entries(live)) {
      const file = path === "showcase.html" ? "adr/old.html" : path.replaceAll("showcase", "adr_old");
      before[file] = body.replaceAll("showcase", "adr_old");
    }
    before["assets/lazy.ZKakIM__.js"] = 'import("./chunks/@localSearchIndexroot.abcdefgh.js")';
    const chunk = "assets/chunks/@localSearchIndexroot.abcdefgh.js";
    before[chunk] = "export default {}";
    await docsBridge.prepareDocs(a, { fetchImpl: docsServer(before) });
    expect(() => readFileSync(join(a.out, "showcase.html"))).toThrow(/ENOENT/);
    expect(readFileSync(join(a.out, "adr/old.html"), "utf8")).toContain("/assets/adr_old.md.ZKakIM__.lean.js");
    expect(() => readFileSync(join(a.dist, "adr/old.html"))).toThrow(/ENOENT/);
    expect(readFileSync(join(a.dist, "showcase.html"), "utf8")).toBe(next["showcase.html"]);
    for (const dir of [a.out, a.dist]) expect(readFileSync(join(dir, chunk), "utf8")).toBe(before[chunk]);
  });

  it("defers a rename redirect until its destination exists and can retry from the live bridge", async () => {
    const oldSite = docsBuild("ZKakIM__", "guide");
    const unrelated = "# Keep this rule\n/guide-book /index 301\n";
    const rules = `${unrelated}/guide /manual 301\n/guide.html /manual 301\n`;
    const make = () => ({ ...args(), dist: scratch({ ...docsBuild("CppkvRv5", "manual"), _redirects: rules }) });
    const a = make();
    await docsBridge.prepareDocs(a, { fetchImpl: docsServer(oldSite) });
    const staged = read(a.out);
    const final = read(a.dist);
    const from = `${a.base}/guide`;
    // A redirect-first edge would send the visitor to a missing page under the original rules.
    expect((await docsServer({ ...staged, _redirects: rules })(from)).status).toBe(301);
    expect((await docsServer(staged)(`${a.base}/manual`)).status).toBe(404);
    expect(staged._redirects).toBe(unrelated);
    expect(await (await docsServer(staged)(from)).text()).toBe(oldSite["guide.html"]);
    expect(final._redirects).toBe(rules);
    const moved = await docsServer(final)(from);
    expect(moved.status).toBe(301);
    expect(moved.headers.get("location")).toBe("/manual");
    expect((await docsServer(final)(`${a.base}/manual`)).status).toBe(200);
    const retry = make();
    await docsBridge.prepareDocs(retry, { fetchImpl: docsServer(staged) });
    expect(read(retry.out)).toEqual(staged);
    expect(read(retry.dist)).toEqual(final);
  });

  it.each([
    ["app.CppkvRv5.js", "text/html", "<html>error</html>"],
    ["app.CppkvRv5.js", "text/javascript", " "],
    ["style.CppkvRv5.css", "text/html", "<html>error</html>"],
    ["style.CppkvRv5.css", "text/css", ""],
    ["text.CppkvRv5.woff2", "font/woff2", ""],
  ])(
    "rejects HTTP 200 for %s with invalid %s content",
    async (name, type, body) => {
      const a = args();
      const c = clock();
      const bad = vi.fn(() => new Response(body, { headers: { "content-type": type } }));
      const fetchImpl = (url: string) => (url.endsWith(name) ? bad() : docsServer(next)(url));
      await expect(docsBridge.main(["settle", a.base, a.dist], { ...c, fetchImpl })).rejects.toThrow("did not settle");
      expect(bad).toHaveBeenCalledTimes(40);
      expect(c.now()).toBe(120_000);
    },
    30_000,
  );

  it.each([
    ["app.CppkvRv5.js", 8],
    ["lazy.CppkvRv5.js", 11],
  ] as const)(
    "stops at the deadline inside the round that reads %s",
    async (name, reads) => {
      const a = args();
      const c = clock();
      const fetchImpl = vi.fn(async (url: string) => {
        // One clean round, then the first or last batch reaches the deadline with all 200s.
        if (c.now() === 3_000 && url.endsWith(name)) await c.wait(117_000);
        return docsServer(next)(url);
      });
      await expect(docsBridge.main(["settle", a.base, a.dist], { ...c, fetchImpl })).rejects.toThrow("did not settle");
      expect(c.now()).toBe(120_000);
      expect(fetchImpl).toHaveBeenCalledTimes(11 + reads);
      expect(lines()).toContain(`docs bridge: poll 2: 0 missing, checked ${reads}/11 in 117000 ms`);
      expect(lines()).toContain(
        "docs bridge: timeout, 0 missing at last check, 0 never checked, distinct files with misses: 0",
      );
    },
    30_000,
  );

  it("runs the deployment parser offline on both CI docs builds and fails on an unfamiliar page map", async () => {
    const ci = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
    const run = "run: node scripts/docs-bridge.mjs check https://archlang.uk docs-site/.vitepress/dist";
    const steps = ci.split(/\n(?= {6}- )/);
    for (const [build, op] of [
      ["docs:build", "!="],
      ["docs:build:only", "=="],
    ] as const) {
      const i = steps.findIndex((step) => step.includes(`run: npm run ${build}\n`));
      expect(i).toBeGreaterThan(0);
      expect(steps[i + 1]).toContain(run);
      expect(steps[i + 1]).toContain(`if: env.FULL_CI ${op} 'true'`);
    }
    const network = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
    const a = args();
    await docsBridge.main(["check", a.base, a.dist]);
    const bad = scratch({ ...next, "index.html": "<html>unknown page map</html>" });
    await expect(docsBridge.main(["check", a.base, bad])).rejects.toThrow("VitePress page map");
    const { "assets/text.CppkvRv5.woff2": _missing, ...missingFont } = next;
    await expect(docsBridge.main(["check", a.base, scratch(missingFont)])).rejects.toThrow("text.CppkvRv5.woff2");
    expect(network).not.toHaveBeenCalled();
  });

  it("keeps a usable bridge on a failed wait and can prepare again from it", async () => {
    const a = args();
    const result = await docsBridge.prepareDocs(a, { fetchImpl: docsServer(live) });
    const staged = read(a.out);
    const server = docsServer(staged);
    const fetchImpl = (url: string) => (url.endsWith("lazy.CppkvRv5.js") ? docsServer({})(url) : server(url));
    const c = clock();
    await expect(docsBridge.main(["settle", a.base, a.dist], { ...c, fetchImpl })).rejects.toThrow("did not settle");
    expect(c.now()).toBe(120_000);
    await expect(docsBridge.main(["arrived", a.base, a.dist], { ...clock(), fetchImpl: server })).rejects.toThrow(
      "did not arrive",
    );
    const retry = args();
    expect(await docsBridge.prepareDocs(retry, { fetchImpl: server })).toEqual(result);
    expect(read(retry.out)).toEqual(staged);
    expect(read(retry.dist)).toEqual(read(a.dist));
  }, 30_000);

  it("distinguishes first publish from an unavailable site and refuses partial reads before staging", async () => {
    const a = args();
    const down = vi.fn(async () => new Response("", { status: 503 }));
    await expect(docsBridge.prepareDocs(a, { fetchImpl: down, retryMs: 0 })).rejects.toThrow("HTTP 503");
    expect(down).toHaveBeenCalledTimes(3);
    const { "assets/lazy.ZKakIM__.js": _missing, ...broken } = live;
    await expect(docsBridge.prepareDocs(a, { fetchImpl: docsServer(broken) })).rejects.toThrow("lazy.ZKakIM__");
    for (const asset of ["style.ZKakIM__.css", "fallback.ZKakIM__.woff", "hint.ZKakIM__.woff2"]) {
      const { [`assets/${asset}`]: _absent, ...partial } = live;
      await expect(docsBridge.prepareDocs(a, { fetchImpl: docsServer(partial) })).rejects.toThrow(asset);
    }
    const mixed = { ...live, "showcase.html": next["showcase.html"]! };
    await expect(docsBridge.prepareDocs(a, { fetchImpl: docsServer(mixed) })).rejects.toThrow("different VitePress");
    const absent = vi.fn(docsServer({}));
    await expect(docsBridge.prepareDocs(a, { fetchImpl: absent })).resolves.toMatchObject({
      bridge: false,
      reason: "first publish",
    });
    expect(absent.mock.calls.map(([url]) => new URL(url).pathname)).toEqual(["/", "/hashmap.json", "/sitemap.xml"]);
    expect(read(a.dist)).toEqual(next);
    expect(existsSync(a.out)).toBe(false);
  });

  it("refuses a missing homepage on an existing site and paths outside the docs tree", async () => {
    const a = args();
    const partial = async (url: string) =>
      url.endsWith(".json")
        ? new Response("{}", { headers: { "content-type": "application/json" } })
        : docsServer({})(url);
    await expect(docsBridge.prepareDocs(a, { fetchImpl: partial })).rejects.toThrow("existing site");
    const bad = { ...live, "index.html": live["index.html"]!.replaceAll("index.md", "../escape.md") };
    const get = vi.fn(docsServer(bad));
    await expect(docsBridge.prepareDocs(a, { fetchImpl: get })).rejects.toThrow("page name");
    expect(get).toHaveBeenCalledTimes(1);
    expect(existsSync(a.out)).toBe(false);
  });

  it("bounds import discovery, deduplicates cycles and refuses one script over the limit", async () => {
    const files: Files = { ...live };
    const noise = 'import("./'.repeat(20_000);
    const roots = Object.keys(docsBuild("ZKakIM__")).filter((path) => path.startsWith("assets/"));
    const imports = Array.from({ length: MAX_FILES - roots.length }, (_, i) => {
      const name = `extra-${i}.abcdefgh.js`;
      files[`assets/${name}`] = 'import("./app.ZKakIM__.js")';
      return `import("./${name}")`;
    });
    const entry = "assets/app.ZKakIM__.js";
    files[entry] += `;/*${noise}*/${imports.join(";")}`;
    const get = vi.fn(docsServer(files));
    const started = performance.now();
    const result = await docsBridge.prepareDocs(args(), { fetchImpl: get });
    expect(result.carried).toBe(MAX_FILES);
    expect(get).toHaveBeenCalledTimes(MAX_FILES + 3);
    console.info(
      `docs prepare, ${noise.length} B noise and ${get.mock.calls.length} GETs: ${performance.now() - started} ms`,
    );
    files[entry] += ';import("./overflow.abcdefgh.js")';
    await expect(docsBridge.prepareDocs(args(), { fetchImpl: get })).rejects.toThrow(`more than ${MAX_FILES}`);
  }, 30_000);

  it("skips the extra upload when the pages already match, even with older scripts on the live site", async () => {
    const a = args();
    const fetchImpl = vi.fn(docsServer({ ...live, ...next }));
    expect(await docsBridge.prepareDocs(a, { fetchImpl })).toMatchObject({ bridge: false, reason: "identical pages" });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(existsSync(a.out)).toBe(false);
    expect(read(a.dist)).toEqual(next);
  });
});

describe("the deploy workflow", () => {
  const docsSmoke = `smoke.mjs --site ${matrix("name")}`;
  const mcpSteps = yml.slice(yml.indexOf("\n  deploy-mcp:")).split(/\n(?= {6}- )/);
  const upload = mcpSteps.findIndex((step) => step.includes("id: deploy\n"));
  const guard = mcpSteps[upload - 1]!;
  const diff = mcpSteps.find((step) => step.includes("id: changed\n"))!;
  it("checks the authorized SHA before uploading MCP and smokes only a successful upload", () => {
    expect(guard).toContain("id: current\n        if: steps.changed.outputs.run == 'true'");
    expect(guard).toContain(`CANDIDATE: \${{ needs.authorize.outputs.sha }}`);
    expect(guard).not.toContain("continue-on-error");
    const condition = "if: steps.changed.outputs.run == 'true' && steps.current.outputs.run == 'true'";
    expect(mcpSteps[upload]).toContain("wrangler deploy");
    expect(mcpSteps[upload]).toContain(condition);
    expect(mcpSteps[upload + 1]).toContain("smoke.mjs --site mcp");
    expect(mcpSteps[upload + 1]).toContain(`${condition} && steps.deploy.outcome == 'success'`);
    expect(diff).not.toContain(": deploying");
  });

  const hasTools = ["bash", "jq"].every((tool) => spawnSync(tool, ["--version"]).status === 0);
  describe.skipIf(!hasTools && !process.env.CI)("MCP upload order", { timeout: 15_000 }, () => {
    const script = (step: string) => step.split("run: |")[1]!.replace(/^ {10}/gm, "");
    const at = (seconds: number) => `2026-12-28T00:00:${seconds}Z`;
    const job = (sha: string, seconds = 30, conclusion = "success") => ({
      name: "Deploy mcp (scripted Worker)",
      conclusion: "success",
      steps: [{ name: `Deploy MCP at ${sha}`, conclusion, completed_at: at(seconds) }],
    });
    const jobs = (entries: object[]) => JSON.stringify({ total_count: entries.length, jobs: entries });
    const fixture = () => {
      const dir = scratch({});
      const git = (...args: string[]) =>
        execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], {
          cwd: dir,
          encoding: "utf8",
        }).trim();
      const commit = (name: string) => {
        writeFileSync(join(dir, "package.json"), JSON.stringify({ name }));
        git("add", "package.json");
        git("commit", "-qm", name);
        return git("rev-parse", "HEAD");
      };
      git("init", "-q", "-b", "main");
      const first = commit("first");
      const next = commit("next");
      const tip = commit("main moved again");
      git("switch", "-q", "--detach", first);
      const fork = commit("other line");
      const check = (
        candidate: string,
        recent: object[],
        expected: "run=true" | "run=false" | "error",
        { earlier = [] as object[], retry = false, requested = false, fail = "", extraRuns = 0 } = {},
      ) => {
        const ids = [3, 2, 1, ...Array.from({ length: extraRuns }, (_, i) => i + 4)];
        const runs = ids.map((id) => ({
          id,
          head_sha: tip,
          updated_at: at(id <= 3 ? 40 + id : 44 - id),
          run_attempt: id === 3 && retry ? 2 : 1,
          conclusion: id === 3 ? null : "success",
        }));
        writeFileSync(join(dir, "build"), "");
        writeFileSync(join(dir, "lookups"), "");
        writeFileSync(join(dir, "out"), "");
        writeFileSync(join(dir, "summary"), "");
        const result = spawnSync("bash", ["-s"], {
          cwd: dir,
          encoding: "utf8",
          env: {
            ...process.env,
            REPO: "owner/project",
            EVENT: requested ? "repository_dispatch" : "workflow_run",
            GITHUB_RUN_ID: "3",
            GITHUB_RUN_ATTEMPT: retry ? "2" : "1",
            GITHUB_OUTPUT: "out",
            GITHUB_STEP_SUMMARY: "summary",
            CANDIDATE: candidate,
            AFTER: candidate,
            RUNS: JSON.stringify([{ total_count: runs.length, workflow_runs: runs }]),
            CURRENT: jobs(retry ? [job(candidate, 15)] : []),
            RECENT: jobs(recent),
            EARLIER: jobs(earlier),
            FAIL_API: fail,
          },
          // Even an API failure with parseable stdout must fail the final guard.
          input: `${process.platform === "win32" ? 'jq() { command jq -b "$@"; }' : ""}
          gh() {
            if [[ "$2" == *"jobs?filter=all"* ]]; then echo "$2" >> lookups; fi
            case "$2" in
              "repos/owner/project/actions/workflows/deploy.yml/runs?branch=main&created="*)
                [ "$3 $4" = "--paginate --slurp" ] || return 1
                echo "$RUNS"
                [ "$FAIL_API" != runs ] ;;
              "repos/owner/project/actions/runs/2/jobs") echo "$RECENT" ;;
              "repos/owner/project/actions/runs/1/jobs") echo "$EARLIER" ;;
              "repos/owner/project/actions/runs/3/jobs?filter=all&per_page=100") echo "$CURRENT" ;;
              "repos/owner/project/actions/runs/2/jobs?filter=all&per_page=100")
                echo "$RECENT"
                [ "$FAIL_API" != jobs ] ;;
              "repos/owner/project/actions/runs/"*"/jobs?filter=all&per_page=100") echo "$EARLIER" ;;
              *) return 1 ;;
            esac
          }
          (
            export GITHUB_OUTPUT=build
            ${script(diff)}
          ) || exit 1
          ${script(guard)}`,
        });
        expect(readFileSync(join(dir, "build"), "utf8").trim()).toBe("run=true");
        if (expected === "error") expect(result.status).toBeGreaterThan(0);
        else expect(result.status, result.stderr).toBe(0);
        expect(readFileSync(join(dir, "out"), "utf8").trim()).toBe(expected === "error" ? "" : expected);
        const summary = readFileSync(join(dir, "summary"), "utf8").trim();
        if (expected === "run=false") {
          expect(result.stdout).toContain(`::warning::MCP commit ${candidate} was not uploaded.`);
          expect(summary).toContain(`MCP commit ${candidate} was not uploaded.`);
          expect(result.stdout).toContain(`::warning::${summary}`);
        } else expect(summary).toBe("");
        const lookups = readFileSync(join(dir, "lookups"), "utf8").trim().split("\n").filter(Boolean);
        return { log: result.stdout, summary, lookups };
      };
      return { first, next, tip, fork, check };
    };

    it("compares against the upload, even when main has moved past both commits", () => {
      const { first, next, fork, check } = fixture();
      check(next, [job(first)], "run=true");
      check(next, [job(fork)], "run=true");
      expect(check(first, [job(next)], "run=false").summary).toBe(
        `MCP commit ${first} was not uploaded. The last recorded MCP upload was its descendant ${next}.`,
      );
    });

    it("checks retries and requested redeploys even though both bypass the bundle diff", () => {
      const { first, next, check } = fixture();
      expect(check(next, [job(next)], "run=true").log).toContain("same commit requested again");
      expect(check(next, [], "run=true", { retry: true }).log).toContain(`Repeating MCP upload of ${next}`);
      check(first, [job(next)], "run=false", { retry: true });
      check(first, [job(next)], "run=false", { requested: true });
      check(next, [job(next)], "run=true", { requested: true });
    });

    it("uses upload completion across attempts, ignoring a later workflow update, skip or failure", () => {
      const { first, next, tip, check } = fixture();
      const recent = [job(first, 10), job(first, 35, "skipped"), job(first, 40, "failure")];
      // The upload succeeded, then smoke failed. A later site-only retry did not replace it.
      const earlier = [{ ...job(tip, 20), conclusion: "failure" }];
      expect(check(next, recent, "run=false", { earlier }).summary).toBe(
        `MCP commit ${next} was not uploaded. The last recorded MCP upload was its descendant ${tip}.`,
      );
      check(next, [job(tip, 10), job(first, 25)], "run=true", { earlier: [job(tip, 20)] });
    });

    it("declines to infer the last upload if an eleventh run could still contain it", () => {
      const { first, next, check } = fixture();
      // The eleventh run was updated at second 32. Only a later upload can rule it out.
      const uncertain = check(first, [job(next, 32)], "run=true", { extraRuns: 9 });
      expect(uncertain.log).toContain("::warning::Last successful MCP upload unknown");
      expect(uncertain.lookups).toHaveLength(10);
      expect(check(first, [job(next, 33)], "run=false", { extraRuns: 9 }).lookups).toHaveLength(10);
    });

    it("explains unknown history, but fails on API and comparison errors", () => {
      const { first, next, check } = fixture();
      const warning = `::warning::Last successful MCP upload unknown in bounded history. Proceeding with ${first}.`;
      expect(check(first, [], "run=true").log).toContain(warning);
      expect(check(first, [job(next), job(first)], "run=true").log).toContain(warning);
      check(first, [], "error", { fail: "runs" });
      check(first, [], "error", { fail: "jobs" });
      expect(check(first, [job("a".repeat(40))], "error").log).toContain("::error::Could not compare");
    });
  });

  it("gates both docs uploads and runs the original smoke before verifying final arrival", () => {
    const steps = [
      "docs-bridge.mjs prepare",
      'wrangler deploy --assets "$RUNNER_TEMP/docs-bridge"',
      "docs-bridge.mjs settle",
      "run: wrangler deploy\n",
      docsSmoke,
      "docs-bridge.mjs arrived",
      "node scripts/indexnow.mjs",
    ].map((s) => yml.indexOf(s));
    expect(steps.every((i) => i > 0)).toBe(true);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
  });

  it("runs prepare, the bridge, the wait, the deploy, the arrival check and the smoke check in that order", () => {
    const steps = [
      "deploy-bridge.mjs prepare",
      "wrangler deploy --assets",
      "deploy-bridge.mjs settle",
      "playground/dist/deploy-id.txt",
      "run: wrangler deploy\n",
      "deploy-bridge.mjs arrived",
      docsSmoke,
    ].map((s) => yml.indexOf(s));
    expect(steps.every((i) => i > 0)).toBe(true);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
  });

  it("runs each bridge step only when it should, and only prepare may fail quietly", () => {
    const step = (run: string) => yml.split(/\n(?= {6}- )/).find((s) => s.includes(run))!;
    const cond = (run: string) => /^ {8}if: (.+)$/m.exec(step(run))?.[1];
    const playground = "steps.npm.outputs.run == 'true' && matrix.name == 'playground'";
    expect(cond("deploy-bridge.mjs prepare")).toBe(playground);
    expect(cond("wrangler deploy --assets")).toBe("steps.bridge.outputs.bridge == 'true'");
    expect(cond("deploy-bridge.mjs settle")).toBe("steps.bridge.outputs.bridge == 'true'");
    expect(cond("playground/dist/deploy-id.txt")).toBe(playground);
    expect(step("playground/dist/deploy-id.txt")).toContain('"$GITHUB_RUN_ID" "$GITHUB_RUN_ATTEMPT"');
    expect(cond("deploy-bridge.mjs arrived")).toBe(playground);
    expect(step("deploy-bridge.mjs arrived")).toMatch(/ --smoke$/m);
    const docs = "steps.npm.outputs.run == 'true' && matrix.name == 'docs'";
    expect(cond("docs-bridge.mjs prepare")).toBe(docs);
    expect(cond('wrangler deploy --assets "$RUNNER_TEMP/docs-bridge"')).toBe(
      "steps.docs_bridge.outputs.bridge == 'true'",
    );
    expect(cond("docs-bridge.mjs settle")).toBe("steps.docs_bridge.outputs.bridge == 'true'");
    expect(cond("docs-bridge.mjs arrived")).toBe(docs);
    expect(cond("run: wrangler deploy\n")).toBe("steps.npm.outputs.run == 'true'");
    expect(cond(docsSmoke)).toBe(docs);
    expect(step("deploy-bridge.mjs prepare")).toMatch(/^ {8}timeout-minutes: 4$/m);
    expect(yml.match(/continue-on-error/g)).toHaveLength(1);
    expect(step("deploy-bridge.mjs prepare")).toContain("continue-on-error: true");
  });

  it("an unreadable live site does not fail the step: it says bridge=false", () => {
    const dir = scratch(build("new2"));
    const output = join(dir, "gh-output");
    const r = spawnSync(
      process.execPath,
      ["scripts/deploy-bridge.mjs", "prepare", "--base", "bad:", "--dist", dir, "--out", join(dir, "b")],
      { encoding: "utf8", env: { ...process.env, GITHUB_OUTPUT: output } },
    );
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("::warning::no bridge");
    expect(readFileSync(output, "utf8")).toBe("bridge=false\n");
  }, 30_000);
});

describe("docs smoke during a deploy", () => {
  const base = "https://docs.example";
  const entry = "/assets/app.12345678.js";
  const chunk = "/assets/index.md.Abcd_012.lean.js";
  const module = `<script type="module" src="${entry}"></script>`;
  const preload = `<link href='${chunk}' rel='modulepreload'>`;
  const page = (tags: string) =>
    new Response(`A declarative language for floor plans.<div id="hero-plan"></div>${tags}`, {
      headers: { "content-type": "text/html" },
    });
  const js = () => new Response("0", { headers: { "content-type": "text/javascript" } });
  const missing = () => new Response("", { status: 404, headers: { "cf-ray": "abc-ORD", "cf-cache-status": "HIT" } });
  const run = (path: string) =>
    docsChecks()
      .find((check: { name: string }) => check.name === path)
      .run(base);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("requires a direct 404 with only no-store for a missing docs module", async () => {
    const path = "/assets/__no-such-module__.js";
    const check = () => run(`${path} (404, no-store)`);
    const reply = (status: number, cache: string) => new Response("", { status, headers: { "cache-control": cache } });
    const get = vi.fn(async () => reply(404, "no-store"));
    vi.stubGlobal("fetch", get);
    expect(await check()).toEqual(["404 no-store"]);
    expect(get).toHaveBeenCalledWith(base + path, expect.objectContaining({ redirect: "manual" }));
    get.mockResolvedValueOnce(reply(200, "no-store"));
    await expect(check()).rejects.toThrow("HTTP 200, expected 404");
    get.mockResolvedValueOnce(reply(404, "public, max-age=31536000, immutable"));
    await expect(check()).rejects.toThrow("expected no-store");
    get.mockResolvedValueOnce(reply(404, "no-store, immutable"));
    await expect(check()).rejects.toThrow("expected no-store");
    get.mockResolvedValueOnce(missing());
    await expect(check()).rejects.toThrow("expected no-store");
    expect(get).toHaveBeenCalledTimes(5);
  });

  it("bounds retries on a network failure while probing the missing module", async () => {
    const get = vi.fn(async () => missing());
    vi.stubGlobal("fetch", get);
    get.mockRejectedValue(new Error("offline"));
    const start = performance.now();
    const result = run("/assets/__no-such-module__.js (404, no-store)");
    const failure = expect(result).rejects.toThrow("network error: offline");
    await vi.advanceTimersByTimeAsync(25_000);
    await failure;
    expect(get).toHaveBeenCalledTimes(6);
    console.info(`Missing module, six failed GETs (fake timers): ${(performance.now() - start).toFixed(1)} ms`);
  });

  it("still rejects a missing markdown page labelled as markdown", async () => {
    const get = vi.fn(async () => missing());
    vi.stubGlobal("fetch", get);
    const markdown = "/__no-such-page__.md (404, not markdown)";
    get.mockResolvedValueOnce(new Response("", { status: 404, headers: { "content-type": "text/markdown" } }));
    await expect(run(markdown)).rejects.toThrow("labelled");
    get.mockResolvedValueOnce(new Response("", { status: 404, headers: { "content-type": "text/html" } }));
    expect(await run(markdown)).toEqual(["404 text/html"]);
  });

  it.each(["/", "/showcase"])("reads %s once and logs a script miss even on eventual success", async (path) => {
    let first = true;
    const html = module + preload + preload + '<script src="https://other.example/assets/a.js"></script>';
    const get = vi.fn(async (url: string) => {
      if (url === base + path) return page(html);
      if (url === base + chunk && first) {
        first = false;
        return missing();
      }
      return js();
    });
    vi.stubGlobal("fetch", get);
    const result = run(path);
    await vi.advanceTimersByTimeAsync(4_999);
    expect(get.mock.calls.map(([url]) => url)).toEqual([base + path, base + entry, base + chunk]);
    await vi.advanceTimersByTimeAsync(1);
    expect(await result).toEqual(["2 scripts"]);
    expect(get).toHaveBeenCalledTimes(4);
    const log = vi.mocked(console.log).mock.calls.flat().join("\n");
    expect(log).toContain(`00:00:00.000Z docs page=${path} GET ${base}${path} attempt=1 status=200`);
    expect(log).toContain(`${chunk} attempt=1 status=404 cf-ray=abc-ORD cf-cache-status=HIT`);
    expect(log).toContain(`00:00:05.000Z docs page=${path} GET ${base}${chunk} attempt=2 status=200`);
  });

  it("fails after six misses per script, even at the page limit, without retrying the HTML", async () => {
    // About 200 kB of unfinished tags and irrelevant links before the real entries. Log elapsed
    // time for review, but assert only on work counts and the simulated retry schedule.
    const noise = "<script ".repeat(12_500) + "<link >".repeat(14_286);
    const tags = Array.from({ length: MAX_DOCS_SCRIPTS }, (_, i) => module.replace(entry, `/assets/app.${i}.js`));
    const get = vi.fn(async (url: string) => (url === `${base}/` ? page(noise + tags.join("")) : missing()));
    vi.stubGlobal("fetch", get);
    const started = performance.now();
    const failure = expect(run("/")).rejects.toThrow(
      "HTTP 404 (after 6 attempts, 5s apart) at https://docs.example/assets/app.0.js, cf-ray abc-ORD",
    );
    await vi.advanceTimersByTimeAsync(25_000);
    await failure;
    expect(get).toHaveBeenCalledTimes(1 + MAX_DOCS_SCRIPTS * 6);
    const elapsed = (performance.now() - started).toFixed(1);
    console.info(`docs, ${noise.length} B prefix and ${get.mock.calls.length} mock GETs: ${elapsed} ms`);
    get.mockClear();
    tags.push(module);
    await expect(run("/")).rejects.toThrow("more than");
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("rejects a preload without an entry, HTML in place of JS and empty scripts without retries", async () => {
    const get = vi.fn(async () => js());
    vi.stubGlobal("fetch", get);
    get.mockResolvedValueOnce(page(preload));
    await expect(run("/")).rejects.toThrow("no /assets/ entry");
    get.mockResolvedValueOnce(page(module)).mockResolvedValueOnce(page("fallback"));
    await expect(run("/")).rejects.toThrow("expected JavaScript");
    const empty = new Response(" ", { headers: { "content-type": "text/javascript" } });
    get.mockResolvedValueOnce(page(module)).mockResolvedValueOnce(empty);
    await expect(run("/")).rejects.toThrow("is empty");
    expect(get).toHaveBeenCalledTimes(5);
  });
});

describe("probe-deploy", () => {
  it("asks for each page and the script it named, and reports the version skew", async () => {
    const [live, next] = [build("old1"), build("new2")];
    // The page from the old version, its script from the new one.
    const fetchImpl = (url: string) =>
      serve(url.includes("/assets/") ? next : { ...live, "": live["index.html"]! })(url);
    const rows = await probe(BASE, 2, { fetchImpl, tickMs: 0 });
    expect(rows).toHaveLength(8);
    expect(
      new Set(rows.filter((r: { status: number }) => r.status === 404).map((r: { path: string }) => r.path)),
    ).toEqual(new Set(["/assets/index-old1AAAA.js", "/assets/embed-old1BBBB.js"]));
  });

  it("reads the entry script, and null when there is none", () => {
    expect(entryOf(build("old1")["index.html"]!)).toBe("/assets/index-old1AAAA.js");
    expect(entryOf("<script>1</script>")).toBeNull();
  });
});

it("the static sweep accepts only the missing asset's 404 change to no-store (RM9.445)", () => {
  const entry = "/assets/index-old1AAAA.js";
  const path = "/assets/no-such-file.js";
  expect(staticRequests(entry).GET).toEqual(expect.arrayContaining([entry, path]));

  const headers = { "cache-control": "public, max-age=31536000, immutable", "access-control-allow-origin": "*" };
  const base = { method: "GET", path, status: 404, headers, sha256: "body" };
  const worker = { ...base, headers: { ...headers, "cache-control": "no-store" } };
  expect(compareStaticRow(base, worker)).toBe("no-store");
  expect(compareStaticRow(worker, worker)).toBe("identical");
  expect(compareStaticRow(base, base)).toBe("diff");
  expect(compareStaticRow(worker, base)).toBe("diff");
  const found = { ...worker, status: 200 };
  expect(compareStaticRow(found, found)).toBe("diff");

  const changed = { ...worker.headers, "access-control-allow-origin": "null" };
  expect(compareStaticRow(base, { ...worker, headers: changed })).toBe("diff");
  expect(compareStaticRow(base, { ...worker, sha256: "different" })).toBe("diff");
  expect(compareStaticRow(base, found)).toBe("diff");
  const page = { ...base, path: "/no-such-page" };
  const asset = { ...base, path: entry, status: 200 };
  for (const row of [page, asset]) {
    expect(compareStaticRow(row, row)).toBe("identical");
    expect(compareStaticRow(row, { ...row, headers: worker.headers })).toBe("diff");
  }
});
