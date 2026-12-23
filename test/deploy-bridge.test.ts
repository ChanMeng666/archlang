/**
 * `scripts/deploy-bridge.mjs` and `scripts/probe-deploy.mjs` (RM9.442): the playground's two-version
 * deploy. The law: whichever version answers a page, and whichever other version live beside it
 * answers the files that page reaches, no request is a 404. The control shows a one-step deploy breaks it.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import * as bridgeScript from "../scripts/deploy-bridge.mjs";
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

describe("the deploy workflow", () => {
  const docsSmoke = `smoke.mjs --site ${matrix("name")}`;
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
    new Response(`An interface, not just an image.${tags}`, { headers: { "content-type": "text/html" } });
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
