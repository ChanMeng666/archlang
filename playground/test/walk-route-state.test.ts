/** AF111: rooms the camera has seen and routes walked to the end are separate facts on the walk's map. */
import { adaptPlan, type Level } from "@chanmeng666/archlang-3d";
import type { Presentation, ViewControl } from "@chanmeng666/archlang-3d/browser";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";
import clear from "../../docs/lessons/entry-route/clear.arch?raw";
import noDoor from "../../docs/lessons/entry-route/no-door.arch?raw";
import turning from "../../examples/turning-stair.arch?raw";

const levels = (source: string): Level[] => {
  const plan = adaptPlan(source);
  if (!plan.ok) throw new Error(plan.refusal.message);
  return plan.scene.levels;
};

let dom: JSDOM | undefined;
afterEach(() => {
  vi.unstubAllGlobals();
  dom?.window.close();
  dom = undefined;
});

async function mount(presentation: () => Presentation | undefined = () => undefined) {
  dom = new JSDOM("<body></body>", { pretendToBeVisual: false });
  const { window } = dom;
  let clock = 0;
  const frames = new Map<number, (now: number) => void>();
  let id = 0;
  vi.stubGlobal("window", window);
  vi.stubGlobal("document", window.document);
  vi.stubGlobal("Option", window.Option);
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("requestAnimationFrame", (fn: (now: number) => void) => {
    frames.set(++id, fn);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (n: number) => frames.delete(n));
  // The module reads `window` as it loads, so it loads once there is one.
  const { mountWalk } = await import("../src/walk3d.js");
  const stage = document.createElement("div");
  const canvas = document.createElement("canvas");
  canvas.tabIndex = 0;
  const top = document.createElement("div");
  stage.append(canvas, top);
  document.body.append(stage);
  const walk = mountWalk(
    stage,
    canvas,
    top,
    document.createElement("div"),
    () => true,
    vi.fn(),
    () => false,
    vi.fn(),
    vi.fn(),
    presentation,
  );
  const map = stage.querySelector(".walk-map")!;
  Object.defineProperties(map, { clientWidth: { value: 300 }, clientHeight: { value: 200 } });
  const view = { onChange: () => vi.fn(), state: () => ({}), walk: vi.fn(), camera: "walk" } as unknown as ViewControl;
  const el = <T extends HTMLElement>(s: string) => stage.querySelector<T>(s)!;
  const ui = {
    stage,
    canvas,
    frames,
    bind: (source: string, resume = false, level: number | null = null) =>
      walk.bind(
        view,
        levels(source).filter((l) => level === null || l.level === level),
        [],
        resume,
        level,
        source,
      ),
    enter: () => el(".walk-toggle").click(),
    map: () => el(".atlas-open"),
    route: () => el(".atlas-route").textContent,
    said: () => el(".walk-status").textContent,
    line: () => stage.querySelector(".atlas-path")!,
    /** Press Walk or Jump beside a room in the map's list, as a keyboard or a pointer does. */
    go(how: "Walk" | "Jump", room: string) {
      ui.map().click();
      const button = stage.querySelector<HTMLButtonElement>(`.atlas-list button[aria-label="${how} to ${room}"]`);
      if (!button) throw new Error(`no ${how} to ${room}`);
      button.click();
    },
    /** One animation frame; false when nothing is scheduled. */
    frame() {
      const [next] = frames;
      if (!next) return false;
      frames.delete(next[0]);
      clock += 50;
      next[1](clock);
      return true;
    },
    /** Run frames until `done`, or until the walk asks for no more. */
    run(done: () => boolean = () => false) {
      for (let n = 0; n < 2000; n++) {
        if (done()) return true;
        if (!ui.frame()) return false;
      }
      throw new Error("the walk never settled");
    },
    key: (key: string, on: HTMLElement = canvas) =>
      on.dispatchEvent(new window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })),
  };
  return ui;
}
const seen = (ui: Awaited<ReturnType<typeof mount>>) =>
  /(\d+)\/(\d+)$/
    .exec(ui.map().textContent ?? "")
    ?.slice(1)
    .join("/");

/** Start toward the bedroom from the entry and stand where the count is full but the walk is not done. */
async function almostThere() {
  const ui = await mount();
  ui.bind(clear);
  ui.enter();
  ui.go("Jump", "L1 · entry");
  ui.go("Walk", "L1 · bed");
  expect(ui.said()).toBe("Finding a route: L1 · bed");
  expect(ui.run(() => seen(ui) === "3/3")).toBe(true);
  expect(ui.stage.hasAttribute("data-routing")).toBe(true);
  expect(ui.route()).toBe("No routes finished · Walking: L1 · bed");
  return ui;
}

describe("the walk's map keeps rooms seen apart from routes walked", () => {
  it("sees every room by jumping through a plan with no door, and still finds no route", async () => {
    const ui = await mount();
    ui.bind(noDoor);
    ui.enter();
    expect(ui.route()).toBe("No routes finished");
    for (const room of ["hall", "bed", "entry"]) {
      ui.go("Jump", `L1 · ${room}`);
      expect(ui.said()).toBe(`Jumped: L1 · ${room}`);
    }
    expect(seen(ui)).toBe("3/3");
    expect(ui.route()).toBe("No routes finished");
    ui.go("Walk", "L1 · bed");
    expect(ui.run()).toBe(false);
    expect(seen(ui)).toBe("3/3");
    expect(ui.route()).toBe("No routes finished · No clear route: L1 · bed");
    expect(ui.said()).toBe("No clear route: L1 · bed. Choose another point or use Jump.");
    expect(ui.map().title).toContain("No clear route: L1 · bed");
    expect(ui.line().getAttribute("d")).toBeFalsy();
  });

  it("reports the same stop from the button, Escape and a movement key", async () => {
    for (const how of ["button", "Escape", "Escape on the button", "w"]) {
      const ui = await almostThere();
      const stop = ui.stage.querySelector<HTMLButtonElement>('[aria-label="Stop walking"]')!;
      if (how.endsWith("button")) stop.focus();
      if (how === "button") stop.click();
      else ui.key(how.split(" ")[0]!, how === "Escape on the button" ? stop : ui.canvas);
      expect(ui.route(), how).toBe("No routes finished · Stopped before arrival: L1 · bed");
      expect(ui.said(), how).toBe("Stopped before arrival: L1 · bed");
      expect(seen(ui), how).toBe("3/3");
      expect(ui.line().getAttribute("d"), how).toBeFalsy();
      if (how !== "w") expect(document.activeElement, how).toBe(ui.canvas);
      vi.unstubAllGlobals();
      dom?.window.close();
    }
  });

  it("reports arrival only at the end, and keeps the walked line and the focus", async () => {
    const ui = await almostThere();
    ui.stage.querySelector<HTMLButtonElement>('[aria-label="Stop walking"]')!.focus();
    expect(ui.run()).toBe(false);
    expect(ui.said()).toBe("Arrived: L1 · bed");
    expect(ui.route()).toBe("1 route finished · Arrived: L1 · bed");
    expect(ui.map().title).toContain("3 of 3 rooms visited, on foot or by jumping");
    expect(ui.map().title).toContain("1 route finished");
    expect(document.activeElement).toBe(ui.canvas);
    expect(ui.line().hasAttribute("data-walked")).toBe(true);
    const walked = ui.line().getAttribute("d");
    expect(walked).toMatch(/^ M.+ L/);
    // Wandering off does not redraw or forget what was walked.
    ui.go("Jump", "L1 · hall");
    expect(ui.line().getAttribute("d")).toBe(walked);
    expect(ui.route()).toBe("1 route finished · Arrived: L1 · bed");
    // Leaving and coming back to the same drawing keeps both records.
    ui.bind(clear);
    ui.enter();
    expect(seen(ui)).toBe("3/3");
    expect(ui.route()).toBe("1 route finished · Arrived: L1 · bed");
    ui.go("Walk", "L1 · entry");
    expect(ui.line().hasAttribute("data-walked")).toBe(false);
    expect(ui.route()).toBe("1 route finished · Finding a route: L1 · entry");
  });

  it("drops both records when the door goes, and an old frame changes nothing", async () => {
    const ui = await almostThere();
    const old = [...ui.frames.values()];
    expect(old).toHaveLength(1);
    ui.bind(noDoor, true);
    const after = () => [ui.route(), seen(ui), ui.said(), ui.line().getAttribute("d"), ui.map().title];
    const fresh = after();
    expect(fresh.slice(0, 3)).toEqual(["No routes finished", "1/3", "Route stopped. The view changed."]);
    for (const frame of old) frame(1e6);
    ui.run();
    expect(after()).toEqual(fresh);
    ui.go("Jump", "L1 · entry");
    ui.go("Walk", "L1 · bed");
    ui.run();
    expect(ui.route()).toBe("No routes finished · No clear route: L1 · bed");
  });

  it("stops on a storey switch without claiming the other storey was reached", async () => {
    const ui = await mount();
    ui.bind(turning);
    ui.enter();
    const rooms = levels(turning).flatMap((l) => l.floors.map((f) => `L${l.level} · ${f.id}`));
    const up = rooms.find((r) => r.startsWith("L2"))!;
    ui.go("Walk", up);
    expect(ui.run(() => ui.route()!.includes("Walking"))).toBe(true);
    const old = [...ui.frames.values()];
    ui.bind(turning, true, 2);
    for (const frame of old) frame(1e6);
    ui.run();
    expect(ui.route()).toBe(`No routes finished · Stopped before arrival: ${up}`);
    expect(ui.said()).toBe("Route stopped. The view changed.");
    expect(ui.line().getAttribute("d")).toBeFalsy();
  });

  it("names a closed door as the reason the route ended", async () => {
    const ui = await mount(() => ({ blocked: () => true, toggle: () => undefined }) as unknown as Presentation);
    ui.bind(clear);
    ui.enter();
    ui.go("Jump", "L1 · entry");
    ui.go("Walk", "L1 · bed");
    ui.run();
    expect(ui.route()).toBe("No routes finished · Route blocked: L1 · bed");
    expect(ui.said()).toBe("Closed door · Click the door or aim and press E.");
  });
});
