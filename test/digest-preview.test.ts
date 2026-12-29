/**
 * `npm run digest:preview` (card TR12): the file selection, the vitest stand-in it loads them with, and the
 * runner end to end on a tiny synthetic tree.
 *
 * The preview runs the digest test files' own code with `vitest` resolved to
 * `scripts/digest-preview/vitest-shim.ts`, so what can go wrong is the harness, not a measurement:
 *  - a pin holder the selection misses (a pinned row nobody previews);
 *  - a vitest export a selected file imports that the stand-in lacks (it would fail to load);
 *  - an equality that disagrees with vitest's (a row reported moved, or not, wrongly);
 *  - a moved row lost to a throw, or zero work that reads as green.
 *
 * This file holds no 64-hex literal (each is built at run time), so the preview never selects it.
 */

import { execFileSync, spawn, spawnSync } from "node:child_process";
import { sha256 } from "./helpers/digest.js";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { displayDifference, explainMoves, firstDifference } from "../scripts/digest-preview/difference.js";
import {
  aliases,
  digestFiles,
  EXCLUDED,
  pinLines,
  pinsOf,
  reach,
  readTree,
  setupFiles,
  snapshotFiles,
} from "../scripts/digest-preview/select.js";
import { behaves, emitted, readsText, textReaders, unmoved } from "../scripts/digest-preview/unmoved.js";
import * as shim from "../scripts/digest-preview/vitest-shim.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const HEX_A = "a".repeat(64);
const HEX_B = "b".repeat(64);
const HEX_C = "c".repeat(64);

// All checks of this checkout share one scan. The end-to-end cases write only to their own trees.
const tree = readTree(ROOT);
const selection = digestFiles(tree);
const selected = selection.map((f) => f.file);

describe("digest:preview selection", () => {
  it("holds the laws CI flagged on AL1, AL4 and AL3a, a pin reached through a helper, and a JSON pin table", () => {
    for (const f of [
      "test/outdoor-byte-identity.test.ts",
      "test/roof-void-byte-identity.test.ts",
      "test/new-families-byte-identity.test.ts",
      "test/openings-between-digests.test.ts",
      "test/wall-between-around-digests.test.ts",
      "test/height-byte-identity.test.ts",
      // pins in its own file, the core only through `test/helpers/keep-harness.ts`
      "test/keep-digests.test.ts",
      // pins in `test/tables/glyph-dispatch.json`, read with readFileSync
      "test/glyph-dispatch-table.test.ts",
    ]) {
      expect(selected, f).toContain(f);
    }
    const via = (f: string) => selection.find((s) => s.file === f)?.via;
    expect(via("test/height-byte-identity.test.ts")).toContain("test/byte-identity-baseline.ts");
    expect(via("test/glyph-dispatch-table.test.ts")).toContain("test/tables/glyph-dispatch.json");
  });

  it("holds the 3D package's pins, in its own test files and in its pins.ts (RM9.512)", () => {
    const pkg = "packages/archlang-3d/test";
    for (const f of ["glb", "mesh", "drawing", "section", "replay", "roof-storeys"])
      expect(selected).toContain(`${pkg}/${f}.test.ts`);
    expect(selection.find((s) => s.file === `${pkg}/glb.test.ts`)?.via).toContain(`${pkg}/pins.ts`);
  });

  it("reads the core from its source by vitest's own alias table, never from dist/", () => {
    const table = aliases(ROOT);
    expect(table["@chanmeng666/archlang"]).toBe(join(ROOT, "src", "index.ts"));
    expect(table["archlang/share"]).toBe(join(ROOT, "src", "share.ts"));
    for (const [name, file] of Object.entries(table)) {
      expect(existsSync(file), name).toBe(true);
      expect(file.includes("dist"), name).toBe(false);
    }
    // Every row of the config, whatever its spelling: a row the pattern misses would silently read dist/.
    const rows = readFileSync(join(ROOT, "vitest.config.ts"), "utf8").match(/resolve\(__dirname,/g) ?? [];
    expect(Object.keys(table)).toHaveLength(rows.length);
  });

  it("every file under a test root holding a 64-hex literal is selected, reached by a selected file, or excluded by name", () => {
    const reached = new Set(selection.flatMap((s) => [s.file, ...s.via]));
    expect([...tree.holders].filter((h) => !reached.has(h) && !(h in EXCLUDED))).toEqual([]);
  });

  it("every exclusion names a file that still reaches a pin, with a reason (the list only shrinks)", () => {
    for (const [f, why] of Object.entries(EXCLUDED)) {
      expect(existsSync(join(ROOT, f)), f).toBe(true);
      expect(
        [...reach(tree, f)].some((x) => tree.holders.has(x)),
        f,
      ).toBe(true);
      expect(why.length, f).toBeGreaterThan(10);
    }
  });

  it("a file's pins are the 64-hex literals in its reach", () => {
    const pins = pinsOf(tree, "test/glyph-dispatch-table.test.ts");
    const table = JSON.parse(readFileSync(join(ROOT, "test/tables/glyph-dispatch.json"), "utf8")) as Record<
      string,
      string
    >;
    for (const hex of Object.values(table)) expect(pins.has(hex)).toBe(true);
  });

  it("moved rows that read one shared digest are one line to look at", () => {
    const laws = ["test/terrain-byte-identity.test.ts", "test/retaining-byte-identity.test.ts"];
    const [, pinned] = /"([0-9a-f]{64})", "examples\/studio\.arch"/.exec(
      tree.text.get("test/corpus-digests/whole.ts") as string,
    ) as RegExpExecArray;
    const lines = pinLines(
      tree,
      laws.map((file) => ({ file, pinned: pinned as string, now: HEX_A })),
    );
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ pinned, now: HEX_A, rows: 2 });
    expect(lines[0]?.at).toHaveLength(1);
    expect(lines[0]?.at[0]?.line).toMatch(/^test\/corpus-digests\/whole\.ts:\d+$/);
    expect(lines[0]?.at[0]?.row).toBe("examples/studio.arch");
  });

  it("a value several rows hold names each row, whatever shape holds it: only the name says which moved", () => {
    const text =
      `const FREE = "${HEX_A}";\n// a note [with a bracket\nconst T = [\n  ["${HEX_A}", "examples/one.arch"],\n` +
      `  // was "x" ]\n  [\n    "table:plans#A[0][1]",\n    "${HEX_B}",\n    "${HEX_A}",\n  ],\n];\n` +
      `const O = { "studio.arch": "${HEX_A}" };\nit("x", () => pin("${HEX_A}"));\n`;
    const file = "test/x.test.ts";
    const one = { ...tree, files: [file], text: new Map([[file, text]]), holders: new Set([file]), jsonHolders: [] };
    const [line] = pinLines(one as typeof tree, [{ file, pinned: HEX_A, now: HEX_B }]);
    expect(line?.at.map((a) => [a.line, a.row])).toEqual([
      ["test/x.test.ts:1", "FREE"],
      ["test/x.test.ts:4", "examples/one.arch"],
      ["test/x.test.ts:9", "table:plans#A[0][1]"],
      ["test/x.test.ts:12", "studio.arch"],
      ["test/x.test.ts:13", ""],
    ]);
  });

  it("is sorted, never selects itself, and names the snapshot laws it does not cover", () => {
    expect([...selected].sort()).toEqual(selected);
    expect(selected).not.toContain("test/digest-preview.test.ts");
    const snaps = snapshotFiles(tree);
    for (const f of ["test/fixture-byte-identity.test.ts", "test/snapshot.test.ts", "test/iso-snapshot.test.ts"]) {
      expect(snaps, f).toContain(f);
    }
  });

  it("every vitest name a selected file imports is one the stand-in exports", () => {
    const exported = new Set(Object.keys(shim));
    const missing: string[] = [];
    for (const f of selected) {
      const text = tree.text.get(f)!;
      for (const m of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']vitest["']/g)) {
        for (const part of (m[1] as string).split(",")) {
          const name = part
            .trim()
            .split(/\s+as\s+/)[0]
            ?.replace(/^type\s+/, "");
          if (name && !part.trim().startsWith("type ") && !exported.has(name)) missing.push(`${f}: ${name}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it("every member of a vitest name a selected file or its helpers use is one the stand-in has", () => {
    // From the syntax tree, so prose such as "it. Every" is not read as a member. `describe.skipIf` was
    // missing once: the file that used it could not load, and every preview exited 2.
    const missing: string[] = [];
    let members = 0;
    for (const f of new Set(selected.flatMap((s) => [...reach(tree, s)]))) {
      if (!f.endsWith(".ts")) continue;
      const source = ts.createSourceFile(f, tree.text.get(f)!, ts.ScriptTarget.Latest);
      const names = new Map<string, string>();
      for (const s of source.statements) {
        if (!ts.isImportDeclaration(s) || (s.moduleSpecifier as ts.StringLiteral).text !== "vitest") continue;
        const named = s.importClause?.namedBindings;
        if (named === undefined || !ts.isNamedImports(named)) continue;
        for (const e of named.elements) names.set(e.name.text, (e.propertyName ?? e.name).text);
      }
      const walk = (n: ts.Node): void => {
        if (ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression) && names.has(n.expression.text)) {
          const owner = names.get(n.expression.text)!;
          const has = (shim as unknown as Record<string, Record<string, unknown>>)[owner]?.[n.name.text];
          members++;
          if (has === undefined) missing.push(`${f}: ${owner}.${n.name.text}`);
        }
        ts.forEachChild(n, walk);
      };
      walk(source);
    }
    expect(members).toBeGreaterThan(100);
    expect(missing).toEqual([]);
  }, 60_000);

  it("a skipped describe registers its tests as skipped, by skipIf and by runIf", () => {
    shim.takeTests();
    for (const [name, d] of [
      ["skipIf true", shim.describe.skipIf(true)],
      ["skipIf false", shim.describe.skipIf(false)],
      ["runIf true", shim.describe.runIf(true)],
      ["runIf false", shim.describe.runIf(false)],
    ] as const)
      d(name, () => shim.it("t", () => {}));
    expect(shim.takeTests().map((t) => [t.name, t.skip])).toEqual([
      ["skipIf true > t", true],
      ["skipIf false > t", false],
      ["runIf true > t", false],
      ["runIf false > t", true],
    ]);
  });

  it("loads vitest's setup files, read from vitest.config.ts", () => {
    expect(setupFiles(ROOT)).toEqual(["./test/setup/fast-check.ts"]);
  });
});

describe("digest:preview stand-in: equality agrees with vitest's toEqual", () => {
  const holey: unknown[] = [];
  holey[1] = 1;
  // The Error rule's inputs (vitest 3's `isErrorEqual`): name, cause, AggregateError, own keys, cycles.
  const err = (message: string, extra: Record<PropertyKey, unknown> = {}, cause?: unknown): Error =>
    Object.assign(cause === undefined ? new Error(message) : new Error(message, { cause }), extra);
  const renamed = Object.assign(new Error("a"), { name: "Renamed" });
  const tag = Symbol("tag");
  const hidden = Symbol("hidden");
  const withHidden = (v: number): Error =>
    Object.defineProperty(new Error("a"), hidden, { value: v, enumerable: false });
  const selfCaused = (): Error => {
    const e = new Error("a");
    e.cause = e;
    return e;
  };
  const cyclic = (): Record<string, unknown> => {
    const o: Record<string, unknown> = { a: 1 };
    o.self = o;
    return o;
  };
  const cases: [string, unknown, unknown][] = [
    ["same primitives", 1, 1],
    ["NaN", Number.NaN, Number.NaN],
    ["+0 and -0", 0, -0],
    ["an undefined key is absent", { a: 1, b: undefined }, { a: 1 }],
    ["array order", [1, 2], [2, 1]],
    ["array lengths", [1], [1, undefined]],
    ["a hole against a value", holey, [2, 1]],
    ["a hole against undefined", holey, [undefined, 1]],
    ["nested", { a: [{ b: "x" }] }, { a: [{ b: "x" }] }],
    ["nested differs", { a: [{ b: "x" }] }, { a: [{ b: "y" }] }],
    ["sets by content", new Set([1, 2]), new Set([2, 1])],
    ["sets differ", new Set([1, 2]), new Set([1, 3])],
    ["maps", new Map([["k", 1]]), new Map([["k", 1]])],
    ["maps differ", new Map([["k", 1]]), new Map([["k", 2]])],
    ["errors with different messages", new Error("a"), new Error("b")],
    ["errors with one message", new Error("a"), new Error("a")],
    ["error classes with one message", new TypeError("a"), new Error("a")],
    ["errors with one message and different names", renamed, new Error("a")],
    ["errors with one cause", err("a", {}, "c"), err("a", {}, "c")],
    ["errors with different causes", err("a", {}, "c"), err("a", {}, "d")],
    ["a wanted cause the error lacks", new Error("a"), err("a", {}, "c")],
    ["a cause the wanted error lacks", err("a", {}, "c"), new Error("a")],
    ["a nested error cause that differs", err("a", {}, new Error("x")), err("a", {}, new Error("y"))],
    ["aggregate errors alike", new AggregateError([new Error("x")], "a"), new AggregateError([new Error("x")], "a")],
    ["aggregate errors differ", new AggregateError([new Error("x")], "a"), new AggregateError([new Error("y")], "a")],
    ["errors with one own key", err("a", { code: 1 }), err("a", { code: 1 })],
    ["errors with different own keys", err("a", { code: 1 }), err("a", { code: 2 })],
    ["errors with an own key against none", err("a", { code: 1 }), new Error("a")],
    ["errors with one symbol key", err("a", { [tag]: 1 }), err("a", { [tag]: 1 })],
    ["errors with different symbol keys", err("a", { [tag]: 1 }), err("a", { [tag]: 2 })],
    ["errors with a symbol key against none", err("a", { [tag]: 1 }), new Error("a")],
    ["errors with different non-enumerable symbol keys", withHidden(1), withHidden(2)],
    ["errors each their own cause", selfCaused(), selfCaused()],
    ["an error its own cause against one caused by its like", selfCaused(), err("a", {}, new Error("a"))],
    ["objects with one symbol key", { [tag]: 1 }, { [tag]: 1 }],
    ["objects with different symbol keys", { [tag]: 1 }, { [tag]: 2 }],
    ["an object with a symbol key against none", { [tag]: 1 }, {}],
    ["objects each with a symbol key holding undefined", { [tag]: undefined }, { [tag]: undefined }],
    ["a symbol key holding undefined against none", { [tag]: undefined }, {}],
    ["a string key holding undefined beside a symbol key", { a: undefined, [tag]: 1 }, { [tag]: 1 }],
    ["an error against a plain object", new Error("a"), {}],
    ["a plain object against an error", { message: "a", name: "Error" }, new Error("a")],
    ["objects that each hold themselves", cyclic(), cyclic()],
    ["an object holding itself against one holding its like", cyclic(), { a: 1, self: { a: 1, self: {} } }],
    ["string vs number", "1", 1],
    ["null vs undefined", null, undefined],
    ["array vs object", [], {}],
    ["table rows", [["frames", HEX_A]], [["frames", HEX_A]]],
    ["table row moved", [["frames", HEX_A]], [["frames", HEX_B]]],
  ];
  it.each(cases)("%s", (_name, a, b) => {
    let vitest = true;
    try {
      expect(a).toEqual(b);
    } catch {
      vitest = false;
    }
    expect(shim.equals(a, b)).toBe(vitest);
  });

  const contains: [string, () => unknown, unknown][] = [
    ["a string", () => "hello", "ell"],
    ["an array", () => [1, 2], 2],
    ["an array, absent", () => [1, 2], 3],
    ["a set", () => new Set(["k"]), "k"],
    ["a map's keys iterator", () => new Map([["k", 1]]).keys(), "k"],
    ["a map's keys iterator, absent", () => new Map([["k", 1]]).keys(), "z"],
  ];
  it.each(contains)("toContain and not.toContain on %s", (_name, got, item) => {
    const vitest = (neg: boolean) => {
      try {
        if (neg) expect(got()).not.toContain(item);
        else expect(got()).toContain(item);
        return true;
      } catch {
        return false;
      }
    };
    const stand = (neg: boolean) => {
      try {
        if (neg) shim.expect(got()).not.toContain(item);
        else shim.expect(got()).toContain(item);
        return true;
      } catch {
        return false;
      }
    };
    expect([stand(false), stand(true)]).toEqual([vitest(false), vitest(true)]);
  });

  it("asymmetric matchers match as vitest's do", () => {
    const got = { code: "W_X", list: [1, 2, 3], text: "hello world" };
    const want = {
      code: shim.expect.any(String),
      list: shim.expect.arrayContaining([3, 1]),
      text: shim.expect.stringMatching(/world$/),
    };
    expect(shim.equals(got, want)).toBe(true);
    expect(shim.equals({ ...got, code: 7 }, want)).toBe(false);
    expect(shim.equals({ a: 1, b: 2 }, shim.expect.objectContaining({ a: 1 }))).toBe(true);
  });
});

describe("digest:preview stand-in: a moved pin is recorded, every other failure throws", () => {
  const run = async (fn: () => void, pins: string[] = [HEX_A]) => {
    shim.takeTests();
    shim.setPins(new Set(pins));
    shim.it("t", fn);
    const [t] = shim.takeTests();
    return shim.runTest(t!);
  };

  it("a moved toBe is a row and the test carries on to the next pin", async () => {
    let reached = false;
    const out = await run(() => {
      shim.expect(HEX_B).toBe(HEX_A);
      reached = true;
      shim.expect(HEX_C).toBe(HEX_C);
    });
    expect(out).toEqual({ moved: [{ where: "", pinned: HEX_A, now: HEX_B }] });
    expect(reached).toBe(true);
  });

  it("a moved row in a pinned table is named by its first column, a labelled one by its label", async () => {
    const table = await run(() => {
      shim
        .expect([
          ["frames", HEX_B],
          ["ring", HEX_C],
        ])
        .toEqual([
          ["frames", HEX_A],
          ["ring", HEX_C],
        ]);
    });
    expect(table.moved).toEqual([{ where: "[frames][1]", pinned: HEX_A, now: HEX_B }]);
    const labelled = await run(() => shim.expect(HEX_B, "wc").toBe(HEX_A));
    expect(labelled.moved).toEqual([{ where: "(wc)", pinned: HEX_A, now: HEX_B }]);
  });

  it("a row moved before a later failure in the same test is kept, with the failure", async () => {
    const out = await run(() => {
      shim.expect(HEX_B).toBe(HEX_A);
      shim.expect("x").toBe("y");
    });
    expect(out.moved).toEqual([{ where: "", pinned: HEX_A, now: HEX_B }]);
    expect(String(out.error)).toMatch(/expected "x" to be "y"/);
  });

  it("two measured digests that differ fail as a law, never as a moved pin", async () => {
    const out = await run(() => shim.expect(HEX_B).toBe(HEX_C));
    expect(out.moved).toEqual([]);
    expect(String(out.error)).toMatch(/law failed: two measured digests differ/);
  });

  it("a non-digest failure throws, and so does a pin measured as something other than a string", async () => {
    expect(String((await run(() => shim.expect(undefined).toBe(HEX_A))).error)).toMatch(/to be/);
    const mixed = await run(() => shim.expect([["frames", HEX_B], 1]).toEqual([["frames", HEX_A], 2]));
    expect(mixed.error).toBeDefined();
    expect(mixed.moved).toEqual([]);
  });

  it("a negated matcher never records a row", async () => {
    const out = await run(() => shim.expect(HEX_A).not.toBe(HEX_A));
    expect(out.moved).toEqual([]);
    expect(String(out.error)).toMatch(/not to be/);
  });

  it("a body that steers a replaced module says so; a hook that resets it, or an untouched one, does not", async () => {
    const steer = shim.vi.hoisted(() => ({ on: false }));
    expect((await run(() => shim.expect(HEX_A).toBe(HEX_A))).needsModule).toBeUndefined();
    const steered = await run(() => {
      steer.on = true;
      shim.expect(HEX_B).toBe(HEX_A);
    });
    expect(steered.needsModule).toBe(true);
    expect((await run(() => void shim.vi.mocked(steer))).needsModule).toBe(true);
    shim.takeTests();
    shim.describe("d", () => {
      shim.afterEach(() => {
        steer.on = false;
      });
      shim.it("t", () => {});
    });
    const [t] = shim.takeTests();
    expect((await shim.runTest(t!)).needsModule).toBeUndefined();
  });

  it("spies on an object and puts it back; a module's exports cannot be spied on", async () => {
    const o = { f: (n: number) => n + 1 };
    const real = o.f;
    const spy = shim.vi.spyOn(o as unknown as Record<string, unknown>, "f").mockImplementation(() => 9);
    expect(o.f(1)).toBe(9);
    expect(spy.mock.calls).toEqual([[1]]);
    spy.mockRestore();
    expect(o.f).toBe(real);
    const out = await run(() => void shim.vi.spyOn(shim as unknown as Record<string, unknown>, "suite"));
    expect(String(out.error)).toMatch(/cannot replace/);
    expect(out.needsModule).toBe(true);
  });

  it("names an .each case as vitest does, and nests describe titles with ' > '", () => {
    shim.takeTests();
    shim.describe("law", () => {
      shim.it.each([[HEX_A, "studio.arch"]])("%s %s", () => {});
      shim.it.each([{ name: "frames" }])("$name row", () => {});
    });
    expect(shim.takeTests().map((t) => t.name)).toEqual([`law > ${HEX_A} studio.arch`, "law > frames row"]);
  });
});

describe("digest:preview end to end on a synthetic tree", () => {
  const dir = mkdtempSync(join(tmpdir(), "digest-preview-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const zero = "0".repeat(64);
  const okHex = sha256("ok");
  mkdirSync(join(dir, "test"));
  // An ES-module package, as the repository is: without it tsx compiles the files as CommonJS, whose
  // `require("vitest")` never meets the preview's resolve hook.
  writeFileSync(join(dir, "package.json"), '{ "type": "module" }\n');
  // The synthetic files hash with node:crypto under a computed algorithm name: they are fixtures, not tests
  // of this repository, so `test/helpers/digest.ts` is not theirs to import.
  const head =
    'import { createHash } from "node:crypto";\nimport { describe, expect, it } from "vitest";\n' +
    'const ALG = "sha" + "256";\nconst sha = (s: string) => createHash(ALG).update(s).digest("hex");\n';
  writeFileSync(
    join(dir, "test", "law.test.ts"),
    `${head}const PIN = "${zero}";\nconst OK = "${okHex}";\ndescribe("law", () => {\n` +
      `  it("moved", () => { expect(sha("x")).toBe(PIN); });\n` +
      `  it("unchanged", () => { expect(sha("ok")).toBe(OK); });\n` +
      `  it.skip("skipped", () => { expect(sha("z")).toBe(PIN); });\n` +
      `  it("lost", () => { expect(sha("y")).toBe(PIN); expect("a").toBe("b"); });\n` +
      `  it("relation", () => { expect(sha("p")).toBe(sha("q")); });\n});\n`,
  );
  writeFileSync(
    join(dir, "test", "empty.test.ts"),
    `${head}void sha;\nconst PIN = "${zero}";\nvoid PIN;\ndescribe("none", () => {});\n`,
  );
  writeFileSync(
    join(dir, "test", "async.test.ts"),
    `${head}const PIN = "${zero}";\ndescribe("later", async () => {\n  await Promise.resolve();\n  it("never collected", () => { expect(sha("x")).toBe(PIN); });\n});\n`,
  );
  writeFileSync(
    join(dir, "test", "clean.test.ts"),
    `${head}const OK = "${okHex}";\ndescribe("c", () => { it("ok", () => { expect(sha("ok")).toBe(OK); }); });\n`,
  );

  // By its path: a `--jobs` worker starts in the synthetic tree, which has no `node_modules`.
  const tsx = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;
  /** The runner on the synthetic tree, as a process: its exit code and the JSON report, when there is one. */
  const preview = (...args: string[]) => {
    const r = spawnSync(
      process.execPath,
      ["--import", tsx, join(ROOT, "scripts", "digest-preview.ts"), "--root", dir, "--json", ...args],
      { cwd: ROOT, encoding: "utf8" },
    );
    const last = r.stdout.trim().split("\n").at(-1) ?? "";
    return { status: r.status, report: last.startsWith("{") ? JSON.parse(last) : undefined, stderr: r.stderr };
  };

  it("lists the moved rows, keeps one before a later failure, says a law failed, counts the skip; exit 1", () => {
    const { status, report } = preview("--only", "law");
    expect(status).toBe(1);
    expect(report.files).toBe(1);
    expect(report.tests).toBe(4);
    expect(report.skipped).toBe(1);
    expect(report.moved.map((m: { test: string; pinned: string }) => [m.test, m.pinned])).toEqual([
      ["law > moved", zero],
      ["law > lost", zero],
    ]);
    expect(report.moved[0].now).toBe(sha256("x"));
    for (const row of report.moved) expect(row.difference.unavailable).toContain("no merge base with origin/main");
    // One literal, measured as two values: a line each, both naming where it stands.
    const at = [{ line: "test/law.test.ts:5", row: "PIN" }];
    expect(report.lines.map((l: { now: string; at: unknown; rows: number }) => [l.now, l.at, l.rows])).toEqual([
      [sha256("x"), at, 1],
      [sha256("y"), at, 1],
    ]);
    expect(report.failed.map((f: { test: string }) => f.test)).toEqual(["law > lost", "law > relation"]);
    expect(report.failed[1].message).toMatch(/law failed/);
  }, 60_000);

  it("runs a 3D package test: the core by its alias, a moved row reported, a steered mock left to CI", () => {
    const pkg = join(dir, "packages", "archlang-3d", "test");
    mkdirSync(pkg, { recursive: true });
    mkdirSync(join(dir, "src"));
    writeFileSync(join(dir, "src", "index.ts"), `export const word: string = "x";\n`);
    writeFileSync(
      join(dir, "vitest.config.ts"),
      `      "@chanmeng666/archlang": resolve(__dirname, "src/index.ts"),\n`,
    );
    writeFileSync(
      join(pkg, "solid.test.ts"),
      `import { createHash } from "node:crypto";\nimport { word } from "@chanmeng666/archlang";\n` +
        `import { describe, expect, it, vi } from "vitest";\n` +
        `const sha = (s: string) => createHash("sha" + "256").update(s).digest("hex");\nconst PIN = "${zero}";\n` +
        `const steer = vi.hoisted(() => ({ on: false }));\nvi.mock("../src/x.js", () => ({}));\n` +
        `describe("solid", { timeout: 9 }, () => {\n  it("moved", () => { expect(sha(word)).toBe(PIN); });\n` +
        `  it("steered", () => { steer.on = true; expect(sha("y")).toBe(PIN); });\n});\n`,
    );
    const { status, report } = preview("--only", "solid");
    expect(status).toBe(1);
    expect(report.moved.map((m: { test: string; now: string }) => [m.test, m.now])).toEqual([
      ["solid > moved", sha256("x")],
    ]);
    expect(report.failed).toEqual([]);
    expect(report.notRun).toEqual([{ file: "packages/archlang-3d/test/solid.test.ts", test: "solid > steered" }]);
  }, 60_000);

  it("a clean tree is exit 0", () => {
    const { status, report } = preview("--only", "clean");
    expect(status).toBe(0);
    expect(report.moved).toEqual([]);
    expect(report.tests).toBe(1);
  }, 60_000);

  it("prints each file's line as it finishes, beside the JSON; a worker that dies names the files it lost", () => {
    const two = preview("--only", "law", "--only", "clean", "--jobs", "2");
    expect(two.status).toBe(1);
    expect(two.report.files).toBe(2);
    const lines = two.stderr.split("\n").filter((l) => l.startsWith("["));
    expect(lines.map((l) => l.slice(0, 5))).toEqual(["[1/2]", "[2/2]"]);
    expect(lines.map((l) => l.slice(6, 11)).sort()).toEqual(["MOVED", "ok   "]);
    // One worker, `clean` first: its line is out before the second file kills the worker.
    const table = join(dir, "test", ".durations.json");
    const quits = join(dir, "test", "quits.test.ts");
    writeFileSync(table, JSON.stringify({ "test/law.test.ts": 9, "test/clean.test.ts": 2, "test/quits.test.ts": 1 }));
    writeFileSync(
      quits,
      `${head}void sha;\nvoid it;\nvoid expect;\nvoid describe;\nvoid "${zero}";\nprocess.exit(3);\n`,
    );
    try {
      const died = preview("--only", "law", "--only", "clean", "--only", "quits", "--jobs", "2");
      expect(died.status).not.toBe(0);
      expect(died.stderr).toMatch(/^\[\d\/3\] ok {4}test\/clean\.test\.ts/m);
      expect(died.stderr).toContain("exited 3 without a result for test/quits.test.ts");
    } finally {
      rmSync(table);
      rmSync(quits);
    }
  }, 60_000);

  it("zero work is exit 2: no file matches, a file registers no test, an async describe body", () => {
    const none = preview("--only", "no-such-file");
    expect(none.status).toBe(2);
    expect(none.stderr).toMatch(/no digest test file matches/);
    const { status, report } = preview("--only", "empty", "--only", "async");
    expect(status).toBe(2);
    expect(report.unloadable.map((u: { file: string; message: string }) => [u.file, u.message.split(":")[0]])).toEqual([
      ["test/async.test.ts", "an async describe body the stand-in cannot await"],
      ["test/empty.test.ts", "registered no test"],
    ]);
  }, 60_000);
});

describe("digest:preview leaves out only what a change cannot move (RM9.573)", () => {
  it("a comment, a type or a blank line is text; a value, a string, an import or a pin in a comment is not", () => {
    const base = `import { a } from "./a.js";\nexport const f = (n: number) => \`x \${n}\` + a; // one\n`;
    const text = (after: string) => behaves("src/x.ts", base, after);
    expect(text(base.replace("// one", "/* two\n lines */"))).toBeUndefined();
    expect(text(base.replace("n: number", "n: 1 | 2"))).toBeUndefined();
    expect(text(base.replaceAll("\n", "\r\n"))).toBeUndefined();
    expect(text(base.replace("`x ", "`y "))).toBe("its code changed");
    expect(text(`import "./b.js";\n${base}`)).toBe("its code changed");
    // Kept as written: loading a module can do something even when no name of it is used.
    expect(text(`import { b } from "./b.js";\n${base}`)).toBe("its code changed");
    expect(text(base.replace("// one", `// ${HEX_A}`))).toBe("a 64-hex literal moved");
    expect(text(`${base}const = ;`)).toBe("it does not parse");
    // A comment look-alike inside a string or a pattern is code.
    expect(behaves("src/x.ts", `const s = "// one";`, `const s = "// two";`)).toBe("its code changed");
    expect(behaves("src/x.ts", `const r = /\\/\\/ one/;`, `const r = /\\/\\/ two/;`)).toBe("its code changed");
  });

  it("a new or deleted module, a plan, a table, a lockfile and a corpus folder's page prove nothing", () => {
    expect(behaves("src/x.ts", null, "")).toBe("a new module");
    expect(behaves("src/x.ts", "", null)).toBe("a deleted module");
    for (const f of ["examples/studio.arch", "test/tables/work-counts.json", "package-lock.json", "brand/x.svg"])
      expect(behaves(f, "a", "a"), f).toBe("not code or a page");
    expect(behaves("examples/README.md", "a", "b")).toBe("a page in a corpus folder");
    expect(behaves("docs/lighting.md", "a", "b")).toBeUndefined();
    expect(behaves("CHANGELOG.md", "a", "b")).toBeUndefined();
  });

  it("a test that can read source or page text is a reader, by the paths and patterns its modules name", () => {
    const reads = (code: string, file = "test/x.test.ts") => readsText(file, emitted(file, code) as string);
    for (const code of [
      `readFileSync("docs/lighting.md", "utf8");`,
      `walk(join(ROOT, "src"));`,
      `const keep = /\\.(arch|md|ts)$/;`,
      `const keep = (n) => n.endsWith(".ts");`,
      `readdirSync("packages/mcp/src");`,
      "readFileSync(`docs/${name}`);",
      `import { spawnSync } from "node:child_process"; spawnSync("x");`,
      `const ext = "md";`,
      // However an ending is spelled, and a module only the run names.
      `const keep = /\\.[cm]?[jt]s$/;`,
      `const keep = new RegExp("\\\\.[cm]?[jt]s$");`,
      `await import(url("src/x.ts"));`,
      "await import(`./${name}.js`);",
      `const at = "./x.js"; await import(at);`,
    ])
      expect(reads(code), code).toBe(true);
    for (const code of [
      `import { compile } from "../src/index.js"; compile("");`,
      `// docs/lighting.md\nreadFileSync("examples/studio.arch");`,
      `vi.mock("../src/mesh/slab.js", () => ({}));`,
      `throw new Error("see docs/testing.md and src/lint.ts");`,
      `readFileSync("packages/archlang-3d/test/fixtures/roofs/set-back.arch");`,
      `await import("vitest");`,
      `const PACKAGE = "@fontsource/noto"; await import(PACKAGE);`,
      `const plan = /\\.arch$/; const any = /\\w+/;`,
    ])
      expect(reads(code), code).toBe(false);
    expect(reads(`export const f = (m) => import(m);`, "src/a.ts"), "the core too").toBe(true);
    // The core only opens files in its CLI.
    expect(reads(`export const page = "docs/x.md";`, "src/a.ts")).toBe(false);
    expect(reads(`import { readFileSync } from "node:fs"; readFileSync("../spec.llm.md");`, "src/cli/a.ts")).toBe(true);
  });

  it("on this tree: the tests known to read source text are readers, and most digest tests are not", () => {
    const readers = textReaders(ROOT, selected);
    for (const f of [
      "test/clause-order-byte-identity.test.ts",
      "test/new-families-byte-identity.test.ts",
      "test/rm89-families-byte-identity.test.ts",
      "test/taste-invisible.test.ts",
      "packages/archlang-3d/test/replay.test.ts",
      "packages/archlang-3d/test/browser-safety.test.ts",
    ])
      expect(readers.has(f), f).toBe(true);
    expect(readers.size).toBeLessThan(selected.length / 2);
  }, 60_000);

  /** A repository of its own, with one commit of `files` on `main`. */
  const repo = (files: Record<string, string>) => {
    const dir = mkdtempSync(join(tmpdir(), "digest-proof-"));
    const put = (f: string, text: string) => {
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      writeFileSync(join(dir, f), text);
    };
    const git = (...a: string[]) =>
      execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...a], {
        cwd: dir,
        stdio: "pipe",
      });
    for (const [f, text] of Object.entries(files)) put(f, text);
    git("init", "-q", "-b", "main");
    git("add", "-A");
    git("commit", "-q", "-m", "base");
    return { dir, put, git, done: () => rmSync(dir, { recursive: true, force: true }) };
  };

  it("shows each output's first changed line, even for repeated names and one old hash, and explains a stale pin", () => {
    const old = "plan\nold sentence\nold tail";
    const pin = sha256(old);
    // The last payload is reachable only when the worker recognises its own side's stale pin.
    const law = (reports: string[], stale: string, last: string) =>
      'import { it, expect } from "vitest";\nimport { createHash } from "node:crypto";\n' +
      'const sha = (s: string) => createHash("sha" + "256").update(s).digest("hex");\n' +
      `const reports = ${JSON.stringify(reports)};\n` +
      `it("same", () => expect(reports.map(sha)).toEqual(["${pin}", "${pin}"]));\n` +
      `it("same", () => { expect(sha("unrelated")).toBe("${stale}");\n` +
      `  expect(sha("${last}")).toBe("${sha256("before")}"); });\n`;
    const file = "test/output.test.ts";
    const r = repo({ "package.json": '{"type":"module"}', [file]: law([old, old], HEX_B, "before") });
    try {
      r.put("node_modules/marker", "installed");
      r.put(file, law(["plan\nnew sentence\nnew tail", "plan\nold sentence\n大厅"], HEX_A, "after"));
      const tsx = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;
      const preview = (...flags: string[]) =>
        spawnSync(
          process.execPath,
          ["--import", tsx, join(ROOT, "scripts/digest-preview.ts"), "--root", r.dir, "--base", "main", ...flags],
          { cwd: ROOT, encoding: "utf8" },
        );
      const json = preview("--json", "--only", "output", "--jobs", "2");
      expect(json.status, json.stderr).toBe(1);
      expect(json.stderr).toContain("Replaying moved files");
      const report = JSON.parse(json.stdout);
      expect(report.tests).toBe(2);
      expect(report.failed).toEqual([]);
      expect(report.moved.map((m: { difference: unknown }) => m.difference)).toEqual([
        { line: 2, old: "old sentence\n", new: "new sentence\n" },
        { line: 3, old: "old tail", new: "大厅" },
        { unavailable: "old replay did not produce aaaaaaaaaaaa" },
        { line: 1, old: "before", new: "after" },
      ]);
      const plain = preview("--json", "--no-replay", "--only", "output", "--jobs", "2");
      expect(plain.status, plain.stderr).toBe(1);
      expect(plain.stderr).not.toContain("Replaying");
      expect(JSON.parse(plain.stdout).moved).toEqual(
        report.moved.map(({ difference, ...move }: { difference: unknown }) => move),
      );
      const text = preview("--all");
      expect(text.status, text.stderr).toBe(1);
      expect(text.stdout).toContain(
        'first difference at line 2\n      old "old sentence\\n"\n      new "new sentence\\n"',
      );
      expect(text.stdout).toContain('first difference at line 3\n      old "old tail"\n      new "大厅"');
      expect(text.stdout).toContain("first difference unavailable: old replay did not produce aaaaaaaaaaaa");
      expect(text.stdout).not.toContain("new tail");
      const positions = [
        "The lines that hold them",
        "4 moved rows,",
        "Replaying moved files",
        "first difference at line 2",
      ].map((message) => text.stdout.indexOf(message));
      expect(positions[0]).toBeGreaterThan(0);
      expect(positions[1]).toBeGreaterThan(positions[0]!);
      expect(positions[2]).toBeGreaterThan(positions[1]!);
      expect(positions[3]).toBeGreaterThan(positions[2]!);
      expect(readFileSync(join(r.dir, "node_modules/marker"), "utf8")).toBe("installed");
    } finally {
      r.done();
    }
  }, 60_000);

  it("reports a timed out file before continuing and names the side that stalled", async () => {
    const files = ["test/a.test.ts", "test/b.test.ts"];
    const r = repo({ "test/a.test.ts": "", "test/b.test.ts": "" });
    const events: string[] = [];
    try {
      const rows = files.map((file) => ({ file, pinned: HEX_A, now: HEX_B }));
      const result = await explainMoves(rows, r.dir, "main", {
        jobs: 1,
        timeoutMs: 25,
        async replay(root, file, _store, signal) {
          const side = root === r.dir ? "new" : "old";
          events.push(`${side} ${file}`);
          if (side === "old" && file === files[1]) return undefined;
          return new Promise<never>((_, reject) => {
            signal.addEventListener("abort", () => reject(new Error("worker stopped")), { once: true });
          });
        },
        onDifference(row) {
          events.push(`reported ${row.file}`);
        },
      });
      expect(events).toEqual([
        "old test/a.test.ts",
        "reported test/a.test.ts",
        "old test/b.test.ts",
        "new test/b.test.ts",
        "reported test/b.test.ts",
      ]);
      expect(result.map((row) => row.difference)).toEqual([
        { unavailable: "old replay timed out after 25 ms" },
        { unavailable: "new replay timed out after 25 ms" },
      ]);
    } finally {
      r.done();
    }
  }, 30_000);

  // Windows child.kill() terminates the process without delivering a catchable signal.
  for (const [signal, exit] of [
    ["SIGINT", 130],
    ["SIGTERM", 143],
  ] as const) {
    it.skipIf(process.platform === "win32")(
      `keeps the verdict and removes the linked replay tree on ${signal}`,
      async () => {
        const file = "test/slow.test.ts";
        const slow = `import { it } from "vitest";
        import { readFileSync } from "node:fs";
        it("slow", async () => {
          console.error("linked " + readFileSync("node_modules/marker", "utf8") + " " + process.cwd());
          await new Promise(resolve => setTimeout(resolve, 5000));
        });`;
        const r = repo({ "package.json": '{"type":"module"}', [file]: slow });
        try {
          r.put("node_modules/marker", "installed");
          r.put(file, `import { it, expect } from "vitest"; it("now", () => expect("b".repeat(64)).toBe("${HEX_A}"));`);
          const tsx = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;
          const child = spawn(
            process.execPath,
            ["--import", tsx, join(ROOT, "scripts/digest-preview.ts"), "--all", "--root", r.dir, "--base", "main"],
            { cwd: ROOT, timeout: 20_000, killSignal: "SIGKILL" },
          );
          let stdout = "";
          let stderr = "";
          let scratch: string | undefined;
          child.stdout.setEncoding("utf8").on("data", (part) => {
            stdout += part;
          });
          child.stderr.setEncoding("utf8").on("data", (part) => {
            stderr += part;
            const tree = /linked installed (.+)\n/.exec(stderr)?.[1];
            if (tree && !scratch) {
              scratch = dirname(tree);
              child.kill(signal);
            }
          });
          const code = await new Promise<number | null>((resolve, reject) => {
            child.on("error", reject);
            child.on("close", resolve);
          });
          expect(code, stderr).toBe(exit);
          expect(stdout).toContain("1 moved rows, 0 other failures");
          expect(scratch).toBeDefined();
          expect(existsSync(scratch!)).toBe(false);
          expect(readFileSync(join(r.dir, "node_modules/marker"), "utf8")).toBe("installed");
        } finally {
          r.done();
        }
      },
      30_000,
    );
  }

  it.each([
    ["a\n", "a\n\n", 2, null, "\n"],
    ["a\nb", "a\n", 2, "b", null],
    ["a", "a\n", 1, "a", "a\n"],
    ["a\r\n", "a\n", 1, "a\r\n", "a\n"],
  ] as const)("distinguishes EOF and line endings in %j and %j", (a, b, line, was, now) => {
    expect(firstDifference(Buffer.from(a), Buffer.from(b))).toEqual({ line, old: was, new: now });
  });

  it("aligns both excerpts when one copy of a repeated character was appended", () => {
    const diff = firstDifference(Buffer.alloc(500, 97), Buffer.alloc(501, 97));
    expect(diff).toEqual({ line: 1, old: "…" + "a".repeat(96), new: "…" + "a".repeat(97) });
  });

  it("keeps the differing bytes visible in a long UTF-8 line and in binary output", () => {
    const report = (word: string) =>
      Buffer.from(`${"ok\n".repeat(5000)}${"楼".repeat(60_000)}${word}${"层".repeat(500)}`);
    const shown = displayDifference(firstDifference(report("甲"), report("乙")));
    expect(shown).toContain("line 5001");
    expect(shown).toContain("楼甲层");
    expect(shown).toContain("楼乙层");
    expect(shown).not.toContain("�");
    expect(Buffer.byteLength(shown)).toBeLessThan(600);
    expect(firstDifference(Buffer.from([255]), Buffer.from([254]))).toEqual({ line: 1, old: "hex ff", new: "hex fe" });
  });

  it.each(["src/codec.d.mts", "src/codec.d.ts", "src/codec.d.cts"])(
    "a word in the comment of %s proves nothing, and nothing throws",
    (file) => {
      const r = repo({ [file]: "/** One. */\nexport declare const X: 1;\n" });
      try {
        r.put(file, "/** Two. */\nexport declare const X: 1;\n");
        expect(unmoved(r.dir, [], "main")).toEqual({ proven: false, why: `${file}: a declaration file` });
      } finally {
        r.done();
      }
    },
    30_000,
  );

  it("a nested checkout, which git lists as a folder, proves nothing", () => {
    const r = repo({ "src/a.ts": "export const a = 1;\n" });
    try {
      r.put("nested/x/a.txt", "a\n");
      execFileSync("git", ["init", "-q"], { cwd: join(r.dir, "nested", "x"), stdio: "pipe" });
      execFileSync(
        "git",
        [
          "-c",
          "user.name=t",
          "-c",
          "user.email=t@t",
          "-c",
          "commit.gpgsign=false",
          "commit",
          "-q",
          "--allow-empty",
          "-m",
          "x",
        ],
        { cwd: join(r.dir, "nested", "x"), stdio: "pipe" },
      );
      expect(unmoved(r.dir, [], "main")).toEqual({ proven: false, why: "nested/x/: not a file" });
    } finally {
      r.done();
    }
  }, 30_000);

  it("whatever throws while proving runs everything", () => {
    const r = repo({ "src/a.ts": "export const a = 1; // one\n" });
    try {
      r.put("src/a.ts", "export const a = 1; // two\n");
      expect(unmoved(r.dir, [], "main")).toMatchObject({ proven: true });
      const why = (unmoved(r.dir, ["test/gone.test.ts"], "main") as { why: string }).why;
      expect(why).toMatch(/^the proof failed \(.*gone\.test\.ts/);
    } finally {
      r.done();
    }
  }, 30_000);

  it("loads TypeScript only for a proof that needs it", () => {
    const r = repo({ "src/a.ts": "export const a = 1; // one\n", "plan.arch": "a\n" });
    try {
      const { resolve: find } = createRequire(import.meta.url);
      const probe = () =>
        execFileSync(
          process.execPath,
          [
            "--import",
            pathToFileURL(find("tsx")).href,
            "--input-type=module",
            "-e",
            `import { createRequire } from "node:module";\n` +
              `const { unmoved } = await import(${JSON.stringify(pathToFileURL(join(ROOT, "scripts/digest-preview/unmoved.ts")).href)});\n` +
              `const { proven } = unmoved(${JSON.stringify(r.dir)}, [], "main");\n` +
              `const { cache } = createRequire(${JSON.stringify(import.meta.url)});\n` +
              `console.log(proven, ${JSON.stringify(find("typescript"))} in cache);`,
          ],
          { cwd: ROOT, encoding: "utf8" },
        ).trim();
      r.put("src/a.ts", "export const a = 1; // two\n");
      expect(probe()).toBe("true true");
      r.put("plan.arch", "b\n");
      expect(probe()).toBe("false false");
    } finally {
      r.done();
    }
  }, 60_000);

  it("end to end: a comment leaves out all but the reader, a value runs all, --all and --only run what they say", () => {
    const dir = mkdtempSync(join(tmpdir(), "digest-unmoved-"));
    try {
      const git = (...a: string[]) =>
        execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...a], {
          cwd: dir,
          stdio: "pipe",
        });
      mkdirSync(join(dir, "test"));
      mkdirSync(join(dir, "src"));
      const src = (text: string) => writeFileSync(join(dir, "src", "word.ts"), text);
      src(`export const word = "ok"; // one\n`);
      writeFileSync(join(dir, "package.json"), '{ "type": "module" }\n');
      const law = (extra: string) =>
        `import { createHash } from "node:crypto";\nimport { expect, it } from "vitest";\n` +
        `import { word } from "../src/word.js";\n${extra}\n` +
        `it("w", () => { expect(createHash("sha" + "256").update(word).digest("hex")).toBe("${sha256("ok")}"); });\n`;
      writeFileSync(join(dir, "test", "plain.test.ts"), law(""));
      writeFileSync(join(dir, "test", "reader.test.ts"), law(`export const looks = "src/word.ts";`));
      git("init", "-q", "-b", "main");
      git("add", "-A");
      git("commit", "-q", "-m", "base");
      const tsx = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;
      const preview = (...args: string[]) => {
        const r = spawnSync(
          process.execPath,
          [
            "--import",
            tsx,
            join(ROOT, "scripts", "digest-preview.ts"),
            "--root",
            dir,
            "--json",
            "--base",
            "main",
            ...args,
          ],
          { cwd: ROOT, encoding: "utf8" },
        );
        return { status: r.status, report: JSON.parse(r.stdout.trim().split("\n").at(-1) ?? "") };
      };
      expect(unmoved(dir, ["test/plain.test.ts"], "main")).toMatchObject({ proven: false });
      const clean = preview();
      expect([clean.report.files, clean.report.ranAllBecause]).toEqual([2, "nothing changed against main"]);

      src(`export const word = "ok"; // another word\n`);
      const comment = preview();
      expect(comment.status).toBe(0);
      expect([comment.report.files, comment.report.leftOut, comment.report.changed]).toEqual([1, 1, ["src/word.ts"]]);
      expect(preview("--all").report.files).toBe(2);
      expect(preview("--only", "plain").report.files).toBe(1);

      src(`export const word = "moved"; // one\n`);
      const value = preview();
      expect(value.status).toBe(1);
      expect([value.report.files, value.report.moved.length]).toEqual([2, 2]);
      expect(value.report.ranAllBecause).toBe("src/word.ts: its code changed");
      for (const row of value.report.moved) expect(row.difference).toEqual({ line: 1, old: "ok", new: "moved" });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);
});
