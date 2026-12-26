/**
 * The lowered walls by status and material, for the exports and `lint()`.
 * Apart because the playground's compiler and describe chunks take whole files (`src/compile-path.ts`, `src/describe-path.ts`), and neither reads this.
 */
import type { SceneWall } from "./scene.js";
import type { HatchSpec } from "./hatches.js";
import { hatchedWalls, hatchesUsed, hatchKey, hatchOf, isNewWork, NEW_WORK_FILL } from "./hatches.js";
import type { KeptJoin } from "./geometry/joinery-keep.js";
import { recalling } from "./geometry/joinery-recall.js";
import type { JoineryResult } from "./geometry/joinery.js";
import { emitLoops, loopsToPolygons, toPathLoop } from "./geometry/joinery.js";
import { NEW_WORK_GROUP, drawnGroupOf, remodelJoints, joinCounted } from "./wall-lowering.js";
import type { ClassedWallSet } from "./wall-lowering.js";

/**
 * {@link ClassedWallSet} of `walls`. `kept` is what the drawing kept of its joins
 * (`src/geometry/joinery-keep.ts`): where one was made of these walls, they are not joined again.
 */
export function classifyWallSet(
  walls: readonly SceneWall[],
  classOf: (w: SceneWall) => string,
  classes: readonly string[],
  kept: readonly KeptJoin[] = [],
): ClassedWallSet | null {
  const around = recalling(kept, classes);
  // A class `classes` does not list would have nowhere to go: its faces and fills would
  // vanish from the split. That is a caller's bug, not a plan's, so it is thrown.
  for (const w of walls) {
    const cls = classOf(w);
    if (!classes.includes(cls))
      throw new RangeError(`classifyWallSet: class "${cls}" is not in [${classes.join(", ")}]`);
  }
  // Grouped as `lowerWallSet` draws them: a `status new` wall's fill is the solid
  // NEW_WORK_FILL, after the hatched walls' (card SR7.32). With no new wall, exactly the hatches.
  const hatches = hatchesUsed(hatchedWalls(walls));
  const groups: Array<{ hatch: HatchSpec; key: string }> = hatches.map((hatch) => ({ hatch, key: hatchKey(hatch) }));
  const fresh = walls.some(isNewWork);
  if (fresh) groups.push({ hatch: NEW_WORK_FILL, key: NEW_WORK_GROUP });
  const jointed = fresh ? remodelJoints(walls) : walls;
  const faces = { faceOf: classOf, faces: classes };
  const joined = joinCounted(
    jointed,
    groups.map((g) => g.key),
    faces,
    undefined,
    drawnGroupOf,
    undefined,
    around,
  );
  const split = joined?.result.split;
  if (!joined || !split) return null;
  const result = joined.result;
  const byClassOf = (s: NonNullable<JoineryResult["split"]>, k: string) =>
    classes.map((cls) => ({
      cls,
      region: loopsToPolygons(s.fills.find((f) => f.group === k && f.face === cls)?.loops ?? []),
    }));
  // The new walls' region again, by their own hatches: the same bands in the same order, so the
  // same ownership, grouped finer (DXF only; the drawing paints the one solid region).
  let materials: NonNullable<ClassedWallSet["fills"][number]["materials"]> | undefined;
  if (fresh) {
    const newHatches = hatchesUsed(walls.filter(isNewWork));
    const newKey = (h: HatchSpec) => `${NEW_WORK_GROUP}|${hatchKey(h)}`;
    const byMaterial = joinCounted(
      jointed,
      [...groups.slice(0, -1).map((g) => g.key), ...newHatches.map(newKey)],
      faces,
      undefined,
      (w) => (isNewWork(w) ? newKey(hatchOf(w)) : hatchKey(hatchOf(w))),
      undefined,
      around,
    )?.result.split;
    if (byMaterial) materials = newHatches.map((hatch) => ({ hatch, byClass: byClassOf(byMaterial, newKey(hatch)) }));
  }
  return {
    outline: result.outline.length > 0 ? emitLoops(result.outline) : null,
    fills: groups.map(({ hatch, key: k }) => {
      const fill = result.fills.find((f) => f.group === k);
      return {
        hatch,
        region: loopsToPolygons(fill?.loops ?? []),
        byClass: byClassOf(split, k),
        ...(k === NEW_WORK_GROUP && materials ? { materials } : {}),
      };
    }),
    faces: split.faces.map((f) => ({ cls: f.face, runs: f.runs.map(toPathLoop) })),
  };
}
