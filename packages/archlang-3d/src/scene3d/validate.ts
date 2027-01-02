/**
 * The Scene3D v1 validator: zero dependencies, so it runs in the browser bundle. It checks what
 * `scene3d.schema.json` states (shapes, integer micrometres, enums, no unknown keys) and what a
 * JSON Schema cannot (ids unique per collection and level, each opening's host a wall of its
 * level, each wall's `cuts` an opening of its level, each carried roof a pitched roof of a storey below). `test/scene3d-schema.test.ts` holds this
 * validator and the schema to the same verdicts on the corpus and on planted faults.
 */

import { MAX_SECTIONS } from "../cabinet-limits.js";
import type { FurnitureSections, Level, Pt } from "./types.js";

export interface ValidationIssue {
  path: string;
  message: string;
}

type Obj = Record<string, unknown>;
type Check = (v: unknown, path: string, out: ValidationIssue[]) => void;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

const fail = (out: ValidationIssue[], path: string, message: string): void => {
  out.push({ path, message });
};

const integer: Check = (v, p, out) => {
  if (!Number.isInteger(v)) fail(out, p, "must be an integer (micrometres)");
};
const number: Check = (v, p, out) => {
  if (typeof v !== "number" || !Number.isFinite(v)) fail(out, p, "must be a finite number");
};
const string: Check = (v, p, out) => {
  if (typeof v !== "string") fail(out, p, "must be a string");
};
const id: Check = (v, p, out) => {
  if (typeof v !== "string" || v.length === 0) fail(out, p, "must be a non-empty string");
};
const boolean: Check = (v, p, out) => {
  if (typeof v !== "boolean") fail(out, p, "must be a boolean");
};
const any: Check = () => {};
const record: Check = (v, p, out) => {
  if (!isObj(v)) fail(out, p, "must be an object");
};
const oneOf =
  (...values: readonly unknown[]): Check =>
  (v, p, out) => {
    if (!values.includes(v)) fail(out, p, `must be one of ${values.map((x) => JSON.stringify(x)).join(", ")}`);
  };
const either =
  (...checks: Check[]): Check =>
  (v, p, out) => {
    const ok = checks.some((c) => {
      const tmp: ValidationIssue[] = [];
      c(v, p, tmp);
      return tmp.length === 0;
    });
    if (!ok) fail(out, p, "matches none of the allowed forms");
  };
const array =
  (item: Check, min = 0, max = Number.POSITIVE_INFINITY): Check =>
  (v, p, out) => {
    if (!Array.isArray(v)) return fail(out, p, "must be an array");
    if (v.length < min) fail(out, p, `must have at least ${min} items`);
    if (v.length > max) fail(out, p, `must have at most ${max} items`);
    v.forEach((x, i) => {
      item(x, `${p}/${i}`, out);
    });
  };
const object =
  (required: Record<string, Check>, optional: Record<string, Check> = {}): Check =>
  (v, p, out) => {
    if (!isObj(v)) return fail(out, p, "must be an object");
    for (const [k, c] of Object.entries(required)) {
      if (!(k in v)) fail(out, `${p}/${k}`, "is required");
      else c(v[k], `${p}/${k}`, out);
    }
    for (const [k, c] of Object.entries(optional)) if (k in v) c(v[k], `${p}/${k}`, out);
    for (const k of Object.keys(v)) {
      if (!(k in required) && !(k in optional)) fail(out, `${p}/${k}`, "is not a Scene3D field");
    }
  };

/** A level's `slab` (card RM6.1b): integer micrometres, at least 1 (a written slab is never 0). */
const slabUm: Check = (v, p, out) => {
  if (!Number.isInteger(v) || (v as number) < 1) fail(out, p, "must be an integer of at least 1 (micrometres)");
};
/** A flight's tread divisions: a whole number, at least 1 (the core draws at least 2 on a flight that writes no
 *  `risers`, and 1 where it writes `risers 2`). */
const treadCount: Check = (v, p, out) => {
  if (!Number.isInteger(v) || (v as number) < 1) fail(out, p, "must be an integer of at least 1");
};
/** A share of a whole, 0 to 1 (how far a door stands open). */
const share: Check = (v, p, out) => {
  if (typeof v !== "number" || !(v >= 0 && v <= 1)) fail(out, p, "must be a number from 0 to 1");
};
/** A place in a collection: a whole number, at least 0. */
const index: Check = (v, p, out) => {
  if (!Number.isInteger(v) || (v as number) < 0) fail(out, p, "must be an integer of at least 0");
};
/** A count of storeys over a door's own: a whole number, at least 1. */
const storeysUp: Check = (v, p, out) => {
  if (!Number.isInteger(v) || (v as number) < 1) fail(out, p, "must be an integer of at least 1");
};
const pt = array(integer, 2, 2);
const positiveUm: Check = (v, p, out) => {
  if (!Number.isInteger(v) || (v as number) < 1) fail(out, p, "must be an integer of at least 1 (micrometres)");
};
/** A tall cabinet's `sections`, which make up its height exactly: `buildMesh` raises no other list. */
const cabinetSections: Check = (v, p, out) => {
  const before = out.length;
  object({
    height: positiveUm,
    items: array(
      object({ kind: oneOf("drawer", "oven", "microwave", "cabinet"), height: positiveUm }),
      1,
      MAX_SECTIONS,
    ),
  })(v, p, out);
  if (out.length > before) return;
  const { height, items } = v as FurnitureSections;
  const total = items.reduce((sum, s) => sum + s.height, 0);
  if (total !== height) fail(out, `${p}/height`, `must be the sum of the sections, ${total}`);
};
const ring = array(pt, 3);
const polygon = object({ outer: ring }, { holes: array(ring) });
const provenance = oneOf("authored", "derived", "default", "user-param");
const source = object({ kind: string, id: string }, { span: array(integer, 2, 2) });
const sized = (a: string, b: string): Check => object({ [a]: integer, [b]: integer });
const box = object({ id, source, at: pt, size: sized("w", "h") });
/** Lengths of a surface's `steps`: integer micrometres, never negative. */
const steps = object(
  {
    dir: oneOf("down", "up"),
    side: oneOf("top", "bottom", "left", "right"),
    risers: (v, p, out) => {
      if (!Number.isInteger(v) || (v as number) < 2) fail(out, p, "must be an integer of at least 2");
    },
    run: index,
  },
  {
    drop: index,
    from: oneOf("authored", "ground"),
    startUnknown: oneOf(true),
    omitted: oneOf("no-height", "start-unknown", "not-read"),
  },
);

const wall = object(
  {
    id,
    source,
    footprint: array(polygon),
    body: array(polygon),
    height: integer,
    thickness: integer,
    cuts: array(string),
  },
  { category: string, material: string, heightAuthored: oneOf(true), line: array(pt), followsRoof: boolean },
);

/** A pitched roof's planes, on its own storey or as a storey above reads them. */
/** Whether a pitched roof meets another in a valley: of those, a wing names its own wall. */
const hasValley = (r: Record<string, unknown>): boolean =>
  Array.isArray(r.planes) && r.planes.some((p) => isObj(p) && Array.isArray(p.edges) && p.edges.includes("valley"));

const roofPlanes = array(
  object(
    {
      ring,
      z: array(integer, 3),
      edges: array(oneOf("eave", "verge", "wall", "high", "join", "valley", "cheek"), 3),
    },
    {
      dormer: oneOf(true),
      datum: object(
        { z: integer, source: oneOf("wall-face", "edge", "inner-face", "flat", "storey") },
        { line: array(pt, 2, 2) },
      ),
    },
  ),
  1,
);

const LEVEL_COLLECTIONS: Record<string, Check> = {
  floors: array(object({ id, source, polygon }, { uses: array(string), pattern: string, lift: integer })),
  walls: array(wall),
  openings: array(
    object(
      {
        id,
        source,
        kind: oneOf("door", "window", "opening"),
        host: string,
        cut: ring,
        centre: pt,
        jambs: array(pt, 2, 2),
        width: integer,
        sill: integer,
        head: integer,
      },
      {
        jambForm: oneOf("parallel", "radial"),
        floorSide: oneOf(1, -1, "both", "neither"),
        hostCircle: object({ c: pt, r: integer }),
        doorKind: oneOf("hinged", "sliding", "barn", "bifold", "pocket", "garage", "double", "glazed_sliding"),
        on: object(
          { stair: id, landing: integer },
          { top: integer, slab: oneOf(true), from: storeysUp, unbuilt: oneOf(true) },
        ),
        leaves: array(array(pt, 2, 3)),
        hinge: oneOf("left", "right"),
        swing: oneOf("in", "out"),
        slide: oneOf("left", "right", "both"),
        open: share,
        mirror: oneOf(true),
        lift: object({ rises: index, depth: index }),
      },
    ),
  ),
  furniture: array(
    object(
      { id, source, category: string, centre: pt, size: sized("w", "d"), yawDeg: integer, asset: string },
      {
        room: string,
        mirror: oneOf(true),
        seating: object({ top: array(pt, 3), cabinet: array(pt, 3), edge: array(pt, 2, 2), stools: array(pt, 1) }),
        sections: cabinetSections,
        outline: ring,
        back: object({ points: array(pt, 3), depth: positiveUm, side: oneOf("left", "right") }),
      },
    ),
  ),
  stairs: array(
    object(
      { id, source, box, dir: oneOf("up", "down"), width: integer },
      {
        flights: array(
          object({
            at: pt,
            size: sized("w", "h"),
            foot: oneOf("top", "bottom", "left", "right"),
            treads: treadCount,
          }),
          1,
        ),
        landings: array(
          object(
            { at: pt, size: sized("w", "h") },
            { winders: array(ring, 2), exit: oneOf("top", "bottom", "left", "right") },
          ),
        ),
        rail: array(oneOf("top", "bottom", "left", "right")),
        climb: object({ to: integer, rise: integer }),
      },
    ),
  ),
  voids: array(box),
  columns: array(box),
  outdoor: array(object({ id, source, surface: string, polygon }, { rail: array(string), steps })),
  fences: array(object({ id, source, style: string, points: array(pt, 2), closed: boolean })),
  roofs: array(
    object(
      { id, source, form: oneOf("flat", "gable", "mono", "edges"), ring, provenance },
      {
        wall: id,
        walls: array(id, 2),
        top: slabUm,
        planes: roofPlanes,
        sharesWith: array(id, 1),
        fields: object({ form: provenance, eaves: provenance, planes: provenance }),
      },
    ),
  ),
};

const level = object(
  { level: integer, elevation: integer, storeyHeight: integer, footprint: array(ring), ...LEVEL_COLLECTIONS },
  {
    name: string,
    slab: slabUm,
    house: array(ring),
    wallArcPoints: array(pt, 1),
    demolished: array(wall),
    roofWindows: array(object({ id, roof: id, plane: index, footprint: array(pt, 4, 4) }), 1),
    voidRails: array(object({ id, source, ring, edges: array(integer, 1) })),
    carried: array(
      object(
        { level: integer, roof: index, drop: slabUm, box: array(integer, 4, 4) },
        {
          polygon: oneOf(true),
          outlinedRooms: array(id, 1),
          outlinedAreas: array(index, 1),
          higherWith: array(index, 1),
          planes: roofPlanes,
        },
      ),
      1,
    ),
    undrawn: array(polygon, 1),
    axes: array(object({ axis: oneOf("x", "y"), pos: integer, label: id })),
  },
);

const scene = object({
  version: oneOf(1),
  kind: oneOf("scene3d"),
  meta: object(
    {
      name: string,
      units: oneOf("mm"),
      tool: object({ archlang3d: string, archlang: string }),
      assumptions: array(object({ kind: string, field: string, value: any, provenance, rule: string }, { id: string })),
    },
    {
      north: either(oneOf("up", "down", "left", "right"), number),
      siteBoundary: ring,
      groundZ: integer,
      groundLevels: array(integer, 1),
      terrain: object(
        { triangles: array(array(array(integer, 3, 3), 3, 3), 1), levels: array(integer, 1) },
        { walls: array(integer, 2, 2) },
      ),
      params: record,
    },
  ),
  levels: array(level, 1),
});

/** The references a JSON Schema cannot state: unique ids, hosts and cuts that resolve. */
function references(v: Obj, out: ValidationIssue[]): void {
  const levels = Array.isArray(v.levels) ? v.levels : [];
  const meta = isObj(v.meta) ? v.meta : {};
  const numbers = levels.map((lv) => (isObj(lv) ? lv.level : undefined));
  const known = (ns: unknown[], path: string): void =>
    ns.forEach((n, i) => {
      if (!numbers.includes(n)) fail(out, `${path}/${i}`, `names no level of this scene (${String(n)})`);
    });
  if (Array.isArray(meta.groundLevels)) {
    if (!("groundZ" in meta)) fail(out, "/meta/groundLevels", "needs a groundZ");
    known(meta.groundLevels, "/meta/groundLevels");
  }
  if (isObj(meta.terrain) && Array.isArray(meta.terrain.levels)) known(meta.terrain.levels, "/meta/terrain/levels");
  levels.forEach((lv, li) => {
    if (!isObj(lv)) return;
    const ids = (k: string): string[] =>
      (Array.isArray(lv[k]) ? (lv[k] as unknown[]) : []).map((e) => (isObj(e) ? String(e.id) : ""));
    const stairs = new Map<string, number>();
    for (const k of [...Object.keys(LEVEL_COLLECTIONS), "demolished", "voidRails", "roofWindows"]) {
      const seen = new Set<string>();
      ids(k).forEach((x, i) => {
        if (seen.has(x)) fail(out, `/levels/${li}/${k}/${i}/id`, `duplicates id "${x}" in ${k}`);
        seen.add(x);
        if (k === "stairs") stairs.set(x, i);
      });
    }
    const walls = new Set(ids("walls"));
    for (const [i, x] of ids("demolished").entries()) {
      if (walls.has(x)) fail(out, `/levels/${li}/demolished/${i}/id`, `names a standing wall too ("${x}")`);
    }
    const openings = new Set(ids("openings"));
    const perVertex = (planes: unknown, at: string): void =>
      (Array.isArray(planes) ? planes : []).forEach((p, j) => {
        if (!isObj(p) || !Array.isArray(p.ring)) return;
        for (const k of ["z", "edges"])
          if (Array.isArray(p[k]) && p[k].length !== p.ring.length)
            fail(out, `${at}/planes/${j}/${k}`, `must have one entry per ring vertex (${p.ring.length})`);
      });
    (Array.isArray(lv.openings) ? lv.openings : []).forEach((o, i) => {
      if (isObj(o) && !walls.has(String(o.host))) {
        fail(out, `/levels/${li}/openings/${i}/host`, `names no wall of this level ("${String(o.host)}")`);
      }
      if (isObj(o) && isObj(o.lift)) {
        const at = `/levels/${li}/openings/${i}/lift`;
        if (o.doorKind !== "garage") fail(out, at, "belongs to a garage door");
        if (Number(o.lift.rises) + Number(o.lift.depth) !== Number(o.head) - Number(o.sill))
          fail(out, at, "must add up to the panel's height (head - sill)");
      }
      if (!isObj(o) || !isObj(o.on)) return;
      const path = `/levels/${li}/openings/${i}/on`;
      if (o.kind !== "door") fail(out, path, "only a door can stand on a stair landing");
      const index = stairs.get(String(o.on.stair));
      const stair = index === undefined || !Array.isArray(lv.stairs) ? undefined : lv.stairs[index];
      if (!isObj(stair) || stair.dir !== "up") {
        fail(out, `${path}/stair`, "names no stair climbing from this level");
        return;
      }
      const n = o.on.landing;
      const landing = typeof n === "number" && Array.isArray(stair.landings) ? stair.landings[n - 1] : undefined;
      if (!isObj(landing) || landing.winders) fail(out, `${path}/landing`, "names no level landing of this stair");
      // The storey the doorway starts in is one of the scene's (card RM9.576).
      if (typeof o.on.from === "number" && li + o.on.from >= levels.length)
        fail(out, `${path}/from`, "names a storey over the scene's last");
    });
    // A climb arrives on a storey of the scene, over the one it starts on (card RM9.576).
    (Array.isArray(lv.stairs) ? lv.stairs : []).forEach((st, i) => {
      if (!isObj(st) || !isObj(st.climb)) return;
      const to = levels.findIndex((x) => isObj(x) && x.level === (st.climb as Obj).to);
      if (to <= li) fail(out, `/levels/${li}/stairs/${i}/climb/to`, "names no storey over this one");
      if (st.dir !== "up") fail(out, `/levels/${li}/stairs/${i}/climb`, "only a stair that climbs from here has one");
    });
    (Array.isArray(lv.demolished) ? lv.demolished : []).forEach((w, i) => {
      if (isObj(w) && Array.isArray(w.cuts) && w.cuts.length > 0)
        fail(out, `/levels/${li}/demolished/${i}/cuts`, "a demolished wall hosts nothing");
    });
    // A railed edge is one of its ring's, named once, in ascending order (card RM9.134).
    (Array.isArray(lv.voidRails) ? lv.voidRails : []).forEach((r, i) => {
      if (!isObj(r) || !Array.isArray(r.ring) || !Array.isArray(r.edges)) return;
      const n = r.ring.length;
      const edges: unknown[] = r.edges;
      edges.forEach((k, j) => {
        const prev = j > 0 ? edges[j - 1] : undefined;
        if (typeof k === "number" && (k < 0 || k >= n))
          fail(out, `/levels/${li}/voidRails/${i}/edges/${j}`, `names no edge of a ${n}-point ring (${k})`);
        else if (typeof k === "number" && typeof prev === "number" && k <= prev)
          fail(out, `/levels/${li}/voidRails/${i}/edges/${j}`, "edges are ascending, each named once");
      });
    });
    // A pitched roof carries its planes, a flat one none, and each plane a height and an edge word per
    // vertex (card RM9.77).
    (Array.isArray(lv.roofs) ? lv.roofs : []).forEach((r, i) => {
      if (!isObj(r)) return;
      const at = `/levels/${li}/roofs/${i}`;
      for (const k of ["planes", "fields"])
        if (k in r !== (r.form !== "flat"))
          fail(out, `${at}/${k}`, r.form === "flat" ? "a flat roof has none" : "is required on a pitched roof");
      if ("top" in r && r.form !== "flat") fail(out, `${at}/top`, "a pitched roof has none");
      if (Array.isArray(r.walls)) {
        if ("wall" in r) fail(out, `${at}/wall`, "cannot combine a wall with a wall list");
        const seen = new Set<string>();
        for (const [j, value] of r.walls.entries()) {
          const name = String(value);
          if (!walls.has(name) || seen.has(name))
            fail(out, `${at}/walls/${j}`, "must name a distinct standing wall of this level");
          seen.add(name);
        }
      }
      if ("wall" in r && r.form !== "flat" && !hasValley(r))
        fail(out, `${at}/wall`, "a pitched roof without a valley has none");
      else if ("wall" in r && !walls.has(String(r.wall)))
        fail(out, `${at}/wall`, `names no wall of this level ("${String(r.wall)}")`);
      if (Array.isArray(r.sharesWith))
        r.sharesWith.forEach((k, j) => {
          const other = (lv.roofs as unknown[]).find((o) => isObj(o) && o.id === k);
          if (!Array.isArray(r.planes) || !isObj(other) || !Array.isArray(other.planes) || k === r.id)
            fail(out, `${at}/sharesWith/${j}`, "names no other pitched roof of this level");
        });
      perVertex(r.planes, at);
    });
    // A carried roof is a pitched roof of a storey below this one (card RM9.77).
    (Array.isArray(lv.carried) ? lv.carried : []).forEach((c, i) => {
      if (!isObj(c)) return;
      if (Array.isArray(c.outlinedRooms)) {
        const floors = new Set(ids("floors"));
        c.outlinedRooms.forEach((room, j) => {
          if (!floors.has(room))
            fail(out, `/levels/${li}/carried/${i}/outlinedRooms/${j}`, "names no room on this level");
        });
      }
      if (Array.isArray(c.outlinedAreas)) {
        const areas = Array.isArray(lv.undrawn) ? lv.undrawn.length : 0;
        c.outlinedAreas.forEach((area, j) => {
          if (typeof area === "number" && area >= areas)
            fail(out, `/levels/${li}/carried/${i}/outlinedAreas/${j}`, "names no undrawn area of this level");
        });
      }
      const from = levels.slice(0, li).find((l) => isObj(l) && l.level === c.level);
      const roof = isObj(from) && Array.isArray(from.roofs) ? from.roofs[c.roof as number] : undefined;
      if (!isObj(roof) || !Array.isArray(roof.planes))
        fail(out, `/levels/${li}/carried/${i}`, "names no pitched roof of a storey below");
      if (Array.isArray(c.higherWith)) {
        c.higherWith.forEach((k, j) => {
          const other = isObj(from) && Array.isArray(from.roofs) ? from.roofs[k] : undefined;
          if (!isObj(other) || !Array.isArray(other.planes) || k === c.roof)
            fail(out, `/levels/${li}/carried/${i}/higherWith/${j}`, "names no other pitched roof on the source level");
        });
      }
      perVertex(c.planes, `/levels/${li}/carried/${i}`);
    });
    (Array.isArray(lv.walls) ? lv.walls : []).forEach((w, i) => {
      if (!isObj(w) || !Array.isArray(w.cuts)) return;
      w.cuts.forEach((c, j) => {
        if (!openings.has(String(c)))
          fail(out, `/levels/${li}/walls/${i}/cuts/${j}`, `names no opening ("${String(c)}")`);
      });
    });
  });
}

/**
 * Both rings round by at most half a micrometre per axis, √2 µm together, and the
 * core lets a corner pass its plane's edge by 1e-6 mm per axis. Allow both at contact. Corners alone miss a notch in a concave face, so
 * also clip each face edge to the open interior of the clockwise window.
 */
export function fits(foot: Pt[], ring: Pt[]): boolean {
  const tol = Math.SQRT2 * 1.001;
  for (const [x, y] of foot) {
    let inside = false;
    const onEdge = ring.some(([a, b], i) => {
      const [c, d] = ring[(i + 1) % ring.length] as Pt;
      const dx = c - a;
      const dy = d - b;
      if (b > y !== d > y && x < a + ((y - b) * dx) / dy) inside = !inside;
      const t = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(x - a - t * dx, y - b - t * dy) <= tol;
    });
    if (!inside && !onEdge) return false;
  }
  const sides = foot.map(([x, y], i) => {
    const [u, v] = foot[(i + 1) % foot.length] as Pt;
    const length = Math.hypot(u - x, v - y);
    return ([a, b]: Pt) => ((u - x) * (b - y) - (v - y) * (a - x)) / (length || 1);
  });
  // The clipping half-planes require a convex clockwise footprint.
  if (sides.some((side, i) => side(foot[(i + 2) % foot.length] as Pt) < 0)) return false;
  return !ring.some((a, i) => {
    const b = ring[(i + 1) % ring.length] as Pt;
    let lo = 0;
    let hi = 1;
    for (const side of sides) {
      const from = side(a) - tol;
      const to = side(b) - tol;
      if (from <= 0 && to <= 0) return false;
      if (from <= 0) lo = Math.max(lo, from / (from - to));
      if (to <= 0) hi = Math.min(hi, from / (from - to));
    }
    return lo < hi;
  });
}

function windowReferences(level: Level, li: number, out: ValidationIssue[]): void {
  if (!level.roofWindows) return;
  const roofs = new Map(level.roofs.map((r) => [r.id, r]));
  level.roofWindows.forEach((w, i) => {
    const path = `/levels/${li}/roofWindows/${i}`;
    const roof = roofs.get(w.roof);
    const plane = roof?.planes?.[w.plane];
    if (!roof) fail(out, `${path}/roof`, "names no roof of this level");
    else if (!plane) fail(out, `${path}/plane`, "names no plane of this roof");
    else if (!fits(w.footprint, plane.ring)) fail(out, `${path}/footprint`, "leaves the named roof plane");
  });
}

/** Every way `v` is not a valid Scene3D v1; `[]` when it is. */
export function validateScene3D(v: unknown): ValidationIssue[] {
  const out: ValidationIssue[] = [];
  scene(v, "", out);
  if (isObj(v)) {
    if (!out.length) {
      for (const [i, lv] of (v.levels as Level[]).entries()) windowReferences(lv, i, out);
    }
    references(v, out);
  }
  return out;
}
