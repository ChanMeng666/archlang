/**
 * Card SR8.2 (SR7.41): the playground opens a plan that `import`s. Its compile path carries a World
 * over the library modules it bundles (`examples/showcase/lib/*.arch` as `lib/<file>.arch`,
 * bundled-libs.ts), loaded with the first source that may import (libs.ts) and attached to that
 * request by the compile client (compile-worker.ts `filesFor`); a source that cannot import runs
 * exactly as before, with no World. Any other path stays the core's `E_IMPORT_NOT_FOUND`. The page
 * end is `e2e/gallery.spec.ts` (kit-of-parts opens and draws its rooms).
 */
import { readFileSync } from "node:fs";
import { compile, describe } from "archlang";
import { afterEach, beforeAll, describe as suite, expect, it } from "vitest";
import { playgroundLibs as linkLibs } from "../../src/cli/link.js";
import { BUNDLED_LIBS } from "../src/bundled-libs.js";
import {
  type CompileRequest,
  compileOptionsFor,
  createCompileClient,
  loadDescribe,
  loadLint,
  runCompileJob,
  sceneFor,
  worldOptionsFor,
} from "../src/compile-worker.js";
import { worldOf } from "../src/lib-world.js";
import { libFilesFor, libFilesNow, mayImport } from "../src/libs.js";
import { playgroundLibs as rowLibs } from "../scripts/example-rows.mjs";
// A job here runs with the tables and measures an import may need in. Without them: tools-on-demand.test.ts.
import "../src/keep-measures-core.js";

const LINT_URL = new URL("../src/lint-core.ts", import.meta.url).href;
const DESCRIBE_URL = new URL("../src/describe-core.ts", import.meta.url).href;
const lf = (s: string) => s.replace(/\r\n?/g, "\n");
const read = (rel: string) => lf(readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8"));
const KIT = read("examples/showcase/kit-of-parts.arch");
const TWIN = read("examples/showcase/kit-of-parts.inline.arch");
/** The annotated drawing without its click-to-source spans, which are UTF-16 offsets into each source. */
const unspanned = (svg: string) => svg.replace(/ data-span="\d+:\d+"/g, "");
const codes = (diags: readonly { code?: string; severity: string }[]) =>
  diags.filter((d) => d.severity === "error").map((d) => d.code);

const req = (source: string, over: Partial<CompileRequest> = {}): CompileRequest => ({
  seq: 1,
  source,
  theme: "",
  accessible: false,
  paths: false,
  lintProfile: null,
  ...over,
});

/** A plan of someone's own (a `#z=` link, an edit) that imports `spec`. */
const importing = (spec: string, name = "bathroom") =>
  `plan "Mine" {\n  units mm\n  import "${spec}": ${name}\n  room id=a at (0,0) size 4000x3000 label "Room"\n}\n`;

suite("the bundled library (libs.ts)", () => {
  it("loads only for a source that may import, once, and is nothing before it loads", async () => {
    const plain = read("examples/one-room.arch");
    expect(mayImport(KIT)).toBe(true);
    expect(mayImport(plain)).toBe(false);
    // The word in a comment is enough (the twin's first line says "import-free"): it loads the
    // map for nothing, and the plan, which has no `import` statement, draws the same either way.
    expect(mayImport(TWIN)).toBe(true);
    // A source with no `import` cannot read a module: no promise, no World, nothing loaded.
    expect(libFilesFor(plain)).toBeUndefined();
    expect(libFilesNow(KIT)).toBeUndefined();
    const files = await libFilesFor(KIT);
    expect(files).toBe(BUNDLED_LIBS);
    expect(await libFilesFor(KIT)).toBe(files);
    expect(libFilesNow(KIT)).toBe(BUNDLED_LIBS);
    expect(libFilesNow(plain)).toBeUndefined();
  });

  it("is examples/showcase/lib keyed as the plans import it, the files the static pages and `arch link` read", () => {
    const keys = Object.keys(BUNDLED_LIBS);
    expect(keys).toEqual(["lib/bathrooms.arch", "lib/furniture-sets.arch", "lib/kitchens.arch"]);
    for (const spec of KIT.matchAll(/^\s*import\s+"([^"]+)"/gm)) expect(keys).toContain(spec[1]);
    const norm = (m: Record<string, string>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, lf(v)]));
    expect(norm(rowLibs("."))).toEqual(norm({ ...BUNDLED_LIBS }));
    const fromLink = linkLibs();
    expect(fromLink).not.toBeNull();
    expect(norm(fromLink!)).toEqual(norm({ ...BUNDLED_LIBS }));
  });
});

suite("one World per library (the core's memos key on its identity)", () => {
  it("the job reuses its World for the same library, even as a fresh clone, and builds one for another", () => {
    const a = worldOptionsFor(req(KIT, { files: BUNDLED_LIBS })).world;
    expect(a).toBeDefined();
    expect(worldOptionsFor(req(KIT, { files: BUNDLED_LIBS })).world).toBe(a);
    // The worker receives a structured clone of the map with every request.
    expect(worldOptionsFor(req(KIT, { files: structuredClone({ ...BUNDLED_LIBS }) })).world).toBe(a);
    const other = { ...BUNDLED_LIBS, "lib/extra.arch": 'plan "x" {\n  units mm\n}\n' };
    const b = worldOptionsFor(req(KIT, { files: other })).world;
    expect(b).not.toBe(a);
    expect(b?.read("lib/extra.arch")).toBe(other["lib/extra.arch"]);
    expect(worldOptionsFor(req(KIT))).toEqual({});
  });

  it("the page's compiles share one World per loaded map", () => {
    expect(worldOf(BUNDLED_LIBS).world).toBeDefined();
    expect(worldOf(BUNDLED_LIBS).world).toBe(worldOf(BUNDLED_LIBS).world);
    expect(worldOf(undefined)).toEqual({});
  });
});

suite("kit-of-parts through the compile job", () => {
  beforeAll(async () => {
    await loadLint(LINT_URL);
    await loadDescribe(DESCRIBE_URL);
  });

  it("with no World (the bug, SR7.41): every import is E_IMPORT_NOT_FOUND", () => {
    const r = runCompileJob(req(KIT));
    // One per `import` line; each component placed from them is then E_UNKNOWN_COMPONENT.
    expect(codes(r.diagnostics).filter((c) => c === "E_IMPORT_NOT_FOUND")).toHaveLength(3);
    expect(codes(r.diagnostics)[0]).toBe("E_IMPORT_NOT_FOUND");
    expect(r.svg).toBe("");
  });

  it("with the bundled library: 0 errors, the twin's drawing, describe() and lint codes", { timeout: 60_000 }, () => {
    const r = runCompileJob(req(KIT, { files: BUNDLED_LIBS, lintProfile: "" }));
    const t = runCompileJob(req(TWIN, { lintProfile: "" }));
    expect(r.errors).toEqual([]);
    expect(codes(r.diagnostics)).toEqual([]);
    expect(r.svg).not.toBe("");
    expect(unspanned(r.svg)).toBe(unspanned(t.svg));
    // Not annotated, the page's exports: byte for byte the twin's.
    const plain = { ...compileOptionsFor(req(KIT, { files: BUNDLED_LIBS })), annotate: false };
    expect(compile(KIT, plain).svg).toBe(compile(TWIN, { ...plain, world: undefined }).svg);
    expect(r.whole).toEqual(describe(TWIN, { noCache: true } as never));
    expect(r.lint?.map((d) => d.code)).toEqual(t.lint?.map((d) => d.code));
    expect(r.knobPlan).toBeDefined();
    // The DXF/TXT downloads compile the request on the page: with its files, its Scene.
    expect(sceneFor(req(KIT, { files: BUNDLED_LIBS }), null).read()).not.toBeNull();
    expect(sceneFor(req(KIT), null).read()).toBeNull();
  });
});

suite("the compile client attaches the library to a source that may import", () => {
  const original = (globalThis as { Worker?: unknown }).Worker;
  afterEach(() => {
    (globalThis as { Worker?: unknown }).Worker = original;
  });

  it("kit-of-parts renders with 0 errors, the twin's drawing", async () => {
    (globalThis as { Worker?: unknown }).Worker = undefined; // the page's run: the job itself
    const client = createCompileClient(undefined, { filesFor: libFilesFor });
    const kit = req(KIT);
    const got = await client.run(kit);
    expect(got?.errors).toEqual([]);
    expect(unspanned(got?.svg ?? "")).toBe(unspanned(runCompileJob(req(TWIN)).svg));
    // On the caller's own request, so a later export (sceneFor) compiles with them too.
    expect(kit.files).toBe(BUNDLED_LIBS);
  });

  it("a source that cannot import runs as it did with no filesFor: no files, the same result", async () => {
    (globalThis as { Worker?: unknown }).Worker = undefined;
    const asked: string[] = [];
    const client = createCompileClient(undefined, {
      filesFor: (s) => {
        asked.push(s);
        return libFilesFor(s);
      },
    });
    for (const name of ["laneway-house", "parametric", "townhouse"]) {
      const source = read(`examples/${name}.arch`);
      const r = req(source);
      expect(await client.run(r)).toEqual(runCompileJob(req(source)));
      expect("files" in r, name).toBe(false);
    }
    expect(asked.length).toBe(3);
  });

  it("an import of anything the playground does not bundle is the core's E_IMPORT_NOT_FOUND", async () => {
    (globalThis as { Worker?: unknown }).Worker = undefined;
    const client = createCompileClient(undefined, { filesFor: libFilesFor });
    let seq = 0;
    const run = async (source: string) => (await client.run(req(source, { seq: ++seq })))!;
    for (const spec of [
      "lib/nope.arch",
      "../lib/bathrooms.arch",
      "lib/fixtures.arch",
      "https://example.com/lib.arch",
    ]) {
      const r = await run(importing(spec));
      expect(codes(r.diagnostics), spec).toEqual(["E_IMPORT_NOT_FOUND"]);
      expect(r.diagnostics.find((d) => d.code === "E_IMPORT_NOT_FOUND")?.message, spec).toMatch(
        /^Cannot resolve imported module "/,
      );
    }
    // A plan of someone's own that imports a bundled module (a `#z=` link, an edit) reads the bundled one.
    for (const spec of ["lib/bathrooms.arch", "./lib/bathrooms.arch"]) {
      expect(codes((await run(importing(spec))).diagnostics), spec).toEqual([]);
    }
  });
});
