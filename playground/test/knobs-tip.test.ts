/**
 * First-visit knobs tip (knobs-tip.ts, card RM9.238): shown once on a plain visit, never the
 * stage `#status` notice, spent in storage.
 */
import { afterEach, describe, expect, it } from "vitest";
import { KNOBS_TIP_ACTION, KNOBS_TIP_PLAN, KNOBS_TIP_TEXT, mountKnobsTip } from "../src/knobs-tip.js";
import { KEYS } from "../src/storage.js";

const store = new Map<string, string>();

afterEach(() => {
  store.clear();
  document.body.replaceChildren();
});

function fakeStorage() {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
  });
}

function chip(): HTMLElement {
  const el = document.createElement("p");
  el.id = "knobsTip";
  el.innerHTML = `<span>${KNOBS_TIP_TEXT}</span><button type="button" id="knobsTipTry">${KNOBS_TIP_ACTION}</button><button type="button" id="knobsTipDismiss" aria-label="Dismiss">×</button>`;
  document.body.append(el);
  return el;
}

describe("knobs tip (RM9.238)", () => {
  it("shows once when eligible, then stays spent", () => {
    fakeStorage();
    const el = chip();
    const opened: string[] = [];
    const tip = mountKnobsTip({ el, openPlan: (l) => opened.push(l), eligible: true });
    expect(tip.visible()).toBe(true);
    expect(el.hasAttribute("hidden")).toBe(false);
    el.querySelector<HTMLButtonElement>("#knobsTipTry")!.click();
    expect(opened).toEqual([KNOBS_TIP_PLAN]);
    expect(store.get(KEYS.knobsTip)).toBe("1");
    expect(tip.visible()).toBe(false);

    const again = mountKnobsTip({ el: chip(), openPlan: () => {}, eligible: true });
    expect(again.visible()).toBe(false);
  });

  it("stays hidden when the visit is not eligible", () => {
    fakeStorage();
    const el = chip();
    const tip = mountKnobsTip({ el, openPlan: () => {}, eligible: false });
    expect(tip.visible()).toBe(false);
    expect(el.hasAttribute("hidden")).toBe(true);
    expect(store.has(KEYS.knobsTip)).toBe(false);
  });

  it("dismiss spends storage without opening a plan", () => {
    fakeStorage();
    const el = chip();
    const opened: string[] = [];
    const tip = mountKnobsTip({ el, openPlan: (l) => opened.push(l), eligible: true });
    el.querySelector<HTMLButtonElement>("#knobsTipDismiss")!.click();
    expect(opened).toEqual([]);
    expect(store.get(KEYS.knobsTip)).toBe("1");
    tip.dismiss();
    expect(tip.visible()).toBe(false);
  });
});
