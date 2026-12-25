/** scripts/size-estimate.mjs: the quick estimate of one playground entry's size, and that it never reads as the verdict. */

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { CORE_ALIASES, DEFAULT_ENTRY, estimate, report } from "../scripts/size-estimate.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

/** Incompressible text, the same on every run. */
const noise = (seed: number, n: number) => {
  let x = seed;
  return Array.from({ length: n }, () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return (Math.floor(x / 65536) % 36).toString(36);
  }).join("");
};
const tree = (files: Record<string, string>) => {
  const dir = mkdtempSync(join(tmpdir(), "size-estimate-test-"));
  dirs.push(dir);
  for (const [f, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    writeFileSync(join(dir, f), text);
  }
  return dir;
};
const size = (files: Record<string, string>): Promise<number> => estimate(tree(files), "a.ts");

describe("scripts/size-estimate.mjs", () => {
  const base = { "a.ts": 'import { t } from "./b.js";\nconsole.log(t);\n', "b.ts": 'export const t = "x";\n' };

  it("counts what the entry imports statically, the core from its source, and no lazy chunk or style", async () => {
    const small = await size(base);
    const text = noise(1, 2000);
    expect(await size({ ...base, "b.ts": `export const t = "${text}";\n` })).toBeGreaterThan(small + 1000);
    const core = {
      "a.ts": 'import { t } from "archlang";\nconsole.log(t);\n',
      "src/index.ts": `export const t = "${text}";\n`,
    };
    expect(await size(core)).toBeGreaterThan(small + 1000);
    const lazy = {
      ...base,
      "a.ts": `${base["a.ts"]}import "./s.css";\nvoid import("./lazy.js");\n`,
      "lazy.ts": `export const l = "${text}";\n`,
      "s.css": `.${text} { color: red; }\n`,
    };
    expect(await size(lazy)).toBeLessThan(small + 200);
  });

  it("a small change shows as a small difference", async () => {
    const at = (n: number) => size({ ...base, "b.ts": `export const t = "${noise(2, 5000)}${noise(3, n)}";\n` });
    const delta = (await at(200)) - (await at(0));
    expect(delta).toBeGreaterThan(80);
    expect(delta).toBeLessThan(320);
  });

  it("aliases what vite.config.js aliases to the built core", () => {
    const vite = readFileSync(join(ROOT, "playground/vite.config.js"), "utf8");
    const names = [...vite.matchAll(/^\s*"?((?:@chanmeng666\/)?archlang[\w/-]*)"?:\s/gm)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(5);
    for (const n of names) {
      expect(Object.keys(CORE_ALIASES)).toContain(n);
      expect(readFileSync(join(ROOT, CORE_ALIASES[n as string]), "utf8").length).toBeGreaterThan(0);
    }
    expect(readFileSync(join(ROOT, DEFAULT_ENTRY), "utf8").length).toBeGreaterThan(0);
  });

  it("bundles its real default entry", async () => {
    const now: number = await estimate(ROOT, DEFAULT_ENTRY);
    // The compiler alone is far past the floor; the site's budget for the whole first use is about 443 kB.
    expect(now).toBeGreaterThan(200_000);
    expect(now).toBeLessThan(1_000_000);
  }, 30_000);

  it("says it is an estimate and who judges", () => {
    const text: string = report({ entry: "e.ts", now: 1234, base: 1200, ref: "main" }).join("\n");
    expect(text).toContain("+34 B against main");
    expect(text).toMatch(/estimate[\s\S]*CI judges the budgets/);
    expect(report({ entry: "e.ts", now: 1, base: null, ref: "main" }).join("\n")).toContain("nothing to compare with");
  });
});
