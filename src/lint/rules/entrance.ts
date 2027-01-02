/**
 * The building has rooms but no way in.
 *
 * The question is the GEOMETRIC one `describe()` asks — is there a door or cased opening
 * that connects a room to the outside? — read off the shared access graph
 * (`LintContext.access`), so lint and `describe().access.hasEntrance` can never disagree.
 *
 * This rule used to stand down unless some wall carried `category exterior`. That
 * guard silently exempted two whole shapes of plan from ever being asked: a closed shell
 * drawn entirely out of `partition` walls, and rooms with no walls at all. `describe()`
 * reported `hasEntrance: false` for both while `arch lint` said nothing. Component
 * libraries — the case the shell test was standing in for — are covered by
 * `rooms.length > 0` on its own: a library file declares no rooms.
 *
 * On a multi-storey plan a storey reached by a `stair`/`elevator`/`escalator` from a
 * storey that itself reaches the outside HAS a way in — it just isn't a door on this
 * floor — so the rule stands down there (see `src/vertical.ts`) rather than making an upper
 * floor fake a front door to lint clean.
 *
 * A storey it does fire on is judged per storey, so when the building does have a way in on
 * another floor the message says which storey and what is missing there ({@link storeyGap}). A
 * plan of one storey, and a building no storey of which is reached from outside, keep the sentence
 * about the plan, which is true of them.
 */

import { type AccessEdge, EXTERIOR_NODE, type StoreyGround } from "../../analyze.js";
import { storeyGroundOf } from "../../analyze/ground-walk.js";
import { edgeNames } from "../edge-names.js";
import type { Diagnostic } from "../../diagnostics.js";
import { echoName } from "../../element-name.js";
import { capFirst } from "../../naming.js";
import type { RVertical } from "../../vertical.js";
import { escalatorTravel, roomToward, type VerticalConnection, type VerticalStop } from "../../vertical-links.js";
import type { LintContext, LintRule } from "../context.js";
import { closedGroundWords, openCourt, openGround } from "../ground-hint.js";

/** What the warning says: the storey's fact, and in the hint the ids to act on. */
interface Gap {
  message: string;
  hint: string;
}

const ADD_DOOR = "Add a `door` (or a cased `opening`) on an `exterior` wall.";

/** The same, where some of the exterior walls face closed ground. */
const ADD_DOOR_OUT = "Add a `door` (or a cased `opening`) on an `exterior` wall the street or path reaches.";

/** The same, where some of the exterior walls face a court the storey's walls close in. */
const ADD_DOOR_FREE = "Add a `door` (or a cased `opening`) on an `exterior` wall that faces the outside.";

/** A plan of one storey, or a building no storey of which is reached from outside. */
const NO_WAY_IN: Gap = {
  message: "The plan has no exterior door or opening — there is no way into the building.",
  hint: ADD_DOOR,
};

/** A shaft or run in a message, by kind, never by id. */
const kindWord = (kind: RVertical["kind"]): string =>
  kind === "elevator" ? "elevator" : kind === "escalator" ? "escalator" : "stair";

/** Does a person stepping off at `stop` land on no room, from either side? */
const landsOnNoRoom = (stop: VerticalStop): boolean =>
  (stop.steps_off ? [stop.steps_off.below, stop.steps_off.above] : [stop.room]).includes(null);

/**
 * Why a storey of a multi-storey building has no way in. Its own door is missing in every case
 * (the rule reads that first); what differs is why no shaft makes up for it:
 *
 *  1. no storey of the building is reached from outside: the plan's sentence, {@link NO_WAY_IN};
 *  2. a shaft reaches the storey but lands on no room here (`describe` lists the storey as
 *     reachable, and there is no floor to step onto);
 *  3. a shaft stops here but is dead: the rooms it stands in elsewhere cannot be walked to, or the
 *     storeys it joins are cut off as well;
 *  4. a run stands here but only here (`W_STAIR_UNMATCHED` reports the run);
 *  5. no run stands here at all.
 */
function storeyGap(ctx: LintContext, level: number): Gap {
  const { building, verticals } = ctx;
  const reachable = building.reachableLevels ?? new Set<number>();
  if (reachable.size === 0) return NO_WAY_IN;
  const own = `Level ${level} has no exterior door or opening of its own`;
  const here = (building.connections ?? []).filter((c) => c.levels.includes(level));
  const stopOn = (c: VerticalConnection): VerticalStop => c.stops.find((s) => s.level === level)!;
  // The first shaft that carried someone here, not the first that stops here: only that one's
  // landing cures the storey. One that stands in a sealed room below rides in on it, because a stop
  // in no room is active once its storey is reachable, and it is not what reached the storey.
  const landing = [...(building.landedShafts ?? [])]
    .map((id) => here.find((c) => c.id === id))
    .find((c) => c !== undefined && landsOnNoRoom(stopOn(c)));
  if (reachable.has(level) && landing !== undefined) {
    const word = kindWord(landing.kind);
    return {
      message: `${own}, and the ${word} that reaches it lands on no room here, so there is no floor to step off onto.`,
      hint: `Land ${word} \`${landing.id}\` on a room's floor on this storey, or add a room under it. Or: ${ADD_DOOR}`,
    };
  }
  if (here.length > 0) {
    // The hint takes the shaft with a stop on a storey that has a way in: that is the one to mend.
    // A stair with separate ends, and a one-way escalator, are ridden one leg at a time.
    // Start at the closest reachable stop on either side (the lower on a tie).
    const stopElsewhere = (c: VerticalConnection): VerticalStop | undefined => {
      const adjacent = c.kind === "escalator" || c.stops.some((s) => s.steps_off);
      let best: VerticalStop | undefined;
      for (const s of c.stops) {
        if (s.level === level || !reachable.has(s.level)) continue;
        if (!adjacent) return s;
        if (!best || Math.abs(s.level - level) < Math.abs(best.level - level)) best = s;
      }
      return best;
    };
    const dead = here.find((c) => stopElsewhere(c) !== undefined) ?? here[0]!;
    const word = kindWord(dead.kind);
    const other = stopElsewhere(dead);
    const several = `${own}, and none of the ${here.length} stairs, elevators or escalators that stop here leads from a room a person can walk to.`;
    if (other === undefined) {
      return {
        message:
          here.length > 1
            ? several
            : `${own}, and the ${word} that stops here joins it only to storeys with no way in either.`,
        hint: `${capFirst(word)} \`${dead.id}\` stops on levels ${dead.levels.join(", ")}: join one of them to a storey with a way in. Or: ${ADD_DOOR}`,
      };
    }
    // Read the first leg out of the reachable stop, which can be several stops away
    // from this storey. Look back across the same leg to get its actual boarding run.
    if (dead.kind === "escalator") {
      const up = other.level < level;
      const neighbours = (n: number) => building.storeyAt?.(n)?.building.shaftNeighbours?.get(dead.id);
      const next = neighbours(other.level)?.[up ? "above" : "below"];
      const from = next && neighbours(next.level)?.[up ? "below" : "above"]?.run;
      if (next && from && escalatorTravel(from, up ? from : next.run, up ? next.run : from) === (up ? "down" : "up")) {
        const travel = up ? "down" : "up";
        const pair = dead.stops.length === 2;
        const direction = up ? "up" : "down";
        const forward = (n: number) => neighbours(n)?.[up ? "above" : "below"];
        const ahead = (n: number) => (n === level ? undefined : forward(n));
        const behind = neighbours(other.level)?.[up ? "below" : "above"];
        // Changing the boarding stop can turn the previous leg one-way and strand
        // the stop behind it. A stop with its own entrance stays reachable.
        const protect =
          behind?.run.kind === "escalator" &&
          behind.run.dir === direction &&
          !building.storeyAt?.(behind.level)?.building.grounded;
        const onward = ahead(next.level);
        const blocked = onward?.run.kind === "escalator" && onward.run.dir === travel;
        const change = (n: number) => `write the stop on level ${n} as \`dir ${direction}\``;
        // Changing the middle of three identical stops opens both legs. If
        // another leg follows, cover it too, without listing an entire shaft.
        const changed = protect || blocked ? next.level : other.level;
        // Even at the requested destination a changed arrow can point to another stop beyond it.
        const match = (n: number, previous: number) =>
          `Match level ${n} to level ${forward(n)?.level ?? previous} in position and orientation so the high ends agree.`;
        let align = match(changed, other.level);
        let edit = change(changed);
        const last = onward && ahead(onward.level);
        if (onward && last) {
          if (last.level !== level) {
            edit += ` and set every stop from level ${onward.level} through level ${level} to \`dir ${direction}\``;
            align += " Match each further changed stop to the next in that direction, or the previous one at the end.";
          } else if (blocked && last.run.kind === "escalator" && last.run.dir === travel) {
            edit += ` and, for the leg from level ${onward.level} to level ${level}, ${change(level)}`;
            align += ` ${match(level, onward.level)}`;
          }
        }
        return {
          message:
            pair && here.length === 1
              ? `${own}, and the escalator that stops here only carries people away from it: both its stops write \`dir ${travel}\`.`
              : `${own}, and the escalator from level ${other.level} to level ${next.level} only carries people the other way.`,
          hint: `Escalator \`${echoName(dead.id)}\` travels ${travel} between levels ${other.level} and ${next.level}: ${edit} to carry people toward level ${level}. ${align} For a shared \`component\`, use a separate copy for the changed stop. For the same local run, match \`at\`, \`rotate\` and \`mirror\` on the \`place\` statements. Keep the \`void\` over the run. Or draw a second escalator that travels this way. Or: ${ADD_DOOR}`,
        };
      }
    }
    const room = roomToward(other, other.level < level ? "above" : "below");
    return {
      message:
        here.length > 1
          ? several
          : `${own}, and the ${word} that stops here stands in a room nobody can walk to on level ${other.level}.`,
      hint: `On level ${other.level}, ${word} \`${dead.id}\` stands in room \`${room}\`: give that room a door from a room with a way in, or move the ${word} into one. Or: ${ADD_DOOR}`,
    };
  }
  if (verticals.length > 0) {
    const runs = verticals.map((v) => `\`${v.id}\``).join(", ");
    return {
      message:
        verticals.length === 1
          ? `${own}, and its ${kindWord(verticals[0]!.kind)} stops on no other storey, so nothing leads to it.`
          : `${own}, and none of its ${verticals.length} stairs, elevators or escalators stops on another storey, so nothing leads to it.`,
      hint: `Only the id joins two stops: give ${runs} the id of the run it meets on the storey above or below. Or: ${ADD_DOOR}`,
    };
  }
  return {
    message: `${own}, and no stair, elevator or escalator joins it to another storey, so there is no way onto it.`,
    hint: `Draw a \`stair\` with one id on this storey and on a storey with a way in. Or: ${ADD_DOOR}`,
  };
}

/**
 * A plan (or storey `level`) whose only doors to the outside open onto water with nothing walkable
 * drawn over them (`AccessEdge.onto`, backlog 4.5): the doors are there, and lead nowhere a person
 * can go. Ids in the hint only.
 */
function waterGap(water: readonly AccessEdge[], level: number | undefined): Gap {
  const where = level === undefined ? "The plan's" : `Level ${level}'s`;
  const what = water.length === 1 ? "only door to the outside opens" : `${water.length} doors to the outside all open`;
  const ids = water.map((e) => edgeNames(e, (id) => `\`${id}\``)).join(", ");
  return {
    message: `${where} ${what} onto water, so there is no way into the building${level === undefined ? "" : " on this storey"}.`,
    hint: `${ids} ${water.length === 1 && !water[0]!.leaves ? "opens" : "open"} onto an \`outdoor water\` surface with nothing walkable drawn over it at the door: draw a \`deck\` or \`paving\` over the water there (a bridge), or move the water. Or: ${ADD_DOOR}`,
  };
}

/**
 * A plan (or storey `level`) whose doors to the outside open onto ground barriers close off from the
 * street or path it draws (`AccessEdge.closedGround`, RM1.3e) or its walls close in (RM9.613), and onto water if onto anything else.
 */
function closedGap(
  closed: readonly AccessEdge[],
  others: number,
  level: number | undefined,
  ground: StoreyGround,
): Gap {
  const where = level === undefined ? "The plan" : `Level ${level}`;
  const doors =
    closed.length + others === 1
      ? "only door to the outside opens"
      : `${closed.length + others} doors to the outside ${others > 0 ? "" : "all "}open`;
  const list = closed.map(
    (e) =>
      `${edgeNames(e, (id) => `\`${id}\``)} ${e.leaves ? "open" : "opens"} onto ${closedGroundWords(ground, e.closedGround!, (id) => `\`${id}\``)}`,
  );
  const inside = `, so there is no way into the building${level === undefined ? "" : " on this storey"}.`;
  if (ground.courts)
    return {
      message: `${where}'s ${doors} onto ${others > 0 ? "water or " : ""}open ground the storey's walls close in${inside}`,
      hint: `${list.join("; ")}, walled in on every side: ${openCourt(ground)}. Or: ${ADD_DOOR_FREE}`,
    };
  const open = openGround(ground, new Set(closed.map((e) => e.closedGround!)));
  return {
    message: `${where}'s ${doors} onto ground ${others > 0 ? "that is water or " : ""}shut off from the street or path the plan draws${inside}`,
    hint: `${list.join("; ")}, shut in on every side${open === null ? " by the building itself. " : `: ${open}. Or: `}${ADD_DOOR_OUT}`,
  };
}

export const noEntrance: LintRule = {
  name: "no-entrance",
  family: "reachability",
  layer: "validity",
  category: "suspicious",
  stage: "openings",
  codes: ["W_NO_ENTRANCE"],
  check(ctx: LintContext): Diagnostic[] {
    const { rooms, access, building, ir } = ctx;
    if (rooms.length === 0) return [];
    const graph = access();
    const reachedByShaft = building.arrivalRooms.length > 0;
    if (graph.closed_ground_omitted) ctx.skip("closed-ground-budget");
    if (graph.walled_courts_omitted) ctx.skip("walled-courts-budget");
    if (!graph.hasEntrance && !reachedByShaft) {
      const named = (building.storeyCount ?? 1) > 1 && ir.level !== undefined;
      // A door that opens onto water, or onto ground shut off from the street, exists (backlog 4.5, RM1.3e): say so
      // rather than deny the door. A storey with no such door reads exactly as before.
      const water = graph.edges.filter((e) => e.onto !== undefined);
      const closed = graph.edges.filter((e) => e.closedGround !== undefined);
      const gap =
        closed.length > 0
          ? closedGap(closed, water.length, named ? ir.level : undefined, storeyGroundOf(ir))
          : water.length > 0
            ? waterGap(water, named ? ir.level : undefined)
            : named
              ? storeyGap(ctx, ir.level!)
              : NO_WAY_IN;
      return [{ severity: "warning", code: "W_NO_ENTRANCE", message: gap.message, hints: [gap.hint] }];
    }
    return [];
  },
};

/**
 * A door or cased opening to the outside that opens over a lower storey's footprint while its
 * storey has another arrival (RM9.10, ruling RM-D72): the point just outside it, one host-wall
 * thickness off the wall at its centre (`pointOutside`, the probe `doorFacesBalcony` uses), lies on
 * a LOWER storey's drawn footprint (one of its rooms, or inside its closed exterior rings read
 * even-odd), its own storey draws no `outdoor` surface there, and the storey also has a door from
 * the ground that opens over no footprint or a shaft from a storey grounded by one. Such a door is
 * no way in (`buildingGround().notWayIn`): every walk leaves it out as a start. So is one onto a deck
 * on that roof, which is not reported: the deck is the hint's own answer (RM9.532). Where it is the
 * storey's only arrival it keeps the role it always had and is not reported.
 *
 * The plan states no ground level, so the footprint below may be a roof or the part of a storey
 * that reaches further into a hill: the message says what follows if it is a roof, never that it
 * is one. A connector whose outward side the probe cannot tell (a room on both sides, or on
 * neither) is not reported: nothing is guessed. A plan of one storey has none.
 */
export const exteriorDoorOntoRoof: LintRule = {
  name: "exterior-door-onto-roof",
  family: "reachability",
  layer: "validity",
  category: "suspicious",
  stage: "openings",
  codes: ["W_EXTERIOR_DOOR_ONTO_ROOF"],
  check(ctx: LintContext): Diagnostic[] {
    const roof = ctx.building.bareRoofDoors;
    if (!roof || roof.size === 0) return [];
    const { rooms, connectors, access, at, nameOf } = ctx;
    const out: Diagnostic[] = [];
    for (const c of connectors) {
      const below = roof.get(c.id);
      if (below === undefined) continue;
      const e = access().edges.find((x) => x.exterior && x.doorId === c.id);
      const roomId = e ? (e.between[0] === EXTERIOR_NODE ? e.between[1] : e.between[0]) : undefined;
      const room = rooms.find((r) => r.id === roomId);
      const what = c.kind === "door" ? "door" : "opening";
      out.push({
        severity: "warning",
        code: "W_EXTERIOR_DOOR_ONTO_ROOF",
        ...at(c),
        message: `The exterior ${what}${room ? ` from ${nameOf(room)}` : ""} opens over the footprint of level ${below}; if that is a roof, nobody arrives through it: draw a deck or balcony there, or make it a window.`,
        hints: [
          `${edgeNames(e ?? { doorId: c.id }, (id) => `\`${id}\``)} ${e?.leaves ? "open" : "opens"} over level ${below}: draw an \`outdoor deck\` or \`balcony\` outside it if that is a roof, or the ground (an \`outdoor paving\` or \`lawn\`) if the site meets this storey there (a deck that stands on the ground writes \`steps\`, or touches such a surface); or make it a window. Until then nobody arrives through it: the storey is walked from its other ways in.`,
        ],
      });
    }
    return out;
  },
};
