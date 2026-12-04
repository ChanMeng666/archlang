/**
 * `describe --facts stairs` (borrow plan BW13, issue #1106): the treads and risers each stair on a
 * storey draws, and the riser they climb the storey on, so a downstream reader (a section tool, a
 * stair check) reads them instead of recounting the drawing.
 *
 * Nothing is re-derived. Each count is the function the drawing's count is: a flight's treads are
 * {@link drawnTreads} ({@link import("../elements/vertical-glyphs.js").treadCount} of its run, the
 * glyph's own count and the one the 3D preview builds on), a winder landing's risers are
 * {@link landingRisers} (the lines {@link import("../vertical.js").winderTreads} draws across it, the
 * ones the 3D preview cuts its tapered steps on), and the stair's risers are {@link drawnRisers}, the
 * count `W_STAIR_RISER_TOO_HIGH` judges. The riser is that rule's figure too: the storey height over
 * those risers, on a `dir up` stair of a storey whose plan authors heights, the only stairs the rule
 * reads. A winder's going on the walking line is the arc {@link walkingLineArc} that
 * `W_STAIR_TOO_STEEP` credits a winder landing with, over its winders.
 *
 * `W_STAIR_TOO_STEEP` judges a run against the shortest run that climbs the storey, never the
 * treads drawn, so its verdict and these counts can disagree: a 2900 mm flight up a 2700 mm storey
 * passes it and draws 10 treads, 11 risers of about 245 mm.
 *
 * Reads only; `lint()` never sees it, and it charges nothing to the step meter: a few integer sums
 * per stair, and at most `MAX_WINDERS - 1` lines per landing.
 */

import { atMicron } from "../datum.js";
import type { VerticalDir } from "../ast.js";
import type { ResolvedPlan, RStair } from "../ir.js";
import { isBlockStair, verticalsOf } from "../vertical.js";
import { drawnRisers, drawnTreads, landingRisers, walkingLineArc } from "./rules/stairs.js";

/** One flight of a stair, in climbing order. */
export interface StairStepFlight {
  /** The tread divisions the plan draws on it: one per 280 mm of its run, rounded, at least two. */
  treads: number;
  /** Its risers: one per tread, and one at its head, onto the landing or the floor above. */
  risers: number;
}

/** One landing between a block stair's flights, in climbing order. */
export interface StairStepLanding {
  /** The tapered steps it is divided into (`landing … winders <n>`); absent on a level landing. */
  winders?: number;
  /** The risers drawn across it: n − 1 on a landing of n winders, 0 on a level landing. The riser
   *  up onto it is the head riser of the flight before it. */
  risers: number;
  /** A winder's going on the walking line, the quarter arc of radius `width / 2` round the inner
   *  corner, over its winders (mm, at 0.001 mm). Present only where winder lines are drawn. */
  walking_line_going_mm?: number;
}

/** One stair on a storey: the treads and risers its drawing climbs on. */
export interface StairStepFact {
  id: string;
  dir: VerticalDir;
  /** Every flight's treads, summed. */
  treads: number;
  /** Every riser the stair draws: each flight's, and those drawn across its winder landings. */
  risers: number;
  /** The storey height over {@link risers} (mm, at 0.001 mm): the riser `W_STAIR_RISER_TOO_HIGH`
   *  judges, equal on every flight. Only on a `dir up` stair of a plan that authors its heights:
   *  a `dir down` stop is the flight from the storey below, reported on the storey it climbs from. */
  riser_mm?: number;
  /** Each flight in climbing order; one on a straight stair. */
  flights: StairStepFlight[];
  /** Each landing between flights in climbing order; none on a straight stair. */
  landings: StairStepLanding[];
}

/** One stair's steps, on a storey `ir`. */
function stairSteps(v: RStair, ir: ResolvedPlan): StairStepFact {
  const treads = drawnTreads(v);
  const risers = drawnRisers(v);
  const across = landingRisers(v);
  const rise = ir.storeyHeight;
  return {
    id: v.id,
    dir: v.dir,
    treads: treads.reduce((n, t) => n + t, 0),
    risers,
    ...(v.dir === "up" && ir._heightsAuthored && rise > 0 ? { riser_mm: atMicron(rise / risers) } : {}),
    flights: treads.map((t) => ({ treads: t, risers: t + 1 })),
    landings: isBlockStair(v)
      ? v.landings.map((l, i): StairStepLanding => {
          const r = across[i]!;
          if (l.winders === undefined) return { risers: r };
          return {
            winders: l.winders,
            risers: r,
            ...(r > 0 ? { walking_line_going_mm: atMicron(walkingLineArc(v.width) / l.winders) } : {}),
          };
        })
      : [],
  };
}

/** Every stair on the storey `ir`, in source order: `[]` when it has none. */
export function stairStepFacts(ir: ResolvedPlan): StairStepFact[] {
  return verticalsOf(ir)
    .filter((v): v is RStair => v.kind === "stair")
    .map((v) => stairSteps(v, ir));
}
