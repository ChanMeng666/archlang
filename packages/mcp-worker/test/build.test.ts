/** Run the real two-pass build without requiring a root dist/ in the test matrix. */
import { execFileSync } from "node:child_process";
import { webcrypto } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";
import { importSource, withTmpDir } from "../../../test/helpers/tmp.js";

it("identifies the executable, viewer, resources and core independently of the MCP version", async () => {
  await withTmpDir(async (root) => {
    const pkg = join(root, "packages/mcp-worker");
    const put = (path: string, text: string) => {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, text);
    };
    put(join(root, "package.json"), '{"version":"1.2.3"}');
    put(join(pkg, "package.json"), '{"version":"0.1.2","type":"module"}');
    for (const file of ["index.js", "share.js", "cli/link.js"]) put(join(root, "dist", file), "export {}");
    put(join(root, "packages/mcp/src/server.ts"), 'spec: readResource("spec", "spec.md")');
    put(join(root, "spec.md"), "one");
    put(join(pkg, "src/viewer/viewer.html"), "<script>/*VIEWER_SCRIPT*/</script>");
    put(join(pkg, "src/viewer/viewer.ts"), "console.log(__VIEWER_VERSION__)");
    mkdirSync(join(pkg, "scripts"));
    for (const file of ["scripts/build.mjs", "scripts/resource-paths.mjs", "src/worker.ts"])
      copyFileSync(new URL(`../${file}`, import.meta.url), join(pkg, file));
    const esbuild = createRequire(import.meta.url).resolve("esbuild");
    mkdirSync(join(pkg, "node_modules"));
    symlinkSync(dirname(dirname(esbuild)), join(pkg, "node_modules/esbuild"), "junction");

    const app = (label: string) =>
      put(
        join(pkg, "src/app.ts"),
        `export const makeWorker = assets => ({
          async fetch(req, env, ctx) {
            return new Response(JSON.stringify({ ...assets, label: "${label}", env, ctx }),
              {status: 201, headers: {"cache-control":"no-store"}});
          }
        });`,
      );
    async function build() {
      execFileSync(process.execPath, ["scripts/build.mjs"], { cwd: pkg, timeout: 5000 });
      const code = readFileSync(join(pkg, "dist/worker.js"), "utf8");
      const { default: worker } = await importSource<{
        default: { fetch(req: Request, env: object, ctx: object): Promise<Response> };
      }>(code);
      const fetch = (path: string, method: string) =>
        worker.fetch(new Request(`https://worker.invalid${path}`, { method }), { a: 1 }, { b: 2 });
      const response = await fetch("/mcp?test=1", "POST");
      const id = response.headers.get("x-archlang-worker-build");
      expect(id).toMatch(/^[0-9a-f]{64}$/);
      const end = code.indexOf("\n");
      expect(code.slice(0, end)).toBe(`const __ARCHLANG_WORKER_BUILD_ID__="${id}";`);
      const module = new TextEncoder().encode(code.slice(end + 1));
      expect(id).toBe(Buffer.from(await webcrypto.subtle.digest("SHA-256", module)).toString("hex"));
      expect(response.status).toBe(201);
      expect(response.headers.get("cache-control")).toBe("no-store");
      const render = readFileSync(join(pkg, "dist/render-version.txt"), "utf8");
      expect(render).toMatch(/^1\.2\.3-[0-9a-f]{8}$/);
      expect(await response.json()).toMatchObject({
        version: "0.1.2",
        renderVersion: render,
        env: { a: 1 },
        ctx: { b: 2 },
      });
      expect((await fetch("/check", "POST")).headers.has("x-archlang-worker-build")).toBe(false);
      expect((await fetch("/mcp", "OPTIONS")).headers.has("x-archlang-worker-build")).toBe(false);
      return { id, render };
    }
    app("first");
    const original = await build();
    expect(await build()).toEqual(original);
    app("second");
    const changed = await build();
    put(join(pkg, "src/viewer/viewer.ts"), 'console.log("viewer")');
    const viewer = await build();
    put(join(root, "spec.md"), "第二版");
    const resource = await build();
    put(join(root, "dist/index.js"), "export const change = 1");
    const core = await build();
    expect(new Set([original.id, changed.id, viewer.id, resource.id, core.id]).size).toBe(5);
    for (const variant of [changed, viewer, resource]) expect(variant.render).toBe(original.render);
    expect(core.render).not.toBe(original.render);
  });
}, 10_000);
