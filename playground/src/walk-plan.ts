/** Place or locate a visitor in the drawing's own millimetre coordinates, including pan and zoom. */
import type { Ring3, WalkFloor, WalkPose } from "@chanmeng666/archlang-3d";

export const ringPath = (ring: Ring3) => "M" + ring.map(([x, y]) => `${x / 1000},${y / 1000}`).join("L") + "Z";

/** Once on showing a storey, never on a marker update. Fit the actual mesh tops, including
 * any cuts, without changing the extent the route search uses. */
export function mapFloor(floor: WalkFloor) {
  const { x, z, width, depth } = floor.extent;
  let left = x,
    top = z,
    right = x + width,
    bottom = z + depth;
  let outdoor = "";
  for (const ring of floor.outdoorFaces?.() ?? []) {
    outdoor += ringPath(ring);
    for (const [u, v] of ring) {
      left = Math.min(left, u / 1000);
      top = Math.min(top, v / 1000);
      right = Math.max(right, u / 1000);
      bottom = Math.max(bottom, v / 1000);
    }
  }
  const omitted = floor.outdoorOmission?.();
  if (omitted) {
    left = Math.min(left, omitted.left / 1000);
    top = Math.min(top, omitted.near / 1000);
    right = Math.max(right, omitted.right / 1000);
    bottom = Math.max(bottom, omitted.far / 1000);
  }
  return {
    outdoor,
    ...(omitted ? { incomplete: true } : {}),
    extent: { x: left, z: top, width: right - left, depth: bottom - top },
  };
}

export interface Entry {
  level: number | null;
  x: number;
  z: number;
  yaw?: number;
}
const svg = () => document.querySelector<SVGSVGElement>("#preview .pz-stage > svg");

function mark(plan: SVGSVGElement, x: number, z: number, yaw: number) {
  const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
  const arrow = document.createElementNS(group.namespaceURI, "path");
  const scale = 1 / Math.max(0.00001, Math.abs(plan.getScreenCTM()?.a ?? 1));
  group.setAttribute("transform", `translate(${x} ${z}) rotate(${(yaw * 180) / Math.PI}) scale(${scale})`);
  group.setAttribute("pointer-events", "none");
  group.setAttribute("aria-label", "Walk position and direction");
  group.classList.add("walk-on-plan");
  arrow.setAttribute("d", "M0 -16L10 11L0 7L-10 11Z");
  arrow.setAttribute("stroke", "white");
  arrow.setAttribute("stroke-width", "2");
  arrow.setAttribute("stroke-linejoin", "round");
  arrow.setAttribute("fill", "var(--redline)");
  group.append(arrow);
  plan.append(group);
  return group;
}

export function locate(pose?: WalkPose) {
  const plan = svg();
  if (!plan) return;
  plan.querySelector(".walk-on-plan")?.remove();
  if (pose) mark(plan, pose.position[0], pose.position[2], pose.yaw);
}

let abort: (() => void) | undefined;
export function placeVisitor(button: HTMLElement, level: number | null, enter: (entry: Entry) => void) {
  if (abort) return abort();
  const plan = svg();
  if (!plan) return;
  const box = plan.closest<HTMLElement>(".pz-viewport")!;
  const hint = document.createElement("span");
  hint.className = "walk-plan-tip";
  hint.textContent = "Pick open floor · Drag to face a direction · Esc to cancel";
  hint.setAttribute("role", "status");
  box.append(hint);
  const listeners = new AbortController();
  const options = { capture: true, signal: listeners.signal };
  let placed: SVGGElement | undefined;
  let drag: { id: number; pt: DOMPoint; entry: Entry } | undefined;
  function cancel() {
    listeners.abort();
    placed?.remove();
    hint.remove();
    button.setAttribute("aria-pressed", "false");
    abort = undefined;
  }
  abort = cancel;
  button.setAttribute("aria-pressed", "true");
  const point = (e: PointerEvent) => new DOMPoint(e.clientX, e.clientY).matrixTransform(plan.getScreenCTM()!.inverse());
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        cancel();
      }
    },
    options,
  );
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (!box.contains(e.target as Node) && e.target !== button) cancel();
    },
    options,
  );
  window.addEventListener("blur", cancel, options);
  box.addEventListener(
    "pointerdown",
    (e) => {
      if (!plan.isConnected || !plan.getScreenCTM()) return cancel();
      if ((e.target as Element).closest(".pz-toolbar,.knobs,.room-card,.checks,.knobs-tip")) return cancel();
      e.stopImmediatePropagation();
      e.preventDefault();
      if (drag || e.button !== 0) return;
      box.setPointerCapture(e.pointerId);
      const pt = point(e);
      drag = { id: e.pointerId, pt, entry: { level, x: pt.x, z: pt.y } };
      placed = mark(plan, pt.x, pt.y, 0);
    },
    options,
  );
  box.addEventListener(
    "pointermove",
    (e) => {
      e.stopImmediatePropagation();
      if (!drag || e.pointerId !== drag.id) return;
      const p = point(e),
        dx = p.x - drag.pt.x,
        dz = p.y - drag.pt.y;
      if (Math.hypot(dx, dz) * Math.abs(plan.getScreenCTM()!.a) < 5) return;
      drag.entry.yaw = Math.atan2(dx, -dz);
      placed?.remove();
      placed = mark(plan, drag.pt.x, drag.pt.y, drag.entry.yaw);
    },
    options,
  );
  box.addEventListener("pointercancel", cancel, options);
  box.addEventListener(
    "pointerup",
    (e) => {
      if (e.pointerId !== drag?.id) return;
      e.stopImmediatePropagation();
      const entry = drag.entry;
      cancel();
      if (plan.isConnected) enter(entry);
    },
    options,
  );
}
