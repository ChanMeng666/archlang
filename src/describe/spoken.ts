/**
 * The words an accessible drawing is read aloud in (card RM7.1): how the `<desc>` names a room and
 * a way in where `describe()`'s caption prints an id (backlog A.3), and what a `dims auto` figure
 * says (A.1).
 *
 * A module of its own, handed in from outside the compile path as the deprecated `view`'s drawer
 * is (`compileUncached`, `src/compile-uncached.ts`; the public `toScene`, `src/to-scene.ts`):
 * esbuild splits shared code by the files each build entry reaches, and the playground's embed
 * page, which never compiles with `accessible`, loads everything `src/compile-path.ts` reaches.
 * So nothing that entry reaches may import this file (`test/compile-path-intent.test.ts`), nor the
 * caption's own (`./caption.ts`, RM9.510; `test/compile-path-off.test.ts`). `captionsIn(SPOKEN)` is what
 * `compile()` and the playground's accessible preview receive. A compile without captions leaves
 * the `<desc>` empty.
 */
import { type AccessGraph, EXTERIOR_NODE } from "../analyze.js";
import { doorFacesBalcony } from "../analyze/storey-walk.js";
import { edgeConnector } from "../analyze/door-pair-spans.js";
import type { RDoor, ROpening } from "../ir.js";
import type { Spoken, SpokenInputs } from "./caption.js";
import { diameterText, radiusText } from "../geometry/arc.js";

/** How many phrases a clause says before it counts the rest, as the caption's id list does. */
const SPOKEN_ENTRANCE_CAP = 2;
const COUNT_WORDS = ["two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const counted = (n: number): string => COUNT_WORDS[n - 2] ?? String(n);

/**
 * Each room's spoken name, in room order: its `label`, or for a room the plan never named (no
 * `label`, or an empty one) `Room <n>`, its position among such rooms of the storey. That is the
 * number its control's `aria-label` carries (`toScene`, `src/to-scene.ts`).
 */
function roomNames(rooms: readonly { label?: string }[]): string[] {
  let unnamed = 0;
  return rooms.map((r) => r.label || `Room ${++unnamed}`);
}

/**
 * The ways in, in words: `entrance via the door to Hall`, where `describe()`'s caption prints the
 * element's id (`entrance via d_front`). A door or a cased opening has no name in the language, so
 * it is told by its kind and the room it leads into, as a fixture's `aria-label` is told by its
 * room. `""` when there is none to say.
 *
 * - Ways in of one kind into ONE room are said once with their number: `two doors to Hall`.
 * - Rooms are told apart by id, never by name. Several rooms of one name are said to be several:
 *   `a door to each of two rooms called Studio`, or `three doors to two rooms called Studio` when
 *   one of them has more than one.
 * - A door onto an `outdoor balcony` is no way in from the ground and is not said, by the test the
 *   circulation and privacy analyses use (`doorFacesBalcony`, as `entranceWays` reads it).
 * - The first {@link SPOKEN_ENTRANCE_CAP} phrases are said, in the order their first way in
 *   stands, and the ways in of the others are counted (`and 3 more`).
 *
 * The edges read are the entrance edges themselves: joining, with the outside at exactly one end
 * (`accessGraphOf`), so each way in is told by its own edge.
 */
function entranceClause(graph: AccessGraph, inp: SpokenInputs, names: readonly string[]): string {
  const nameOf = new Map(inp.rooms.map((r, i) => [r.id, names[i]!]));
  const balconies = inp.outdoors.filter((o) => o.surface === "balcony");
  const connectors = new Map<string, RDoor | ROpening>([...inp.doors, ...inp.openings].map((c) => [c.id, c]));
  // One per (kind, room), in the order its first way in stands.
  const perRoom = new Map<string, { kind: string; name: string; n: number }>();
  let total = 0;
  for (const e of graph.edges) {
    const [a, b] = e.between;
    if (e.ambiguous || a === "" || b === "" || !e.exterior || (a === EXTERIOR_NODE) === (b === EXTERIOR_NODE)) continue;
    const c = edgeConnector(e, connectors);
    if (c && doorFacesBalcony(c, inp.rooms, balconies)) continue;
    total++;
    const room = a === EXTERIOR_NODE ? b : a;
    const key = `${e.kind} ${room}`;
    const seen = perRoom.get(key);
    if (seen) seen.n++;
    else perRoom.set(key, { kind: e.kind, name: nameOf.get(room) ?? room, n: 1 });
  }
  if (total === 0) return "";
  // Rooms that sound the same (one kind, one name) make one phrase, which says how many they are.
  const phrases = new Map<string, { kind: string; name: string; rooms: number; ways: number }>();
  for (const g of perRoom.values()) {
    const key = `${g.kind} ${g.name}`;
    const p = phrases.get(key);
    if (p) {
      p.rooms++;
      p.ways += g.n;
    } else phrases.set(key, { kind: g.kind, name: g.name, rooms: 1, ways: g.n });
  }
  const said: string[] = [];
  let rest = 0;
  for (const p of phrases.values()) {
    if (said.length === SPOKEN_ENTRANCE_CAP) rest += p.ways;
    else if (p.rooms > 1) {
      const many = `${counted(p.rooms)} rooms called ${p.name}`;
      said.push(
        p.ways === p.rooms
          ? `${p.kind === "opening" ? "an" : "a"} ${p.kind} to each of ${many}`
          : `${counted(p.ways)} ${p.kind}s to ${many}`,
      );
    } else said.push(p.ways > 1 ? `${counted(p.ways)} ${p.kind}s to ${p.name}` : `the ${p.kind} to ${p.name}`);
  }
  return `entrance${total === 1 ? "" : "s"} via ${said.join(", ")}${rest > 0 ? `, and ${rest} more` : ""}`;
}

/** A numeric length, whether printed with a decimal comma or taken directly from the room stamp. */
const spokenLength = (n: string) => `${n.replace(",", ".")} millimetres`;

/**
 * What a `dims auto` figure says aloud (backlog A.1): `Dimension 3400 millimetres`, a curved wall's
 * `R6000` as `Radius 6000 millimetres`, a round room's `φ12000` as `Diameter 12000 millimetres`.
 * The model's unit is the millimetre (`units mm` is the only one the language takes). The number is
 * said with a decimal point whatever mark the sheet prints (`4199,75` is drawn, `4199.75` is said:
 * a comma between digits is read as a thousands mark in English). Any other text is said as drawn.
 * It says that the number is a length and its unit; it does not say which span it measures.
 */
export function dimSpoken(figure: string): string {
  const r = radiusText(0, () => "");
  const d = diameterText(0, () => "");
  const [word, n] = figure.startsWith(r)
    ? ["Radius", figure.slice(r.length)]
    : figure.startsWith(d)
      ? ["Diameter", figure.slice(d.length)]
      : ["Dimension", figure];
  // A plain decimal number as a sheet prints one: digits, with at most one decimal mark between
  // them, a point or the comma a sheet's `decimal` setting writes.
  return /^\d+(?:[.,]\d+)?$/.test(n) ? `${word} ${spokenLength(n)}` : `Dimension ${figure}`;
}

/** The words `compile()` and the public `toScene` hand the drawing. */
export const SPOKEN: Spoken = {
  caption(graph, inp) {
    const names = roomNames(inp.rooms);
    return { names, entrances: entranceClause(graph, inp, names) };
  },
  clear(el) {
    if (el.kind !== "room" || !el._clearSize) return;
    const [x, y] = el._clearSize;
    return { clearSizeSpoken: `clear size ${spokenLength(x)} by ${spokenLength(y)}` };
  },
  // One pass over the nodes `dims auto` drew: each is visited once, and the drawing budget
  // (`MAX_DRAW_UNITS`) already bounds how many there are.
  dims(nodes, ranges) {
    for (const { from, to } of ranges) {
      for (let i = from; i < to; i++) {
        const node = nodes[i]!;
        // Such a figure belongs to no element; one that did would be named by its control.
        if (node.prim.t === "text" && node.elementId === undefined)
          nodes[i] = { ...node, spoken: dimSpoken(node.prim.value) };
      }
    }
  },
};
