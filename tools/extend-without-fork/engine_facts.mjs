// The facts a layout engine reads, per storey, without a fork and without a new command: rooms,
// walls, doors with their swing, windows with their sill, cased openings, furniture with its
// footprint, and the fixed points the language has (voids, stairs and lifts, columns). Two public
// calls give all of it: `describe()` for the named facts and `resolvePlan()` for the geometry.
//
//   node engine_facts.mjs plan.arch > facts.json
//
// Imports only the package root, `@chanmeng666/archlang`, and Node's own modules. Reads no field
// whose name starts with `_`: those are internal and can change in any release.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, doorLeaves, formatDiagnostic, resolvePlan } from "@chanmeng666/archlang";

const byId = (rows) => new Map((rows ?? []).map((r) => [r.id, r]));
const point = (p) => ({ x: p.x, y: p.y });

/** One storey's facts: `summary` is `describe()`'s storey, `ir` is `resolvePlan()`'s. */
function storeyFacts(level, name, summary, ir) {
  const doors = byId(summary.doors);
  const windows = byId(summary.windows);
  const openings = byId(summary.openings);
  const furniture = byId(summary.furniture);
  const elements = ir.elements;
  const ofKind = (kind) => elements.filter((e) => e.kind === kind);
  return {
    level,
    name,
    // Rooms: the floor to the wall centrelines, and the clear (net) area inside the walls. A round
    // room has an empty ring and its circle instead; a ring with curved edges lists their arcs.
    rooms: summary.rooms.map((r) => ({
      id: r.id,
      label: r.label,
      uses: r.uses ?? [],
      floor_polygon: r.floor_polygon,
      ...(r.floor_circle ? { floor_circle: r.floor_circle } : {}),
      ...(r.floor_arcs ? { floor_arcs: r.floor_arcs } : {}),
      area_m2: r.area_m2,
      net_area_m2: r.net_area_m2,
    })),
    // Walls as the plan resolves them, `walls from rooms` included: the centreline, the
    // thickness, the author's category word and what each wall hosts. A demolished wall is not here.
    // A curved segment's arc is `arcs[k]`, from `points[k]` to `points[k + 1]`; `null` where straight.
    // The id of a wall `walls from rooms` derived (`exterior`, `living|bed`) is an internal name:
    // no `.arch` text can spell it.
    walls: ir.walls.map((w) => ({
      id: w.id,
      category: w.category,
      thickness: w.thickness,
      height: w.height,
      points: w.points.map(point),
      closed: w.closed,
      // One entry per segment: the core's own list can stop after the last curved one.
      ...(w.arcs
        ? {
            arcs: Array.from({ length: w.closed ? w.points.length : w.points.length - 1 }, (_, k) => {
              const a = w.arcs[k];
              return a ? { center: point(a.center), r: a.r, sweep: a.sweep } : null;
            }),
          }
        : {}),
      openings: w.openings.map((o) => ({
        id: o.ownerId,
        kind: o.kind,
        at: point(o.at),
        width: o.width,
        sill: o.sill,
        head: o.head,
      })),
    })),
    // Doors: what they join (`describe()`) and how the leaf sweeps (`resolvePlan()` + `doorLeaves`).
    doors: ofKind("door").map((d) => ({
      id: d.id,
      kind: d.doorKind ?? "hinged",
      between: doors.get(d.id)?.between ?? null,
      width: d.width,
      at: point(d.at),
      wall: d.host?.wallId ?? null,
      head: d.head,
      leaves: doorLeaves(d).map((s) => ({
        hinge: point(s.hinge),
        far_jamb: point(s.farJamb),
        leaf_end: point(s.leafEnd),
        radius: s.radius,
      })),
    })),
    windows: ofKind("window").map((w) => ({
      id: w.id,
      room: windows.get(w.id)?.room ?? null,
      facing: windows.get(w.id)?.facing ?? null,
      width: w.width,
      at: point(w.at),
      wall: w.host?.wallId ?? null,
      sill: w.sill,
      head: w.head,
    })),
    openings: ofKind("opening").map((o) => ({
      id: o.id,
      between: openings.get(o.id)?.between ?? null,
      width: o.width,
      at: point(o.at),
      wall: o.host?.wallId ?? null,
      head: o.head,
    })),
    // Furniture: the footprint is the drawn rectangle in plan axes, already turned by `rotate`.
    // `clear` is only what the plan declares (`clear front|sides`), with what lint measured.
    furniture: ofKind("furniture").map((f) => ({
      id: f.id,
      category: f.category,
      room: furniture.get(f.id)?.room ?? f.room ?? null,
      footprint: { x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h },
      rotate: f.rotate ?? 0,
      clear: furniture.get(f.id)?.clear ?? null,
    })),
    // Fixed points the language has. A shaft, chimney or drain stack has no element of its own.
    // A polygon void's `at`/`size` are its ring's bounding box: read `polygon`.
    voids: (summary.voids ?? []).map((v) => ({
      id: v.id,
      at: v.at,
      size: v.size,
      ...(v.polygon ? { polygon: v.polygon } : {}),
      room: v.room ?? null,
    })),
    // A turning stair's `bbox` holds floor that is no stair: read its `flights` and `landings`.
    verticals: (summary.verticals ?? []).map((v) => ({
      id: v.id,
      kind: v.kind,
      room: v.room ?? null,
      bbox: v.bbox,
      ...(v.flights ? { flights: v.flights.map((f) => f.bbox) } : {}),
      ...(v.landings ? { landings: v.landings.map((l) => l.bbox) } : {}),
    })),
    columns: ofKind("column").map((c) => ({ id: c.id, at: point(c.at), size: c.size })),
  };
}

/**
 * Every storey's facts for one plan. A plan that does not compile gives `ok: false` and its error
 * diagnostics (each with a code and a UTF-16 span), never a thrown error.
 */
export function engineFacts(source, options = {}) {
  // `options.world` reads the files an `import` names, as `compile()` takes it; without it a plan
  // that imports gives `E_IMPORT_NOT_FOUND`.
  const opts = options.world ? { world: options.world } : {};
  const summary = describe(source, opts);
  const resolved = resolvePlan(source, opts);
  const errors = summary.diagnostics.filter((d) => d.severity === "error");
  if (!summary.ok || errors.length > 0 || !resolved.ir) return { ok: false, errors };
  // A multi-storey plan lists each storey under `levels` in both calls; join them by number.
  const storeys = summary.levels?.length
    ? summary.levels.map((s) => {
        const ir = resolved.levels.find((l) => l.level === s.level).ir;
        return storeyFacts(s.level, s.name ?? null, s, ir);
      })
    : [storeyFacts(1, null, summary, resolved.ir)];
  return { ok: true, plan: summary.plan, units: summary.units, storeys };
}

/** The command: `args` are its arguments, `out`/`err` write text; returns the exit code. */
export function main(args, out, err) {
  const file = args[0];
  if (!file) {
    err("usage: node engine_facts.mjs <plan.arch>\n");
    return 2;
  }
  const source = readFileSync(file, "utf8");
  const facts = engineFacts(source);
  if (!facts.ok) {
    for (const d of facts.errors) err(`${formatDiagnostic(source, d)}\n`);
    return 1;
  }
  out(`${JSON.stringify(facts, null, 2)}\n`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main(
    process.argv.slice(2),
    (t) => process.stdout.write(t),
    (t) => process.stderr.write(t),
  );
}
