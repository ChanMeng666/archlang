/** A roof can remove a joint even when both wall centrelines still meet in the plan.
 * Keep the core's join everywhere above the floor. In cells of zero height, the core
 * joins the walls that keep their height, in their original order. */
import type { RWall } from "@chanmeng666/archlang";
import { tessellateLoops } from "../curves.js";
import { reachesFloor, roofField, roofsOver, wallFollows } from "../mesh/roof.js";
import { cornersOf, planArea } from "../mesh/slab.js";
import type { SlabCuts } from "../mesh/slab-cuts.js";
import type { Assumption, Level, Polygon, Wall } from "../scene3d/types.js";
import { umPoint } from "../units.js";
import { type Piece, type measureJoints, wallOwnership } from "./ownership.js";
import { pushAll } from "../many.js";

type Measure = Parameters<typeof measureJoints>[1];
type Parts = Pick<Wall, "footprint" | "body">;

export function roofJoints(
  lv: Level,
  levels: readonly Level[],
  walls: readonly RWall[],
  tol: number,
  ledger: Assumption[],
  cuts: SlabCuts,
): Measure {
  if (walls.length < 2 || (!lv.carried && !lv.roofs.length)) return;
  // One allowance across the scene, including the later warning measurements.
  // A refused probe must never look like zero overlap or an empty roof cell.
  const spent = Symbol();
  const pay = (n: number) => {
    if (!cuts.charge(n)) throw spent;
  };
  const overlap = (p: Polygon, q: Polygon) => {
    const area = cuts.shared(p, q);
    if (area === undefined) throw spent;
    return area > 0;
  };
  const split = (p: Polygon, region: Polygon[]) => {
    const before = cuts.refused;
    const result = cuts.cut(p, region, "roof");
    if (cuts.refused !== before) throw spent;
    return result;
  };
  const polygon = ({ outer, holes }: Piece): Polygon => {
    pay(holes.length);
    pay(outer.length + holes.reduce((n, h) => n + h.length, 0));
    return { outer: outer.map(umPoint), ...(holes.length ? { holes: holes.map((r) => r.map(umPoint)) } : {}) };
  };
  const unresolved = (id: string, value: Assumption["value"] = "plan ownership retained") => {
    ledger.push({
      kind: "wall",
      id,
      field: `joint(L${lv.level})`,
      value,
      provenance: "derived",
      rule: "roof-joint-cut-unresolved",
    });
  };
  let limited = false;
  const limit = (error: unknown, id: string) => {
    if (error !== spent) throw error;
    if (!limited) unresolved(id, "joint check exceeds geometry budget");
    limited = true;
  };
  try {
    const carried = lv.carried?.length ?? 0;
    pay(lv.roofs.length + carried * (levels.length + lv.floors.length + (lv.undrawn?.length ?? 0) + walls.length));
    const roofs = roofsOver(lv, levels, pay);
    pay(roofs.length);
    let edges = 0;
    for (const r of roofs) {
      pay(r.planes?.length ?? 0);
      for (const p of r.planes ?? []) edges += p.ring.length;
      if (r.rooms) {
        for (const ps of [r.rooms.outlined, r.rooms.other]) {
          pay(ps.length);
          pay(ps.reduce((n, p) => n + (p.holes?.length ?? 0), 0));
          edges += cornersOf(ps);
        }
      }
    }
    pay(edges);
    if (!roofs.some(reachesFloor)) return;
    const field = roofField(roofs);
    if (!field) return;
    // The field scans the faces and splits a piece on their edges. Reserve
    // edge pairs before each query, including the holes and room masks.
    const probe = (polys: Polygon[]) => {
      pay(polys.length);
      pay(polys.reduce((n, p) => n + (p.holes?.length ?? 0), 0));
      pay((edges + cornersOf(polys)) ** 2);
    };
    const following = new Set<number>();
    const vacant: Polygon[] = [];
    pay(lv.openings.length + walls.length);
    const openings = new Map(lv.openings.map((o) => [o.id, { outer: o.cut }]));
    lv.walls.forEach((w, i) => {
      if (w.heightAuthored) return;
      pay(w.body.length + w.cuts.length);
      const plan = [...w.body, ...w.cuts.flatMap((id) => openings.get(id) ?? [])];
      probe(plan);
      if (!wallFollows(field, w, plan)) return;
      following.add(i);
      for (const p of plan) {
        probe([p]);
        field.solid(p, 0, 0, { outside: w.height, empty: vacant, thickness: w.thickness });
      }
    });
    if (!following.size) return;
    if (vacant.length && following.size < walls.length) {
      pay(walls.length * 2);
      const standing = walls.filter((_, i) => !following.has(i));
      const recipients = lv.walls.filter((_, i) => !following.has(i));
      pay(standing.reduce((n, w) => n + w.points.length + w.openings.length * 4, 0) ** 2);
      const joined = wallOwnership(standing, (loops) => tessellateLoops(loops, tol));
      const restored = new Map<Wall, Parts>();
      // One transaction per recipient. Stage the donor cuts locally so a
      // failed release cannot roll back a different joint on the same wall.
      const restore = (w: Wall, pieces: Piece[], old: Polygon[]) => {
        const claimed: Polygon[] = [];
        const full: Polygon[] = [];
        let gap = false;
        pay(pieces.length);
        for (const piece of pieces) {
          const p = polygon(piece);
          pay(old.length + vacant.length);
          const region = [...old, ...vacant].filter((q) => overlap(p, q));
          const s = split(p, region);
          if (!s) return;
          // Different chords on the two sides of a curved joint can leave
          // a gap. Release only the actual intersection. Take the unbroken
          // piece if the gap is entirely below the roof cut and no donor
          // still owns it after the release.
          pay(s.clear.length + s.under.length);
          if (!s.clear.length) {
            claimed.push(p);
            full.push(p);
            continue;
          }
          pushAll(claimed, s.under);
          if (
            s.under.length &&
            s.clear.every((q) => {
              probe([q]);
              return field.solid(q, 0, 0, { outside: w.height, thickness: w.thickness }).high === 0;
            })
          ) {
            gap = true;
            full.push(p);
          } else pushAll(full, s.under);
        }
        return { claimed, full, gap };
      };
      const release = (polys: Polygon[], claimed: Polygon[]): Polygon[] | undefined => {
        const out: Polygon[] = [];
        pay(polys.length * (1 + claimed.length));
        for (const p of polys) {
          const here = claimed.filter((q) => overlap(p, q));
          if (!here.length) out.push(p);
          else {
            const s = split(p, here);
            if (!s) return;
            pushAll(out, s.clear);
          }
        }
        return out;
      };
      pay(joined.owned.length);
      for (const o of joined.owned) {
        const w = recipients[o.index];
        pay(o.pieces.length);
        if (
          !w ||
          !o.pieces.some((piece) => {
            const p = polygon(piece);
            pay(vacant.length);
            return vacant.some((q) => overlap(p, q));
          })
        )
          continue;
        const footprint = restore(w, o.pieces, w.footprint);
        const body = restore(w, o.body, w.body);
        if (!footprint || !body) {
          unresolved(w.id);
          continue;
        }
        let fill = footprint.gap || body.gap;
        const staged = new Map<Wall, Parts>();
        let failed = false;
        pay(following.size);
        for (const i of following) {
          const donor = lv.walls[i] as Wall;
          const before = restored.get(donor) ?? donor;
          pay(before.footprint.length * footprint.full.length);
          if (!before.footprint.some((p) => footprint.full.some((q) => overlap(p, q)))) continue;
          const left = release(before.footprint, footprint.claimed);
          const solid = release(before.body, footprint.claimed);
          if (!left || !solid) {
            unresolved(donor.id, { recipient: w.id, retained: "plan ownership" });
            failed = true;
            break;
          }
          if (fill) {
            pay(left.length * (1 + footprint.full.length) + solid.length * (1 + body.full.length));
            if (
              left.some((p) => footprint.full.some((q) => overlap(p, q))) ||
              solid.some((p) => body.full.some((q) => overlap(p, q)))
            )
              fill = false;
          }
          staged.set(donor, { footprint: left, body: solid });
        }
        if (failed) continue;
        restored.set(w, {
          footprint: fill ? footprint.full : footprint.claimed,
          body: fill ? body.full : body.claimed,
        });
        pay(staged.size);
        for (const [wall, parts] of staged) restored.set(wall, parts);
      }
      // Preserve the original half-coverage decision through Scene3D round trips.
      pay(lv.walls.length);
      lv.walls.forEach((wall, i) => {
        const parts = restored.get(wall);
        if (parts) Object.assign(wall, parts, { followsRoof: following.has(i) });
      });
    }
    return (lower, taller, alone, kept) => {
      if (limited || (!following.has(lower.index) && !following.has(taller.index))) return;
      try {
        pay(alone.pieces.length + kept.pieces.length);
        const retained = kept.pieces.map(polygon);
        const owned = (lv.walls[lower.index] as Wall).footprint;
        const joint: Polygon[] = [];
        for (const p of alone.pieces) {
          const s = split(polygon(p), retained);
          if (!s) return;
          // The pair on its own can include a third wall's share.
          pay(s.clear.length);
          for (const loss of s.clear) {
            const actual = split(loss, owned);
            if (!actual) return;
            pushAll(joint, actual.under);
          }
        }
        let high = 0;
        const empty: Polygon[] = [];
        const follows = following.has(lower.index);
        const outside = (follows ? lower : taller).wall.height * 1000;
        pay(joint.length);
        for (const p of joint) {
          probe([p]);
          high = Math.max(high, field.solid(p, 0, 0, { outside, empty }).high);
        }
        if (high === 0) return { area: 0, height: 0 };
        return { area: (planArea(joint) - planArea(empty)) / 1e6, height: follows ? high / 1000 : lower.wall.height };
      } catch (error) {
        limit(error, lower.wall.id);
      }
    };
  } catch (error) {
    limit(error, `L${lv.level}`);
  }
}
