/**
 * A bare host page's script for `e2e/host-hooks.e2e.ts` (card RM9.14): `mountReplay` on a canvas
 * through the options a host has, its handle on `window`. The page also keeps hold of the WebGL
 * context the mount makes, which no host is given, only so the test can take it away
 * (`WEBGL_lose_context`) as a browser does. Bundled with three.js by `bundleViewer`.
 */
import { mountReplay, type ReplayHandle, type ReplayPayload } from "../../src/replay/mount.js";
import type { PresentationOptions } from "../../src/replay/presentation.js";

interface LoseContext {
  loseContext: () => void;
  restoreContext: () => void;
}

declare global {
  interface Window {
    /** `studio`: also the settled scene's lighting (shadows, an ambient pass), which owns GPU targets. */
    __host: (p: ReplayPayload, interactive: boolean, studio?: Omit<PresentationOptions, "reduced">) => Promise<void>;
    __hosted?: ReplayHandle;
    /** What the host heard, in order. */
    __heard: string[];
    /** The frame's hash as it stood inside `onContextRestored`: the handle has drawn by then. */
    __restoredHash?: Promise<string>;
    __lose: () => void;
    __giveBack: () => void;
  }
}

// The mount's own WebGL canvas is never in the page: the extension is taken where it is made.
let ext: LoseContext | null = null;
const getContext = HTMLCanvasElement.prototype.getContext;
HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
  const made = (getContext as (...a: unknown[]) => unknown).apply(this, args);
  if (String(args[0]).startsWith("webgl") && made)
    ext = (made as WebGLRenderingContext).getExtension("WEBGL_lose_context") as LoseContext | null;
  return made;
} as typeof getContext;

window.__heard = [];
window.__lose = () => ext?.loseContext();
window.__giveBack = () => ext?.restoreContext();
window.__host = async (p, interactive, studio) => {
  window.__hosted?.dispose();
  window.__heard = [];
  window.__restoredHash = undefined;
  const canvas = document.getElementById("c") as HTMLCanvasElement;
  const handle = mountReplay(canvas, p, undefined, {
    interactive,
    ...(studio ? { presentation: { ...studio, reduced: () => true } } : {}),
    onTake: () => window.__heard.push("take"),
    onContextLost: () => window.__heard.push(`lost:${handle.contextLost}`),
    onContextRestored: () => {
      window.__heard.push(`restored:${handle.contextLost}`);
      window.__restoredHash = handle.frameHash();
    },
  });
  window.__hosted = handle;
  await handle.ready;
};
