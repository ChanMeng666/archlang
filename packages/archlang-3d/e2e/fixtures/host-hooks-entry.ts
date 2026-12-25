/**
 * A bare host page's script for `e2e/host-hooks.e2e.ts` (card RM9.14) and
 * `e2e/opening-visible.e2e.ts` (card RM9.225): `mountReplay` on a canvas through the options a host
 * has, its handle on `window`. The page also keeps hold of the WebGL context the mount makes, which
 * no host is given, only so the test can take it away (`WEBGL_lose_context`) as a browser does, or
 * refuse to make one (`__noWebgl`), and can seed one material fault (`__clearMaterial`). Bundled with
 * three.js by `bundleViewer`.
 */
import { type Material, Mesh, Scene } from "three";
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
    /** Set: the page has no WebGL, as a browser with it turned off or a blocked GPU has none. */
    __noWebgl?: boolean;
    /**
     * A seeded material fault: the node of this key is built as ever (its triangles, its place in
     * every list) and its translucent material is fully clear, so it is drawn and adds nothing.
     */
    __clearMaterial?: string;
    /** How many materials the fault above cleared in the last mount. */
    __cleared: number;
    /** Keep the canvas's pixels under `name`. */
    __keep: (name: string) => void;
    /** The canvas against the pixels kept under `name`: how many differ, and the widest channel gap. */
    __differ: (name: string) => { pixels: number; maxDelta: number };
  }
}

// The mount's own WebGL canvas is never in the page: the extension is taken where it is made.
let ext: LoseContext | null = null;
const getContext = HTMLCanvasElement.prototype.getContext;
HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
  if (window.__noWebgl && String(args[0]).startsWith("webgl")) return null;
  const made = (getContext as (...a: unknown[]) => unknown).apply(this, args);
  if (String(args[0]).startsWith("webgl") && made)
    ext = (made as WebGLRenderingContext).getExtension("WEBGL_lose_context") as LoseContext | null;
  return made;
} as typeof getContext;

// The mount adds each node to its scene as a group named by the node's key, its meshes inside.
const add = Scene.prototype.add;
Scene.prototype.add = function (this: Scene, ...objects) {
  for (const group of objects) {
    if (!window.__clearMaterial || group.name !== window.__clearMaterial) continue;
    group.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      for (const m of [o.material].flat() as Material[]) {
        if (!m.transparent) continue;
        m.opacity = 0;
        window.__cleared += 1;
      }
    });
  }
  return add.apply(this, objects);
} as typeof add;
window.__cleared = 0;

const pixels = (): Uint8ClampedArray => {
  const canvas = document.getElementById("c") as HTMLCanvasElement;
  return (canvas.getContext("2d") as CanvasRenderingContext2D).getImageData(0, 0, canvas.width, canvas.height).data;
};
const kept = new Map<string, Uint8ClampedArray>();
window.__keep = (name) => {
  kept.set(name, pixels());
};
window.__differ = (name) => {
  const a = kept.get(name);
  const b = pixels();
  if (!a || a.length !== b.length) return { pixels: b.length / 4, maxDelta: 255 };
  let count = 0;
  let maxDelta = 0;
  for (let i = 0; i < a.length; i += 4) {
    let d = 0;
    for (let k = 0; k < 4; k++) d = Math.max(d, Math.abs((a[i + k] as number) - (b[i + k] as number)));
    if (d > 0) count++;
    if (d > maxDelta) maxDelta = d;
  }
  return { pixels: count, maxDelta };
};

window.__heard = [];
window.__lose = () => ext?.loseContext();
window.__giveBack = () => ext?.restoreContext();
window.__host = async (p, interactive, studio) => {
  window.__hosted?.dispose();
  window.__heard = [];
  window.__cleared = 0;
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
