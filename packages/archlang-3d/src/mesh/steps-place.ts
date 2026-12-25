/**
 * Where entrance steps stand (card RM9.432): what of a landing and its treads is over a building, so that they are not
 * solid through it, and which surfaces lie over steps and are open there. On a terrain `layTerrain` opens those on
 * its triangles; here are the ones on a flat ground and at a floor. Every cut is charged before it is made.
 */
import { flightPlan, withFlight } from "../scene3d/steps.js";
import type { Assumption, Level, Outdoor, Polygon, Um } from "../scene3d/types.js";
import { prism } from "./extrude.js";
import type { OffRooms } from "./over-rooms.js";
import { type GroundPart, plateOf, type StoreyGround } from "./site-ground.js";
import type { SlabSplit } from "./slab.js";
import { SlabCuts } from "./slab-cuts.js";
import { flightsBelow, lowestTop, MAX_OPENED_FLIGHTS, solidSteps, staysAtFloor } from "./steps.js";
import { isNothing } from "./terrain.js";
import { maxOf, minOf, pushAll } from "../many.js";

/** Plans that share no more than this (µm) along an axis only touch. */
const TOUCH_UM = 5;
/**
 * What opening surfaces over steps may take in one build: for each surface the square of the outlines it is cut
 * along, since a cut reads edge against edge. One lawn over 500 flights, as the viewer's plane (`MAX_OPENED_FLIGHTS`),
 * or 1000 lawns over 15 each. A surface past it stays whole, and the ledger says so.
 */
export const MAX_OPENING_WORK = MAX_OPENED_FLIGHTS ** 2;

const boxOf = ({ outer }: Polygon): [number, number, number, number] => {
  const [xs, ys] = [outer.map((p) => p[0]), outer.map((p) => p[1])];
  return [minOf(xs), minOf(ys), maxOf(xs), maxOf(ys)];
};

/** Cuts plans along others, reading only those whose boxes overlap; the boxes are worked out once. */
class Near {
  private readonly boxes = new Map<Polygon, [number, number, number, number]>();
  constructor(private readonly cuts: SlabCuts) {}

  private box(p: Polygon): [number, number, number, number] {
    const b = this.boxes.get(p) ?? boxOf(p);
    this.boxes.set(p, b);
    return b;
  }

  /** What of `region` may overlap `poly`; `undefined` when the allowance does not reach to look. */
  of(poly: Polygon, region: readonly Polygon[]): Polygon[] | undefined {
    if (!this.cuts.charge(region.length)) return undefined;
    const [x0, y0, x1, y1] = boxOf(poly);
    return region.filter((q) => {
      const [u0, v0, u1, v1] = this.box(q);
      return u0 < x1 - TOUCH_UM && x0 < u1 - TOUCH_UM && v0 < y1 - TOUCH_UM && y0 < v1 - TOUCH_UM;
    });
  }

  cut(poly: Polygon, near: readonly Polygon[]): SlabSplit | null {
    if (near.length === 0) return { under: [], clear: [poly] };
    const cut = this.cuts.cut(poly, near, "roof");
    if (!cut) return null;
    const some = (ps: Polygon[]) => ps.filter((p) => !isNothing(p));
    return { under: some(cut.under), clear: some(cut.clear) };
  }
}

export class StepsPlace {
  private readonly near: Near;
  private readonly plates = new Map<Level, Polygon[]>();
  /** Per storey, what is left of a surface that lies whole at its floor, by its id. */
  readonly atFloor: ReadonlyArray<Map<string, Polygon[]>>;

  constructor(
    private readonly levels: readonly Level[],
    cuts = new SlabCuts(),
    private readonly off: ReadonlyArray<OffRooms | undefined> = [],
  ) {
    this.near = new Near(cuts);
    this.atFloor = levels.map(() => new Map());
  }

  /**
   * `poly`, on storey `i` and solid from `foot`, in the part over a building (`under`) and the part clear of it: over
   * the storey's own slab, and over every storey below that reaches above `foot`. `null` when it cannot be cut.
   */
  overBuilding(poly: Polygon, i: number, foot: Um): SlabSplit | null {
    const region = this.levels.slice(0, i + 1).flatMap((lv, k) => {
      if (k < i && (this.levels[k + 1] as Level).elevation <= foot) return [];
      const plate = this.plates.get(lv) ?? plateOf(lv);
      this.plates.set(lv, plate);
      return plate;
    });
    const near = this.near.of(poly, region);
    return near ? this.near.cut(poly, near) : null;
  }

  /**
   * Opens the surfaces that lie over steps: on the flat ground over the steps of any storey, at a floor over the
   * steps that go down from that storey or one above. A deck, a balcony and a landing are built over what is under
   * them and stay whole. The parts on the ground are changed in `grounds`.
   */
  open(grounds: ReadonlyArray<StoreyGround | undefined>, most = MAX_OPENING_WORK): Assumption[] {
    const flights = this.levels.flatMap((lv, storey) =>
      lv.outdoor.flatMap((o) => {
        const s = solidSteps(o);
        if (!s) return [];
        const e = lv.elevation;
        const [landing, flight, both] = [o.polygon, flightPlan(o.polygon, s), withFlight(o.polygon, s)];
        return [{ storey, e, top: lowestTop(s, e), landing, flight, both }];
      }),
    );
    if (flights.length === 0) return [];
    /** What a surface with its top at `z` lies over, of the steps of storey `from` and those above. */
    const under = (z: Um, from: number): Polygon[] =>
      flights.flatMap((f) => {
        if (f.storey < from) return [];
        if (f.top <= z) return [f.e < z ? f.both : f.flight];
        return f.e < z ? [f.landing] : [];
      });
    const ledger: Assumption[] = [];
    let left = most;
    /** `polys` less `region`; the same array where they are apart, `undefined` when it cannot be cut. */
    const less = (polys: Polygon[], region: readonly Polygon[]): Polygon[] | undefined => {
      const out: Polygon[] = [];
      let changed = false;
      for (const p of polys) {
        const near = this.near.of(p, region);
        if (!near || near.length ** 2 > left) return undefined;
        left -= near.length ** 2;
        const cut = this.near.cut(p, near);
        // A piece whose outlines touch in a point is no prism.
        if (!cut || (near.length > 0 && cut.clear.some((q) => !prism(q, 0, 1)))) return undefined;
        changed ||= cut.under.length > 0;
        pushAll(out, cut.under.length > 0 ? cut.clear : [p]);
      }
      return changed ? out : polys;
    };
    for (const [i, lv] of this.levels.entries()) {
      const ground = grounds[i];
      const [floor, onGround] = [under(lv.elevation, i), ground ? under(ground.flat, 0) : []];
      for (const o of lv.outdoor) {
        if (staysAtFloor(o)) continue;
        const part = ground?.parts.get(o.id);
        const whole = this.off[i]?.left.get(o.id) ?? [o.polygon];
        const opened = part ? openPart(part, less, floor, onGround) : less(whole, floor);
        // The floor or terrain cut can already have removed the landing (RM9.499).
        if (opened && !part?.openedOverSteps && (opened === part || opened === whole)) continue;
        if (Array.isArray(opened)) this.atFloor[i]?.set(o.id, opened);
        else if (opened) ground?.parts.set(o.id, opened);
        ledger.push(row(o, lv.level, opened !== undefined));
      }
    }
    return ledger;
  }
}

/** A part with its flat pieces opened: those on the ground, and those at the floor past a terrain. */
function openPart(
  part: GroundPart,
  less: (polys: Polygon[], region: readonly Polygon[]) => Polygon[] | undefined,
  floor: readonly Polygon[],
  onGround: readonly Polygon[],
): GroundPart | undefined {
  const flat = part.off ?? part.clear;
  const offLand = part.past ?? [];
  const [on, past] = [less(flat, onGround), less(offLand, floor)];
  if (!on || !past) return undefined;
  if (on === flat && past === offLand) return part;
  // `clear` stays: the lifts are told by it, and an outline with a hole a flight would be read pair by pair there.
  return { ...part, off: on, ...(part.past ? { past } : {}) };
}

const row = (o: Outdoor, level: number, opened: boolean): Assumption => ({
  kind: "outdoor",
  id: o.id,
  field: `open_over_steps(L${level})`,
  value: opened ? { opened: true } : { opened: false, why: "not cut: it is whole over the steps under it" },
  provenance: opened ? "derived" : "default",
  rule: "outdoor-open-over-steps",
});

/** How many flights have a tread at or under a sheet's ground line, where no view draws it. */
export const flightsInEarth = (levels: readonly Level[], ground: Um): number =>
  levels.reduce((n, lv) => n + flightsBelow(lv, ground + 1).length, 0);
