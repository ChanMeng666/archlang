/** Run the deploy script's SVG probe without invoking its CLI or requiring a built core. */
import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { importSource } from "../../../test/helpers/tmp.js";

const script = readFileSync(new URL("../../../scripts/smoke.mjs", import.meta.url), "utf8");
// The script runs main unconditionally. Load its assertions, HTTP helpers and the MCP probe only.
const { checkStudio } = await importSource<{
  checkStudio(base: string, path: string, want: string): Promise<string[]>;
}>(
  [
    script.slice(script.indexOf("const ATTEMPTS"), script.indexOf("function docsChecks")),
    script.slice(script.indexOf("async function checkStudio"), script.indexOf("async function mcpChecks")),
    "export { checkStudio };",
  ].join("\n"),
);

const base = "https://worker.invalid";
const path = "/svg/studio";
const svg = "<svg/>";
const probe = () => checkStudio(base, path, svg);
function edge(versions: string[], pinned: () => Response) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push(`${init.redirect} ${url}`);
    if (url !== base + path) return pinned();
    return new Response(svg, {
      headers: {
        "content-location": `/v/${versions.shift()}${path}`,
        "cache-control": "public, max-age=300",
        "content-type": "image/svg+xml",
        etag: '"tag"',
      },
    });
  });
  return calls;
}
const redirect = () => new Response(null, { status: 302, headers: { location: path } });
const immutable = () => new Response(svg, { headers: { "cache-control": "public, immutable" } });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("refreshes the Worker pin after a version redirect before fetching the immutable bytes", async () => {
  vi.useFakeTimers();
  let old = true;
  const calls = edge(["old", "new"], () => {
    if (!old) return immutable();
    old = false;
    return redirect();
  });
  const result = probe();
  await vi.advanceTimersByTimeAsync(4999);
  expect(calls).toEqual([`follow ${base}${path}`, `manual ${base}/v/old${path}`]);
  await vi.advanceTimersByTimeAsync(1);
  await expect(result).resolves.toEqual([expect.stringContaining("pinned new immutable")]);
  expect(calls.slice(2)).toEqual([`follow ${base}${path}`, `manual ${base}/v/new${path}`]);
});

it("stops after six mismatched pins", async () => {
  vi.useFakeTimers();
  const calls = edge(Array(6).fill("old"), redirect);
  const check = expect(probe()).rejects.toThrow(/old returned HTTP 302 .* on attempt 6/);
  await vi.advanceTimersByTimeAsync(25_000);
  await check;
  expect(calls).toHaveLength(12);
});

it("rejects a non-immutable 200 even when the SVG matches", async () => {
  const calls = edge(["new"], () => new Response(svg, { headers: { "cache-control": "max-age=300" } }));
  await expect(probe()).rejects.toThrow("not immutable");
  expect(calls).toHaveLength(2);
});
