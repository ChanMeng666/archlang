/**
 * The main page compiles without what measures keeps, draws tables and ground layers and checks edits until a
 * plan needs it (drawing-tools.ts, tools-page.ts; card RM9.926). What it then shows must be `compile()`'s, byte for
 * byte, and a chunk that does not come must be said, never drawn round.
 */
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { compile as full, type World } from "archlang";
import { afterEach, describe as suite, expect, it, vi } from "vitest";
import { corpusFiles } from "../../test/helpers/corpus.js";
import { worldFor } from "../../test/helpers/world.js";
import {
  type CompileRequest,
  createCompileClient,
  OPENING_FAILED,
  runCompileJob,
  sceneFor,
} from "../src/compile-worker.js";
import { compile } from "../src/compiler.js";
import { EDIT_ADVICE, KEEP_MEASURES, SHEET_RENDERERS, TOOLS_KEY, toolsNow } from "../src/drawing-tools.js";
import { withPlan } from "../src/lib-world.js";
import { needsSheetRenderers } from "../src/opening-preflight.js";
import { openingsReady } from "../src/openings-page.js";
import { toolsFor } from "../src/tools-page.js";
// A suggestion for a misspelt name comes with the opening reader, and an error without it is not `compile()`'s
// (keep-measures.test.ts holds that). Here only the tools are missing.
import "../src/opening-core.js";

const published = globalThis as Record<string, unknown>;
const text = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
const example = (name: string) => readFileSync(new URL(`../../examples/${name}.arch`, import.meta.url), "utf8");
const plan = (body = "") => `plan "图" {
  units mm
  walls from rooms exterior 200 partition 100
  room id=a at (0,0) size 4000x3000 label "室内"
  ${body}
}`;
const req = (source: string, seq = 1): CompileRequest => ({
  seq,
  source,
  theme: "",
  accessible: false,
  paths: false,
  lintProfile: null,
});
/** The page with no Worker: the same job, run on the page. */
const original = (globalThis as { Worker?: unknown }).Worker;
afterEach(() => {
  (globalThis as { Worker?: unknown }).Worker = original;
});
const shown = (r: { svg: string; diagnostics?: unknown; pages?: { svg: string }[] } | null | undefined) =>
  r && JSON.stringify([r.svg, r.diagnostics ?? [], r.pages?.map((p) => p.svg)]);
const expected = (source: string) => shown(full(source, { annotate: true, noCache: true }));

/** Plans whose words ask for the chunk. */
const NAMED = {
  table: plan("schedule rooms"),
  legend: plan("legend all"),
  notes: plan('notes "说明"'),
  lawn: plan("outdoor lawn at (4200,0) size 4000x3000"),
  keep: plan("keep fixed a.left at 50 hard"),
};
/** Plans whose words do not, and that need it all the same: each has an edit to check, or a text the page would cut. */
const UNNAMED = {
  misspelt: plan('room id=b at (4100,0) size 3000x3000 lable "B"'),
  "off the wall": plan("window on a.top at 9000 from start width 800"),
  "past the page": plan(`dim (0,0)->(900,0) offset -900 text "${"long words ".repeat(30)}"`),
};

// First: nothing has loaded the chunk in this file, and no import above does.
suite("before the chunk has loaded", () => {
  it("the built-in plan needs none of it, and is compile()'s", () => {
    expect(toolsNow()).toBeUndefined();
    const source = example("knob-flat");
    expect(toolsFor(source)).toBeUndefined();
    expect(shown(runCompileJob(req(source)))).toBe(expected(source));
    expect(toolsNow()).toBeUndefined();
  });

  it.each(Object.entries({ ...NAMED, ...UNNAMED }))("%s: stops rather than answer without it", (_, source) => {
    expect(() => runCompileJob(req(source))).toThrow(OPENING_FAILED);
  });

  it("the words ask for it, a number against one or not", () => {
    for (const source of Object.values(NAMED)) expect(needsSheetRenderers(source), source).toBe(true);
    for (const source of Object.values(UNNAMED)) expect(needsSheetRenderers(source), source).toBe(false);
    for (const word of ["keep", "schedule", "legend", "notes", "outdoor", "fence", "retaining", "import"])
      for (const source of [word, `50${word}`, `"${word}"`]) expect(needsSheetRenderers(source), source).toBe(true);
    for (const source of ["keeper", "label Importer", "fences"])
      expect(needsSheetRenderers(source), source).toBe(false);
  });
});

// Every drawing of the corpus, as the page compiles it: the whole answer or none.
const sources: { name: string; source: string; world?: World }[] = corpusFiles().map((name) => ({
  name,
  source: readFileSync(name, "utf8"),
  world: worldFor(dirname(name)),
}));
const tally = { whole: 0, compared: 0, stopped: 0, unnamed: 0 };
const BATCH = 4;
suite("the corpus without the chunk", () => {
  for (let start = 0; start < sources.length; start += BATCH)
    it(`is compile()'s answer or none, from ${sources[start]!.name}`, () => {
      expect(toolsNow()).toBeUndefined();
      for (const { name, source, world } of sources.slice(start, start + BATCH)) {
        const opts = { annotate: true, noCache: true, world };
        let cold: ReturnType<typeof compile>;
        try {
          cold = compile(source, opts, undefined, undefined, KEEP_MEASURES, SHEET_RENDERERS, EDIT_ADVICE);
        } catch (error) {
          expect(error, name).toBe(OPENING_FAILED);
          tally.stopped++;
          // A word missed by preflight costs a second compile. Only an edit to check may.
          if (!needsSheetRenderers(source)) {
            tally.unnamed++;
            expect(
              full(source, opts).diagnostics?.some((d) => d.fixes || d.code === "E_ATTACH_POS_RANGE"),
              name,
            ).toBe(true);
          }
          continue;
        }
        tally.whole++;
        const whole = full(source, opts);
        expect(cold.svg === whole.svg, `${name}: the drawing`).toBe(true);
        // Without the site keeps' reader, which has a chunk and a notice of its own, only its findings may differ.
        if (/\bsite\b|terrain|roof_window|\bface\b/.test(source)) continue;
        expect(shown(cold), name).toBe(shown(whole));
        tally.compared++;
      }
    });

  it("both happen, so neither half above is empty", () => {
    expect(tally.whole + tally.stopped).toBe(sources.length);
    expect(tally.whole).toBeGreaterThan(50);
    expect(tally.stopped).toBeGreaterThan(50);
    expect(tally.compared, "drawings whose diagnostics were compared too").toBeGreaterThan(50);
  });
});

suite("the page's compile client", () => {
  const offline = () => Promise.reject(new Error("offline"));

  it("offline: says so for a plan that needs it, draws any other, and asks again the next time", async () => {
    (globalThis as { Worker?: unknown }).Worker = undefined;
    let online = false;
    const asked: [string, boolean | undefined][] = [];
    const client = createCompileClient(undefined, {
      openingsReady,
      toolsFor: (source, force) => {
        asked.push([source, force]);
        if (!force && !needsSheetRenderers(source)) return undefined;
        return online ? toolsFor(source, force) : offline();
      },
    });
    let seq = 0;
    expect(shown(await client.run(req(plan(), ++seq)))).toBe(expected(plan()));
    expect(asked).toEqual([[plan(), false]]);
    for (const source of [...Object.values(NAMED), ...Object.values(UNNAMED)])
      await expect(client.run(req(source, ++seq)), source).rejects.toBe(OPENING_FAILED);
    // A word in a label asks for nothing the drawing needs.
    const label = plan('room id=b at (4100,0) size 3000x3000 label "Legend"').replace("Legend", "legend");
    expect(shown(await client.run(req(label, ++seq)))).toBe(expected(label));
    expect(toolsNow()).toBeUndefined();
    online = true;
    expect(shown(await client.run(req(NAMED.table, ++seq)))).toBe(expected(NAMED.table));
    expect(toolsNow()).toBeDefined();
  });

  // The chunk runs once in this file. These take it away and put it back as its door would.
  const withheld = (ms: number) => {
    const tools = toolsNow()!;
    delete published[TOOLS_KEY];
    let loads = 0;
    let loading: Promise<string> | undefined;
    const load: typeof toolsFor = (source, force) => {
      if (toolsNow()) return tools.url;
      if (!force && !loading && !needsSheetRenderers(source)) return undefined;
      loads++;
      loading ??= new Promise((resolve) =>
        setTimeout(() => {
          published[TOOLS_KEY] = tools;
          resolve(tools.url);
        }, ms),
      );
      return loading;
    };
    return { load, loads: () => loads, restore: () => (published[TOOLS_KEY] = tools) };
  };

  it.each(Object.entries({ ...NAMED, ...UNNAMED }))(
    "%s: a cold page draws compile()'s, once it is in",
    async (_, source) => {
      (globalThis as { Worker?: unknown }).Worker = undefined;
      const held = withheld(5);
      try {
        const client = createCompileClient(undefined, { openingsReady, toolsFor: held.load });
        expect(shown(await client.run(req(source)))).toBe(expected(source));
        expect(held.loads()).toBe(1);
      } finally {
        held.restore();
      }
    },
  );

  it("a shared plan's load under way is waited for, and not asked for twice", async () => {
    (globalThis as { Worker?: unknown }).Worker = undefined;
    const held = withheld(5);
    try {
      void held.load(UNNAMED.misspelt, true); // main.ts, at the start of the visit
      const client = createCompileClient(undefined, { openingsReady, toolsFor: held.load });
      const job = req(UNNAMED.misspelt);
      expect(shown(await client.run(job))).toBe(expected(UNNAMED.misspelt));
      expect(job.toolsUrl).toBe(toolsNow()!.url);
    } finally {
      held.restore();
    }
  });

  it("fast typing and undo: the newest drawing alone lands, and each is compile()'s", async () => {
    (globalThis as { Worker?: unknown }).Worker = undefined;
    const held = withheld(20);
    try {
      const client = createCompileClient(undefined, { openingsReady, toolsFor: held.load });
      const typed = [plan(), plan("sch"), plan("schedule"), plan("schedule rooms")];
      const runs = await Promise.all(typed.map((source, i) => client.run(req(source, i + 1)).catch((e: unknown) => e)));
      expect(shown(runs[3] as never)).toBe(expected(typed[3]!));
      // An older one is either dropped or what compile() says of it. None fails.
      for (const [i, run] of runs.slice(0, 3).entries())
        if (run !== null) expect(shown(run as never), typed[i]).toBe(expected(typed[i]!));
      for (const [i, source] of [typed[2]!, plan(), NAMED.table].entries())
        expect(shown(await client.run(req(source, 5 + i)))).toBe(expected(source));
    } finally {
      held.restore();
    }
  });

  it("a worker that lacks it is asked again with its URL, and the page answers if it cannot load there", async () => {
    const posted: CompileRequest[] = [];
    let loadsThere = true;
    class FakeWorker {
      private on: Record<string, (e: unknown) => void> = {};
      addEventListener(type: string, fn: (e: unknown) => void) {
        this.on[type] = fn;
      }
      terminate() {}
      postMessage(message: CompileRequest) {
        posted.push({ ...message });
        const { seq, toolsUrl } = message;
        const reply =
          toolsUrl && loadsThere
            ? { seq, ok: true, result: runCompileJob(message) }
            : { seq, openingFailed: true, tools: false };
        queueMicrotask(() => this.on.message!({ data: reply }));
      }
    }
    (globalThis as { Worker?: unknown }).Worker = FakeWorker;
    const fellBack: unknown[] = [];
    const client = createCompileClient((why) => fellBack.push(why), {
      openingsReady,
      toolsFor: (source, force) => (force || needsSheetRenderers(source) ? toolsNow()!.url : undefined),
    });
    const source = UNNAMED.misspelt;
    expect(shown(await client.run(req(source, 1)))).toBe(expected(source));
    expect(posted.map((r) => r.toolsUrl)).toEqual([undefined, toolsNow()!.url]);
    loadsThere = false;
    expect(shown(await client.run(req(NAMED.table, 2)))).toBe(expected(NAMED.table));
    expect(posted).toHaveLength(3);
    // One plan the worker could not load for is no reason to retire it.
    expect(fellBack).toEqual([]);
    expect(client.where()).toBe("worker");
  });
});

// Each waits `SITE_KEEPS_WAIT_MS` (4 s) where the clock is not kept, past these tests' limit.
suite("a chunk that is stuck", () => {
  const never = new Promise<never>(() => {});

  it("the page counts its wait from the start of the load, not from each edit", async () => {
    const tools = toolsNow();
    delete published[TOOLS_KEY];
    const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
    vi.resetModules();
    vi.doMock("../src/keep-measures-core.js", () => never);
    try {
      const page = await import("../src/tools-page.js");
      expect(page.toolsLeft(4000)).toBe(4000);
      expect(page.toolsFor(NAMED.table)).toBeInstanceOf(Promise);
      clock.mockReturnValue(4000);
      expect(page.toolsFor(NAMED.table)).toBeInstanceOf(Promise);
      expect(page.toolsLeft(4000)).toBe(1000);
      clock.mockReturnValue(9000);
      expect(page.toolsLeft(4000)).toBe(0);
    } finally {
      vi.doUnmock("../src/keep-measures-core.js");
      clock.mockRestore();
      published[TOOLS_KEY] = tools;
    }
  });

  it("an edit after that wait is drawn at once, or refused at once", { timeout: 3000 }, async () => {
    (globalThis as { Worker?: unknown }).Worker = undefined;
    const tools = toolsNow();
    delete published[TOOLS_KEY];
    try {
      const client = createCompileClient(undefined, { openingsReady, toolsFor: () => never, toolsLeft: () => 0 });
      expect(shown(await client.run(req(plan(), 1)))).toBe(expected(plan()));
      await expect(client.run(req(NAMED.table, 2))).rejects.toBe(OPENING_FAILED);
    } finally {
      published[TOOLS_KEY] = tools;
    }
  });

  it("the job counts its own load the same way", { timeout: 3000 }, async () => {
    (globalThis as { Worker?: unknown }).Worker = undefined;
    const tools = toolsNow();
    delete published[TOOLS_KEY];
    const held = globalThis as { __archlangHeldTools?: Promise<void> };
    let letGo = (): void => {};
    held.__archlangHeldTools = new Promise((resolve) => (letGo = resolve));
    const toolsUrl = "data:text/javascript,await globalThis.__archlangHeldTools";
    const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
    try {
      const client = createCompileClient();
      void client.run({ ...req(plan(), 1), toolsUrl });
      clock.mockReturnValue(9000);
      expect(shown(await client.run({ ...req(plan(), 2), toolsUrl }))).toBe(expected(plan()));
    } finally {
      clock.mockRestore();
      published[TOOLS_KEY] = tools;
      letGo();
    }
  });

  it("a replay goes when the tools are in, with the opening reader stuck", { timeout: 3000 }, async () => {
    (globalThis as { Worker?: unknown }).Worker = undefined;
    const tools = toolsNow()!;
    delete published[TOOLS_KEY];
    const arrive = async () => {
      published[TOOLS_KEY] = tools;
      return tools.url;
    };
    try {
      const client = createCompileClient(undefined, {
        openingsReady: (_source, _files, force) => (force ? never : undefined),
        toolsFor: (_source, force) => (force ? arrive() : undefined),
      });
      expect(shown(await client.run(req(UNNAMED.misspelt)))).toBe(expected(UNNAMED.misspelt));
    } finally {
      published[TOOLS_KEY] = tools;
    }
  });

  it("…and once more with the opening reader, where that was what it missed", async () => {
    const posted: (string | undefined)[] = [];
    let arrive = (_url: string): void => {};
    const late = new Promise<string>((resolve) => (arrive = resolve));
    class FakeWorker {
      private on: Record<string, (e: unknown) => void> = {};
      addEventListener(type: string, fn: (e: unknown) => void) {
        this.on[type] = fn;
      }
      terminate() {}
      postMessage(message: CompileRequest) {
        const { seq, openingUrl } = message;
        posted.push(openingUrl);
        if (posted.length === 2) setTimeout(() => arrive("opening.js"), 0);
        const reply = openingUrl
          ? { seq, ok: true, result: runCompileJob({ ...message, toolsUrl: undefined, openingUrl: undefined }) }
          : { seq, openingFailed: true, tools: true };
        queueMicrotask(() => this.on.message!({ data: reply }));
      }
    }
    (globalThis as { Worker?: unknown }).Worker = FakeWorker;
    const client = createCompileClient(undefined, {
      openingsReady: (_source, _files, force) => (force ? late : undefined),
      toolsFor: (_source, force) => (force ? Promise.resolve("tools.js") : undefined),
    });
    expect(shown(await client.run(req(plan())))).toBe(expected(plan()));
    expect(posted).toEqual([undefined, undefined, "opening.js"]);
  });
});

suite("the page's own compiles", () => {
  it("a press that meets a missing tool loads it and reads once more", async () => {
    const tools = toolsNow()!;
    let reads = 0;
    const result = await withPlan(UNNAMED.misspelt, () => {
      if (++reads === 1) throw OPENING_FAILED;
      return shown(runCompileJob(req(UNNAMED.misspelt)));
    });
    expect([reads, result]).toEqual([2, expected(UNNAMED.misspelt)]);
    expect(toolsNow()).toBe(tools);
  });

  it("a download of a plan whose tools only the worker has loaded gets its Scene", async () => {
    const tools = toolsNow()!;
    const source = UNNAMED["off the wall"];
    delete published[TOOLS_KEY];
    try {
      const { source: drawn, read } = sceneFor(req(source), null);
      expect(drawn).toBe(source);
      expect(read).toThrow(OPENING_FAILED);
      let reads = 0;
      const scene = await withPlan(drawn, () => {
        // tools-page.ts loads the chunk, which ran once in this file already: put back what it published.
        if (++reads === 2) published[TOOLS_KEY] = tools;
        return read();
      });
      expect(reads).toBe(2);
      expect(scene).toEqual(full(source, { annotate: true, noCache: true }).scene ?? null);
    } finally {
      published[TOOLS_KEY] = tools;
    }
    // Every download reads it that way, for the drawing's own source.
    expect(text("actions.ts").match(/\bgetScene\(\)/g)).toHaveLength(1);
    expect(text("actions.ts")).toContain("withPlan(shown.source, shown.read)");
  });

  it("the key is spelled alike where the chunk publishes it and where it is read", () => {
    const key = (f: string) => /^(?:export )?const TOOLS_KEY = "([\w$]+)";$/m.exec(text(f))?.[1];
    expect(key("keep-measures-core.ts")).toBe(TOOLS_KEY);
    expect(key("tools-page.ts")).toBe(TOOLS_KEY);
    // The worker imports these two, and no literal `import()` may run there.
    const LITERAL = /(?<!typeof )\bimport\("\.\//;
    for (const f of ["drawing-tools.ts", "compile-worker.ts"])
      expect(
        text(f)
          .split("\n")
          .filter((l) => LITERAL.test(l) && !/^\s*(?:\*|\/\/|\/\*)/.test(l)),
        f,
      ).toEqual([]);
    expect(text("tools-page.ts")).toMatch(LITERAL);
  });

  it("a stand-in exists for everything the chunk hands over", () => {
    const real = toolsNow()!;
    for (const [mine, theirs] of [
      [KEEP_MEASURES, real.KEEP_MEASURES],
      [SHEET_RENDERERS, real.SHEET_RENDERERS],
      [EDIT_ADVICE, real.EDIT_ADVICE],
    ])
      expect(Object.keys(mine!).sort()).toEqual(Object.keys(theirs!).sort());
    // That one is a function with members of its own, and its key is the chunk's.
    const [mine, theirs] = [EDIT_ADVICE.attachPosFix, real.EDIT_ADVICE.attachPosFix];
    expect(Object.keys(mine).sort()).toEqual(Object.keys(theirs).sort());
    expect(mine.key).toBe(theirs.key);
  });
});
