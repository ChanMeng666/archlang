/**
 * The 3D tab when part of a drawing does not load (card RM9.898): the plan shown before it goes, and the stage says
 * that the new one did not load. The renderer is a stand-in (Node has no WebGL); everything else is the page's.
 */
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const stub = vi.hoisted(() => ({ offline: false, misses: 0, disposed: 0 }));
vi.mock("@chanmeng666/archlang-3d/browser", async (original) => ({
  ...(await original<typeof import("@chanmeng666/archlang-3d/browser")>()),
  mountReplay: () => ({
    ready: Promise.resolve(),
    seek() {},
    resize() {},
    dispose() {
      stub.disposed++;
    },
  }),
}));
// What the built page's stand-in for the opening reader does until its chunk is in.
vi.mock("../src/plan3d.js", async (original) => {
  const real = await original<typeof import("../src/plan3d.js")>();
  const { OPENING_FAILED } = await import("../src/opening-reader.js");
  return {
    ...real,
    adapt3d: (...args: Parameters<typeof real.adapt3d>) => {
      if (stub.offline || stub.misses-- > 0) throw OPENING_FAILED;
      return real.adapt3d(...args);
    },
  };
});

// The page's modules read `window` as they load. Loaded here, they spend no test's time.
vi.stubGlobal("window", new JSDOM().window);
const { mountPreview3d } = await import("../src/preview3d.js");
const { withPlan } = await import("../src/lib-world.js");
await Promise.all([import("../src/tools-core.js"), import("../src/opening-core.js")]);

const plan = (name: string) =>
  `plan "${name}" { room id=a at (0,0) size 4000x3000 label "A" walls from rooms exterior 200 partition 100 }`;
const A = plan("Before");
const B = plan("After");

let host: HTMLElement;
beforeEach(() => {
  stub.offline = false;
  stub.misses = 0;
  stub.disposed = 0;
  const { window } = new JSDOM("<!doctype html><body><div class=pane><div id=p></div></div></body>", {
    url: "https://example.test/",
  });
  vi.stubGlobal("window", window);
  for (const key of ["document", "HTMLElement", "HTMLCanvasElement", "Node", "Option", "localStorage", "location"])
    vi.stubGlobal(key, (window as unknown as Record<string, unknown>)[key]);
  vi.stubGlobal("getComputedStyle", window.getComputedStyle.bind(window));
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", () => {});
  host = window.document.getElementById("p")!;
});
afterEach(() => vi.unstubAllGlobals());

const mount = () => mountPreview3d(host, () => {}, { source() {}, plan() {} });
const FAILED = "Part of this drawing did not load. Reload the page to try again.";
const stage = () => ({
  canvas: !host.querySelector<HTMLElement>(".p3d-canvas")!.hidden,
  message: host.querySelector<HTMLElement>(".p3d-message:not([hidden])")?.textContent,
  view: host.dataset.view,
  mounted: window.__preview3d !== undefined,
});
const DRAWN = { canvas: true, message: undefined, view: "all", mounted: true };
const CLEARED = { canvas: false, message: `No 3D preview: ${FAILED}`, view: undefined, mounted: false };

it("clears the plan shown before and says the new one did not load, then draws it once it can", () => {
  const view = mount();
  view.show(A, null);
  expect(stage()).toEqual(DRAWN);

  stub.offline = true;
  // The page catches this, fetches the missing part and asks again: nothing is said to have failed yet.
  expect(() => view.show(B, null)).toThrow(FAILED);
  expect(stage()).toEqual(DRAWN);
  expect(() => view.show(B, null)).toThrow(FAILED);
  view.failed(B, null, FAILED);
  expect(stage()).toEqual(CLEARED);
  expect(stub.disposed).toBe(1);

  stub.offline = false;
  view.show(B, null);
  expect(stage()).toEqual(DRAWN);
});

it("clears it too when the plan was never tried, and keeps a plan that is already drawn", () => {
  const view = mount();
  view.show(A, null);
  // The code that fetches the missing part can itself fail to load. This very plan is on the stage.
  view.failed(A, null, FAILED);
  expect(stage()).toEqual(DRAWN);
  view.failed(B, null, FAILED);
  expect(stage()).toEqual(CLEARED);
  // The plan from before can be opened again.
  view.show(A, null);
  expect(stage()).toEqual(DRAWN);
});

// What opening the tab does (card RM9.866): the page's own fetch of what is missing, with the real `withPlan`.
const pageOf = (source: string) => {
  const page = { text: source, visible: true, said: [] as string[] };
  return {
    page,
    asked: {
      source: () => page.text,
      level: () => null,
      drawn: () => undefined,
      visible: () => page.visible,
      load: async () => ({ withPlan }),
      flash: (message: string) => void page.said.push(message),
    },
  };
};

it("opened with a part missing, it fetches that part and draws the plan", async () => {
  const view = mount();
  const { page, asked } = pageOf(A);
  stub.misses = 1;
  expect(await view.open(A, asked)).toBe(true);
  expect(stage()).toEqual(DRAWN);
  expect(page.said).toEqual([]);
});

it("opened when that part does not come, the status and the stage both say so", async () => {
  const view = mount();
  view.show(A, null);
  const { page, asked } = pageOf(B);
  stub.offline = true;
  expect(await view.open(B, asked)).toBe(false);
  expect(page.said).toEqual([FAILED]);
  expect(stage()).toEqual(CLEARED);
  stub.offline = false;
  expect(await view.open(B, asked)).toBe(true);
  expect(stage()).toEqual(DRAWN);
});

it.each([
  ["the text", "text", true],
  ["the tab", "visible", true],
  ["the text, and the part does not come", "text", false],
] as const)("leaves the stage alone when %s has changed by then", async (_, what, online) => {
  const view = mount();
  view.show(A, null);
  const { page, asked } = pageOf(B);
  stub.offline = !online;
  const load = async () => {
    if (what === "text") page.text = A;
    else page.visible = false;
    if (!online) throw new Error(FAILED);
    return { withPlan };
  };
  expect(await view.open(B, { ...asked, load })).toBe(false);
  expect(stage()).toEqual(DRAWN);
  expect(stub.disposed).toBe(0);
});
