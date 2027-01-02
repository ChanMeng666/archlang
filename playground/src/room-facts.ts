/**
 * The words the drawing's facts are said in: the facts line under it, the hover tooltip and the
 * room's facts card. Pure (no DOM): every figure is describe()'s, read off the summary, never
 * measured here and never typed. An area says which area it is and a size says what it measures:
 *
 * - an area is the room's NET internal area (`net_area_m2`, ADR 0027) when describe() computed one,
 *   else its centreline area (`area_m2`, to the middle of every wall), each labelled so;
 * - a size is the room's shape on wall centrelines: a rectangle's width × depth, a circle's
 *   diameter, and for any other shape the extent of its ring with a tilde, since an L or a
 *   trapezoid has no single width.
 */
import type { RoomSummary, SceneSummary } from "archlang";
import { outsideConnectors } from "../../site-shared/outside-connectors.js";
import { clusterCut, cutPoints } from "archlang/text-cuts";
import { areaText, factsParts as partsWith } from "./facts-line.js";

// The facts line's own words live in a plain .js module, which scripts/gen-static.mjs reads too.
export { areaText, sourceLines } from "./facts-line.js";

type Storey = Pick<SceneSummary, "totals" | "rooms">;

// An object written here, never `import * as`: a namespace handed on as a value makes the bundler build it with its
// runtime helper, and that chunk would join every visit's first load.
const cuts = { clusterCut, cutPoints };

/** The facts line in its parts, with the compiler's rule for cutting a name. */
export const factsParts = (source: string, storeys: readonly Storey[], level: number | null | "all") =>
  partsWith(source, storeys, level, cuts);

/** A single storey, named when the drawing has level blocks. */
export const factsLine = (source: string, summary: Storey, level: number | null): string =>
  factsParts(source, [summary], level).parts.join("");

/** The 3D preview's combined view. The top-level totals describe only the lowest storey. */
export const factsLineAll = (source: string, levels: readonly Storey[]): string =>
  factsParts(source, levels, "all").parts.join("");

/** The subset of a describe() room the tooltip and the card read. */
export type FactsRoom = Pick<
  RoomSummary,
  | "id"
  | "label"
  | "uses"
  | "area_m2"
  | "net_area_m2"
  | "bbox"
  | "floor_polygon"
  | "floor_circle"
  | "floor_arcs"
  | "adjacent"
>;

/** The room's name: its label, else its id. */
export const roomName = (r: Pick<RoomSummary, "id" | "label">): string => r.label || r.id;

/** Whether `ring` is exactly the axis-aligned rectangle `box` (any start, either direction). */
function isBox(ring: readonly { x: number; y: number }[], box: RoomSummary["bbox"]): boolean {
  if (ring.length !== 4) return false;
  const xs = new Set([box.x, box.x + box.w]);
  const ys = new Set([box.y, box.y + box.h]);
  const corners = new Set(ring.map((p) => `${p.x},${p.y}`));
  if (corners.size !== 4 || !ring.every((p) => xs.has(p.x) && ys.has(p.y))) return false;
  // Consecutive corners share an x or a y: a rectangle's edges, not its diagonals.
  return ring.every((p, i) => {
    const q = ring[(i + 1) % 4]!;
    return p.x === q.x || p.y === q.y;
  });
}

/** The room's size on wall centrelines, with what it measures. */
export function sizeText(r: Pick<RoomSummary, "bbox" | "floor_polygon" | "floor_circle">): string {
  const mm = (n: number) => String(Math.round(n));
  if (r.floor_circle) return `⌀ ${mm(2 * r.floor_circle.r)} mm (centreline)`;
  const b = r.bbox;
  if (isBox(r.floor_polygon, b)) return `${mm(b.w)} × ${mm(b.h)} mm (centreline)`;
  return `~${mm(b.w)} × ${mm(b.h)} mm (extent)`;
}

/** The hover tooltip: name · area · size. */
export function roomTip(r: FactsRoom): string {
  return `${roomName(r)} · ${areaText(r.net_area_m2, r.area_m2)} · ${sizeText(r)}`;
}

/** What the room's facts card shows. */
export interface RoomCardFacts {
  name: string;
  area: string;
  /** The centreline area, when the headline area is the net one. */
  centreline?: string;
  size: string;
  /** Its uses, declared or inferred ("living, kitchen"), or "not stated". */
  use: string;
  /** The rooms whose edges touch it, by name. */
  neighbours: string[];
  doors: number;
  windows: number;
  /** Was reading which rooms the windows serve stopped at its step limit? `windows` then counts none of them. */
  windowsUnread?: boolean;
  /** Its cased openings (leaf-less), describe()'s `openings`. */
  openings: number;
}

/** The card for `room`, its neighbours and openings read from the same summary. */
export function roomCardFacts(
  room: FactsRoom,
  summary: Pick<SceneSummary, "rooms" | "doors" | "windows" | "openings" | "access">,
): RoomCardFacts {
  const outside = room.id === "exterior" ? outsideConnectors(summary.access.edges) : undefined;
  const touches = (d: { id: string; between: string[] }) => d.between.includes(room.id, outside?.has(d.id) ? 1 : 0);
  const names = new Map(summary.rooms.map((r) => [r.id, roomName(r)]));
  return {
    name: roomName(room),
    area: areaText(room.net_area_m2, room.area_m2),
    ...(room.net_area_m2 !== undefined ? { centreline: `${room.area_m2} m² (centreline)` } : {}),
    size: sizeText(room),
    use: room.uses.length > 0 ? room.uses.join(", ") : "not stated",
    neighbours: room.adjacent.map((id) => names.get(id) ?? id),
    doors: summary.doors.filter(touches).length,
    windows: summary.windows.filter((w) => w.room === room.id).length,
    ...(summary.windows.some((w) => w.room_omitted) ? { windowsUnread: true } : {}),
    openings: summary.openings.filter(touches).length,
  };
}

/** A room's openings in plain words, only the kinds it has: "2 doors · 1 window · 6 openings", or "none".
 *  Windows nobody matched to rooms are said so: "1 door · windows not checked". */
export function openingsText(f: Pick<RoomCardFacts, "doors" | "windows" | "openings" | "windowsUnread">): string {
  const parts = [
    [f.doors, "door"],
    [f.windows, "window"],
    [f.openings, "opening"],
  ] as const;
  const said = parts.filter(([n]) => n > 0).map(([n, one]) => `${n} ${one}${n === 1 ? "" : "s"}`);
  if (f.windowsUnread) said.push("windows not checked");
  return said.length > 0 ? said.join(" · ") : "none";
}
