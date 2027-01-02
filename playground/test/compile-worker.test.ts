/**
 * The compile job the playground runs in a Web Worker (card MP6, ruling MP-D6), and its page-side
 * client. The job must be what the page computed before, call for call; what it returns must cross
 * the worker boundary unchanged (structured clone); and the client must let the newest request win
 * and fall back to the page when the worker fails. The page itself is `playground/e2e/editing.spec.ts`
 * (the worker and the page draw byte-identical plans; typing into a big plan is never a long task).
 */
import { readFileSync } from "node:fs";
import { compile, describe, diagnosticToJson, lint, THEMES } from "archlang";
import { afterEach, beforeAll, describe as suite, expect, it } from "vitest";
import {
  type CompileRequest,
  type CompileResult,
  compileOptionsFor,
  createCompileClient,
  jobReady,
  loadDescribe,
  loadLint,
  type PlanFacts,
  runCompileJob,
  sceneFor,
} from "../src/compile-worker.js";
import { xmlText } from "../../src/text-safe.js";
import { spokenCaption } from "../../test/helpers/spoken-caption.js";
import { buildLlmPrompt } from "../src/llm-prompt-text.js";
import { extractKnobs } from "../src/knobs.js";
// What a direct `runCompileJob` needs loaded for a plan with a table or a ground layer. The same jobs without it
// are tools-on-demand.test.ts's.
import "../src/tools-core.js";

/**
 * lint-core.ts's own URL (its `LINT_URL`), spelled here rather than imported: importing it would run
 * it, and it publishes `lint` when it runs, which the first suite must see not yet done.
 */
const LINT_URL = new URL("../src/lint-core.ts", import.meta.url).href;
/** describe-core.ts's (its `DESCRIBE_URL`), likewise. */
const DESCRIBE_URL = new URL("../src/describe-core.ts", import.meta.url).href;

const example = (name: string) =>
  readFileSync(new URL(`../../examples/${name}.arch`, import.meta.url), "utf8").replace(/\r\n?/g, "\n");
/** A one-storey plan, a parametric one (knobs), two multi-storey ones and the big one. */
const NAMES = ["laneway-house", "parametric", "townhouse", "garden-house", "hillside-villa"];
const THEME = Object.keys(THEMES).find((k) => k !== "default")!;
const BROKEN = `plan "B" {\n  units mm\n  romo at (0,0) size 4000x3000\n}`;

const req = (source: string, over: Partial<CompileRequest> = {}): CompileRequest => ({
  seq: 1,
  source,
  theme: "",
  accessible: false,
  paths: false,
  lintProfile: null,
  ...over,
});

// First in the file: it sees the module before anything has loaded `lint`.
suite("lint loads with the editor's first request (card 3.19b)", () => {
  const original = (globalThis as { Worker?: unknown }).Worker;
  afterEach(() => {
    (globalThis as { Worker?: unknown }).Worker = original;
  });
  // A plan that compiles and that lint reports on (a bedroom with no door and no window), so the
  // lint result below is not an empty list either way.
  const src = `plan "E2E" {\n  units mm\n  wall exterior thickness 150 { (0,0) (6000,0) (6000,4000) (0,4000) close }\n  room id=a at (0,0) size 6000x4000 label "Bedroom"\n}`;

  it("a request without the editor runs with no lint loaded; one from the editor waits for it", async () => {
    // No module has loaded it: a view-mode render needs none, an editor's render does.
    expect(jobReady(req(src))).toBe(true);
    expect(jobReady(req(src, { lintProfile: "" }))).toBe(false);
    expect(runCompileJob(req(src)).lint).toBeNull();
    expect(() => runCompileJob(req(src, { lintProfile: "" }))).toThrow(/lint has not loaded/);
    (globalThis as { Worker?: unknown }).Worker = undefined;
    const client = createCompileClient();
    // A request from the editor with no URL to load lint from is refused, and settles.
    await expect(client.run(req(src, { lintProfile: "" }))).rejects.toThrow(/carries no lintUrl/);
    // …and so is one from anywhere but this build's own origin.
    await expect(
      client.run(req(src, { lintProfile: "", lintUrl: "https://example.com/lint-core.js" })),
    ).rejects.toThrow(/this build's origin/);
    // …and one that is no URL at all, which settles too (a throw here would leave it waiting).
    await expect(client.run(req(src, { lintProfile: "", lintUrl: "http://" }))).rejects.toThrow(/Invalid URL/i);
    // A module that publishes no `lint` (as one whose exports the bundler renamed reads to the job)
    // rejects the request once, and is forgotten: it neither spins nor sticks.
    expect((globalThis as Record<string, unknown>).__archlangLint, "no module has published lint yet").toBeUndefined();
    const noLint = new URL("../src/escape.ts", import.meta.url).href;
    await expect(client.run(req(src, { lintProfile: "", lintUrl: noLint }))).rejects.toThrow(/published no lint/);
    expect(jobReady(req(src, { lintProfile: "" }))).toBe(false);
    // With the door's URL, the page's job loads lint and lints as the core does.
    const got = await client.run(req(src, { seq: 2, lintProfile: "", lintUrl: LINT_URL }));
    expect(got?.lint).toEqual(lint(src, { profile: "", noCache: true } as never));
    expect(got?.lint?.length).toBeGreaterThan(0);
    expect(jobReady(req(src, { lintProfile: "" }))).toBe(true);
  });
});

// Next in the file: `describe()` has not loaded in the first of these.
suite("the first drawing does not wait for describe()", () => {
  const original = (globalThis as { Worker?: unknown }).Worker;
  afterEach(() => {
    (globalThis as { Worker?: unknown }).Worker = original;
  });
  const src = example("laneway-house");
  const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

  it("draws with no describe loaded, then sends the facts once: describe()'s, and the Paths drawing", async () => {
    (globalThis as { Worker?: unknown }).Worker = undefined;
    const got: [number, PlanFacts | null][] = [];
    const client = createCompileClient(undefined, { onFacts: (seq, facts) => got.push([seq, facts]) });
    // An accessible drawing's caption is in that chunk (RM9.510): it alone waits, and without it has no sentence.
    const aloud = req(src, { accessible: true, describeUrl: DESCRIBE_URL });
    const desc = () => /<desc id="arch-desc">([^<]*)<\/desc>/.exec(runCompileJob(aloud).svg)?.[1];
    expect([jobReady({ ...aloud, accessible: false }), jobReady(aloud), desc()]).toEqual([true, false, ""]);
    // It waits so long and no longer, and a chunk that is late holds back one drawing, not each: they are drawn
    // without the sentence, and say that their facts, and so it, are owed.
    // The chunk is held here until it is let go, so a drawing that waits for it outright never comes.
    const held = globalThis as { __archlangHeld?: Promise<void> };
    let letGo = (): void => {};
    held.__archlangHeld = new Promise((r) => (letGo = r));
    const late = "data:text/javascript,await globalThis.__archlangHeld";
    const slow = createCompileClient();
    const took = async (seq: number, describeWaitMs: number) => {
      const from = performance.now();
      const drawing = slow.run(req(src, { ...aloud, seq, describeUrl: late, describeWaitMs }));
      const got = await Promise.race([drawing, tick(20_000).then(() => "still waiting for the chunk" as const)]);
      if (typeof got === "string") throw new Error(got);
      expect([got?.whole, /<desc id="arch-desc"><\/desc>/.test(got?.svg ?? "")]).toEqual([null, true]);
      return performance.now() - from;
    };
    expect(await took(1, 2000)).toBeGreaterThanOrEqual(1990);
    // Were it waited for again it would be another 2000.
    expect(await took(2, 2000)).toBeLessThan(1500);
    letGo();
    await expect(loadDescribe(late)).rejects.toThrow(/published no describe/);
    delete held.__archlangHeld;
    // The chunk never comes (nobody has said where it is): the drawing is there all the same.
    const first = await client.run(req(src, { paths: true }));
    expect(first?.svg).toBe(compile(src, compileOptionsFor(req(src))).svg);
    expect(first?.errors).toEqual([]);
    expect(first?.knobPlan).toBeDefined();
    expect(first?.whole).toBeNull();
    expect(first?.paths).toBeUndefined();
    await tick();
    expect(got).toEqual([]);

    // One that does not load: said once, the drawing already handed over.
    client.describeFrom("https://example.com/describe-core.js");
    await tick();
    expect(got).toEqual([[1, null]]);
    // A module that publishes nothing is a failed load too, and is forgotten.
    await expect(loadDescribe(new URL("../src/escape.ts", import.meta.url).href)).rejects.toThrow(
      /published no describe/,
    );

    // The source changed before the facts came: only the newest drawing's do.
    got.length = 0;
    expect((await client.run(req(src, { seq: 2, paths: true })))?.whole).toBeNull();
    client.describeFrom(DESCRIBE_URL);
    const newer = `${src}\n# newer`;
    const third = await client.run(req(newer, { seq: 3, paths: true }));
    expect(third?.svg).not.toBe("");
    client.describeFrom(DESCRIBE_URL);
    await expect.poll(() => got.length + (third?.whole ? 1 : 0), { timeout: 10_000 }).toBeGreaterThan(0);
    await tick();
    expect(got.map(([seq]) => seq)).toEqual(third?.whole ? [] : [3]);
    const facts = third?.whole ? third : got[0]![1]!;
    expect(facts.whole).toEqual(describe(newer, { noCache: true } as never));
    const walks = compile(newer, { ...compileOptionsFor(req(newer)), overlays: ["circulation"] });
    expect(facts.paths?.svg).toBe(walks.svg);
    expect(facts.paths?.svg).not.toBe(third?.svg);

    expect(jobReady(aloud)).toBe(true);
    const summary = describe(src, { noCache: true, captionAreaBasis: true } as never);
    expect(desc()).toBe(xmlText(spokenCaption(summary, summary.plan)));

    // Loaded now: one answer, whole, and nothing follows it.
    got.length = 0;
    const fourth = await client.run(req(src, { seq: 4, describeUrl: DESCRIBE_URL }));
    expect(fourth?.whole).toEqual(describe(src, { noCache: true } as never));
    await tick();
    expect(got).toEqual([]);
  }, 60_000);

  it("the editor's first request still draws when describe() does not load", async () => {
    (globalThis as { Worker?: unknown }).Worker = undefined;
    await loadLint(LINT_URL);
    const got = await createCompileClient().run(
      req(src, { lintProfile: "", lintUrl: LINT_URL, describeUrl: "https://example.com/describe-core.js" }),
    );
    expect(got?.svg).not.toBe("");
    expect(got?.lint).toEqual(lint(src, { profile: "", noCache: true } as never));
  });

  /** A worker whose replies the test sends, to order them as a slow chunk would. */
  class HandWorker extends EventTarget {
    static last: HandWorker;
    posted: Record<string, unknown>[] = [];
    constructor() {
      super();
      HandWorker.last = this;
    }
    postMessage(m: Record<string, unknown>) {
      this.posted.push(m);
    }
    reply(data: unknown) {
      this.dispatchEvent(Object.assign(new Event("message"), { data }));
    }
    terminate() {}
  }
  const bare: CompileResult = {
    svg: "<svg/>",
    errors: [],
    diagnostics: [],
    whole: null,
    lint: null,
    hasImports: false,
  };
  const facts = { whole: { rooms: [] } } as unknown as PlanFacts;

  it("replays a worker miss once with the reader even if preflight missed it", async () => {
    (globalThis as { Worker?: unknown }).Worker = HandWorker;
    const attempts: boolean[] = [];
    const client = createCompileClient(undefined, {
      openingsReady: (_text, _files, force = false) => {
        attempts.push(force);
        return force ? "reader.js" : undefined;
      },
    });
    const drawing = client.run(req(src));
    const worker = HandWorker.last;
    worker.reply({ seq: 1, openingFailed: true });
    await Promise.resolve();
    worker.reply({ seq: 1, ok: true, result: bare });
    await expect(drawing).resolves.toEqual(bare);
    expect(worker.posted).toHaveLength(2);
    expect(worker.posted[1]).toMatchObject({ seq: 1, openingUrl: "reader.js" });
    expect(attempts).toEqual([false, true]);
    expect(client.where()).toBe("worker");
  });

  it("never dispatches a stale replay after the forced load", async () => {
    (globalThis as { Worker?: unknown }).Worker = HandWorker;
    let release!: (url: string) => void;
    const loading = new Promise<string>((resolve) => {
      release = resolve;
    });
    const client = createCompileClient(undefined, {
      openingsReady: (_text, _files, force) => (force ? loading : undefined),
    });
    const older = client.run(req(src));
    const worker = HandWorker.last;
    worker.reply({ seq: 1, openingFailed: true });
    await Promise.resolve();
    const newer = client.run(req(src, { seq: 2 }));
    release("reader.js");
    worker.reply({ seq: 2, ok: true, result: bare });
    expect(await newer).toEqual(bare);
    expect(await older).toBeNull();
    expect(worker.posted.map((job) => job.seq)).toEqual([1, 2]);
  });

  it("from the worker: the facts of the drawing on screen arrive once, a stale drawing's never", async () => {
    (globalThis as { Worker?: unknown }).Worker = HandWorker;
    const got: [number, PlanFacts | null][] = [];
    const client = createCompileClient(undefined, { onFacts: (seq, f) => got.push([seq, f]) });
    const one = client.run(req(src, { seq: 1 }));
    const worker = HandWorker.last;
    worker.reply({ seq: 1, ok: true, result: bare });
    expect((await one)?.whole).toBeNull();
    client.describeFrom(DESCRIBE_URL);
    expect(worker.posted.at(-1)).toEqual({ describeFrom: DESCRIBE_URL });
    const two = client.run(req(`${src}\n# 2`, { seq: 2 }));
    worker.reply({ seq: 1, facts }); // sent before the worker read request 2
    worker.reply({ seq: 2, ok: true, result: bare });
    expect((await two)?.svg).toBe("<svg/>");
    expect(got).toEqual([]);
    worker.reply({ seq: 2, facts });
    worker.reply({ seq: 2, facts });
    expect(got).toEqual([[2, facts]]);
    const three = client.run(req(src, { seq: 3 }));
    worker.reply({ seq: 3, ok: true, result: bare });
    await three;
    worker.reply({ seq: 3, factsFailed: "refused" });
    expect(got.at(-1)).toEqual([3, null]);
    expect(client.where()).toBe("worker");
  });

  it("a worker that fails with the facts still owed: the page works them out", async () => {
    (globalThis as { Worker?: unknown }).Worker = HandWorker;
    await loadDescribe(DESCRIBE_URL);
    const got: [number, PlanFacts | null][] = [];
    const client = createCompileClient(() => {}, { onFacts: (seq, f) => got.push([seq, f]) });
    const one = client.run(req(src, { seq: 1 }));
    HandWorker.last.reply({ seq: 1, ok: true, result: bare });
    await one;
    client.describeFrom(DESCRIBE_URL);
    HandWorker.last.dispatchEvent(new Event("error"));
    await expect.poll(() => got.length, { timeout: 10_000 }).toBe(1);
    expect(got[0]![1]?.whole).toEqual(describe(src, { noCache: true } as never));
  });
});

suite("runCompileJob", () => {
  beforeAll(async () => {
    await loadDescribe(DESCRIBE_URL);
    await loadLint(LINT_URL); // not returned: a function beforeAll resolves to is its teardown
  });
  for (const name of NAMES) {
    it(`${name}: is the page's compile, describe and lint, call for call`, () => {
      const source = example(name);
      for (const r of [
        req(source),
        req(source, { theme: THEME, accessible: true, paths: true, lintProfile: "" }),
        req(source, { lintProfile: "accessibility-advisory", paths: true }),
      ]) {
        const got = runCompileJob(r);
        const c = compile(source, compileOptionsFor(r));
        expect(got.svg).toBe(c.svg);
        expect(got.errors).toEqual(c.errors);
        expect(got.diagnostics).toEqual(c.diagnostics);
        expect(got.pages?.map((p) => [p.level, p.name, p.svg])).toEqual(c.pages?.map((p) => [p.level, p.name, p.svg]));
        expect(got.whole).toEqual(describe(source, { noCache: true } as never));
        expect(got.lint).toEqual(
          r.lintProfile === null
            ? null
            : lint(source, { profile: r.lintProfile, includeExpectationReason: true, noCache: true } as never),
        );
        if (r.paths) {
          const o = compile(source, { ...compileOptionsFor(r), overlays: ["circulation"] });
          expect(got.paths?.svg).toBe(o.svg);
          expect(got.paths?.pages?.map((p) => p.svg)).toEqual(o.pages?.map((p) => p.svg));
        } else expect(got.paths).toBeUndefined();
        // The knobs read the same from the pruned plan as from the whole parse.
        expect(extractKnobs(source, got.knobPlan)).toEqual(extractKnobs(source, c.ast));
        // The gutter is what the editor's linter compiled on the page (arch-language.js).
        expect(got.gutter).toEqual(r.lintProfile === null ? undefined : compile(source, { noCache: true }).diagnostics);
        // A DXF/TXT download's Scene, compiled on demand, is the render's.
        const level = c.pages?.[c.pages.length - 1]?.level ?? null;
        expect(sceneFor(r, level).read()).toEqual(
          level === null ? c.scene : c.pages!.find((p) => p.level === level)!.scene,
        );
      }
    }, 120_000);
  }

  it("crosses the worker boundary unchanged, and is the same every run", () => {
    for (const name of NAMES) {
      const r = req(example(name), { theme: THEME, paths: true, lintProfile: "" });
      const once = runCompileJob(r);
      // structuredClone is the algorithm postMessage uses: it throws on anything it cannot clone.
      const cloned = structuredClone(once);
      expect(cloned).toEqual(once);
      expect(JSON.stringify(cloned)).toBe(JSON.stringify(once));
      expect(JSON.stringify(runCompileJob(r))).toBe(JSON.stringify(once));
    }
  }, 120_000);

  it("reports a plan that does not compile: errors, no drawing, no lint, no knobs, the gutter", () => {
    const got = runCompileJob(req(BROKEN, { paths: true, lintProfile: "" }));
    expect(got.errors.length).toBeGreaterThan(0);
    expect(got.svg).toBe("");
    expect(got.lint).toBeNull();
    expect(got.paths).toBeUndefined();
    expect(got.knobPlan).toBeUndefined();
    expect(got.gutter).toEqual(compile(BROKEN, { noCache: true }).diagnostics);
    expect(got.gutter!.length).toBeGreaterThan(0);
  });
});

suite("local source spans in drawings with imports (RM9.240)", () => {
  // Draw a library shape in every case. Verify the map the editor receives after
  // structured cloning, against literal statements and expected ids in the importer.
  function targets(body: string) {
    const files = { "kit.arch": 'plan "Kit" { units mm component pin() { column id=peg at (0,0) size 300x300 } }' };
    const source = `plan "Local" {
  units mm
  import "kit.arch": pin
  ${body}
  place pin() as external at (15000,0)
}`;
    const result = runCompileJob(req(source, { files }));
    expect(result.errors).toEqual([]);
    expect(result.hasImports).toBe(true);
    expect(result.svg).toContain('data-arch-id="external.peg"');
    const spans = structuredClone(result.localSpans)?.get(null);
    expect(spans?.has("external.peg")).toBe(false);
    return (id: string, kind: string, statement: string) => {
      const start = source.indexOf(statement);
      expect(start).toBeGreaterThanOrEqual(0);
      expect(spans?.get(id)).toBe(`${kind}:${start}:${start + statement.length}`);
    };
  }

  it("points each strip room at its own declaration", () => {
    const check = targets(`strip right at (0,0) gap 0 height 4000 {
    room id=a size 3000
    room id=b size 4000 label "Study"
  }`);
    check("a", "room", "room id=a size 3000");
    check("b", "room", 'room id=b size 4000 label "Study"');
  });

  it("keeps both qualified ids of a local component, including a mirrored placement", () => {
    const check = targets(`component pod() { room id=desk at (0,0) size 3000x2000 }
  place pod() as west at (0,0)
  place pod() as east at (9000,0) mirror x`);
    check("west.desk", "room", "room id=desk at (0,0) size 3000x2000");
    check("east.desk", "room", "room id=desk at (0,0) size 3000x2000");
  });

  it("points distinct automatic ids at the same statement in a for loop", () => {
    const check = targets("for i in 0..2 { column at (i*2000,0) size 400x400 }");
    check("column_1", "column", "column at (i*2000,0) size 400x400");
    check("column_2", "column", "column at (i*2000,0) size 400x400");
  });

  it("maps named and anonymous openings to their open clauses inside walls", () => {
    const check = targets(`room id=a at (0,0) size 4000x3000
  room id=b at (4000,0) size 3000x3000
  room id=c at (7000,0) size 3000x3000
  walls from rooms exterior 200 partition 100 {
    open id=pass between a and b width 1200
    open between b and c width 900
  }`);
    check("pass", "opening", "open id=pass between a and b width 1200");
    check("b|c:open", "opening", "open between b and c width 900");
  });
});

/** A stand-in for a module Worker that runs the job itself, a turn later, as a worker would. */
class FakeWorker extends EventTarget {
  static made = 0;
  static fail: "throw" | "error" | "silent" | null = null;
  static terminated = 0;
  posted: number[] = [];
  constructor() {
    super();
    FakeWorker.made++;
    if (FakeWorker.fail === "throw") throw new Error("Workers are blocked here");
    if (FakeWorker.fail === "error") setTimeout(() => this.dispatchEvent(new Event("error")), 0);
  }
  postMessage(r: CompileRequest) {
    this.posted.push(r.seq);
    if (FakeWorker.fail === "error" || FakeWorker.fail === "silent") return; // a stuck worker never answers
    setTimeout(() => {
      const ev = new Event("message") as Event & { data: unknown };
      ev.data = { seq: r.seq, ok: true, result: structuredClone(runCompileJob(r)) };
      this.dispatchEvent(ev);
    }, 0);
  }
  terminate() {
    FakeWorker.terminated++;
  }
}

suite("createCompileClient", () => {
  beforeAll(async () => {
    await loadDescribe(DESCRIBE_URL);
    await loadLint(LINT_URL); // not returned: a function beforeAll resolves to is its teardown
  });
  const original = (globalThis as { Worker?: unknown }).Worker;
  afterEach(() => {
    (globalThis as { Worker?: unknown }).Worker = original;
    FakeWorker.made = 0;
    FakeWorker.fail = null;
    FakeWorker.terminated = 0;
  });
  const install = () => {
    (globalThis as { Worker?: unknown }).Worker = FakeWorker;
  };
  const src = example("laneway-house");
  const plain = (r: CompileResult | null) => (r === null ? null : JSON.stringify(r));

  it("lets the newest request win: one in the worker, the waiting one replaced", async () => {
    install();
    const client = createCompileClient();
    const a = client.run(req(src, { seq: 1 }));
    const b = client.run(req(`${src}\n# b`, { seq: 2 }));
    const c = client.run(req(`${src}\n# c`, { seq: 3 }));
    // 1 was sent at once and is older than 3 by the time it lands; 2 never left the page.
    expect(await a).toBeNull();
    expect(await b).toBeNull();
    expect(plain(await c)).toBe(plain(runCompileJob(req(`${src}\n# c`, { seq: 3 }))));
    expect(client.where()).toBe("worker");
    expect(FakeWorker.made).toBe(1);
  });

  for (const fail of ["throw", "error"] as const) {
    it(`falls back to the page, once, when the worker ${fail === "throw" ? "cannot be made" : "fails to load"}`, async () => {
      install();
      FakeWorker.fail = fail;
      const told: unknown[] = [];
      const client = createCompileClient((why) => told.push(why));
      const first = await client.run(req(src, { seq: 1 }));
      expect(plain(first)).toBe(plain(runCompileJob(req(src, { seq: 1 }))));
      expect(client.where()).toBe("page");
      const second = await client.run(req(`${src}\n# 2`, { seq: 2 }));
      expect(second?.errors).toEqual([]);
      expect(told).toHaveLength(1);
      expect(FakeWorker.made).toBe(1);
    });
  }

  it("a worker that never answers is stopped, and the newest request runs on the page, once", async () => {
    install();
    FakeWorker.fail = "silent";
    const told: unknown[] = [];
    const client = createCompileClient((why) => told.push(why), { timeoutMs: 50 });
    const a = client.run(req(src, { seq: 1 }));
    const b = client.run(req(`${src}\n# b`, { seq: 2 }));
    // 1 was in the worker, 2 waited: the watchdog stops the worker and runs the newest one here.
    expect(await a).toBeNull();
    expect(plain(await b)).toBe(plain(runCompileJob(req(`${src}\n# b`, { seq: 2 }))));
    expect(client.where()).toBe("page");
    expect(FakeWorker.terminated).toBe(1);
    expect(told).toHaveLength(1);
    expect(String(told[0])).toMatch(/did not answer within 50 ms/);
    // From then on the page compiles, and no second worker is made.
    expect((await client.run(req(src, { seq: 3 })))?.errors).toEqual([]);
    expect(FakeWorker.made).toBe(1);
  });

  it("an answer in time clears the watchdog: the worker keeps running", async () => {
    install();
    const client = createCompileClient(() => {}, { timeoutMs: 1_000 });
    expect((await client.run(req(src, { seq: 1 })))?.errors).toEqual([]);
    await new Promise((r) => setTimeout(r, 1_100));
    expect(client.where()).toBe("worker");
    expect(FakeWorker.terminated).toBe(0);
  }, 60_000);

  it("a job that throws on the page settles its request (rejected), never leaving it waiting", async () => {
    (globalThis as { Worker?: unknown }).Worker = undefined;
    const client = createCompileClient();
    // Not a string: the job throws on it, as a compiler bug on the page would.
    await expect(client.run(req(null as unknown as string))).rejects.toBeTruthy();
    expect((await client.run(req(src, { seq: 2 })))?.errors).toEqual([]);
  });

  it("compiles on the page where there is no Worker at all", async () => {
    (globalThis as { Worker?: unknown }).Worker = undefined;
    const client = createCompileClient();
    expect(client.where()).toBe("page");
    expect(plain(await client.run(req(src)))).toBe(plain(runCompileJob(req(src))));
  });
});

suite("the advice a request's edits are checked by (RM9.704)", () => {
  const src = `plan "P" {\n  wall id=n exterior thickness 200 { (0,0) (6000,0) }\n  door on n at 7000 width 900\n}`;
  const found = (lintProfile: string | null) =>
    runCompileJob(req(src, { lintProfile, lintUrl: LINT_URL })).diagnostics.find(
      (d) => d.code === "E_ATTACH_POS_RANGE",
    )!;

  it("is the editor's own for a request that asks for lint, and leaves every place to review otherwise", async () => {
    await loadLint(LINT_URL);
    for (const round of [1, 2]) {
      expect(
        found("").fixes!.map((f) => f.applicability),
        `${round}`,
      ).toEqual(["machine-applicable"]);
      expect(
        found(null).fixes!.map((f) => f.applicability),
        `${round}`,
      ).toEqual(["maybe-incorrect"]);
    }
  });

  it("a prompt for an assistant carries the catalogue's advice, and neither edit", () => {
    const d = found(null);
    const facts = describe(src);
    const text = buildLlmPrompt({ source: src, facts, diagnostics: [diagnosticToJson(src, d)] });
    expect(text).toContain("E_ATTACH_POS_RANGE");
    expect(text).not.toContain(d.fixes![0]!.edits[0]!.newText);
    expect(text).not.toContain("move it to");
  });
});
