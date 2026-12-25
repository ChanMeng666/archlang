/**
 * The playground's lazy reader of `keep site …` (site-keeps.ts, site-keeps-page.ts,
 * site-keeps-core.ts): no compile or describe chunk carries it, so the compile job runs without it
 * until the page has loaded it, and must then never say such a keep holds.
 */
import { readFileSync } from "node:fs";
import { describe as coreDescribe } from "archlang";
import { siteKeepReader } from "archlang/site-keeps-path";
import { describe as suite, expect, it } from "vitest";
import { type CompileRequest, createCompileClient, runCompileJob } from "../src/compile-worker.js";
import { adoptSiteKeeps, loadSiteKeeps, siteKeepsNow, writesSiteKeep } from "../src/site-keeps.js";

const text = (f: string): string => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
const PLAN = (keep: string): string =>
  `plan "S" {\n  units mm\n  site { street south boundary (0,0) (20000,0) (20000,30000) (0,30000) }\n  wall exterior thickness 200 { (5000,8000) (15000,8000) (15000,20000) (5000,20000) close }\n  ${keep}\n}\n`;
const req = (source: string, over: Partial<CompileRequest> = {}): CompileRequest => ({
  seq: 1,
  source,
  theme: "",
  accessible: false,
  paths: false,
  lintProfile: null,
  ...over,
});

// First in the file: nothing has loaded the reader yet.
suite("a compile job without the reader of the site keeps", () => {
  it("says of each site keep that it was not checked, never that it holds", () => {
    expect(siteKeepsNow()).toBeUndefined();
    // 20.74 % of the lot is covered: this keep holds once read, and one at 5 % is broken.
    for (const keep of ["keep site coverage max 40% hard", "keep site coverage max 5% hard", "keep site far max 1.2"]) {
      const r = runCompileJob(req(PLAN(keep)));
      expect(r.errors).toEqual([]);
      expect(r.svg).not.toBe("");
      expect(r.whole.keeps!.map((k) => [k.holds, k.unknown])).toEqual([[false, ["not-loaded"]]]);
      const said = r.diagnostics.filter((d) => d.code === "W_KEEP_VIOLATED");
      expect(said.map((d) => /was not checked/.test(d.message))).toEqual(keep.endsWith("hard") ? [true] : []);
    }
  });

  it("with the reader loaded, the job's facts are describe()'s", () => {
    adoptSiteKeeps(siteKeepReader);
    expect(siteKeepsNow()).toBe(siteKeepReader);
    for (const keep of ["keep site coverage max 40% hard", "keep site coverage max 5% hard", "keep site far max 1.2"]) {
      const src = PLAN(keep);
      const r = runCompileJob(req(src));
      expect(JSON.stringify(r.whole.keeps)).toBe(JSON.stringify(coreDescribe(src).keeps));
      expect(r.diagnostics.some((d) => /was not checked/.test(d.message))).toBe(false);
    }
    expect(runCompileJob(req(PLAN("keep site coverage max 40% hard"))).whole.keeps![0]!.holds).toBe(true);
  });
});

suite("the reader loads only for a source that writes `keep site`", () => {
  it("reads the words, wherever a statement may put them", () => {
    expect(writesSiteKeep(PLAN("keep site far max 1"))).toBe(true);
    expect(writesSiteKeep('plan "S" {\n  keep\n    site far max 1\n}')).toBe(true);
    expect(writesSiteKeep(PLAN("keep fixed a.left at 0"))).toBe(false);
    expect(writesSiteKeep('plan "S" { site { street south } }')).toBe(false);
  });

  it("the client attaches the reader's URL to such a request, and to no other", async () => {
    const original = (globalThis as { Worker?: unknown }).Worker;
    (globalThis as { Worker?: unknown }).Worker = undefined; // no worker: the page runs the job
    try {
      const asked: string[] = [];
      const client = createCompileClient(undefined, {
        siteKeepsFor: (source) => {
          asked.push(source);
          return writesSiteKeep(source) ? Promise.resolve("https://example.invalid/site-keeps.js") : undefined;
        },
      });
      const plain = req('plan "P" {\n  room at (0,0) size 3000x3000 label "R"\n}\n');
      await client.run(plain);
      expect(plain.siteKeepsUrl).toBeUndefined();
      const kept = req(PLAN("keep site far max 1"), { seq: 2 });
      await client.run(kept);
      expect(kept.siteKeepsUrl).toBe("https://example.invalid/site-keeps.js");
      // A load that fails runs the request all the same, without the URL.
      const failing = createCompileClient(undefined, { siteKeepsFor: () => Promise.reject(new Error("offline")) });
      const lost = req(PLAN("keep site far max 1"), { seq: 3 });
      expect(await failing.run(lost)).not.toBeNull();
      expect(lost.siteKeepsUrl).toBeUndefined();
      expect(asked).toHaveLength(2);
    } finally {
      (globalThis as { Worker?: unknown }).Worker = original;
    }
  });

  it("the door publishes the reader under the key the loader reads, and by its own URL", () => {
    const key = (f: string) => /^(?:export )?const SITE_KEEPS_KEY = "([\w$]+)";$/m.exec(text(f))?.[1];
    expect(key("site-keeps-core.ts")).toBeTruthy();
    expect(key("site-keeps.ts")).toBe(key("site-keeps-core.ts"));
    expect(text("site-keeps-core.ts")).toMatch(
      /^\(globalThis as Record<string, unknown>\)\[SITE_KEEPS_KEY\] = siteKeepReader;$/m,
    );
    expect(text("site-keeps-core.ts")).toMatch(/^export const SITE_KEEPS_URL = import\.meta\.url;$/m);
    // The worker imports site-keeps.ts: no literal `import()` of the door there or in the job.
    const LITERAL = /(?<!\btypeof\s+)\bimport\s*\(\s*["'`]\.\/site-keeps-core\.js/;
    expect(LITERAL.test('const m = await import("./site-keeps-core.js");'), "the probe is live").toBe(true);
    // Read in code, not comments (the door's own header names the form it avoids).
    const code = (f: string) =>
      text(f)
        .split("\n")
        .filter((l) => !/^\s*(?:\*|\/\/|\/\*)/.test(l))
        .join("\n");
    for (const f of ["site-keeps.ts", "compile-worker.ts"]) expect(code(f), f).not.toMatch(LITERAL);
    expect(code("site-keeps-page.ts")).toMatch(LITERAL);
  });

  it("once loaded, the loader answers with the reader it has and fetches nothing", async () => {
    // Already loaded above: the loader answers with what it has, whatever the URL.
    await expect(loadSiteKeeps("https://elsewhere.invalid/x.js", import.meta.url)).resolves.toBe(siteKeepReader);
  });
});
