/**
 * `describe --facts stairs` (borrow plan BW13, issue #1106): the treads and risers each stair on a
 * storey draws, and the riser they climb the storey on, so a downstream reader (a section tool, a
 * stair check) reads them instead of recounting the drawing.
 *
 * Nothing is re-derived. Each count is the function the drawing's count is: a flight's treads are
 * {@link drawnTreads} ({@link import("../elements/vertical-glyphs.js").treadCount} of its run or of the `risers` it writes, the
 * glyph's own count and the one the 3D preview builds on), a winder landing's risers are
 * {@link landingRisers} (the lines {@link import("../vertical.js").winderTreads} draws across it, the
 * ones the 3D preview cuts its tapered steps on), and the stair's risers are {@link drawnRisers}, the
 * count `W_STAIR_RISER_TOO_HIGH` judges. The riser is that rule's figure too: the height climbed to the next stop
 * ({@link climbRise}: the storey height, or more where the shaft passes a storey) over
 * those risers, on a `dir up` stair of a storey whose plan authors heights, the only stairs the rule
 * reads. A winder's going on the walking line is the arc {@link walkingLineArc} that
 * `W_STAIR_TOO_STEEP` credits a winder landing with, over its winders.
 *
 * `W_STAIR_TOO_STEEP` judges a run against the shortest run that climbs the storey, and reads a tread count
 * only on a flight that writes `risers` (its treads must hold the least going), so its verdict and these counts can disagree: a 2900 mm flight up a 2700 mm storey
 * passes it and draws 10 treads, 11 risers of about 245 mm.
 *
 * Reads only; `lint()` never sees it, and it charges nothing to the step meter: a few integer sums
 * per stair, and at most `MAX_WINDERS - 1` lines per landing.
 */

import { atMicron } from "../datum.js";
import type { VerticalDir } from "../ast.js";
import type { ResolvedPlan, RStair } from "../ir.js";
import { datumElevationOf } from "../ir/side-table-reads.js";
import { isBlockStair, verticalsOf } from "../vertical.js";
import { drawnRisers, drawnTreads, landingRise, landingRisers, risersBelow } from "../stair-rise.js";
import { climbRise, climbsTo, type ShaftNeighbours } from "./shaft-neighbours.js";
import { endsHere } from "./shaft-climbs.js";
import { walkingLineArc } from "./stair-facts.js";

/** One flight of a stair, in climbing order. */
export interface StairStepFlight {
  /** The tread divisions the plan draws on it: one per 280 mm of its run, rounded, at least two; or one
   *  fewer than the `risers` it writes, at least one. */
  treads: number;
  /** Its risers: one per tread, and one at its head, onto the landing or the floor above. */
  risers: number;
}

/** One landing of a block stair, in climbing order, including any final winders. */
export interface StairStepLanding {
  /** The tapered steps it is divided into (`landing … winders <n>`); absent on a level landing. */
  winders?: number;
  /** The risers drawn across it: n − 1 on a landing of n winders, 0 on a level landing. The riser
   *  up onto it is the head riser of the flight before it. On the winders a stair ends on, n: the last
   *  is the one off them, onto the floor above. */
  risers: number;
  /** A winder's going on the walking line, the quarter arc of radius `width / 2` round the inner
   *  corner, over its winders (mm, at 0.001 mm). Present only where winder lines are drawn. */
  walking_line_going_mm?: number;
  /** The risers climbed before a person stands on it, counted from the foot of the climb even on a
   *  `dir down` stop with no lower storey drawn. Counts every riser of the flights and landings before
   *  it, the last of them the head riser of the flight before it. On a winder landing, the riser onto
   *  its first winder. */
  after_riser: number;
  /** Its level: the storey's `heights.elevation` (or the `datum level` storey's, as that is measured)
   *  plus {@link after_riser} risers of the storey height over {@link StairStepFact.risers}, the riser
   *  unrounded (mm, at 0.001 mm). On a winder landing, its first winder's. Present exactly where
   *  `riser_mm` is, but on a stair that skips a storey; otherwise {@link level_omitted} says why. */
  level_mm?: number;
  /** An upward stair omits the level as `"no-height"` only if the whole plan writes no heights.
   *  A downward stop always uses `"dir-down"`, even on the lowest storey. `"no-stop-above"`: as
   *  {@link StairStepFact.riser_omitted}. `"skips-storey"`: the stair climbs past a storey that does not draw it,
   *  so `riser_mm` is of the whole climb, and which storey the landing stands on is not said. */
  level_omitted?: "no-height" | "dir-down" | "no-stop-above" | "skips-storey";
}

/** One stair on a storey: the treads and risers its drawing climbs on. */
export interface StairStepFact {
  id: string;
  dir: VerticalDir;
  /** Every flight's treads, summed. */
  treads: number;
  /** Every riser the stair draws: each flight's, and those drawn across its winder landings. */
  risers: number;
  /** The height climbed to the next stop, the storey height unless the stair skips a storey, over
   *  {@link risers} (mm, at 0.001 mm): the riser `W_STAIR_RISER_TOO_HIGH` judges, equal on every flight. Only on a `dir up` stair of a plan that authors its heights:
   *  a wall height, door head or window sill counts. An unstated storey height defaults to 3000 mm. */
  riser_mm?: number;
  /** Why a `dir up` stair of a plan that authors heights has no {@link riser_mm}: it comes up from a storey below and
   *  no storey above draws it, so nothing drawn is climbed from here (`W_STAIR_DIR_MISMATCH`). */
  riser_omitted?: "no-stop-above";
  /** Each flight in climbing order; one on a straight stair. */
  flights: StairStepFlight[];
  /** Each landing in climbing order, including final winders. None on a straight stair. */
  landings: StairStepLanding[];
  /**
   * The clear height over a stair that arrives here under this storey's roof or a lower storey's roof.
   * See {@link clear_height_omitted} when the slab above prevents measurement.
   * Only `describe()` reads this. `describeWithoutClearHeights` does not read the `stairs` fact.
   */
  under_roof?: StairUnderRoofFact;
  /**
   * In place of {@link under_roof} when the stair arrives under a roof but the slab above leaves no
   * clear height and the storey writes no `clear`. Matches the storey's `heights.clear_height_omitted`.
   */
  clear_height_omitted?: "slab-above-too-thick";
  /**
   * Why a stair that arrives here has no {@link under_roof} though the roof of a storey below reaches it: a roof
   * with no planes (an eaves outline), of this storey or one between, keeps that roof from it. The reason the
   * `headroom` fact gives a room there. Or that roof stands below a storey with no written `height`, so how far it is
   * above this floor is not known (`roof-not-carried`). A key of its own: {@link under_roof} still speaks only of a roof over the stair.
   */
  under_roof_omitted?: "roof-outline" | "roof-not-carried";
}

/** What the clear-height reader finds over one arriving stair: its {@link StairStepFact.under_roof}, or why it has none. */
export type StairRoofReading = Pick<StairStepFact, "under_roof" | "clear_height_omitted" | "under_roof_omitted">;

/**
 * The least clear height over a stair under this storey's roof or a lower storey's roof, in mm above
 * the floor it arrives on (at 0.001 mm): at its head, along the edge where its top step meets that floor across the
 * flight's width, and over its whole footprint. Floor past the line where that roof meets this floor counts
 * 0. Each is capped at the reported clear height or, under another floor, the written storey height.
 *
 * `W_STAIR_HEADROOM_LOW` warns only when the roof itself is below `stairHeadroomMm` at the stair's head.
 * It gives the capped headroom when available. When the stair has {@link StairStepFact.clear_height_omitted}
 * instead of `under_roof`, the warning gives the uncapped height to the roof surface. It uses hundredths of a millimetre
 * below the limit, or states only that the height is below the limit if rounding would hide the shortfall.
 * The fact rounds to 0.001 mm, so an `at_most` can be up to 0.0005 mm under the height read.
 * Under a 50° gable 2553.20 mm over a stair's head, an attic 2100 mm high under a 220 mm slab reads
 * 1880 mm here. A low ceiling alone does not trigger the stair rule.
 *
 * Where the roof declares no lining above this floor the height is read to its OUTER surface, so the figure
 * is an upper limit: `unlined` is `true` and the keys say `at_most`. The clear height is lower by the roof's
 * build-up, by how much nobody declared, so such a figure never says there is enough headroom. A roof that
 * declares its lining gives `head_mm` and `flight_mm`, measured to the lining.
 */
export type StairUnderRoofFact =
  | {
      /** The storey whose roof it is; 0 on a plan with no `level`. */
      roof_level: number;
      unlined: true;
      /** The head's height is at most this; less by the roof's build-up. */
      head_at_most_mm: number;
      /** The flight's height is at most this; less by the roof's build-up. */
      flight_at_most_mm: number;
      /** The stair or its void goes more than 1 mm past the line where the roof meets this floor (`W_STAIR_PAST_ROOF`). */
      past_line?: true;
      /** With `past_line`: how far past it, mm (at 0.001 mm), the farthest of the stair and its void is; past two
       *  lines, the greater of the two distances. */
      past_mm?: number;
    }
  | {
      roof_level: number;
      head_mm: number;
      flight_mm: number;
      past_line?: true;
      past_mm?: number;
    }
  | {
      /** Not measured: two roofs of the storeys below stand over the stair (`overlapping-ceilings`), some
       *  of it has no single roof over it (`partly-uncovered`), or the reading passed the step budget
       *  (`budget`). At that budget's edge `lint()` and `describe()` can part: `lint()` reads the roofs and
       *  the stairs under a meter each, `describe()` both under one, so one can finish where the other stops. */
      omitted: "overlapping-ceilings" | "partly-uncovered" | "budget";
    };

/** One stair's steps, on a storey `ir`. */
function stairSteps(v: RStair, ir: ResolvedPlan, near: ShaftNeighbours | undefined): StairStepFact {
  const treads = drawnTreads(v);
  const risers = drawnRisers(v);
  const across = landingRisers(v);
  const rise = climbRise(v, ir, near);
  const authored = v.dir === "up" && ir._heightsAuthored && rise > 0;
  const nowhere = authored && endsHere(v, near);
  const measured = authored && !nowhere;
  const skips = climbsTo(v, near)?.skips !== undefined;
  const omitted: StairStepLanding["level_omitted"] = nowhere
    ? "no-stop-above"
    : measured
      ? "skips-storey"
      : v.dir === "up"
        ? "no-height"
        : "dir-down";
  const floor = datumElevationOf(ir) ?? ir.elevation;
  const below = risersBelow(v);
  const landings = isBlockStair(v)
    ? v.landings.map((l, i): StairStepLanding => {
        const r = across[i]!;
        const after_riser = below[i]!;
        const at = {
          after_riser,
          ...(measured && !skips
            ? { level_mm: atMicron(floor + landingRise(after_riser, rise, risers)) }
            : { level_omitted: omitted }),
        };
        if (l.winders === undefined) return { risers: r, ...at };
        return {
          winders: l.winders,
          risers: r,
          ...(r > 0 ? { walking_line_going_mm: atMicron(walkingLineArc(v.width) / l.winders) } : {}),
          ...at,
        };
      })
    : [];
  return {
    id: v.id,
    dir: v.dir,
    treads: treads.reduce((n, t) => n + t, 0),
    risers,
    ...(measured ? { riser_mm: atMicron(rise / risers) } : {}),
    ...(nowhere ? { riser_omitted: "no-stop-above" as const } : {}),
    flights: treads.map((t) => ({ treads: t, risers: t + 1 })),
    landings,
  };
}

/** Every stair on the storey `ir`, in source order: `[]` when it has none. `underRoof` gives, by stair, what
 *  {@link StairStepFact.under_roof} reads; `near` the storey's neighbouring stops, on a plan of several. */
export function stairStepFacts(
  ir: ResolvedPlan,
  underRoof?: ReadonlyMap<RStair, StairRoofReading>,
  near?: ReadonlyMap<string, ShaftNeighbours>,
): StairStepFact[] {
  return verticalsOf(ir)
    .filter((v): v is RStair => v.kind === "stair")
    .map((v) => ({ ...stairSteps(v, ir, near?.get(v.id)), ...underRoof?.get(v) }));
}
