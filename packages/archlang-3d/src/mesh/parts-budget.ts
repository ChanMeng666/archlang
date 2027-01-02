/**
 * How many parts the furniture of one model is built of, over all its storeys (card RM9.1049). The core bounds what a
 * storey draws, and one piece on the plan is many parts here, so the whole model has a bound of its own. They are counted
 * before any is built. Past the bound every piece with a generator stands as its grey box, one part each, and one ledger
 * row says how many and why. Walls, slabs, roofs, doors and windows are built as ever.
 */
import type { Assumption, Furniture, Scene3D } from "../scene3d/types.js";
import { quarter, t0PartCount } from "./t0.js";

/** The most parts one model's furniture is built of: a count, never a time. */
export const MAX_FURNITURE_PARTS = 100_000;

/**
 * A piece as its grey box. Its fields are named one by one, so that none which asks for a detailed build (an island's
 * `seating`, a reflection) comes along.
 */
const boxed = ({ id, source, category, room, centre, size, yawDeg }: Furniture): Furniture => ({
  id,
  source,
  category,
  ...(room ? { room } : {}),
  centre,
  size,
  yawDeg,
  asset: "greybox",
});

/** Whether a generator builds `f`, asked without its parts: the same pieces `t0PartCount` has a number for. */
const generated = (f: Furniture): boolean =>
  f.seating !== undefined || (f.asset.startsWith("t0:") && quarter(-f.yawDeg) !== null);

/** Whether the furniture is past `most` parts, a grey box being one. Stops at the piece that goes over. */
function past(scene: Scene3D, most: number): boolean {
  let parts = 0;
  for (const level of scene.levels)
    for (const f of level.furniture) {
      parts += Math.max(1, t0PartCount(f) ?? 1);
      if (parts > most) return true;
    }
  return false;
}

/**
 * The scene to build: `scene` itself within the bound, else the same with its furniture as grey boxes. All of it, so that
 * two pieces alike look alike wherever the plan writes them. A piece that is a grey box anyway keeps its own reason.
 */
export function withinParts(scene: Scene3D, most = MAX_FURNITURE_PARTS): { scene: Scene3D; ledger: Assumption[] } {
  if (!past(scene, most)) return { scene, ledger: [] };
  let pieces = 0;
  const levels = scene.levels.map((level) => ({
    ...level,
    furniture: level.furniture.map((f) => {
      if (!generated(f)) return f;
      pieces++;
      return boxed(f);
    }),
  }));
  if (pieces === 0) return { scene, ledger: [] };
  return {
    scene: { ...scene, levels },
    ledger: [
      {
        kind: "furniture",
        field: "asset",
        value: { built: "greybox", pieces, reason: "the furniture's parts are past the limit for one model" },
        provenance: "default",
        rule: "furniture-parts-over-limit",
      },
    ],
  };
}
