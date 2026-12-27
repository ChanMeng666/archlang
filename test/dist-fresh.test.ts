/** scripts/dist-fresh.mjs: a `dist/` built from another `src/` is named before a typecheck reads it. */

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getHooks } from "vitest/suite";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { distNote, distState, noteReading, stamp } from "../scripts/dist-fresh.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const root = mkdtempSync(join(tmpdir(), "dist-fresh-"));
afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

/** Write a file with a modification time of `at` seconds. */
const put = (f: string, text: string, at: number) => {
  writeFileSync(join(root, f), text);
  utimesSync(join(root, f), at, at);
};

describe("scripts/dist-fresh.mjs", { timeout: 30_000 }, () => {
  beforeEach(() => {
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    mkdirSync(join(root, "src", "deep"), { recursive: true });
    mkdirSync(join(root, "dist"));
    execFileSync("git", ["init", "-q"], { cwd: root });
    put("src/deep/a.ts", "a", 100);
    put("dist/index.d.ts", "d", 200);
  }, 30_000);

  it("the hook that starts git has its own Windows timeout", ({ task }) => {
    // Vitest 3 stores the hook's limit on its wrapper for any returned cleanup. Suite limits cover tests only.
    const { beforeEach } = getHooks(task.suite ?? task.file);
    expect(beforeEach.map((hook) => Reflect.get(hook, Symbol.for("VITEST_CLEANUP_TIMEOUT")))).toEqual([30_000]);
  });

  it("without a record, a source newer than the build is behind", () => {
    expect(distState(root)).toBe("fresh");
    put("src/deep/a.ts", "a2", 300);
    expect(distState(root)).toBe("behind");
  });

  it("with a record, the text decides: a rewrite with the same text is fresh, another text is behind", () => {
    noteReading(root);
    stamp(root);
    put("src/deep/a.ts", "a", 300);
    expect(distState(root)).toBe("fresh");
    // An older time with another text: what a cached container's checkout can look like.
    put("src/deep/a.ts", "b", 50);
    expect(distState(root)).toBe("behind");
    put("src/deep/a.ts", "a", 300);
    put("src/b.ts", "new", 50);
    expect(distState(root)).toBe("behind");
  });

  it.each(["site-shared/deep/note.ts", "packages/markdown/src/render.ts"])(
    "checks the time and content of bundled input %s outside src",
    (file) => {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      put(file, "first", 300);
      expect(distState(root)).toBe("behind");
      noteReading(root);
      stamp(root);
      expect(distState(root)).toBe("fresh");
      put(file, "changed", 100);
      expect(distState(root)).toBe("behind");
      expect(distNote(distState(root))).toContain(file.startsWith("site-shared/") ? "site-shared/" : file);
    },
  );

  it("the root tsconfig counts for both the mtime fallback and the recorded build", () => {
    put("tsconfig.json", "{}", 300);
    expect(distState(root)).toBe("behind");
    noteReading(root);
    stamp(root);
    expect(distState(root)).toBe("fresh");
    put("tsconfig.json", '{"strict":true}', 100);
    expect(distState(root)).toBe("behind");
  });

  it("a source edited while the build runs is behind, and a build that noted nothing records nothing", () => {
    noteReading(root);
    put("src/deep/a.ts", "edited meanwhile", 150);
    stamp(root);
    expect(distState(root)).toBe("behind");
    stamp(root);
    expect(distState(root), "the note is used once").toBe("behind");
  });

  it("a record older than the build says nothing about it", () => {
    noteReading(root);
    stamp(root);
    const later = Date.now() / 1000 + 1000;
    put("dist/index.d.ts", "another build", later);
    put("src/deep/a.ts", "b", 100);
    expect(distState(root)).toBe("fresh");
  });

  it("no build is missing, and both notes say what to run", () => {
    rmSync(join(root, "dist"), { recursive: true });
    expect(distState(root)).toBe("missing");
    for (const s of ["missing", "behind"]) expect(distNote(s)).toContain("npm run build");
    expect(distNote("fresh")).toBeUndefined();
  });

  it("the build records itself; the 3D typecheck and cloud-setup.sh ask", () => {
    const scripts = (f: string) => JSON.parse(readFileSync(join(ROOT, f), "utf8")).scripts;
    expect(scripts("package.json").build).toBe(
      "node scripts/dist-fresh.mjs --reading && tsup && node scripts/dist-fresh.mjs --stamp",
    );
    expect(scripts("packages/archlang-3d/package.json").typecheck).toBe(
      "node ../../scripts/dist-fresh.mjs && tsc --noEmit",
    );
    expect(readFileSync(join(ROOT, "scripts/cloud-setup.sh"), "utf8")).toContain("scripts/dist-fresh.mjs");
  });
});
