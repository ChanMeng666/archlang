/** Picking for the settled preview. Only unoccluded, supported floor can be a target. */
import type { WalkFloor, WalkPose } from "@chanmeng666/archlang-3d";
import type { ViewControl } from "@chanmeng666/archlang-3d/browser";

export function walkPicking(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  view: () => ViewControl | undefined,
  floors: () => WalkFloor[],
  visitor: () => WalkPose | undefined,
  select: (pose: WalkPose, jump: boolean) => void,
  invalid: () => void,
  toggle: (x: number, y: number) => boolean,
) {
  const overlay = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  overlay.classList.add("walk-destination");
  overlay.setAttribute("aria-hidden", "true");
  const ring = document.createElementNS(overlay.namespaceURI, "polygon");
  overlay.append(ring);
  stage.append(overlay);
  let hover = 0;
  function clear() {
    cancelAnimationFrame(hover);
    hover = 0;
    ring.removeAttribute("points");
  }
  function pick(clientX: number, clientY: number, show: boolean) {
    const camera = view();
    const pose = visitor();
    if (!camera || (!pose && show)) return;
    const box = canvas.getBoundingClientRect();
    const locked = document.pointerLockElement === canvas;
    const point = camera.floorAt(
      locked ? 0.5 : (clientX - box.x) / box.width,
      locked ? 0.5 : (clientY - box.y) / box.height,
    );
    if (!point) return;
    const [x, y, z] = point;
    const floor = floors().find((f) => Math.abs(f.level.elevation / 1000 - y) < 15);
    if (!floor) return;
    const room = floor.roomAt(point);
    const yaw = pose?.yaw ?? floor.stops.find((s) => s.room === room)?.pose.yaw ?? 0;
    const next = floor.place(x, z, yaw, pose?.pitch ?? -0.16);
    if (!next) return;
    if (show) {
      const points = [];
      for (let i = 0; i < 32; i++) {
        const t = (i * Math.PI) / 16;
        const p = camera.project([x + Math.cos(t) * 145, y, z + Math.sin(t) * 145]);
        if (!p) return;
        points.push(p[0] * box.width + "," + p[1] * box.height);
      }
      ring.setAttribute("points", points.join(" "));
    }
    return next;
  }
  let down: { id: number; x: number; y: number } | undefined;
  let previous: { x: number; y: number; time: number; pose?: WalkPose } | undefined;
  canvas.addEventListener("pointerdown", (e) => {
    clear();
    if (stage.hasAttribute("data-inspect")) {
      down = previous = undefined;
      return;
    }
    down = e.isPrimary && e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY } : undefined;
  });
  canvas.addEventListener("pointermove", (e) => {
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) down = undefined;
    clear();
    if (
      !visitor() ||
      e.buttons ||
      e.pointerType === "touch" ||
      document.pointerLockElement === canvas ||
      stage.hasAttribute("data-routing")
    )
      return;
    hover = requestAnimationFrame(() => pick(e.clientX, e.clientY, true));
  });
  canvas.addEventListener("pointerleave", clear);
  canvas.addEventListener("pointercancel", () => {
    down = undefined;
  });
  canvas.addEventListener("pointerup", (e) => {
    if (!down || down.id !== e.pointerId) return;
    down = undefined;
    const x = e.clientX,
      y = e.clientY,
      time = e.timeStamp;
    const double = previous && time - previous.time < 380 && Math.hypot(x - previous.x, y - previous.y) < 16;
    const pose = visitor();
    const box = canvas.getBoundingClientRect();
    const lock = document.pointerLockElement === canvas;
    if (toggle(lock ? 0.5 : (x - box.left) / box.width, lock ? 0.5 : (y - box.top) / box.height)) {
      previous = undefined;
      return;
    }
    const target = double && previous?.pose ? previous.pose : pose || double ? pick(x, y, false) : undefined;
    previous = double ? undefined : { x, y, time, pose: target };
    if (target) select(target, !!double);
    else if (pose || double) invalid();
  });
  return {
    clear,
    reset() {
      clear();
      down = previous = undefined;
    },
  };
}
