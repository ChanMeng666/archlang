// Pure prototype. Public API only, including the effective uses that describe() reads.
import { describe, joinWallSet, loopsToPolygons, resolvePlan } from "@chanmeng666/archlang";

const sanitary = new Set(["wc", "toilet", "shower", "bath", "tub", "bathtub"]);
const wet = (u) => u === "bath" || u === "wc";
const centre = ({ at, size }) => ({ x: at.x + size.w / 2, y: at.y + size.h / 2 });

// Strict interior. A centre exactly on a boundary is ambiguous.
function inside(p, ring) {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j],
      b = ring[i];
    const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (cross === 0 && (p.x - a.x) * (p.x - b.x) <= 0 && (p.y - a.y) * (p.y - b.y) <= 0) return null;
    if (a.y > p.y !== b.y > p.y && cross > 0 === b.y > a.y) odd = !odd;
  }
  return odd;
}

function holds(r, p) {
  if (r.circle) return Math.hypot(p.x - r.circle.c.x, p.y - r.circle.c.y) < r.circle.r;
  if (r.poly) return inside(p, r.poly);
  return p.x > r.at.x && p.y > r.at.y && p.x < r.at.x + r.size.w && p.y < r.at.y + r.size.h;
}

function enclosed(walls, furniture) {
  if (!walls.length || !furniture.length) return [];
  // Keep the actual wall bands but bridge door and window cuts. No mutation of cached IR.
  const joined = joinWallSet(
    walls.map((w) => ({ ...w, openings: [] })),
    [],
  );
  if (!joined) return [];
  const rings = loopsToPolygons(joined.result.outline);
  return furniture.filter((f) => {
    const p = centre(f);
    let depth = 0;
    for (const ring of rings) {
      const hit = inside(p, ring);
      if (hit === null) return false;
      if (hit) depth++;
    }
    // Alternating solid/empty. A hole has positive even depth, the outdoors zero.
    return depth > 0 && depth % 2 === 0;
  });
}

function missingUse(room, pieces, uses) {
  const names = [...new Set(pieces.map((f) => f.category))].join(", ");
  const use = pieces.some((f) => ["shower", "bath", "tub", "bathtub"].includes(f.category)) ? "bath" : "wc";
  const next = [...uses, use].join(" ");
  const shared = uses.length ? ` For a shared room, use \`uses ${next}\` to keep its other functions.` : "";
  return {
    rule: 791,
    room: room.id,
    uses,
    pieces: pieces.map((f) => f.id),
    message: `Room "${room.id}" has sanitary fixtures (${names}) but no bath or wc use. For a dedicated wet room, set \`uses ${use}\`.${shared} If a fixture is misplaced, move it to the correct room.`,
  };
}

export function measure(source, options = {}) {
  const { ir, levels, diagnostics } = resolvePlan(source, options);
  const errors = [...new Set(diagnostics.filter((d) => d.severity === "error").map((d) => d.code))];
  const hits = [],
    inferred = [];
  if (!ir) return { errors, hits, inferred, storeys: 0 };
  const floors = levels.length ? levels : [{ ir, level: null }];
  let facts;
  for (const { ir: floor, level } of floors) {
    const rooms = floor.elements.filter((e) => e.kind === "room");
    const furniture = floor.elements.filter((e) => e.kind === "furniture");
    if (!rooms.length) {
      const held = enclosed(floor.walls, furniture);
      if (held.length)
        hits.push({
          rule: 792,
          level,
          pieces: held.map((f) => f.id),
          message: `Walls enclose furniture here, but this storey has no rooms. Room checks cannot run. Add a \`room\` for each intended space along the wall centrelines, with its \`uses\`. Skip this step for a sketch or detail.`,
        });
      continue;
    }
    const fixtures = furniture.filter((f) => sanitary.has(f.category));
    for (const r of rooms) {
      if (r.uses?.some(wet)) continue;
      const pieces = fixtures.filter((f) => holds(r, centre(f)));
      if (!pieces.length) continue;
      let uses = r.uses;
      if (!uses?.length) {
        facts ??= describe(source, options);
        const summary = level === null ? facts : facts.levels.find((l) => l.level === level);
        uses = summary.rooms.find((rm) => rm.id === r.id).uses;
        if (uses.some(wet)) {
          inferred.push({ level, room: r.id, uses });
          continue;
        }
      }
      hits.push({ level, ...missingUse(r, pieces, uses) });
    }
  }
  return { errors, hits, inferred, storeys: floors.length };
}
