/**
 * Room-graph reachability: builds the room-connectivity graph from doors/openings
 * (rooms + the literal "exterior") once, then — per room, in source order — emits
 * W_BATH_VIA_BEDROOM and W_ROOM_UNREACHABLE, preserving the historical interleaving.
 *
 * The graph is the `"probe"` access graph `describe().access` reads too: a connector
 * touching 3+ rooms joins the room on each face of its host wall, or nothing when the
 * probe cannot decide (see `AmbiguityPolicy` in `analyze.ts`; `test/access-policy.test.ts`
 * holds every surface to one reachability answer).
 *
 * On a storey with no door from the ground that a shaft nevertheless reaches, the room
 * the shaft lands in is the source — coming down the stairs and out of the front door
 * below IS a way out — so the same search answers the same question one storey up. Such a
 * storey's exterior doors open onto balconies (or over a lower storey's footprint: RM9.10,
 * `buildingGround`), each its own node: walked through, never started from (PS0.3, `describe().access`
 * counts from the same sources). On a storey walked from the outside, a door over a lower storey's
 * footprint that is no way in (`BuildingContext.roofDoors`) is no start either. A single-storey
 * plan has no such source and is unchanged.
 */

import {
  accessDigraph,
  EXTERIOR_NODE,
  isBedroom,
  reachFrom,
  roomUses,
  storeyWalkDigraph,
  wetRoomsOnlyViaBedroom,
} from "../../analyze.js";
import { missedRooms, opensOntoNoFloor } from "../../analyze/connectors.js";
import type { Diagnostic } from "../../diagnostics.js";
import type { LintContext, LintRule } from "../context.js";
import { capFirst } from "../../naming.js";
import { mm } from "../measure.js";
import { wallRef } from "../../wall-ref.js";
import { hasWayIn } from "./per-room.js";

export const reachability: LintRule = {
  name: "reachability",
  family: "reachability",
  layer: "validity",
  stage: "openings",
  codes: ["W_BATH_VIA_BEDROOM", "W_ROOM_UNREACHABLE"],
  check(ctx: LintContext): Diagnostic[] {
    const { rooms, connectors, roomRects, nameOf, at, building, access, skip, ir } = ctx;
    const out: Diagnostic[] = [];
    // W_BATH_VIA_BEDROOM asks which rooms are bedrooms and which are wet rooms; a room with no
    // classified use is neither, so it is declared to the coverage report (PS2.13).
    for (const r of rooms) if (roomUses(r).size === 0) skip("no-uses", r);
    const g = accessDigraph(
      rooms.map((r) => r.id),
      access().edges,
    );
    // A shaft arriving from a reachable storey is this floor's entrance.
    const arrivals = building.arrivalRooms.filter((id) => roomRects.has(id));
    // A door or opening of the room that joins it to nothing: no floor behind it, and a host that
    // is not `exterior`, so the face behind decides nothing (`faceConnection`). Most often a wall to
    // the outside written as a partition (a store opening onto a balcony): the room has a door, yet
    // the generic hint would ask for one. An end that joins nothing for another reason (the far
    // face holds a room the door's point does not touch) gets no such hint (`opensOntoNoFloor`).
    const roomIdSet = new Set(rooms.map((x) => x.id));
    const deadEndHints = (id: string): string[] =>
      access()
        .edges.filter((e) => {
          if (
            !e.between.includes(id) ||
            e.hostCategory === undefined ||
            e.hostCategory === "exterior" ||
            !e.between.some((n) => n !== id && n !== EXTERIOR_NODE && !roomIdSet.has(n))
          )
            return false;
          const c = connectors.find((x) => x.id === e.doorId && x.kind === e.kind);
          return c !== undefined && opensOntoNoFloor(c, id, roomRects);
        })
        .map((e) => {
          const what = e.kind === "opening" ? "opening" : "door";
          const wall = e.hostWallId ? ` in wall "${e.hostWallId}"` : "";
          return (
            `Its ${what} "${e.doorId}"${wall} opens onto no room: there is no floor behind it, and the wall is ` +
            `\`${e.hostCategory}\`, not \`exterior\`, so it joins nothing. If it leads outside ` +
            `(onto a balcony, a deck or the ground), make that wall \`exterior\`; otherwise draw the room it opens into.`
          );
        });
    // A door the room has already, whose point joins it to nothing across a thick wall (RM9.141): asking for one more
    // door hides that. Read once, and only when a room is reported.
    let missed: Map<string, string[]> | undefined;
    const readMissed = (): Map<string, string[]> => {
      const by = new Map<string, string[]>();
      const names = new Map(rooms.map((r) => [r.id, nameOf(r)]));
      const tol = `${mm(ctx.rules.tolMm)} mm`;
      for (const c of connectors) {
        const of = missedRooms(c, roomRects, ctx.rules.tolMm);
        if (!of) continue;
        const [a, b] = of.rooms.map((id) => names.get(id));
        const host = c.host!;
        const what = `Its ${c.kind} "${c.id}" stands in ${wallRef(ir.walls, host)} between ${a} and ${b} but does not join them: a ${c.kind} joins the rooms within ${tol} of its point, and that wall is ${mm(host.thickness)} mm thick.`;
        // A placed part is written in its own frame, so the plan's coordinates would be wrong in it.
        const at = of.centred && c._instance === undefined ? `: \`at (${mm(of.centred.x)},${mm(of.centred.y)})\`` : "";
        const hint = of.centred
          ? `${what} Move the ${c.kind} onto the wall's centreline${at}.`
          : `${what} Draw both rooms to within ${tol} of the wall's centreline, and the ${c.kind} on it.`;
        for (const id of of.rooms) by.set(id, [...(by.get(id) ?? []), hint]);
      }
      return by;
    };
    const missedHints = (id: string): readonly string[] => {
      missed ??= readMissed();
      return missed.get(id) ?? [];
    };
    const isBedroomId = (id: string): boolean => {
      const r = rooms.find((x) => x.id === id);
      return r ? isBedroom(r) : false;
    };
    if (g.out(EXTERIOR_NODE).length > 0 || arrivals.length > 0) {
      // Where a shaft arrives, the storey has no door from the ground (`arrivalRooms` is empty on
      // every other storey): its exterior doors open onto balconies, which are ways THROUGH (out
      // of one room and in at another), not ways in from the street (PS0.3).
      // Walked through, each balcony is its own node: a room opening only onto one balcony is not
      // reached from a room opening onto another (RM1.3b, `separateBalconies`).
      // Walked from the outside, a door over a lower storey's footprint that is no way in (RM9.10,
      // `BuildingContext.roofDoors`) is no start: nothing is reached through it.
      const exterior = arrivals.length === 0;
      const roofDoors = building.roofDoors;
      const walk =
        exterior && (roofDoors === undefined || roofDoors.size === 0)
          ? g
          : storeyWalkDigraph(
              rooms.map((r) => r.id),
              access().edges,
              ir,
              exterior,
              roofDoors,
            );
      const reachAll = reachFrom(walk, { extraSources: arrivals, exterior });
      const reachNoBed = reachFrom(walk, { extraSources: arrivals, avoid: isBedroomId, exterior });
      // Per storey, as every rule here runs: a wet room on another floor excuses nothing.
      const viaBedroom = wetRoomsOnlyViaBedroom(rooms, reachAll, reachNoBed);
      for (const r of rooms) {
        // A wet room reachable from the entrance only by passing through a bedroom, on a
        // storey with no wet room that avoids one.
        if (viaBedroom.has(r.id)) {
          out.push({
            severity: "warning",
            code: "W_BATH_VIA_BEDROOM",
            ...at(r),
            message: `${capFirst(nameOf(r, "bathroom"))} is reachable only through a bedroom.`,
            hints: [
              "Connect it to a hall or living space — or, if it is an en-suite, add a second bathroom or WC on the same storey that is reached without passing through a bedroom.",
            ],
          });
        }
        // Has a way in (so not W_ROOM_DISCONNECTED) yet no path
        // back to the entrance — a sealed-off pocket. Only meaningful when an
        // entrance exists (else W_NO_ENTRANCE already covers the whole plan).
        if (hasWayIn(ctx, r) && !reachAll.has(r.id)) {
          out.push({
            severity: "warning",
            code: "W_ROOM_UNREACHABLE",
            ...at(r),
            message: `${capFirst(nameOf(r, "room"))} can't be reached from the entrance.`,
            hints: [
              ...missedHints(r.id),
              ...deadEndHints(r.id),
              "Add a door or cased `opening` linking it (directly or through a hall) to a space that reaches the entrance.",
            ],
          });
        }
      }
    } else if (rooms.length > 0) skip("no-entrance"); // W_NO_ENTRANCE reports the plan itself
    return out;
  },
};
