/** The embed page itself, with the chunk that measures keeps and places long texts refused (card RM9.950). */
import { JSDOM } from "jsdom";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

// The bundler's own spelling of an import (vite.config.js); every plan here comes from the address.
vi.mock("../../examples/one-room.arch?embed&raw", () => ({ default: "" }));
vi.mock("../src/keep-measures-core.js", () => {
  throw new Error("refused");
});

const BODY = `<div class="embed-editor"><textarea id="embedSrc"></textarea></div><div class="embed-preview">
<div class="pz-viewport"><div class="pz-stage"></div><div class="pz-toolbar"></div></div></div><div id="embedErr" hidden></div>`;
const LONG = "Long words ".repeat(40).trim();
const plan = (body: string) => `plan "K" {\n  room id=a at (0,0) size 4000x3000 label "Hall"\n  ${body}\n}`;

/** What the page shows for `source` once its load has failed. */
async function shown(source: string): Promise<{ drawing: string; words: string }> {
  const { window } = new JSDOM(`<body>${BODY}</body>`, {
    url: `http://localhost/embed.html#src=${Buffer.from(source).toString("base64url")}`,
  });
  vi.stubGlobal("window", window);
  vi.stubGlobal("document", window.document);
  vi.stubGlobal("location", window.location);
  for (const name of ["DOMParser", "HTMLElement", "Element", "Node", "XMLSerializer", "getComputedStyle"] as const)
    vi.stubGlobal(name, window[name]);
  vi.stubGlobal("requestAnimationFrame", () => 0);
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {} }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.resetModules();
  await import("../src/embed.js");
  const said = window.document.getElementById("embedErr")!;
  await vi.waitFor(() => expect(said.hidden).toBe(false), { timeout: 5000 });
  return { drawing: window.document.querySelector(".pz-stage")!.textContent!, words: said.textContent! };
}

beforeAll(() => vi.spyOn(console, "error").mockImplementation(() => {}));
afterAll(() => vi.unstubAllGlobals());

const KEEP = "keep fixed a.left at 0";
const CUT = "A long text may be cut off";
const KEEPS = "keeps were not checked";

it("draws a plan with a keep and a long text, and says what was not done", { timeout: 30_000 }, async () => {
  const { drawing, words } = await shown(plan(`${KEEP}\n  room at (4000,0) size 900x900 label "${LONG}"`));
  expect(drawing).toContain("Hall");
  expect(drawing).toContain("Long words");
  expect(words).toContain(CUT);
  expect(words).toContain(KEEPS);
});

it("says only what applies, and draws nothing that is short of a part", { timeout: 30_000 }, async () => {
  const cut = await shown(plan(`room at (4000,0) size 900x900 label "${LONG}"`));
  expect(cut.drawing).toContain("Long words");
  expect(cut.words).toContain(CUT);
  expect(cut.words).not.toContain(KEEPS);
  const kept = await shown(plan(KEEP));
  expect(kept.drawing).toContain("Hall");
  expect(kept.words).toContain(KEEPS);
  expect(kept.words).not.toContain(CUT);
  const lawn = await shown(plan("outdoor lawn at (4000,0) size 3000x3000"));
  expect(lawn.drawing).toBe("");
  expect(lawn.words).toBe("Part of this drawing did not load. Reload the page to try again.");
});
