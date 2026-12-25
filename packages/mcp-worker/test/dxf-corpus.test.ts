/**
 * The hosted `/dxf/` route against the CLI, over every example (card RM9.39): the file the route
 * serves for a plan is, byte for byte, the file `archlang compile -f dxf` writes for it with the same
 * core, each storey of a plan with several included, and a plan the route cannot compile is a 422
 * and not a file.
 *
 * The CLI runs in-process through its real entry (`runArch`), not through a second call of `toDxf`:
 * a route that serialised with other options, or picked another storey's scene, would still equal
 * its own expression.
 */
import { webcrypto } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, onTestFinished } from "vitest";
import { levelTarget } from "../../../src/cli/io.js";
import { encodePlanHash } from "../../../src/cli/share-codec.mjs";
import { compile } from "../../../src/index.js";
import { runArch } from "../../../test/helpers/cli.js";
import { corpusFiles } from "../../../test/helpers/corpus.js";
import { yieldToEventLoop } from "../../../test/helpers/event-loop.js";
import { dxfFileName, makeWorker } from "../src/app.js";
import { SOURCE_CAP_BYTES } from "../src/limits.js";

// As worker.test.ts: Node 18 has no global `crypto`, which the route's ETag hashes with.
if (!(globalThis as { crypto?: unknown }).crypto) {
  Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
}

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const HAS_DEFLATE_RAW = (() => {
  try {
    new DecompressionStream("deflate-raw");
    return true;
  } catch {
    return false;
  }
})();

const ORIGIN = "https://mcp.test";
const worker = makeWorker({
  resources: {} as never,
  viewerHtml: "",
  version: "0.0.0-test",
  renderVersion: "0.0.0-test",
});
const get = (path: string) => worker.fetch(new Request(`${ORIGIN}${path}`), {}, { waitUntil: () => {} });

describe.skipIf(!HAS_DEFLATE_RAW)("/dxf/ serves the CLI's DXF bytes for every example", () => {
  const files = corpusFiles({ dirs: ["examples"] });

  it("every example and every storey: the route's bytes are `archlang compile -f dxf`'s", async () => {
    expect(files.length).toBeGreaterThan(40);
    const out = mkdtempSync(join(tmpdir(), "arch-dxf-route-"));
    onTestFinished(() => rmSync(out, { recursive: true, force: true }));
    let single = 0;
    let storeys = 0;
    let refused = 0;
    for (const [i, rel] of files.entries()) {
      const source = readFileSync(join(REPO, rel), "utf8");
      expect(Buffer.byteLength(source), rel).toBeLessThanOrEqual(SOURCE_CAP_BYTES);
      const payload = encodePlanHash(source);
      // The hosted server reads no files, so a plan with an `import` does not compile there.
      const hosted = compile(source, { noCache: true });
      if (hosted.diagnostics.some((d) => d.severity === "error")) {
        const res = await get(`/dxf/${payload}`);
        expect(res.status, rel).toBe(422);
        expect(res.headers.get("content-disposition"), rel).toBeNull();
        const body = (await res.json()) as { diagnostics: { code: string }[] };
        expect(
          body.diagnostics.map((d) => d.code),
          rel,
        ).toContain("E_IMPORT_NOT_FOUND");
        refused++;
        continue;
      }
      const target = join(out, `${i}.dxf`);
      const cli = await runArch(["compile", join(REPO, rel), "-f", "dxf", "-o", target]);
      expect(cli.status, `${rel}: ${cli.stderr}`).toBe(0);
      if (hosted.pages === undefined) {
        const res = await get(`/dxf/${payload}`);
        expect(res.status, rel).toBe(200);
        expect(await res.text(), rel).toBe(readFileSync(target, "utf8"));
        single++;
      } else {
        for (const [n, page] of hosted.pages.entries()) {
          // The CLI's own name for the storey's file is where its bytes are read from.
          const want = readFileSync(levelTarget(target, page.level), "utf8");
          const res = await get(`/dxf/L${page.level}/${payload}`);
          expect(res.status, `${rel} level ${page.level}`).toBe(200);
          expect(await res.text(), `${rel} level ${page.level}`).toBe(want);
          expect(res.headers.get("content-disposition")).toBe(`attachment; filename="${dxfFileName(page.level)}"`);
          // No level in the path: the lowest storey.
          if (n === 0) expect(await (await get(`/dxf/${payload}`)).text(), `${rel} lowest`).toBe(want);
          storeys++;
        }
      }
      await yieldToEventLoop();
    }
    // The sweep saw each kind: plans of one storey, storeys of plans with several, and a refusal.
    expect(single).toBeGreaterThan(30);
    expect(storeys).toBeGreaterThan(10);
    expect(refused).toBeGreaterThan(0);
  }, 120_000);
});
