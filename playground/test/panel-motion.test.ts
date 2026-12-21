/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { closePanel, isPanelClosing, openPanel, shutPanel, swapPanelBody } from "../src/panel-motion.js";

describe("panel-motion", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.style.removeProperty("--dur-base-out");
    document.documentElement.style.removeProperty("--dur-fast");
  });

  it("opens and shuts a panel without leaving is-closing behind", () => {
    const el = document.createElement("div");
    el.hidden = true;
    openPanel(el);
    expect(el.hidden).toBe(false);
    expect(isPanelClosing(el)).toBe(false);
    shutPanel(el);
    expect(el.hidden).toBe(true);
    expect(el.classList.contains("is-closing")).toBe(false);
  });

  it("closes immediately when --dur-base-out is 0 (reduced motion)", () => {
    document.documentElement.style.setProperty("--dur-base-out", "0ms");
    const el = document.createElement("div");
    openPanel(el);
    const then = vi.fn();
    closePanel(el, then);
    expect(el.hidden).toBe(true);
    expect(then).toHaveBeenCalledOnce();
    expect(isPanelClosing(el)).toBe(false);
  });

  it("paints body content synchronously during a soft swap", () => {
    document.documentElement.style.setProperty("--dur-fast", "150ms");
    const body = document.createElement("div");
    let painted = false;
    swapPanelBody(body, () => {
      painted = true;
      body.textContent = "ready";
    });
    expect(painted).toBe(true);
    expect(body.textContent).toBe("ready");
    expect(body.classList.contains("is-switching")).toBe(true);
  });
});
