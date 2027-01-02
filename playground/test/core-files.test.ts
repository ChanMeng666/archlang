import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  coreFiles,
  DESCRIBE_ENTRY,
  describeFiles,
  EDIT_ADVICE_ENTRY,
  editAdviceFiles,
  ENTRY,
  FIRST_USE_ENTRY,
  firstUseFiles,
  KEEP_MEASURES_ENTRY,
  keepMeasuresFiles,
  OPENING_ENTRY,
  OPENING_MODULES,
  openingFiles,
  LINT_ENTRY,
  lintFiles,
  resolverFiles,
  settleFile,
} from "../scripts/core-files.mjs";

/** An in-memory dist/: relative path → text. */
const dist = (files: Record<string, string>) =>
  coreFiles(
    (rel) => files[rel]!,
    (rel) => rel in files,
  );

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
/** The value names a module re-exports (`export { a, b as c } from "…"`), in source order. */
const reexported = (text: string, side: "exported" | "imported" = "exported") =>
  [...text.matchAll(/^export\s*\{([^}]*)\}\s*from\s*"[^"]+";$/gm)].flatMap((m) =>
    m[1]!
      .split(",")
      .map((n) => {
        const [imported, exported = imported] = n.trim().split(/\s+as\s+/);
        return side === "exported" ? exported! : imported!;
      })
      .filter((n) => n && !n.startsWith("type ")),
  );

describe("the embed page's own modules (RM9.598)", () => {
  /** The files of `playground/src` that `entry` imports statically, itself included. */
  const reachSrc = (entry: string): Set<string> => {
    const seen = new Set<string>();
    const todo = [entry];
    for (let f = todo.pop(); f !== undefined; f = todo.pop()) {
      if (seen.has(f)) continue;
      seen.add(f);
      const text = readFileSync(join(REPO, "playground/src", f), "utf8");
      for (const m of text.matchAll(/^(?:import|export)\s+(?!type\s)(?:[^;]*?\sfrom\s*)?"\.\/([^"]+)\.js";/gm)) {
        const js = `${m[1]}.js`;
        todo.push(existsSync(join(REPO, "playground/src", js)) ? js : `${m[1]}.ts`);
      }
    }
    return seen;
  };

  it("hold what reads a link and shows a drawing, not what writes a link, words a notice or frames a sheet", () => {
    const embed = reachSrc("embed.ts");
    const page = new Set([...reachSrc("main.ts"), ...reachSrc("actions.ts")]);
    for (const f of ["share.ts", "stage-size.js", "error-status.ts"]) expect(embed, f).toContain(f);
    for (const f of ["share-write.ts", "stage-frame.js", "notice-core.ts", "drawing-tools.ts", "llm-prompt.ts"]) {
      expect(page, `${f}: the page reads it, so the name is not stale`).toContain(f);
      expect(embed.has(f), `embed.ts statically reaches ${f}`).toBe(false);
    }
  });

  it("neither page reaches the keeps' measures statically, nor the gallery the compiler (RM9.926)", () => {
    for (const entry of ["embed.ts", "main.ts", "actions.ts", "compile-worker.ts", "examples.ts"])
      for (const door of ["keep-measures-core.ts", "tools-core.ts"])
        expect(reachSrc(entry).has(door), `${entry} statically reaches ${door}`).toBe(false);
    // The embed shows a plan and offers no edit: what checks one is not in the chunk it loads (RM9.822).
    expect(reachSrc("tools-core.ts")).toContain("keep-measures-core.ts");
    const embeds = readFileSync(join(REPO, "playground/src/keep-measures-core.ts"), "utf8");
    expect(embeds).not.toMatch(/from "[^"]*(?:edit-advice|tools-core)/);
    // The gallery shows before the compiler is in, and tools-page.ts rides with it.
    const gallery = reachSrc("examples.ts");
    expect(gallery).toContain("tools-page.ts");
    expect(gallery.has("compiler.ts"), "examples.ts statically reaches the compiler").toBe(false);
  });
});

describe("coreFiles (vite.config.js's compiler chunk)", () => {
  it("is index.js, compile-path.js and compile-path.js's imports, transitively, and nothing else", () => {
    const files = {
      "index.js":
        'import {\n  compile,\n  lint\n} from "./chunk-A.js";\nimport { finish } from "./chunk-L.js";\nexport { compile, finish, lint };\n',
      [ENTRY]:
        'import {\n  compile,\n  lint\n} from "./chunk-A.js";\nimport "./chunk-side.js";\nexport { compile, lint };\n',
      "chunk-A.js": 'import { x } from "./chunk-B.js";\nvar compile = 1;\n',
      "chunk-B.js": "var x = 2;\nexport { x };\n",
      "chunk-side.js": "globalThis.y = 1;\n",
      // Only the rest of index.js reaches it (card RM0.7f): it goes with the lazy chunks.
      "chunk-L.js": 'import { x } from "./chunk-B.js";\nvar finish = 4;\nexport { finish };\n',
      "cli/review.js": 'import { r } from "../chunk-R.js";\nexport { r };\n',
      "chunk-R.js": 'import { compile } from "./chunk-A.js";\nvar r = 3;\nexport { r };\n',
    };
    // The entry itself too (card 3.19): the compiler door imports it, for the one value it serves
    // that index.js does not export.
    expect([...dist(files)]).toEqual(["index.js", ENTRY, "chunk-A.js", "chunk-B.js", "chunk-side.js"]);
  });

  it("refuses a dist/ built before compile-path.js existed, rather than taking all of index.js", () => {
    const files = { "index.js": 'import { a } from "./chunk-A.js";\nexport { a };\n', "chunk-A.js": "var a = 1;\n" };
    expect(() => dist(files)).toThrow(/compile-path\.js is missing/);
    expect([...dist({})]).toEqual([]);
  });

  it("refuses a re-export, which the walk would not follow", () => {
    const files = {
      "index.js": 'import { a } from "./chunk-A.js";\nexport { b } from "./chunk-B.js";\nexport { a };\n',
      [ENTRY]: 'import { a } from "./chunk-A.js";\nexport { a };\n',
      "chunk-A.js": "var a = 1;\nexport { a };\n",
      "chunk-B.js": "var b = 1;\nexport { b };\n",
    };
    expect(() => dist(files)).toThrow(/re-exports from "\.\/chunk-B\.js"/);
    // …in a chunk as much as in index.js.
    const deep = {
      "index.js": 'import { a } from "./chunk-A.js";\n',
      [ENTRY]: 'import { a } from "./chunk-A.js";\n',
      "chunk-A.js": 'export * from "./chunk-B.js";\n',
      "chunk-B.js": "",
    };
    expect(() => dist(deep)).toThrow(/dist\/chunk-A\.js re-exports/);
  });

  it("describeFiles is describe-path.js and its imports, transitively, stopping at the compiler chunk's files", () => {
    // Card RM9.285: what only describe() reaches is the `describe` chunk's, never the compiler's.
    const files: Record<string, string> = {
      "index.js":
        'import { compile } from "./chunk-A.js";\nimport { d } from "./chunk-D.js";\nexport { compile, d };\n',
      [ENTRY]: 'import { compile } from "./chunk-A.js";\nexport { compile };\n',
      [DESCRIBE_ENTRY]: 'import { d } from "./chunk-D.js";\nexport { d };\n',
      "chunk-A.js": "var compile = 1;\nexport { compile };\n",
      "chunk-D.js":
        'import { compile } from "./chunk-A.js";\nimport { m } from "./chunk-M.js";\nvar d = 2;\nexport { d };\n',
      "chunk-M.js": "var m = 3;\nexport { m };\n",
    };
    const over = (f: Record<string, string>) => {
      const read = (rel: string) => f[rel]!;
      const exists = (rel: string) => rel in f;
      return describeFiles(read, exists, coreFiles(read, exists));
    };
    expect([...over(files)]).toEqual([DESCRIBE_ENTRY, "chunk-D.js", "chunk-M.js"]);
    const { [DESCRIBE_ENTRY]: _entry, ...without } = files;
    expect(() => over(without)).toThrow(/describe-path\.js is missing/);
    expect([...over({})]).toEqual([]);
  });

  it("keepMeasuresFiles is keep-measures-path.js and its imports, transitively, stopping at the compiler chunk's files", () => {
    // Card RM9.627: what measures a keep is the `keep-measures` chunk's, never the compiler's.
    const files: Record<string, string> = {
      "index.js":
        'import { compile } from "./chunk-A.js";\nimport { k } from "./chunk-K.js";\nexport { compile, k };\n',
      [ENTRY]: 'import { compile } from "./chunk-A.js";\nexport { compile };\n',
      [KEEP_MEASURES_ENTRY]: 'import { k } from "./chunk-K.js";\nexport { k };\n',
      "chunk-A.js": "var compile = 1;\nexport { compile };\n",
      "chunk-K.js": 'import { compile } from "./chunk-A.js";\nvar k = 2;\nexport { k };\n',
    };
    const over = (f: Record<string, string>) => {
      const read = (rel: string) => f[rel]!;
      const exists = (rel: string) => rel in f;
      return keepMeasuresFiles(read, exists, coreFiles(read, exists));
    };
    expect([...over(files)]).toEqual([KEEP_MEASURES_ENTRY, "chunk-K.js"]);
    const { [KEEP_MEASURES_ENTRY]: _entry, ...without } = files;
    expect(() => over(without)).toThrow(/keep-measures-path\.js is missing/);
    expect([...over({})]).toEqual([]);
  });

  it("editAdviceFiles is edit-advice-path.js and what neither the compiler nor the measures hold", () => {
    // Card RM9.822: the embed loads the measures and offers no edit.
    const files: Record<string, string> = {
      "index.js": 'import { compile } from "./chunk-A.js";\nexport { compile };\n',
      [EDIT_ADVICE_ENTRY]: 'import { advice } from "./chunk-P.js";\nexport { advice };\n',
      "chunk-A.js": "var compile = 1;\nexport { compile };\n",
      "chunk-K.js": "var k = 2;\nexport { k };\n",
      "chunk-P.js":
        'import { compile } from "./chunk-A.js";\nimport { k } from "./chunk-K.js";\nvar advice = 3;\nexport { advice };\n',
    };
    const over = (f: Record<string, string>) =>
      editAdviceFiles(
        (rel) => f[rel]!,
        (rel) => rel in f,
        new Set(["index.js", "chunk-A.js", "chunk-K.js"]),
      );
    expect([...over(files)]).toEqual([EDIT_ADVICE_ENTRY, "chunk-P.js"]);
    const { [EDIT_ADVICE_ENTRY]: _entry, ...without } = files;
    expect(() => over(without)).toThrow(/edit-advice-path\.js is missing/);
    expect([...over({})]).toEqual([]);
  });

  it("settleFile is the built file with settleAnnotations alone, and refuses one that brings more", () => {
    // Card RM9.713: the page's first drawing loads it, so nothing of the keep measures may come along.
    const built = (modules: string[], from = "chunk-A.js"): Record<string, string> => ({
      "index.js": 'import { compile } from "./chunk-A.js";\nexport { compile };\n',
      [ENTRY]: 'import { compile } from "./chunk-A.js";\nexport { compile };\n',
      [KEEP_MEASURES_ENTRY]: 'import { k } from "./chunk-K.js";\nexport { k };\n',
      "chunk-A.js": "var compile = 1;\nexport { compile };\n",
      "chunk-K.js": 'import { settleAnnotations } from "./chunk-S.js";\nvar k = 3;\nexport { k };\n',
      "chunk-S.js": `import {\n  compile\n} from "./${from}";\n${modules.map((m) => `// src/${m}.ts\n`).join("")}function settleAnnotations() {}\nexport { settleAnnotations };\n`,
    });
    const over = (files: Record<string, string>) => {
      const read = (rel: string) => files[rel]!;
      const exists = (rel: string) => rel in files;
      const core = coreFiles(read, exists);
      return settleFile(read, exists, core, keepMeasuresFiles(read, exists, core));
    };
    expect(over(built(["annotation-settle"]))).toBe("chunk-S.js");
    expect(() => over(built(["annotation-settle", "sheet-table-nodes"]))).toThrow(/not in a built file of its own/);
    expect(() => over(built(["annotation-settle"], "chunk-K.js"))).toThrow(/not in a built file of its own/);
    expect(over({})).toBeUndefined();
    const config = readFileSync(join(REPO, "playground/vite.config.js"), "utf8");
    expect(config.indexOf('name: "settle"')).toBeGreaterThan(0);
    expect(config.indexOf('name: "settle"')).toBeLessThan(config.indexOf('name: "keep-measures"'));
  });

  it("openingFiles is the four built files whose modules the page forwards, each alone in its file", () => {
    const built = (roofs: readonly string[]): Record<string, string> => ({
      "index.js": 'import { compile } from "./chunk-A.js";\nexport { compile };\n',
      [OPENING_ENTRY]:
        'import {\n  parseRoof\n} from "./chunk-R.js";\nimport {\n  near\n} from "./chunk-J.js";\nimport {\n  onWrittenFaces\n} from "./chunk-W.js";\nimport {\n  readArcs\n} from "./chunk-B.js";\nimport "./chunk-A.js";\n',
      "chunk-A.js": "// src/datum.ts\nvar a = 1;\n",
      "chunk-R.js": roofs.map((m) => `// ${m}\n`).join(""),
      "chunk-J.js": OPENING_MODULES[0]!.map((m) => `// ${m}\n`).join(""),
      "chunk-W.js": OPENING_MODULES[2]!.map((m) => `// ${m}\n`).join(""),
      "chunk-B.js": OPENING_MODULES[3]!.map((m) => `// ${m}\n`).join(""),
    });
    const over = (files: Record<string, string>) => [
      ...openingFiles(
        (rel) => files[rel]!,
        (rel) => rel in files,
      ),
    ];
    const roofs = OPENING_MODULES[1]!;
    expect(over(built(roofs)).sort()).toEqual(["chunk-B.js", "chunk-J.js", "chunk-R.js", "chunk-W.js"]);
    // One more module there would be swapped out too; one missing would be back in the compiler.
    expect(() => over(built([...roofs, "src/attach.ts"]))).toThrow(/not together in a built file of their own/);
    expect(() => over(built(roofs.slice(1)))).toThrow(/not together in a built file of their own/);
    expect(over({})).toEqual([]);
    for (const file of OPENING_MODULES.flat()) expect(existsSync(join(REPO, file)), file).toBe(true);
  });

  it("firstUseFiles is first-use-path.js's imports, transitively, stopping at the compiler chunk's files", () => {
    // Card 3.18: diagnosticToJson and lint in two dist chunks (their entry sets differ) still make
    // one `fix-text` chunk; what only a press or edit mode reaches is not in it.
    const files = {
      "index.js":
        'import { compile } from "./chunk-A.js";\nimport { d } from "./chunk-D.js";\nexport { compile, d };\n',
      [ENTRY]: 'import { compile } from "./chunk-A.js";\nexport { compile };\n',
      [FIRST_USE_ENTRY]:
        'import { d } from "./chunk-D.js";\nimport { lint } from "./chunk-L.js";\nexport { d, lint };\n',
      "chunk-A.js": "var compile = 1;\nexport { compile };\n",
      "chunk-D.js": 'import { compile } from "./chunk-A.js";\nvar d = 2;\nexport { d };\n',
      "chunk-L.js": 'import { s } from "./chunk-S.js";\nvar lint = 3;\nexport { lint };\n',
      "chunk-S.js": "var s = 4;\nexport { s };\n",
      // Only a press (src/actions-path.ts) reaches it.
      "chunk-F.js": 'import { lint } from "./chunk-L.js";\nvar finish = 5;\nexport { finish };\n',
    };
    const read = (rel: string) => (files as Record<string, string>)[rel]!;
    const exists = (rel: string) => rel in files;
    const compiler = coreFiles(read, exists);
    expect([...firstUseFiles(read, exists, compiler)]).toEqual(["chunk-D.js", "chunk-L.js", "chunk-S.js"]);
    const withoutEntry = Object.fromEntries(Object.entries(files).filter(([rel]) => rel !== FIRST_USE_ENTRY));
    expect(() =>
      firstUseFiles(
        (rel) => withoutEntry[rel]!,
        (rel) => rel in withoutEntry,
        compiler,
      ),
    ).toThrow(/first-use-path\.js is missing/);
    expect([...firstUseFiles(read, () => false, new Set())]).toEqual([]);
    const reexporting = { ...files, "chunk-L.js": 'export { s } from "./chunk-S.js";\n' };
    expect(() =>
      firstUseFiles(
        (rel) => (reexporting as Record<string, string>)[rel]!,
        (rel) => rel in reexporting,
        compiler,
      ),
    ).toThrow(/dist\/chunk-L\.js re-exports/);
  });

  it("keeps the resolver shared with the wall worker out of the lint chunk", () => {
    const files: Record<string, string> = {
      "index.js": 'import { lint } from "./chunk-L.js";',
      "resolve-full.js": 'import { resolvePlan } from "./chunk-R.js";',
      "chunk-R.js": 'import { parse } from "./chunk-C.js";',
      "chunk-C.js": "var parse = 1;",
      "lint-path.js": 'import { lint } from "./chunk-L.js";',
      "chunk-L.js": 'import { resolvePlan } from "./chunk-R.js";',
    };
    const read = (rel: string) => files[rel]!;
    const exists = (rel: string) => rel in files;
    const loaded = new Set(["chunk-C.js"]);
    const shared = resolverFiles(read, exists, loaded);
    expect([...shared]).toEqual(["chunk-R.js"]);
    expect([...lintFiles(read, exists, new Set([...loaded, ...shared]))]).toEqual(["chunk-L.js"]);
  });

  it("lintFiles is lint-path.js's imports, transitively, stopping at the compiler and fix-text chunks' files", () => {
    // Card 3.19b: lint's own chunks make the `lint` chunk; what the compiler or the fix-text
    // chunk holds is theirs, and what only a press reaches is in neither.
    const files = {
      "index.js":
        'import { compile } from "./chunk-A.js";\nimport { d } from "./chunk-D.js";\nimport { lint } from "./chunk-L.js";\nexport { compile, d, lint };\n',
      [ENTRY]: 'import { compile } from "./chunk-A.js";\nexport { compile };\n',
      [FIRST_USE_ENTRY]: 'import { d } from "./chunk-D.js";\nexport { d };\n',
      [LINT_ENTRY]: 'import { lint } from "./chunk-L.js";\nexport { lint };\n',
      "chunk-A.js": "var compile = 1;\nexport { compile };\n",
      "chunk-D.js":
        'import { compile } from "./chunk-A.js";\nimport { s } from "./chunk-S.js";\nvar d = 2;\nexport { d };\n',
      "chunk-L.js":
        'import { s } from "./chunk-S.js";\nimport { r } from "./chunk-R.js";\nvar lint = 3;\nexport { lint };\n',
      "chunk-S.js": "var s = 4;\nexport { s };\n",
      "chunk-R.js": 'import { compile } from "./chunk-A.js";\nvar r = 5;\nexport { r };\n',
      "chunk-F.js": 'import { lint } from "./chunk-L.js";\nvar finish = 6;\nexport { finish };\n',
    };
    const read = (rel: string) => (files as Record<string, string>)[rel]!;
    const exists = (rel: string) => rel in files;
    const compiler = coreFiles(read, exists);
    const firstUse = firstUseFiles(read, exists, compiler);
    expect([...firstUse]).toEqual(["chunk-D.js", "chunk-S.js"]);
    expect([...lintFiles(read, exists, new Set([...compiler, ...firstUse]))]).toEqual(["chunk-L.js", "chunk-R.js"]);
    const withoutEntry = Object.fromEntries(Object.entries(files).filter(([rel]) => rel !== LINT_ENTRY));
    expect(() =>
      lintFiles(
        (rel) => withoutEntry[rel]!,
        (rel) => rel in withoutEntry,
        compiler,
      ),
    ).toThrow(/lint-path\.js is missing/);
    expect([...lintFiles(read, () => false, new Set())]).toEqual([]);
  });

  it("src/compile-path.ts names exactly what the playground's compiler door re-exports", () => {
    // A name the door adds without the entry would land in a lazy-only core chunk, which the
    // compiler chunk would then import statically: the startup gate's walk would count it.
    // The door's own names, before any `as` (card 3.19: it serves `compileDrawing` as `compile`).
    const doorText = readFileSync(join(REPO, "playground/src/compiler.ts"), "utf8");
    const door = reexported(doorText, "imported");
    const entry = reexported(readFileSync(join(REPO, "src/compile-path.ts"), "utf8"));
    expect(door.length).toBeGreaterThan(0);
    expect([...entry].sort()).toEqual([...door].sort());
    // …read from the entry itself, the one file that exports `compileDrawing`.
    expect(doorText).toMatch(/^export\s*\{[^}]*\}\s*from\s*"archlang\/compile-path";$/m);
  });

  it("src/describe-path.ts names exactly what the describe door re-exports, and no module of the embed page reaches that door (card RM9.285)", () => {
    const SRC = join(REPO, "playground/src");
    const text = (rel: string) => readFileSync(join(SRC, rel), "utf8");
    const door = reexported(text("describe-core.ts"), "imported");
    expect(door).toContain("describeWithoutClearHeights");
    // `playgroundCaptions` is called here and published as `captions` (RM9.510), not re-exported.
    expect(text("describe-core.ts")).toMatch(/^export const captions = playgroundCaptions\(\);$/m);
    expect(reexported(readFileSync(join(REPO, "src/describe-path.ts"), "utf8")).sort()).toEqual(
      ["playgroundCaptions", ...door].sort(),
    );
    expect(text("describe-core.ts")).toMatch(/^export\s*\{[^}]*\}\s*from\s*"archlang\/describe-path";$/m);
    /** The playground modules `entry` imports or re-exports statically, transitively. */
    const reached = (entry: string) => {
      const seen = new Set<string>();
      const visit = (rel: string) => {
        if (seen.has(rel)) return;
        seen.add(rel);
        for (const m of text(rel).matchAll(
          /^(?:import|export)\s+(?!type\s)(?:[^;]*?\sfrom\s*)?"\.\/([\w.-]+)\.js";?$/gm,
        ))
          visit(existsSync(join(SRC, `${m[1]}.ts`)) ? `${m[1]}.ts` : `${m[1]}.js`);
      };
      visit(entry);
      return seen;
    };
    // The 3D preview reaches the door (the walk is live). No first drawing waits for it: the compile job, which
    // loads it by URL, and the header actions do not, and the page names it only as `import()`.
    expect(reached("preview3d.ts")).toContain("describe-core.ts");
    for (const f of ["compile-worker.ts", "actions.ts", "main.ts"])
      expect(reached(f), `${f} imports describe-core.ts statically`).not.toContain("describe-core.ts");
    expect(text("main.ts")).toContain('import("./describe-core.js")');
    expect(text("compile-worker.ts")).not.toMatch(/(?<!typeof )\bimport\s*\(\s*"\.\/describe-core\.js"/);
    // The key it publishes under is the one the job reads.
    const key = (rel: string) => /\bDESCRIBE_KEY = "(\w+)"/.exec(text(rel))?.[1];
    expect(key("describe-core.ts")).toBeDefined();
    expect(key("compile-worker.ts")).toBe(key("describe-core.ts"));
    // The embed page does not reach it, nor does it
    // take `describe` or `describeLevel` from the package, whose import would load the same chunk.
    const embed = reached("embed.ts");
    expect(embed).toContain("compiler.ts");
    expect(embed).not.toContain("describe-core.ts");
    for (const f of embed)
      expect(text(f), `${f}, on the embed path, imports describe`).not.toMatch(
        /^(?:import|export)\s*\{[^}]*\bdescribe(?:Level|WithoutClearHeights)?\b[^}]*\}\s*from/m,
      );
  });

  it("no playground module imports compile() itself, so no path carries its error card (card 3.19)", () => {
    // `compile` from `archlang` is the one that draws `onError: "svg"`'s card, and with it the
    // card's renderer and the catalogue's fix column; the door's `compile` is
    // `compileDrawing`. A module that took the other would put them back on whichever path
    // loads it (the header actions are on the first use's). The embed draws the card itself, on a
    // broken plan, through its lazy door (error-card.ts).
    const SRC = join(REPO, "playground/src");
    /** The value names `text` imports or re-exports from `from` (a regex source), before any `as`. */
    const names = (text: string, from: string) =>
      [...text.matchAll(new RegExp(`^(?:import|export)\\s*\\{([^}]*)\\}\\s*from\\s*"${from}";?$`, "gm"))].flatMap((m) =>
        m[1]!
          .split(",")
          .map((n) => n.trim().split(/\s+as\s+/)[0]!)
          .filter((n) => n && !n.startsWith("type ")),
      );
    const CORE = "(?:archlang|@chanmeng666/archlang)";
    // The whole core in one name, which reaches `compile` without naming it: a namespace import or
    // re-export, `export *`, or a dynamic import of the package.
    const WHOLE = new RegExp(
      `^(?:import\\s*\\*\\s*as\\s+\\w+\\s*from|export\\s*\\*(?:\\s*as\\s+\\w+)?\\s*from)\\s*"${CORE}"|\\bimport\\s*\\(\\s*"${CORE}"\\s*\\)`,
      "m",
    );
    const files = readdirSync(SRC).filter((f) => /\.[jt]s$/.test(f));
    /** `text` without its comment lines (doc comments quote `import("archlang")` as the thing not to do). */
    const code = (text: string) =>
      text
        .split("\n")
        .filter((l) => !/^\s*(?:\/\/|\/\*|\*)/.test(l))
        .join("\n");
    const offenders = files.filter((f) => {
      const text = code(readFileSync(join(SRC, f), "utf8"));
      return names(text, CORE).includes("compile") || WHOLE.test(text);
    });
    expect(offenders).toEqual([]);
    // The probes are live.
    expect(names('export { compile } from "archlang";', CORE)).toContain("compile");
    for (const probe of [
      'import * as core from "archlang";',
      'export * from "@chanmeng666/archlang";',
      'const core = await import("archlang");',
    ])
      expect(WHOLE.test(probe), probe).toBe(true);
    expect(WHOLE.test('import * as core from "archlang/compile-path";')).toBe(false);
    // The embed's card door is a dynamic import of embed.ts alone, never a static one, so neither
    // the embed path nor any other path carries the card.
    const cardImporters = files.filter((f) =>
      /\bimport\s*\(\s*"\.\/error-card\.js"\s*\)/.test(readFileSync(join(SRC, f), "utf8")),
    );
    expect(cardImporters).toEqual(["embed.ts"]);
    for (const f of files)
      expect(readFileSync(join(SRC, f), "utf8"), `${f} imports error-card.js statically`).not.toMatch(
        /^(?:import|export)\s[^;]*?from\s*"\.\/error-card\.js"/m,
      );
    expect(reexported(readFileSync(join(SRC, "error-card.ts"), "utf8"))).toEqual(["renderErrorSvg"]);
    // The probe is live: it reads a core import, and the door's callers take `compile` from the door.
    expect(names('import { compile, describe } from "archlang";', CORE)).toContain("compile");
    for (const f of ["actions.ts", "embed.ts", "compile-worker.ts", "arch-language.js", "preview3d.ts"])
      expect(names(readFileSync(join(SRC, f), "utf8"), String.raw`\./compiler\.js`), f).toContain("compile");
  });

  it("the modules a first use loads take describe() from the door, which serves the one without the clear-height readers", () => {
    // `describe` from `archlang` is the one that reads the opt-in `headroom` and `woflv` facts, and
    // with them their readers; the door's is `describeWithoutClearHeights`. The next test holds
    // every module those two import statically to the same.
    const SRC = join(REPO, "playground/src");
    const DESCRIBES = /^(?:import|export)\s*\{[^}]*\bdescribe\b[^}]*\}\s*from\s*"([^"]+)";?$/gm;
    const from = (text: string) => [...text.matchAll(DESCRIBES)].map((m) => m[1]);
    // The actions and the compile job import none: they are handed the door's (main.ts `loadCore`, the
    // job's `loadDescribe`).
    for (const f of ["actions.ts", "compile-worker.ts"])
      expect(from(readFileSync(join(SRC, f), "utf8")), f).toEqual([]);
    expect(readFileSync(join(SRC, "preview3d.ts"), "utf8")).toMatch(
      /^import\s*\{[^}]*\bdescribe\b[^}]*\}\s*from\s*"\.\/describe-core\.js";?$/m,
    );
    expect(from(readFileSync(join(SRC, "describe-core.ts"), "utf8"))).toEqual(["archlang/describe-path"]);
    // …and the one it publishes for the job is the one it re-exports.
    expect(readFileSync(join(SRC, "describe-core.ts"), "utf8")).toMatch(
      /\bdescribe: describeWithoutClearHeights,?\s*\}/,
    );
    // The probe is live.
    expect(from('import { describe, diagnosticToJson } from "archlang";')).toEqual(["archlang"]);
  });

  it("a first use takes nothing from the core beyond the doors, and src/first-use-path.ts names exactly what the fix-text door re-exports", () => {
    // Cards EB.2 and RM9.447: a name the actions or the compile worker import from `archlang` would
    // sit in a core chunk a first use then loads with them (firstUsePathBudget counts it). What the
    // actions read after the first render comes through their lazy door, fix-text.ts, and a name that
    // door and the entry do not share would sit with edit mode's code, or hold code there for nobody.
    // Names the compiler and describe doors serve (compile, describe, …) are those chunks'.
    // Read from both modules and every playground module they import statically (share.ts,
    // snapshots.ts, raster-export.ts, …), which the bundler puts on the same path.
    const SRC = join(REPO, "playground/src");
    const text = (rel: string) => readFileSync(join(SRC, rel), "utf8");
    const reached = new Set<string>();
    const visit = (rel: string) => {
      if (reached.has(rel)) return;
      reached.add(rel);
      for (const m of text(rel).matchAll(/^import\s+(?!type\s)(?:[^;]*?\sfrom\s*)?"\.\/([\w.-]+)\.js";?$/gm)) {
        const ts = `${m[1]}.ts`;
        visit(existsSync(join(SRC, ts)) ? ts : `${m[1]}.js`);
      }
    };
    visit("actions.ts");
    visit("compile-worker.ts");
    expect([...reached]).toEqual(
      expect.arrayContaining(["share.ts", "snapshots.ts", "raster-export.ts", "compiler.ts"]),
    );
    const imported = (rel: string) =>
      [...text(rel).matchAll(/^import\s*\{([^}]*)\}\s*from\s*"archlang";$/gm)].flatMap((m) =>
        m[1]!
          .split(",")
          .map((n) => n.trim())
          .filter((n) => n && !n.startsWith("type ")),
      );
    const door = new Set([...reexported(text("compiler.ts")), ...reexported(text("describe-core.ts"))]);
    const used = [...new Set([...reached].flatMap(imported))];
    const entry = reexported(readFileSync(join(REPO, "src/first-use-path.ts"), "utf8"));
    const fixText = reexported(text("fix-text.ts"));
    expect(fixText).toContain("diagnosticToJson");
    expect([...entry].sort()).toEqual([...fixText].sort());
    // Imported by nothing a first use runs, and dynamically by the actions alone.
    expect(reached.has("fix-text.ts"), "fix-text.ts is imported dynamically only").toBe(false);
    const importers = readdirSync(SRC)
      .filter((f) => /\.[jt]s$/.test(f))
      .filter((f) =>
        /\bfrom\s*"\.\/fix-text\.js"|(?<!\btypeof\s+)\bimport\s*\(\s*"\.\/fix-text\.js"\s*\)/.test(text(f)),
      );
    expect(importers).toEqual(["actions.ts"]);
    expect(text("actions.ts")).not.toMatch(/\bfrom\s*"\.\/fix-text\.js"/);
    // The probe is live: it reads the value a module does import from the core.
    expect(imported("checks-panel.ts")).toContain("diagnosticToJson");
    // The door's names are subtracted below, so the other `describe` would pass there unseen.
    expect(used, "describe comes from the door, never from archlang").not.toContain("describe");
    // Card 3.18: what the actions run only on a press comes through their lazy door, never here.
    expect(reached.has("press-core.ts"), "press-core.ts is imported dynamically only").toBe(false);
    expect(used).not.toContain("finish");
    // Card 3.19b: the compile job's `lint` loads with the editor, through lint-core.ts, never here.
    expect(reached.has("lint-core.ts"), "the actions and the compile job do not import lint-core.ts").toBe(false);
    expect(used).not.toContain("lint");
    // Was `diagnosticToJson` until card RM9.447: the first use now takes nothing beyond the doors.
    expect(used.filter((n) => !door.has(n))).toEqual([]);
  });

  it("src/lint-path.ts names exactly what lint-core.ts re-exports, which edit mode alone imports and the compile job loads by URL", () => {
    // Card 3.19b: no view-mode render runs `lint`. A playground module that took it from `archlang`
    // would put its rules in that module's chunk (the compile job's, on the first use's path, as
    // before this card); a literal `import("./lint-core.js")` would be wrapped in Vite's preload
    // helper, which needs a document the worker lacks and is a view-path chunk the worker must not
    // import, so the job imports the door by the URL edit mode sends (`LINT_URL`).
    const SRC = join(REPO, "playground/src");
    const files = readdirSync(SRC).filter((f) => /\.[jt]s$/.test(f));
    const text = (f: string) => readFileSync(join(SRC, f), "utf8");
    const door = reexported(text("lint-core.ts"));
    expect(door).toEqual(["lint"]);
    // And what checks an edit's place, which the door publishes under a key of its own (card RM9.704).
    expect(reexported(readFileSync(join(REPO, "src/lint-path.ts"), "utf8"))).toEqual([...door, "WALL_ADVICE"]);
    const firstUse = new Set(reexported(readFileSync(join(REPO, "src/first-use-path.ts"), "utf8")));
    expect(door.filter((n) => firstUse.has(n))).toEqual([]);
    expect(text("lint-core.ts")).toMatch(/^export const LINT_URL = import\.meta\.url;$/m);
    const statically = files.filter((f) => /^import\s[^;]*?from\s*"\.\/lint-core\.js"/m.test(text(f)));
    expect(statically).toEqual(["edit-mode.ts"]);
    // A value `import()`, not a type (`typeof import("./lint-core.js")` loads nothing).
    const LITERAL = /(?<!\btypeof\s+)\bimport\s*\(\s*["'`]\.\/lint-core\.js/;
    expect(LITERAL.test('const m = await import("./lint-core.js");'), "the probe is live").toBe(true);
    expect(LITERAL.test('type T = typeof import("./lint-core.js");')).toBe(false);
    // Read in code, not comments (lint-core.ts's own header names the form it avoids).
    const code = (f: string) =>
      text(f)
        .split("\n")
        .filter((l) => !/^\s*(?:\/\/|\/\*|\*)/.test(l))
        .join("\n");
    for (const f of files) expect(code(f), `${f} imports lint-core.js with a literal import()`).not.toMatch(LITERAL);
    // The job's import is by URL, and it reads `lint` where the door publishes it, under one key
    // spelt the same in both (a chunk's export names are the bundler's to rename).
    expect(text("compile-worker.ts")).toMatch(/\bimport\(\/\* @vite-ignore \*\/ target\.href\)/);
    const key = (f: string) => /^(?:export )?const LINT_KEY = "([\w$]+)";$/m.exec(text(f))?.[1];
    expect(key("lint-core.ts")).toBeTruthy();
    expect(key("compile-worker.ts")).toBe(key("lint-core.ts"));
    expect(text("lint-core.ts")).toMatch(/^\(globalThis as Record<string, unknown>\)\[LINT_KEY\] = lint;$/m);
    const adviceKey = (f: string) => /^(?:export )?const ADVICE_KEY = "([\w$]+)";$/m.exec(text(f))?.[1];
    expect(adviceKey("lint-core.ts")).toBeTruthy();
    expect(adviceKey("compile-worker.ts")).toBe(adviceKey("lint-core.ts"));
    expect(text("lint-core.ts")).toMatch(/^\(globalThis as Record<string, unknown>\)\[ADVICE_KEY\] = WALL_ADVICE;$/m);
    const takesAdvice = files.filter((f) => /^(?:import|export)[^;]*from "archlang\/lint-path";$/m.test(text(f)));
    expect(takesAdvice).toEqual(["lint-core.ts"]);
    const takesLint = files.filter((f) =>
      [...text(f).matchAll(/^(?:import|export)\s*\{([^}]*)\}\s*from\s*"archlang";$/gm)].some((m) =>
        m[1]!.split(",").some((n) => n.trim() === "lint"),
      ),
    );
    expect(takesLint).toEqual(["lint-core.ts"]);
  });

  it("src/actions-path.ts names exactly what the header actions' lazy door re-exports, which only a dynamic import reaches", () => {
    // Card 3.18: Format, Finish, Repair and the DXF/TXT downloads load their core code on a press.
    // A name the door adds without the entry would sit in a chunk with another entry's code (edit
    // mode's, or the first use's, which would then carry it); a static import of the door anywhere
    // in the playground would put it back on the first use's path.
    const SRC = join(REPO, "playground/src");
    const door = reexported(readFileSync(join(SRC, "press-core.ts"), "utf8"));
    const entry = reexported(readFileSync(join(REPO, "src/actions-path.ts"), "utf8"));
    expect(door).toEqual(expect.arrayContaining(["finish", "repair", "format", "toDxf", "renderAscii"]));
    expect([...entry].sort()).toEqual([...door].sort());
    const firstUse = new Set(reexported(readFileSync(join(REPO, "src/first-use-path.ts"), "utf8")));
    expect(door.filter((n) => firstUse.has(n))).toEqual([]);
    const importers = readdirSync(SRC)
      .filter((f) => /\.[jt]s$/.test(f))
      .filter((f) => /\bimport\s*\(\s*"\.\/press-core\.js"\s*\)/.test(readFileSync(join(SRC, f), "utf8")));
    expect(importers).toEqual(["actions.ts"]);
    for (const f of readdirSync(SRC).filter((f) => /\.[jt]s$/.test(f)))
      expect(readFileSync(join(SRC, f), "utf8"), `${f} imports press-core.js statically`).not.toMatch(
        /^(?:import|export)\s[^;]*?from\s*"\.\/press-core\.js"/m,
      );
  });
});
