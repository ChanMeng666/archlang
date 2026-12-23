/**
 * `scripts/deploy-bridge.mjs` and `scripts/probe-deploy.mjs` (RM9.442): the playground's two-version
 * deploy. The law: whichever version answers a page, and whichever other version live beside it
 * answers the files that page reaches, no request is a 404. The control shows a one-step deploy breaks it.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import * as bridgeScript from "../scripts/deploy-bridge.mjs";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { entryOf, probe } from "../scripts/probe-deploy.mjs";

const { hashedNames, MAX_FILES, PAGES, prepare, settle } = bridgeScript;
const BASE = "https://play.example";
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

  it("never takes a name that leaves assets/", () => {
    expect(hashedNames('"../../x/evil-12345678.js" "..-12345678.js" "a/../b-12345678.js"')).toEqual([
      "evil-12345678.js",
      "b-12345678.js",
    ]);
  });
});

describe("settle", () => {
  const clock = () => {
    let t = 0;
    return {
      now: () => t,
      wait: async (ms: number) => {
        t += ms;
      },
    };
  };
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

describe("the deploy workflow", () => {
  const yml = readFileSync(new URL("../.github/workflows/deploy.yml", import.meta.url), "utf8");
  it("runs prepare, the bridge, the wait, the deploy and the smoke check in that order", () => {
    const steps = [
      "deploy-bridge.mjs prepare",
      "wrangler deploy --assets",
      "deploy-bridge.mjs settle",
      "run: wrangler deploy\n",
      "smoke.mjs --site ${{ matrix.name }}",
    ].map((s) => yml.indexOf(s));
    expect(steps.every((i) => i > 0)).toBe(true);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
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
