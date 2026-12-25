/** Canvas-aligned annotations, in CSS pixels. Reproject on each painted camera frame. */
import type { Box, Vec3 } from "@chanmeng666/archlang-3d";
import type { Sample, Section, ViewControl } from "@chanmeng666/archlang-3d/browser";
import { distance, mm } from "./inspect-data.js";
import type { Finding } from "./inspect-checks.js";
import { prosePlain } from "./prose.js";

type XY = [number, number];
const ns = "http://www.w3.org/2000/svg";
export function inspectOverlay(stage: HTMLElement, canvas: HTMLCanvasElement, move: (at: number) => void) {
  const layer = document.createElement("div");
  layer.className = "inspect-overlay";
  const drawing = document.createElementNS(ns, "svg");
  const label = document.createElement("span");
  label.className = "measure-label";
  const control = document.createElement("button");
  control.type = "button";
  control.className = "cut-handle";
  control.textContent = "↕";
  control.title = "Drag section plane";
  control.setAttribute("aria-label", control.title);
  const pins = document.createElement("div");
  layer.append(drawing, label, control, pins);
  stage.append(layer);
  const position = (el: HTMLElement, [x, y]: XY) => {
    el.style.left = x + "px";
    el.style.top = y + "px";
  };
  const vertex = (p: XY, hover = false) => {
    const el = document.createElementNS(ns, "circle");
    el.setAttribute("cx", String(p[0]));
    el.setAttribute("cy", String(p[1]));
    el.setAttribute("r", hover ? "6" : "4");
    drawing.append(el);
  };
  const path = (pts: XY[], plane = false) => {
    const el = document.createElementNS(ns, plane ? "polygon" : "polyline");
    el.setAttribute("points", pts.map((p) => p.join(",")).join(" "));
    drawing.append(el);
  };
  let delta: XY = [0, 0],
    start: { id: number; x: number; y: number; at: number; delta: XY } | undefined;
  let section: Section | undefined;
  control.addEventListener("pointerdown", (e) => {
    if (!section || e.button !== 0) return;
    control.setPointerCapture(e.pointerId);
    start = { id: e.pointerId, x: e.clientX, y: e.clientY, at: section.at, delta };
  });
  control.addEventListener("lostpointercapture", () => {
    start = undefined;
  });
  control.addEventListener("pointermove", (e) => {
    if (!start || start.id !== e.pointerId) return;
    const [dx, dy] = start.delta;
    move(start.at + ((e.clientX - start.x) * dx + (e.clientY - start.y) * dy) / (dx * dx + dy * dy));
  });
  control.addEventListener("keydown", (e) => {
    if (!section || !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    move(section.at + (e.key === "ArrowUp" || e.key === "ArrowRight" ? 1 : -1) * (e.shiftKey ? 100 : 10));
  });

  let markers: { btn: HTMLButtonElement; point: Vec3 }[] = [];
  function mark(issues: Finding[], chosen: Finding | undefined, focus: (f: Finding) => void) {
    pins.replaceChildren();
    markers = [];
    issues.forEach((f, i) => {
      if (!f.items.length) return;
      const point = f.items[0].anchor;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = String(i + 1);
      btn.title = f.code + " · " + prosePlain(f.message);
      btn.setAttribute("aria-label", "Locate finding " + (i + 1) + " · L" + f.level);
      btn.setAttribute("aria-pressed", String(chosen === f));
      btn.onclick = () => focus(f);
      pins.append(btn);
      markers.push({ btn, point });
    });
  }
  function paint(view: ViewControl, box: Box, samples: Sample[], hover?: Sample, cut?: Section) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    function project(p: Vec3): XY | undefined {
      const q = view.project(p);
      return q ? [q[0] * w, q[1] * h] : undefined;
    }
    section = cut;
    drawing.replaceChildren();
    label.hidden = true;
    control.hidden = true;
    // A single element may have several warnings. Offset colliding badges and
    // retain a leader to their shared location. All remain accessible in the list.
    const occupied = new Set<string>();
    for (const { btn, point } of markers) {
      const at = project(point);
      btn.hidden = true;
      if (!at || at[0] < 0 || at[0] > w || at[1] < 0 || at[1] > h) continue;
      for (const offset of [0, 1, -1, 2, -2, 3, -3]) {
        const x = Math.max(16, Math.min(w - 16, at[0] + offset * 32)),
          y = Math.max(16, Math.min(h - 16, at[1]));
        const key = Math.floor(x / 31) + "," + Math.floor(y / 31);
        if (occupied.has(key)) continue;
        occupied.add(key);
        if (offset) path([at, [x, y]]);
        btn.hidden = false;
        position(btn, [x, y]);
        break;
      }
    }
    if (cut) {
      const k = cut.axis,
        u = (k + 1) % 3,
        v = (k + 2) % 3;
      const axis = (at: number): Vec3 => box.lo.map((n, i) => (i === k ? at : (n + box.hi[i]) / 2)) as Vec3;
      const pts: XY[] = [];
      for (const [a, b] of [
        [0, 0],
        [0, 1],
        [1, 1],
        [1, 0],
      ]) {
        const point = axis(cut.at);
        point[u] = (a ? box.hi : box.lo)[u];
        point[v] = (b ? box.hi : box.lo)[v];
        const xy = project(point);
        if (xy) pts.push(xy);
      }
      if (pts.length === 4) path(pts, true);
      const a = project(axis(cut.at)),
        b = project(axis(cut.at + 100));
      if (a && b) {
        delta = [(b[0] - a[0]) / 100, (b[1] - a[1]) / 100];
        if (Math.hypot(...delta) < 0.004) delta = [0, -h / (box.hi[k] - box.lo[k])];
        control.textContent = Math.abs(delta[0]) > Math.abs(delta[1]) ? "↔" : "↕";
        control.hidden = false;
        position(control, [Math.max(18, Math.min(w - 18, a[0])), Math.max(18, Math.min(h - 18, a[1]))]);
      }
    }
    const first = samples[0] ?? hover;
    const end = samples[1]?.point ?? first?.opposite ?? hover?.point;
    if (!first) return;
    const a = project(first.point),
      b = end && project(end);
    if (!a) return;
    const line = end && b && end !== first.point;
    if (line) path([a, b]);
    vertex(a, samples.length === 0);
    if (line) vertex(b, !samples[1]);
    label.hidden = false;
    label.textContent = line ? mm(distance(first.point, end).total) : first.snap;
    if (hover && samples.length === 1 && !first.opposite) label.textContent += " · " + hover.snap;
    position(label, [
      Math.max(60, Math.min(w - 60, line ? (a[0] + b[0]) / 2 : a[0])),
      Math.max(32, line ? (a[1] + b[1]) / 2 : a[1]),
    ]);
  }
  return { paint, mark };
}
