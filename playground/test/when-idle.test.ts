import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { whenIdle } from "../src/when-idle.js";

/**
 * A browser that gives out idle time as Chromium does on a still page: only between two frames, so a
 * callback waits until a frame has been drawn while another is already asked for.
 */
function stillPage() {
  const frames = new Map<number, () => void>();
  let id = 0;
  let idle: (() => void) | undefined;
  const requestIdle = vi.fn((cb: () => void) => {
    idle = cb;
  });
  const requestFrame = (cb: () => void) => {
    frames.set(++id, cb);
    return id;
  };
  vi.stubGlobal("requestIdleCallback", requestIdle);
  vi.stubGlobal("requestAnimationFrame", requestFrame);
  vi.stubGlobal("cancelAnimationFrame", (n: number) => frames.delete(n));
  vi.stubGlobal("window", { requestIdleCallback: requestIdle });
  /** The next frame, if one was asked for; `busy` leaves no time to spare after it. */
  const draw = (busy = false) => {
    const due = [...frames.values()];
    frames.clear();
    for (const cb of due) cb();
    if (due.length === 0 || frames.size === 0 || busy || !idle) return;
    const cb = idle;
    idle = undefined;
    cb();
  };
  return { draw, frames, requestIdle };
}

describe("whenIdle", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("runs on a page with nothing left to draw, then asks for no more frames", () => {
    const page = stillPage();
    const task = vi.fn();
    whenIdle(task);
    expect(task).not.toHaveBeenCalled();
    page.draw();
    expect(task).toHaveBeenCalledTimes(1);
    expect(page.frames.size).toBe(0);
  });

  it("is not forced on a busy page: no deadline, and it keeps waiting", () => {
    const page = stillPage();
    const task = vi.fn();
    whenIdle(task);
    for (let i = 0; i < 100; i++) page.draw(true);
    expect(task).not.toHaveBeenCalled();
    expect(page.requestIdle.mock.calls).toEqual([[expect.any(Function)]]);
    page.draw();
    expect(task).toHaveBeenCalledTimes(1);
    expect(page.frames.size).toBe(0);
  });

  it("waits on a timer in a browser with no requestIdleCallback", () => {
    vi.useFakeTimers();
    vi.stubGlobal("window", {});
    const task = vi.fn();
    whenIdle(task);
    vi.advanceTimersByTime(2999);
    expect(task).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("is the one copy of the wait: main.ts and actions.ts ask the browser through it", () => {
    for (const file of ["main.ts", "actions.ts"]) {
      const text = readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
      expect(text, file).toContain("whenIdle(");
      expect(text, file).not.toContain("requestIdleCallback");
    }
  });
});
