/**
 * The playground's lazy reader of `keep site …` (site-keeps.ts, site-keeps-page.ts,
 * site-keeps-core.ts): no compile or describe chunk carries it, so the compile job runs without it
 * until the page has loaded it, and must then never say such a keep holds.
 */
import { readdirSync, readFileSync } from "node:fs";
import * as core from "archlang";
import { siteKeepReader } from "archlang/site-keeps-path";
import { describe as suite, expect, it } from "vitest";
import {
  type CompileRequest,
  createCompileClient,
  jobReady,
  loadDescribe,
  loadLint,
  loadSiteKeeps,
  runCompileJob,
  runFactsJob,
  siteNotice,
} from "../src/compile-worker.js";
import { sceneMemoStats } from "../../src/scene-memo.js";
import { SITE_KEEPS_KEY, siteKeepsNow, soon } from "../src/site-keeps.js";
import { BUNDLED_LIBS } from "../src/bundled-libs.js";
import { siteKeepsUrlFor, writesSiteKeep } from "../src/site-keeps-page.js";
// A job here runs with the other keeps' measures in. Without them: tools-on-demand.test.ts.
import "../src/keep-measures-core.js";

/** lint-core.ts's own URL, spelled here as compile-worker.test.ts spells it. */
const LINT_URL = new URL("../src/lint-core.ts", import.meta.url).href;
const DESCRIBE_URL = new URL("../src/describe-core.ts", import.meta.url).href;
const SITE_KEEPS_URL = new URL("../src/site-keeps-core.ts", import.meta.url).href;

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
  const measured = PLAN("wall partition thickness 200face left { (0,0) (4000,0) }");
  it("does not request the survey reader for an opening alone on a cold page", () => {
    expect(siteKeepsNow()).toBeUndefined();
    for (const mark of ["start", "end", "a.top", "left.top", "right.bottom"]) {
      expect(siteKeepsUrlFor(PLAN(`window on a.top at 600 from face ${mark} to jamb width 800`))).toBeUndefined();
    }
    expect(siteKeepsNow()).toBeUndefined();
  });

  it("recognises face walls outside labels and comments with bounded work", () => {
    expect(siteKeepsUrlFor('label "face left {" # face right {')).toBeUndefined();
    expect(siteKeepsUrlFor('label "from walls at" # from walls at')).toBeUndefined();
    const text = "face #".repeat(33_334);
    expect(siteKeepsUrlFor(text)).toBeUndefined();
    expect(siteKeepsUrlFor(text + "\n   left.top to jamb")).toBeUndefined();
  });

  it("never previews face points as centrelines when geometry has not loaded", () => {
    const pending = runCompileJob(req(measured));
    expect(pending.diagnostics.map((d) => d.code)).toContain("E_WALL_FACE");
    expect(pending.svg).toBe("");
    expect(siteKeepsUrlFor(PLAN("wall partition thickness 200 { (0,0) (4000,0) }"))).toBeUndefined();
    for (const lib of Object.values(BUNDLED_LIBS)) expect(lib).not.toMatch(/(?:\b|\d)face\s+(?:left|right)\b/);
  });

  it("blocks a written site keep until the facts can rule out an inactive branch", async () => {
    const conditional = req(PLAN("if 1 == 0 { keep site far max 1 }"));
    const active = req(PLAN("for i in 0..2 { if i == 1 { keep # split\n site far max 1 } }"));
    const before = runCompileJob(conditional);
    const loop = runCompileJob(active);
    for (const result of [before, loop]) {
      expect(result.errors).toEqual([]);
      expect(result.whole).toBeNull();
      expect(siteNotice(result, null)).toContain("The plan's site limits (`keep site`) were not checked.");
    }
    const normal = runCompileJob(
      req(PLAN('room id=a at (5000,8000) size 3000x3000 label "keep site terrain"\n  keep fixed a.left at 5000')),
    );
    expect(normal.errors).toEqual([]);
    expect(siteNotice(normal, null)).toBeUndefined();
    await loadDescribe(DESCRIBE_URL);
    const skipped = runFactsJob(conditional, true, true).whole;
    expect(skipped.ok).toBe(true);
    expect(skipped.keeps).toBeUndefined();
    expect(siteNotice(before, skipped)).toBeUndefined();
    const facts = runFactsJob(active, true, true).whole;
    expect(facts.keeps?.map((k) => k.unknown)).toEqual([["not-loaded"]]);
    expect(siteNotice(loop, facts)).toContain("The plan's site limits (`keep site`) were not checked.");
  });

  it("says of each site keep that it was not checked, never that it holds", async () => {
    await loadDescribe(DESCRIBE_URL);
    expect(siteKeepsNow()).toBeUndefined();
    // 20.74 % of the lot is covered: this keep holds once read, and one at 5 % is broken.
    for (const keep of ["keep site coverage max 40% hard", "keep site coverage max 5% hard", "keep site far max 1.2"]) {
      const r = runCompileJob(req(PLAN(keep)));
      expect(r.errors).toEqual([]);
      expect(r.svg).not.toBe("");
      expect(siteNotice(r, r.whole)).toContain("The plan's site limits (`keep site`) were not checked.");
      expect(r.whole!.keeps!.map((k) => [k.holds, k.unknown])).toEqual([[false, ["not-loaded"]]]);
      const said = r.diagnostics.filter((d) => d.code === "W_KEEP_VIOLATED");
      expect(said.map((d) => /was not checked/.test(d.message))).toEqual(keep.endsWith("hard") ? [true] : []);
    }
  });

  it("with lint on, a plan with no site keep is resolved once and drawn once", async () => {
    await loadLint(LINT_URL);
    expect(siteKeepsNow()).toBeUndefined();
    // Two rooms whose labels meet: `annotation-overlap` reads the Scene, the compile's own.
    const src = `plan "P" {\n  site { street south }\n  room id=a at (0,0) size 4000x3000 label "Hall"\n  room id=b at (4000,0) size 3000x3000 label "Bath"\n  keep fixed a.left at 0\n}\n`;
    expect(writesSiteKeep(src)).toBe(true); // the words are there; no site keep is
    core.clearCache();
    // The first render's lint asks for the annotated Scene; from then on each compile offers its own.
    runCompileJob(req(src, { lintProfile: "residential-basic" }));
    const before = sceneMemoStats();
    const r = runCompileJob(req(src.replace("Bath", "Bath 2"), { seq: 2, lintProfile: "residential-basic" }));
    expect(r.errors).toEqual([]);
    expect(r.lint).not.toBeNull();
    const after = sceneMemoStats();
    // lint, which carries the reader, found the Scene the reader-less compile drew: one resolution,
    // one Scene. (Keyed by the reader, lint resolves again and draws its own: no hit, two Scenes.)
    expect(after.hits - before.hits).toBe(1);
    expect(after.size - before.size).toBe(1);
  });

  it("keeps a legal window visible and discloses an unchecked join when the reader fails", async () => {
    const src = `plan "Two roofs" {
      units mm
      roof polygon (0,0) (6000,0) (6000,4000) (0,4000) ridge x pitch 35
      roof polygon (8000,0) (14000,0) (14000,4000) (8000,4000) ridge x pitch 35
      roof_window at (3000,1000) width 780 length 1180
    }`;
    expect(siteKeepsNow()).toBeUndefined();
    const original = (globalThis as { Worker?: unknown }).Worker;
    (globalThis as { Worker?: unknown }).Worker = undefined;
    try {
      for (const offline of [true, false]) {
        const client = createCompileClient(undefined, {
          siteKeepsFor: () => (offline ? Promise.reject(new Error("offline")) : new Promise<string>(() => {})),
          siteKeepsWaitMs: 5,
        });
        const preview = (await client.run(req(src)))!;
        expect(preview.errors).toEqual([]);
        expect(preview.svg).toContain('data-arch-kind="roof_window"');
        expect(preview.svg).toEqual(core.compile(src, { annotate: true }).svg);
        expect(siteNotice(preview, preview.whole)).toContain("Roof window joins were not checked");
      }
    } finally {
      (globalThis as { Worker?: unknown }).Worker = original;
    }
    const none = runCompileJob(req(src.replace("roof_window at", "# roof_window at")));
    expect(siteNotice(none, none.whole)).toBeUndefined();
    const single = runCompileJob(req(src.replace("roof polygon (8000", "# roof polygon (8000")));
    expect(single.errors).toEqual([]);
    expect(siteNotice(single, single.whole)).toBeUndefined();
    // The second roof will only be built after the window comes out.
    const extension = src.replace("pitch 35\n      roof_window", "pitch 35 status new\n      roof_window");
    const removed = runCompileJob(req(extension.replace("length 1180", "length 1180 status demolish")));
    expect(removed.errors).toEqual([]);
    expect(siteNotice(removed, removed.whole)).toBeUndefined();
    const kept = runCompileJob(req(extension));
    expect(kept.errors).toEqual([]);
    expect(siteNotice(kept, kept.whole)).toContain("Roof window joins were not checked");
  });

  it("has no bundled room request hidden behind an import", () => {
    const libs = Object.entries(BUNDLED_LIBS);
    expect(libs.length).toBeGreaterThan(0);
    for (const [path, source] of libs) {
      const plan = core.parse(source).plan;
      expect(plan, path).toBeTruthy();
      expect(
        JSON.stringify(plan, (_, v: unknown) => (v instanceof Map ? [...v] : v)),
        path,
      ).not.toContain('"seed":');
    }
  });

  it("does not cache an unavailable enclosure as a room", async () => {
    const src = PLAN("room id=r from   walls at (8000,9000)");
    expect(siteKeepsNow()).toBeUndefined();
    expect(runCompileJob(req(src)).diagnostics.map((d) => d.code)).toContain("E_ROOM_WALL_SHAPE");
    expect(core.compile(src).errors).toEqual([]);
  });

  it("reports only the missing reader when a door and furniture need the room", () => {
    const src = PLAN(
      "room id=r from walls at (8000,9000)\ndoor on top at r.cx - 5000 width 900\n" +
        "furniture table at (7000,10000) size 1200x800 in r",
    ).replace("wall exterior", "wall id=top exterior");
    expect(siteKeepsNow()).toBeUndefined();
    expect(core.compile(src).errors).toEqual([]);
    expect(runCompileJob(req(src)).diagnostics.map((d) => d.code)).toEqual(["E_ROOM_WALL_SHAPE"]);
  });

  it("draws a provisional survey on a failed load, then checks it on the next request", async () => {
    const src =
      'plan "地形" { site { terrain # survey\n { tri (0,0,0) (1000,0,0) (2000,0,0) } }\n' +
      "  wall exterior thickness 100 { (0,0) (1000,0) }\n}";
    expect(siteKeepsUrlFor(PLAN(""))).toBeUndefined();
    expect(siteKeepsNow()).toBeUndefined();
    expect(runCompileJob(req('plan "terrain" { room at (0,0) size 3000x3000 label "" }')).unchecked).toBeUndefined();
    const original = (globalThis as { Worker?: unknown }).Worker;
    (globalThis as { Worker?: unknown }).Worker = undefined;
    try {
      let offline = true;
      const client = createCompileClient(undefined, {
        siteKeepsFor: (source) => (offline ? Promise.reject(new Error("offline")) : siteKeepsUrlFor(source)),
      });
      const preview = await client.run(req(src));
      expect(preview?.svg).toContain("<svg");
      expect(preview?.errors).toEqual([]);
      expect(preview?.unchecked).toEqual({ terrain: true, lot: false });
      expect(siteNotice(preview!, undefined)).toBe(
        "The description did not load. Terrain checks did not load. Reload the page to try again.",
      );
      offline = false;
      const checked = await client.run(req(src, { seq: 2 }));
      expect(checked?.unchecked).toBeUndefined();
      expect(siteNotice(checked!, checked!.whole)).toBeUndefined();
      expect(siteNotice(preview!, null)).toContain("Terrain checks did not load.");
      expect(checked?.diagnostics.map((d) => d.code)).toEqual(["E_TERRAIN_DEGENERATE"]);
      expect(checked?.diagnostics).toEqual(core.compile(src).diagnostics);
      expect(siteKeepsUrlFor(src.replace("terrain", "ground 0terrain"))).toBe(SITE_KEEPS_URL);
    } finally {
      (globalThis as { Worker?: unknown }).Worker = original;
    }
  });

  it("loads the reader on a face keyword, then retries the same drawing with resolved axes", async () => {
    expect(await siteKeepsUrlFor(measured)).toBe(SITE_KEEPS_URL);
    expect(siteKeepsUrlFor('label "A # B" ' + measured)).toBe(SITE_KEEPS_URL);
    expect(siteKeepsUrlFor('label "A \\"# B" ' + measured)).toBe(SITE_KEEPS_URL);
    expect(siteKeepsUrlFor(measured.replace("face left", "face # side\n left"))).toBe(SITE_KEEPS_URL);
    for (const side of ["left", "right"])
      expect(siteKeepsUrlFor(measured.replace("left {", `${side} # turn\n  # next\r\n {`))).toBe(SITE_KEEPS_URL);
    expect(siteKeepsUrlFor("keep site coverage max 40%")).toBe(SITE_KEEPS_URL);
    expect(siteKeepsUrlFor("site { terrain {} }")).toBe(SITE_KEEPS_URL);
    const result = runCompileJob(req(measured));
    expect(result.errors).toEqual([]);
    expect(result.svg).toBe(core.compile(measured, { annotate: true }).svg);
  });

  it("loads the same reader for roof windows and checks joined faces", async () => {
    const src = `plan "Wing" {
      units mm
      wall id=a exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
      wall id=b exterior thickness 200 { (2000,6000) (6000,6000) (6000,9000) (2000,9000) close }
      roof overhang 200 wall a ridge x pitch 45 eaves 1000
      roof overhang 200 wall b ridge y pitch 45 eaves 1000
      roof_window at (3000,5000) width 800 length 1000
    }`;
    expect(await siteKeepsUrlFor(src)).toBe(SITE_KEEPS_URL);
    expect(runCompileJob(req(src)).diagnostics.map((d) => d.code)).toContain("E_ROOF_WINDOW_FACE");
    expect(runCompileJob(req(src.replace("(3000,5000)", "(1200,4500)"))).diagnostics).toEqual([]);
  });

  it("loads the enclosure reader on the phrase and rechecks the same text", async () => {
    const src = PLAN("room id=r from   walls at (8000,9000)");
    expect(await siteKeepsUrlFor(src)).toBe(SITE_KEEPS_URL);
    const titled = src.replaceAll("\n", " ").replace('plan "S"', 'plan "Survey #1"');
    expect(core.compile(titled).errors).toEqual([]);
    expect(siteKeepsUrlFor(titled)).toBe(SITE_KEEPS_URL);
    const out = runCompileJob(req(src));
    expect(out.errors).toEqual([]);
    expect(out.whole?.rooms).toMatchObject([{ id: "r", area_m2: 120, net_area_m2: 115.64 }]);
    expect(out.svg).toBe(core.compile(src, { annotate: true }).svg);
  });

  it("with the reader loaded, the job's facts are describe()'s", async () => {
    // The page's own load: the chunk publishes the reader when it runs.
    await siteKeepsUrlFor(PLAN("keep site coverage max 40% hard"));
    expect(siteKeepsNow()).toBe(siteKeepReader);
    for (const keep of ["keep site coverage max 40% hard", "keep site coverage max 5% hard", "keep site far max 1.2"]) {
      const src = PLAN(keep);
      const r = runCompileJob(req(src));
      expect(JSON.stringify(r.whole!.keeps)).toBe(JSON.stringify(core.describe(src).keeps));
      expect(siteNotice(r, r.whole)).toBeUndefined();
      expect(r.diagnostics.some((d) => /was not checked/.test(d.message))).toBe(false);
      // The facts that follow a drawing, and the Paths drawing beside them, read it too.
      const later = runFactsJob(req(src, { paths: true }), true);
      expect(later.whole).toEqual(r.whole);
      expect(later.paths?.svg).toBe(runCompileJob(req(src, { paths: true })).paths!.svg);
    }
    expect(runCompileJob(req(PLAN("keep site coverage max 40% hard"))).whole!.keeps![0]!.holds).toBe(true);
  });
});

suite("the reader loads only for a source that writes `keep site`", () => {
  it("reads the words, wherever a statement may put them", () => {
    expect(writesSiteKeep(PLAN("keep site far max 1"))).toBe(true);
    expect(writesSiteKeep('plan "S" {\n  keep\n    site far max 1\n}')).toBe(true);
    // A comment and a line break may stand between the two words.
    const split = PLAN("keep # the brief's figure\n    site coverage max 40% hard");
    expect(writesSiteKeep(split)).toBe(true);
    expect(core.describe(split).keeps!.map((k) => k.holds)).toEqual([true]);
    expect(writesSiteKeep(PLAN("for i in 0..1 {\n    keep\n\n    #x\n    site far max 1\n  }"))).toBe(true);
    expect(writesSiteKeep('plan "S" { room at (0,0) size 3000x3000 label "R" }')).toBe(false);
    expect(writesSiteKeep('plan "S" { site { street south } }')).toBe(false);
  });

  it("no import and no component brings a site keep the source does not write", () => {
    // Otherwise a source without the words could need the reader. Both are refused where written.
    const lib = 'plan "L" {\n  room at (0,0) size 1000x1000 label "x"\n  keep site far max 1\n}\n';
    const world = { read: (p: string) => (p.endsWith("lib.arch") ? lib : null) };
    const user = `plan "S" {\n  import "lib.arch" as w\n  place w() as k at (0,0)\n}\n`;
    expect(writesSiteKeep(user)).toBe(false);
    const whole = core.describe(user, { world });
    expect(whole.keeps ?? []).toEqual([]);
    expect(whole.ok).toBe(false);
    const inside =
      'plan "S" {\n  component c() {\n    room at (0,0) size 1000x1000 label "x"\n    keep site far max 1\n  }\n  place c() as k at (0,0)\n}\n';
    expect(core.describe(inside).keeps ?? []).toEqual([]);
    expect(core.describe(inside).ok).toBe(false);
  });

  it("a load that never settles is waited for no longer than the limit", async () => {
    const never = new Promise<string>(() => {});
    expect(await soon(never, 30)).toBeUndefined();
    expect(await soon(Promise.resolve("u"), 30)).toBe("u");
    expect(await soon(Promise.reject(new Error("offline")), 30)).toBeUndefined();
    // The client runs the request without the reader's URL once the wait is over.
    const original = (globalThis as { Worker?: unknown }).Worker;
    (globalThis as { Worker?: unknown }).Worker = undefined;
    try {
      const client = createCompileClient(undefined, { siteKeepsFor: () => never, siteKeepsWaitMs: 30 });
      const stuck = req(PLAN("keep site far max 1"), { seq: 9 });
      expect(await client.run(stuck)).not.toBeNull();
      expect(stuck.siteKeepsUrl).toBeUndefined();
    } finally {
      (globalThis as { Worker?: unknown }).Worker = original;
    }
  });

  it("the page's wait for the URL and the job's for the reader are one wait", async () => {
    const original = (globalThis as { Worker?: unknown }).Worker;
    const sent: CompileRequest[] = [];
    (globalThis as { Worker?: unknown }).Worker = class {
      addEventListener() {}
      terminate() {}
      postMessage(r: CompileRequest) {
        sent.push(r);
      }
    };
    try {
      const client = createCompileClient(undefined, {
        siteKeepsFor: () => new Promise((r) => setTimeout(() => r("https://example.invalid/site-keeps.js"), 60)),
        siteKeepsWaitMs: 4000,
        timeoutMs: 60_000,
      });
      void client.run(req(PLAN("keep site far max 1"), { seq: 1 }));
      await expect.poll(() => sent.length).toBe(1);
      expect(sent[0]!.siteKeepsWaitMs).toBeLessThanOrEqual(3945);
      expect(sent[0]!.siteKeepsWaitMs).toBeGreaterThanOrEqual(0);
    } finally {
      (globalThis as { Worker?: unknown }).Worker = original;
    }
  });

  it("facts that follow a drawing made without the reader are read without it", async () => {
    await loadDescribe(DESCRIBE_URL);
    await loadSiteKeeps(SITE_KEEPS_URL);
    const src = req(PLAN("keep site coverage max 40% hard"));
    const keep = (facts: { whole: { keeps?: readonly { holds: boolean; unknown?: readonly string[] }[] } | null }) =>
      facts.whole!.keeps!.map((k) => [k.holds, k.unknown ?? null]);
    expect(keep(runFactsJob(src, true))).toEqual([[true, null]]);
    expect(keep(runFactsJob(src, true, true))).toEqual([[false, ["not-loaded"]]]);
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

  it("a job waits for the reader its request names, by the door lint and describe load through", async () => {
    const published = globalThis as Record<string, unknown>;
    const loaded = published[SITE_KEEPS_KEY];
    const view = { lintProfile: null, accessible: false };
    try {
      delete published[SITE_KEEPS_KEY];
      // A render in view mode waits for the reader, and never for lint or describe().
      expect(jobReady(view)).toBe(true);
      expect(jobReady({ ...view, describeUrl: "https://elsewhere.invalid/x.js" })).toBe(true);
      expect(jobReady({ ...view, siteKeepsUrl: SITE_KEEPS_URL })).toBe(false);
      await expect(loadSiteKeeps("https://elsewhere.invalid/x.js")).rejects.toThrow(/this build's origin/);
      await expect(loadSiteKeeps(undefined)).rejects.toThrow(/carries no siteKeepsUrl/);
    } finally {
      published[SITE_KEEPS_KEY] = loaded;
    }
    expect(await loadSiteKeeps(SITE_KEEPS_URL)).toBe(siteKeepReader);
    expect(jobReady({ ...view, siteKeepsUrl: SITE_KEEPS_URL })).toBe(true);
  });

  it("every compile and describe the playground runs through the two doors hands the reader on", () => {
    // The doors' third argument is optional, so a call that leaves it out compiles and says of a
    // held site keep that it was not checked. Each call ends in the loaded reader, or in the
    // `site` its caller read from `siteKeepsNow()`. What a real page then shows is e2e's to prove.
    const files = readdirSync(new URL("../src/", import.meta.url)).filter((f) => f.endsWith(".ts"));
    const seen: string[] = [];
    for (const f of files) {
      const src = text(f);
      const names = [
        ...(/import \{([^}]*)\} from "\.\/compiler\.js"/.exec(src)?.[1] ?? "").split(","),
        ...(/import \{([^}]*)\} from "\.\/describe-core\.js"/.exec(src)?.[1] ?? "").split(","),
        // The describe door's functions, handed in once it has loaded.
        ...[...src.matchAll(/\{([\w ,]+)\}: Describes/g)].flatMap((m) => m[1]!.split(",")),
      ]
        .map((n) => n.trim())
        .filter((n, i, all) => ["compile", "describe", "compileWithWalks"].includes(n) && all.indexOf(n) === i);
      for (const name of names) {
        for (const m of src.matchAll(new RegExp(`(?<![.\\w])${name}\\(`, "g"))) {
          // The call's own text: to its closing bracket.
          let depth = 0;
          let end = m.index + m[0].length - 1;
          for (; end < src.length; end++) {
            if (src[end] === "(") depth++;
            else if (src[end] === ")" && --depth === 0) break;
          }
          const call = src.slice(m.index, end + 1);
          // Not a call: the name in a comment, or in a quoted message.
          const line = src.slice(src.lastIndexOf("\n", m.index) + 1, m.index);
          if (/^\s*(?:\*|\/\*)|\/\/|[`"']/.test(line)) continue;
          seen.push(f);
          // `compile` also takes captions, measures, sheet renderers and, on the main page, edit advice (keep-measures.test.ts).
          expect(call, `${f}: ${call}`).toMatch(
            name === "compile"
              ? /,\s*(?:siteKeepsNow\(\)|site),\s*(?:describeDoor\.value\?\.captions|undefined),\s*(?:KEEP_MEASURES,\s*SHEET_RENDERERS,\s*(?:EDIT_ADVICE|adviceFor\(req\))|keepMeasuresNow\(\) \?\? pendingMeasures,\s*sheetRenderersNow\(\)),?\s*\)$/
              : /,\s*(?:siteKeepsNow\(\)|site)(?:,\s*adviceFor\(req\))?,?\s*\)$/,
          );
        }
      }
    }
    for (const f of ["actions.ts", "preview3d.ts", "embed.ts", "compile-worker.ts"]) expect(seen, f).toContain(f);
  });

  it("every compile and describe called straight from the package has the reader in it", () => {
    // `archlang` is the whole package: its functions take no reader and read the site keeps themselves. A module that
    // imports one of them (edit-mode.ts's brief) must therefore hand none on, and get the keep's true answer.
    const src = PLAN("keep site coverage max 40% hard");
    const wholeOnes: Record<string, () => unknown> = {
      describe: () => core.describe(src, { noCache: true } as Parameters<typeof core.describe>[1]).keeps![0]!.holds,
      compile: () => core.compile(src, { noCache: true }).diagnostics.length === 0,
    };
    const seen: string[] = [];
    for (const f of readdirSync(new URL("../src/", import.meta.url)).filter((n) => n.endsWith(".ts"))) {
      const all = text(f);
      const names = [...all.matchAll(/^import \{([^}]*)\} from "archlang";/gm)]
        .flatMap((m) => m[1]!.split(","))
        .map((n) => n.trim())
        .filter((n) => ["compile", "describe", "describeLevel", "compileWithWalks"].includes(n));
      for (const name of names.filter((n) => n !== "describeLevel")) {
        seen.push(`${f} ${name}`);
        expect(wholeOnes[name]?.(), `${f}: ${name}`).toBe(true);
        for (const [call] of all.matchAll(new RegExp(`(?<![.\\w\`])${name}\\((?:[^()]|\\([^()]*\\))*\\)`, "g")))
          expect(call, f).not.toMatch(/siteKeepsNow|,\s*site\b/);
      }
    }
    expect(seen).toEqual(["edit-mode.ts describe"]);
  });
});
