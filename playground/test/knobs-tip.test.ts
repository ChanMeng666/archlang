/**
 * First-visit knobs tip (knobs-tip.ts, cards RM9.238, RM9.875): shown once on a plain visit, never the
 * stage `#status` notice, spent in storage. The words live in index.html and name a control of the
 * plan on screen; this module only shows, hides and remembers.
 */
import { readFileSync } from "node:fs";
import { compile } from "archlang";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { extractKnobs } from "../src/knobs.js";
import { mountKnobsTip } from "../src/knobs-tip.js";
import { KEYS } from "../src/storage.js";
import { installLocalStorage } from "./helpers.js";

const INDEX = readFileSync(new URL("../index.html", import.meta.url), "utf8");

let store: Map<string, string>;
let dom: JSDOM;

beforeEach(() => {
  store = installLocalStorage();
  dom = new JSDOM("<!doctype html><html><body></body></html>");
  (globalThis as { document: Document }).document = dom.window.document;
  (globalThis as { HTMLElement: typeof HTMLElement }).HTMLElement = dom.window.HTMLElement;
});

afterEach(() => {
  dom.window.close();
});

function chip(): HTMLElement {
  const el = document.createElement("p");
  el.id = "knobsTip";
  el.innerHTML =
    `<span class="knobs-tip-text knobs-tip-open">Open “Change a number” to change this plan.</span>` +
    `<span class="knobs-tip-text knobs-tip-drag">Drag “living room width” to change this plan.</span>` +
    `<button type="button" class="knobs-tip-x" id="knobsTipDismiss" aria-label="Dismiss this tip">×</button>`;
  document.body.append(el);
  return el;
}

describe("knobs tip (RM9.238, RM9.875)", () => {
  it("shows once when eligible, then stays spent", () => {
    const el = chip();
    const tip = mountKnobsTip({ el, eligible: true });
    expect(tip.visible()).toBe(true);
    expect(el.hasAttribute("hidden")).toBe(false);
    tip.dismiss();
    expect(store.get(KEYS.knobsTip)).toBe("1");
    expect(tip.visible()).toBe(false);

    const again = mountKnobsTip({ el: chip(), eligible: true });
    expect(again.visible()).toBe(false);
  });

  it("stays hidden when the visit is not eligible", () => {
    const el = chip();
    const tip = mountKnobsTip({ el, eligible: false });
    expect(tip.visible()).toBe(false);
    expect(el.hasAttribute("hidden")).toBe(true);
    expect(store.has(KEYS.knobsTip)).toBe(false);
  });

  it("dismiss spends storage", () => {
    const el = chip();
    const tip = mountKnobsTip({ el, eligible: true });
    el.querySelector<HTMLButtonElement>("#knobsTipDismiss")!.click();
    expect(store.get(KEYS.knobsTip)).toBe("1");
    tip.dismiss();
    expect(tip.visible()).toBe(false);
  });

  it("the served tip names one action on a control of the opening plan, and does not offer another plan", () => {
    expect(INDEX).toContain("Open “Change a number” to change this plan.");
    expect(INDEX).not.toContain("“Knobs”");
    expect(INDEX).not.toContain("Drag a number under Knobs");
    expect(INDEX).not.toContain("Try Resizable Flat");
    expect(INDEX).not.toContain('id="knobsTipTry"');
  });

  it("the drag sentence names the first knob of examples/knob-flat.arch", () => {
    const src = readFileSync(new URL("../../examples/knob-flat.arch", import.meta.url), "utf8").replace(/\r\n?/g, "\n");
    const first = extractKnobs(src, compile(src, { noCache: true }).ast)[0];
    expect(first, "knob-flat has a first knob").toBeDefined();
    expect(INDEX).toContain(`Drag “${first!.label}” to change this plan.`);
  });
});
