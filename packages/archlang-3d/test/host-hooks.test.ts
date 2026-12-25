/**
 * The calls a host page has (card RM9.14): the README's "In a page" sample imports from the
 * package's entries alone, and every name it takes is exported there. What the calls do is held in
 * a browser by `e2e/host-hooks.e2e.ts`.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as browser from "../src/browser.js";
import type { MountOptions, ReplayHandle, ViewState } from "../src/browser.js";
import * as root from "../src/index.js";

const README = readFileSync(new URL("../README.md", import.meta.url), "utf8");

/** The sample under "### In a page": the text between its code fence's two ends. */
function sample(): string {
  const at = README.indexOf("### In a page");
  const from = README.indexOf("```js\n", at);
  const to = README.indexOf("\n```", from);
  expect(at).toBeGreaterThan(-1);
  expect(from).toBeGreaterThan(at);
  return README.slice(from + "```js\n".length, to);
}

describe("a host page's calls (card RM9.14)", () => {
  it("the README's sample imports only from the package's entries, and each name is exported", () => {
    const entries: Record<string, Record<string, unknown> | undefined> = {
      "@chanmeng666/archlang-3d": root,
      "@chanmeng666/archlang-3d/browser": browser,
      // The core's own entry: the sample takes `compile` for the drawing laid over the replay.
      "@chanmeng666/archlang": undefined,
    };
    const imports = [...sample().matchAll(/^import \{([^}]+)\} from "([^"]+)";$/gm)];
    expect(imports.map((m) => m[2])).toEqual([
      "@chanmeng666/archlang",
      "@chanmeng666/archlang-3d",
      "@chanmeng666/archlang-3d/browser",
    ]);
    for (const [, names, from] of imports) {
      const entry = entries[from as string];
      if (!entry) continue;
      for (const name of (names as string).split(",").map((n) => n.trim()))
        expect(typeof entry[name], `${from} exports ${name}`).toBe("function");
    }
    // No path into the package's files: `src/`, `dist/` or `replay/`.
    expect(sample()).not.toMatch(/archlang-3d\/(?!browser")/);
  });

  it("the sample's calls are the handle's and the options' own names", () => {
    // Held by the compiler: a renamed option or member fails `tsc` here.
    const options: MountOptions = { interactive: true, onContextLost: () => {}, onContextRestored: () => {} };
    const held: ViewState = {
      camera: "free",
      position: [21000, 9000, 16000],
      target: [5000, 1500, 4000],
      fov: 35,
      storeys: 1,
    };
    const calls = (handle: ReplayHandle): unknown[] => [
      handle.ready,
      handle.seek,
      handle.dispose,
      handle.contextLost,
      handle.view?.restore,
      handle.view?.at,
      handle.view?.state,
      handle.view?.showStoreys,
    ];
    expect(calls).toBeTypeOf("function");
    const text = sample();
    for (const name of [...Object.keys(options), ...Object.keys(held)]) expect(text).toContain(name);
    for (const call of [
      "handle.ready",
      "handle.seek(1)",
      "handle.view.restore(",
      "handle.view.at(1)",
      "handle.view.state()",
    ])
      expect(text).toContain(call);
  });
});
