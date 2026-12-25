import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { chunkWalk } from "../scripts/chunk-walk.mjs";

/** An in-memory build: relative path → text. */
const build = (files: Record<string, string>) =>
  chunkWalk(
    (rel) => Buffer.from(files[rel]!, "utf8"),
    (rel) => rel in files,
  );

const EMBED = `<!doctype html><script type="module" crossorigin src="./assets/embed-a1.js"></script>
<link rel="modulepreload" crossorigin href="./assets/one-room-b2.js">`;

describe("chunkWalk (the startup-chunks gate's walk and `npm run size:embed`)", () => {
  it("follows every static import and re-export spelling, never a dynamic import()", () => {
    const w = build({
      "embed.html": EMBED,
      "assets/embed-a1.js": `import{a as b}from"./compiler-c3.js";import"./side.js?x=1";export*from"./re.js";const l=()=>import("./lazy-d4.js");`,
      "assets/one-room-b2.js": `import*as m from "./compiler-c3.js";`,
      "assets/compiler-c3.js": `import r,{x}from"./rolldown-runtime-e5.js";`,
      "assets/rolldown-runtime-e5.js": "export const x=1;",
      "assets/side.js": "",
      "assets/re.js": "export{y}from'../assets/deep.js';",
      "assets/deep.js": "",
      "assets/lazy-d4.js": `import"./jspdf.js";`,
      "assets/jspdf.js": "",
    });
    expect(w.embedPath()).toEqual([
      "assets/compiler-c3.js",
      "assets/deep.js",
      "assets/embed-a1.js",
      "assets/one-room-b2.js",
      "assets/re.js",
      "assets/rolldown-runtime-e5.js",
      "assets/side.js",
    ]);
    expect(w.pageRoots("embed.html")).toEqual({
      scripts: ["assets/embed-a1.js"],
      preloads: ["assets/one-room-b2.js"],
    });
  });

  it("sums each file's gzip size at zlib's defaults", () => {
    const files = {
      "embed.html": EMBED,
      "assets/embed-a1.js": `import"./compiler-c3.js";${"a".repeat(500)}`,
      "assets/one-room-b2.js": "b".repeat(300),
      "assets/compiler-c3.js": "c".repeat(900),
    };
    const w = build(files);
    const path = w.embedPath();
    const expected = path.reduce((a, f) => a + gzipSync(Buffer.from(files[f as keyof typeof files], "utf8")).length, 0);
    expect(w.size(path)).toBe(expected);
    expect(path.map((f) => w.gz(f)).reduce((a, b) => a + b, 0)).toBe(expected);
  });

  it("walks index.html's compiler path and first use's path from the entry's dynamic imports (card EB.2)", () => {
    const files = {
      "index.html": `<!doctype html><script type="module" crossorigin src="./assets/index-i1.js"></script>
<link rel="modulepreload" crossorigin href="./assets/panels-p1.js">`,
      "assets/index-i1.js": `import"./panels-p1.js";const c=()=>import("./compiler-c1.js"),s=()=>import("./describe-s1.js"),a=()=>import("./actions-a1.js"),e=()=>import("./edit-mode-e1.js");`,
      "assets/panels-p1.js": "",
      "assets/compiler-c1.js": `import"./rolldown-runtime-r1.js";`,
      // describe() loads after the first drawing, so neither index.html path counts it.
      "assets/describe-s1.js": `import"./compiler-c1.js";`,
      "assets/rolldown-runtime-r1.js": "",
      "assets/actions-a1.js": `import"./chunk-L-l1.js";`,
      "assets/chunk-L-l1.js": `import"./compiler-c1.js";`,
      "assets/edit-mode-e1.js": `import"./chunk-E-e1.js";`,
      "assets/chunk-E-e1.js": "",
    };
    const p = build(files).indexPaths();
    expect(p.compiler).toBe("assets/compiler-c1.js");
    expect(p.describe).toBe("assets/describe-s1.js");
    expect(p.actions).toBe("assets/actions-a1.js");
    expect(p.startup).toEqual(["assets/index-i1.js", "assets/panels-p1.js"]);
    expect(p.compilerPath).toEqual([
      "assets/compiler-c1.js",
      "assets/index-i1.js",
      "assets/panels-p1.js",
      "assets/rolldown-runtime-r1.js",
    ]);
    // The actions' walk joins it; edit mode's lazy chunks, which no first use loads, do not.
    expect(p.firstUsePath).toEqual([
      "assets/actions-a1.js",
      "assets/chunk-L-l1.js",
      "assets/compiler-c1.js",
      "assets/index-i1.js",
      "assets/panels-p1.js",
      "assets/rolldown-runtime-r1.js",
    ]);
    // An entry that imports no compiler chunk, or two, is refused, not walked with none or a guess.
    const none = { ...files, "assets/index-i1.js": `import"./panels-p1.js";const a=()=>import("./actions-a1.js");` };
    expect(() => build(none).indexPaths()).toThrow(/imports 0 compiler chunks dynamically, not one/);
    // Nor is one that imports no describe chunk: a renamed chunk must not drop out of the budgets.
    const noDescribe = {
      ...files,
      "assets/index-i1.js": `const c=()=>import("./compiler-c1.js"),a=()=>import("./actions-a1.js");`,
    };
    expect(() => build(noDescribe).indexPaths()).toThrow(/imports 0 describe chunks dynamically, not one/);
    // One the first drawing would wait for (a static import on the way to it) is refused.
    for (const waits of ["assets/compiler-c1.js", "assets/actions-a1.js"])
      expect(() => build({ ...files, [waits]: `import"./describe-s1.js";` }).indexPaths()).toThrow(
        /describe-s1\.js is imported statically, so the first drawing waits/,
      );
    const two = {
      ...files,
      "assets/compiler-c2.js": "",
      "assets/index-i1.js": `const c=()=>import("./compiler-c1.js"),d=()=>import("./compiler-c2.js"),a=()=>import("./actions-a1.js");`,
    };
    expect(() => build(two).indexPaths()).toThrow(/imports 2 compiler chunks dynamically, not one/);
  });

  it("throws on an import that names no built file, and on a page with no module script", () => {
    const w = build({
      "embed.html": EMBED,
      "assets/embed-a1.js": `import"./gone.js";`,
      "assets/one-room-b2.js": "",
      "index.html": "<!doctype html><p>no script</p>",
    });
    expect(() => w.embedPath()).toThrow(/assets\/embed-a1\.js imports "\.\/gone\.js", which is no built file/);
    expect(() => w.pageRoots("index.html")).toThrow(/index\.html loads no module script/);
  });
});

describe("the startup-chunks baseline", () => {
  it("lets the compiler path grow to less than its budget, so the growth gate can trip first (card RM0.7b)", () => {
    const b = JSON.parse(readFileSync(new URL("../e2e/startup-chunks.baseline.json", import.meta.url), "utf8")) as {
      compilerPathBudget: number;
      growthBudget: number;
      gzip: Record<string, number>;
      compilerGzip: Record<string, number>;
    };
    const base = [...Object.values(b.gzip), ...Object.values(b.compilerGzip)].reduce((x, y) => x + y, 0);
    expect(base + b.growthBudget).toBeLessThan(b.compilerPathBudget);
  });
});
