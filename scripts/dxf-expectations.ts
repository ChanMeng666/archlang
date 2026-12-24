/** The drawing a reader should find. No DXF writer, CAD parts, or serialized groups are inputs. */
import type { Point } from "../src/ast.js";
import type { describe, Scene } from "../src/index.js";
import type { RDim, ResolvedPlan, RRoom } from "../src/ir.js";
import { drawnAutoDims } from "../src/scene-build.js";
import { curveOnSheet, dimTextPrim } from "../src/elements/dim.js";
import { sheetText, type SheetText } from "../src/sheet-text.js";
import { fmt4 } from "../src/num-format.js";
import { plainText } from "../src/text-safe.js";
import { outlineStamp, roomStamp } from "../src/room-stamp.js";
import { storeyStampAreas } from "../src/analyze/stamp-areas.js";
import { withNetAreaBudget } from "../src/analyze/net-area-memo.js";
import { measureRoomAreas } from "../src/sheet-tables.js";
import { chargeSteps, withStepMeter } from "../src/expr.js";

// Four decimals for dimension points, angles and TEXT. A-AREA vertices retain full precision.
const cad = ({ x, y }: Point) => [Number(fmt4(x)), Number(fmt4(-y))];

function dimension(dm: RDim, scene: Scene, words: SheetText) {
  const dx = dm.to.x - dm.from.x;
  const dy = dm.to.y - dm.from.y;
  const mm = Math.hypot(dx, dy);
  if (!mm) return []; // A zero-length statement draws strokes only.
  const degrees = (Math.atan2(-dy, dx) * 180) / Math.PI;
  const label = dimTextPrim(dm, scene.sizes, words.mm);
  const stations = dm.witness ?? dm;
  return [
    {
      a: cad(stations.from),
      b: cad(stations.to),
      line: cad({ x: dm.to.x - (dy / mm) * dm.offset, y: dm.to.y + (dx / mm) * dm.offset }),
      text_at: cad(label.at),
      angle: Number(fmt4(degrees < 0 ? degrees + 360 : degrees)),
      override: dm.text !== undefined ? plainText(dm.text) || " " : /^\d+$/.test(label.value) ? "" : label.value,
      mm,
    },
  ];
}

export function expectedPage(scene: Scene, ir: ResolvedPlan, rooms: ReturnType<typeof describe>["rooms"]) {
  const result = withStepMeter(0, () => {
    const words = sheetText(ir.sheetText?.entries);
    const auto = drawnAutoDims(scene);
    if (!auto) throw new Error("Missing automatic dimension layout");
    // A matching explicit curve call-out also appears in the lint layout, with no second drawing.
    chargeSteps(ir.elements.length + auto.dims.length);
    const dims = ir.elements.flatMap((e) => (e.kind === "dim" ? [curveOnSheet(e, words)] : []));
    const uniqueAuto = auto.dims.filter((d) => !d._curve);
    chargeSteps(2 * (dims.length + uniqueAuto.length));
    const dimensions = [...dims, ...uniqueAuto].flatMap((d) => dimension(d, scene, words));

    // Read only the position from the final layout. A room's last text is its stamp, even
    // when its name looks like an area. Stamp and describe have separate net-area budgets.
    chargeSteps(scene.nodes.length + ir.elements.length + 2 * rooms.length);
    const anchors = new Map<string, Point>();
    for (const n of scene.nodes)
      if (n.elementKind === "room" && n.elementId && n.prim.t === "text") anchors.set(n.elementId, n.prim.at);
    const shapes = ir.elements.filter((e): e is RRoom => e.kind === "room");
    const scheduled = ir.schedule ? withNetAreaBudget(() => measureRoomAreas(shapes, ir.walls)) : undefined;
    const unscheduled = scheduled ? undefined : storeyStampAreas(ir)();
    const byId = new Map(rooms.map((r) => [r.id, r]));
    let needsNote = false;
    chargeSteps(shapes.length);
    const stamps = shapes.map((shape) => {
      const room = byId.get(shape.id);
      const anchor = anchors.get(shape.id);
      if (!room || !anchor) throw new Error(`Missing room facts or stamp position for ${shape.id}`);
      const net = scheduled ? scheduled.get(shape) : unscheduled?.get(shape.id);
      const figure = roomStamp(shape, net === undefined ? undefined : net / 1e6);
      needsNote ||= net === undefined || figure !== outlineStamp(shape);
      const suffix =
        net === undefined ? "*" : ir.scheduleNet && room.net_area_m2 !== room.area_m2 ? ` ${words.word("net")}` : "";
      return { id: room.id, at: cad(anchor), text: `${words.num(figure)} m²${suffix}` };
    });
    if (stamps.length !== rooms.length) throw new Error("Room count disagrees with describe");
    return { dimensions, rooms, stamps, basis: words.word("area_basis"), needsNote };
  });
  if ("signal" in result) throw new Error("DXF expectation work exceeded the step budget");
  return result.value;
}
