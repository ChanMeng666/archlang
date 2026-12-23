/**
 * A bare host page's script for `../site-depth.e2e.ts`: `mountReplay` on a canvas, and the colour the page
 * shows at given points of the plan from a given camera. Bundled with three.js by `bundleViewer`.
 */
import { mountReplay, type ReplayHandle, type ReplayPayload, type ViewState } from "../../src/replay/mount.js";
import type { Vec3 } from "../../src/replay/camera.js";

declare global {
  interface Window {
    __mountSite: (p: ReplayPayload) => void;
    /** The pixel (`r,g,b`) at each point from `state`, or from the end frame without one; `null` out of the picture. */
    __coloursFrom: (state: ViewState | null, points: Vec3[]) => Array<string | null>;
  }
}

let handle: ReplayHandle | undefined;
const canvas = (): HTMLCanvasElement => document.getElementById("c") as HTMLCanvasElement;

window.__mountSite = (p) => {
  handle?.dispose();
  handle = mountReplay(canvas(), p, undefined, { interactive: true });
};

window.__coloursFrom = (state, points) => {
  const view = handle?.view;
  if (!handle || !view) throw new Error("nothing mounted");
  handle.seek(1);
  if (state) {
    view.restore(state);
    view.at(1);
  }
  const { width, height } = canvas();
  const ctx = canvas().getContext("2d") as CanvasRenderingContext2D;
  return points.map((point) => {
    const at = view.project(point);
    if (!at || at.some((v) => v < 0.01 || v > 0.99)) return null;
    const [r, g, b] = ctx.getImageData(Math.floor(at[0] * width), Math.floor(at[1] * height), 1, 1).data;
    return `${r},${g},${b}`;
  });
};
