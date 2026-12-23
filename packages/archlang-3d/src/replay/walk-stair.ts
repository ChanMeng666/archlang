/** Continuous walking surface of one rendered stair, in plan µm. */
import { stairRisers } from "../mesh/stair.js";
import type { Pt, Side, Stair, StairFlight, StairLanding } from "../scene3d/types.js";

/** Distance along the run, with the same centred band as stairDetail. */
function flight(f: StairFlight, width: number, radius: number) {
  const vertical = f.foot === "top" || f.foot === "bottom";
  const reversed = f.foot === "bottom" || f.foot === "right";
  const run = vertical ? f.size.h : f.size.w;
  const span = vertical ? f.size.w : f.size.h;
  const band = Math.min(width, span);
  const side = f.at[vertical ? 0 : 1] + Math.round((span - band) / 2);
  const start = f.at[vertical ? 1 : 0];
  function along(p: Pt) {
    const d = p[vertical ? 1 : 0] - start;
    return reversed ? run - d : d;
  }
  function across(p: Pt) {
    return p[vertical ? 0 : 1] - side;
  }
  function fits(p: Pt) {
    const a = across(p);
    return a >= radius && a <= band - radius;
  }
  // Distance to the finite edge, including for a half turn where the edges are collinear.
  function distance(p: Pt, end: number) {
    const a = across(p);
    return Math.hypot(along(p) - end, Math.max(0, -a, a - band));
  }
  /** Centre of the entrance, looking into the flight from a clear spot on the floor. */
  function approach(upstairs: boolean, offset: number) {
    const sign = reversed !== upstairs ? -1 : 1;
    const u = start + (sign < 0 ? run + offset : -offset);
    const v = side + band / 2;
    return vertical ? { x: v, z: u, yaw: sign < 0 ? 0 : Math.PI } : { x: u, z: v, yaw: (sign * Math.PI) / 2 };
  }
  return { run, along, fits, distance, approach };
}

const FACING = { top: "bottom", bottom: "top", left: "right", right: "left" } as const;

/** The `exit` edge of the winders `l` a stair ends on, as a flight with no run and no tread. */
function exitRun(l: StairLanding, exit: Side): StairFlight {
  const [x, y] = l.at;
  const { w, h } = l.size;
  const upright = exit === "left" || exit === "right";
  return {
    at: [exit === "right" ? x + w : x, exit === "bottom" ? y + h : y],
    size: upright ? { w: 0, h } : { w, h: 0 },
    foot: FACING[exit],
    treads: 0,
  };
}

/** A stair can be boarded only through its foot below or its head above. Every other edge
 * is guarded, including the adjoining sides of the two runs of a dog-leg stair. */
export function stairPath(stair: Stair, radius: number) {
  const end = stair.landings?.[stair.flights!.length - 1];
  const exit = end?.exit;
  // A stair that ends on winders is left across their back edge: a run of no length there, facing off
  // the stair, so the entrance, the guide and the way across the landing read it as the next flight.
  const flights = end && exit ? [...stair.flights!, exitRun(end, exit)] : stair.flights!;
  const runs = flights.map((f) => flight(f, stair.width, radius));
  const first = runs[0]!;
  const last = runs[runs.length - 1]!;
  const total = stairRisers(stair.flights!, stair.landings);

  // A centre line through the flight bands and their shared landings. Extend each run
  // halfway into the landing so the cross run of a half turn stays clear of both rails.
  function extension(i: number, landing: number) {
    const size = stair.landings?.[landing]?.size;
    if (!size) return radius * 3;
    const foot = flights[i]!.foot;
    return (foot === "top" || foot === "bottom" ? size.h : size.w) / 2;
  }
  const points = runs.flatMap((r, i) => [r.approach(false, extension(i, i - 1)), r.approach(true, extension(i, i))]);
  const segments = points.slice(1).flatMap((b, i) => {
    const a = points[i]!;
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    return length ? [{ a, length, dx: (b.x - a.x) / length, dz: (b.z - a.z) / length }] : [];
  });

  // Aim a short distance along the line, rounding corners before reaching the wall.
  // This is a steering hint only. Every step still goes through the ordinary collisions.
  function guide([x, z]: Pt, yaw: number, ascending?: boolean) {
    let best = Infinity;
    let at = 0;
    let along = 0;
    for (const [i, { a, length, dx, dz }] of segments.entries()) {
      const d = Math.min(length, Math.max(0, (x - a.x) * dx + (z - a.z) * dz));
      const distance = Math.hypot(x - a.x - d * dx, z - a.z - d * dz);
      if (distance < best) {
        best = distance;
        along = d;
        at = i;
      }
    }
    const nearest = segments[at];
    if (!nearest) return;
    const dot = Math.sin(yaw) * nearest.dx - Math.cos(yaw) * nearest.dz;
    if (ascending === undefined && Math.abs(dot) < 0.65) return;
    const up = ascending ?? dot > 0;
    const ahead = Math.min(stair.width * 0.45, 480_000);
    let d = along + (up ? ahead : -ahead);
    while (d > segments[at]!.length && at + 1 < segments.length) d -= segments[at++]!.length;
    while (d < 0 && at > 0) d += segments[--at]!.length;
    const { a, dx, dz } = segments[at]!;
    return { ascending: up, yaw: Math.atan2(a.x + d * dx - x, z - a.z - d * dz) };
  }

  /** Signed distance inside the entrance. A negative value is on the adjoining floor. */
  function entrance(p: Pt, upstairs: boolean) {
    const run = upstairs ? last : first;
    if (!run.fits(p)) return undefined;
    const d = upstairs ? run.run - run.along(p) : run.along(p);
    if (Math.abs(d) <= radius) return d;
  }

  // Interpolate between the *actual* riser counts at successive landings. A normal landing
  // is level. Winders rise as we round the corner, even if we stop or reverse halfway.
  function progress(p: Pt): number | undefined {
    let climbed = 0;
    for (const [i, run] of runs.entries()) {
      const rise = flights[i]!.treads + 1;
      const d = run.along(p);
      if (run.run > 0 && d >= 0 && d <= run.run && run.fits(p)) return (climbed + rise * (d / run.run)) / total;
      climbed += rise;
      const landing = stair.landings?.[i];
      const next = runs[i + 1];
      if (!landing || !next) continue;
      const extra = Math.max(0, (landing.winders?.length ?? 1) - 1) + (landing.exit ? 1 : 0);
      const x = p[0] - landing.at[0];
      const y = p[1] - landing.at[1];
      const edge = Math.min(x, y, landing.size.w - x, landing.size.h - y);
      if (edge >= 0) {
        const enter = run.distance(p, run.run);
        const leave = next.distance(p, 0);
        // Continue the flight's width into its landing, leaving clearance at closed edges.
        if (edge >= radius || (enter <= radius && run.fits(p)) || (leave <= radius && next.fits(p)))
          return (climbed + extra * (enter / (enter + leave || 1))) / total;
      }
      climbed += extra;
    }
  }
  const approach = (upstairs: boolean, offset: number) => (upstairs ? last : first).approach(upstairs, offset);
  // On the winders a stair ends on, the middle of them, as on a flight the middle of it.
  const half = (upstairs: boolean) =>
    upstairs && end && exit
      ? (exit === "top" || exit === "bottom" ? end.size.h : end.size.w) / 2
      : (upstairs ? last : first).run / 2;
  const label = (upstairs: boolean) => approach(upstairs, -half(upstairs));
  return { entrance, progress, approach, guide, label, turns: points.slice(1, -1) };
}
