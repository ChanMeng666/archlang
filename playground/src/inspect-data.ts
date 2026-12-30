/** Join replay parts by resolved identity within a storey, never by label or ID alone. */
import { outsideConnectors } from "../../site-shared/outside-connectors.js";
import type { PlanNode, SceneSummary, Statement } from "archlang";
import { fmtMm, wallCentrelineLength } from "archlang/inspect-path";
import { TERRAIN_PART } from "@chanmeng666/archlang-3d";
import type { Box, Level, Mesh3D, MeshNode, NodeKind, Scene3D, Storey, Vec3 } from "@chanmeng666/archlang-3d";

const kinds: Record<NodeKind | "roof_window", string> = {
  floor: "Room",
  wall: "Wall",
  door: "Door",
  window: "Window",
  opening: "Opening",
  column: "Column",
  stair: "Stair",
  slab: "Slab",
  roof: "Roof",
  roof_window: "Roof window",
  furniture: "Furniture",
  outdoor: "Outdoor",
  fence: "Fence",
};
export type Span = [number, number];
type Origin = "Plan" | "Default" | "Derived" | "Preview" | "Inherited" | "Resolved";
export interface Property {
  name: string;
  value: string;
  origin: Origin;
}
export interface Element3d {
  id: string;
  kind: NodeKind;
  kindLabel: string;
  level: number;
  keys: string[];
  box: Box;
  anchor: Vec3;
  title: string;
  span?: Span;
  rows: Property[];
}
export const mm = (n: number) => fmtMm(n) + " mm";
export function distance(a: Vec3, b: Vec3) {
  const horizontal = Math.hypot(a[0] - b[0], a[2] - b[2]),
    vertical = Math.abs(a[1] - b[1]);
  return { horizontal, vertical, total: Math.hypot(horizontal, vertical) };
}

export function bounds(items: ReadonlyArray<{ box: Box }>): Box {
  const lo: Vec3 = [Infinity, Infinity, Infinity],
    hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const { box } of items)
    for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i], box.lo[i]);
      hi[i] = Math.max(hi[i], box.hi[i]);
    }
  return { lo, hi };
}

/** A point inside a real top face, even on a U-shaped footprint or around a void. */
function surfaceAnchor(parts: MeshNode[]): Vec3 {
  let area = -1;
  const point: Vec3 = [0, 0, 0];
  for (const node of parts)
    for (const { positions: p, indices } of node.shells) {
      for (let i = 0; i < indices.length; i += 3) {
        const a = 3 * indices[i],
          b = 3 * indices[i + 1],
          c = 3 * indices[i + 2];
        const projected = (p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[b] - p[a]) * (p[c + 2] - p[a + 2]);
        if (projected <= area) continue;
        area = projected;
        for (let j = 0; j < 3; j++) point[j] = (p[a + j] + p[b + j] + p[c + j]) / 3000;
      }
    }
  point[1] += 40;
  return point;
}
function meshBox(parts: MeshNode[]): Box {
  const lo: Vec3 = [Infinity, Infinity, Infinity],
    hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const { shells } of parts)
    for (const { positions } of shells)
      for (let i = 0; i < positions.length; i++) {
        const j = i % 3,
          n = positions[i] / 1000;
        lo[j] = Math.min(lo[j], n);
        hi[j] = Math.max(hi[j], n);
      }
  return { lo, hi };
}

export function atSource(items: Element3d[], source: string, offset: number) {
  const exact = items.filter((e) => e.span && e.span[0] <= offset && offset < e.span[1]);
  if (exact.length) return exact;
  // The caret can be in the leading indent or just beyond a statement.
  const start = source.lastIndexOf("\n", offset - 1) + 1,
    end = source.indexOf("\n", offset);
  return items.filter((e) => e.span && e.span[0] >= start && e.span[0] < (end < 0 ? source.length : end));
}

type StripRoom = Extract<Statement, { kind: "strip" }>["rooms"][number];
type Declaration = Statement | (StripRoom & { kind: "room" });

function statements(plan: PlanNode) {
  const map = new Map<number, Declaration>();
  function add(nodes: Statement[] | StripRoom[], budget?: { left: number }) {
    // Each statement has at least one source character. Charge the whole list
    // before indexing it, including statements that the evaluator never visited.
    if (budget) {
      budget.left -= nodes.length;
      if (budget.left < 0) return;
    }
    for (const entry of nodes) {
      // Strip children have their own spans and authored fields but gain a kind only on expansion.
      const node: Declaration = "kind" in entry ? entry : { ...entry, kind: "room" };
      if (node.span) map.set(node.span.start, node);
      // Index the parsed branches once, even in a loop or component. The resolved
      // element's exact span below selects the branch that ran for each instance.
      if (node.kind === "if" && node.span) {
        const branch = budget ?? { left: node.span.end - node.span.start };
        add(node.then, branch);
        if (node.else) add(node.else, branch);
      } else if (node.kind === "strip" && node.span) {
        add(node.rooms, budget ?? { left: node.span.end - node.span.start });
      } else if ("body" in node && Array.isArray(node.body)) add(node.body, budget);
    }
  }
  add(plan.body);
  for (const c of plan.components.values()) add(c.body);
  return map;
}

function detail(
  parts: MeshNode[],
  lv: Level,
  ir: Storey["ir"],
  summary: SceneSummary,
  outside: ReadonlySet<string> | undefined,
  plan: PlanNode,
  syntax: Map<number, Declaration>,
  stair?: Level["stairs"][number],
  roofBuildUp?: number,
): Element3d {
  const { id, kind, level } = parts[0];
  // The frame and glass share the roof's visibility layer, but belong to the window's statement.
  const item = kind === "roof" && parts[0].extras.element === "roof_window" ? "roof_window" : kind;
  const rail = kind === "fence" && parts[0].part === "rail";
  const sourceKind = kind === "floor" ? "room" : rail ? (parts[0].extras.style === "void" ? "void" : "outdoor") : item;
  const element = ir.elements.find((e) => e.kind === sourceKind && e.id === id);
  const wall = kind === "wall" ? ir.walls.find((w) => w.id === id) : undefined;
  const span = (element ?? wall)?.span;
  const range: Span | undefined = span
    ? [span.start, span.end]
    : (stair?.source.span ?? lv.demolished?.find((w) => kind === "wall" && w.id === id)?.source.span);
  const stmt = range ? syntax.get(range[0]) : undefined;
  // Imported files have their own coordinate space. Only navigate to matching syntax
  // in the editor buffer. The walls generator can own many walls and openings.
  const local =
    stmt &&
    stmt.span?.end === range?.[1] &&
    (stmt.kind === sourceKind || stmt.kind === "walls") &&
    !(element ?? wall)?._file
      ? stmt
      : undefined;
  const box = meshBox(parts);
  const extras = Object.assign({}, ...parts.map((p) => p.extras)) as MeshNode["extras"];
  const rows: Property[] = [];
  const add = (name: string, value: unknown, origin: Origin = "Derived") => {
    if (value !== undefined && value !== "") rows.push({ name, value: String(value), origin });
  };
  const field = (...names: string[]): Origin =>
    !local ? "Resolved" : names.some((n) => n in local) ? "Plan" : "Default";
  const roomName = (id: string) => summary.rooms.find((r) => r.id === id)?.label || id;
  const storeyHeight = plan.height || plan.body.some((n) => n.kind === "level" && n.level === level && n.height);
  const height = box.hi[1] - box.lo[1];
  let title = kinds[item];
  if (kind === "floor") {
    const room = summary.rooms.find((r) => r.id === id);
    title = room?.label || "Room";
    if (room) {
      add("Use", room.uses?.join(", "), field("uses"));
      add("Area", room.area_m2 + " m²");
      if (room.net_area_m2 !== undefined) add("Net area", room.net_area_m2 + " m²");
    }
    const h = summary.heights;
    add("Floor to floor", mm(ir.storeyHeight), storeyHeight ? "Plan" : "Default");
    if (h?.clear_height !== undefined)
      add("Clear height", mm(h.clear_height), h.clear_height_source === "authored" ? "Plan" : "Derived");
    else add("Clear height", "Unspecified", "Resolved");
    add("Finish", extras.finish, field("floor", "boards"));
    const path = summary.circulation?.rooms.find((r) => r.roomId === id);
    if (path?.bottleneckClearWidthMm != null) add("Route bottleneck", "≈ " + mm(path.bottleneckClearWidthMm));
    if (path?.walkDistanceMm != null) add("Walk from entry", "≈ " + mm(path.walkDistanceMm));
  } else if (kind === "wall") {
    const w = [...lv.walls, ...(lv.demolished ?? [])].find((w) => w.id === id);
    if (w) {
      add("Category", w.category, "Resolved");
      add("Thickness", mm(wall?.thickness ?? w.thickness / 1000), field("thickness", w.category ?? ""));
      add(
        "Design height",
        mm(wall?.height ?? w.height / 1000),
        local && "height" in local ? "Plan" : storeyHeight ? "Inherited" : "Default",
      );
      if (Math.abs(height - w.height / 1000) > 0.001) add("Built height", mm(height), "Preview");
      add("Material", w.material, field("material"));
      add("Openings", w.cuts.length);
    }
    if (wall) add("Centreline", mm(wallCentrelineLength(wall)));
  } else if (kind === "door" || kind === "window" || kind === "opening") {
    const o = lv.openings.find((o) => o.kind === kind && o.id === id);
    if (o) {
      const win = summary.windows.find((w) => w.id === id);
      const type = o.doorKind ?? win?.kind;
      if (type) add("Type", type.replaceAll("_", " "), field("doorKind", "windowKind"));
      // Format the resolved millimetres once. Scene3D has already rounded to whole micrometres.
      const cut =
        element?.kind === "door" || element?.kind === "window" || element?.kind === "opening" ? element : undefined;
      const sill = cut && cut.kind !== "opening" ? (cut.sill ?? 0) : o.sill / 1000;
      const head = cut?.head ?? o.head / 1000;
      add("Width", mm(cut?.width ?? o.width / 1000), local?.kind === "walls" ? "Derived" : field("width"));
      add("Height", mm(head - sill), kind === "window" || local?.kind === "walls" ? "Derived" : field("head"));
      if (kind === "window") {
        add("Sill", mm(sill), field("sill"));
        add("Head", mm(head), field("head"));
        if (win?.room) add("Room", roomName(win.room));
        add("Facing", win?.facing);
      } else {
        const opening = (kind === "door" ? summary.doors : summary.openings)?.find((d) => d.id === id);
        add(
          "Connects",
          opening?.between.map((end, i) => (i === 0 && outside?.has(id) ? end : roomName(end))).join(" ↔ "),
        );
      }
      if (o.doorKind === "hinged" || o.doorKind === "double") {
        const into = local?.kind === "door" ? local.swingInto : undefined;
        const building = local?.kind === "door" ? local.swingBuilding : undefined;
        add(
          "Swing",
          into ? "Into " + roomName(into) : (building ?? o.swing),
          field("swingInto", "swingBuilding", "swing"),
        );
        add("Hinge", o.hinge, field("hinge", "hingeNear"));
      } else add("Slide", o.slide, field("slide"));
      add("Host wall", o.host);
    }
  } else if (kind === "stair" && stair) {
    add("Direction", stair.dir, field("dir"));
    add("Width", mm(element?.kind === "stair" ? element.width : stair.width / 1000), field("width"));
    add("Rise", mm(Number(extras.rise_mm)));
    add("Risers", extras.risers);
    if (extras.risers) add("Riser height", mm(Number(extras.rise_mm) / Number(extras.risers)));
    stair.flights?.forEach((f, i) => {
      const run = f.foot === "left" || f.foot === "right" ? f.size.w : f.size.h;
      if (f.treads) add("Flight " + (i + 1), f.treads + " × " + mm(run / 1000 / f.treads));
    });
    const winders = stair.landings?.reduce((sum, l) => sum + (l.winders?.length ?? 0), 0);
    if (winders) add("Winders", winders, field("pieces"));
  } else if (kind === "furniture") {
    const f = lv.furniture.find((f) => f.id === id);
    if (f) {
      add("Type", f.category.replaceAll("_", " "), field("category"));
      if (f.room) add("Room", roomName(f.room));
      const size = element?.kind === "furniture" ? element.size : undefined;
      add("Footprint", mm(size?.w ?? f.size.w / 1000) + " × " + mm(size?.h ?? f.size.d / 1000), field("size"));
      add("Rotation", f.yawDeg + "°", "Resolved");
      add("Height", mm(height), "Default");
    }
  } else {
    if (kind === "column") {
      const col = lv.columns.find((c) => c.id === id);
      const size = element?.kind === "column" ? element.size : undefined;
      if (col)
        add("Section", mm(size?.w ?? col.size.w / 1000) + " × " + mm(size?.h ?? col.size.h / 1000), field("size"));
    }
    if (item === "roof_window") {
      add("Host roof", extras.roof, "Resolved");
    } else if (kind === "roof") {
      const form = lv.roofs.find((r) => r.id === id)?.fields?.form;
      add("Form", extras.form, form === "authored" ? "Plan" : form === "derived" ? "Derived" : "Default");
      if (extras.form === "flat") add("Thickness", mm(height), "Default");
      else {
        if (roofBuildUp !== undefined) add("Vertical build-up", mm(roofBuildUp), "Default");
        add("Overall height", mm(height), "Preview");
      }
    } else if (kind === "slab") {
      const authored = ir._ceiling?.slab ?? (lv.slab === undefined ? undefined : lv.slab / 1000);
      const clamped = authored !== undefined && Math.abs(authored - height) > 0.001;
      if (clamped) add("Specified thickness", mm(authored), "Plan");
      add(
        "Thickness",
        mm(clamped ? height : (authored ?? height)),
        clamped ? "Preview" : authored === undefined ? "Default" : "Plan",
      );
    } else {
      add("Form", extras.form, "Default");
      add("Height", mm(height), "Preview");
    }
    add("Style", extras.style, "Resolved");
    add("Surface", extras.surface, "Resolved");
  }
  add("Base elevation", mm(box.lo[1]), "Preview");
  return {
    id,
    kind,
    kindLabel: kinds[item],
    level,
    title,
    box,
    anchor: surfaceAnchor(parts),
    keys: parts.map((p) => p.key),
    span: local ? range : undefined,
    rows,
  };
}

export function catalogue(
  mesh: Mesh3D,
  scene: Scene3D,
  storeys: Storey[],
  plan: PlanNode,
  summaryFor: (level: number) => SceneSummary,
) {
  const syntax = statements(plan);
  const buildup = mesh.assumptions.find((a) => a.kind === "roof" && a.field === "pitched_thickness_mm")?.value;
  const vertical =
    typeof buildup === "object" && buildup && "vertical" in buildup && typeof buildup.vertical === "number"
      ? buildup.vertical
      : undefined;
  const elements: Element3d[] = [];
  // A terrain's bare ground reaches as far as the survey: the tools are sized by the rest, as the camera is.
  const sized: Element3d[] = [];
  const byKey = new Map<string, Element3d>();
  for (const [i, lv] of scene.levels.entries()) {
    const groups = new Map<string, MeshNode[]>();
    for (const node of mesh.nodes) {
      if (node.level !== lv.level) continue;
      const key = node.kind + ":" + node.id;
      const group = groups.get(key) ?? [];
      group.push(node);
      groups.set(key, group);
    }
    if (!groups.size) continue;
    const summary = summaryFor(lv.level);
    const outside = Object.hasOwn(summary.input_graph, "exterior")
      ? outsideConnectors(summary.access.edges)
      : undefined;
    for (const parts of groups.values()) {
      const { kind, id } = parts[0];
      const stair =
        kind === "stair"
          ? (lv.stairs.find((s) => s.dir === "up" && s.id === id) ??
            scene.levels[i + 1]?.stairs.find((s) => s.dir === "down" && s.id === id))
          : undefined;
      // The mesh belongs to the lower level. A down stair's dimensions and source span belong to the level above.
      const source = stair?.dir === "down" ? storeys[i + 1] : storeys[i];
      const e = detail(parts, lv, source.ir, summary, outside, plan, syntax, stair, vertical);
      elements.push(e);
      if (parts.some((n) => n.part !== TERRAIN_PART)) sized.push(e);
      for (const key of e.keys) byKey.set(key, e);
    }
  }
  return { elements, byKey, box: bounds(sized.length ? sized : elements) };
}
export type Catalogue = ReturnType<typeof catalogue>;
