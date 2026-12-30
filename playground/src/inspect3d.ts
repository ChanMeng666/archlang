/** A workbench beside the settled preview. Keep all edits local to this view. */
import type { NodeKind, Warning3D } from "@chanmeng666/archlang-3d";
import type { Inspection, Sample, Section, ViewControl } from "@chanmeng666/archlang-3d/browser";
import { atSource, bounds, type Catalogue, distance, type Element3d, mm, type Span } from "./inspect-data.js";
import type { Finding } from "./inspect-checks.js";
import { inspectOverlay } from "./inspect-overlay.js";
import { editorSelection } from "./mark-span.js";
import { closePanel, openPanel, shutPanel, swapPanelBody } from "./panel-motion.js";
import { proseHtml } from "./prose.js";
import { icon, iconButton } from "./stage3d.js";
import "./styles/inspect.css";

const AXIS_CUT = [
  { name: "Across", cue: "Vertical · X", detail: "Vertical cut across the plan", short: "Across · plan X" },
  { name: "Height", cue: "Through floors", detail: "Horizontal cut through the building", short: "Height · elevation" },
  { name: "Along", cue: "Vertical · Y", detail: "Vertical cut along the plan", short: "Along · plan Y" },
] as const;

const tools = {
  Select: "M4 3l16 9-7 2-2 7z",
  Measure: "M3 15L15 3l6 6L9 21zM12 6l3 3M9 9l2 2M6 12l3 3",
  Section: "M4 4h16v16H4zM1 12h22M8 20l8-8M14 20l6-6M4 18l6-6",
  Layers: "M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
  Checks: "M12 2L2 21h20zM12 9v5M12 17v.2",
};
type Tool = keyof typeof tools;
type Method = Parameters<Inspection["pick"]>[2];
interface Binding {
  source: string;
  view: ViewControl;
  api: Inspection;
  multiple: boolean;
  warnings: Warning3D[];
  read: () => Catalogue;
}
export interface InspectLinks {
  source: (text: string, span: Span) => void;
  plan: (level: number) => void;
}
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", cls = "") {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function button(text: string, act: () => void, cls = "") {
  const b = el("button", text, cls);
  b.type = "button";
  b.onclick = act;
  return b;
}
function group(...nodes: HTMLElement[]) {
  const div = el("div", "", "inspect-row");
  div.append(...nodes);
  return div;
}
const pressed = (btn: HTMLButtonElement, on: boolean) => btn.setAttribute("aria-pressed", String(on));
const nameOf = (e: Element3d) => "L" + e.level + " · " + e.title + " · " + e.id;
const layerNames: Record<NodeKind, string> = {
  wall: "Walls",
  floor: "Room floors",
  roof: "Roofs",
  slab: "Slabs",
  column: "Columns",
  door: "Doors",
  opening: "Openings",
  window: "Windows",
  furniture: "Furniture",
  stair: "Stairs",
  fence: "Fences",
  outdoor: "Outdoor",
};
export function inspectionDock(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  foot: HTMLElement,
  links: InspectLinks,
  settle: () => void,
) {
  const launch = button("Inspect", () => (active ? close(true) : open()), "p3d-btn inspect-launch");
  launch.disabled = true;
  launch.title = "Inspect elements, measure and cut the building";
  launch.setAttribute("aria-expanded", "false");
  launch.setAttribute("aria-controls", "inspect-dock");
  foot.insertBefore(launch, foot.querySelector(".p3d-lead"));
  const panel = el("aside", "", "inspect-dock");
  panel.id = "inspect-dock";
  panel.setAttribute("aria-label", "3D inspection");
  panel.hidden = true;
  const { button: closeBtn } = iconButton("Close inspection", "M6 6l12 12M18 6L6 18");
  closeBtn.classList.add("inspect-close");
  closeBtn.onclick = () => close(true);
  const resetBtn = button("Clear", reset, "inspect-reset");
  resetBtn.title = "Clear inspection picks, measures and the cut; reset the camera";
  resetBtn.setAttribute("aria-label", "Clear inspection");
  const header = group(el("strong", "Inspect"), resetBtn, closeBtn);
  const nav = el("div", "", "inspect-nav");
  const tabs = new Map<Tool, HTMLButtonElement>();
  for (const tool of Object.keys(tools) as Tool[]) {
    const btn = button(tool, () => switchTo(tool));
    btn.prepend(icon(tools[tool]).svg);
    tabs.set(tool, btn);
    nav.append(btn);
  }
  const content = el("div", "", "inspect-content");
  panel.append(header, nav, content);
  const overlay = inspectOverlay(stage, canvas, move);
  stage.append(panel);
  let binding: Binding | undefined, data: Catalogue | undefined;
  let active = false,
    tool: Tool = "Select",
    selected: Element3d[] = [],
    levelLimit: number | undefined;
  const off = new Set<NodeKind>(["roof"]);
  const individual = new Set<Element3d>();
  let cut: Section | undefined,
    method: Method = "snap",
    samples: Sample[] = [],
    hover: Sample | undefined;
  let findings: Finding[] | undefined,
    chosen: Finding | undefined,
    loading = false,
    failed = false;
  let hoverFrame = 0,
    cutFrame = 0;
  let range: HTMLInputElement, value: HTMLInputElement;
  let readout: HTMLElement | undefined;
  let drag: { x: number; y: number; id: number } | undefined;
  let focusFrame = 0;
  function paint() {
    if (!active || !binding || !data) return;
    overlay.paint(
      binding.view,
      data.box,
      tool === "Measure" ? samples : [],
      hover,
      tool === "Section" ? cut : undefined,
    );
  }
  function hidden(e: Element3d) {
    return off.has(e.kind) || individual.has(e) || (levelLimit !== undefined && e.level > levelLimit);
  }
  function apply() {
    if (!binding || !data || !active) return;
    binding.api.apply({
      section: cut,
      selected: new Set(selected.flatMap((e) => e.keys)),
      hidden: new Set(data.elements.filter(hidden).flatMap((e) => e.keys)),
    });
  }
  function clear() {
    cancelAnimationFrame(hoverFrame);
    cancelAnimationFrame(cutFrame);
    cancelAnimationFrame(focusFrame);
    hover = undefined;
    drag = undefined;
    samples = [];
    selected = [];
    cut = undefined;
    levelLimit = undefined;
    chosen = undefined;
    individual.clear();
    off.clear();
    off.add("roof");
  }
  function reset() {
    clear();
    apply();
    binding?.view.reset();
    render();
  }
  function teardown(immediate: boolean, focus = false) {
    if (!active && panel.hidden) return;
    active = false;
    clear();
    launch.setAttribute("aria-expanded", "false");
    overlay.mark([], undefined, focusFinding);
    binding?.api.apply();
    const done = () => {
      stage.removeAttribute("data-inspect");
      content.replaceChildren();
      if (focus) launch.focus({ preventScroll: true });
    };
    if (immediate) {
      shutPanel(panel);
      done();
      return;
    }
    closePanel(panel, done);
  }
  function close(focus = false) {
    teardown(false, focus);
  }
  function open(focusSelect = true) {
    if (!binding || stage.hasAttribute("data-walk") || stage.hasAttribute("data-lost")) return;
    settle();
    data ??= binding.read();
    active = true;
    stage.setAttribute("data-inspect", "");
    openPanel(panel);
    launch.setAttribute("aria-expanded", "true");
    switchTo("Select");
    apply();
    if (focusSelect) tabs.get("Select")?.focus({ preventScroll: true });
  }
  function switchTo(next: Tool) {
    cancelAnimationFrame(hoverFrame);
    hover = undefined;
    tool = next;
    render();
  }
  function focus(items: Element3d[]) {
    if (!items.length || !data) return;
    selected = items;
    const top = Math.max(...items.map((e) => e.level));
    levelLimit = data.elements.some((e) => e.level > top) ? top : undefined;
    cut = undefined;
    off.add("roof");
    for (const e of items) {
      off.delete(e.kind);
      individual.delete(e);
    }
    apply();
    render();
    cancelAnimationFrame(focusFrame);
    focusFrame = requestAnimationFrame(() => {
      if (active) binding?.api.focus(bounds(items));
    });
  }
  function source(span: Span) {
    if (!binding) return;
    const selection = editorSelection(binding.source, span);
    links.source(selection.text, selection.span);
  }
  function fill() {
    if (!data || !active) return;
    content.replaceChildren();
    content.scrollTop = 0;
    readout = undefined;
    if (levelLimit !== undefined) {
      content.append(
        button(
          "Through L" + levelLimit + " · Show levels above",
          () => {
            levelLimit = undefined;
            apply();
            render();
          },
          "inspect-scope",
        ),
      );
    }
    if (tool === "Select") properties();
    if (tool === "Measure") measure();
    if (tool === "Section") section();
    if (tool === "Layers") layers();
    if (tool === "Checks") checks();
  }
  function render() {
    if (!data || !active) return;
    for (const [key, b] of tabs) pressed(b, key === tool);
    swapPanelBody(content, fill);
    overlay.mark(tool === "Checks" ? (findings ?? []) : [], chosen, focusFinding);
    paint();
  }
  function properties() {
    const list = el("select");
    list.setAttribute("aria-label", "Inspect an element");
    list.append(new Option("Choose an element…", ""));
    for (const [i, e] of data!.elements.entries()) {
      list.append(new Option(nameOf(e), String(i), false, selected.length === 1 && selected[0] === e));
    }
    list.onchange = () => {
      if (list.value !== "") focus([data!.elements[Number(list.value)]]);
      else {
        selected = [];
        apply();
        render();
      }
    };
    content.append(list);
    if (!selected.length) {
      content.append(
        el("h3", "Pick an element"),
        el("p", "Select a wall, room floor or object in 3D. Drag to orbit and scroll or pinch to zoom."),
        el("p", "Use Section to cut through the building or Layers to see behind objects."),
      );
      return;
    }
    if (selected.length > 1) {
      content.append(el("h3", selected.length + " elements"));
      for (const e of selected) content.append(button(nameOf(e), () => focus([e]), "inspect-item"));
      return;
    }
    const e = selected[0];
    content.append(el("h3", e.title), el("code", "L" + e.level + " / " + e.kindLabel + " / " + e.id));
    const actions = group(
      button("Focus", () => focus([e])),
      button("Plan", () => links.plan(e.level)),
    );
    if (e.span) actions.append(button("Show source", () => source(e.span!), "inspect-primary"));
    content.append(actions);
    if (!e.span) content.append(el("p", "No local declaration for this part."));
    const dl = el("dl");
    for (const row of e.rows) {
      const dd = el("dd", row.value);
      dd.append(el("small", row.origin));
      dl.append(el("dt", row.name), dd);
    }
    content.append(dl);
    if (e.kind === "floor")
      content.append(
        button("Measure overhead", () => {
          method = "height";
          samples = [];
          switchTo("Measure");
        }),
      );
    content.append(
      button("Hide element", () => {
        individual.add(e);
        selected = [];
        apply();
        render();
      }),
    );
  }

  function measure() {
    const options = el("select");
    options.setAttribute("aria-label", "Measurement method");
    const modes: Record<Method, string> = {
      snap: "Distance · Snap to geometry",
      face: "Distance · Surface only",
      gap: "Clearance · Face normal",
      height: "Height · Floor to slab or roof",
    };
    for (const [k, name] of Object.entries(modes)) options.append(new Option(name, k, false, k === method));
    options.onchange = () => {
      method = options.value as Method;
      samples = [];
      hover = undefined;
      render();
    };
    readout = el("div", "", "inspect-readout");
    readout.setAttribute("role", "status");
    content.append(options, readout);
    measureText();
    content.append(
      el(
        "p",
        method === "gap"
          ? "Pick a face to measure perpendicular to the next visible surface. Use opposing faces for furniture gaps and passage widths."
          : method === "height"
            ? "Pick a room floor. Measures vertically to the next slab or roof in this preview, including hidden overhead layers. Use All for multiple levels."
            : "Pick two points. Endpoints and edges take priority in snap mode. Drag to change the view between picks.",
      ),
    );
    content.append(
      button("Clear measurement", () => {
        samples = [];
        hover = undefined;
        measureText();
        paint();
      }),
    );
  }
  function measureText() {
    if (!readout || !data) return;
    const [a, b] = samples;
    const end = b?.point ?? a?.opposite;
    readout.replaceChildren();
    if (!a) {
      readout.append(
        el("h3", method === "gap" ? "Pick a face" : method === "height" ? "Pick a room floor" : "Pick the first point"),
      );
      return;
    }
    if (end) {
      const d = distance(a.point, end);
      readout.append(
        el("strong", mm(d.total)),
        el("p", "Horizontal " + mm(d.horizontal) + " · Vertical " + mm(d.vertical)),
      );
    } else
      readout.append(
        el(
          "h3",
          method === "height"
            ? "No overhead surface here"
            : method === "gap"
              ? "No opposing face"
              : "Pick the second point",
        ),
      );
    for (const s of samples) readout.append(el("code", s.snap + " · " + (data.byKey.get(s.key)?.id ?? s.key)));
  }
  function move(at: number) {
    if (!cut || !data || !Number.isFinite(at)) return;
    cut.at = Math.min(data.box.hi[cut.axis], Math.max(data.box.lo[cut.axis], Math.round(at)));
    value.value = range.value = String(cut.at);
    const text = content.querySelector(".cut-coordinate");
    if (text) text.textContent = AXIS_CUT[cut.axis].short + (cut.reverse ? " ≥ " : " ≤ ") + mm(cut.at);
    cancelAnimationFrame(cutFrame);
    cutFrame = requestAnimationFrame(apply);
  }
  function section() {
    const controls = el("div", "", "inspect-axes");
    for (const [i, axisInfo] of AXIS_CUT.entries()) {
      const axis = i as Section["axis"];
      const b = button(axisInfo.name, () => {
        const { lo, hi } = data!.box;
        // Mid-height can land inside a slab in an even number of storeys.
        const floor = data!.elements.find((e) => e.kind === "floor" && e.level === (selected[0]?.level ?? e.level));
        const start = axis === 1 && floor ? Math.min(floor.box.lo[1] + 1400, hi[1] - 1) : (lo[axis] + hi[axis]) / 2;
        cut = { axis, at: Math.round(start), reverse: false };
        render();
        apply();
      });
      b.title = axisInfo.detail;
      b.setAttribute("aria-label", axisInfo.name);
      b.append(el("small", axisInfo.cue));
      pressed(b, cut?.axis === axis);
      controls.append(b);
    }
    content.append(controls);
    if (!cut) {
      content.append(
        el("h3", "Cut through the building"),
        el(
          "p",
          "Height slices floors horizontally. Across and Along make vertical cuts that follow the two plan directions.",
        ),
      );
      return;
    }
    const { lo, hi } = data!.box,
      { axis } = cut;
    range = el("input");
    range.type = "range";
    value = el("input");
    value.type = "number";
    for (const input of [range, value]) {
      input.min = String(Math.floor(lo[axis]));
      input.max = String(Math.ceil(hi[axis]));
      input.step = "1";
      input.value = String(cut.at);
    }
    range.setAttribute("aria-label", "Section position");
    value.setAttribute("aria-label", "Section coordinate in mm");
    range.oninput = () => move(range.valueAsNumber);
    value.onchange = () => move(value.valueAsNumber || 0);
    content.append(
      group(
        value,
        el("span", "mm"),
        button("Flip side", () => {
          cut!.reverse = !cut!.reverse;
          render();
          apply();
        }),
      ),
      range,
      el("code", AXIS_CUT[axis].short + (cut.reverse ? " ≥ " : " ≤ ") + mm(cut.at), "cut-coordinate"),
      el("p", "Drag the plane handle or use the slider. The cut stays in place when you change tools."),
      button("Remove cut", () => {
        cut = undefined;
        render();
        apply();
      }),
    );
  }
  function layers() {
    const elements = data!.elements;
    const grid = el("div", "", "inspect-layers");
    for (const kind of Object.keys(layerNames) as NodeKind[]) {
      const group = elements.filter((e) => e.kind === kind);
      if (!group.length) continue;
      const b = button(layerNames[kind], () => {
        if (off.has(kind)) off.delete(kind);
        else off.add(kind);
        apply();
        render();
      });
      pressed(b, !off.has(kind));
      b.append(el("small", String(group.length)));
      grid.append(b);
    }
    content.append(
      group(
        button("Show all", () => {
          off.clear();
          individual.clear();
          levelLimit = undefined;
          apply();
          render();
        }),
        button("Defaults", () => {
          off.clear();
          off.add("roof");
          individual.clear();
          levelLimit = undefined;
          apply();
          render();
        }),
      ),
      grid,
    );
    if (individual.size) content.append(el("h3", "Hidden elements"));
    for (const e of individual)
      content.append(
        button(
          "Show " + nameOf(e),
          () => {
            individual.delete(e);
            off.delete(e.kind);
            apply();
            render();
          },
          "inspect-item",
        ),
      );
    content.append(el("p", "Visibility affects this inspection only."));
  }
  function focusFinding(f: Finding) {
    if (!f.items.length) return;
    chosen = f;
    focus(f.items);
    content.querySelector(".inspect-item[aria-pressed=true]")?.scrollIntoView({ block: "nearest" });
  }
  function checks() {
    if (!findings) {
      content.append(el("p", failed ? "Checks could not load." : "Checking the visible storeys…"));
      if (failed)
        content.append(
          button("Retry", () => {
            failed = false;
            render();
          }),
        );
      else if (!loading) void loadChecks();
      return;
    }
    content.append(
      el("h3", findings.length === 1 ? "1 finding" : findings.length + " findings"),
      el(
        "p",
        findings.length
          ? "Default rules · Select a numbered marker or finding to focus it."
          : "No findings under the default rules for these storeys.",
      ),
    );
    for (const [i, f] of findings.entries()) {
      const b = button("", () => focusFinding(f), "inspect-item");
      const message = el("span");
      message.innerHTML = proseHtml(f.message);
      b.append(el("code", i + 1 + " · L" + f.level + " · " + f.code), message);
      b.disabled = !f.items.length;
      pressed(b, chosen === f);
      content.append(b);
      if (!f.items.length) content.append(el("small", "No unique 3D location"));
      if (chosen === f || !f.items.length) {
        const actions = group();
        if (f.items.length) actions.append(button("Properties", () => switchTo("Select")));
        if (f.span) actions.append(button("Show source", () => source(f.span!)));
        content.append(actions);
      }
    }
  }
  async function loadChecks() {
    const model = binding!,
      catalog = data!;
    loading = true;
    const current = () => binding === model;
    try {
      const m = await import("./inspect-checks.js");
      const result = await m.findings(model.source, catalog.elements, model.multiple, model.warnings, current);
      if (current()) findings = result;
    } catch {
      if (current()) failed = true;
    }
    if (!current()) return;
    loading = false;
    if (active && tool === "Checks") render();
  }
  function pick(e: PointerEvent) {
    const r = canvas.getBoundingClientRect();
    return binding?.api.pick(
      (e.clientX - r.left) / r.width,
      (e.clientY - r.top) / r.height,
      tool === "Measure" ? method : "face",
    );
  }
  canvas.addEventListener("pointerdown", (e) => {
    if (!active) return;
    drag = e.button === 0 && e.isPrimary ? { x: e.clientX, y: e.clientY, id: e.pointerId } : undefined;
    hover = undefined;
    cancelAnimationFrame(hoverFrame);
    paint();
  });
  canvas.addEventListener("pointercancel", () => {
    drag = undefined;
  });
  canvas.addEventListener("pointerleave", () => {
    cancelAnimationFrame(hoverFrame);
    hover = undefined;
    paint();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!active) return;
    if (drag && Math.hypot(drag.x - e.clientX, drag.y - e.clientY) > 5) drag = undefined;
    if (tool !== "Measure" || e.buttons || e.pointerType === "touch") return;
    cancelAnimationFrame(hoverFrame);
    hoverFrame = requestAnimationFrame(() => {
      hover = pick(e);
      paint();
    });
  });
  canvas.addEventListener("pointerup", (e) => {
    if (!active || !data || drag?.id !== e.pointerId) return;
    drag = undefined;
    const hit = pick(e);
    if (tool === "Measure") {
      if (!hit) {
        if (method === "height" && readout)
          readout.textContent = "Pick an exposed room floor. Hide furniture or walls in Layers to reach it.";
        return;
      }
      samples = method === "gap" || method === "height" || samples.length !== 1 ? [hit] : [samples[0], hit];
      hover = undefined;
      measureText();
      paint();
      return;
    }
    if (tool !== "Select") return;
    const item = hit && data.byKey.get(hit.key);
    selected = item ? [item] : [];
    chosen = undefined;
    apply();
    render();
  });
  stage.addEventListener("keydown", (e) => {
    if (!active || e.key !== "Escape") return;
    e.preventDefault();
    if (tool === "Measure" && samples.length) {
      samples = [];
      hover = undefined;
      measureText();
      paint();
    } else close(true);
  });
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (!active || panel.hidden) return;
      const t = e.target as Node;
      if (panel.contains(t) || launch.contains(t) || canvas.contains(t)) return;
      if ((t as Element).closest?.(".inspect-overlay")) return;
      close();
    },
    true,
  );
  return {
    paint,
    close,
    bind(model?: Binding) {
      const reopen = active && !!model;
      // Opening a CRLF link in Source rebuilds the model with LF. Keep focus in the editor.
      const restoreFocus = panel.contains(document.activeElement);
      teardown(true);
      data = undefined;
      findings = undefined;
      failed = loading = false;
      binding = model;
      launch.disabled = !model;
      if (reopen) open(restoreFocus);
    },
    locate(sourceText: string, offset: number) {
      if (!binding || binding.source !== sourceText) return false;
      open();
      if (!data || !active) return false;
      const matches = atSource(data.elements, sourceText, offset);
      if (!matches.length) return false;
      focus(matches);
      return true;
    },
    planMark(text: string, level: number | null) {
      const plan = document.querySelector<SVGSVGElement>("#preview .pz-stage > svg");
      plan?.querySelector(".inspect-on-plan")?.remove();
      if (!plan || !active || text !== binding?.source || selected.length !== 1) return;
      const e = selected[0];
      if (level !== null && level !== e.level) return;
      const { lo, hi } = e.box;
      const marker = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      marker.classList.add("inspect-on-plan");
      marker.setAttribute("aria-label", nameOf(e));
      marker.setAttribute("x", String(lo[0] - 25));
      marker.setAttribute("y", String(lo[2] - 25));
      marker.setAttribute("width", String(hi[0] - lo[0] + 50));
      marker.setAttribute("height", String(hi[2] - lo[2] + 50));
      marker.setAttribute("vector-effect", "non-scaling-stroke");
      plan.append(marker);
    },
  };
}
