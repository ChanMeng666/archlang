/**
 * The knobs panel with its lazily loaded exact-value input and area readout (knob-extras.ts), over
 * a real DOM (jsdom): two builds before the chunk arrives leave one input per knob, and the gesture
 * after a value that did not compile still says what it changed.
 */
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe as suite, expect, it, vi } from "vitest";
import { compile, describe } from "../../src/index.js";
import { mountKnobsPanel } from "../src/knobs-panel.js";

const flat = readFileSync(new URL("../../examples/knob-flat.arch", import.meta.url), "utf8").replace(/\r\n?/g, "\n");
const living = (v: number) => flat.replace("let LIVING = 4500", `let LIVING = ${v}`);
const planOf = (source: string) => compile(source, { noCache: true }).ast;
/** The chunk is a real dynamic import: poll until its number inputs are on the page. */
const settleChunk = () =>
  vi.waitFor(() => expect(viewport.querySelector("input.knob-num")).not.toBeNull(), { timeout: 5000, interval: 10 });
const flush = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};

let dom: JSDOM;
let viewport: HTMLElement;
let doc: string;
let calls: { source: string; resolve: (ok: boolean | null) => void }[];

function mount() {
  doc = flat;
  calls = [];
  return mountKnobsPanel({
    viewport,
    getSource: () => doc,
    tryRender: (source) => new Promise((resolve) => calls.push({ source, resolve })),
    commit: (source) => {
      doc = source;
    },
    flash: () => {},
  });
}

beforeEach(() => {
  dom = new JSDOM("<!doctype html><body><div id='vp'></div></body>");
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
  vi.stubGlobal("MutationObserver", dom.window.MutationObserver);
  viewport = dom.window.document.getElementById("vp")!;
});
afterEach(() => vi.unstubAllGlobals());

suite("knobs panel extras", () => {
  it("two builds before the chunk resolves leave one number input per knob and one readout", async () => {
    const panel = mount();
    panel.sync(flat, planOf(flat), describe(flat));
    panel.sync(living(5000), planOf(living(5000)), describe(living(5000)));
    await settleChunk();
    const sliders = [...viewport.querySelectorAll<HTMLInputElement>("input.knob-range")].map((i) => i.dataset.knob);
    expect(sliders.length).toBeGreaterThan(0);
    for (const name of sliders) expect(viewport.querySelectorAll(`input[data-knob-num="${name}"]`)).toHaveLength(1);
    expect(viewport.querySelectorAll("input.knob-num")).toHaveLength(sliders.length);
    expect(viewport.querySelectorAll(".knobs-delta")).toHaveLength(1);
  });

  it("after a value that did not compile, the next gesture compares areas against what is kept", async () => {
    const panel = mount();
    panel.sync(flat, planOf(flat), describe(flat));
    await settleChunk();
    const slider = viewport.querySelector<HTMLInputElement>('input[data-knob="LIVING"]')!;
    const release = (v: number) => {
      slider.value = String(v);
      slider.dispatchEvent(new dom.window.Event("change"));
    };
    release(6000);
    calls[0]!.resolve(false);
    await flush();
    const next = calls.length;
    release(5000);
    const c = calls[next]!;
    expect(c.source).toBe(living(5000));
    panel.sync(c.source, planOf(c.source), describe(c.source));
    c.resolve(true);
    await flush();
    const readout = viewport.querySelector(".knobs-delta")!;
    expect(readout.textContent).not.toContain("Areas not compared");
    expect(readout.textContent).toContain("Total: axis +3.75 m²");
  });

  it("facts that follow the drawing: the readout waits for them, and no slider is rebuilt", async () => {
    const panel = mount();
    panel.sync(flat, planOf(flat));
    await settleChunk();
    const slider = viewport.querySelector<HTMLInputElement>('input[data-knob="LIVING"]')!;
    panel.facts(flat, describe(flat));
    expect(viewport.querySelector('input[data-knob="LIVING"]')).toBe(slider);
    slider.value = "5000";
    slider.dispatchEvent(new dom.window.Event("change"));
    const c = calls.at(-1)!;
    panel.sync(c.source, planOf(c.source));
    c.resolve(true);
    await flush();
    const readout = viewport.querySelector<HTMLElement>(".knobs-delta")!;
    expect(readout.hidden).toBe(true);
    panel.facts(flat, describe(flat)); // an older source's: dropped
    expect(readout.hidden).toBe(true);
    panel.facts(c.source, describe(c.source));
    expect(readout.textContent).toContain("Total: axis +3.75 m²");
  });

  /** Drag LIVING to `v`: the move compiles once the debounce is over, and its drawing lands without facts. */
  const dragTo = async (panel: ReturnType<typeof mount>, v: number, commits = true) => {
    const slider = viewport.querySelector<HTMLInputElement>('input[data-knob="LIVING"]')!;
    const n = calls.length;
    slider.value = String(v);
    slider.dispatchEvent(new dom.window.Event("input"));
    await vi.waitFor(() => expect(calls.length).toBe(n + 1), { timeout: 2000, interval: 10 });
    const c = calls.at(-1)!;
    panel.sync(c.source, planOf(c.source));
    if (commits) c.resolve(true);
    await flush();
    return { slider, source: c.source };
  };

  it("facts that land during the drag are of a version passed on the way, not what the gesture began on", async () => {
    const panel = mount();
    panel.sync(flat, planOf(flat)); // drawn, and its facts are owed
    await settleChunk();
    const { slider, source } = await dragTo(panel, 5000);
    panel.facts(source, describe(source)); // the chunk is in: the drawing now on screen gets its facts
    slider.dispatchEvent(new dom.window.Event("change")); // let go where it is
    await flush();
    const readout = viewport.querySelector<HTMLElement>(".knobs-delta")!;
    expect(readout.hidden).toBe(false);
    expect(readout.textContent).toContain("Areas not compared");
    expect(readout.textContent).not.toContain("No change");
    // The next gesture begins on a version whose facts are known, so it is compared.
    slider.value = "6000";
    slider.dispatchEvent(new dom.window.Event("change"));
    const next = calls.at(-1)!;
    panel.sync(next.source, planOf(next.source), describe(next.source));
    next.resolve(true);
    await flush();
    expect(readout.textContent).toContain("Total: axis +7.50 m²");
  });

  it("a gesture let go before its facts came is not the start of the next one", async () => {
    const panel = mount();
    panel.sync(flat, planOf(flat), describe(flat));
    await settleChunk();
    const { slider } = await dragTo(panel, 5000);
    slider.dispatchEvent(new dom.window.Event("change")); // let go, its facts still owed
    slider.value = "6000";
    slider.dispatchEvent(new dom.window.Event("change"));
    const next = calls.at(-1)!;
    panel.sync(next.source, planOf(next.source), describe(next.source));
    next.resolve(true);
    await flush();
    // From 4500 it would read +11.25: the change of two gestures said of one.
    expect(viewport.querySelector(".knobs-delta")!.textContent).toContain("Areas not compared");
  });
});
