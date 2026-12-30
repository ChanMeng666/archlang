/**
 * `W_STAIR_UNMATCHED` — a run of vertical circulation that connects nothing.
 *
 * In a multi-storey plan, identity is the ONLY thing that joins two floors: a
 * `stair`/`elevator`/`escalator` carrying the same `id` in two `level` blocks is one
 * shaft (`src/vertical.ts`). So a run whose id appears on exactly ONE storey is drawn
 * but inert — almost always a typo in the id, or the matching run was simply never drawn
 * on the floor above or below.
 *
 * Deliberately simple, and advisory: a top-floor flight that genuinely rises only to a
 * roof hatch, and a lift that legitimately stops short of a storey, both trip it. The
 * catalog entry documents that limitation rather than the rule guessing around it
 * (ADR 0005 — the compiler states facts, it never invents architecture).
 *
 * Never fires on a single-storey plan: there is no other storey for a run to match, so
 * the question is meaningless there.
 */

import type { Diagnostic } from "../../diagnostics.js";
import { oppositeSide, type Side } from "../../algebra/d4.js";
import {
  boardedFlight,
  isBlockStair,
  runAxis,
  type RVertical,
  tailEdge,
  verticalRect as rect,
} from "../../vertical.js";
import { VERTEX_EPS } from "../../geometry/polygon.js";
import { blockDiffers } from "../block-stair-match.js";
import type { ShaftNeighbours } from "../shaft-neighbours.js";
import { endsHere } from "../shaft-climbs.js";
import { mm } from "../measure.js";
import type { LintContext, LintRule } from "../context.js";
import { capFirst } from "../../naming.js";
import { stairName } from "./stairs.js";

export const stairUnmatched: LintRule = {
  name: "stair-unmatched",
  family: "vertical",
  layer: "validity",
  category: "suspicious",
  stage: "rooms",
  codes: ["W_STAIR_UNMATCHED"],
  check({ verticals, placeAt, ir, building, at, skip }: LintContext): Diagnostic[] {
    if (!building.multiStorey) {
      // A run drawn on a one-storey plan: whether it meets its other end is not asked.
      if (verticals.length > 0) skip("single-storey");
      return [];
    }
    const out: Diagnostic[] = [];
    for (const v of verticals) {
      if (building.verticalPeerIds.has(v.id)) continue;
      const r = rect(boardedFlight(v));
      out.push({
        severity: "warning",
        code: "W_STAIR_UNMATCHED",
        ...at(v),
        // Named by where it stands, never by its id: the id is what joins storeys, and is in the hint.
        message: `The ${v.kind === "elevator" ? "elevator" : v.kind === "escalator" ? "escalator" : "stair"} ${placeAt({
          x: r.x + r.w / 2,
          y: r.y + r.h / 2,
        })}${(building.storeyCount ?? 1) > 1 && ir.level !== undefined ? ` on level ${ir.level}` : ""} appears on only one storey, so it connects nothing.`,
        hints: [
          v.kind === "elevator"
            ? `Draw an \`elevator\` with the same id \`${v.id}\` and footprint on the storey above or below.`
            : v.kind === "stair"
              ? `Draw the matching stair with the same id \`${v.id}\` and footprint on the storey above or below, with \`dir up\` on the lower storey and \`dir down\` on the upper one.`
              : `Draw the matching run with the same id \`${v.id}\` and footprint on the storey above or below (each storey declares its own \`dir\`).`,
        ],
      });
    }
    return out;
  },
};

/** The hint of a stop whose statement also draws another stop: its `dir` cannot be changed on one storey alone. */
const sharedHint = (near: ShaftNeighbours | undefined): string[] =>
  near?.shared
    ? [
        "One statement draws this stair on several storeys, so an edit to it changes them all: take the stair out of the `component` they share and write it on each `level`, with one id and that storey's own `dir`.",
      ]
    : [];

/**
 * `W_STAIR_DIR_MISMATCH` (product roadmap RM9.533): a stair whose next stop up stands on a storey above, and which this
 * storey draws `dir down`. The climb between the two is then drawn from neither: the storey it climbs from is the one
 * that writes `up`, and the checks of that climb (`W_STAIR_TOO_STEEP`, `W_STAIR_RISER_TOO_HIGH`, `W_STAIR_NO_VOID`) read
 * only such a stop, so the plan read as sound with all three off. Reported on the lower stop, the one to rewrite.
 *
 * And a stair drawn `dir up` on the last stop of its shaft (RM9.568): it comes up from below, and no storey above draws
 * it, so its `UP` arrow leads nowhere ({@link endsHere}). Whether the `dir` or the next stop is wrong only the author
 * knows, so the hint asks. The rules of the climb leave such a stair alone: the climb they would measure is not drawn.
 *
 * An escalator is left out: a pair of them is drawn one up and one down, and a machine that carries people down is
 * `down` on both storeys. So is a storey that draws another run of the id `up`, and a next stop that is no stair
 * (`W_SHAFT_FOOTPRINT_MISMATCH` reports that one).
 */
export const stairDirMismatch: LintRule = {
  name: "stair-dir-mismatch",
  family: "vertical",
  layer: "validity",
  category: "suspicious",
  stage: "rooms",
  codes: ["W_STAIR_DIR_MISMATCH"],
  check(ctx: LintContext): Diagnostic[] {
    const { verticals, building, at, skip } = ctx;
    if (!building.multiStorey) {
      if (verticals.length > 0) skip("single-storey");
      return [];
    }
    const asked = new Set<string>();
    // Index once per storey: only the doors on this stop depend on its direction.
    const withDoors = new Set<string>();
    for (const door of ctx.doors) if (door.on) withDoors.add(door.on.stair);
    const climbs = new Set(verticals.flatMap((v) => (v.kind === "stair" && v.dir === "up" ? [v.id] : [])));
    const out: Diagnostic[] = [];
    for (const v of verticals) {
      const near = building.shaftNeighbours?.get(v.id);
      if (v.kind === "stair" && endsHere(v, near) && !asked.has(v.id)) {
        asked.add(v.id);
        const top = building.topStorey === true;
        out.push({
          severity: "warning",
          code: "W_STAIR_DIR_MISMATCH",
          ...at(v),
          message: `${capFirst(stairName(v, ctx))} is drawn \`dir up\`, but ${top ? "there is no storey above" : "no storey above draws it"}: it comes up from level ${near!.below!.level}, and its \`UP\` arrow leads nowhere.`,
          hints: [
            withDoors.has(v.id)
              ? `If the stair ends here, move each door on its landing to the storey the climb starts from (level ${near!.below!.level}), with a suitable host wall there, and write \`dir down\` on \`${v.id}\` on level ${ctx.ir.level}. The door level shown here assumes a climb of this storey's height.`
              : `Is it \`dir down\` here? Write \`dir down\` on \`${v.id}\` on level ${ctx.ir.level} if the stair ends on this storey.`,
            ...sharedHint(near),
            top
              ? `If it climbs on, to a roof terrace say, draw that as a \`level\` above, with a stop of the same id \`${v.id}\`, \`dir down\` there if it ends there.`
              : `If it climbs on, draw its next stop, with the same id \`${v.id}\`, on the storey above, \`dir down\` there if it ends there.`,
          ],
        });
        continue;
      }
      if (v.kind !== "stair" || v.dir !== "down" || climbs.has(v.id)) continue;
      const above = near?.above;
      if (above?.run.kind !== "stair") continue;
      climbs.add(v.id); // one finding for an id drawn twice
      out.push({
        severity: "warning",
        code: "W_STAIR_DIR_MISMATCH",
        ...at(v),
        message: `${capFirst(stairName(v, ctx))} is drawn \`dir down\`, but its next stop is above it, on level ${above.level}: no storey draws the climb between the two, so nothing checks how steep it is or that the floor above opens over it.`,
        hints: [
          `Write \`dir up\` on \`${v.id}\` on level ${ctx.ir.level}, the storey this climb starts from; the top storey of a stair is the one that writes \`dir down\`.`,
          ...sharedHint(near),
        ],
      });
    }
    return out;
  },
};

/**
 * `W_SHAFT_FOOTPRINT_MISMATCH` (plan-soundness PS2.15) — a shaft whose runs on two neighbouring
 * stops do not stand over each other.
 *
 * Identity joins storeys (above); nothing compared where the two runs stand. A same-id run whose
 * footprint on the stop below barely overlaps (or misses) its footprint here is an inconsistent
 * drawing: the flight you climb on one page lands somewhere else on the next. No clause is needed
 * to call it a defect (the furniture-and-multistorey research, B6, which cites UK
 * Approved Document B 2.5a for a protected stair continuous "at all storeys" [V]).
 *
 * The test, per pair of neighbouring stops, reported on the UPPER one: a lift car must stand in
 * the same footprint on both (a shaft is plumb); a stair or escalator must run along the same axis
 * and its two footprints must overlap by at least half of the smaller one. Half is this
 * programme's threshold, not a code's: it catches a run drawn in another place or turned, and
 * leaves a footprint redrawn a little longer or shifted by a wall's thickness.
 *
 * Two stops that draw one climb, `up` below and `down` here, must also climb it toward the same end of that footprint
 * (RM9.568): a component mirrored or turned on one storey alone keeps the footprint and swaps its ends. A stair that
 * goes on `up` draws the next climb, which may well run the other way. For a one-way escalator
 * compare matching arrows only on the last leg in the direction of travel.
 *
 * **A block stair is the same block on both stops:** the same pieces in the same climbing order,
 * each where the other is, at the same width, because the author copies the block and changes only
 * `dir`. No share of overlap applies. It tells a redrawn rectangle from a moved one, and on a block
 * half of a flight can go astray while what stands round it stays; pieces that must touch cannot be
 * a little off on one storey and be one stair. Nor is an axis asked of it: the flight boarded differs
 * between a `dir up` and a `dir down` stop of one L, which is no defect. Identity alone still joins
 * the stops: two blocks of one id that differ are reported, never taken for two shafts, and two
 * ids that match are never joined.
 *
 * **A straight stop beside a block always mismatches.** One flight and flights with landings are
 * two drawings of two stairs, whatever their footprints share. A straight flight that truly hands
 * on to a turning one is two runs, which is two ids, and the upper storey then draws both.
 */
export const SHAFT_MIN_OVERLAP_SHARE = 0.5;

export const shaftFootprintMismatch: LintRule = {
  name: "shaft-footprint-mismatch",
  family: "vertical",
  layer: "validity",
  category: "suspicious",
  stage: "rooms",
  codes: ["W_SHAFT_FOOTPRINT_MISMATCH"],
  check({ verticals, placeAt, ir, building, at, skip }: LintContext): Diagnostic[] {
    if (!building.multiStorey) {
      if (verticals.length > 0) skip("single-storey");
      return [];
    }
    const out: Diagnostic[] = [];
    const seen = new Set<string>();
    for (const v of verticals) {
      if (seen.has(v.id)) continue; // the first run of an id per storey, as identity reads it
      seen.add(v.id);
      const near = building.shaftNeighbours?.get(v.id);
      const below = near?.below;
      if (!below) continue;
      const a = rect(v);
      const b = rect(below.run);
      const block = isBlockStair(v) || isBlockStair(below.run);
      const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
      const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
      const smaller = Math.min(a.w * a.h, b.w * b.h);
      const overlap = ox * oy;
      // Each extent subtracts two coordinates after adding a size. Bound the resulting area error
      // in mm², including the product rounding, even for small runs far from the origin.
      const error =
        4 *
        Number.EPSILON *
        (Math.max(Math.abs(a.x), Math.abs(b.x), a.w, b.w) * oy +
          Math.max(Math.abs(a.y), Math.abs(b.y), a.h, b.h) * ox +
          smaller);
      const lift = v.kind === "elevator" || below.run.kind === "elevator";
      const moved = [a.x - b.x, a.y - b.y, a.w - b.w, a.h - b.h].some((d) => Math.abs(d) > VERTEX_EPS);
      let why: string | null = null;
      let hint: string | null = null;
      let defect = `does not stand over the run it continues from level ${below.level}`;
      if (v.kind !== below.run.kind) {
        why = `it is drawn as ${word(below.run.kind)} there and ${word(v.kind)} here`;
        hint = `Use the same kind of run for \`${v.id}\` on both storeys (\`${below.run.kind}\` on level ${below.level}, \`${v.kind}\` here), with matching footprints`;
      } else if (lift) {
        if (moved)
          why = "a lift car stands in one plumb shaft, and this car is not drawn in the footprint of the one below";
      } else if (isBlockStair(v) && isBlockStair(below.run)) {
        const differs = blockDiffers(v, below.run, below.level);
        if (differs !== null) ({ why, hint } = differs);
      } else if (block) {
        why = `it is drawn as ${isBlockStair(v) ? "one flight there and as flights and landings here" : "flights and landings there and as one flight here"}`;
        hint = `Draw \`${v.id}\` the same way on both storeys, a block of flights and landings or one flight`;
      } else if (runAxis(v) !== runAxis(below.run)) {
        why = "the flight runs across the page on one storey and up it on the other";
        hint = `Align \`${v.id}\` on the same axis on both storeys. Match the flight direction on level ${below.level}, including the rotation of any \`place\``;
      } else if (overlap + error < SHAFT_MIN_OVERLAP_SHARE * smaller)
        why = `the footprints overlap by ${pct(overlap / smaller)} of the smaller, under half`;
      else {
        const [there, here] = [headEdge(below.run), headEdge(v)];
        // An intermediate stop draws the next leg in its direction of travel.
        // Only at the terminal stop do matching arrows depict the same leg.
        const oneWay =
          v.kind === "escalator" &&
          v.dir === dirOf(below.run) &&
          (v.dir === "up"
            ? !near.above
            : !building.storeyAt?.(below.level)?.building.shaftNeighbours?.get(v.id)?.below);
        if ((oneWay || (dirOf(v) === "down" && dirOf(below.run) === "up")) && there !== here) {
          defect = `climbs the other way from the run it continues from level ${below.level}`;
          why = `its top step is at the ${there} end of the footprint there and at the ${here} end here`;
          hint = `Draw \`${v.id}\` the same way round on both storeys, ${oneWay ? "keeping the same" : "changing only"} \`dir\`: where a \`place\` draws it, write the same \`mirror\` and \`rotate\` on both, and the same \`at\`, as a mirrored part stands on the other side of its \`at\``;
        }
      }
      if (why === null) continue;
      // Two blocks already identify their differing piece in blockDiffers.
      const boxes =
        moved && !(isBlockStair(v) && isBlockStair(below.run))
          ? `: on level ${below.level} it is at (${mm(b.x)},${mm(b.y)}) size ${mm(b.w)}x${mm(b.h)}, here at (${mm(a.x)},${mm(a.y)}) size ${mm(a.w)}x${mm(a.h)}`
          : "";
      const name = v.kind === "elevator" ? "elevator" : v.kind === "escalator" ? "escalator" : "stair";
      const r = block ? rect(boardedFlight(v)) : a;
      out.push({
        severity: "warning",
        code: "W_SHAFT_FOOTPRINT_MISMATCH",
        ...at(v),
        message: `The ${name} ${placeAt({ x: r.x + r.w / 2, y: r.y + r.h / 2 })} on level ${ir.level} ${defect}: ${why}.`,
        hints: [
          `${hint ?? `Draw \`${v.id}\` with the same footprint on both storeys`}${boxes}. If they are two different runs, give them different ids.`,
        ],
      });
    }
    return out;
  },
};

const dirOf = (v: RVertical): "up" | "down" | null => (v.kind === "elevator" ? null : v.dir);

/** The edge of its footprint a run's high end is at: a stop coming down is boarded there. */
const headEdge = (v: RVertical): Side => (dirOf(v) === "down" ? tailEdge(v) : oppositeSide(tailEdge(v)));

const word = (k: string): string => (k === "elevator" ? "an elevator" : k === "escalator" ? "an escalator" : "a stair");
const pct = (share: number): string => `${mm(share * 100)}%`;
