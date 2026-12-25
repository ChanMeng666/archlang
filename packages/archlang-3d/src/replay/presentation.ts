/** Optional settled-scene controls. The caller supplies the interactive frame clock. */
import {
  type DirectionalLight,
  type Group,
  type Mesh,
  type OrthographicCamera,
  type PerspectiveCamera,
  Raycaster,
  type Scene,
  type Vector3,
  type WebGLRenderer,
} from "three";
import type { Mesh3D } from "../mesh/types.js";
import type { Storey } from "../scene3d/build.js";
import type { Level } from "../scene3d/types.js";
import { motionBatches } from "./batches.js";
import { doorLeaves } from "./leaves.js";
import { lighting, type Daylight } from "./lighting.js";
import type { ReplayNode } from "./payload.js";
import type { ViewState } from "./mount.js";
import { aimRay } from "./pick.js";
import type { WalkPose } from "./walk.js";

export interface PresentationOptions {
  mesh: Mesh3D;
  levels: Level[];
  storeys?: Storey[];
  reduced: () => boolean;
}
export interface Presentation {
  orbit(state: ViewState): Extract<ViewState, { camera: "free" }> | undefined;
  light(options: Daylight): void;
  automatic(enabled: boolean): void;
  toggle(x: number, y: number): string | undefined;
  blocked(from: WalkPose, to: WalkPose): boolean;
  snapshot(longEdge: 1920 | 3840): Promise<Blob>;
}

export function presentation(
  opts: PresentationOptions,
  renderer: WebGLRenderer,
  scene: Scene,
  camera: PerspectiveCamera,
  key: DirectionalLight,
  fill: DirectionalLight,
  solids: Mesh[],
  groups: Map<string, { g: Group }>,
  nodes: ReplayNode[],
  mid: Vector3,
  radius: number,
  ground: Mesh | undefined,
  redraw: () => void,
  enabled: () => boolean,
  orbit: Presentation["orbit"],
) {
  let batches: ReturnType<typeof motionBatches> | undefined;
  let mode: Daylight["mode"] = "Architectural";
  const leaves = doorLeaves(opts.mesh, opts.levels, groups, opts.storeys);
  const rig = lighting(renderer, scene, key, fill, solids, nodes, mid, radius, ground);
  const ray = new Raycaster();
  let automatic = true;
  let frame = 0,
    pending = 0;
  let last: number | undefined;
  let step = 0;
  let disposed = false;
  let painted = false;
  function tick(now: number) {
    frame = 0;
    step = last === undefined ? 16 : Math.min(100, Math.max(0, now - last));
    last = now;
    // Camera and animation callbacks can arrive in either order. If the
    // camera has already painted, consume this step on its next update.
    if (painted) {
      painted = false;
      frame = requestAnimationFrame(tick);
    } else {
      pending = window.setTimeout(() => {
        if (!disposed) redraw();
      }, 0);
    }
  }
  const control: Presentation = {
    orbit,
    light(settings) {
      if (mode !== settings.mode) {
        batches?.dispose();
        batches = undefined;
        mode = settings.mode;
      }
      rig.configure(settings);
      redraw();
    },
    automatic(value) {
      if (value === automatic) return;
      automatic = value;
      leaves.reset();
      redraw();
    },
    blocked: (from, to) => leaves.blocked(from, to, automatic),
    toggle(x, y) {
      if (disposed || !enabled()) return;
      aimRay(ray, camera, x, y);
      const first = ray.intersectObjects(
        solids.filter((m) => m.visible && m.parent?.visible),
        false,
      )[0];
      if (!first) return;
      const result = leaves.toggle(first.object.parent!.name);
      if (result) redraw();
      return result;
    },
    async snapshot(longEdge) {
      if (disposed || !enabled()) throw new Error("Finish the replay first.");
      // Said as what it is: without this the size check below fails and blames the picture's size.
      if (renderer.getContext().isContextLost())
        throw new Error("The 3D preview is paused: its WebGL context is lost.");
      const canvas = renderer.domElement;
      const { width, height } = canvas;
      const ratio = longEdge / Math.max(1, camera.aspect);
      const w = Math.round(ratio * camera.aspect),
        h = Math.round(ratio);
      if (Math.max(w, h) > renderer.capabilities.maxTextureSize) throw new Error("Try a smaller picture.");
      try {
        renderer.setSize(w, h, false);
        rig.draw(camera);
        if (
          renderer.getContext().isContextLost() ||
          renderer.getContext().drawingBufferWidth !== w ||
          renderer.getContext().drawingBufferHeight !== h
        )
          throw new Error("Picture too large.");
        // toBlob snapshots synchronously. Restore the drawing buffer before the next animation frame.
        return new Promise<Blob>((resolve, reject) =>
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG unavailable."))), "image/png"),
        );
      } finally {
        renderer.setSize(width, height, false);
      }
    },
  };
  return {
    control,
    invalidate() {
      renderer.shadowMap.needsUpdate = true;
    },
    paint(
      cam: OrthographicCamera | PerspectiveCamera,
      pose: WalkPose | undefined,
      movingCamera: boolean,
      allStoreys: boolean,
    ) {
      clearTimeout(pending);
      const dt = opts.reduced() || !enabled() ? 2000 : step;
      step = 0;
      const { moving, changed } = leaves.update(pose, automatic, enabled(), dt);
      if (changed) renderer.shadowMap.needsUpdate = true;
      const adapting = rig.animate(!!pose, dt);
      if (movingCamera && allStoreys && enabled()) {
        batches ??= motionBatches(scene, groups, nodes);
        batches.show(true);
        try {
          rig.draw(cam, true);
        } finally {
          batches.show(false);
        }
      } else rig.draw(cam, movingCamera);
      if (!moving && !adapting) {
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
        last = undefined;
      } else if (!frame) {
        painted = false;
        frame = requestAnimationFrame(tick);
      } else painted = true;
    },
    dispose() {
      disposed = true;
      clearTimeout(pending);
      cancelAnimationFrame(frame);
      batches?.dispose();
      rig.dispose();
    },
  };
}
