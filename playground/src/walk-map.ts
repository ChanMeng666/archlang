/** Plan-aligned locator for the walk. The marker moves without rebuilding the plan. */
import type { WalkFloor, WalkPose } from "@chanmeng666/archlang-3d";
import { iconButton } from "./stage3d.js";
import { type followRoute, type RouteState, routeText } from "./walk-follow.js";
import { mapFloor, ringPath } from "./walk-plan.js";
import "./styles/walk-map.css";

const svg = <T extends keyof SVGElementTagNameMap>(tag: T) =>
  document.createElementNS("http://www.w3.org/2000/svg", tag);
const key = (level: number, id: string) => level + "/" + id;
const degrees = (r: number) => (r * 180) / Math.PI;
type Room = { floor: WalkFloor; id: string; name: string; pose?: WalkPose };
type Route = ReturnType<typeof followRoute>;

function button(label: string, run: () => void) {
  const el = document.createElement("button");
  el.type = "button";
  el.textContent = label;
  el.addEventListener("click", run);
  return el;
}

export function walkMap(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  travel: (pose: WalkPose, name: string, jump: boolean, face: boolean) => void,
  overview: () => void,
) {
  const box = document.createElement("section");
  box.className = "walk-atlas";
  box.setAttribute("aria-label", "Explore the building");
  stage.append(box);
  const open = button("Map", () => expand(true));
  open.className = "atlas-open";
  open.setAttribute("aria-expanded", "false");
  const header = document.createElement("div");
  header.className = "atlas-heading";
  const title = document.createElement("strong");
  title.textContent = "Explore";
  const count = document.createElement("span");
  const { button: close } = iconButton("Close map", "M6 6l12 12M18 6L6 18");
  close.addEventListener("click", () => expand(false));
  header.append(title, count, close);
  const progress = document.createElement("progress");
  progress.setAttribute("aria-label", "Rooms visited by the camera");
  const walked = document.createElement("div");
  walked.className = "atlas-route";
  const levels = document.createElement("div");
  levels.className = "atlas-levels";
  const el = svg("svg");
  el.classList.add("walk-map");
  el.setAttribute("role", "img");
  el.setAttribute("aria-label", "Floor plan and direction. Select a room to walk there.");
  const world = svg("g");
  const routeLine = svg("path");
  routeLine.classList.add("atlas-path");
  const goal = svg("circle");
  goal.classList.add("atlas-goal");
  const marker = svg("g");
  const fan = svg("path");
  fan.classList.add("atlas-field");
  const arrow = svg("path");
  arrow.classList.add("atlas-arrow");
  arrow.setAttribute("d", "M0 -10 L7 8 L0 5 L-7 8Z");
  marker.append(fan, arrow);
  el.append(world);
  const tools = document.createElement("div");
  tools.className = "atlas-tools";
  const follow = button("Heading up", () => {
    rotate = !rotate;
    follow.setAttribute("aria-pressed", String(rotate));
    reset();
  });
  follow.setAttribute("aria-pressed", "false");
  follow.title = "Keep the direction of travel at the top";
  const zoomOut = button("−", () => zoomBy(1 / 1.5));
  zoomOut.setAttribute("aria-label", "Zoom out on map");
  const zoomIn = button("+", () => zoomBy(1.5));
  zoomIn.setAttribute("aria-label", "Zoom in on map");
  tools.append(follow, button("Recenter", reset), zoomOut, zoomIn);
  const here = document.createElement("div");
  here.className = "atlas-here";
  const location = document.createElement("span");
  here.append(
    location,
    button("Plan", () => {
      expand(false);
      document.getElementById("tab-preview")?.click();
    }),
    button("Overview", () => {
      expand(false);
      overview();
    }),
  );
  const filters = document.createElement("div");
  filters.className = "atlas-filters";
  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "Search all rooms";
  search.setAttribute("aria-label", "Search rooms");
  search.addEventListener("input", listRooms);
  const unvisited = button("Unvisited", () => {
    onlyNew = !onlyNew;
    unvisited.setAttribute("aria-pressed", String(onlyNew));
    listRooms();
  });
  unvisited.setAttribute("aria-pressed", "false");
  filters.append(search, unvisited);
  const list = document.createElement("div");
  list.className = "atlas-list";
  box.append(header, progress, levels, el, walked, open, tools, here, filters, list);

  let source: string | undefined;
  let rooms: Room[] = [];
  let building: WalkFloor[] = [];
  let displayed: WalkFloor | undefined;
  let incomplete = false;
  let extent: WalkFloor["extent"];
  let pose: WalkPose | undefined;
  let active: string | undefined;
  let room: string | null = null;
  let labelScale = 0;
  let labelAngle = 0;
  const visited = new Set<string>();
  let expanded = false,
    rotate = false,
    onlyNew = false;
  let zoom = 1,
    panX = 0,
    panY = 0;
  const labels: { el: SVGTextElement; x: number; z: number }[] = [];
  const regions = new Map<string, SVGPathElement>();
  let route: Route | undefined;
  // The last walk and how many reached their end, for this drawing. Kept apart from `visited`.
  let outcome = "";
  let arrived = false;
  let finished = 0;
  let fov = 65;
  let browsing = false;

  function expand(on: boolean, focus = true) {
    expanded = on;
    labelScale = 0;
    open.setAttribute("aria-expanded", String(on));
    box.toggleAttribute("data-open", on);
    if (on) {
      search.value = "";
      listRooms();
    }
    reset();
    if (focus)
      (on ? (matchMedia("(pointer: coarse)").matches ? close : search) : canvas).focus({ preventScroll: true });
  }
  function listRooms() {
    if (!expanded) return;
    const term = search.value.trim().toLowerCase();
    list.replaceChildren();
    for (const { floor, id, name, pose } of rooms) {
      const n = floor.level.level;
      const seen = visited.has(key(n, id));
      const label = "L" + n + " · " + name;
      if ((onlyNew && seen) || !(label + " " + id).toLowerCase().includes(term)) continue;
      const row = document.createElement("div");
      const text = document.createElement("span");
      text.textContent = label;
      text.title = label;
      if (seen) text.dataset.visited = "";
      row.append(text);
      if (pose) {
        for (const jump of [false, true]) {
          const action = button(jump ? "Jump" : "Walk", () => {
            expand(false);
            travel(pose, label, jump, true);
          });
          action.setAttribute("aria-label", (jump ? "Jump" : "Walk") + " to " + label);
          row.append(action);
        }
      } else row.append("No clear space");
      list.append(row);
    }
    if (!list.childElementCount) list.textContent = onlyNew && !term ? "All rooms visited" : "No matching rooms";
  }
  function describe() {
    const total = rooms.length;
    const seen = total ? visited.size + " of " + total + " rooms visited by the camera · " : "";
    walked.textContent =
      (finished ? finished + (finished > 1 ? " routes" : " route") : "No routes") +
      " finished" +
      (outcome && " · " + outcome);
    walked.title = walked.textContent + ". A camera walk does not check clear widths or accessibility.";
    // The title also describes the collapsed map's button to a screen reader.
    open.title = "Explore rooms and routes (M) · " + seen + walked.textContent;
  }
  function summary() {
    const total = rooms.length;
    describe();
    open.textContent = (incomplete ? "Partial map" : "Map") + (total ? " · " + visited.size + "/" + total : "");
    count.textContent = total
      ? visited.size + " / " + total + " visited · " + Math.round((100 * visited.size) / total) + "%"
      : "";
    progress.max = Math.max(1, total);
    progress.value = visited.size;
    levels.replaceChildren();
    for (const floor of building) {
      const n = floor.level.level;
      const stops = rooms.filter((r) => r.floor === floor);
      const seen = stops.filter((r) => visited.has(key(n, r.id))).length;
      const tab = button("L" + n + (stops.length ? " · " + seen + "/" + stops.length : ""), () => {
        browsing = true;
        zoom = 1;
        panX = panY = 0;
        display(floor);
      });
      tab.setAttribute("aria-pressed", String(floor === displayed));
      levels.append(tab);
    }
  }

  function layer(d: string, fill: string) {
    const shape = svg("path");
    shape.setAttribute("d", d);
    shape.setAttribute("fill", "var(--" + fill + ")");
    shape.setAttribute("fill-rule", "evenodd");
    world.append(shape);
    return shape;
  }
  function label(name: string, x: number, z: number, stair = false) {
    const text = svg("text");
    text.textContent = name;
    if (stair) text.classList.add("atlas-stairs");
    labels.push({ el: text, x, z });
    world.append(text);
  }
  function shade() {
    for (const [id, region] of regions) {
      region.toggleAttribute("data-visited", visited.has(id));
      region.toggleAttribute("data-current", id === active);
    }
  }
  function display(floor: WalkFloor) {
    displayed = floor;
    const { level } = floor;
    world.replaceChildren();
    regions.clear();
    labels.length = 0;
    labelScale = 0;
    const map = mapFloor(floor);
    extent = map.extent;
    incomplete = !!map.incomplete;
    title.textContent = incomplete ? "Outdoor map incomplete" : "Explore";
    // All top triangles have the same winding. Overlapping surfaces must stay filled.
    if (map.outdoor) layer(map.outdoor, "hairline").setAttribute("fill-rule", "nonzero");
    for (const f of level.floors) {
      const region = layer([f.polygon.outer, ...(f.polygon.holes ?? [])].map(ringPath).join(""), "paper");
      region.classList.add("atlas-room");
      regions.set(key(level.level, f.id), region);
    }
    const { x, z, width, depth } = extent;
    for (const { outer } of floor.furniture) {
      if (outer.some(([u, v]) => u >= x * 1000 && u <= (x + width) * 1000 && v >= z * 1000 && v <= (z + depth) * 1000))
        layer(ringPath(outer), "hairline");
    }
    for (const { outer, holes } of level.walls.flatMap((w) => w.body))
      layer([outer, ...(holes ?? [])].map(ringPath).join(""), "ink");
    for (const { outer } of floor.barriers) layer(ringPath(outer), "ink-muted");
    for (const { outer } of floor.overheadLandings ?? [])
      layer(ringPath(outer), "ink-muted").classList.add("atlas-overhead");
    for (const stair of floor.stairs) {
      let lines = "";
      for (const {
        at: [x, y],
        size: { w, h },
        foot,
        treads,
      } of stair.flights ?? []) {
        for (let i = 1; i < treads; i++)
          lines +=
            foot === "top" || foot === "bottom"
              ? "M" + x / 1000 + "," + (y + (i * h) / treads) / 1000 + "h" + w / 1000
              : "M" + (x + (i * w) / treads) / 1000 + "," + y / 1000 + "v" + h / 1000;
      }
      layer(lines, "paper").classList.add("atlas-treads");
    }
    world.append(routeLine, goal);
    for (const { label: anchor, target } of floor.entrances) {
      label((target > level.level ? "↑" : "↓") + " L" + target, anchor.x, anchor.z, true);
    }
    for (const room of rooms) {
      if (room.floor !== floor || !room.pose) continue;
      const stop = floor.stops.find((stop) => stop.room === room.id);
      if (stop) label(room.name, ...stop.label);
    }
    world.append(marker);
    shade();
    summary();
    transform();
  }
  function reset() {
    browsing = false;
    zoom = 1;
    panX = panY = 0;
    const f = building.find((f) => f.level.level === pose?.level);
    if (f && f !== displayed) display(f);
    else transform();
  }
  function zoomBy(factor: number) {
    zoom = Math.max(1, Math.min(8, zoom * factor));
    if (zoom === 1) panX = panY = 0;
    transform();
  }
  let mapSize: DOMRectReadOnly | undefined;
  function transform() {
    if (!displayed || !pose || stage.hasAttribute("data-tour")) return;
    const w = mapSize?.width ?? el.clientWidth,
      h = mapSize?.height ?? el.clientHeight;
    if (!w || !h) return;
    const current = displayed.level.level === pose.level;
    const angle = rotate && current ? -degrees(pose.yaw) : 0;
    const { x, z, width, depth } = extent;
    const [px, , pz] = pose.position;
    const center = (rotate && current) || (current && zoom > 1);
    const cx = center ? px : x + width / 2,
      cz = center ? pz : z + depth / 2;
    const scale = zoom * Math.min((w - 24) / Math.max(1, width), (h - 24) / Math.max(1, depth));
    const dx = Math.max((-w * zoom) / 2, Math.min((w * zoom) / 2, panX));
    const dy = Math.max((-h * zoom) / 2, Math.min((h * zoom) / 2, panY));
    world.setAttribute(
      "transform",
      `translate(${w / 2 + dx},${h / 2 + dy}) scale(${scale}) rotate(${angle}) translate(${-cx},${-cz})`,
    );
    // Labels depend on zoom, rotation and the floor, never on the visitor's position.
    if (labelScale !== scale || labelAngle !== angle) {
      labelScale = scale;
      labelAngle = angle;
      const used: { x: number; z: number; width: number }[] = [];
      for (const { el: text, x, z } of labels) {
        const len = (text.textContent?.length ?? 0) * 5.7 + 5;
        const show =
          expanded &&
          !used.some((p) => Math.abs(p.x - x) * scale < (len + p.width) / 2 && Math.abs(p.z - z) * scale < 14);
        text.style.display = show ? "" : "none";
        if (!show) continue;
        used.push({ x, z, width: len });
        text.setAttribute("transform", `translate(${x},${z}) rotate(${-angle}) scale(${1 / scale})`);
      }
    }
    marker.style.display = current ? "" : "none";
    marker.setAttribute("transform", `translate(${px},${pz}) rotate(${degrees(pose.yaw)}) scale(${1 / scale})`);
    const r = expanded ? 54 : 31;
    const a = Math.min(1.45, (fov * Math.PI) / 360);
    const u = r * Math.sin(a),
      v = -r * Math.cos(a);
    fan.setAttribute("d", `M0 0L${-u} ${v}A${r} ${r} 0 0 1 ${u} ${v}Z`);
    let d = "",
      line = false;
    const path = route?.path;
    if (path && route) {
      // A finished route shows the way walked. One in progress shows the way still to go.
      const from = arrived ? 0 : route.index;
      for (let i = from; i < path.length; i++) {
        const pt = !arrived && i === from ? pose : path[i];
        if (pt.level !== displayed.level.level) {
          line = false;
          continue;
        }
        d += (line ? " L" : " M") + pt.position[0] + " " + pt.position[2];
        line = true;
      }
      const dest = path[path.length - 1];
      if (dest.level === displayed.level.level) {
        goal.setAttribute("cx", String(dest.position[0]));
        goal.setAttribute("cy", String(dest.position[2]));
      }
    }
    goal.setAttribute("r", String(path?.[path.length - 1].level === displayed.level.level ? 4 / scale : 0));
    routeLine.setAttribute("d", d);
    routeLine.toggleAttribute("data-walked", arrived);
  }
  if (typeof ResizeObserver === "function")
    new ResizeObserver(([entry]) => {
      mapSize = entry.contentRect;
      transform();
    }).observe(el);
  el.addEventListener(
    "wheel",
    (e) => {
      if (!expanded) return;
      e.preventDefault();
      zoomBy(e.deltaY < 0 ? 1.25 : 0.8);
    },
    { passive: false },
  );
  let drag: { id: number; x: number; y: number; dx: number; dy: number; pan: boolean } | undefined;
  el.addEventListener("pointerdown", (e) => {
    if (e.button || drag) return;
    el.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: panX, dy: panY, pan: false };
  });
  el.addEventListener("pointermove", (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const x = e.clientX - drag.x,
      y = e.clientY - drag.y;
    if (Math.hypot(x, y) > 5) drag.pan = true;
    if (drag.pan && expanded) {
      panX = drag.dx + x;
      panY = drag.dy + y;
      transform();
    }
  });
  el.addEventListener("lostpointercapture", () => {
    drag = undefined;
  });
  el.addEventListener("pointerup", (e) => {
    if (!drag || drag.id !== e.pointerId || drag.pan || !displayed || !pose) return;
    const matrix = world.getScreenCTM();
    if (!matrix) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    const floor = displayed;
    const id = floor.roomAt([p.x, 0, p.y]);
    const room = rooms.find((r) => r.floor === floor && r.id === id);
    const exact = floor.place(p.x, p.y, pose.yaw, pose.pitch);
    const next = exact ?? room?.pose;
    if (!next) return;
    expand(false);
    travel(next, "L" + next.level + " · " + (room?.name ?? "Map point"), false, !exact);
  });
  return {
    get open() {
      return expanded;
    },
    expand,
    release() {
      // Keep visit history for the same plan. Level buttons close over their floors.
      building = [];
      rooms = [];
      displayed = undefined;
      pose = undefined;
      active = undefined;
      room = null;
      drag = undefined;
      incomplete = false;
      labels.length = 0;
      regions.clear();
      world.replaceChildren();
      routeLine.removeAttribute("d");
      levels.replaceChildren();
      list.replaceChildren();
      location.textContent = "";
      title.textContent = "Explore";
      open.textContent = "Map";
      open.title = "Explore rooms and routes (M)";
      expand(false, false);
    },
    bind(src: string, floors: WalkFloor[], names: Map<number, Map<string, string>>) {
      if (src !== source) {
        visited.clear();
        route = undefined;
        outcome = "";
        arrived = false;
        finished = 0;
        source = src;
        onlyNew = false;
        unvisited.setAttribute("aria-pressed", "false");
      }
      displayed = undefined;
      pose = undefined;
      active = undefined;
      building = floors;
      rooms = floors.flatMap((floor) =>
        floor.level.floors.map((f) => ({
          floor,
          id: f.id,
          name: names.get(floor.level.level)?.get(f.id) ?? f.id,
          pose: floor.stops.find((stop) => stop.room === f.id)?.pose,
        })),
      );
    },
    /** Remember the route record. The returned call puts it back. */
    record() {
      const was = { route, outcome, arrived, finished };
      return () => {
        ({ route, outcome, arrived, finished } = was);
        describe();
        transform();
      };
    },
    route(state: RouteState, name: string, next?: Route) {
      route = next;
      outcome = routeText(state, name);
      arrived = state === "arrived";
      if (arrived) finished++;
      describe();
      transform();
    },
    mark(next: WalkPose, horizontalFov: number) {
      const changed = pose?.position !== next.position || pose?.level !== next.level;
      const statusChanged = !pose || pose.level !== next.level || !!next.stair !== !!pose.stair;
      pose = next;
      fov = horizontalFov;
      const floor = building.find((f) => f.level.level === next.level);
      if (!floor) return;
      if (!displayed || (!browsing && displayed !== floor)) display(floor);
      if (changed) {
        const id = next.stair ? null : floor.roomAt(next.position);
        room = id;
        const current = id ? key(next.level, id) : undefined;
        if (active !== current || statusChanged) {
          active = current;
          if (current && !visited.has(current)) {
            visited.add(current);
            summary();
            listRooms();
          }
          location.textContent =
            "L" +
            next.level +
            " · " +
            (next.stair ? "Stairs" : (rooms.find((r) => r.floor === floor && r.id === id)?.name ?? "Open floor"));
          shade();
        }
      }
      transform();
      return room;
    },
  };
}
