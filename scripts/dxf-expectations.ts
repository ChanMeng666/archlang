/** The drawing a reader should find. No DXF writer, CAD parts, or serialized groups are inputs. */
import { deepStrictEqual } from "node:assert/strict";
import type { Point } from "../src/ast.js";
import type { describe, Scene } from "../src/index.js";
import type { RDim, ResolvedPlan, RRoom } from "../src/ir.js";
import { drawnAutoDims } from "../src/scene-drawn.js";
import { curveOnSheet, type DimStroke, dimTextPrim } from "../src/elements/dim.js";
import { sheetText, type SheetText } from "../src/sheet-text.js";
import { fmt4 } from "../src/num-format.js";
import { textLines } from "../src/text-layout.js";
import { plainText } from "../src/text-safe.js";
import { outlineStamp, roomStamp } from "../src/room-stamp.js";
import { storeyStampAreas } from "../src/analyze/stamp-areas.js";
import { withNetAreaBudget } from "../src/analyze/net-area-memo.js";
import { measureRoomAreas } from "../src/sheet-tables.js";
import { chargeSteps, withStepMeter } from "../src/expr.js";

// Four decimals for dimension points, angles and TEXT. A-AREA vertices retain full precision.
const cad = ({ x, y }: Point) => [Number(fmt4(x)), Number(fmt4(-y))];

function dimension(dm: RDim, scene: Scene, words: SheetText, automatic: boolean) {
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
      // An author's explicit text stays an override even if it currently matches the measurement.
      override:
        !automatic && dm.text !== undefined
          ? plainText(dm.text) || " "
          : label.value === String(Math.round(mm))
            ? ""
            : plainText(label.value) || " ",
      mm,
    },
  ];
}

/**
 * Read the ink, independent of the array that supplies both Scene.parts and drawnAutoDims.
 * On an annotated page written dimensions have elementKind. An automatic one ends in
 * a line, two ticks and text. Only a chain has two witness strokes before that line.
 * Reading those starts separately matters on a stepped facade. Reading the final ink also
 * follows moved or omitted thickness figures and counts a shared curve call-out just once.
 */
function automaticDimensions(scene: Scene) {
  chargeSteps(scene.nodes.length);
  const dimensions: ReturnType<typeof dimension> = [];
  const strokes: DimStroke[] = [];
  for (const { layer, elementKind, prim, marginInk } of scene.nodes) {
    if (layer !== "dims" || elementKind !== undefined) continue;
    // The line of wall thicknesses (card RM9.621) is words of its own, never the text of a figure.
    if (prim.t === "text" && marginInk && strokes.length === 0) continue;
    if (prim.t === "line") {
      strokes.push(prim);
      continue;
    }
    const chain = strokes.length === 5;
    if (prim.t !== "text" || (!chain && strokes.length !== 3)) throw new Error("Incomplete automatic dimension");
    const line = strokes.at(-3)!;
    const dx = line.b.x - line.a.x;
    const dy = line.b.y - line.a.y;
    const mm = Math.hypot(dx, dy);
    const degrees = (Math.atan2(-dy, dx) * 180) / Math.PI;
    // Require the printed integer to agree with the ink before expecting a live measure.
    const whole = /^\d+$/.test(prim.value);
    if (whole && prim.value !== String(Math.round(mm))) {
      throw new Error(`Automatic dimension prints ${prim.value} on a ${mm} mm line`);
    }
    if (mm)
      dimensions.push({
        a: cad(chain ? strokes[0]!.a : line.a),
        b: cad(chain ? strokes[1]!.a : line.b),
        line: cad(line.b),
        text_at: cad(prim.at),
        angle: Number(fmt4(degrees < 0 ? degrees + 360 : degrees)),
        override: whole ? "" : plainText(prim.value) || " ",
        mm,
      });
    strokes.length = 0;
  }
  if (strokes.length) throw new Error("Missing automatic dimension text");
  return dimensions;
}

export function expectedPage(scene: Scene, ir: ResolvedPlan, rooms: ReturnType<typeof describe>["rooms"]) {
  const result = withStepMeter(0, () => {
    const words = sheetText(ir.sheetText?.entries);
    const automatic = automaticDimensions(scene);
    chargeSteps(ir.elements.length);
    const dims = ir.elements.flatMap((e) => (e.kind === "dim" ? [curveOnSheet(e, words)] : []));
    chargeSteps(2 * dims.length + automatic.length);
    const dimensions = [...dims.flatMap((d) => dimension(d, scene, words, false)), ...automatic];

    // Keep the previous layout check as an additional assertion, never the manifest's source.
    const auto = drawnAutoDims(scene);
    if (!auto) throw new Error("Missing automatic dimension layout");
    // A matching explicit curve call-out also appears in the lint layout, with no second drawing.
    chargeSteps(2 * auto.dims.length + automatic.length);
    const projected = auto.dims.flatMap((d) => (d._curve ? [] : dimension(d, scene, words, true)));
    deepStrictEqual(projected, automatic, "Automatic dimension layout disagrees with the drawing");

    // Read only the position from the final layout. A room's last text is its stamp, even
    // when its name looks like an area. Stamp and describe have separate net-area budgets.
    chargeSteps(scene.nodes.length + ir.elements.length + 2 * rooms.length);
    const anchors = new Map<string, Point>();
    // A name is one TEXT per drawn line; a character past the BMP has no escape, so the file holds `?`.
    const names: { id: string; at: number[]; text: string }[] = [];
    for (const n of scene.nodes)
      if (n.elementKind === "room" && n.elementId && n.prim.t === "text") {
        anchors.set(n.elementId, n.prim.at);
        if (n.prim.weight === undefined) continue;
        for (const line of textLines(n.prim))
          names.push({
            id: n.elementId,
            at: cad(line.at),
            text: Array.from(plainText(line.value), (c) => (c.length > 1 ? "?" : c)).join(""),
          });
      }
    // The two sides of each doorway's cover that run along the wall, face to face: the gap is a hole, so
    // no line closes it but one the door itself draws there (a garage door's shut leaf, on the wall's face).
    // The cover's other two sides are the wall's own jambs.
    const edge = (a: Point, b: Point) => [cad(a), cad(b)];
    const same = (e: number[][]) => e.map(String).sort().join(" ");
    const doorNodes = scene.nodes.filter((n) => n.layer === "doors" || n.layer === "openings");
    const isCover = ({ paint }: Scene["nodes"][number]) => (paint.stroke ?? "none") === "none";
    chargeSteps(2 * doorNodes.length);
    const own = new Set(
      doorNodes.flatMap((n) => {
        if (isCover(n)) return [];
        if (n.prim.t === "line") return [same(edge(n.prim.a, n.prim.b))];
        const pts = n.prim.t === "polygon" ? n.prim.pts : [];
        return pts.map((p, k) => same(edge(p, pts[(k + 1) % pts.length]!)));
      }),
    );
    const gaps = doorNodes.flatMap((n) => {
      if (!isCover(n) || n.prim.t !== "polygon" || n.prim.pts.length !== 4) return [];
      const [a, b, c, d] = n.prim.pts;
      return [edge(a!, b!), edge(c!, d!)].filter((e) => !own.has(same(e)));
    });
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
      // Reserve the reader's vertex, segment and comparison passes before sending the manifest.
      chargeSteps(3 * (room.floor_circle ? 2 : room.floor_polygon.length) + (room.floor_arcs?.length ?? 0));
      const net = scheduled ? scheduled.get(shape) : unscheduled?.get(shape.id);
      const figure = roomStamp(shape, net === undefined ? undefined : net / 1e6);
      needsNote ||= net === undefined || figure !== outlineStamp(shape);
      const suffix =
        net === undefined ? "*" : ir.scheduleNet && room.net_area_m2 !== room.area_m2 ? ` ${words.word("net")}` : "";
      return { id: room.id, at: cad(anchor), text: `${words.num(figure)} m²${suffix}` };
    });
    if (stamps.length !== rooms.length) throw new Error("Room count disagrees with describe");
    return { dimensions, rooms, names, gaps, stamps, basis: words.word("area_basis"), needsNote };
  });
  if ("signal" in result) throw new Error("DXF expectation work exceeded the step budget");
  return result.value;
}
